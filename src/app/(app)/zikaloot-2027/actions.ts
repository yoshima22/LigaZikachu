"use server";

import { randomInt, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import {
  DRAW_COUNT, LAST_SLOT, MAX_NUMBER, MIN_NUMBER, OBJECTIVES, CONFIG_KEY, currentOpenSlot, dayKeyBR, debugConsolation, debugDrawNow,
  getZl27Config, isTestMode, objectiveProgress, rewardGifts, rewardLabel, rollScratch, slotDrawAt, ticketBalance, validPicks, wipeTestData,
  zl27ConfigSchema, type ObjectiveKey, type Zl27Config,
} from "@/lib/zikaloot-2027";

type Result<T = object> = { error: string } | ({ error?: undefined } & T);

/** Jogador da sessão. Antes do início do evento (modo teste) só admin passa. */
async function actor() {
  const user = await getSessionUser();
  const player = user ? await getSessionPlayer(user.id) : null;
  if (!user || !player) return { error: "Faça login." } as const;
  const admin = isAdmin(user.role);
  if (isTestMode() && !admin) return { error: "O evento começa em 26/12/2026." } as const;
  return { player, admin };
}

async function eventClosed() {
  if (await prisma.zl27Draw.findFirst({ where: { jackpot: true }, select: { slot: true } })) return true;
  if (await prisma.zl27Consolation.findUnique({ where: { id: 1 }, select: { id: true } })) return true;
  return (await currentOpenSlot()) === null;
}

export async function claimTicketAction(objective: ObjectiveKey): Promise<Result> {
  const a = await actor();
  if (a.error !== undefined) return { error: a.error };
  if (!OBJECTIVES.some((o) => o.key === objective)) return { error: "Objetivo inválido." };
  if (await eventClosed()) return { error: "O evento foi encerrado." };
  if (!(await objectiveProgress(a.player.id))[objective]) return { error: "Objetivo ainda não concluído hoje." };
  await prisma.zl27TicketGrant.createMany({ data: [{ playerId: a.player.id, dayKey: dayKeyBR(), objective }], skipDuplicates: true });
  revalidatePath("/zikaloot-2027");
  return {};
}

export async function placeBetAction(numbers: number[]): Promise<Result<{ scratch: string[]; scratchWin: string | null }>> {
  const a = await actor();
  if (a.error !== undefined) return { error: a.error };
  if (!validPicks(numbers)) return { error: `Escolha exatamente 8 números diferentes de ${MIN_NUMBER} a ${MAX_NUMBER}.` };
  const cfg = await getZl27Config();
  try {
    const bet = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"zl27-bet:" + a.player.id}))`;
      if (await tx.zl27Draw.findFirst({ where: { jackpot: true } })) throw new Error("O evento foi encerrado.");
      const slot = await currentOpenSlot(new Date(), tx);
      if (slot === null) throw new Error("O evento foi encerrado.");
      if (!isTestMode() && slotDrawAt(slot) <= new Date()) throw new Error("Este sorteio já fechou.");
      if (await tx.zl27Bet.findUnique({ where: { playerId_slot: { playerId: a.player.id, slot } } })) throw new Error("Você já usou um bilhete neste sorteio.");
      if ((await ticketBalance(a.player.id, tx)).balance < 1) throw new Error(`Você não tem ${cfg.ticketNamePlural}. Complete os objetivos do dia!`);

      const { cells, winId } = rollScratch(cfg);
      const created = await tx.zl27Bet.create({ data: { playerId: a.player.id, slot, numbers: [...numbers].sort((x, y) => x - y), scratch: cells, scratchWin: winId } });
      const item = cfg.scratch.items.find((i) => i.id === winId);
      if (item) await tx.playerGift.createMany({ data: await rewardGifts(tx, a.player.id, item.rewards, `🎫 Raspadinha ${cfg.eventName} · ${rewardLabel(item.rewards[0])}`, { zl27Scratch: created.id }) });
      return created;
    }, { timeout: 30_000, maxWait: 10_000 });
    revalidatePath("/zikaloot-2027");
    return { scratch: bet.scratch, scratchWin: bet.scratchWin };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erro ao registrar." };
  }
}

export type Zl27DrawBet = { playerId: string; name: string; numbers: number[]; hits: number; scratchWin: string | null; me: boolean };

/** Apostas de um sorteio já feito (nunca de um aberto: revelaria os números dos outros). */
export async function drawBetsAction(slot: number): Promise<Result<{ bets: Zl27DrawBet[] }>> {
  const a = await actor();
  if (a.error !== undefined) return { error: a.error };
  if (!Number.isInteger(slot) || slot < 0 || slot > LAST_SLOT) return { error: "Sorteio inválido." };
  if (!(await prisma.zl27Draw.findUnique({ where: { slot }, select: { slot: true } }))) return { error: "Este sorteio ainda não aconteceu." };
  const bets = await prisma.zl27Bet.findMany({ where: { slot }, select: { playerId: true, numbers: true, hits: true, scratchWin: true } });
  const names = new Map((await prisma.player.findMany({ where: { id: { in: bets.map((b) => b.playerId) } }, select: { id: true, displayName: true } })).map((p) => [p.id, p.displayName]));
  return {
    bets: bets
      .map((b) => ({ ...b, hits: b.hits ?? 0, name: names.get(b.playerId) ?? "Jogador", me: b.playerId === a.player.id }))
      .sort((x, y) => y.hits - x.hits || x.name.localeCompare(y.name, "pt-BR")),
  };
}

// ── Admin ─────────────────────────────────────────────────────────────────────
async function adminOnly() {
  const user = await getSessionUser();
  if (!user || !isAdmin(user.role)) return { error: "Apenas administradores." } as const;
  const player = await getSessionPlayer(user.id);
  return { user, player };
}

const testOnly = () => (isTestMode() ? null : { error: "Disponível só no modo teste (antes de 26/12/2026)." });

export async function saveZl27ConfigAction(raw: Zl27Config): Promise<Result> {
  const a = await adminOnly();
  if (a.error !== undefined) return { error: a.error };
  const parsed = zl27ConfigSchema.safeParse(raw);
  if (!parsed.success) return { error: `Config inválida: ${parsed.error.issues[0]?.path.join(".")} – ${parsed.error.issues[0]?.message}` };
  const ids = parsed.data.scratch.items.map((i) => i.id);
  if (new Set(ids).size !== ids.length) return { error: "Itens da raspadinha com ID repetido." };
  const value = parsed.data as object;
  await prisma.appSetting.upsert({ where: { key: CONFIG_KEY }, create: { key: CONFIG_KEY, value }, update: { value } });
  revalidatePath("/zikaloot-2027");
  return {};
}

export async function debugGrantTicketsAction(qty: number): Promise<Result> {
  const a = await adminOnly();
  if (a.error !== undefined) return { error: a.error };
  if (!a.player) return { error: "Sua conta não tem jogador." };
  const n = Math.max(1, Math.min(50, Math.floor(qty)));
  await prisma.zl27TicketGrant.createMany({ data: Array.from({ length: n }, () => ({ playerId: a.player!.id, dayKey: "debug", objective: `DEBUG:${randomUUID()}` })) });
  revalidatePath("/zikaloot-2027");
  return {};
}

/** Sorteia o slot aberto agora. `forceHits` monta o resultado com k números da SUA aposta. */
export async function debugDrawAction(input: { numbers?: number[]; forceHits?: number }): Promise<Result<{ slot: number; numbers: number[]; jackpot: boolean }>> {
  const a = await adminOnly();
  if (a.error !== undefined) return { error: a.error };
  const blocked = testOnly();
  if (blocked) return blocked;
  let numbers = input.numbers;
  if (input.forceHits !== undefined) {
    const slot = await currentOpenSlot();
    const bet = a.player && slot !== null ? await prisma.zl27Bet.findUnique({ where: { playerId_slot: { playerId: a.player.id, slot } } }) : null;
    if (!bet) return { error: "Registre uma aposta neste sorteio antes de forçar acertos." };
    const k = Math.max(0, Math.min(DRAW_COUNT, Math.floor(input.forceHits)));
    const mine = [...bet.numbers].sort(() => randomInt(3) - 1).slice(0, k);
    const set = new Set(mine);
    while (set.size < DRAW_COUNT) {
      const n = MIN_NUMBER + randomInt(MAX_NUMBER - MIN_NUMBER + 1);
      if (!bet.numbers.includes(n)) set.add(n);
    }
    numbers = [...set];
  }
  if (!numbers) {
    const set = new Set<number>();
    while (set.size < DRAW_COUNT) set.add(MIN_NUMBER + randomInt(MAX_NUMBER - MIN_NUMBER + 1));
    numbers = [...set];
  }
  if (!validPicks(numbers, DRAW_COUNT)) return { error: `Informe 6 números diferentes de ${MIN_NUMBER} a ${MAX_NUMBER}.` };
  try {
    const r = await debugDrawNow(numbers);
    revalidatePath("/zikaloot-2027");
    return { ...r, numbers: [...numbers].sort((x, y) => x - y) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erro no sorteio." };
  }
}

export async function debugConsolationAction(dryRun: boolean): Promise<Result<{ eligibleCount: number; names: string[]; winner: string | null }>> {
  const a = await adminOnly();
  if (a.error !== undefined) return { error: a.error };
  if (!dryRun) { const blocked = testOnly(); if (blocked) return blocked; }
  try {
    const r = await debugConsolation(dryRun);
    revalidatePath("/zikaloot-2027");
    return r;
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erro." };
  }
}

/** Gera uma raspadinha com a config atual, sem gravar nem premiar. */
export async function debugScratchAction(forceWin?: boolean): Promise<Result<{ scratch: string[]; scratchWin: string | null }>> {
  const a = await adminOnly();
  if (a.error !== undefined) return { error: a.error };
  const { cells, winId } = rollScratch(await getZl27Config(), randomInt, forceWin);
  return { scratch: cells, scratchWin: winId };
}

export async function debugResetAction(): Promise<Result> {
  const a = await adminOnly();
  if (a.error !== undefined) return { error: a.error };
  const blocked = testOnly();
  if (blocked) return blocked;
  await prisma.$transaction((tx) => wipeTestData(tx, new Date(Date.now() + 60_000)), { timeout: 30_000, maxWait: 10_000 });
  revalidatePath("/zikaloot-2027");
  return {};
}
