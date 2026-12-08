import { prisma } from "@/lib/prisma";
import { isUpdate1209Live } from "@/lib/update-2026-12-09";

/** Só passes "Passe Apoiador…" contam; Iniciante e passes de evento (ex.: Trapaça) ficam de fora. */
export const SUPPORTER_PASS_LABEL_PREFIX = "Passe Apoiador";

export async function hasActiveSupporterPass(playerId: string): Promise<boolean> {
  const pass = await prisma.supporterPass.findFirst({
    where: { playerId, active: true, revokedAt: null, expiresAt: { gt: new Date() }, startsAt: { lte: new Date() }, passLabel: { startsWith: SUPPORTER_PASS_LABEL_PREFIX } },
    select: { id: true },
  });
  return Boolean(pass);
}

/** Benefícios do Passe Apoiador agendados para 09/12/2026. Falso antes da virada. */
export async function supporterPerks(playerId: string): Promise<{ supporter: boolean; freeSus: boolean; labAnalysisDiscount: number }> {
  const supporter = isUpdate1209Live() && (await hasActiveSupporterPass(playerId));
  return { supporter, freeSus: supporter, labAnalysisDiscount: supporter ? 0.5 : 0 };
}

/** Custo (ZC) do SUS por mascote para o jogador. */
export async function susCostFor(playerId: string, baseCost: number) {
  return (await supporterPerks(playerId)).freeSus ? 0 : baseCost;
}

export const LAB_KEEP_STATS_COST = 75;
export const LAB_KEEP_STATS_COST_SUPPORTER = 40;
