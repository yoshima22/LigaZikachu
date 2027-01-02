import { eventStart, seasonFilter, seasonModeApplies } from "@/lib/season-mode";
import { Prisma } from "@prisma/client";
import { getChampionHighlights, getWeeklyHighlights } from "@/lib/weekly-league-highlights";
import { prisma } from "@/lib/prisma";
import { weeklyLeagueKey } from "@/lib/weekly-league-key";
import { WEEKLY_MODIFIERS } from "./constants";
import { enrollWeeklyPlayers, findAutoEnrollPlayers, isAutoEnrollOff, planWeeklyTiers, WEEKLY_STANDINGS_ORDER } from "./enrollment";
import { getActiveWeeklyLeagueSabotage, getOrderStepUnlockState } from "@/lib/raid-event";
import { WEEKLY_TIERS_START, withTierRank } from "@/lib/weekly-league-tiers";
import { getWeeklyTeamEditWindow } from "./team-edit-window";

function formatPlayerLabel(p: { displayName: string; ptcglNick?: string | null; user?: { email?: string | null } | null }): string {
  const base = p.displayName;
  if (p.ptcglNick) return `${base} (${p.ptcglNick})`;
  if (p.user?.email) return `${base} (${p.user.email.split("@")[0]})`;
  return base;
}

/**
 * Divisão que o jogador deve ver anunciada. Com a liga encerrada, vale a da próxima
 * semana (junto com a lista de todos); com a liga aberta, a da semana atual.
 */
async function getTierNews(league: { id: string; status: string; weekStart: Date }, playerId: string) {
  const ended = league.status === "FINISHED";
  const weekStart = ended ? new Date(league.weekStart.getTime() + 7 * 86_400_000) : league.weekStart;
  if (weekStart < WEEKLY_TIERS_START) return { tierNotice: null, nextTiers: [] };
  let tiers: Map<string, string | null>;
  let from: string | null;
  if (ended) {
    const ids = (await findAutoEnrollPlayers(prisma, weekStart)).map((p) => p.id);
    tiers = await planWeeklyTiers(prisma, weekStart, ids);
    from = (await prisma.weeklyMascotLeagueParticipant.findUnique({ where: { leagueId_playerId: { leagueId: league.id, playerId } }, select: { tier: true } }))?.tier ?? null;
  } else {
    tiers = new Map((await prisma.weeklyMascotLeagueParticipant.findMany({ where: { leagueId: league.id }, select: { playerId: true, tier: true } })).map((p) => [p.playerId, p.tier]));
    from = (await prisma.weeklyMascotLeagueParticipant.findFirst({
      where: { playerId, league: { weekStart: { lt: league.weekStart }, status: "FINISHED" } },
      orderBy: { league: { weekStart: "desc" } },
      select: { tier: true },
    }))?.tier ?? null;
  }
  const tier = tiers.get(playerId) ?? null;
  const names = ended ? new Map((await prisma.player.findMany({ where: { id: { in: [...tiers.keys()] } }, select: { id: true, displayName: true, ptcglNick: true } })).map((p) => [p.id, formatPlayerLabel(p)])) : new Map<string, string>();
  return {
    tierNotice: tier ? { tier, from, weekStart: weekStart.toISOString().slice(0, 10), players: [...tiers.values()].filter((t) => t === tier).length } : null,
    nextTiers: ended ? [...tiers].map(([id, t]) => ({ playerId: id, tier: t, playerName: names.get(id) ?? "Jogador" })) : [],
  };
}

async function ensureCurrentLeague() {
  const weekKey = weeklyLeagueKey();
  const existing = await prisma.weeklyMascotLeague.findUnique({ where: { weekKey } });
  if (existing) return existing;

  const now = new Date();
  const day = now.getDay();
  if (day === 0 || day === 6) return null;
  const monday = new Date(now);
  monday.setDate(now.getDate() + (day === 0 ? -6 : 1 - day));
  monday.setHours(0, 0, 0, 0);
  const friday = new Date(monday);
  friday.setDate(monday.getDate() + 4);
  friday.setHours(23, 59, 59, 999);
  const battleDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  const modifier = WEEKLY_MODIFIERS[[...battleDate].reduce((sum, char) => sum + char.charCodeAt(0), 0) % WEEKLY_MODIFIERS.length];

  try {
    return await prisma.$transaction(async (tx) => {
      const league = await tx.weeklyMascotLeague.create({ data: { weekKey, weekStart: monday, weekEnd: friday, status: "ACTIVE", modifierJson: { ...modifier, dailyDate: battleDate, dailyHistory: [modifier.id] } } });
      const players = await findAutoEnrollPlayers(tx, monday, now);
      await enrollWeeklyPlayers(tx, league, players.map((player) => player.id));
      return league;
    });
  } catch {
    return prisma.weeklyMascotLeague.findUnique({ where: { weekKey } });
  }
}

export async function getLeaguePageData(playerId: string, displayName: string, admin = false) {
  const teamSelection = getWeeklyTeamEditWindow();
  // Current active league (if any)
  let currentLeague = null;
  let participants: unknown[] = [];
  let myTeams: unknown[] = [];
  let todayMatches: unknown[] = [];
  let previousMatches: unknown[] = [];
  let allMascots: unknown[] = [];
  let weekHighlights: any[] = [];
  let opponentAnalyses: Record<string, any> = {};
  // Preferência de esconder resultados (spoiler) e partidas já reveladas pelo jogador.
  let hideResults = false;
  let autoEnroll = true;
  let casualMode = false;
  let seasonModeSince: Date | null = null;
  let revealedMatchIds: string[] = [];
  try {
    const prefRow = await prisma.player.findUnique({ where: { id: playerId }, select: { hideLeagueResults: true, notes: true, casualMode: true, seasonModeSince: true } });
    seasonModeSince = prefRow?.seasonModeSince ?? null;
    hideResults = prefRow?.hideLeagueResults ?? false;
    autoEnroll = !isAutoEnrollOff(prefRow?.notes);
    casualMode = prefRow?.casualMode ?? false;
  } catch {}
  let lastChampion: {
    playerName: string; weekKey: string; points: number; wins: number; losses: number;
    avatarUrl: string | null; playerId: string;
    topAttacker: { name: string; pokemonId: number; damageDealt: number } | null;
    topDefender: { name: string; pokemonId: number; damageTaken: number } | null;
    topSupport: { name: string; pokemonId: number; heals: number } | null;
    runnersUp: { position: number; playerName: string; avatarUrl: string | null; points: number; wins: number; losses: number; playerId: string }[];
    tier: string | null;
    otherChampions: { playerId: string; playerName: string; avatarUrl: string | null; tier: string }[];
  } | null = null;

  // Load last finished league champion
  try {
    const lastFinished = await (prisma as any).weeklyMascotLeague.findFirst({
      where: { status: "FINISHED", championPlayerId: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { weekKey: true, championPlayerId: true },
    });
    if (lastFinished?.championPlayerId) {
      const champ = await prisma.player.findUnique({
        where: { id: lastFinished.championPlayerId },
        select: { displayName: true, ptcglNick: true, avatarUrl: true },
      });
      const champParticipant = await (prisma as any).weeklyMascotLeagueParticipant.findFirst({
        where: { leagueId: (await (prisma as any).weeklyMascotLeague.findFirst({ where: { weekKey: lastFinished.weekKey } }))?.id, playerId: lastFinished.championPlayerId },
        select: { tier: true, points: true, wins: true, losses: true },
      });
      if (champ) {
        let topAttacker: { name: string; pokemonId: number; damageDealt: number } | null = null;
        let topDefender: { name: string; pokemonId: number; damageTaken: number } | null = null;
        let topSupport: { name: string; pokemonId: number; heals: number } | null = null;

        try {
          const champLeague = await (prisma as any).weeklyMascotLeague.findFirst({ where: { weekKey: lastFinished.weekKey } });
          if (champLeague) {
            ({ topAttacker, topDefender, topSupport } = await getChampionHighlights(champLeague.id, lastFinished.championPlayerId));
          }
        } catch {}

        // 2º e 3º colocados (pódio) da mesma liga finalizada
        // Campeões das outras divisões na mesma semana
        let otherChampions: { playerId: string; playerName: string; avatarUrl: string | null; tier: string }[] = [];
        let runnersUp: { position: number; playerName: string; avatarUrl: string | null; points: number; wins: number; losses: number; playerId: string }[] = [];
        try {
          const standingsLeague = await (prisma as any).weeklyMascotLeague.findFirst({
            where: { weekKey: lastFinished.weekKey },
            select: { id: true },
          });
          if (standingsLeague) {
            const parts = await (prisma as any).weeklyMascotLeagueParticipant.findMany({
              where: { leagueId: standingsLeague.id },
              select: { playerId: true, tier: true, points: true, wins: true, losses: true, finalRank: true, damageDealt: true, survivorsScore: true, damageTaken: true },
              // finalRank é a classificação oficial gravada na finalização — usar como
              // fonte da verdade (mesma ordem do campeão). As métricas ficam como
              // desempate para ligas antigas sem finalRank.
              orderBy: [
                { finalRank: { sort: "asc", nulls: "last" } },
                { points: "desc" },
                { wins: "desc" },
                { damageDealt: "desc" },
                { survivorsScore: "desc" },
                { damageTaken: "asc" },
              ],
            });
            const ids = (parts as Array<{ playerId: string }>).map((p) => p.playerId);
            const pls = await prisma.player.findMany({
              where: { id: { in: ids } },
              select: { id: true, displayName: true, ptcglNick: true, avatarUrl: true, active: true, user: { select: { role: true, status: true } } },
            });
            const validMap = new Map(
              pls
                .filter((p) => p.active && p.user.status === "ACTIVE" && !["ADMIN", "SUPER_ADMIN"].includes(p.user.role))
                .map((p) => [p.id, p] as const),
            );
            const champTier = champParticipant?.tier ?? null;
            otherChampions = (parts as Array<{ playerId: string; tier: string | null; finalRank: number | null }>)
              .filter((p) => p.tier && p.tier !== champTier && p.finalRank === 1 && validMap.has(p.playerId))
              .map((p) => ({ playerId: p.playerId, playerName: formatPlayerLabel({ displayName: validMap.get(p.playerId)!.displayName, ptcglNick: validMap.get(p.playerId)!.ptcglNick }), avatarUrl: validMap.get(p.playerId)!.avatarUrl ?? null, tier: p.tier! }))
              .sort((a, b) => a.tier.localeCompare(b.tier));
            runnersUp = (parts as Array<{ playerId: string; tier: string | null; points: number; wins: number; losses: number }>)
              .filter((p) => (p.tier ?? null) === champTier && validMap.has(p.playerId) && p.playerId !== lastFinished.championPlayerId)
              .slice(0, 2)
              .map((p, i) => {
                const pl = validMap.get(p.playerId)!;
                return {
                  position: i + 2,
                  playerName: pl.ptcglNick ? `${pl.displayName} (${pl.ptcglNick})` : pl.displayName,
                  avatarUrl: pl.avatarUrl ?? null,
                  points: p.points,
                  wins: p.wins,
                  losses: p.losses,
                  playerId: p.playerId,
                };
              });
          }
        } catch {}

        lastChampion = {
          playerName: champ.ptcglNick ? `${champ.displayName} (${champ.ptcglNick})` : champ.displayName,
          weekKey: lastFinished.weekKey,
          points: champParticipant?.points ?? 0,
          wins: champParticipant?.wins ?? 0,
          losses: champParticipant?.losses ?? 0,
          avatarUrl: champ.avatarUrl ?? null,
          playerId: lastFinished.championPlayerId,
          topAttacker,
          topDefender,
          topSupport,
          runnersUp,
          tier: champParticipant?.tier ?? null,
          otherChampions,
        };
      }
    }
  } catch {}

  try {
    currentLeague = await (prisma as any).weeklyMascotLeague.findFirst({
      where: { status: { in: ["REGISTRATION", "ACTIVE", "FINISHED"] } },
      orderBy: { createdAt: "desc" },
    });
    if (!currentLeague) currentLeague = await ensureCurrentLeague();
  } catch { /* table may not exist yet */ }

  if (currentLeague) {
    try {
      participants = await (prisma as any).weeklyMascotLeagueParticipant.findMany({
        where: { leagueId: (currentLeague as any).id },
        select: { id: true, playerId: true, tier: true, points: true, wins: true, losses: true, draws: true, woLosses: true, byes: true, survivorsScore: true, damageDealt: true, damageTaken: true, finalRank: true, rewardGranted: true },
        orderBy: WEEKLY_STANDINGS_ORDER,
      });
      const playerIds = (participants as Array<{ playerId: string }>).map((entry) => entry.playerId);
      const players = await prisma.player.findMany({
        where: { id: { in: playerIds } },
        select: { id: true, displayName: true, ptcglNick: true, active: true, user: { select: { role: true, status: true, email: true } } },
      });
      const validPlayerIds = new Set(players.filter(p => p.active && p.user.status === "ACTIVE" && !["ADMIN", "SUPER_ADMIN"].includes(p.user.role)).map(p => p.id));
      const nameById = new Map(players.map((entry) => [entry.id, formatPlayerLabel(entry)]));
      participants = withTierRank((participants as Array<Record<string, unknown> & { playerId: string; tier: string | null }>)
        .filter((entry) => validPlayerIds.has(entry.playerId))
        .map((entry) => ({
          ...entry,
          playerName: nameById.get(entry.playerId) ?? "Jogador",
        })));
    } catch { /* table may not exist yet */ }

    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
    try {
      const selectedTeams = await (prisma as any).weeklyMascotLeagueDailyTeam.findMany({
        where: { leagueId: (currentLeague as any).id, playerId, battleDate: teamSelection.battleDate },
        orderBy: { battleSlot: "asc" },
      });
      const selectedSlots = new Set((selectedTeams as any[]).map((t: any) => t.battleSlot));
      const result = [...selectedTeams] as any[];

      // Herdar slots faltantes do último dia registrado
      for (const slot of [1, 2, 3]) {
        if (selectedSlots.has(slot)) continue;
        const lastTeam = await (prisma as any).weeklyMascotLeagueDailyTeam.findFirst({
          where: {
            leagueId: (currentLeague as any).id,
            playerId,
            battleSlot: slot,
            battleDate: { lt: teamSelection.battleDate },
          },
          orderBy: { battleDate: "desc" },
        });
        if (lastTeam) result.push({ ...lastTeam, battleDate: teamSelection.battleDate, inherited: true });
      }
      myTeams = result.sort((a: any, b: any) => a.battleSlot - b.battleSlot);
    } catch { /* table may not exist yet */ }

    // Load which players registered teams today
    try {
      const todayTeams = await (prisma as any).weeklyMascotLeagueDailyTeam.findMany({
        where: { leagueId: (currentLeague as any).id, battleDate: today },
        select: { playerId: true, battleSlot: true },
      });
      const teamsByPlayer = new Map<string, number[]>();
      for (const t of todayTeams as Array<{ playerId: string; battleSlot: number }>) {
        const slots = teamsByPlayer.get(t.playerId) ?? [];
        slots.push(t.battleSlot);
        teamsByPlayer.set(t.playerId, slots);
      }
      participants = (participants as Array<Record<string, unknown> & { playerId: string }>).map((entry) => ({
        ...entry,
        teamsToday: teamsByPlayer.get(entry.playerId)?.length ?? 0,
      }));
    } catch {}

    try {
      let matchDate = today;
      const todayCount = await (prisma as any).weeklyMascotLeagueMatch.count({
        where: { leagueId: (currentLeague as any).id, battleDate: today },
      });
      if (!todayCount) {
        const lastMatch = await (prisma as any).weeklyMascotLeagueMatch.findFirst({
          where: { leagueId: (currentLeague as any).id },
          orderBy: { battleDate: "desc" },
          select: { battleDate: true },
        });
        if (lastMatch) matchDate = lastMatch.battleDate;
      }
      const rawMatches = await (prisma as any).weeklyMascotLeagueMatch.findMany({
        where: { leagueId: (currentLeague as any).id, battleDate: matchDate },
        select: { id: true, roundNumber: true, battleDate: true, battleSlot: true, playerAId: true, playerBId: true, winnerId: true, loserId: true, isDraw: true, playerASurvivors: true, playerBSurvivors: true, playerADamageDealt: true, playerBDamageDealt: true, status: true, resolvedAt: true },
        orderBy: [{ battleSlot: "asc" }, { createdAt: "asc" }],
      });
      const previousRaw = await (prisma as any).weeklyMascotLeagueMatch.findMany({
        where: { leagueId: (currentLeague as any).id, battleDate: { lt: matchDate } },
        select: { id: true, roundNumber: true, battleDate: true, battleSlot: true, playerAId: true, playerBId: true, winnerId: true, loserId: true, isDraw: true, playerASurvivors: true, playerBSurvivors: true, playerADamageDealt: true, playerBDamageDealt: true, status: true, resolvedAt: true },
        orderBy: [{ battleDate: "desc" }, { battleSlot: "asc" }, { createdAt: "asc" }],
      });
      const matches = [...rawMatches, ...previousRaw] as any[];
      const matchPlayerIds = [...new Set(matches.flatMap(m => [m.playerAId, m.playerBId]).filter(Boolean))] as string[];
      const matchPlayers = await prisma.player.findMany({ where: { id: { in: matchPlayerIds } }, select: { id: true, displayName: true, ptcglNick: true, user: { select: { email: true } } } });
      const names = new Map(matchPlayers.map(p => [p.id, formatPlayerLabel(p)]));
      const replayFlags = matches.length ? await prisma.$queryRaw<Array<{ id: string; available: boolean; result: Prisma.JsonValue }>>(Prisma.sql`
        SELECT id, ("replayJson" IS NOT NULL AND "replayJson" <> 'null'::jsonb) AS available,
          jsonb_build_object('oddsA', "resultJson"->'oddsA', 'oddsB', "resultJson"->'oddsB',
            'reason', "resultJson"->'reason', 'availableMascots', "resultJson"->'availableMascots',
            'requiredMascots', "resultJson"->'requiredMascots', 'loserId', "resultJson"->'loserId') AS result
        FROM weekly_mascot_league_matches WHERE id IN (${Prisma.join(matches.map(m => m.id))})
      `) : [];
      const available = new Set(replayFlags.filter(r => r.available).map(r => r.id));
      const results = new Map(replayFlags.map(r => [r.id, r.result]));
      const summary = (m: any) => ({ ...m, resultJson: results.get(m.id), hasReplay: available.has(m.id), playerAName: names.get(m.playerAId) ?? "Jogador", playerBName: m.playerBId ? names.get(m.playerBId) ?? "Jogador" : null });
      todayMatches = rawMatches.map(summary);
      previousMatches = previousRaw.map(summary);
    } catch { /* table may not exist yet */ }

    // Partidas de hoje já reveladas por este jogador (para a preferência de spoiler).
    try {
      const todayMatchIds = (todayMatches as Array<{ id: string }>).map((m) => m.id);
      if (todayMatchIds.length > 0) {
        const reveals = await prisma.weeklyMascotLeagueResultReveal.findMany({
          where: { playerId, matchId: { in: todayMatchIds } },
          select: { matchId: true },
        });
        revealedMatchIds = reveals.map((r) => r.matchId);
      }
    } catch {}

    // Load ALL resolved matches this week for highlights
    try {
      weekHighlights = await getWeeklyHighlights((currentLeague as any).id);
    } catch { /* ok */ }

    // Scouting carregado sob demanda; nenhum replay histórico entra no carregamento inicial.
  }

  let walletBalance = 0;
  let leagueInventory: { type: string; quantity: number }[] = [];
  let selectedBattleItems: { battleSlot: number; effectType: string }[] = [];
  const [orderSabotage, orderLeagueStepState] = await Promise.all([
    getActiveWeeklyLeagueSabotage(),
    getOrderStepUnlockState("MASCOT_LEAGUE_LAST_PLACE_THREE_CLICKS"),
  ]);

  try {
    const wallet = await prisma.zikaCoinWallet.findUnique({ where: { playerId }, select: { balance: true } });
    walletBalance = wallet?.balance ?? 0;
  } catch {}

  try {
    const inv = await prisma.playerInventory.findMany({
      where: {
        playerId,
        quantity: { gt: 0 },
        item: { type: { in: [
          "LEAGUE_CAPTAIN_BAND", "LEAGUE_FORMATION_WHISTLE", "LEAGUE_BENCH_SHIELD",
          "LEAGUE_CHEER_FLAG", "LEAGUE_ENGUICA_STRATEGY", "LEAGUE_ANALYSIS_LANTERN",
          "LEAGUE_ROUND_BOOTS", "LEAGUE_LOCKER_TONIC",
          "LEAGUE_CONFUSION_SPRAY", "LEAGUE_WRONG_SIGN", "LEAGUE_ANNOYING_WHISTLE",
          "LEAGUE_FIELD_SAND", "LEAGUE_EVIL_EYE", "LEAGUE_CROWD_NOISE",
          "LEAGUE_EMBARRASSING_TAPE", "LEAGUE_PROVOCATION_TICKET",
        ] } },
      },
      include: { item: { select: { type: true } } },
    });
    const totals = new Map<string, number>();
    for (const entry of inv) totals.set(entry.item.type, (totals.get(entry.item.type) ?? 0) + entry.quantity);
    leagueInventory = [...totals].map(([type, quantity]) => ({ type, quantity }));
  } catch {}

  if (currentLeague) {
    try {
      selectedBattleItems = await prisma.weeklyMascotLeagueBattleItem.findMany({
        where: { leagueId: (currentLeague as any).id, playerId, battleDate: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()), consumedAt: null, refundedAt: null },
        select: { battleSlot: true, effectType: true },
      });
    } catch {}
  }

  const seasonStart = currentLeague ? eventStart((currentLeague as any).weekStart) : null;
  try {
    const rows = await prisma.mascot.findMany({
      where: { playerId, ...seasonFilter(seasonModeSince, seasonStart) },
      select: {
        id: true, season: true, pokemonId: true, isShiny: true, nickname: true, level: true, hatchedFromEggType: true, labStars: true,
        statForce: true, statAgility: true, statInstinct: true, statVitality: true, statCharisma: true, diseasedAt: true,
        megaEvolvedAt: true, megaEvolvedFromPokemonId: true, preferredCombatRole: true,
        abilityChoice: true, abilityTypeChoice: true, hiddenAbilityUnlocked: true,
        stanceUnlocks: { select: { stanceKey: true } },
      },
      orderBy: { level: "desc" },
    });
    const { isMegaEvolvedMascot } = await import("@/lib/battle-divisions");
    allMascots = rows.map(({ stanceUnlocks, ...m }) => ({ ...m, unlockedStances: stanceUnlocks.map((unlock) => unlock.stanceKey), isMega: isMegaEvolvedMascot(m) }));
  } catch { /* should always work */ }

  // Divisão atual do modo (LIMITED/UNLIMITED) para o client validar/avisar.
  let weeklyDivision: "LIMITED" | "UNLIMITED" = "LIMITED";
  try {
    const { getBattleModeDivision } = await import("@/lib/battle-division-settings");
    weeklyDivision = await getBattleModeDivision("WEEKLY_LEAGUE");
  } catch { /* keep default */ }

  return {
    player: { id: playerId, displayName, walletBalance, isAdmin: admin },
    currentLeague,
    participants,
    myTeams,
    teamSelection,
    todayMatches,
    previousMatches,
    availableMascots: allMascots,
    weeklyDivision,
    // Ligou o modo temporada com a liga andando: nela os mascotes antigos seguem liberados.
    seasonModeLate: Boolean(seasonStart && seasonModeSince) && (currentLeague as any)?.status !== "FINISHED" && !seasonModeApplies(seasonModeSince, seasonStart),
    leagueInventory,
    selectedBattleItems,
    orderSabotage,
    orderLeagueStepState,
    weekHighlights,
    opponentAnalyses,
    lastChampion,
    hideResults,
    autoEnroll,
    casualMode,
    revealedMatchIds,
    ...(currentLeague ? await getTierNews(currentLeague as any, playerId).catch(() => null) : null),
  };
}
