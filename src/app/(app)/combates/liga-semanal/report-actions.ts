"use server";

import { getAppSession, getSessionPlayer } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { mascotTypes } from "@/lib/mascot-data";
import { buildWeeklyReport, type ReportMatch } from "@/lib/weekly-league-report";

/** Relatório do próprio jogador. Sem `leagueId`, usa a liga mais recente em que ele já lutou. */
export async function getWeeklyReportAction(leagueId?: string) {
  const session = await getAppSession();
  const player = session?.user ? await getSessionPlayer(session.user.id) : null;
  if (!player) return { error: "Sessão expirada. Entre de novo." };
  const mine = { OR: [{ playerAId: player.id }, { playerBId: player.id }] };
  try {
    const leagues = await prisma.weeklyMascotLeague.findMany({
      where: { matches: { some: { ...mine, status: "RESOLVED" } } },
      orderBy: { weekStart: "desc" }, take: 6, select: { id: true, weekStart: true, weekEnd: true },
    });
    const league = leagueId ? leagues.find((l) => l.id === leagueId) : leagues[0];
    if (!league) return { leagues: [], leagueId: null, hidden: 0, report: null };

    const [all, pref] = await Promise.all([
      prisma.weeklyMascotLeagueMatch.findMany({
        where: { leagueId: league.id, ...mine, status: { in: ["RESOLVED", "WO", "BYE"] } },
        select: { id: true, battleDate: true, battleSlot: true, status: true, playerAId: true, playerBId: true, winnerId: true, isDraw: true, playerASurvivors: true, playerBSurvivors: true, playerADamageDealt: true, playerBDamageDealt: true, resultJson: true, replayJson: true },
      }),
      prisma.player.findUnique({ where: { id: player.id }, select: { hideLeagueResults: true } }),
    ]);
    // Quem esconde resultados não pode levar spoiler aqui: as lutas de hoje ainda fechadas ficam de fora.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const fromToday = pref?.hideLeagueResults ? all.filter((m) => m.battleDate === today && m.status !== "BYE").map((m) => m.id) : [];
    const revealed = fromToday.length ? await prisma.weeklyMascotLeagueResultReveal.findMany({ where: { playerId: player.id, matchId: { in: fromToday } }, select: { matchId: true } }) : [];
    const hidden = new Set(fromToday.filter((id) => !revealed.some((r) => r.matchId === id)));
    const matches = all.filter((m) => !hidden.has(m.id)) as ReportMatch[];

    const opponentIds = [...new Set(matches.flatMap((m) => [m.playerAId, m.playerBId]).filter((id): id is string => Boolean(id) && id !== player.id))];
    const mascotIds = [...new Set(matches.flatMap((m) => {
      const lineups = m.resultJson as { lineupA?: { id: string }[]; lineupB?: { id: string }[] } | null;
      return ((m.playerAId === player.id ? lineups?.lineupA : lineups?.lineupB) ?? []).map((x) => x.id);
    }))];
    const [opponents, mascots] = await Promise.all([
      prisma.player.findMany({ where: { id: { in: opponentIds } }, select: { id: true, displayName: true } }),
      prisma.mascot.findMany({ where: { id: { in: mascotIds } }, select: { id: true, pokemonId: true, primaryTypeOverride: true, secondaryTypeOverride: true } }),
    ]);
    return {
      leagues: leagues.map((l) => ({ id: l.id, weekStart: l.weekStart.toISOString(), weekEnd: l.weekEnd.toISOString() })),
      leagueId: league.id, hidden: hidden.size,
      report: buildWeeklyReport(matches, player.id, new Map(opponents.map((o) => [o.id, o.displayName])), new Map(mascots.map((m) => [m.id, mascotTypes(m)]))),
    };
  } catch (error) {
    console.error("[weekly-report]", error);
    return { error: "Não foi possível montar o relatório. Tente de novo." };
  }
}
