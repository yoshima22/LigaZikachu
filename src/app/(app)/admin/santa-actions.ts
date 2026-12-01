"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { readConfig } from "@/lib/amigo-oculto/core";
import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { applySantaOverrides, sanitizeExtraSlots, sanitizeSantaOverrides, santaPhaseTotal } from "@/lib/papai-noel-prizes";
import { extraSlotDates, getSantaSettingFresh, santaGlobalState, ALL_SANTA_PRIZES, SANTA_SETTING_KEY, isSantaActive, type SantaSetting } from "@/lib/papai-noel";

/** Liga/desliga o Papai Noel. O jogador vê a mudança em até ~30 s (cache em memória do layout). */
export async function saveSantaSettingAction(input: SantaSetting): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await requirePlatformAdmin();
    const value = { enabled: input.enabled === true, ignoreWindow: input.ignoreWindow === true, prizes: sanitizeSantaOverrides(input.prizes), extraSlots: sanitizeExtraSlots(input.extraSlots) };
    // Cada coluna (na hora / atrasado) precisa ter ao menos um prêmio com chance.
    const list = applySantaOverrides(value.prizes);
    if (santaPhaseTotal(list, false) <= 0) return { ok: false, error: 'A coluna "Na hora" precisa ter ao menos um prêmio com chance maior que 0.' };
    if (santaPhaseTotal(list, true) <= 0) return { ok: false, error: 'A coluna "Atrasado" precisa ter ao menos um prêmio com chance maior que 0.' };
    await prisma.appSetting.upsert({ where: { key: SANTA_SETTING_KEY }, create: { key: SANTA_SETTING_KEY, value }, update: { value } });
    await prisma.auditLog.create({
      data: { actorUserId: admin.id, action: "SANTA_EVENT_SETTING", entityType: "AppSetting", entityId: SANTA_SETTING_KEY, metadata: value },
    });
    revalidatePath("/admin");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Erro ao salvar." };
  }
}

/** Soma uma passagem extra à lista que está no banco (não sobrescreve o que outra aba/script já agendou). */
export async function addSantaSlotAction(iso: string): Promise<{ ok: true; extraSlots: string[] } | { ok: false; error: string }> {
  try {
    const admin = await requirePlatformAdmin();
    const cur = await getSantaSettingFresh();
    const extraSlots = sanitizeExtraSlots([...(cur.extraSlots ?? []), iso]);
    if (!extraSlots.includes(new Date(iso).toISOString())) return { ok: false, error: "Horário inválido." };
    const value = { ...cur, extraSlots };
    await prisma.appSetting.upsert({ where: { key: SANTA_SETTING_KEY }, create: { key: SANTA_SETTING_KEY, value }, update: { value } });
    await prisma.auditLog.create({ data: { actorUserId: admin.id, action: "SANTA_EVENT_SETTING", entityType: "AppSetting", entityId: SANTA_SETTING_KEY, metadata: value } });
    revalidatePath("/admin");
    return { ok: true, extraSlots };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Erro ao agendar." };
  }
}

export type SantaDebugData = {
  active: boolean;
  me: { nextAvailableAt: string; lastClaimAt: string; lastPrize: string | null; totalClaims: number } | null;
  stats: { players: number; claims: number; byPrize: Record<string, number> };
  /** Passagens sincronizadas (iguais para todos): a aberta agora (se houver), quantos já pegaram e as próximas. */
  current: { start: string; phase: "normal" | "late"; claimed: number } | null;
  upcoming: string[];
  /** Bengalas extras dadas pelo Papai Noel na edição publicada em contagem. */
  bonusCanes: number | null;
  /** Itens da tabela especial sem cadastro na loja (não saem no sorteio até existirem). */
  missingItems: string[];
};

/** Leitura para o debug visual do painel (só admin; nada é gravado). */
export async function getSantaDebugAction(): Promise<{ ok: true; data: SantaDebugData } | { ok: false; error: string }> {
  try {
    const admin = await requirePlatformAdmin();
    const player = await prisma.player.findUnique({ where: { userId: admin.id }, select: { id: true } });
    const names = [...new Set(ALL_SANTA_PRIZES.flatMap((p) => (p.kind === "ITEM" ? [p.item] : [])))];
    const now = new Date();
    const cfg = await getSantaSettingFresh();
    const g = santaGlobalState(now, extraSlotDates(cfg.extraSlots));
    const [active, mine, agg, groups, have, claimed, editions] = await Promise.all([
      isSantaActive(),
      player ? prisma.santaClaim.findUnique({ where: { playerId: player.id } }) : null,
      prisma.santaClaim.aggregate({ _count: { _all: true }, _sum: { totalClaims: true } }),
      prisma.santaClaim.groupBy({ by: ["lastPrize"], _count: { _all: true } }),
      prisma.shopItem.findMany({ where: { name: { in: names } }, select: { name: true } }),
      g.current ? prisma.santaClaim.count({ where: { totalClaims: { gt: 0 }, lastClaimAt: { gte: g.current.start } } }) : Promise.resolve(0),
      prisma.secretSantaEdition.findMany({ where: { phase: "COLLECTING" }, select: { configJson: true }, orderBy: { createdAt: "desc" }, take: 10 }),
    ]);
    const ed = editions.find((e) => readConfig(e.configJson).published);
    const haveSet = new Set(have.map((i) => i.name));
    return {
      ok: true,
      data: {
        active,
        me: mine ? { nextAvailableAt: mine.nextAvailableAt.toISOString(), lastClaimAt: mine.lastClaimAt.toISOString(), lastPrize: mine.lastPrize, totalClaims: mine.totalClaims } : null,
        stats: { players: agg._count._all, claims: agg._sum.totalClaims ?? 0, byPrize: Object.fromEntries(groups.filter((g) => g.lastPrize).map((g) => [g.lastPrize!, g._count._all])) },
        current: g.current ? { start: g.current.start.toISOString(), phase: g.current.phase as "normal" | "late", claimed } : null,
        upcoming: g.upcoming.map((d) => d.toISOString()),
        bonusCanes: ed ? Math.floor(Number(readConfig(ed.configJson).bonusCanes) || 0) : null,
        missingItems: names.filter((n) => !haveSet.has(n)),
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Erro ao carregar." };
  }
}
