"use server";

import { eventStart, SEASON_MODE_BLOCKED, seasonFilter } from "@/lib/season-mode";
import { playerSeasonFilter } from "@/lib/season-mode-server";
import { revalidatePath, revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { weeklyLeagueKey } from "@/lib/weekly-league-key";
import { loadLeagueAbilities } from "@/lib/league-abilities";
import { bumpRecap, leagueEffectCounts, type RecapDelta } from "@/lib/player-recap";
import { getAppSession, getSessionPlayer } from "@/lib/session";
import { isAdmin } from "@/lib/auth/permissions";
import { WEEKLY_MODIFIERS, LEAGUE_ITEMS, MIN_WEEKLY_LEAGUE_MASCOTS } from "./constants";
import { activeWeeklyPlayerWhere, enrollWeeklyPlayers, findAutoEnrollPlayers, findEligibleWeeklyPlayers, isAutoEnrollOff, setAutoEnrollInNotes, WEEKLY_STANDINGS_ORDER } from "./enrollment";
import { toLeagueMascot, runLeagueCombat } from "@/lib/league-combat";
import { recordLeagueBattleProgress } from "@/lib/training-journeys";
import { pairWithinTiers, tierZone, weeklyTier, withTierRank } from "@/lib/weekly-league-tiers";
import { getCombatRoleLabel, defaultCombatRoleFor, normalizeCombatRole } from "@/lib/combat-roles";
import { canSelectTrainingStance } from "@/lib/training-journey-state";
import { getPokemonName } from "@/lib/mascot-data";
import type { WeeklyModifier } from "./constants";
import { GiftType, Role, UserStatus, ZikaCoinTxType, type Prisma } from "@prisma/client";
import { settleWeeklyLeagueBets } from "@/lib/zikabet-settle";
import { creditCoins } from "@/lib/zikacoins";
import { rollWeeklyLeagueBox, WEEKLY_BOX_KIND } from "@/lib/weekly-league-prizes";
import { isStandbyActive } from "@/lib/account-standby";
import { getActiveWeeklyLeagueSabotage } from "@/lib/raid-event";
import { publishLeagueTicker } from "@/lib/league-ticker";
import { sendNotificationToPlayers } from "@/lib/notifications";
import { narrateChampions, narrateFight, narrateFightDay } from "@/lib/weekly-league-narration";
import { readFight } from "@/lib/weekly-league-report";
import { getWeeklyTeamEditWindow, WEEKLY_TEAM_LOCK_MESSAGE } from "./team-edit-window";
import { isMegaEvolvedMascot, type MegaCandidate } from "@/lib/battle-divisions";
import { getBattleModeDivision } from "@/lib/battle-division-settings";
import { getOpposingBondCombatEffects, getTeamBondCombatContext } from "@/lib/mascot-bonds";
import { trackGachaObjective } from "@/lib/gacha";

function createId() { return crypto.randomUUID(); }

function getWeekBounds() {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diff);
  monday.setHours(0, 0, 0, 0);
  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);
  friday.setHours(23, 59, 59, 999);
  return { weekStart: monday, weekEnd: friday };
}

function getTodayBrt() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

const PATH = "/combates/liga-semanal";
const ADMIN_ROLES = new Set(["ADMIN", "SUPER_ADMIN"]);
type RoleRecommendMascot = {
  id: string;
  preferredCombatRole?: string | null;
  stanceUnlocks?: { stanceKey: string }[];
  statForce?: number | null;
  statAgility?: number | null;
  statVitality?: number | null;
  statInstinct?: number | null;
  statCharisma?: number | null;
};

function recommendedRolesForMascots(mascots: RoleRecommendMascot[]) {
  return Object.fromEntries(mascots.map((mascot) => [mascot.id, defaultCombatRoleFor(mascot, mascot.stanceUnlocks?.map((unlock) => unlock.stanceKey))]));
}

function resolveMascotRole(mascot: RoleRecommendMascot, roles?: Record<string, string>) {
  const unlocked = mascot.stanceUnlocks?.map((unlock) => unlock.stanceKey) ?? [];
  const stored = roles?.[mascot.id];
  return stored && canSelectTrainingStance(stored, unlocked) ? stored : defaultCombatRoleFor(mascot, unlocked);
}

// Preenchimento automático: favoritos primeiro, depois os mais fortes (status totais), nível só desempata.
type AutoFillSortable = RoleRecommendMascot & { isFavorite?: boolean | null; level?: number | null };
const statTotal = (m: AutoFillSortable) =>
  (m.statForce ?? 0) + (m.statAgility ?? 0) + (m.statVitality ?? 0) + (m.statInstinct ?? 0) + (m.statCharisma ?? 0);
function sortForAutoFill<T extends AutoFillSortable>(mascots: T[]) {
  return [...mascots].sort(
    (a, b) =>
      Number(!!b.isFavorite) - Number(!!a.isFavorite) ||
      statTotal(b) - statTotal(a) ||
      (b.level ?? 0) - (a.level ?? 0),
  );
}

function buildDivisionValidTeam<T extends MegaCandidate>(preferred: T[], fallback: T[], maxSize = 6, maxMegas = 2) {
  const selected: T[] = [];
  const seen = new Set<string>();
  let megaCount = 0;
  for (const mascot of [...preferred, ...fallback]) {
    if (seen.has(mascot.id)) continue;
    const mega = isMegaEvolvedMascot(mascot);
    if (mega && megaCount >= maxMegas) continue;
    selected.push(mascot);
    seen.add(mascot.id);
    if (mega) megaCount++;
    if (selected.length >= maxSize) break;
  }
  return selected;
}

// ── Read action (client refresh) ──────────────────────────────────────────

export async function getLeagueDataAction() {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };

  const { getLeaguePageData } = await import("./data");
  const data = await getLeaguePageData(player.id, player.displayName, isAdmin(session.user.role));

  // Feedback: se o modo casual foi ativado por ter perdido tudo por W/O na última
  // liga encerrada, avisamos o jogador (ele pode desligar o casual quando quiser).
  let casualForcedNotice = false;
  const playerFlags = await prisma.player.findUnique({ where: { id: player.id }, select: { casualMode: true } });
  if (playerFlags?.casualMode) {
    const lastFinished = await prisma.weeklyMascotLeague.findFirst({ where: { status: "FINISHED" }, orderBy: { weekEnd: "desc" }, select: { id: true } });
    if (lastFinished) {
      const ms = await prisma.weeklyMascotLeagueMatch.findMany({ where: { leagueId: lastFinished.id, OR: [{ playerAId: player.id }, { playerBId: player.id }] }, select: { status: true } });
      casualForcedNotice = ms.length > 0 && ms.every((m) => m.status === "WO");
    }
  }
  // Aviso de exclusão: jogador elegível (ativo, não-casual, sem standby) que NÃO
  // foi registrado na liga ativa por ter menos de 18 mascotes. A janela é
  // mostrada uma vez por campeonato (controle no cliente via weekKey).
  let exclusionNotice: { weekKey: string; mascotCount: number; min: number } | null = null;
  const activeLeague = await prisma.weeklyMascotLeague.findFirst({ where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, select: { id: true, weekKey: true, weekStart: true } });
  if (activeLeague) {
    const isParticipant = await prisma.weeklyMascotLeagueParticipant.findFirst({ where: { leagueId: activeLeague.id, playerId: player.id }, select: { id: true } });
    if (!isParticipant) {
      const pf = await prisma.player.findUnique({ where: { id: player.id }, select: { active: true, casualMode: true, notes: true, user: { select: { role: true, status: true } } } });
      const eligible = Boolean(pf?.active) && !pf?.casualMode
        && pf?.user?.role !== Role.ADMIN && pf?.user?.role !== Role.SUPER_ADMIN
        && pf?.user?.status === UserStatus.ACTIVE && !isStandbyActive(pf?.notes ?? null) && !isAutoEnrollOff(pf?.notes);
      if (eligible) {
        const mascotCount = await prisma.mascot.count({ where: { playerId: player.id, ...(await playerSeasonFilter(player.id, eventStart(activeLeague.weekStart))) } });
        if (mascotCount < MIN_WEEKLY_LEAGUE_MASCOTS) {
          exclusionNotice = { weekKey: activeLeague.weekKey, mascotCount, min: MIN_WEEKLY_LEAGUE_MASCOTS };
        }
      }
    }
  }

  return JSON.parse(JSON.stringify({ ...data, casualForcedNotice, exclusionNotice }));
}

// ── Create league ─────────────────────────────────────────────────────────

export async function createLeagueAction() {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };

  try {
    const weekKey = weeklyLeagueKey();
    const { weekStart, weekEnd } = getWeekBounds();

    const existing = await prisma.weeklyMascotLeague.findUnique({ where: { weekKey } });
    if (existing) return { error: `Liga ${weekKey} já existe.` };

    await prisma.$transaction(async (tx) => {
      const league = await tx.weeklyMascotLeague.create({
        data: {
          id: createId(),
          weekKey,
          weekStart,
          weekEnd,
          status: "REGISTRATION",
          updatedAt: new Date(),
        },
      });

      const allPlayers = await findAutoEnrollPlayers(tx, league.weekStart);

      await enrollWeeklyPlayers(tx, league, allPlayers.map((p) => p.id));
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro ao criar liga: ${String(err).slice(0, 200)}. A migration SQL 011 foi aplicada?` };
  }
}

export async function startWeeklyLeagueNowAction() {
  const session = await getAppSession();
  if (!session?.user || !isAdmin(session.user.role)) return { error: "Acesso restrito" };
  try {
    const weekKey = weeklyLeagueKey();
    const battleDate = getTodayBrt();
    const modifier = WEEKLY_MODIFIERS[[...battleDate].reduce((sum, char) => sum + char.charCodeAt(0), 0) % WEEKLY_MODIFIERS.length];
    const { weekStart, weekEnd } = getWeekBounds();
    const result = await prisma.$transaction(async (tx) => {
      let league = await tx.weeklyMascotLeague.findUnique({ where: { weekKey } });
      if (league?.status === "FINISHED" || league?.status === "CANCELLED") {
        await tx.weeklyMascotLeagueMatch.deleteMany({ where: { leagueId: league.id } });
        await tx.weeklyMascotLeagueDailyTeam.deleteMany({ where: { leagueId: league.id } });
        await tx.weeklyMascotLeagueBattleItem.deleteMany({ where: { leagueId: league.id } });
        await tx.weeklyMascotLeagueMascotStats.deleteMany({ where: { leagueId: league.id } });
        await tx.weeklyMascotLeagueParticipant.deleteMany({ where: { leagueId: league.id } });
        await tx.weeklyMascotLeague.delete({ where: { id: league.id } });
        league = null;
      }
      if (!league) {
        league = await tx.weeklyMascotLeague.create({ data: { id: createId(), weekKey, weekStart, weekEnd, status: "ACTIVE", modifierJson: { ...modifier, dailyDate: battleDate, dailyHistory: [modifier.id] }, updatedAt: new Date() } });
      } else {
        const stored = (league.modifierJson ?? {}) as Record<string, unknown>;
        league = await tx.weeklyMascotLeague.update({ where: { id: league.id }, data: { status: "ACTIVE", modifierJson: stored.dailyDate === battleDate ? undefined : { ...modifier, dailyDate: battleDate, dailyHistory: [...(Array.isArray(stored.dailyHistory) ? stored.dailyHistory : []), modifier.id].slice(-5) }, updatedAt: new Date() } });
      }
      const activePlayers = await findAutoEnrollPlayers(tx, league.weekStart);
      await enrollWeeklyPlayers(tx, league, activePlayers.map((player) => player.id));
      return { leagueId: league.id, participants: activePlayers.length, modifier: modifier.name };
    });
    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true, ...result };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Nao foi possivel iniciar a Liga." };
  }
}

// ── Cancel league ─────────────────────────────────────────────────────────

export async function cancelLeagueAction(leagueId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    const league = await prisma.weeklyMascotLeague.findUnique({ where: { id: leagueId } });
    if (!league) return { error: "Liga não encontrada" };
    if (league.status === "FINISHED") return { error: "Liga já encerrada, não pode cancelar." };
    if (league.status === "CANCELLED") return { error: "Liga já está cancelada." };

    await prisma.$transaction(async (tx) => {
      await tx.weeklyMascotLeagueMatch.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueDailyTeam.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueBattleItem.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueMascotStats.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueParticipant.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeague.update({
        where: { id: leagueId },
        data: { status: "CANCELLED", updatedAt: new Date() },
      });
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro ao cancelar: ${String(err).slice(0, 200)}` };
  }
}

// ── Delete league (remove completely) ─────────────────────────────────────

export async function deleteLeagueAction(leagueId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    await prisma.$transaction(async (tx) => {
      await tx.weeklyMascotLeagueMatch.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueDailyTeam.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueBattleItem.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueMascotStats.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueParticipant.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeague.delete({ where: { id: leagueId } });
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro ao excluir: ${String(err).slice(0, 200)}` };
  }
}

// ── Purge admins from current league ──────────────────────────────────────

export async function purgeAdminsFromLeagueAction(leagueId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    const adminPlayers = await prisma.player.findMany({
      where: { user: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } },
      select: { id: true },
    });
    const adminIds = adminPlayers.map(p => p.id);
    if (adminIds.length === 0) return { success: true, removed: 0 };

    await prisma.$transaction(async (tx) => {
      await tx.weeklyMascotLeagueMatch.deleteMany({
        where: { leagueId, OR: [{ playerAId: { in: adminIds } }, { playerBId: { in: adminIds } }] },
      });
      await tx.weeklyMascotLeagueDailyTeam.deleteMany({
        where: { leagueId, playerId: { in: adminIds } },
      });
      await tx.weeklyMascotLeagueBattleItem.deleteMany({
        where: { leagueId, playerId: { in: adminIds } },
      });
      await tx.weeklyMascotLeagueMascotStats.deleteMany({
        where: { leagueId, ownerId: { in: adminIds } },
      });
      await tx.weeklyMascotLeagueParticipant.deleteMany({
        where: { leagueId, playerId: { in: adminIds } },
      });
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true, removed: adminIds.length };
  } catch (err) {
    return { error: `Erro: ${String(err).slice(0, 200)}` };
  }
}

// ── Purge inactive/deleted players from current league ───────────────────

export async function purgeInactivePlayersAction(leagueId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    const participants = await prisma.weeklyMascotLeagueParticipant.findMany({
      where: { leagueId },
      select: { playerId: true },
    });
    const playerIds = participants.map(p => p.playerId);
    if (playerIds.length === 0) return { success: true, removed: 0 };

    // Find players that still exist and are valid (ativos, não-casual, sem standby
    // e com ao menos MIN_WEEKLY_LEAGUE_MASCOTS mascotes).
    const validPlayersRaw = await prisma.player.findMany({
      where: { id: { in: playerIds }, ...activeWeeklyPlayerWhere() },
      select: { id: true, notes: true, _count: { select: { mascots: true } } },
    });
    const validPlayers = validPlayersRaw.filter((player) => !isStandbyActive(player.notes) && player._count.mascots >= MIN_WEEKLY_LEAGUE_MASCOTS);
    const validIds = new Set(validPlayers.map(p => p.id));
    const invalidIds = playerIds.filter(id => !validIds.has(id));

    if (invalidIds.length === 0) return { success: true, removed: 0 };

    await prisma.$transaction(async (tx) => {
      await tx.weeklyMascotLeagueMatch.deleteMany({
        where: { leagueId, OR: [{ playerAId: { in: invalidIds } }, { playerBId: { in: invalidIds } }] },
      });
      await tx.weeklyMascotLeagueDailyTeam.deleteMany({
        where: { leagueId, playerId: { in: invalidIds } },
      });
      await tx.weeklyMascotLeagueBattleItem.deleteMany({
        where: { leagueId, playerId: { in: invalidIds } },
      });
      await tx.weeklyMascotLeagueMascotStats.deleteMany({
        where: { leagueId, ownerId: { in: invalidIds } },
      });
      await tx.weeklyMascotLeagueParticipant.deleteMany({
        where: { leagueId, playerId: { in: invalidIds } },
      });
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true, removed: invalidIds.length };
  } catch (err) {
    return { error: `Erro: ${String(err).slice(0, 200)}` };
  }
}

// ── Inscrição automática (preferência do jogador) ─────────────────────────

/** Vale para as próximas ligas: quem já está na liga atual continua nela até o fim. */
export async function setAutoEnrollAction(enabled: boolean): Promise<{ ok: boolean; error?: string }> {
  const session = await getAppSession();
  if (!session?.user) return { ok: false, error: "Não autenticado." };
  const me = await getSessionPlayer(session.user.id);
  if (!me) return { ok: false, error: "Jogador não encontrado." };
  const player = await prisma.player.findUniqueOrThrow({ where: { id: me.id }, select: { notes: true } });
  // A condição em `notes` evita apagar uma anotação ou um standby gravado ao mesmo tempo.
  const saved = await prisma.player.updateMany({ where: { id: me.id, notes: player.notes }, data: { notes: setAutoEnrollInNotes(player.notes, enabled === true) } });
  if (saved.count === 0) return { ok: false, error: "Não foi possível salvar agora. Tente novamente." };
  revalidatePath(PATH);
  return { ok: true };
}

// ── Join league ───────────────────────────────────────────────────────────

export async function joinLeagueAction(leagueId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };

  const league = await prisma.weeklyMascotLeague.findFirst({
    where: { id: leagueId, status: { in: ["REGISTRATION", "ACTIVE"] } },
  });
  if (!league) return { error: "Liga não encontrada ou encerrada" };

  const existing = await prisma.weeklyMascotLeagueParticipant.findFirst({
    where: { leagueId, playerId: player.id },
  });
  if (existing) return { error: "Você já participa desta liga" };

  const mascotCount = await prisma.mascot.count({ where: { playerId: player.id, ...(await playerSeasonFilter(player.id, eventStart(league.weekStart))) } });
  if (mascotCount < MIN_WEEKLY_LEAGUE_MASCOTS) {
    return { error: `É preciso ter ao menos ${MIN_WEEKLY_LEAGUE_MASCOTS} mascotes para disputar a Liga Semanal (você tem ${mascotCount}).` };
  }

  await prisma.$transaction((tx) => enrollWeeklyPlayers(tx, league, [player.id]));

  revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
  return { success: true };
}

// ── Generate daily matchups (preview before battles) ──────────────────────

// ── Chaveamento suíço: agora em @/lib/league-pairing (compartilhado com a Rush) ──

export async function getWeeklyScoutingAnalysisAction(targetPlayerId: string, matchId?: string) {
  try {
    const session = await getAppSession();
    if (!session?.user) return { error: "Não autenticado" };
    const player = await getSessionPlayer(session.user.id);
    if (!player) return { error: "Jogador não encontrado" };
    if (targetPlayerId !== player.id) {
      const allowed = await prisma.weeklyMascotLeagueMatch.findFirst({
        where: {
          ...(matchId ? { id: matchId } : { battleDate: getTodayBrt() }),
          OR: [
            { playerAId: player.id, playerBId: targetPlayerId },
            { playerAId: targetPlayerId, playerBId: player.id },
          ],
        },
        select: { id: true },
      });
      if (!allowed) return { error: "Este confronto não permite analisar esse adversário." };
    }
    const { getWeeklyScoutingAnalysis } = await import("@/lib/weekly-scouting");
    const analysis = await getWeeklyScoutingAnalysis(targetPlayerId);
    return { analysis: JSON.parse(JSON.stringify(analysis)) };
  } catch (error) {
    console.error("[weekly-scouting] Falha ao carregar análise", error);
    return { error: "Não foi possível carregar a análise. Tente novamente." };
  }
}

async function loadFacedOpponents(leagueId: string) {
  const prevMatches = await prisma.weeklyMascotLeagueMatch.findMany({
    where: { leagueId, status: { in: ["RESOLVED", "WO", "SCHEDULED"] } },
    select: { playerAId: true, playerBId: true },
  });
  const faced = new Map<string, Map<string, number>>();
  const bump = (a: string, b: string) => {
    if (!faced.has(a)) faced.set(a, new Map());
    faced.get(a)!.set(b, (faced.get(a)!.get(b) ?? 0) + 1);
  };
  for (const m of prevMatches) {
    if (!m.playerBId) continue;
    bump(m.playerAId, m.playerBId);
    bump(m.playerBId, m.playerAId);
  }
  return faced;
}

async function loadWoFreeWins(leagueId: string) {
  const wins = await prisma.weeklyMascotLeagueMatch.groupBy({
    by: ["winnerId"],
    where: { leagueId, status: "WO", winnerId: { not: null } },
    _count: { _all: true },
  });
  return new Map(wins.flatMap((entry) => entry.winnerId ? [[entry.winnerId, entry._count._all] as const] : []));
}

function calculateLeagueOdds(
  pA: { points: number; wins: number; damageDealt: number },
  pB: { points: number; wins: number; damageDealt: number },
): { oddsA: number; oddsB: number } {
  const scoreA = (pA.points * 10) + (pA.wins * 5) + (pA.damageDealt / 100);
  const scoreB = (pB.points * 10) + (pB.wins * 5) + (pB.damageDealt / 100);
  const total = scoreA + scoreB;
  if (total === 0) return { oddsA: 1.90, oddsB: 1.90 };
  const probA = scoreA / total;
  const probB = scoreB / total;
  const margin = 0.92;
  const round5 = (v: number) => Math.round(Math.round(v / 0.05) * 5) / 100;
  return {
    oddsA: Math.max(1.10, round5(probA > 0.02 ? margin / probA : 8)),
    oddsB: Math.max(1.10, round5(probB > 0.02 ? margin / probB : 8)),
  };
}

export async function generateDailyMatchupsAction(leagueId: string, forceRegenerate = false) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    const league = await prisma.weeklyMascotLeague.findFirst({ where: { id: leagueId, status: "ACTIVE" } });
    if (!league) return { error: "Liga não ativa" };

    const today = getTodayBrt();

    // Delete existing SCHEDULED (not yet resolved) if regenerating
    const existing = await prisma.weeklyMascotLeagueMatch.findMany({ where: { leagueId, battleDate: today } });
    const hasResolved = existing.some(m => m.status === "RESOLVED" || m.status === "WO");
    if (hasResolved) return { error: "A chave de hoje já possui resultados ou W.O. e não pode ser refeita sem alterar a competição." };

    if (existing.length > 0) {
      // Revert BYE points before deleting
      const byeMatches = existing.filter(m => m.status === "BYE");
      for (const bye of byeMatches) {
        await prisma.weeklyMascotLeagueParticipant.updateMany({
          where: { leagueId, playerId: bye.playerAId },
          data: { points: { decrement: 3 }, byes: { decrement: 1 }, updatedAt: new Date() },
        });
      }
      await prisma.weeklyMascotLeagueMatch.deleteMany({ where: { leagueId, battleDate: today, status: { in: ["SCHEDULED", "BYE", "CANCELLED"] } } });
    }

    const storedParticipants = await prisma.weeklyMascotLeagueParticipant.findMany({
      where: { leagueId },
      orderBy: [{ points: "desc" }, { wins: "desc" }, { damageDealt: "desc" }],
    });
    const woFreeWins = await loadWoFreeWins(leagueId);
    const participants = storedParticipants.map((participant) => ({ ...participant, freeWins: woFreeWins.get(participant.playerId) ?? 0 }));

    if (participants.length < 2) return { error: "Menos de 2 participantes" };

    const roundBase = await prisma.weeklyMascotLeagueMatch.count({ where: { leagueId } });
    const faced = await loadFacedOpponents(leagueId);
    const todayPaired = new Map<string, Set<string>>();
    const byeCount = new Map<string, number>();
    let created = 0;

    for (const battleSlot of [1, 2, 3]) {
      const pairings = pairWithinTiers(participants, faced, todayPaired, byeCount, `${leagueId}:${today}:${battleSlot}`);

      for (const pair of pairings) {
        if (pair.bId) {
          const pA = participants.find(p => p.playerId === pair.aId)!;
          const pB = participants.find(p => p.playerId === pair.bId)!;
          const { oddsA, oddsB } = calculateLeagueOdds(pA, pB);
          await prisma.weeklyMascotLeagueMatch.create({
            data: {
              id: createId(), leagueId,
              roundNumber: roundBase + battleSlot,
              battleDate: today, battleSlot,
              scheduledAt: new Date(),
              playerAId: pair.aId, playerBId: pair.bId,
              status: "SCHEDULED",
              resultJson: { oddsA, oddsB },
            },
          });
          // faced/todayPaired já são atualizados por pairWithinTiers.
          created++;
        } else {
          await prisma.weeklyMascotLeagueMatch.create({
            data: {
              id: createId(), leagueId,
              roundNumber: roundBase + battleSlot,
              battleDate: today, battleSlot,
              scheduledAt: new Date(),
              playerAId: pair.aId,
              status: "BYE", resolvedAt: new Date(),
            },
          });
          await prisma.weeklyMascotLeagueParticipant.updateMany({
            where: { leagueId, playerId: pair.aId },
            data: { points: { increment: 3 }, byes: { increment: 1 }, updatedAt: new Date() },
          });
        }
      }
    }

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true, matchups: created };
  } catch (err) {
    return { error: `Erro: ${String(err).slice(0, 200)}` };
  }
}

// ── Save daily team ───────────────────────────────────────────────────────

export async function saveDailyTeamAction(
  leagueId: string,
  battleSlot: number,
  mascotIds: string[],
  roles: Record<string, string>,
) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };

  if (mascotIds.length !== 6) return { error: "Selecione exatamente 6 mascotes." };
  if (battleSlot < 1 || battleSlot > 3) return { error: "Slot inválido." };

  try {
    const editWindow = getWeeklyTeamEditWindow();
    if (editWindow.locked) return { error: WEEKLY_TEAM_LOCK_MESSAGE };
    const battleDate = editWindow.battleDate;

    const resolvedMatch = await prisma.weeklyMascotLeagueMatch.findFirst({
      where: { leagueId, battleDate, battleSlot, status: { in: ["RESOLVED", "WO"] } },
      select: { id: true },
    });
    if (resolvedMatch) return { error: "Este combate ja aconteceu e o time esta travado." };

    // Check no mascot is used in other slots today
    const otherTeams = await prisma.weeklyMascotLeagueDailyTeam.findMany({
      where: { leagueId, playerId: player.id, battleDate, battleSlot: { not: battleSlot } },
    });
    const usedIds = new Set(otherTeams.flatMap(t => (t.mascotIdsJson as string[]) ?? []));
    const conflict = mascotIds.find(id => usedIds.has(id));
    if (conflict) return { error: "Um mascote já está em outro time de hoje. Mascotes não podem repetir no mesmo dia." };

    // Verify mascots belong to player
    const owned = await prisma.mascot.findMany({
      where: { id: { in: mascotIds }, playerId: player.id },
      select: { id: true, pokemonId: true, season: true, megaEvolvedAt: true, megaEvolvedFromPokemonId: true },
    });
    if (owned.length !== 6) return { error: "Algum mascote selecionado não pertence a você." };
    if (await hasBlockedSeason(leagueId, player.id, owned)) return { error: SEASON_MODE_BLOCKED };
    const [{ getBattleModeDivision }, { validateBattleDivision }] = await Promise.all([import("@/lib/battle-division-settings"), import("@/lib/battle-divisions")]);
    const divisionCheck = validateBattleDivision(owned, await getBattleModeDivision("WEEKLY_LEAGUE")); if (!divisionCheck.valid) return { error: divisionCheck.message };

    await prisma.weeklyMascotLeagueDailyTeam.upsert({
      where: {
        leagueId_playerId_battleDate_battleSlot: {
          leagueId, playerId: player.id, battleDate, battleSlot,
        },
      },
      create: {
        id: createId(),
        leagueId,
        playerId: player.id,
        battleDate,
        battleSlot,
        mascotIdsJson: mascotIds,
        rolesJson: roles,
        lockedAt: new Date(),
        updatedAt: new Date(),
      },
      update: {
        mascotIdsJson: mascotIds,
        rolesJson: roles,
        lockedAt: new Date(),
        updatedAt: new Date(),
      },
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro ao salvar time: ${String(err).slice(0, 200)}` };
  }
}

// ── Presets de equipe (até 10 por jogador) ────────────────────────────────
const MAX_WEEKLY_PRESETS = 10;

type PresetMascot = {
  id: string; season: number; pokemonId: number; nickname: string | null; preferredCombatRole: string | null;
  stanceUnlocks: { stanceKey: string }[];
  megaEvolvedAt: Date | null; megaEvolvedFromPokemonId: number | null;
  statForce: number; statAgility: number; statInstinct: number; statVitality: number; statCharisma: number;
};

// Valida posse + exatamente 6 mascotes únicos e normaliza as posturas usando a
// preferência salva do jogador como fallback. Genérico (Liga Semanal e Arena Z);
// a checagem de divisão/Megas é específica de cada contexto e roda no equipar.
// Presets aceitam de 1 a 6 mascotes: a Liga Semanal usa times de 6, mas o Arena Z
// (que compartilha os mesmos presets) permite equipes menores. A exigência de 6
// da Liga Semanal é aplicada no momento de equipar/salvar o time diário.
/** O jogador está no modo temporada atual desde o início desta liga e escolheu mascote de outra temporada? */
async function hasBlockedSeason(leagueId: string, playerId: string, mascots: { season: number }[]) {
  const league = await prisma.weeklyMascotLeague.findUniqueOrThrow({ where: { id: leagueId }, select: { weekStart: true } });
  const { season } = await playerSeasonFilter(playerId, eventStart(league.weekStart));
  return Boolean(season) && mascots.some((mascot) => mascot.season !== season);
}

async function validatePresetMascots(playerId: string, mascotIds: unknown, roles: Record<string, string>) {
  if (!Array.isArray(mascotIds) || mascotIds.length < 1 || mascotIds.length > 6 || new Set(mascotIds).size !== mascotIds.length) {
    return { error: "Selecione de 1 a 6 mascotes diferentes." as string };
  }
  const ids = mascotIds as string[];
  const owned = await prisma.mascot.findMany({
    where: { id: { in: ids }, playerId },
    select: { id: true, pokemonId: true, season: true, nickname: true, preferredCombatRole: true, megaEvolvedAt: true, megaEvolvedFromPokemonId: true, statForce: true, statAgility: true, statInstinct: true, statVitality: true, statCharisma: true, diseasedAt: true, stanceUnlocks: { select: { stanceKey: true } } },
  });
  if (owned.length !== ids.length) return { error: "Algum mascote selecionado não pertence a você." as string };
  const map = new Map<string, PresetMascot>(owned.map((m) => [m.id, m]));
  const normalizedRoles = Object.fromEntries(ids.map((id) => {
    const mascot = map.get(id)!;
    const unlocked = mascot.stanceUnlocks.map((unlock) => unlock.stanceKey);
    const role = normalizeCombatRole(roles?.[id] ?? defaultCombatRoleFor(mascot, unlocked));
    if (!canSelectTrainingStance(role, unlocked)) throw new Error(`${mascot.nickname ?? getPokemonName(mascot.pokemonId)} ainda não desbloqueou a postura ${getCombatRoleLabel(role)}.`);
    return [id, role];
  }));
  return { ids, map, normalizedRoles };
}

export async function listWeeklyPresetsAction() {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };
  const presets = await prisma.weeklyLeagueTeamPreset.findMany({ where: { playerId: player.id }, orderBy: { createdAt: "asc" } });

  // Enriquece com sprite/nível/postura para exibir cards completos sem depender
  // do estado da página (compartilhável entre Liga Semanal e Arena Z).
  const allIds = [...new Set(presets.flatMap((p) => (p.mascotIdsJson as string[]) ?? []))];
  const mascots = allIds.length
    ? await prisma.mascot.findMany({ where: { id: { in: allIds }, playerId: player.id }, select: { id: true, pokemonId: true, isShiny: true, nickname: true, level: true } })
    : [];
  const byId = new Map(mascots.map((m) => [m.id, m]));

  return {
    presets: presets.map((p) => {
      const ids = (p.mascotIdsJson as string[]) ?? [];
      const roles = (p.rolesJson as Record<string, string>) ?? {};
      return {
        id: p.id,
        name: p.name,
        mascotIds: ids,
        roles,
        members: ids.map((id) => {
          const m = byId.get(id);
          return {
            id,
            pokemonId: m?.pokemonId ?? 0, isShiny: m?.isShiny ?? false,
            name: m ? (m.nickname ?? getPokemonName(m.pokemonId)) : "removido",
            level: m?.level ?? 0,
            role: normalizeCombatRole(roles[id]),
            missing: !m,
          };
        }),
      };
    }),
  };
}

export async function saveWeeklyPresetAction(input: { presetId?: string; name: string; mascotIds: string[]; roles?: Record<string, string> }) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };
  const name = input.name?.trim();
  if (!name) return { error: "Dê um nome ao preset." };
  if (name.length > 40) return { error: "Nome muito longo (máximo 40 caracteres)." };
  const v = await validatePresetMascots(player.id, input.mascotIds, input.roles ?? {});
  if ("error" in v) return { error: v.error };
  try {
    if (input.presetId) {
      const existing = await prisma.weeklyLeagueTeamPreset.findFirst({ where: { id: input.presetId, playerId: player.id }, select: { id: true } });
      if (!existing) return { error: "Preset não encontrado." };
      await prisma.weeklyLeagueTeamPreset.update({ where: { id: input.presetId }, data: { name, mascotIdsJson: v.ids, rolesJson: v.normalizedRoles } });
    } else {
      const count = await prisma.weeklyLeagueTeamPreset.count({ where: { playerId: player.id } });
      if (count >= MAX_WEEKLY_PRESETS) return { error: `Você já tem ${MAX_WEEKLY_PRESETS} presets. Exclua um para salvar outro.` };
      await prisma.weeklyLeagueTeamPreset.create({ data: { playerId: player.id, name, mascotIdsJson: v.ids, rolesJson: v.normalizedRoles } });
    }
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro ao salvar preset: ${String(err).slice(0, 160)}` };
  }
}

export async function deleteWeeklyPresetAction(presetId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };
  await prisma.weeklyLeagueTeamPreset.deleteMany({ where: { id: presetId, playerId: player.id } });
  revalidatePath(PATH);
  return { success: true };
}

export async function equipWeeklyPresetAction(leagueId: string, battleSlot: number, presetId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };
  if (battleSlot < 1 || battleSlot > 3) return { error: "Slot inválido." };

  const preset = await prisma.weeklyLeagueTeamPreset.findFirst({ where: { id: presetId, playerId: player.id } });
  if (!preset) return { error: "Preset não encontrado." };
  const mascotIds = (preset.mascotIdsJson as string[]) ?? [];
  const roles = (preset.rolesJson as Record<string, string>) ?? {};
  // A Liga Semanal exige exatamente 6 (presets menores servem só ao Arena Z).
  if (mascotIds.length !== 6) return { error: `O preset "${preset.name}" tem ${mascotIds.length} mascote${mascotIds.length === 1 ? "" : "s"}; a Liga Semanal exige exatamente 6. Complete o preset ou use-o no Arena Z.` };

  const editWindow = getWeeklyTeamEditWindow();
  if (editWindow.locked) return { error: WEEKLY_TEAM_LOCK_MESSAGE };
  const battleDate = editWindow.battleDate;

  const resolvedMatch = await prisma.weeklyMascotLeagueMatch.findFirst({ where: { leagueId, battleDate, battleSlot, status: { in: ["RESOLVED", "WO"] } }, select: { id: true } });
  if (resolvedMatch) return { error: "Este combate já aconteceu e o time está travado." };

  // Revalida posse (os mascotes podem ter mudado desde que o preset foi salvo).
  const v = await validatePresetMascots(player.id, mascotIds, roles);
  if ("error" in v) return { error: `Não é possível equipar "${preset.name}": ${v.error}` };
  if (await hasBlockedSeason(leagueId, player.id, [...v.map.values()])) return { error: `Não é possível equipar "${preset.name}": ${SEASON_MODE_BLOCKED}` };
  // Divisão/Megas da Liga Semanal.
  const [{ getBattleModeDivision }, { validateBattleDivision }] = await Promise.all([import("@/lib/battle-division-settings"), import("@/lib/battle-divisions")]);
  const divisionCheck = validateBattleDivision([...v.map.values()], await getBattleModeDivision("WEEKLY_LEAGUE"));
  if (!divisionCheck.valid) return { error: `Não é possível equipar "${preset.name}": ${divisionCheck.message}` };

  // Um mascote não pode estar em duas equipes do mesmo dia ao mesmo tempo.
  const otherTeams = await prisma.weeklyMascotLeagueDailyTeam.findMany({ where: { leagueId, playerId: player.id, battleDate, battleSlot: { not: battleSlot } } });
  const usedIds = new Set(otherTeams.flatMap((t) => (t.mascotIdsJson as string[]) ?? []));
  const conflictingIds = v.ids.filter((id) => usedIds.has(id));
  if (conflictingIds.length) {
    const names = conflictingIds.map((id) => { const m = v.map.get(id); return m ? (m.nickname ?? getPokemonName(m.pokemonId)) : "mascote"; });
    return { error: `Não é possível equipar "${preset.name}": ${names.join(", ")} já ${names.length > 1 ? "estão" : "está"} em outro time de hoje. Um mascote não pode estar em duas equipes ao mesmo tempo — troque o outro time ou ajuste o preset.` };
  }

  await prisma.weeklyMascotLeagueDailyTeam.upsert({
    where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId: player.id, battleDate, battleSlot } },
    create: { id: createId(), leagueId, playerId: player.id, battleDate, battleSlot, source: "MANUAL", mascotIdsJson: v.ids, rolesJson: v.normalizedRoles, lockedAt: new Date(), updatedAt: new Date() },
    update: { mascotIdsJson: v.ids, rolesJson: v.normalizedRoles, source: "MANUAL", lockedAt: new Date(), updatedAt: new Date() },
  });
  revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
  return { success: true };
}

// ── Clear single team slot ───────────────────────────────────────────────

export async function clearTeamSlotAction(leagueId: string, battleSlot: number) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };
  if (battleSlot < 1 || battleSlot > 3) return { error: "Slot inválido" };

  try {
    const editWindow = getWeeklyTeamEditWindow();
    if (editWindow.locked) return { error: WEEKLY_TEAM_LOCK_MESSAGE };
    const battleDate = editWindow.battleDate;

    const resolved = await prisma.weeklyMascotLeagueMatch.findFirst({
      where: { leagueId, battleDate, battleSlot, status: { in: ["RESOLVED", "WO"] } },
    });
    if (resolved) return { error: "Este combate já aconteceu. Não é possível limpar." };

    // Save empty array to mark as intentionally cleared (prevents inheritance)
    await prisma.weeklyMascotLeagueDailyTeam.upsert({
      where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId: player.id, battleDate, battleSlot } },
      create: { id: createId(), leagueId, playerId: player.id, battleDate, battleSlot, source: "CLEARED", mascotIdsJson: [], rolesJson: {}, updatedAt: new Date() },
      update: { mascotIdsJson: [], rolesJson: {}, source: "CLEARED", updatedAt: new Date() },
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro: ${String(err).slice(0, 200)}` };
  }
}

// ── Swap team slots ──────────────────────────────────────────────────────

export async function swapTeamSlotsAction(leagueId: string, slotA: number, slotB: number) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };

  if (slotA === slotB || slotA < 1 || slotA > 3 || slotB < 1 || slotB > 3) return { error: "Slots inválidos" };

  try {
    const editWindow = getWeeklyTeamEditWindow();
    if (editWindow.locked) return { error: WEEKLY_TEAM_LOCK_MESSAGE };
    const battleDate = editWindow.battleDate;

    // Check no resolved matches for these slots
    const resolved = await prisma.weeklyMascotLeagueMatch.findFirst({
      where: { leagueId, battleDate, battleSlot: { in: [slotA, slotB] }, status: { in: ["RESOLVED", "WO"] } },
    });
    if (resolved) return { error: "Um dos combates já aconteceu. Não é possível trocar." };

    // Load both teams (today or inherited)
    async function getTeam(slot: number) {
      let team = await prisma.weeklyMascotLeagueDailyTeam.findUnique({
        where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId: player!.id, battleDate, battleSlot: slot } },
      });
      if (!team) {
        team = await prisma.weeklyMascotLeagueDailyTeam.findFirst({
          where: { leagueId, playerId: player!.id, battleSlot: slot, battleDate: { lt: battleDate } },
          orderBy: { battleDate: "desc" },
        });
      }
      return team;
    }

    const teamA = await getTeam(slotA);
    const teamB = await getTeam(slotB);

    if (!teamA && !teamB) return { error: "Nenhum dos dois slots tem time." };

    await prisma.$transaction(async (tx) => {
      // Upsert slot A with team B's data (or clear if B is empty)
      if (teamB) {
        await tx.weeklyMascotLeagueDailyTeam.upsert({
          where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId: player!.id, battleDate, battleSlot: slotA } },
          create: { id: createId(), leagueId, playerId: player!.id, battleDate, battleSlot: slotA, mascotIdsJson: teamB.mascotIdsJson as any, rolesJson: teamB.rolesJson as any, lockedAt: new Date(), updatedAt: new Date() },
          update: { mascotIdsJson: teamB.mascotIdsJson as any, rolesJson: teamB.rolesJson as any, source: "MANUAL", updatedAt: new Date() },
        });
      } else {
        await tx.weeklyMascotLeagueDailyTeam.deleteMany({ where: { leagueId, playerId: player!.id, battleDate, battleSlot: slotA } });
      }

      // Upsert slot B with team A's data (or clear if A is empty)
      if (teamA) {
        await tx.weeklyMascotLeagueDailyTeam.upsert({
          where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId: player!.id, battleDate, battleSlot: slotB } },
          create: { id: createId(), leagueId, playerId: player!.id, battleDate, battleSlot: slotB, mascotIdsJson: teamA.mascotIdsJson as any, rolesJson: teamA.rolesJson as any, lockedAt: new Date(), updatedAt: new Date() },
          update: { mascotIdsJson: teamA.mascotIdsJson as any, rolesJson: teamA.rolesJson as any, source: "MANUAL", updatedAt: new Date() },
        });
      } else {
        await tx.weeklyMascotLeagueDailyTeam.deleteMany({ where: { leagueId, playerId: player!.id, battleDate, battleSlot: slotB } });
      }
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro ao trocar: ${String(err).slice(0, 200)}` };
  }
}

// ── Toggle league bets ───────────────────────────────────────────────────

export async function swapTeamMascotPositionsAction(
  leagueId: string,
  fromSlot: number,
  fromIndex: number,
  toSlot: number,
  toIndex: number,
) {
  const session = await getAppSession();
  if (!session?.user) return { error: "NÃ£o autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador nÃ£o encontrado" };

  const invalidSlot = fromSlot < 1 || fromSlot > 3 || toSlot < 1 || toSlot > 3;
  const invalidIndex = fromIndex < 0 || fromIndex > 5 || toIndex < 0 || toIndex > 5;
  if (invalidSlot || invalidIndex) return { error: "PosiÃ§Ã£o invÃ¡lida." };
  if (fromSlot === toSlot && fromIndex === toIndex) return { error: "Escolha duas posiÃ§Ãµes diferentes." };

  try {
    const editWindow = getWeeklyTeamEditWindow();
    if (editWindow.locked) return { error: WEEKLY_TEAM_LOCK_MESSAGE };
    const battleDate = editWindow.battleDate;

    const slots = Array.from(new Set([fromSlot, toSlot]));
    const resolved = await prisma.weeklyMascotLeagueMatch.findFirst({
      where: { leagueId, battleDate, battleSlot: { in: slots }, status: { in: ["RESOLVED", "WO"] } },
    });
    if (resolved) return { error: "Um dos combates jÃ¡ aconteceu. NÃ£o Ã© possÃ­vel reposicionar." };

    async function getTeam(slot: number) {
      let team = await prisma.weeklyMascotLeagueDailyTeam.findUnique({
        where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId: player!.id, battleDate, battleSlot: slot } },
      });
      if (!team) {
        team = await prisma.weeklyMascotLeagueDailyTeam.findFirst({
          where: { leagueId, playerId: player!.id, battleSlot: slot, battleDate: { lt: battleDate } },
          orderBy: { battleDate: "desc" },
        });
      }
      return team;
    }

    const sourceTeam = await getTeam(fromSlot);
    const targetTeam = fromSlot === toSlot ? sourceTeam : await getTeam(toSlot);
    if (!sourceTeam || !targetTeam) return { error: "Time nÃ£o encontrado." };

    const sourceIds = [...(((sourceTeam.mascotIdsJson as string[]) ?? []))];
    const targetIds = fromSlot === toSlot ? sourceIds : [...(((targetTeam.mascotIdsJson as string[]) ?? []))];
    const sourceMascotId = sourceIds[fromIndex];
    const targetMascotId = targetIds[toIndex];
    if (!sourceMascotId || !targetMascotId) return { error: "SÃ³ Ã© possÃ­vel trocar posiÃ§Ãµes preenchidas." };

    const sourceRoles = { ...(((sourceTeam.rolesJson as Record<string, string>) ?? {})) };
    const targetRoles = fromSlot === toSlot ? sourceRoles : { ...(((targetTeam.rolesJson as Record<string, string>) ?? {})) };
    const sourceRole = sourceRoles[sourceMascotId];
    const targetRole = targetRoles[targetMascotId];

    sourceIds[fromIndex] = targetMascotId;
    targetIds[toIndex] = sourceMascotId;

    delete sourceRoles[sourceMascotId];
    delete targetRoles[targetMascotId];
    if (targetRole) sourceRoles[targetMascotId] = targetRole;
    if (sourceRole) targetRoles[sourceMascotId] = sourceRole;

    // Revalida a divisão (limite de Megas) nos DOIS times resultantes. Sem isto,
    // dava para furar o teto de 2 Megas movendo um Mega para um time que já tinha
    // 2 — a troca entre times não passava pela validação da seleção convencional.
    if (fromSlot !== toSlot) {
      const [{ getBattleModeDivision }, { validateBattleDivision }] = await Promise.all([
        import("@/lib/battle-division-settings"),
        import("@/lib/battle-divisions"),
      ]);
      const division = await getBattleModeDivision("WEEKLY_LEAGUE");
      const allIds = [...new Set([...sourceIds, ...targetIds].filter(Boolean))];
      const mons = await prisma.mascot.findMany({
        where: { id: { in: allIds }, playerId: player.id },
        // pokemonId entra porque isMegaEvolvedMascot() tambem trata forma Mega
        // pelo proprio id da especie; sem ele, um mascote nessa condicao passaria
        // despercebido e furaria o teto de megas.
        select: { id: true, pokemonId: true, megaEvolvedAt: true, megaEvolvedFromPokemonId: true },
      });
      const byId = new Map(mons.map((m) => [m.id, m]));
      // Nomeia o time que estourou: a mensagem crua ("esta formação possui 3
      // megas") nao dizia qual dos dois, e o jogador olha para tres times na tela.
      for (const [slot, ids] of [[fromSlot, sourceIds], [toSlot, targetIds]] as const) {
        const team = ids.map((id) => byId.get(id)).filter(Boolean) as { id: string; pokemonId: number; megaEvolvedAt: Date | null; megaEvolvedFromPokemonId: number | null }[];
        const check = validateBattleDivision(team, division);
        if (!check.valid) {
          return {
            error: `Time ${slot}: a troca deixaria ${check.megaCount} megas nesta equipe, mas a divisão Limitada da Liga Semanal permite no máximo ${check.maxMegas}.`,
          };
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.weeklyMascotLeagueDailyTeam.upsert({
        where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId: player.id, battleDate, battleSlot: fromSlot } },
        create: {
          id: createId(),
          leagueId,
          playerId: player.id,
          battleDate,
          battleSlot: fromSlot,
          mascotIdsJson: sourceIds,
          rolesJson: sourceRoles,
          lockedAt: new Date(),
          updatedAt: new Date(),
        },
        update: { mascotIdsJson: sourceIds, rolesJson: sourceRoles, source: "MANUAL", lockedAt: new Date(), updatedAt: new Date() },
      });

      if (toSlot !== fromSlot) {
        await tx.weeklyMascotLeagueDailyTeam.upsert({
          where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId: player.id, battleDate, battleSlot: toSlot } },
          create: {
            id: createId(),
            leagueId,
            playerId: player.id,
            battleDate,
            battleSlot: toSlot,
            mascotIdsJson: targetIds,
            rolesJson: targetRoles,
            lockedAt: new Date(),
            updatedAt: new Date(),
          },
          update: { mascotIdsJson: targetIds, rolesJson: targetRoles, source: "MANUAL", lockedAt: new Date(), updatedAt: new Date() },
        });
      }
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro ao reposicionar: ${String(err).slice(0, 200)}` };
  }
}

export async function toggleLeagueBetsAction(leagueId: string, enabled: boolean) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    const league = await prisma.weeklyMascotLeague.findUnique({ where: { id: leagueId } });
    if (!league) return { error: "Liga não encontrada" };

    const current = (league.modifierJson ?? {}) as Record<string, unknown>;
    await prisma.weeklyMascotLeague.update({
      where: { id: leagueId },
      data: { modifierJson: { ...current, betsEnabled: enabled }, updatedAt: new Date() },
    });

    // When disabling: refund ALL open league bets and delete them
    if (!enabled) {
      const openBets = await prisma.weeklyMascotLeagueBet.findMany({
        where: {
          weeklyMatch: { leagueId },
          status: { in: ["OPEN", "CLOSED"] },
        },
      });
      if (openBets.length > 0) {
        await prisma.$transaction(async (tx) => {
          for (const bet of openBets) {
            const claimed = await tx.weeklyMascotLeagueBet.deleteMany({ where: { id: bet.id, status: { in: ["OPEN", "CLOSED"] } } });
            if (claimed.count !== 1) continue;
            await creditCoins(tx, {
              playerId: bet.playerId,
              type: ZikaCoinTxType.BET_REFUNDED,
              amount: bet.amount,
              description: "Reembolso: apostas da Liga Semanal desabilitadas pelo admin",
            });
          }
        });
      }
    }

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    revalidatePath("/zikabet");
    revalidatePath("/zikabet/minhas-apostas");
    revalidatePath("/carteira");
    return { success: true, enabled, refunded: enabled ? 0 : undefined };
  } catch (err) {
    return { error: `Erro: ${String(err).slice(0, 200)}` };
  }
}

// ── Set modifier ──────────────────────────────────────────────────────────

export async function setModifierAction(leagueId: string, modifierId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  const mod = WEEKLY_MODIFIERS.find(m => m.id === modifierId);
  if (!mod) return { error: "Modificador inválido" };

  try {
    await prisma.weeklyMascotLeague.update({
      where: { id: leagueId },
      data: { modifierJson: mod as unknown as any, status: "ACTIVE", updatedAt: new Date() },
    });
    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro: ${String(err).slice(0, 200)}` };
  }
}

// ── Simulate round ────────────────────────────────────────────────────────

export async function simulateRoundAction(leagueId: string, battleSlot: number, automationSecret?: string) {
  const session = await getAppSession();
  const automated = Boolean(process.env.CRON_SECRET && automationSecret === process.env.CRON_SECRET);
  if (!automated && !session?.user) return { error: "Não autenticado" };
  if (!automated && !isAdmin(session!.user.role)) return { error: "Acesso restrito" };

  try {
  const league = await prisma.weeklyMascotLeague.findFirst({
    where: { id: leagueId, status: "ACTIVE" },
  });
  if (!league) return { error: "Liga não ativa" };

  const participants = await prisma.weeklyMascotLeagueParticipant.findMany({
    where: { leagueId },
    orderBy: [{ points: "desc" }, { wins: "desc" }],
  });

  if (participants.length < 2) return { error: "Precisa de pelo menos 2 participantes" };

  const today = getTodayBrt();

  // Check if already resolved
  const resolvedMatches = await prisma.weeklyMascotLeagueMatch.findMany({
    where: { leagueId, battleDate: today, battleSlot, status: { in: ["RESOLVED", "WO"] } },
  });
  if (resolvedMatches.length > 0) return { error: `Slot ${battleSlot} de hoje já foi simulado` };

  // Use pre-generated SCHEDULED matchups if they exist
  const scheduledMatches = await prisma.weeklyMascotLeagueMatch.findMany({
    where: { leagueId, battleDate: today, battleSlot, status: "SCHEDULED" },
  });

  const roundNumber = await prisma.weeklyMascotLeagueMatch.count({ where: { leagueId } }) + 1;
  const seasonStart = eventStart(league.weekStart);
  const modifier = league.modifierJson as unknown as WeeklyModifier | null;
  const weeklySabotage = await getActiveWeeklyLeagueSabotage();
  const limitedDivision = await getBattleModeDivision("WEEKLY_LEAGUE") === "LIMITED";

  // Use pre-generated matchups or create Swiss pairings
  let pairings: Array<{ aId: string; bId: string | null; existingMatchId?: string }> = [];

  if (scheduledMatches.length > 0) {
    pairings = scheduledMatches.map(m => ({
      aId: m.playerAId,
      bId: m.playerBId,
      existingMatchId: m.id,
    }));
  } else {
    const paired = new Set<string>();
    for (let i = 0; i < participants.length; i++) {
      const p = participants[i];
      if (paired.has(p.playerId)) continue;
      let opponent: typeof p | null = null;
      for (let j = i + 1; j < participants.length; j++) {
        if (!paired.has(participants[j].playerId)) { opponent = participants[j]; break; }
      }
      if (opponent) {
        pairings.push({ aId: p.playerId, bId: opponent.playerId });
        paired.add(p.playerId);
        paired.add(opponent.playerId);
      } else {
        pairings.push({ aId: p.playerId, bId: null });
        paired.add(p.playerId);
      }
    }
  }

  for (const pair of pairings) {
    if (!pair.bId) {
      if (pair.existingMatchId) {
        await prisma.weeklyMascotLeagueMatch.update({
          where: { id: pair.existingMatchId },
          data: { status: "BYE", resolvedAt: new Date() },
        });
      } else {
        await prisma.weeklyMascotLeagueMatch.create({
          data: { id: createId(), leagueId, roundNumber, battleDate: today, battleSlot, scheduledAt: new Date(), playerAId: pair.aId, status: "BYE", resolvedAt: new Date() },
        });
      }
      await prisma.weeklyMascotLeagueParticipant.updateMany({
        where: { leagueId, playerId: pair.aId },
        data: { points: { increment: 3 }, byes: { increment: 1 }, updatedAt: new Date() },
      });
      continue;
    }

    // Load daily teams (manual) or fallback to auto-select
    async function loadTeam(playerId: string) {
      const seasonWhere = await playerSeasonFilter(playerId, seasonStart);
      const earlierTeams = await prisma.weeklyMascotLeagueDailyTeam.findMany({
        where: { leagueId, playerId, battleDate: today, battleSlot: { lt: battleSlot } },
        select: { mascotIdsJson: true },
      });
      const alreadyUsedToday = new Set(
        earlierTeams.flatMap((team) => (team.mascotIdsJson as string[] | null) ?? []),
      );
      // Slots limpos/preenchidos na hora da luta não gravam time: considera também quem já lutou hoje.
      const earlierMatches = await prisma.weeklyMascotLeagueMatch.findMany({
        where: {
          leagueId, battleDate: today, battleSlot: { lt: battleSlot }, status: "RESOLVED",
          OR: [{ playerAId: playerId }, { playerBId: playerId }],
        },
        select: { playerAId: true, resultJson: true },
      });
      for (const match of earlierMatches) {
        const rj = match.resultJson as { lineupA?: { id: string }[]; lineupB?: { id: string }[] } | null;
        for (const m of (match.playerAId === playerId ? rj?.lineupA : rj?.lineupB) ?? []) alreadyUsedToday.add(m.id);
      }

      // 1. Time de hoje
      let dailyTeam = await prisma.weeklyMascotLeagueDailyTeam.findUnique({
        where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId, battleDate: today, battleSlot } },
      });

      // 2. Se não existe hoje, herdar do dia anterior
      if (!dailyTeam) {
        const lastTeam = await prisma.weeklyMascotLeagueDailyTeam.findFirst({
          where: { leagueId, playerId, battleSlot },
          orderBy: { battleDate: "desc" },
        });
        if (lastTeam) dailyTeam = lastTeam;
      }

      if (dailyTeam) {
        const ids = dailyTeam.mascotIdsJson as string[];
        if (ids.length === 0) {
          // CLEARED slot — skip to auto-fill
        } else {
          const roles = (dailyTeam.rolesJson as Record<string, string>) ?? {};
          const mascots = await prisma.mascot.findMany({ where: { id: { in: ids }, playerId } , include: { stanceUnlocks: { select: { stanceKey: true } } } });
          const ordered = ids
            .map(id => mascots.find(m => m.id === id))
            .filter((mascot) => mascot && !alreadyUsedToday.has(mascot.id));

          // Revalida também equipes herdadas/antigas. Formas Mega históricas podem
          // estar gravadas apenas no pokemonId, por isso a checagem é autoritativa.
          const fillers = sortForAutoFill(await prisma.mascot.findMany({
            where: { playerId, ...seasonWhere, id: { notIn: [...alreadyUsedToday] } },
            include: { stanceUnlocks: { select: { stanceKey: true } } },
          }));
          const validTeam = limitedDivision
            ? buildDivisionValidTeam(ordered.filter(Boolean) as typeof mascots, fillers, 6, 2)
            : buildDivisionValidTeam(ordered.filter(Boolean) as typeof mascots, fillers, 6, Number.POSITIVE_INFINITY);

          return validTeam.map((m, i) => toLeagueMascot(m, i + 1, resolveMascotRole(m, roles)));
        }
      }

      // 3. Auto-fill: favoritos primeiro, depois os mais fortes por status totais
      const pool = sortForAutoFill(await prisma.mascot.findMany({
        where: { playerId, ...seasonWhere, id: { notIn: [...alreadyUsedToday] } },
        include: { stanceUnlocks: { select: { stanceKey: true } } },
      }));
      const all = buildDivisionValidTeam([], pool, 6, limitedDivision ? 2 : Number.POSITIVE_INFINITY);
      return all.map((m, i) => toLeagueMascot(m, i + 1, resolveMascotRole(m)));
    }

    // Load items for each player
    async function loadItems(playerId: string) {
      const battleItems = await prisma.weeklyMascotLeagueBattleItem.findMany({
        where: { leagueId, playerId, battleDate: today, battleSlot, consumedAt: null, refundedAt: null },
      });
      return battleItems.map(bi => LEAGUE_ITEMS.find(li => li.type === bi.effectType)).filter(Boolean) as typeof LEAGUE_ITEMS;
    }

    const [teamAMascots, teamBMascots] = await Promise.all([loadTeam(pair.aId), loadTeam(pair.bId!)]);

    if (teamAMascots.length < 6 || teamBMascots.length < 6) {
      const woPlayer = teamAMascots.length < 6 ? pair.aId : pair.bId!;
      const winPlayer = woPlayer === pair.aId ? pair.bId! : pair.aId;
      const woAvailable = woPlayer === pair.aId ? teamAMascots.length : teamBMascots.length;
      const woData: Prisma.WeeklyMascotLeagueMatchUncheckedCreateInput = {
          id: createId(), leagueId, roundNumber, battleDate: today, battleSlot,
          scheduledAt: new Date(), playerAId: pair.aId, playerBId: pair.bId,
          winnerId: winPlayer, loserId: woPlayer, status: "WO", resolvedAt: new Date(),
          // Guarda o motivo do W/O para exibir na tela de resultados.
          resultJson: {
            wo: true,
            loserId: woPlayer,
            availableMascots: woAvailable,
            reason: woAvailable === 0 ? "NO_MASCOTS" : "INSUFFICIENT_MASCOTS",
          },
      };
      if (pair.existingMatchId) await prisma.weeklyMascotLeagueMatch.update({ where: { id: pair.existingMatchId }, data: { winnerId: winPlayer, loserId: woPlayer, status: "WO", resolvedAt: new Date(), resultJson: woData.resultJson } });
      else await prisma.weeklyMascotLeagueMatch.create({ data: woData });
      // W/O conta como BYE: +3 pontos e 0 vitórias (pesa menos que vitória real
      // no desempate, cujo 1º critério após pontos é o número de vitórias).
      await prisma.weeklyMascotLeagueParticipant.updateMany({
        where: { leagueId, playerId: winPlayer },
        data: { points: { increment: 3 }, byes: { increment: 1 }, updatedAt: new Date() },
      });
      await prisma.weeklyMascotLeagueParticipant.updateMany({
        where: { leagueId, playerId: woPlayer },
        data: { woLosses: { increment: 1 }, updatedAt: new Date() },
      });
      continue;
    }

    const [itemsA, itemsB] = await Promise.all([loadItems(pair.aId), loadItems(pair.bId!)]);
    const [bondsA, bondsB, opposingBondEffects] = await Promise.all([getTeamBondCombatContext(teamAMascots.map((mascot) => mascot.id)), getTeamBondCombatContext(teamBMascots.map((mascot) => mascot.id)), getOpposingBondCombatEffects(teamAMascots.map((mascot) => mascot.id), teamBMascots.map((mascot) => mascot.id))]);
    const result = runLeagueCombat(teamAMascots, teamBMascots, modifier, itemsA, itemsB, { abilities: await loadLeagueAbilities(league.weekStart, [teamAMascots, teamBMascots]), weeklySabotage, bondLinks: [...bondsA.links, ...bondsB.links], opposingBondEffects });

    const winnerId = result.winner === "A" ? pair.aId : result.winner === "B" ? pair.bId : null;
    const loserId = result.winner === "A" ? pair.bId : result.winner === "B" ? pair.aId : null;

    const matchData = {
      winnerId, loserId, isDraw: result.winner === "DRAW",
      playerASurvivors: result.teamASurvivors, playerBSurvivors: result.teamBSurvivors,
      playerADamageDealt: result.teamADamageDealt, playerBDamageDealt: result.teamBDamageDealt,
      playerADamageTaken: result.teamADamageTaken, playerBDamageTaken: result.teamBDamageTaken,
      resultJson: {
        winner: result.winner,
        rounds: result.rounds,
        lineupA: result.lineupA.map((mascot) => ({
          id: mascot.id, name: mascot.name, pokemonId: mascot.pokemonId, level: mascot.level,
          ownerId: mascot.ownerId, role: getCombatRoleLabel(mascot.combatRole), maxHp: mascot.hp,
        })),
        lineupB: result.lineupB.map((mascot) => ({
          id: mascot.id, name: mascot.name, pokemonId: mascot.pokemonId, level: mascot.level,
          ownerId: mascot.ownerId, role: getCombatRoleLabel(mascot.combatRole), maxHp: mascot.hp,
        })),
      },
      replayJson: result.log as unknown as any,
      status: "RESOLVED" as const, resolvedAt: new Date(),
    };

    const trainingBattleId = pair.existingMatchId ?? createId();
    if (pair.existingMatchId) {
      await prisma.weeklyMascotLeagueMatch.update({ where: { id: pair.existingMatchId }, data: matchData });
    } else {
      await prisma.weeklyMascotLeagueMatch.create({
        data: { id: trainingBattleId, leagueId, roundNumber, battleDate: today, battleSlot, scheduledAt: new Date(), playerAId: pair.aId, playerBId: pair.bId, ...matchData },
      });
      if (winnerId) void trackGachaObjective(winnerId, "LIGA_SEMANAL_VITORIA", 1, { won: true });
    }

    // Jornadas de postura: conta o combate resolvido (idempotente por id da partida). Falha aqui nunca derruba a liga.
    await recordLeagueBattleProgress(prisma, { battleId: trainingBattleId, resolvedAt: new Date(), log: result.log, lineupA: result.lineupA.map((m) => ({ ...m, maxHp: m.hp })), lineupB: result.lineupB.map((m) => ({ ...m, maxHp: m.hp })), winner: result.winner, rounds: result.rounds }).catch((err) => console.error("[training-journey] liga semanal", err));

    await prisma.weeklyMascotLeagueBattleItem.updateMany({
      where: { leagueId, battleDate: today, battleSlot, playerId: { in: [pair.aId, pair.bId!] }, consumedAt: null, refundedAt: null },
      data: { consumedAt: new Date() },
    });

    // Update participant stats
    if (result.winner === "DRAW") {
      await prisma.weeklyMascotLeagueParticipant.updateMany({
        where: { leagueId, playerId: pair.aId },
        data: { points: { increment: 1 }, draws: { increment: 1 }, damageDealt: { increment: result.teamADamageDealt }, damageTaken: { increment: result.teamADamageTaken }, survivorsScore: { increment: result.teamASurvivors }, updatedAt: new Date() },
      });
      await prisma.weeklyMascotLeagueParticipant.updateMany({
        where: { leagueId, playerId: pair.bId },
        data: { points: { increment: 1 }, draws: { increment: 1 }, damageDealt: { increment: result.teamBDamageDealt }, damageTaken: { increment: result.teamBDamageTaken }, survivorsScore: { increment: result.teamBSurvivors }, updatedAt: new Date() },
      });
    } else {
      await prisma.weeklyMascotLeagueParticipant.updateMany({
        where: { leagueId, playerId: winnerId! },
        data: { points: { increment: 3 }, wins: { increment: 1 }, damageDealt: { increment: winnerId === pair.aId ? result.teamADamageDealt : result.teamBDamageDealt }, damageTaken: { increment: winnerId === pair.aId ? result.teamADamageTaken : result.teamBDamageTaken }, survivorsScore: { increment: winnerId === pair.aId ? result.teamASurvivors : result.teamBSurvivors }, updatedAt: new Date() },
      });
      await prisma.weeklyMascotLeagueParticipant.updateMany({
        where: { leagueId, playerId: loserId! },
        data: { losses: { increment: 1 }, damageDealt: { increment: loserId === pair.aId ? result.teamADamageDealt : result.teamBDamageDealt }, damageTaken: { increment: loserId === pair.aId ? result.teamADamageTaken : result.teamBDamageTaken }, survivorsScore: { increment: loserId === pair.aId ? result.teamASurvivors : result.teamBSurvivors }, updatedAt: new Date() },
      });
    }
  }

  const settledMatches = await prisma.weeklyMascotLeagueMatch.findMany({
    where: { leagueId, battleDate: today, battleSlot, status: { in: ["RESOLVED", "WO", "BYE"] } },
    select: { id: true },
  });
  await Promise.all(settledMatches.map((match) => settleWeeklyLeagueBets(match.id)));
  await publishWeeklyRoundTicker(leagueId, today, battleSlot);

  revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
  return { success: true, matches: pairings.length };
  } catch (err) {
    return { error: `Erro na simulação: ${String(err).slice(0, 200)}` };
  }
}

async function publishWeeklyRoundTicker(leagueId: string, battleDate: string, battleSlot: number) {
  const matches = await prisma.weeklyMascotLeagueMatch.findMany({
    where: { leagueId, battleDate, battleSlot, status: "RESOLVED" },
    select: {
      id: true,
      playerAId: true,
      playerBId: true,
      winnerId: true,
      isDraw: true,
      playerASurvivors: true,
      playerBSurvivors: true,
      playerADamageDealt: true,
      playerBDamageDealt: true,
    },
  });
  if (!matches.length) return;

  const playerIds = [...new Set(matches.flatMap((match) =>
    [match.playerAId, match.playerBId].filter((id): id is string => Boolean(id)),
  ))];
  const players = await prisma.player.findMany({
    where: { id: { in: playerIds } },
    select: { id: true, displayName: true },
  });
  const names = new Map(players.map((player) => [player.id, player.displayName]));
  const totalDamage = (match: typeof matches[number]) =>
    match.playerADamageDealt + match.playerBDamageDealt;
  const survivorGap = (match: typeof matches[number]) =>
    Math.abs(match.playerASurvivors - match.playerBSurvivors);

  const highlighted = [
    [...matches].sort((a, b) => totalDamage(b) - totalDamage(a))[0],
    [...matches].sort((a, b) => survivorGap(a) - survivorGap(b))[0],
  ].filter((match, index, list) => list.findIndex((item) => item.id === match.id) === index);

  // Replays são pesados: só os das lutas narradas.
  const [replays, tiers] = await Promise.all([
    prisma.weeklyMascotLeagueMatch.findMany({ where: { id: { in: highlighted.map((match) => match.id) } }, select: { id: true, resultJson: true, replayJson: true } }),
    prisma.weeklyMascotLeagueParticipant.findMany({ where: { leagueId, playerId: { in: highlighted.map((match) => match.playerAId) } }, select: { playerId: true, tier: true } }),
  ]);
  await Promise.all(highlighted.map(async (match, index) => {
    const nameOf = (id: string | null) => (id && names.get(id)) || "Um treinador";
    const winnerIsA = match.winnerId === match.playerAId;
    const replay = replays.find((r) => r.id === match.id);
    const fight = replay && readFight(replay);
    const star = !fight || match.isDraw ? null : (winnerIsA ? fight.lineupA : fight.lineupB)
      .map((m) => ({ name: m.name, damage: fight.stats.get(m.id)?.damage ?? 0, kos: fight.stats.get(m.id)?.kos ?? 0 }))
      .sort((a, b) => b.damage - a.damage)[0];
    await publishLeagueTicker({
      type: "WEEKLY_LEAGUE_BATTLE",
      message: narrateFight({
        id: match.id,
        slot: battleSlot,
        winner: match.isDraw ? null : nameOf(match.winnerId),
        loser: nameOf(match.isDraw || winnerIsA ? match.playerBId : match.playerAId),
        other: nameOf(match.playerAId),
        winnerSurvivors: winnerIsA ? match.playerASurvivors : match.playerBSurvivors,
        damage: totalDamage(match),
        league: weeklyTier(tiers.find((p) => p.playerId === match.playerAId)?.tier)?.name ?? "Liga Semanal",
        star,
      }),
      href: "/combates/liga-semanal",
      eventKey: `weekly-league:${match.id}:${index === 0 ? "damage-highlight" : "close-highlight"}`,
      priority: 2,
      ttlHours: 18,
    });
  }));
}

// ── Regenerate replays only (no ranking changes) ────────────────────────

export async function regenerateReplaysAction(leagueId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    const today = getTodayBrt();
    const matches = await prisma.weeklyMascotLeagueMatch.findMany({
      where: { leagueId, battleDate: today, status: "RESOLVED" },
    });

    if (matches.length === 0) return { error: "Nenhum combate resolvido hoje." };

    const league = await prisma.weeklyMascotLeague.findUnique({ where: { id: leagueId } });
    if (!league) return { error: "Liga não encontrada." };
    const modifier = league.modifierJson as unknown as WeeklyModifier | null;
    const weeklySabotage = await getActiveWeeklyLeagueSabotage();
    let updated = 0;

    for (const match of matches) {
      if (!match.playerBId) continue;

      async function loadTeamForReplay(playerId: string, slot: number) {
        let dailyTeam = await prisma.weeklyMascotLeagueDailyTeam.findUnique({
          where: { leagueId_playerId_battleDate_battleSlot: { leagueId, playerId, battleDate: today, battleSlot: slot } },
        });
        if (!dailyTeam) {
          dailyTeam = await prisma.weeklyMascotLeagueDailyTeam.findFirst({
            where: { leagueId, playerId, battleSlot: slot },
            orderBy: { battleDate: "desc" },
          });
        }
        if (dailyTeam) {
          const ids = dailyTeam.mascotIdsJson as string[];
          const roles = (dailyTeam.rolesJson as Record<string, string>) ?? {};
          const mascots = await prisma.mascot.findMany({ where: { id: { in: ids }, playerId } , include: { stanceUnlocks: { select: { stanceKey: true } } } });
          const ordered = ids.map(id => mascots.find(m => m.id === id)).filter(Boolean);
          return ordered.map((m, i) => toLeagueMascot(m!, i + 1, resolveMascotRole(m!, roles)));
        }
        const mascots = await prisma.mascot.findMany({ where: { playerId }, orderBy: { level: "desc" }, take: 6 , include: { stanceUnlocks: { select: { stanceKey: true } } } });
        return mascots.map((m, i) => toLeagueMascot(m, i + 1, resolveMascotRole(m)));
      }

      const [teamA, teamB] = await Promise.all([
        loadTeamForReplay(match.playerAId, match.battleSlot),
        loadTeamForReplay(match.playerBId, match.battleSlot),
      ]);

      if (teamA.length < 6 || teamB.length < 6) continue;

      const [bondsA, bondsB, opposingBondEffects] = await Promise.all([getTeamBondCombatContext(teamA.map((mascot) => mascot.id)), getTeamBondCombatContext(teamB.map((mascot) => mascot.id)), getOpposingBondCombatEffects(teamA.map((mascot) => mascot.id), teamB.map((mascot) => mascot.id))]);
      const result = runLeagueCombat(teamA, teamB, modifier, [], [], { abilities: await loadLeagueAbilities(league.weekStart, [teamA, teamB]), weeklySabotage, bondLinks: [...bondsA.links, ...bondsB.links], opposingBondEffects });

      // Only update replay — keep winner, points, everything else untouched
      await prisma.weeklyMascotLeagueMatch.update({
        where: { id: match.id },
        data: { replayJson: result.log as unknown as any },
      });
      updated++;
    }

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true, updated };
  } catch (err) {
    return { error: `Erro: ${String(err).slice(0, 200)}` };
  }
}

// ── Reset and re-simulate specific slots ─────────────────────────────────

export async function resetAndResimulateAction(leagueId: string, slots: number[]) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  if (!slots.length || slots.some(s => s < 1 || s > 3)) return { error: "Slots inválidos" };

  try {
    const league = await prisma.weeklyMascotLeague.findFirst({ where: { id: leagueId, status: "ACTIVE" } });
    if (!league) return { error: "Liga não ativa" };

    const today = getTodayBrt();

    // Find resolved matches for the given slots today
    const matches = await prisma.weeklyMascotLeagueMatch.findMany({
      where: { leagueId, battleDate: today, battleSlot: { in: slots }, status: { in: ["RESOLVED", "WO", "BYE"] } },
    });

    if (matches.length === 0) return { error: "Nenhuma partida resolvida encontrada para os slots selecionados." };

    // Revert participant stats for each match
    await prisma.$transaction(async (tx) => {
      for (const match of matches) {
        if (match.status === "BYE") {
          await tx.weeklyMascotLeagueParticipant.updateMany({
            where: { leagueId, playerId: match.playerAId },
            data: { points: { decrement: 3 }, byes: { decrement: 1 }, updatedAt: new Date() },
          });
        } else if (match.status === "WO") {
          if (match.winnerId) {
            // W/O é contabilizado como BYE (+3 pontos, +1 bye), então revertemos o bye.
            await tx.weeklyMascotLeagueParticipant.updateMany({
              where: { leagueId, playerId: match.winnerId },
              data: { points: { decrement: 3 }, byes: { decrement: 1 }, updatedAt: new Date() },
            });
          }
          if (match.loserId) {
            await tx.weeklyMascotLeagueParticipant.updateMany({
              where: { leagueId, playerId: match.loserId },
              data: { woLosses: { decrement: 1 }, updatedAt: new Date() },
            });
          }
        } else if (match.isDraw) {
          await tx.weeklyMascotLeagueParticipant.updateMany({
            where: { leagueId, playerId: match.playerAId },
            data: { points: { decrement: 1 }, draws: { decrement: 1 }, damageDealt: { decrement: match.playerADamageDealt }, damageTaken: { decrement: match.playerADamageTaken }, survivorsScore: { decrement: match.playerASurvivors }, updatedAt: new Date() },
          });
          if (match.playerBId) {
            await tx.weeklyMascotLeagueParticipant.updateMany({
              where: { leagueId, playerId: match.playerBId },
              data: { points: { decrement: 1 }, draws: { decrement: 1 }, damageDealt: { decrement: match.playerBDamageDealt }, damageTaken: { decrement: match.playerBDamageTaken }, survivorsScore: { decrement: match.playerBSurvivors }, updatedAt: new Date() },
            });
          }
        } else if (match.winnerId && match.loserId) {
          const wIsA = match.winnerId === match.playerAId;
          await tx.weeklyMascotLeagueParticipant.updateMany({
            where: { leagueId, playerId: match.winnerId },
            data: { points: { decrement: 3 }, wins: { decrement: 1 }, damageDealt: { decrement: wIsA ? match.playerADamageDealt : match.playerBDamageDealt }, damageTaken: { decrement: wIsA ? match.playerADamageTaken : match.playerBDamageTaken }, survivorsScore: { decrement: wIsA ? match.playerASurvivors : match.playerBSurvivors }, updatedAt: new Date() },
          });
          await tx.weeklyMascotLeagueParticipant.updateMany({
            where: { leagueId, playerId: match.loserId },
            data: { losses: { decrement: 1 }, damageDealt: { decrement: !wIsA ? match.playerADamageDealt : match.playerBDamageDealt }, damageTaken: { decrement: !wIsA ? match.playerADamageTaken : match.playerBDamageTaken }, survivorsScore: { decrement: !wIsA ? match.playerASurvivors : match.playerBSurvivors }, updatedAt: new Date() },
          });
        }
      }

      // Delete the matches for these slots
      await tx.weeklyMascotLeagueMatch.deleteMany({
        where: { leagueId, battleDate: today, battleSlot: { in: slots } },
      });

      // Un-consume battle items so they can be re-used
      await tx.weeklyMascotLeagueBattleItem.updateMany({
        where: { leagueId, battleDate: today, battleSlot: { in: slots }, consumedAt: { not: null } },
        data: { consumedAt: null },
      });
    });

    // Re-simulate each slot
    const results = [];
    for (const slot of slots.sort()) {
      results.push({ slot, result: await simulateRoundAction(leagueId, slot) });
    }

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true, results };
  } catch (err) {
    return { error: `Erro ao resetar/resimular: ${String(err).slice(0, 200)}` };
  }
}

// ── Full league reset: zero standings + regenerate + simulate all ────────

export async function fullLeagueResetAction(leagueId: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    const league = await prisma.weeklyMascotLeague.findUnique({ where: { id: leagueId } });
    if (!league) return { error: "Liga não encontrada" };

    await prisma.$transaction(async (tx) => {
      // Delete ALL matches, stats, items
      await tx.weeklyMascotLeagueMatch.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueMascotStats.deleteMany({ where: { leagueId } });
      await tx.weeklyMascotLeagueBattleItem.deleteMany({ where: { leagueId } });

      // Zero ALL participant stats
      await tx.weeklyMascotLeagueParticipant.updateMany({
        where: { leagueId },
        data: {
          points: 0, wins: 0, losses: 0, draws: 0, woLosses: 0, byes: 0,
          survivorsScore: 0, damageDealt: 0, damageTaken: 0,
          finalRank: null, rewardGranted: false, updatedAt: new Date(),
        },
      });

      // Purge inactive/deleted players
      const validPlayers = await findEligibleWeeklyPlayers(tx, league.weekStart);
      const validIds = new Set(validPlayers.map(p => p.id));
      const participants = await tx.weeklyMascotLeagueParticipant.findMany({
        where: { leagueId }, select: { id: true, playerId: true },
      });
      const toDelete = participants.filter(p => !validIds.has(p.playerId));
      if (toDelete.length > 0) {
        await tx.weeklyMascotLeagueDailyTeam.deleteMany({ where: { leagueId, playerId: { in: toDelete.map(p => p.playerId) } } });
        await tx.weeklyMascotLeagueParticipant.deleteMany({ where: { id: { in: toDelete.map(p => p.id) } } });
      }

      // Ensure league is ACTIVE
      await tx.weeklyMascotLeague.update({ where: { id: leagueId }, data: { status: "ACTIVE", updatedAt: new Date() } });
    });

    // Generate matchups
    const genResult = await generateDailyMatchupsAction(leagueId, true);
    if ("error" in genResult) return { error: `Reset OK mas matchups falharam: ${genResult.error}` };

    // Simulate all 3 slots
    const results = [];
    for (const slot of [1, 2, 3]) {
      results.push({ slot, result: await simulateRoundAction(leagueId, slot) });
    }

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true, purged: 0, matchups: (genResult as any).matchups, results };
  } catch (err) {
    return { error: `Erro no reset: ${String(err).slice(0, 200)}` };
  }
}

// ── Seed shop items ───────────────────────────────────────────────────────

export async function seedLeagueItemsAction() {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  if (!isAdmin(session.user.role)) return { error: "Acesso restrito" };

  try {
    const now = new Date();
    let created = 0;

    for (const item of LEAGUE_ITEMS) {
      const exists = await prisma.shopItem.findFirst({ where: { type: item.type as never } });
      if (exists) {
        await prisma.shopItem.update({ where: { id: exists.id }, data: { name: item.name, description: item.description, price: item.price, active: true } });
      } else {
        await prisma.shopItem.create({
          data: {
            id: createId(),
            type: item.type as never,
            name: item.name,
            description: item.description,
            price: item.price,
            active: true,
            createdAt: now,
            updatedAt: now,
          },
        });
        created++;
      }
    }

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    revalidatePath("/shop");
    revalidateTag("shop-items-active");
    return { success: true, created };
  } catch (err) {
    return { error: `Erro ao criar itens: ${String(err).slice(0, 200)}` };
  }
}

// ── Buy league item ───────────────────────────────────────────────────────

export async function buyLeagueItemAction(itemType: string) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador não encontrado" };

  const def = LEAGUE_ITEMS.find(i => i.type === itemType);
  if (!def) return { error: "Item inválido" };

  try {
    const shopItem = await prisma.shopItem.findFirst({ where: { type: itemType as never } });
    if (!shopItem) return { error: "Item não existe no banco. Execute o Seed primeiro." };

    const wallet = await prisma.zikaCoinWallet.findUnique({ where: { playerId: player.id } });
    if (!wallet || wallet.balance < def.price) {
      return { error: `ZikaCoins insuficientes. Você tem ${wallet?.balance ?? 0} ZC, precisa de ${def.price} ZC.` };
    }

    await prisma.$transaction(async (tx) => {
      await tx.zikaCoinWallet.update({
        where: { playerId: player.id },
        data: { balance: { decrement: def.price }, totalSpent: { increment: def.price }, updatedAt: new Date() },
      });
      await tx.playerInventory.upsert({
        where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } },
        create: { id: createId(), playerId: player.id, itemId: shopItem.id, quantity: 1, source: "LEAGUE_SHOP" },
        update: { quantity: { increment: 1 } },
      });
    });

    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (err) {
    return { error: `Erro ao comprar: ${String(err).slice(0, 200)}` };
  }
}

export async function selectBattleItemsAction(leagueId: string, battleSlot: number, itemTypes: string[]) {
  const session = await getAppSession();
  if (!session?.user) return { error: "Nao autenticado" };
  const player = await getSessionPlayer(session.user.id);
  if (!player) return { error: "Jogador nao encontrado" };
  if (battleSlot < 1 || battleSlot > 3) return { error: "Combate invalido" };
  if (itemTypes.length > 2 || new Set(itemTypes).size !== itemTypes.length) return { error: "Escolha ate 2 itens diferentes" };
  if (itemTypes.some((type) => !LEAGUE_ITEMS.some((item) => item.type === type))) return { error: "Item invalido" };

  const battleDate = getTodayBrt();
  const played = await prisma.weeklyMascotLeagueMatch.findFirst({ where: { leagueId, battleDate, battleSlot, status: { in: ["RESOLVED", "WO", "BYE"] }, OR: [{ playerAId: player.id }, { playerBId: player.id }] }, select: { id: true } });
  if (played) return { error: "Esse combate já terminou. Equipe os itens no próximo." };
  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.weeklyMascotLeagueBattleItem.findMany({ where: { leagueId, playerId: player.id, battleDate, battleSlot, consumedAt: null } });
      for (const previous of existing) {
        const inventory = await tx.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId: previous.itemId } } });
        if (inventory) await tx.playerInventory.update({ where: { id: inventory.id }, data: { quantity: { increment: 1 } } });
      }
      await tx.weeklyMascotLeagueBattleItem.deleteMany({ where: { leagueId, playerId: player.id, battleDate, battleSlot, consumedAt: null } });

      for (const type of itemTypes) {
        const definition = LEAGUE_ITEMS.find((item) => item.type === type)!;
        const inventory = await tx.playerInventory.findFirst({ where: { playerId: player.id, quantity: { gt: 0 }, item: { type: type as never } } });
        if (!inventory || inventory.quantity < 1) throw new Error(`Voce nao possui ${definition.name}`);
        await tx.playerInventory.update({ where: { id: inventory.id }, data: { quantity: { decrement: 1 } } });
        await tx.weeklyMascotLeagueBattleItem.create({ data: { id: createId(), leagueId, playerId: player.id, itemId: inventory.itemId, effectType: type, targetType: definition.targetType, battleDate, battleSlot } });
      }
    });
    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    return { success: true };
  } catch (error) {
    return { error: String(error instanceof Error ? error.message : error).slice(0, 160) };
  }
}

export async function finalizeLeagueAction(leagueId: string, automationSecret?: string) {
  const session = await getAppSession();
  const automated = Boolean(process.env.CRON_SECRET && automationSecret === process.env.CRON_SECRET);
  if (!automated && (!session?.user || !isAdmin(session.user.role))) return { error: "Acesso restrito" };

  try {
    const participants = withTierRank(await prisma.weeklyMascotLeagueParticipant.findMany({
      where: { leagueId },
      orderBy: WEEKLY_STANDINGS_ORDER,
    }));
    if (!participants.length) return { error: "Liga sem participantes." };
    const champions = participants.filter((p) => p.rank === 1); // um por divisão, da A para a C
    const tierCounts = new Map<string | null, number>();
    for (const p of participants) tierCounts.set(p.tier, (tierCounts.get(p.tier) ?? 0) + 1);
    const lastTier = participants.at(-1)!.tier;

    // Faltosos: jogadores cujas partidas foram TODAS por W/O. Não recebem
    // recompensa e têm o modo casual ativado (podem desligar depois).
    const allMatches = await prisma.weeklyMascotLeagueMatch.findMany({ where: { leagueId }, select: { playerAId: true, playerBId: true, status: true } });
    const tally = new Map<string, { total: number; wo: number }>();
    for (const m of allMatches) {
      for (const pid of [m.playerAId, m.playerBId].filter((id): id is string => Boolean(id))) {
        const t = tally.get(pid) ?? { total: 0, wo: 0 };
        t.total++; if (m.status === "WO") t.wo++;
        tally.set(pid, t);
      }
    }
    const noShow = new Set<string>([...tally].filter(([, t]) => t.total > 0 && t.wo === t.total).map(([id]) => id));

    const rewarded: string[] = [];
    // Recap: soma os totais da liga uma única vez por jogador (finalRank nulo = ainda não contado).
    const recapBumps: { playerId: string; delta: RecapDelta }[] = [];
    const recapFx = await leagueEffectCounts("weekly", leagueId).catch(() => new Map<string, { buffs: number; debuffs: number }>());
    const recapOf = (p: typeof participants[number]): RecapDelta => ({
      weeklyLeagues: 1, weeklyWins: p.wins, weeklyLosses: p.losses + p.woLosses, weeklyDraws: p.draws,
      weeklyDamageDealt: p.damageDealt, weeklyDamageTaken: p.damageTaken,
      buffsApplied: recapFx.get(p.playerId)?.buffs ?? 0, debuffsApplied: recapFx.get(p.playerId)?.debuffs ?? 0,
    });
    await prisma.$transaction(async (tx) => {
      recapBumps.length = 0;
      rewarded.length = 0;
      for (let index = 0; index < participants.length; index++) {
        const participant = participants[index];
        if (participant.rewardGranted) continue;
        const matchesPlayed = participant.wins + participant.losses + participant.draws + participant.woLosses + participant.byes;
        if (matchesPlayed === 0) continue;

        const { rank, tier } = participant;
        const leagueName = weeklyTier(tier)?.name ?? "Liga Semanal";
        const zone = tierZone(tier, rank, tierCounts.get(tier)!, tier !== lastTier);
        if (noShow.has(participant.playerId)) {
          // Sem recompensa; ativa o modo casual (o jogador pode reativar/desligar depois).
          const ranked = await tx.weeklyMascotLeagueParticipant.updateMany({ where: { id: participant.id, rewardGranted: false, finalRank: null }, data: { finalRank: rank } });
          if (ranked.count > 0) recapBumps.push({ playerId: participant.playerId, delta: recapOf(participant) });
          await tx.player.update({ where: { id: participant.playerId }, data: { casualMode: true } });
          continue;
        }
        const claimed = await tx.weeklyMascotLeagueParticipant.updateMany({
          where: { id: participant.id, rewardGranted: false },
          data: { finalRank: rank, rewardGranted: true },
        });
        if (claimed.count === 0) continue;
        if (participant.finalRank == null) recapBumps.push({ playerId: participant.playerId, delta: recapOf(participant) });
        await tx.playerGift.create({
          data: {
            playerId: participant.playerId,
            type: GiftType.CUSTOM,
            title: `Caixa da ${leagueName}: ${rank}º lugar`,
            description: [
              rank === 1 ? "Você foi o campeão da semana. Parabéns!" : `Você terminou a semana em ${rank}º lugar. Obrigado por competir!`,
              zone === "up" && "Você sobe de divisão na próxima semana.",
              zone === "down" && "Você desce de divisão na próxima semana.",
            ].filter(Boolean).join(" "),
            payload: { rewardKind: WEEKLY_BOX_KIND, leagueId, rank, leagueTier: tier, rewards: rollWeeklyLeagueBox(rank, tier) },
          },
        });

        rewarded.push(participant.playerId);
      }
      await tx.weeklyMascotLeague.update({ where: { id: leagueId }, data: { status: "FINISHED", championPlayerId: participants[0].playerId } });
    }, { timeout: 20000, maxWait: 10000 });

    for (const bump of recapBumps) await bumpRecap(bump.playerId, bump.delta);
    // Sem colocação no texto: pode ser spoiler para quem esconde resultados.
    if (rewarded.length) await sendNotificationToPlayers(rewarded, { title: "Sua caixa da Liga Semanal chegou!", body: "A semana terminou. Entre para abrir seus prêmios.", url: "/caixa-de-presentes", category: "LIGA_SEMANAL" }).catch(() => undefined);

    const names = new Map((await prisma.player.findMany({
      where: { id: { in: champions.map((p) => p.playerId) } },
      select: { id: true, displayName: true },
    }).catch(() => [])).map((p) => [p.id, p.displayName]));
    const nameOf = (p: { playerId: string }) => names.get(p.playerId) ?? "Um jogador";
    await publishLeagueTicker({
      type: "WEEKLY_LEAGUE_CHAMPION",
      message: narrateChampions(champions.map((p) => ({ name: nameOf(p), league: weeklyTier(p.tier)?.name ?? null })), leagueId),
      href: "/combates/liga-semanal",
      eventKey: `weekly-league-champion:${leagueId}`,
      priority: 10,
      ttlHours: 48,
    });
    revalidateTag("weekly-league-highlights");
    revalidatePath(PATH);
    revalidatePath("/caixa-de-presentes");
    return { success: true, granted: rewarded.length };
  } catch (error) {
    return { error: `Falha ao encerrar: ${String(error).slice(0, 180)}` };
  }
}

export async function runWeeklyLeagueAutomation(automationSecret: string, nowIso?: string) {
  if (!process.env.CRON_SECRET || automationSecret !== process.env.CRON_SECRET) return { error: "Acesso restrito" };

  const now = nowIso ? new Date(nowIso) : new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const weekday = value("weekday");
  const minuteOfDay = Number(value("hour")) * 60 + Number(value("minute"));
  if (!new Set(["Mon", "Tue", "Wed", "Thu", "Fri"]).has(weekday)) return { success: true, skipped: "weekend" };

  const activeLeagueItems = await prisma.shopItem.count({
    where: { active: true, type: { in: LEAGUE_ITEMS.map((item) => item.type) as never[] } },
  });
  if (activeLeagueItems < LEAGUE_ITEMS.length) {
    await prisma.$transaction(async (tx) => {
      for (const item of LEAGUE_ITEMS) {
        const existing = await tx.shopItem.findFirst({ where: { type: item.type as never }, select: { id: true } });
        if (existing) await tx.shopItem.update({ where: { id: existing.id }, data: { name: item.name, description: item.description, price: item.price, active: true } });
        else await tx.shopItem.create({ data: { id: createId(), type: item.type as never, name: item.name, description: item.description, price: item.price, active: true, updatedAt: now } });
      }
    });
    revalidateTag("shop-items-active");
    revalidatePath("/shop");
  }

  const weekKey = weeklyLeagueKey();
  let league = await prisma.weeklyMascotLeague.findUnique({ where: { weekKey } });
  if (!league) {
    const { weekStart, weekEnd } = getWeekBounds();
    league = await prisma.$transaction(async (tx) => {
      const created = await tx.weeklyMascotLeague.create({ data: { id: createId(), weekKey, weekStart, weekEnd, status: "REGISTRATION", updatedAt: now } });
      const players = await findAutoEnrollPlayers(tx, weekStart, now);
      await enrollWeeklyPlayers(tx, created, players.map((player) => player.id));
      return created;
    });
  }
  if (league.status === "FINISHED") return { success: true, skipped: "finished" };

  const battleDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  const limitedDivision = await getBattleModeDivision("WEEKLY_LEAGUE") === "LIMITED";
  const storedModifier = (league.modifierJson ?? {}) as Record<string, unknown>;
  if (storedModifier.dailyDate !== battleDate) {
    const history = Array.isArray(storedModifier.dailyHistory) ? storedModifier.dailyHistory.filter((id): id is string => typeof id === "string") : [];
    const available = WEEKLY_MODIFIERS.filter((modifier) => !history.includes(modifier.id));
    const pool = available.length ? available : WEEKLY_MODIFIERS;
    const seed = [...battleDate].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    const modifier = pool[seed % pool.length];
    const dailyHistory = [...history, modifier.id].slice(-5);
    league = await prisma.weeklyMascotLeague.update({
      where: { id: league.id },
      data: { status: "ACTIVE", modifierJson: { ...modifier, dailyDate: battleDate, dailyHistory }, updatedAt: now },
    });
  } else if (league.status === "REGISTRATION") {
    league = await prisma.weeklyMascotLeague.update({ where: { id: league.id }, data: { status: "ACTIVE" } });
  }

  // Pre-generate matchups early in the day (after 08:00 BRT)
  if (minuteOfDay >= 8 * 60) {
    const existingToday = await prisma.weeklyMascotLeagueMatch.findFirst({ where: { leagueId: league.id, battleDate } });
    if (!existingToday) {
      const storedParticipants = await prisma.weeklyMascotLeagueParticipant.findMany({
        where: { leagueId: league.id },
        orderBy: [{ points: "desc" }, { wins: "desc" }, { damageDealt: "desc" }],
      });
      const woFreeWins = await loadWoFreeWins(league.id);
      const participants = storedParticipants.map((participant) => ({ ...participant, freeWins: woFreeWins.get(participant.playerId) ?? 0 }));
      if (participants.length >= 2) {
        const faced = await loadFacedOpponents(league.id);
        const todayPaired = new Map<string, Set<string>>();
        const byeCount = new Map<string, number>();
        const roundBase = await prisma.weeklyMascotLeagueMatch.count({ where: { leagueId: league.id } });

        for (const battleSlot of [1, 2, 3]) {
          const pairings = pairWithinTiers(participants, faced, todayPaired, byeCount, `${league.id}:${battleDate}:${battleSlot}`);
          for (const pair of pairings) {
            if (pair.bId) {
              const pA = participants.find(p => p.playerId === pair.aId)!;
              const pB = participants.find(p => p.playerId === pair.bId)!;
              const { oddsA, oddsB } = calculateLeagueOdds(pA, pB);
              await prisma.weeklyMascotLeagueMatch.create({
                data: { id: createId(), leagueId: league.id, roundNumber: roundBase + battleSlot, battleDate, battleSlot, scheduledAt: now, playerAId: pair.aId, playerBId: pair.bId, status: "SCHEDULED", resultJson: { oddsA, oddsB } },
              });
              // faced/todayPaired já são atualizados por pairWithinTiers.
            } else {
              await prisma.weeklyMascotLeagueMatch.create({
                data: { id: createId(), leagueId: league.id, roundNumber: roundBase + battleSlot, battleDate, battleSlot, scheduledAt: now, playerAId: pair.aId, status: "BYE", resolvedAt: now },
              });
              await prisma.weeklyMascotLeagueParticipant.updateMany({
                where: { leagueId: league.id, playerId: pair.aId },
                data: { points: { increment: 3 }, byes: { increment: 1 }, updatedAt: now },
              });
            }
          }
        }
      }
    }
  }

  let dueSlots = [
    { slot: 1, minute: 20 * 60 },
    { slot: 2, minute: 20 * 60 + 10 },
    { slot: 3, minute: 20 * 60 + 20 },
  ].filter((entry) => minuteOfDay >= entry.minute);

  if (dueSlots.length) {
    const completedSlots = await prisma.weeklyMascotLeagueMatch.findMany({
      where: { leagueId: league.id, battleDate, battleSlot: { in: dueSlots.map((entry) => entry.slot) }, status: { in: ["RESOLVED", "WO"] } },
      select: { battleSlot: true },
      distinct: ["battleSlot"],
    });
    const completed = new Set(completedSlots.map((match) => match.battleSlot));
    dueSlots = dueSlots.filter((entry) => !completed.has(entry.slot));
  }

  if (dueSlots.length) {
    const participants = await prisma.weeklyMascotLeagueParticipant.findMany({ where: { leagueId: league.id }, select: { playerId: true } });
    const playerIds = participants.map((participant) => participant.playerId);
    const [existingTeams, previousTeams, allMascots, seasonPlayers] = await Promise.all([
      prisma.weeklyMascotLeagueDailyTeam.findMany({ where: { leagueId: league.id, battleDate, playerId: { in: playerIds } }, select: { playerId: true, battleSlot: true, mascotIdsJson: true, rolesJson: true } }),
      prisma.weeklyMascotLeagueDailyTeam.findMany({
        where: { leagueId: league.id, battleDate: { lt: battleDate }, playerId: { in: playerIds }, battleSlot: { in: dueSlots.map((entry) => entry.slot) } },
        select: { playerId: true, battleSlot: true, battleDate: true, mascotIdsJson: true, rolesJson: true },
        orderBy: { battleDate: "desc" },
      }),
      prisma.mascot.findMany({
        where: { playerId: { in: playerIds } },
        select: {
          id: true,
          playerId: true,
          season: true,
          isFavorite: true,
          level: true,
          statForce: true, diseasedAt: true,
          statAgility: true,
          statVitality: true,
          statInstinct: true,
          statCharisma: true,
          pokemonId: true,
          megaEvolvedAt: true,
          megaEvolvedFromPokemonId: true,
        },
        orderBy: [{ isFavorite: "desc" }, { level: "desc" }],
      }),
      prisma.player.findMany({ where: { id: { in: playerIds }, seasonModeSince: { not: null } }, select: { id: true, seasonModeSince: true } }),
    ]);
    const seasonOf = new Map(seasonPlayers.map((p) => [p.id, seasonFilter(p.seasonModeSince, eventStart(league.weekStart)).season]));
    const mascots = allMascots.filter((m) => (seasonOf.get(m.playerId) ?? m.season) === m.season);
    const teamKey = new Set(existingTeams.map((team) => `${team.playerId}:${team.battleSlot}`));
    const previousByKey = new Map<string, typeof previousTeams[number]>();
    for (const team of previousTeams) {
      const key = `${team.playerId}:${team.battleSlot}`;
      if (!previousByKey.has(key)) previousByKey.set(key, team);
    }
    const usedByPlayer = new Map<string, Set<string>>();
    for (const team of existingTeams) {
      const used = usedByPlayer.get(team.playerId) ?? new Set<string>();
      for (const id of (team.mascotIdsJson as string[])) used.add(id);
      usedByPlayer.set(team.playerId, used);
    }
    const mascotsByPlayer = new Map<string, typeof mascots>();
    for (const mascot of mascots) mascotsByPlayer.set(mascot.playerId, [...(mascotsByPlayer.get(mascot.playerId) ?? []), mascot]);
    const mascotById = new Map(mascots.map((mascot) => [mascot.id, mascot]));

    await prisma.$transaction(async (tx) => {
      for (const participant of participants) {
        const used = usedByPlayer.get(participant.playerId) ?? new Set<string>();
        for (const { slot } of dueSlots) {
          if (teamKey.has(`${participant.playerId}:${slot}`)) continue;
          const previous = previousByKey.get(`${participant.playerId}:${slot}`);
          const previousRoles = (previous?.rolesJson as Record<string, string> | null) ?? {};
          const inherited = ((previous?.mascotIdsJson as string[] | undefined) ?? []).flatMap((id) => {
            const mascot = mascotById.get(id);
            return mascot && !used.has(mascot.id) ? [mascot] : [];
          });
          const available = sortForAutoFill((mascotsByPlayer.get(participant.playerId) ?? [])
            .filter((mascot) => !used.has(mascot.id)));
          const selected = limitedDivision
            ? buildDivisionValidTeam(inherited, available, 6, 2)
            : buildDivisionValidTeam(inherited, available, 6, Number.POSITIVE_INFINITY);
          for (const mascot of selected) used.add(mascot.id);
          const rolesJson = {
            ...recommendedRolesForMascots(selected),
            ...Object.fromEntries(selected.filter((mascot) => previousRoles[mascot.id]).map((mascot) => [mascot.id, previousRoles[mascot.id]])),
          };
          await tx.weeklyMascotLeagueDailyTeam.create({
            data: {
              id: createId(),
              leagueId: league!.id,
              playerId: participant.playerId,
              battleDate,
              battleSlot: slot,
              source: previous ? "INHERITED_AUTO" : "AUTO_FAVORITE",
              mascotIdsJson: selected.map((mascot) => mascot.id),
              rolesJson,
              lockedAt: now,
              updatedAt: now,
            },
          });
        }
      }
    });
  }

  if (dueSlots.length > 0) {
    await publishLeagueTicker({
      type: "WEEKLY_LEAGUE_FIGHT_DAY",
      message: narrateFightDay(battleDate.slice(5).split("-").reverse().join("/"), (league.modifierJson as { name?: string } | null)?.name, `${league.id}:${battleDate}`),
      href: "/combates/liga-semanal",
      eventKey: `weekly-league:fight-day:${league.id}:${battleDate}`,
      priority: 1,
      ttlHours: 18,
    });
  }

  const results = [];
  for (const { slot } of dueSlots) results.push({ slot, result: await simulateRoundAction(league.id, slot, automationSecret) });

  let finalized: unknown = null;
  if (weekday === "Fri" && minuteOfDay >= 20 * 60 + 30) finalized = await finalizeLeagueAction(league.id, automationSecret);
  return { success: true, leagueId: league.id, battleDate, modifier: (league.modifierJson as Record<string, unknown>)?.id, results, finalized };
}

// ── Preferência de esconder resultados (spoiler) ──────────────────────────────

export async function setHideLeagueResultsAction(hide: boolean): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await getAppSession();
    if (!session?.user) return { ok: false, error: "Não autenticado." };
    const player = await getSessionPlayer(session.user.id);
    if (!player) return { ok: false, error: "Jogador não encontrado." };
    await prisma.player.update({ where: { id: player.id }, data: { hideLeagueResults: hide } });
    revalidatePath("/combates/liga-semanal");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// Marca o resultado de uma partida como revelado permanentemente para o jogador
// (ao clicar em "revelar" ou ao assistir o replay).
export async function revealLeagueMatchResultAction(matchId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!matchId) return { ok: false, error: "Partida inválida." };
    const session = await getAppSession();
    if (!session?.user) return { ok: false, error: "Não autenticado." };
    const player = await getSessionPlayer(session.user.id);
    if (!player) return { ok: false, error: "Jogador não encontrado." };
    await prisma.weeklyMascotLeagueResultReveal.upsert({
      where: { playerId_matchId: { playerId: player.id, matchId } },
      update: {},
      create: { playerId: player.id, matchId },
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}
