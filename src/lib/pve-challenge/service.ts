/**
 * Desafios PvE — serviço (banco). Sem "use server": as actions chamam daqui.
 * Uma luta por chamada, em transação com lock por jogador. Nada é gravado em
 * arena_battles (gargalo conhecido); o estado da run vive em pve_challenge_runs.
 */
import { playerSeasonFilter } from "@/lib/season-mode-server";
import { UPDATE_1209_AT_MS } from "@/lib/update-2026-12-09";
import { susCostFor } from "@/lib/supporter-benefits";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { brtDayKey } from "@/lib/arena-neutralization";
import { getCombatRoleLabel, normalizeCombatRole } from "@/lib/combat-roles";
import {
  buildPveChallengeOpponent,
  runArenaCombat,
  toArenaMascot,
  validateArenaMascots,
  type ArenaMascot,
} from "@/lib/arena-z";
import { buildTrainingAbilityPlan } from "@/lib/arena-z-training-abilities";
import { addExp } from "@/lib/mascot";
import { expToNextLevel, getPokemonName, getStaticSpriteUrl, mascotTypes, PERSONALITY_LABEL } from "@/lib/mascot-data";
import { availableAbilities, getAbilityInfo, resolveAbilitySlug } from "@/lib/abilities";
import { getStanceUnlockMap } from "@/lib/stance-unlocks";
import { mascotStaticSprite, mascotSprite } from "./sprite";
import { computeSupport, runScore, supportPoints, type SupportTurn } from "./support";
import { isMegaEvolvedMascot, validateBattleDivision } from "@/lib/battle-divisions";
import type { ReplayLineMon, ReplayLogEntry } from "@/lib/replay-modern";
import { ARENA_Z_CONFIG } from "@/lib/arena-z";
import { rollJohtoBox, type JohtoReward } from "@/lib/johto-reward-boxes";
import { grantJohtoRewards } from "@/lib/johto-reward-grant";
import type { AbilityLineup } from "@/lib/abilities/combat";
import {
  applyDailyCap,
  coinMultiplier,
  coinsForWin,
  debuffPct,
  enemyExtraLevels,
  EXP_ITEMS,
  expItem,
  expItemAmount,
  isDoppelBattle,
  isEliteBattle,
  pickDoppel,
  pveBox,
  PVE_CONFIG,
  rewardBreakdown,
  settleBank,
  teamPower,
  type PveKind,
} from "./config";

const BATTLE_MAX_MEGAS = 2;
type Tx = Prisma.TransactionClient;
const lock = (tx: Tx, playerId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"pve:" + playerId}))`;

export type PveMascotCard = {
  id: string;
  season: number;
  pokemonId: number;
  name: string;
  species: string;
  level: number;
  sprite: string;
  shiny: boolean;
  eggType: string | null;
  labStars: number;
  personality: string;
  personalityLabel: string;
  types: string[];
  stats: { force: number; agility: number; vitality: number; instinct: number; charisma: number };
  preferredRole: string | null;
  unlockedStances: string[];
  ability: string | null;
  /** Habilidades que o mascote pode usar (slugs) e a atual (escolha salva no mascote). */
  abilityOptions: string[];
  abilitySlug: string | null;
  /** Mega evoluído (a equipe aceita no máximo 2). */
  mega: boolean;
  /** Motivo de não poder entrar em desafio de verdade (o debug ignora). */
  block: string | null;
};

export type FightView = {
  won: boolean;
  number: number;
  doppel: boolean;
  elite: boolean;
  entry: FightLogEntry;
  botName: string;
  coins: number;
  replay: {
    lineA: ReplayLineMon[];
    lineB: ReplayLineMon[];
    log: ReplayLogEntry[];
    sprites: Record<string, string>;
    sideA: string;
    sideB: string;
  };
  mine: { pokemonId: number; name: string; level: number; hp: number }[];
  theirs: { pokemonId: number; name: string; level: number; hp: number }[];
  /** Só em run de debug: números por trás da luta. */
  debug?: { debuffPct: number; enemyExtraLevels: number; source: string; enemyLevels: number[]; myLevels: number[] };
  ended: null | { outcome: string; kept: number; lost: number; granted: number; capped: boolean; expTier: number | null };
};

/** Uma luta no relatório da run. */
export type FightLogEntry = {
  n: number; won: boolean; name: string; clone: boolean; elite: boolean; coins: number;
  debuffPct: number; extraLevels: number; myLevels: number[]; enemyLevels: number[];
  turns: number; dealt: number; received: number; kos: number;
  per: Record<string, { name: string; pokemonId: number; dealt: number; received: number; kos: number; guard?: number; heal?: number; buff?: number; debuff?: number }>;
};
export type EndSummary = { outcome: string; kept: number; lost: number; granted: number; capped: boolean; expTier: number | null };
/** Prévia do próximo clone (reconhecimento antes de lutar). */
export type CloneScout = {
  elite: boolean; fallback: boolean; powerPct: number;
  team: { pokemonId: number; name: string; level: number; sprite: string; types: string[]; role: string | null }[];
};
type CloneNext = { fallback?: boolean; elite: boolean; mascotIds?: string[]; roles?: Record<string, string>; ownerName?: string; powerPct?: number };

async function ensureAccount(tx: Tx | typeof prisma, playerId: string) {
  return tx.pveChallengeAccount.upsert({ where: { playerId }, update: {}, create: { playerId } });
}

export async function getPveState(playerId: string) {
  const today = brtDayKey();
  const [account, active, todayRuns, mascots, stanceMap, history] = await Promise.all([
    ensureAccount(prisma, playerId),
    prisma.pveChallengeRun.findFirst({ where: { playerId, status: "ACTIVE" } }),
    // A tentativa só é consumida ao ENCERRAR (conta no dia em que terminou).
    prisma.pveChallengeRun.count({ where: { playerId, dayKey: today, countsDaily: true, status: "ENDED" } }),
    prisma.mascot.findMany({
      where: { playerId, bazarListed: false, ...(await playerSeasonFilter(playerId)) },
      orderBy: [{ level: "desc" }],
      take: 600,
      include: { expeditions: { where: { status: "ACTIVE" }, take: 1, select: { id: true } }, routine: { select: { status: true } } },
    }),
    getStanceUnlockMap(playerId),
    prisma.pveChallengeRun.findMany({ where: { playerId, status: "ENDED" }, orderBy: { endedAt: "desc" }, take: 15, select: { id: true, kind: true, outcome: true, battles: true, doppelWins: true, bank: true, settledCoins: true, debug: true, practice: true, endedAt: true, createdAt: true, mascotIds: true, fightLog: true, endSummary: true } }),
  ]);
  const earnedToday = account.earnedDay === today ? account.earnedToday : 0;
  const boughtMask = account.expBoughtDay === today ? account.expBoughtMask : 0;
  const run = active
    ? { id: active.id, debug: active.debug, kind: active.kind as PveKind, battles: active.battles, bank: active.bank, doppelWins: active.doppelWins, mascotIds: active.mascotIds as string[], roles: ((active.roles as Record<string, string> | null) ?? {}), practice: active.practice, fightLog: ((active.fightLog as FightLogEntry[] | null) ?? []) }
    : null;
  const nextNumber = run ? run.battles + 1 : 0;
  const nextIsDoppel = run ? isDoppelBattle(run.kind, nextNumber) : false;
  const nextIsElite = run ? isEliteBattle(run.kind, nextNumber) : false;
  const scout = active && nextIsDoppel ? await ensureScout(active, nextIsElite) : null;
  const nextReward = run ? (run.practice ? { base: 0, mult: 1, bonus: 0, scale: 1, total: 0 } : rewardBreakdown(nextNumber, nextIsDoppel, nextIsElite, run.doppelWins)) : null;
  return {
    coins: account.coins,
    earnedToday,
    dailyCap: PVE_CONFIG.dailyCoinCap,
    expItems: EXP_ITEMS.map((i) => ({ tier: i.tier, name: i.name, cost: i.cost, pct: i.pct, boughtToday: boughtMask >> (i.tier - 1) & 1 ? true : false })),
    maxMegas: BATTLE_MAX_MEGAS,
    runsToday: todayRuns,
    dailyRuns: PVE_CONFIG.dailyRuns,
    susCost: await susCostFor(playerId, ARENA_Z_CONFIG.susCost),
    scout,
    nextReward,
    nextIsElite,
    nextEnemyExtra: run ? enemyExtraLevels(run.battles) : 0,
    coinMult: run ? coinMultiplier(run.doppelWins) : 1,
    run,
    nextDebuffPct: run ? debuffPct(run.battles) : 0,
    nextIsDoppel,
    maxBattles: PVE_CONFIG.maxBattles,
    history: history.map((h) => ({ ...h, kind: h.kind as PveKind, endedAt: h.endedAt?.toISOString() ?? null, createdAt: h.createdAt.toISOString(), mascotIds: h.mascotIds as string[], fightLog: (h.fightLog as FightLogEntry[] | null) ?? [], endSummary: (h.endSummary as EndSummary | null) ?? null })),
    mascots: mascots.map((m): PveMascotCard => {
      const now = new Date();
      const slug = resolveAbilitySlug({ pokemonId: m.pokemonId, choice: m.abilityChoice, hiddenUnlocked: Boolean(m.hiddenAbilityUnlocked), mode: "REAL" });
      const block =
        m.routine?.status === "ACTIVE" ? "Ocupado no Refúgio / Laços"
        : m.expeditions.length > 0 ? "Em expedição"
        : m.arenaState === "INJURED" ? "Ferido — precisa de SUS"
        : m.arenaState === "ARENA" ? "Em equipe da Arena"
        : m.arenaState === "TRACE_HIDING" || m.arenaState === "TRACE_HUNTING" ? "Em Caçada de Rastros"
        : m.restingUntil && m.restingUntil > now ? (m.arenaState === "FREE" ? "Em cooldown da Arena" : "Em repouso")
        : null;
      return {
        id: m.id,
        season: m.season,
        pokemonId: m.pokemonId,
        name: m.nickname ?? m.speciesNameOverride ?? getPokemonName(m.pokemonId),
        species: m.speciesNameOverride ?? getPokemonName(m.pokemonId),
        level: m.level,
        sprite: mascotSprite(m),
        shiny: m.isShiny,
        eggType: m.hatchedFromEggType ?? null,
        labStars: m.labStars,
        personality: m.personality,
        personalityLabel: PERSONALITY_LABEL[m.personality] ?? m.personality,
        types: mascotTypes(m),
        stats: { force: m.statForce, agility: m.statAgility, vitality: m.statVitality, instinct: m.statInstinct, charisma: m.statCharisma ?? 10 },
        preferredRole: m.preferredCombatRole,
        unlockedStances: stanceMap[m.id] ?? [],
        ability: slug ? (getAbilityInfo(slug)?.name ?? null) : null,
        abilityOptions: availableAbilities(m.pokemonId, Boolean(m.hiddenAbilityUnlocked), "REAL"),
        abilitySlug: slug,
        block,
        mega: isMegaEvolvedMascot({ id: m.id, pokemonId: m.pokemonId, megaEvolvedAt: m.megaEvolvedAt, megaEvolvedFromPokemonId: m.megaEvolvedFromPokemonId }),
      };
    }),
  };
}

export async function startRun(playerId: string, kind: PveKind, mascotIds: string[], opts: { debug?: boolean; startAt?: number; roles?: Record<string, string>; abilities?: { picks?: Record<string, string>; order?: string[] } } = {}) {
  const ids = [...new Set(mascotIds)];
  const debug = !!opts.debug;
  // Debug (admin): só confere a posse, sem exigir mascotes livres/descansados.
  if (debug) {
    if (ids.length < 1 || ids.length > 6) throw new Error("Selecione de 1 a 6 mascotes.");
    const owned = await prisma.mascot.count({ where: { id: { in: ids }, playerId } });
    if (owned !== ids.length) throw new Error("Um ou mais mascotes não pertencem ao jogador.");
  } else {
    await validateArenaMascots(playerId, ids);
    // Modo limitado: no máximo 2 megas na equipe.
    const rows = await prisma.mascot.findMany({ where: { id: { in: ids }, playerId }, select: { id: true, pokemonId: true, megaEvolvedAt: true, megaEvolvedFromPokemonId: true } });
    const v = validateBattleDivision(rows, "LIMITED", BATTLE_MAX_MEGAS);
    if (!v.valid) throw new Error(`Máximo de ${BATTLE_MAX_MEGAS} megas na equipe (você escolheu ${v.megaCount}).`);
  }
  // Habilidades da montagem: só mascotes da equipe; slug inválido cai no padrão (resolveAbilitySlug confere).
  const picks = Object.fromEntries(Object.entries(opts.abilities?.picks ?? {}).filter(([id, slug]) => ids.includes(id) && typeof slug === "string").map(([id, slug]) => [id, String(slug).slice(0, 80)]));
  const given = (opts.abilities?.order ?? []).filter((id) => ids.includes(id));
  const order = [...new Set([...given, ...ids])];
  const today = brtDayKey();
  const startAt = debug ? Math.min(PVE_CONFIG.maxBattles - 1, Math.max(0, Math.floor(opts.startAt ?? 0))) : 0;

  let practice = false;
  await prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    if (await tx.pveChallengeRun.findFirst({ where: { playerId, status: "ACTIVE" }, select: { id: true } })) throw new Error("Você já tem um desafio em andamento.");
    if (!debug) {
      const used = await tx.pveChallengeRun.count({ where: { playerId, dayKey: today, countsDaily: true, status: "ENDED" } });
      // Participação do dia esgotada: continua jogável como TREINO (sem recompensas; derrota fere os mascotes).
      practice = used >= PVE_CONFIG.dailyRuns;
    }
    await ensureAccount(tx, playerId);
    await tx.pveChallengeRun.create({ data: { playerId, kind, dayKey: today, mascotIds: ids, roles: Object.fromEntries(ids.map((id) => [id, normalizeCombatRole(opts.roles?.[id])])), debug, practice, abilities: { picks, order }, countsDaily: !debug && !practice, battles: startAt } });
  });
}

async function settle(tx: Tx, run: { id: string; playerId: string; bank: number; debug: boolean; practice?: boolean }, outcome: "QUIT" | "DEFEAT" | "MAX") {
  if (run.debug || run.practice) {
    // Debug e treino não pagam nada: só fecha a run.
    const sum = { outcome, kept: 0, lost: 0, granted: 0, capped: false, expTier: null };
    await tx.pveChallengeRun.update({ where: { id: run.id }, data: { status: "ENDED", outcome, endedAt: new Date(), dayKey: brtDayKey(), endSummary: sum } });
    return sum;
  }
  const { kept, lost } = outcome === "MAX" ? { kept: run.bank, lost: 0 } : settleBank(run.bank, outcome);
  const today = brtDayKey();
  const acc = await ensureAccount(tx, run.playerId);
  const earned = acc.earnedDay === today ? acc.earnedToday : 0;
  const { granted, capped } = applyDailyCap(earned, kept);
  await tx.pveChallengeAccount.update({
    where: { playerId: run.playerId },
    data: {
      coins: { increment: granted },
      earnedDay: today,
      earnedToday: earned + granted,
    },
  });
  const sum = { outcome, kept, lost, granted, capped, expTier: null };
  // dayKey passa a ser o dia do ENCERRAMENTO: é nele que a tentativa é consumida.
  const log = await tx.pveChallengeRun.findUnique({ where: { id: run.id }, select: { fightLog: true } });
  const score = runScore((log?.fightLog as FightLogEntry[] | null) ?? []);
  await tx.pveChallengeRun.update({ where: { id: run.id }, data: { status: "ENDED", outcome, endedAt: new Date(), settledCoins: granted, dayKey: today, endSummary: sum, score } });
  return sum;
}

export async function quitRun(playerId: string, runId: string) {
  return prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    const run = await tx.pveChallengeRun.findUnique({ where: { id: runId } });
    if (!run || run.playerId !== playerId || run.status !== "ACTIVE") throw new Error("Desafio não encontrado.");
    return settle(tx, run, "QUIT");
  });
}

/** Equipe real escalada na Liga Semanal (últimos dias), de outro jogador, na faixa de poder do jogador. */
async function pickLeagueReplica(playerId: string, playerPower: number, elite = false, clonesDefeated = 0) {
  // Todo o histórico da Liga Semanal (não só a semana atual); a amostra mais recente de 1500 equipes.
  const teams = await prisma.weeklyMascotLeagueDailyTeam.findMany({
    where: { playerId: { not: playerId } },
    orderBy: { battleDate: "desc" },
    take: 1500,
    select: { playerId: true, mascotIdsJson: true, rolesJson: true },
  });
  const allIds = [...new Set(teams.flatMap((t) => (Array.isArray(t.mascotIdsJson) ? (t.mascotIdsJson as string[]) : [])))];
  if (!allIds.length) return null;
  const rows = await prisma.mascot.findMany({ where: { id: { in: allIds } } });
  const byId = new Map(rows.map((m) => [m.id, m]));
  const candidates = teams.flatMap((t) => {
    const mascots = (Array.isArray(t.mascotIdsJson) ? (t.mascotIdsJson as string[]) : []).map((id) => byId.get(id)).filter((m): m is NonNullable<typeof m> => !!m);
    if (mascots.length === 0) return [];
    const roles = Object.fromEntries(Object.entries((t.rolesJson as Record<string, string> | null) ?? {}).map(([k, v]) => [k, normalizeCombatRole(v)]));
    const power = teamPower(mascots.map((m) => ({ level: m.level, force: m.statForce, agility: m.statAgility, instinct: m.statInstinct, vitality: m.statVitality })));
    return [{ power, playerId: t.playerId, mascots, roles }];
  });
  const pick = pickDoppel(candidates, playerId, playerPower, Math.random, elite, clonesDefeated);
  if (!pick) return null;
  const owner = await prisma.player.findUnique({ where: { id: pick.playerId }, select: { displayName: true } });
  return { ...pick, ownerName: owner?.displayName ?? "?" };
}

/** Sorteia (uma vez) o próximo clone e devolve a prévia: dá para recuar antes de lutar. */
async function ensureScout(run: { id: string; playerId: string; mascotIds: unknown; cloneNext: unknown; doppelWins?: number }, elite: boolean): Promise<CloneScout> {
  let next = run.cloneNext as CloneNext | null;
  const mine = await prisma.mascot.findMany({ where: { id: { in: run.mascotIds as string[] }, playerId: run.playerId } });
  const power = teamPower(mine.map((m) => ({ level: m.level, force: m.statForce, agility: m.statAgility, instinct: m.statInstinct, vitality: m.statVitality })));
  if (!next) {
    const pick = await pickLeagueReplica(run.playerId, power, elite, run.doppelWins ?? 0);
    next = pick
      ? { elite, mascotIds: pick.mascots.map((m) => m.id), roles: pick.roles, ownerName: pick.ownerName, powerPct: Math.round((pick.power / Math.max(1, power)) * 100) }
      : { elite, fallback: true };
    const saved = await prisma.pveChallengeRun.updateMany({ where: { id: run.id, cloneNext: { equals: Prisma.DbNull } }, data: { cloneNext: next } });
    if (saved.count !== 1) {
      const fresh = await prisma.pveChallengeRun.findUnique({ where: { id: run.id }, select: { cloneNext: true } });
      next = (fresh?.cloneNext as CloneNext | null) ?? next;
    }
  }
  if (next.fallback || !next.mascotIds?.length) return { elite, fallback: true, powerPct: 0, team: [] };
  const rows = await prisma.mascot.findMany({ where: { id: { in: next.mascotIds } } });
  const byId = new Map(rows.map((m) => [m.id, m]));
  const team = next.mascotIds.map((id) => byId.get(id)).filter((m): m is NonNullable<typeof m> => !!m).map((m) => ({
    pokemonId: m.pokemonId, name: m.nickname ?? m.speciesNameOverride ?? getPokemonName(m.pokemonId), level: m.level,
    sprite: mascotStaticSprite(m), types: mascotTypes(m), role: next!.roles?.[m.id] ?? m.preferredCombatRole ?? null,
  }));
  return { elite, fallback: false, powerPct: next.powerPct ?? 0, team };
}

export async function fightNext(playerId: string, runId: string): Promise<FightView> {
  // Leitura inicial só para montar o combate; tudo é conferido de novo dentro do lock.
  const run0 = await prisma.pveChallengeRun.findUnique({ where: { id: runId } });
  if (!run0 || run0.playerId !== playerId || run0.status !== "ACTIVE") throw new Error("Desafio não encontrado.");
  const ids = run0.mascotIds as string[];
  const rows = await prisma.mascot.findMany({ where: { id: { in: ids }, playerId } });
  const byRowId = new Map(rows.map((m) => [m.id, m]));
  // Ordem de escolha = slot (define também a prioridade das habilidades).
  const mascots = ids.map((id) => byRowId.get(id)).filter((m): m is NonNullable<typeof m> => !!m);
  const roleMap = (run0.roles as Record<string, string> | null) ?? {};
  if (mascots.length !== ids.length) throw new Error("Algum mascote da equipe não está mais disponível.");

  const kind = run0.kind as PveKind;
  const number = run0.battles + 1;
  const doppel = isDoppelBattle(kind, number);
  const elite = isEliteBattle(kind, number);
  const deb = debuffPct(run0.battles);
  const attackers = mascots.map((m) => toArenaMascot({ ...m, combatRole: roleMap[m.id] ?? m.preferredCombatRole }, deb));
  const ab = (run0.abilities as { picks?: Record<string, string>; order?: string[] } | null) ?? null;
  const plan = buildTrainingAbilityPlan(mascots.map((m) => ({ ...m, abilityChoice: ab?.picks?.[m.id] ?? m.abilityChoice })), ab?.order);
  let lineup: AbilityLineup = { ...plan.lineup };

  let defenders: ArenaMascot[];
  let botName: string;
  let replica = false;
  let source = "bot";
  const sprites: Record<string, string> = Object.fromEntries(mascots.map((m) => [m.id, mascotStaticSprite(m)]));
  let abilityStatesB: Record<string, ReturnType<typeof buildTrainingAbilityPlan>["states"][string]> = {};
  if (doppel) {
    // Usa o clone já mostrado na prévia; se sumiu (mascote apagado), sorteia outro.
    const scouted = run0.cloneNext as CloneNext | null;
    let pick: Awaited<ReturnType<typeof pickLeagueReplica>> = null;
    if (scouted && !scouted.fallback && scouted.mascotIds?.length) {
      const rows = await prisma.mascot.findMany({ where: { id: { in: scouted.mascotIds } } });
      const byId = new Map(rows.map((m) => [m.id, m]));
      const ms = scouted.mascotIds.map((id) => byId.get(id)).filter((m): m is NonNullable<typeof m> => !!m);
      if (ms.length === scouted.mascotIds.length) pick = { power: 0, playerId: "", mascots: ms, roles: Object.fromEntries(Object.entries(scouted.roles ?? {}).map(([k, v]) => [k, normalizeCombatRole(v)])), ownerName: scouted.ownerName ?? "?" };
    }
    if (!pick && !scouted?.fallback) pick = await pickLeagueReplica(playerId, teamPower(attackers), elite, run0.doppelWins);
    if (pick) {
      replica = true;
      source = `Liga Semanal — ${pick.ownerName}`;
      const plan2 = buildTrainingAbilityPlan(pick.mascots);
      defenders = pick.mascots.map((m, i) => {
        const base = toArenaMascot({ ...m, combatRole: pick.roles[m.id] ?? m.preferredCombatRole });
        const id = `dop-${i}`;
        if (plan2.lineup[m.id]) lineup = { ...lineup, [id]: plan2.lineup[m.id] };
        if (plan2.states[m.id]) abilityStatesB[id] = plan2.states[m.id];
        sprites[id] = mascotStaticSprite(m);
        return { ...base, id, ownerId: null, name: `Clone de ${base.name}` };
      });
      botName = elite ? "Clone de elite" : "Clone";
    } else {
      // Sem equipe da liga na faixa de poder: bot reforçado em vez de travar o desafio.
      // Reserva reforçada só nos clones de elite e a partir do 3º clone: o primeiro não pode ser um muro.
      const bot = buildPveChallengeOpponent(attackers, enemyExtraLevels(run0.battles), elite || run0.doppelWins >= 2);
      defenders = bot.defenders;
      botName = elite ? "Clone de elite (reserva)" : "Clone (reserva)";
      source = "bot reforçado (sem equipe da liga na faixa)";
    }
  } else {
    const bot = buildPveChallengeOpponent(attackers, enemyExtraLevels(run0.battles));
    defenders = bot.defenders;
    botName = bot.botName;
  }

  const combat = runArenaCombat(attackers, defenders, { abilities: lineup });
  const won = combat.result === "ATTACKER_WIN";
  const coins = won && !run0.practice ? coinsForWin(number, doppel, elite, run0.doppelWins) : 0;
  const log: ReplayLogEntry[] = combat.log
    .filter((t) => t.action === "ATTACK" || t.action === "DEFEND" || t.action === "HEAL" || t.action === "ABILITY")
    .map((t) => ({
      turn: t.turn, actorId: t.actorId, targetId: t.targetId, action: t.action, attackerType: t.attackerType, damage: t.damage,
      advantageApplied: t.advantageApplied, typeStep: t.typeStep, typeDelta: t.typeDelta, critical: t.critical, transform: t.transform ?? null,
      multiplier: t.multiplier, actorRole: t.actorRole, targetRole: t.targetRole, effect: t.effect, targetHpAfter: t.targetHpAfter,
      guardianIntercept: (t as { guardianIntercept?: { mascotId: string; damage: number } | null }).guardianIntercept ?? null,
      debuffEvents: (t as { debuffEvents?: unknown[] | null }).debuffEvents ?? null,
    }));
  const mineIds = new Set(attackers.map((m) => m.id));
  const per: FightLogEntry["per"] = Object.fromEntries(attackers.map((m) => [m.id, { name: m.name, pokemonId: m.pokemonId, dealt: 0, received: 0, kos: 0 }]));
  let dealt = 0, received = 0, kos = 0;
  for (const t of log) {
    if ((t.action !== "ATTACK" && t.action !== "ABILITY") || !(t.damage > 0)) continue;
    if (mineIds.has(t.actorId)) { dealt += t.damage; per[t.actorId].dealt += t.damage; if (t.targetHpAfter === 0 && !mineIds.has(t.targetId)) { kos++; per[t.actorId].kos++; } }
    if (mineIds.has(t.targetId)) { received += t.damage; per[t.targetId].received += t.damage; }
  }
  // Suporte: guardião/defensor/curandeiro/encorajador/leal/debuffs (ver support.ts).
  const sup = computeSupport(combat.log as unknown as SupportTurn[], attackers.map((m) => ({ id: m.id, role: m.combatRole, vitality: m.vitality })));
  for (const [id, v] of Object.entries(sup)) Object.assign(per[id], v);
  const entry: FightLogEntry = {
    n: number, won, name: botName, clone: replica || doppel, elite, coins, debuffPct: deb, extraLevels: enemyExtraLevels(run0.battles),
    myLevels: attackers.map((a) => a.level), enemyLevels: defenders.map((d) => d.level),
    turns: log.reduce((mx, t) => Math.max(mx, t.turn), 0), dealt, received, kos, per,
  };
  const line = (m: ArenaMascot, st?: { slug: string; state: string; factor: number; reason: string | null }, slot?: number): ReplayLineMon => ({
    id: m.id, name: m.name, pokemonId: m.pokemonId, maxHp: m.hp, role: getCombatRoleLabel(m.combatRole),
    ability: st && st.state !== "NONE" ? { slug: st.slug, state: st.state, factor: st.factor, reason: st.reason, slot } : null,
  });

  return prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    // Anti duplo-clique: só vale se a run continua ativa e no mesmo ponto em que a luta foi calculada.
    const run = await tx.pveChallengeRun.findUnique({ where: { id: runId } });
    if (!run || run.status !== "ACTIVE" || run.battles !== run0.battles) throw new Error("O desafio mudou — recarregue a página.");

    let ended: FightView["ended"] = null;
    if (won) {
      const updated = await tx.pveChallengeRun.update({
        where: { id: runId },
        data: { battles: { increment: 1 }, bank: { increment: coins }, fightLog: [...((run.fightLog as FightLogEntry[] | null) ?? []), entry], cloneNext: Prisma.DbNull, ...(doppel ? { doppelWins: { increment: 1 } } : {}) },
      });
      if (updated.battles >= PVE_CONFIG.maxBattles) ended = await settle(tx, updated, "MAX");
    } else {
      await tx.pveChallengeRun.update({ where: { id: runId }, data: { fightLog: [...((run.fightLog as FightLogEntry[] | null) ?? []), entry], cloneNext: Prisma.DbNull } });
      ended = await settle(tx, run, "DEFEAT");
      if (!run.debug) {
        await tx.mascot.updateMany({
          where: { id: { in: ids }, playerId },
          data: { arenaState: "INJURED", injuredAt: new Date(), restingUntil: null, isEquipped: false },
        });
      }
    }
    const view: FightView = {
      won, number, doppel: replica || doppel, elite, botName, coins, ended, entry,
      replay: {
        lineA: attackers.map((m, i) => line(m, plan.states[m.id], i + 1)),
        lineB: defenders.map((m, i) => line(m, abilityStatesB[m.id], i + 1)),
        log, sprites, sideA: "Sua equipe", sideB: botName,
      },
      ...(run.debug ? { debug: { debuffPct: deb, enemyExtraLevels: enemyExtraLevels(run0.battles), source, enemyLevels: defenders.map((d) => d.level), myLevels: attackers.map((a) => a.level) } } : {}),
      mine: attackers.map((m) => ({ pokemonId: m.pokemonId, name: m.name, level: m.level, hp: m.hp })),
      theirs: defenders.map((m) => ({ pokemonId: m.pokemonId, name: m.name, level: m.level, hp: m.hp })),
    };
    await tx.pveChallengeRun.update({ where: { id: runId }, data: { lastFight: { won, number, botName } } });
    return view;
  });
}

// ── Loja ─────────────────────────────────────────────────────────────────────

async function spend(tx: Tx, playerId: string, cost: number) {
  await ensureAccount(tx, playerId);
  const r = await tx.pveChallengeAccount.updateMany({ where: { playerId, coins: { gte: cost } }, data: { coins: { decrement: cost } } });
  if (r.count !== 1) throw new Error("Moedas PvE insuficientes.");
}

/** Compra + uso no mesmo passo; cada item só pode ser comprado 1x por dia (as moedas é que podem ser guardadas). */
export async function buyExpItem(playerId: string, tier: number, mascotId: string) {
  const item = expItem(tier);
  if (!item) throw new Error("Item inválido.");
  const mascot = await prisma.mascot.findUnique({ where: { id: mascotId }, select: { playerId: true, level: true } });
  if (!mascot || mascot.playerId !== playerId) throw new Error("Mascote não encontrado.");
  if (await prisma.pveChallengeRun.findFirst({ where: { playerId, status: "ACTIVE" }, select: { id: true } })) throw new Error("A loja abre quando o desafio terminar.");
  const amount = expItemAmount(tier, expToNextLevel(mascot.level));
  await prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    const acc = await ensureAccount(tx, playerId);
    const today = brtDayKey();
    const mask = acc.expBoughtDay === today ? acc.expBoughtMask : 0;
    const bit = 1 << (tier - 1);
    if (mask & bit) throw new Error("Você já comprou este item hoje. Volte amanhã (renova à meia-noite).");
    await spend(tx, playerId, item.cost);
    await tx.pveChallengeAccount.update({ where: { playerId }, data: { expBoughtDay: today, expBoughtMask: mask | bit } });
    await addExp(mascotId, amount); // se falhar, a transação desfaz o gasto
  });
  return amount;
}

/** SUS igual ao da Arena Z (mesmo custo e tempo de repouso). */
export async function susMascots(playerId: string, ids: string[]) {
  const { healMascotsSus } = await import("@/lib/arena-z");
  await healMascotsSus(playerId, ids);
}

export async function buyBox(playerId: string, boxId: string): Promise<JohtoReward[]> {
  const box = pveBox(boxId);
  if (!box) throw new Error("Caixa inválida.");
  const rewards = rollJohtoBox(box.tier);
  await prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    await spend(tx, playerId, box.cost);
    // Se algum item não existir na loja, a transação inteira volta e a moeda não é gasta.
    await grantJohtoRewards(tx, playerId, rewards, `Caixa Desafios PvE (${box.name})`);
  });
  return rewards;
}

/** Admin: devolve a participação de hoje para poder testar de novo. */
export async function adminResetToday(playerId: string) {
  await prisma.pveChallengeRun.updateMany({ where: { playerId, dayKey: brtDayKey(), status: "ENDED", practice: false }, data: { countsDaily: false } });
}

// ── Ranking: melhores pontuações por run ─────────────────────────────────────

export type RankingEntry = {
  rank: number; runId: string; playerId: string; playerName: string; mine: boolean; kind: PveKind; outcome: string | null;
  score: number; /** Batalha até onde chegou (inclui a da derrota). */ reached: number; wins: number; clones: number;
  coins: number; endedAt: string | null;
  mascots: { name: string; pokemonId: number; level: number; sprite: string; dealt: number; received: number; kos: number; support: number; points: number }[];
};

/** Top 20 jogadores, cada um com a sua melhor run (reais: sem debug nem treino). */
export async function getPveRanking(kind: PveKind | "ALL", viewerId?: string): Promise<RankingEntry[]> {
  const runs = await prisma.pveChallengeRun.findMany({
    // Ranking zerado na abertura (09/12/2026): só entram runs encerradas depois da liberação.
    where: { status: "ENDED", debug: false, practice: false, score: { gt: 0 }, endedAt: { gte: new Date(UPDATE_1209_AT_MS) }, ...(kind === "ALL" ? {} : { kind }) },
    orderBy: { score: "desc" },
    take: 300,
    select: { id: true, playerId: true, kind: true, outcome: true, score: true, battles: true, doppelWins: true, settledCoins: true, endedAt: true, mascotIds: true, fightLog: true },
  });
  const seen = new Set<string>();
  const top = runs.filter((r) => (seen.has(r.playerId) ? false : (seen.add(r.playerId), true))).slice(0, 20);
  const [players, mascots] = await Promise.all([
    prisma.player.findMany({ where: { id: { in: top.map((r) => r.playerId) } }, select: { id: true, displayName: true } }),
    prisma.mascot.findMany({ where: { id: { in: top.flatMap((r) => r.mascotIds as string[]) } } }),
  ]);
  const pName = new Map(players.map((p) => [p.id, p.displayName]));
  const mById = new Map(mascots.map((m) => [m.id, m]));
  return top.map((r, i) => {
    const fights = (r.fightLog as FightLogEntry[] | null) ?? [];
    const ids = r.mascotIds as string[];
    const levels = fights[fights.length - 1]?.myLevels ?? [];
    const agg = new Map<string, RankingEntry["mascots"][number] & { key: string }>();
    for (const f of fights) for (const [key, m] of Object.entries(f.per)) {
      const cur = agg.get(key) ?? { key, name: m.name, pokemonId: m.pokemonId, level: 0, sprite: "", dealt: 0, received: 0, kos: 0, support: 0, points: 0 };
      cur.dealt += m.dealt; cur.received += m.received; cur.kos += m.kos; cur.support += supportPoints(m);
      agg.set(key, cur);
    }
    const list = ids.map((id, slot) => {
      const a = agg.get(id);
      const row = mById.get(id);
      return a && { ...a, level: levels[slot] ?? row?.level ?? 0, sprite: row ? mascotStaticSprite(row) : getStaticSpriteUrl(a.pokemonId), points: a.dealt + a.support + a.kos * 500 };
    }).filter((x): x is NonNullable<typeof x> => !!x).map(({ key: _k, ...m }) => m);
    return {
      rank: i + 1, runId: r.id, playerId: r.playerId, playerName: pName.get(r.playerId) ?? "?", mine: r.playerId === viewerId, kind: r.kind as PveKind,
      outcome: r.outcome, score: r.score, reached: fights.length, wins: r.battles, clones: r.doppelWins, coins: r.settledCoins,
      endedAt: r.endedAt?.toISOString() ?? null, mascots: list,
    };
  });
}
