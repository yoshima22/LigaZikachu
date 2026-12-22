import { randomInt } from "node:crypto";
import { EggType, FoodType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sendNotificationToUsers } from "@/lib/notifications";
import { publishLeagueTicker } from "@/lib/league-ticker";
import { DEFAULT_ZL27_CONFIG, normalizeZl27Config, rewardDisplay, type ObjectiveKey, type RewardCatalog, type Zl27Config, type Zl27Reward } from "@/lib/zikaloot-2027-config";

export * from "@/lib/zikaloot-2027-config";

// ── ZikaLoot 2027 · Início da Temporada 2 ────────────────────────────────────
// Sorteio a cada 2h de 26/12/2026 02:00 a 10/01/2027 22:00 (BRT, UTC-3 fixo).
// Cada sorteio tira DRAW_COUNT números distintos de MIN..MAX; o jogador gasta
// 1 bilhete por sorteio para marcar PICK_COUNT números e ganha uma raspadinha.
// 6 acertos = prêmio máximo e encerra o evento. Sem jackpot até o fim →
// consolação entre quem usou >= EVENT_DAYS bilhetes (peso igual).
//
// Antes de EVENT_START o modo é "teste": só admin aposta/sorteia (debug). No
// primeiro acerto de contas depois do início, tudo criado antes é apagado.

export const MIN_NUMBER = 1;
export const MAX_NUMBER = 30;
export const DRAW_COUNT = 6;
export const PICK_COUNT = 8;
export const SLOT_MS = 2 * 60 * 60 * 1000;
export const EVENT_START = new Date("2026-12-26T00:00:00-03:00");
export const EVENT_DAYS = 16; // 26/12 .. 10/01 inclusive
export const TOTAL_SLOTS = EVENT_DAYS * 12 - 1; // último às 22:00 de 10/01
export const LAST_SLOT = TOTAL_SLOTS - 1;
export const WELCOME_TICKETS = 1;
export const CONFIG_KEY = "zl27_config";

export const slotDrawAt = (slot: number) => new Date(EVENT_START.getTime() + (slot + 1) * SLOT_MS);
export const EVENT_END = slotDrawAt(LAST_SLOT);
export const isTestMode = (now = new Date()) => now < EVENT_START;

/** Sorteio aberto pelo relógio (modo real). null = calendário acabou. */
export function openSlot(now = new Date()): number | null {
  if (now < EVENT_START) return 0;
  const slot = Math.floor((now.getTime() - EVENT_START.getTime()) / SLOT_MS);
  return slot <= LAST_SLOT ? slot : null;
}

/** Sorteio aberto considerando o modo teste (antes do início: próximo slot não sorteado). */
export async function currentOpenSlot(now = new Date(), db: Prisma.TransactionClient = prisma) {
  if (!isTestMode(now)) return openSlot(now);
  const last = await db.zl27Draw.findFirst({ orderBy: { slot: "desc" }, select: { slot: true } });
  const next = (last?.slot ?? -1) + 1;
  return next <= LAST_SLOT ? next : null;
}

export function dayKeyBR(now = new Date()) {
  return now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export function countHits(picks: number[], drawn: number[]) {
  const set = new Set(drawn);
  return picks.filter((n) => set.has(n)).length;
}

export function validPicks(numbers: unknown, count = PICK_COUNT): numbers is number[] {
  return Array.isArray(numbers)
    && numbers.length === count
    && new Set(numbers).size === count
    && numbers.every((n) => Number.isInteger(n) && n >= MIN_NUMBER && n <= MAX_NUMBER);
}

export function drawNumbers(rand: (max: number) => number = randomInt): number[] {
  const out = new Set<number>();
  while (out.size < DRAW_COUNT) out.add(MIN_NUMBER + rand(MAX_NUMBER - MIN_NUMBER + 1));
  return [...out].sort((a, b) => a - b);
}

/** Chance "1 em X" de acertar k números (hipergeométrica). */
export function oddsFor(k: number) {
  const C = (n: number, r: number) => { let v = 1; for (let i = 0; i < r; i++) v = (v * (n - i)) / (i + 1); return v; };
  const N = MAX_NUMBER - MIN_NUMBER + 1;
  return Math.round(C(N, PICK_COUNT) / (C(DRAW_COUNT, k) * C(N - DRAW_COUNT, PICK_COUNT - k)));
}

// ── Objetivos diários (1 bilhete cada, dia civil de Brasília) ────────────────

/** Quantas vezes o jogador já cumpriu cada objetivo hoje (0 = pendente). */
export async function objectiveProgress(playerId: string, now = new Date()): Promise<Record<ObjectiveKey, boolean>> {
  const dayKey = dayKeyBR(now);
  const dayStart = new Date(`${dayKey}T00:00:00-03:00`);
  const [battles, wins, pve] = await Promise.all([
    prisma.arenaBattle.count({ where: { attackerPlayerId: playerId, createdAt: { gte: dayStart } } }),
    prisma.arenaBattle.count({ where: { attackerPlayerId: playerId, createdAt: { gte: dayStart }, result: "ATTACKER_WIN" } }),
    prisma.pveChallengeRun.groupBy({ by: ["kind"], where: { playerId, dayKey, debug: false }, _count: { _all: true } }),
  ]);
  const pveKinds = new Set(pve.map((r) => r.kind));
  return { CHECKIN: true, BATTLE: battles > 0, WIN: wins > 0, PVE_RESIST: pveKinds.has("RESISTENCIA"), PVE_DOPPEL: pveKinds.has("DOPPELGANGER") };
}

export async function ticketBalance(playerId: string, db: Prisma.TransactionClient = prisma) {
  const [grants, used] = await Promise.all([
    db.zl27TicketGrant.count({ where: { playerId } }),
    db.zl27Bet.count({ where: { playerId } }),
  ]);
  return { balance: grants + WELCOME_TICKETS - used, used };
}

// ── Config (painel admin) ─────────────────────────────────────────────────────
export async function getZl27Config(db: Prisma.TransactionClient = prisma): Promise<Zl27Config> {
  const row = await db.appSetting.findUnique({ where: { key: CONFIG_KEY } });
  return row ? normalizeZl27Config(row.value) : DEFAULT_ZL27_CONFIG;
}

// ── Catálogo de imagens originais (raspadinha / painel) ──────────────────────
const urlOnly = (u: string | null) => (u && (u.startsWith("http") || u.startsWith("/")) ? u : null); // ignora base64

export async function loadRewardCatalog(rewards: Zl27Reward[]): Promise<RewardCatalog> {
  const itemIds = rewards.flatMap((r) => (r.kind === "ITEM" ? [r.shopItemId] : []));
  const cardIds = rewards.flatMap((r) => (r.kind === "STICKER" ? [r.cardId] : []));
  const packNames = rewards.flatMap((r) => (r.kind === "STICKER_PACK" ? [r.packName] : []));
  const [shopItems, packs, cards] = await Promise.all([
    prisma.shopItem.findMany({
      where: { OR: [{ id: { in: itemIds } }, { active: true, type: { in: ["EGG_COMMON", "EGG_RARE", "EGG_SPECIAL", "EGG_LAB", "EGG_EVENT", "MASCOT_FOOD", "MASCOT_SWEET", "MASCOT_RARE_SWEET"] } }] },
      select: { id: true, name: true, type: true, imageUrl: true },
    }),
    packNames.length ? prisma.stickerPack.findMany({ where: { name: { in: packNames } }, select: { name: true, imageUrl: true } }) : [],
    cardIds.length ? prisma.pokemonCard.findMany({ where: { id: { in: cardIds } }, select: { id: true, displayName: true, imageUrl: true } }) : [],
  ]);
  return {
    shopItems: shopItems.map((i) => ({ ...i, type: String(i.type), imageUrl: urlOnly(i.imageUrl) })),
    packs: packs.map((p) => ({ ...p, imageUrl: urlOnly(p.imageUrl) })),
    cards: cards.map((c) => ({ id: c.id, name: c.displayName, imageUrl: urlOnly(c.imageUrl) })),
  };
}

/** Visual de cada item da raspadinha: nome + imagem do 1º prêmio, e a lista completa. */
export async function scratchItemsView(cfg: Zl27Config) {
  const catalog = await loadRewardCatalog(cfg.scratch.items.flatMap((i) => i.rewards));
  return Object.fromEntries(cfg.scratch.items.map((i) => [i.id, { ...rewardDisplay(i.rewards[0], catalog), rewards: i.rewards.map((r) => rewardDisplay(r, catalog).label) }]));
}

// ── Raspadinha ────────────────────────────────────────────────────────────────
export const SCRATCH_CELLS = 6;
export const SCRATCH_DECOYS = ["decoy:balão", "decoy:meia", "decoy:biscoito"];

/** 6 células. Vitória = exatamente 3 do item premiado e nenhum outro símbolo 3x. */
export function rollScratch(cfg: Zl27Config, rand: (max: number) => number = randomInt, forceWin?: boolean) {
  const items = cfg.scratch.items.filter((i) => i.weight > 0);
  const win = items.length > 0 && (forceWin ?? rand(10_000) < cfg.scratch.winChancePct * 100);
  let prize: string | null = null;
  const cells: string[] = [];
  if (win) {
    let roll = rand(items.reduce((s, i) => s + i.weight, 0));
    prize = (items.find((i) => (roll -= i.weight) < 0) ?? items[0]).id;
    cells.push(prize, prize, prize);
  }
  const fillers = [...items.map((i) => i.id).filter((id) => id !== prize), ...SCRATCH_DECOYS];
  const used = new Map<string, number>();
  while (cells.length < SCRATCH_CELLS) {
    const options = fillers.filter((id) => (used.get(id) ?? 0) < 2);
    const pick = options[rand(options.length)];
    used.set(pick, (used.get(pick) ?? 0) + 1);
    cells.push(pick);
  }
  for (let i = cells.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  return { cells, winId: prize };
}

// ── Entrega (tudo vira presente na Caixa de Presentes) ───────────────────────
const shopEggType = (t: string) => (t in EggType ? t : t.replace(/^EGG_/, "")) as EggType;
const SHOP_FOOD: Record<string, FoodType> = { MASCOT_FOOD: "FOOD", MASCOT_SWEET: "SWEET", MASCOT_RARE_SWEET: "RARE_SWEET" };

/** Texto do prêmio (mesmos nomes em português da tela; sem imagem). */
export function rewardLabel(r: Zl27Reward): string {
  return rewardDisplay(r).label;
}

export async function rewardGifts(
  db: Prisma.TransactionClient, playerId: string, rewards: Zl27Reward[], title: string, ref: Record<string, unknown>,
): Promise<Prisma.PlayerGiftCreateManyInput[]> {
  const rows: Prisma.PlayerGiftCreateManyInput[] = [];
  const base = { playerId, title, description: "" };
  // Uma consulta só para todos os itens da loja (antes era uma por prêmio).
  const itemIds = rewards.flatMap((r) => (r.kind === "ITEM" ? [r.shopItemId] : []));
  const itemTypes = new Map(
    itemIds.length ? (await db.shopItem.findMany({ where: { id: { in: itemIds } }, select: { id: true, type: true } })).map((i) => [i.id, { type: String(i.type) }]) : [],
  );
  for (const r of rewards) {
    const label = rewardLabel(r);
    const gift = (payload: Record<string, unknown>, type: "CUSTOM" | "STICKER" = "CUSTOM") =>
      rows.push({ ...base, type, description: `Prêmio: ${label}`, payload: { ...ref, rewardLabel: label, ...payload } as Prisma.InputJsonValue });
    if (r.kind === "ZC") gift({ rewardKind: "ZIKA_COINS", amount: r.amount });
    else if (r.kind === "LC") gift({ rewardKind: "LIGA_CASH", amount: r.amount, ligaCashReason: "EVENT_REWARD" });
    else if (r.kind === "EGG") for (let i = 0; i < r.qty; i++) gift({ rewardKind: "MASCOT_EGG", eggType: r.eggType, origin: "ZikaLoot 2027" });
    else if (r.kind === "FOOD") gift({ rewardKind: "MASCOT_FOOD", foodType: r.foodType, quantity: r.qty });
    else if (r.kind === "STICKER") gift({ cardId: r.cardId }, "STICKER");
    else if (r.kind === "STICKER_PACK") gift({ rewardKind: "STICKER_PACK", packName: r.packName });
    else if (r.kind === "RANDOM_MEGA") gift({ rewardKind: "TOURNAMENT_BOX", randomMegaStones: r.qty });
    else {
      // Ovos/comidas da loja viram o recurso real (como no "conceder item" do admin).
      const item = itemTypes.get(r.shopItemId);
      if (!item) continue;
      if (item.type.startsWith("EGG_")) for (let i = 0; i < r.qty; i++) gift({ rewardKind: "MASCOT_EGG", eggType: shopEggType(item.type), origin: "ZikaLoot 2027" });
      else if (SHOP_FOOD[item.type]) gift({ rewardKind: "MASCOT_FOOD", foodType: SHOP_FOOD[item.type], quantity: r.qty });
      else gift({ shopItemId: r.shopItemId, quantity: r.qty });
    }
  }
  return rows;
}

// ── Sorteio de um slot (usado pelo relógio e pelo debug) ─────────────────────
type Notify = { playerIds: string[]; body: string };

async function drawSlot(tx: Prisma.TransactionClient, slot: number, numbers: number[], cfg: Zl27Config, notify: Notify[]) {
  const bets = await tx.zl27Bet.findMany({ where: { slot }, select: { id: true, playerId: true, numbers: true } });
  const scored = bets.map((b) => ({ ...b, hits: countHits(b.numbers, numbers) }));
  const jackpot = scored.some((b) => b.hits === DRAW_COUNT);
  await tx.zl27Draw.create({ data: { slot, numbers, jackpot } });

  for (const hits of new Set(scored.map((b) => b.hits))) {
    await tx.zl27Bet.updateMany({ where: { id: { in: scored.filter((b) => b.hits === hits).map((b) => b.id) } }, data: { hits } });
  }
  const gifts: Prisma.PlayerGiftCreateManyInput[] = [];
  for (const b of scored) {
    const tier = cfg.tiers[b.hits - 1];
    if (b.hits > 0 && tier?.rewards.length) gifts.push(...await rewardGifts(tx, b.playerId, tier.rewards, `🎆 ${cfg.eventName} · ${tier.name}`, { zl27Slot: slot, hits: b.hits }));
  }
  if (gifts.length) await tx.playerGift.createMany({ data: gifts });

  const big = scored.filter((b) => b.hits >= 4).map((b) => b.playerId);
  if (big.length) notify.push({ playerIds: big, body: jackpot ? "JACKPOT! Você acertou os 6 números!" : "Você acertou 4+ números! Abra sua Caixa de Presentes." });
  return jackpot;
}

async function runConsolation(tx: Prisma.TransactionClient, cfg: Zl27Config, notify: Notify[]) {
  // Elegível: usou ao menos EVENT_DAYS bilhetes no total (dias distintos ou não). Peso igual.
  const eligible = await tx.zl27Bet.groupBy({ by: ["playerId"], _count: { _all: true }, having: { playerId: { _count: { gte: EVENT_DAYS } } } });
  const winner = eligible.length ? eligible[randomInt(eligible.length)].playerId : null;
  await tx.zl27Consolation.create({ data: { id: 1, playerId: winner, eligibleCount: eligible.length } });
  if (winner) {
    await tx.playerGift.createMany({ data: await rewardGifts(tx, winner, cfg.consolation.rewards, `🌟 ${cfg.eventName} · ${cfg.consolation.name}`, { zl27Consolation: true }) });
    notify.push({ playerIds: [winner], body: "Você venceu o sorteio de consolação da Temporada 2!" });
  }
  return { winner, eligibleCount: eligible.length };
}

async function sendNotifications(notify: Notify[], cfg: Zl27Config) {
  for (const n of notify) {
    const users = await prisma.player.findMany({ where: { id: { in: n.playerIds } }, select: { userId: true } });
    await sendNotificationToUsers(users.map((u) => u.userId), { title: `🎆 ${cfg.eventName}`, body: n.body, url: "/zikaloot-2027", category: "OUTROS" }).catch(() => null);
  }
}

// ── Avisos no topo do site ("Professor Enguiça informa:"). Só no evento real (settleDueDraws não roda em teste).
async function announce(event: string, message: string, ttlHours: number, priority = 12) {
  try {
    const { count } = await prisma.pushNotificationMarker.createMany({ data: [{ eventKey: `zl27-ticker:${event}` }], skipDuplicates: true });
    if (count !== 1) return; // 1 vez por evento
    await publishLeagueTicker({ type: "ZIKALOOT_2027", message, href: "/zikaloot-2027", eventKey: `zl27:${event}`, priority, ttlHours });
  } catch (e) {
    console.error("[ZikaLoot2027] aviso no topo falhou", event, e);
  }
}

async function announceSettled(drawnSlots: number[], consolation: boolean, now: Date) {
  if (drawnSlots.length && drawnSlots[0] === 0) {
    await announce("start", "a ZikaLoot 2027 começou! Pegue sua Faísca de boas-vindas, escolha 8 números e concorra a cada 2 horas.", 24, 14);
  }
  if (drawnSlots.length) {
    const big = await prisma.zl27Bet.findMany({ where: { slot: { in: drawnSlots }, hits: { gte: 4 } }, select: { playerId: true, slot: true, hits: true } });
    const names = new Map((await prisma.player.findMany({ where: { id: { in: big.map((b) => b.playerId) } }, select: { id: true, displayName: true } })).map((p) => [p.id, p.displayName]));
    for (const b of big.sort((x, y) => (y.hits ?? 0) - (x.hits ?? 0))) {
      const who = names.get(b.playerId) ?? "Um treinador";
      if (b.hits === DRAW_COUNT) await announce(`jackpot:${b.slot}`, `🏆 JACKPOT! ${who} acertou os 6 números no sorteio #${b.slot + 1} da ZikaLoot 2027 e levou o prêmio máximo. O evento está encerrado!`, 72, 30);
      else await announce(`big:${b.slot}:${b.playerId}`, `${who} acertou ${b.hits} números no sorteio #${b.slot + 1} da ZikaLoot 2027! Será que o JACKPOT sai logo?`, 6, b.hits === 5 ? 20 : 12);
    }
  }
  if (now.getTime() >= EVENT_END.getTime() - 24 * 3600_000 && now < EVENT_END) {
    await announce("last-day", "último dia da ZikaLoot 2027! Use suas Faíscas: quem usou 16 ou mais concorre ao prêmio de consolação.", 24, 14);
  }
  if (consolation) {
    const c = await prisma.zl27Consolation.findUnique({ where: { id: 1 } });
    const who = c?.playerId ? (await prisma.player.findUnique({ where: { id: c.playerId }, select: { displayName: true } }))?.displayName : null;
    await announce("consolation", who
      ? `a ZikaLoot 2027 terminou sem JACKPOT, e ${who} venceu o sorteio de consolação entre ${c!.eligibleCount} treinadores. Parabéns!`
      : "a ZikaLoot 2027 terminou. Ninguém acertou os 6 números e ninguém usou Faíscas suficientes para a consolação.", 48, 20);
  }
}

const settleLock = (tx: Prisma.TransactionClient) => tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext('zl27-settle')) AS locked`;

/** Apaga tudo criado no modo teste (antes do início). Idempotente. */
export async function wipeTestData(tx: Prisma.TransactionClient, before = EVENT_START) {
  await tx.zl27Draw.deleteMany({ where: { drawnAt: { lt: before } } });
  await tx.zl27Bet.deleteMany({ where: { createdAt: { lt: before } } });
  await tx.zl27TicketGrant.deleteMany({ where: { createdAt: { lt: before } } });
  await tx.zl27Consolation.deleteMany({ where: { drawnAt: { lt: before } } });
}

// ── Liquidação pelo relógio (cron + página). Idempotente. ────────────────────
export async function settleDueDraws(now = new Date()) {
  if (isTestMode(now)) return;
  const notify: Notify[] = [];
  const drawnSlots: number[] = [];
  let consolation = false;
  const cfg = await getZl27Config();

  await prisma.$transaction(async (tx) => {
    const [{ locked }] = await settleLock(tx);
    if (!locked) return;
    await wipeTestData(tx);

    const last = await tx.zl27Draw.findFirst({ orderBy: { slot: "desc" } });
    if (last?.jackpot) return;
    for (let slot = (last?.slot ?? -1) + 1; slot <= LAST_SLOT && slotDrawAt(slot) <= now; slot++) {
      drawnSlots.push(slot);
      if (await drawSlot(tx, slot, drawNumbers(), cfg, notify)) return;
    }
    const final = await tx.zl27Draw.findUnique({ where: { slot: LAST_SLOT } });
    if (final && !final.jackpot && !(await tx.zl27Consolation.findUnique({ where: { id: 1 } }))) { await runConsolation(tx, cfg, notify); consolation = true; }
  }, { timeout: 60_000 });

  await sendNotifications(notify, cfg);
  await announceSettled(drawnSlots, consolation, now);
}

// ── Debug (admin, só no modo teste) ──────────────────────────────────────────
export async function debugDrawNow(numbers: number[]) {
  const cfg = await getZl27Config();
  const notify: Notify[] = [];
  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('zl27-settle'))`;
    if (await tx.zl27Draw.findFirst({ where: { jackpot: true } })) throw new Error("Já houve jackpot no teste. Zere os dados para continuar.");
    const slot = await currentOpenSlot(new Date(), tx);
    if (slot === null) throw new Error("Todos os sorteios de teste já foram feitos. Zere os dados.");
    const jackpot = await drawSlot(tx, slot, [...numbers].sort((a, b) => a - b), cfg, notify);
    return { slot, jackpot };
  }, { timeout: 30_000, maxWait: 10_000 });
  await sendNotifications(notify, cfg);
  return result;
}

export async function debugConsolation(dryRun: boolean) {
  const cfg = await getZl27Config();
  if (dryRun) {
    const eligible = await prisma.zl27Bet.groupBy({ by: ["playerId"], _count: { _all: true }, having: { playerId: { _count: { gte: EVENT_DAYS } } } });
    const names = await prisma.player.findMany({ where: { id: { in: eligible.map((e) => e.playerId) } }, select: { displayName: true } });
    return { eligibleCount: eligible.length, names: names.map((n) => n.displayName), winner: null };
  }
  const notify: Notify[] = [];
  const res = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('zl27-settle'))`;
    if (await tx.zl27Consolation.findUnique({ where: { id: 1 } })) throw new Error("Consolação de teste já executada. Zere os dados para repetir.");
    return runConsolation(tx, cfg, notify);
  }, { timeout: 30_000, maxWait: 10_000 });
  await sendNotifications(notify, cfg);
  const winner = res.winner ? (await prisma.player.findUnique({ where: { id: res.winner }, select: { displayName: true } }))?.displayName ?? null : null;
  return { eligibleCount: res.eligibleCount, names: [], winner };
}
