// Quem entra na Liga Semanal. "Elegível" vale para continuar na liga; a inscrição automática ainda respeita a preferência do jogador.
import { currentSeason, eventStart, seasonModeApplies } from "@/lib/season-mode";
import { Role, UserStatus, type Prisma } from "@prisma/client";
import { isStandbyActive } from "@/lib/account-standby";
import { assignTiers, WEEKLY_TIERS_START } from "@/lib/weekly-league-tiers";
import { MIN_WEEKLY_LEAGUE_MASCOTS } from "./constants";

// ponytail: marcador em Player.notes (como o standby) para não exigir migration; vira coluna se surgirem mais preferências.
const AUTO_ENROLL_OFF = "[LZ_NO_AUTO_WEEKLY_LEAGUE]";

export const isAutoEnrollOff = (notes: string | null | undefined) => !!notes?.includes(AUTO_ENROLL_OFF);

export function setAutoEnrollInNotes(notes: string | null, enabled: boolean): string | null {
  const cleaned = (notes ?? "").replaceAll(AUTO_ENROLL_OFF, "").trim();
  if (enabled) return cleaned || null;
  return cleaned ? `${cleaned}\n${AUTO_ENROLL_OFF}` : AUTO_ENROLL_OFF;
}

export function activeWeeklyPlayerWhere() {
  return {
    active: true,
    casualMode: false,
    user: { role: { notIn: [Role.ADMIN, Role.SUPER_ADMIN] }, status: UserStatus.ACTIVE },
  };
}

export async function findEligibleWeeklyPlayers(client: Pick<Prisma.TransactionClient, "player">, weekStart: Date, now = new Date()) {
  const players = await client.player.findMany({
    where: activeWeeklyPlayerWhere(),
    select: { id: true, notes: true, seasonModeSince: true, _count: { select: { mascots: true } } },
  });
  // Quem começou a liga no modo temporada atual só conta os mascotes desta temporada.
  const seasonal = players.filter((player) => seasonModeApplies(player.seasonModeSince, eventStart(weekStart))).map((player) => player.id);
  const seasonCounts = new Map(seasonal.length ? (await client.player.findMany({
    where: { id: { in: seasonal } },
    select: { id: true, _count: { select: { mascots: { where: { season: currentSeason() } } } } },
  })).map((player) => [player.id, player._count.mascots]) : []);
  return players.filter((player) => !isStandbyActive(player.notes, now) && (seasonCounts.get(player.id) ?? player._count.mascots) >= MIN_WEEKLY_LEAGUE_MASCOTS);
}

export async function findAutoEnrollPlayers(client: Pick<Prisma.TransactionClient, "player">, weekStart: Date, now = new Date()) {
  return (await findEligibleWeeklyPlayers(client, weekStart, now)).filter((player) => !isAutoEnrollOff(player.notes)).map((player) => ({ id: player.id }));
}

/** Ordem oficial da tabela: divisão, pontos e desempates. */
export const WEEKLY_STANDINGS_ORDER = [
  { tier: "asc" },
  { points: "desc" },
  { wins: "desc" },
  { damageDealt: "desc" },
  { survivorsScore: "desc" },
  { damageTaken: "asc" },
] satisfies Prisma.WeeklyMascotLeagueParticipantOrderByWithRelationInput[];

/** Divisão de cada jogador na liga que começa em `weekStart`, pelo resultado da última liga encerrada. */
export async function planWeeklyTiers(client: Pick<Prisma.TransactionClient, "weeklyMascotLeague" | "weeklyMascotLeagueParticipant">, weekStart: Date, playerIds: string[]) {
  const previousLeague = await client.weeklyMascotLeague.findFirst({
    where: { status: "FINISHED", weekStart: { lt: weekStart } },
    orderBy: { weekStart: "desc" },
    select: { participants: { orderBy: WEEKLY_STANDINGS_ORDER, select: { playerId: true, tier: true } } },
  });
  const previous = previousLeague?.participants ?? [];
  const played = new Set(previous.map((p) => p.playerId));
  const history = await client.weeklyMascotLeagueParticipant.findMany({
    where: { playerId: { in: playerIds.filter((id) => !played.has(id)) }, tier: { not: null }, league: { weekStart: { lt: weekStart } } },
    orderBy: { league: { weekStart: "asc" } },
    select: { playerId: true, tier: true },
  });
  return assignTiers(playerIds, previous, new Map(history.map((p) => [p.playerId, p.tier!])));
}

/**
 * Inscreve jogadores na liga, já na divisão certa. Com a liga montada, quem chega
 * depois entra na última divisão para não mexer nas outras.
 */
export async function enrollWeeklyPlayers(tx: Prisma.TransactionClient, league: { id: string; weekStart: Date }, playerIds: string[]) {
  if (!playerIds.length) return;
  const enrolled = await tx.weeklyMascotLeagueParticipant.findMany({ where: { leagueId: league.id }, select: { tier: true } });
  let tierOf: (playerId: string) => string | null = () => null;
  if (enrolled.length) {
    const last = enrolled.map((p) => p.tier).sort().at(-1) ?? null;
    tierOf = () => last;
  } else if (league.weekStart >= WEEKLY_TIERS_START) {
    const tiers = await planWeeklyTiers(tx, league.weekStart, playerIds);
    tierOf = (playerId) => tiers.get(playerId) ?? null;
  }
  const now = new Date();
  await tx.weeklyMascotLeagueParticipant.createMany({
    data: playerIds.map((playerId) => ({ leagueId: league.id, playerId, tier: tierOf(playerId), updatedAt: now })),
    skipDuplicates: true,
  });
}
