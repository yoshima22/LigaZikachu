import { prisma } from "@/lib/prisma";
import { WEEKLY_BOX_KIND } from "@/lib/weekly-league-prizes";

export type WeeklyBoxView = { id: string; title: string; message: string; rank: number };

/** Caixa da Liga Semanal ainda fechada, para abrir em qualquer página. */
export async function getWeeklyBoxPopup(playerId: string): Promise<WeeklyBoxView | null> {
  const [box] = await prisma.$queryRaw<(WeeklyBoxView & { hide: boolean })[]>`
    SELECT g.id, g.title, COALESCE(g.description, '') AS message, COALESCE((g.payload->>'rank')::int, 99) AS rank, p."hideLeagueResults" AS hide
    FROM player_gifts g JOIN players p ON p.id = g."playerId"
    WHERE g."playerId" = ${playerId} AND g.status = 'UNCLAIMED' AND g.payload->>'rewardKind' = ${WEEKLY_BOX_KIND}
    ORDER BY g."createdAt" ASC LIMIT 1`;
  if (!box) return null;
  const { hide, ...view } = box;
  // Quem esconde resultados não vê a colocação antes de abrir.
  return hide ? { ...view, title: "Caixa da Liga Semanal", message: "Sua caixa da semana chegou. Ao abrir, os prêmios podem revelar sua colocação.", rank: 99 } : view;
}
