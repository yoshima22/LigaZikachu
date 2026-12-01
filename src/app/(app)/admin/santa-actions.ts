"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { readConfig } from "@/lib/amigo-oculto/core";
import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { sanitizeLateChance, sanitizeSantaOverrides, santaTables } from "@/lib/papai-noel-prizes";
import { SANTA_EXPIRE_MIN, SANTA_LATE_PRIZES, SANTA_SETTING_KEY, isSantaActive, type SantaSetting } from "@/lib/papai-noel";

/** Liga/desliga o Papai Noel. O jogador vê a mudança em até ~30 s (cache em memória do layout). */
export async function saveSantaSettingAction(input: SantaSetting): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await requirePlatformAdmin();
    const value = { enabled: input.enabled === true, ignoreWindow: input.ignoreWindow === true, prizes: sanitizeSantaOverrides(input.prizes), lateChance: sanitizeLateChance(input.lateChance) };
    // Cada tabela precisa de ao menos um prêmio com peso (a especial só se a chance de uso for maior que 0).
    const t = santaTables(value.prizes, value.lateChance);
    if (!t.normal.some((p) => p.weight > 0)) return { ok: false, error: "A tabela normal precisa ter ao menos um prêmio com peso maior que 0." };
    if (value.lateChance > 0 && !t.late.some((p) => p.weight > 0)) return { ok: false, error: "A tabela de atraso precisa ter ao menos um prêmio com peso maior que 0 (ou zere a chance de usá-la)." };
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

export type SantaDebugData = {
  active: boolean;
  me: { nextAvailableAt: string; lastClaimAt: string; lastPrize: string | null; totalClaims: number } | null;
  stats: { players: number; claims: number; byPrize: Record<string, number> };
  /** Próximo início de passagem entre todos os jogadores (futuro) e quantos estão com a passagem aberta agora. */
  nextGlobalAt: string | null;
  openNow: number;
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
    const names = [...new Set(SANTA_LATE_PRIZES.flatMap((p) => (p.kind === "ITEM" ? [p.item] : [])))];
    const now = new Date();
    const [active, mine, agg, groups, have, nextG, openNow, editions] = await Promise.all([
      isSantaActive(),
      player ? prisma.santaClaim.findUnique({ where: { playerId: player.id } }) : null,
      prisma.santaClaim.aggregate({ _count: { _all: true }, _sum: { totalClaims: true } }),
      prisma.santaClaim.groupBy({ by: ["lastPrize"], _count: { _all: true } }),
      prisma.shopItem.findMany({ where: { name: { in: names } }, select: { name: true } }),
      prisma.santaClaim.findFirst({ where: { nextAvailableAt: { gt: now } }, orderBy: { nextAvailableAt: "asc" }, select: { nextAvailableAt: true } }),
      prisma.santaClaim.count({ where: { nextAvailableAt: { lte: now, gte: new Date(now.getTime() - SANTA_EXPIRE_MIN * 60_000) } } }),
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
        nextGlobalAt: nextG?.nextAvailableAt.toISOString() ?? null,
        openNow,
        bonusCanes: ed ? Math.floor(Number(readConfig(ed.configJson).bonusCanes) || 0) : null,
        missingItems: names.filter((n) => !haveSet.has(n)),
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Erro ao carregar." };
  }
}
