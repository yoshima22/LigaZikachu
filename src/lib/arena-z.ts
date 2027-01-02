import { SEASON_MODE_BLOCKED } from "@/lib/season-mode";
import { playerSeasonFilter } from "@/lib/season-mode-server";
import { prisma } from "@/lib/prisma";
import { susCostFor } from "@/lib/supporter-benefits";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  DEFAULT_ARENA_DAILY_ZC_LIMIT,
  getActiveArenaDailyZcLimit,
} from "@/lib/timed-game-bonuses";
import { creditCoins } from "@/lib/zikacoins";
import { addExp } from "@/lib/mascot";
import { recordLeagueBattleProgress } from "@/lib/training-journeys";
import { createStanceEngine, type StanceEngine, type StanceState } from "@/lib/stance-effects";
import { getBondCombatModifier } from "@/lib/mascot-bonds";
import {
  getCombatRoleLabel,
  getCombatActionsPerRound,
  getHealerHealAmount,
  getOpportunistProfile,
  splitOpportunistDebuff,
  describeOpportunistSplit,
  normalizeCombatRole,
  recommendCombatRole,
  defaultCombatRoleFor,
  isSupportRole,
  getAttackerDamageBonus,
  getDefenderReduction,
  getDuelistDamageBonus,
  getEncouragerBonus,
  getFlankBypassChance,
  getFlankDamageBonus,
  getGuardianIntercept,
  getGuardianReduction,
  getProvokerChance,
  getSaboteurProcChance,
  getSaboteurSuppression,
  getScoutBonus,
  getSpecialistDamageBonus,
  getSurvivorReduction,
  type CombatRole,
  absorbWithShield,
  getDefenderPullChance,
  getProvokerDamageMult,
  getProvokerRedirectMult,
  getSurvivorThreshold,
  resolveHealWithShield,
} from "@/lib/combat-roles";
import { isUpdate1209Live } from "@/lib/update-2026-12-09";
import { isTrainingStance } from "@/lib/training-journey-state";
import {
  personalityOffenseMult,
  personalityDefenseMult,
  debuffResistanceFactor,
  personalityAgilityMult,
  rollPlayfulTeamBuff,
  rollTravessoDebuff,
} from "@/lib/personality-combat";
import {
  getPokemonElement,
  getPokemonName,
  getPokemonTypes,
  getTypeAdvantageMultiplier,
  formatTypeNote,
} from "@/lib/mascot-data";
import { maybeDropSyncTicket } from "@/lib/sync-challenge";
import { maybeRevealOrderClueFromArenaPvp } from "@/lib/raid-event";
import { Prisma } from "@prisma/client";
import type { ArenaBattleResult } from "@prisma/client";
import { formatProtectionLeft, isNeutralized } from "@/lib/arena-neutralization";
import { unstable_cache } from "next/cache";
import { LEAGUE_SHOP_ITEM_TYPES } from "@/lib/shop-config";
import { publishLeagueTicker } from "@/lib/league-ticker";
import { recordPlayerActivity } from "@/lib/player-activity";
import { bumpRecap, countLogEffects, sumLogDamage } from "@/lib/player-recap";
import { createAbilityEngine, type AbilityEngine, type AbilityLineup, type AbilityRuntime, type DebuffEvent } from "@/lib/abilities/combat";
import { TRAINING_ABILITY_ROOM, isAbilityTrainingTeam } from "@/lib/arena-z-training";
import { buildTrainingAbilityPlan, type TrainingAbilityMember } from "@/lib/arena-z-training-abilities";
import { arenaZAbilitiesLive } from "@/lib/abilities/schedule";
import { CRIT_DAMAGE_BONUS, criticalNote, rollCritical } from "@/lib/critical";

/**
 * Habilidades na Arena Z: a partir de 23/11/2026 valem em toda a Arena Z; antes disso, só na
 * sala de treino com habilidades (ou quando `force`, para o debug da conta admin).
 */
function arenaAbilityPlan(
  team: { isTraining: boolean; roomLevel: number | null; abilityOrder?: unknown; members: Array<{ mascot: TrainingAbilityMember }> },
  force = false,
) {
  if (!force && !arenaZAbilitiesLive() && !isAbilityTrainingTeam(team)) return null;
  const order = Array.isArray(team.abilityOrder) ? (team.abilityOrder as string[]) : null;
  return buildTrainingAbilityPlan(team.members.map((m) => m.mascot), order);
}

export const ARENA_Z_CONFIG = {
  susCost: 10,
  restAfterSusHours: 1.5, // 90 min base; reduzível por vitality+happiness+amigos
  restAfterWinMinutes: 30,
  defeatedLootPreservedPct: 0.63,
  defeatedLootStolenPct: 0.27,
  defeatedLootBurnPct: 0.1,
  botCooldownMinutes: 5, // cooldown PvE separado por equipe
  pvpCooldownMinutes: 5,
  pvpExitLockMinutes: 5,
  // Multiplicador de tempo: +8.3% por hora, cap 4x após 36h
  multPerHour: 1 / 12, // 1 unidade de mult a cada 12h
  multCap: 4.0,
  // Penalidade PvP: retirada rápida após última batalha (<2h) reduz mult em 50%
  pvpQuickExitPenaltyHours: 2,
};

export const ARENA_MAX_TEAMS = 3;
export const PVE_DAILY_COINS_CAP = DEFAULT_ARENA_DAILY_ZC_LIMIT; // fallback sem evento
export const ARENA_ROOMS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const;
export type ArenaRoom = (typeof ARENA_ROOMS)[number];

// ── Renda Passiva ─────────────────────────────────────────────────────────────
// Por hora por mascote na equipe
export const PASSIVE_COINS_PER_MASCOT_PER_H = 7;
export const PASSIVE_EXP_PER_MASCOT_PER_H = 14;
export const PVE_REWARD_MULT = 0.4; // vitória PvE vale ~40% do original (era 30%)

// ── Debuff de estamina da Arena ───────────────────────────────────────────────
// A cada hora na arena, time perde 2% dos stats em combate, máx 72% em 36h+
export function getArenaDebuffPct(enteredAt: Date): number {
  const hoursInArena = (Date.now() - new Date(enteredAt).getTime()) / 3_600_000;
  return Math.min(0.72, Math.floor(hoursInArena) * 0.02);
}
const PASSIVE_MAX_HOURS = 24; // máximo por sessão (evita acúmulo por abandono)
const PASSIVE_MIN_INTERVAL_HOURS = 0.5; // processa a cada 30 min

export async function applyPassiveIncome(
  teamId: string,
): Promise<{ coins: number; exp: number } | null> {
  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    include: {
      members: { select: { id: true } },
      player: { select: { casualMode: true } },
    },
  });
  if (!team || team.status !== "ACTIVE" || team.members.length === 0)
    return null;
  if (team.isTraining) return null; // Treino: sem renda passiva
  if (team.player.casualMode) return null; // Casual: sem ZC ou EXP passivos

  const lastAt = team.lastPassiveIncomeAt ?? team.enteredAt;
  const hoursElapsed = (Date.now() - new Date(lastAt).getTime()) / 3_600_000;
  if (hoursElapsed < PASSIVE_MIN_INTERVAL_HOURS) return null; // muito cedo

  const hours = Math.min(hoursElapsed, PASSIVE_MAX_HOURS);
  const mascots = team.members.length;
  const coins = Math.floor(hours * mascots * PASSIVE_COINS_PER_MASCOT_PER_H);
  const exp = Math.floor(hours * mascots * PASSIVE_EXP_PER_MASCOT_PER_H);
  if (coins === 0 && exp === 0) return null;

  await prisma.arenaTeam.update({
    where: { id: teamId },
    data: {
      vaultCoins: { increment: coins },
      vaultExp: { increment: exp },
      lastPassiveIncomeAt: new Date(),
    },
  });
  return { coins, exp };
}

/** Aplica renda passiva para TODAS as equipes ativas de um jogador */
export async function applyPassiveIncomeForPlayer(
  playerId: string,
): Promise<void> {
  const activeTeams = await prisma.arenaTeam.findMany({
    where: { playerId, status: "ACTIVE" },
    select: { id: true },
  });
  await Promise.all(
    activeTeams.map((t) => applyPassiveIncome(t.id).catch(() => null)),
  );
}

/** Calcula o multiplicador atual baseado no tempo na Arena */
export function getTeamTimeMultiplier(enteredAt: Date): number {
  const hoursActive = (Date.now() - new Date(enteredAt).getTime()) / 3_600_000;
  return Math.min(
    ARENA_Z_CONFIG.multCap,
    1 + hoursActive * ARENA_Z_CONFIG.multPerHour,
  );
}

/** Aplica o multiplicador ao cofre e retorna os valores finais */
export function applyMultiplierToVault(
  vault: { coins: number; exp: number; food: number; sweet: number },
  mult: number,
  hadRecentBattle: boolean, // penalidade PvP quick-exit
): {
  coins: number;
  exp: number;
  food: number;
  sweet: number;
  effectiveMult: number;
} {
  // Penalidade: se retirou logo após batalha PvP, perde 30% do mult bonus
  const bonus = mult - 1;
  const effectiveMult = hadRecentBattle ? 1 + bonus * 0.7 : mult;
  return {
    coins: Math.floor(vault.coins * effectiveMult),
    exp: Math.floor(vault.exp * effectiveMult),
    food: vault.food, // comida/doce: não multiplicado (evita excesso)
    sweet: vault.sweet,
    effectiveMult,
  };
}

export function estimateVaultClaim(
  vault: { coins: number; exp: number; food: number; sweet: number },
  enteredAt: Date | string,
  memberCount: number,
  pveEarnedToday = 0,
  pveDailyCoinsCap = PVE_DAILY_COINS_CAP,
  pvpStolenCoins = 0,
): { coins: number; exp: number; food: number; sweet: number } {
  const stolen = Math.min(vault.coins, pvpStolenCoins);
  vault = { ...vault, coins: vault.coins - stolen };
  const mult = getTeamTimeMultiplier(new Date(enteredAt));
  const hoursActive = (Date.now() - new Date(enteredAt).getTime()) / 3_600_000;
  const cappedHours = Math.min(hoursActive, PASSIVE_MAX_HOURS);
  const estimatedPvpCoins = Math.floor(
    cappedHours * memberCount * PASSIVE_COINS_PER_MASCOT_PER_H,
  );
  const estimatedPvpExp = Math.floor(
    cappedHours * memberCount * PASSIVE_EXP_PER_MASCOT_PER_H,
  );
  const pvpCoins = Math.min(vault.coins, estimatedPvpCoins);
  const pvpExp = Math.min(vault.exp, estimatedPvpExp);
  const pveCoins = Math.max(0, vault.coins - pvpCoins);
  const pveExp = Math.max(0, vault.exp - pvpExp);
  const pvpCoinsFinal = Math.floor(pvpCoins * mult);
  const pvpExpFinal = Math.floor(pvpExp * mult);
  const pveAvailable = Math.max(0, pveDailyCoinsCap - pveEarnedToday);
  const pveCoinsCapped = Math.min(pveCoins, pveAvailable);
  return {
    coins: pveCoinsCapped + pvpCoinsFinal + stolen,
    exp: pveExp + pvpExpFinal,
    food: vault.food,
    sweet: vault.sweet,
  };
}

// Dificuldades: modificam a faixa de nível do bot
export const DIFFICULTY_CONFIG = {
  easy: {
    levelOffset: -3,
    rewardMult: 0.8,
    injuryChanceMult: 0.6,
    label: "Facil",
    color: "green",
    desc: "Bot abaixo da forca real do time. Menos loot e risco menor.",
  },
  normal: {
    levelOffset: +3,
    rewardMult: 1.2,
    injuryChanceMult: 1.2,
    label: "Normal",
    color: "yellow",
    desc: "Bot acima da forca real do time, evitando abuso de media baixa.",
  },
  hard: {
    levelOffset: +8,
    rewardMult: 2.0,
    injuryChanceMult: 2.8,
    label: "Dificil",
    color: "red",
    desc: "Bot bem acima da forca real. Loot maior, risco alto de ferimento.",
  },
} as const;
export type ArenaDifficulty = keyof typeof DIFFICULTY_CONFIG;

const BOT_NAMES = [
  "Nando Faísca",
  "Beto Raio",
  "Cida Tempestade",
  "Tuca do Beco",
  "Mestre Pingo",
  "Nina das Folhas",
  "Raul Pedreira",
  "Léo Brasa",
  "Jana Sombria",
  "Gui do Choque",
  "Mira Maré",
  "Dani Esporo",
  "Ruan Cascalho",
  "Toni Vento",
  "Carla Prisma",
  "Zeca do Trovão",
  "Bruna Fagulha",
  "Caio Raiz",
  "Vini Nevoeiro",
  "Lari Cristal",
  "Dudu Ferrugem",
  "Fê Labareda",
  "Igor Relâmpago",
  "Manu Aurora",
  "Biel Espinho",
  "Rita Eclipse",
  "Pedro Turbina",
  "Kika Granito",
  "Samuca Poeira",
  "Tainá Estrela",
  // Expansão
  "Kael Vorto",
  "Luma Sílica",
  "Drex Cinzeiro",
  "Naia Brûma",
  "Ciro Safira",
  "Zel Paradoxo",
  "Mika Trovisco",
  "Reva Estrela",
  "Cadu Nublado",
  "Tess Éter",
  "Vox Sombral",
  "Ixo do Pico",
  "Nere Madrugada",
  "Flick Relâmpago",
  "Soru Granito",
  "Bira Lava",
  "Dita Escuridão",
  "Yam Cascata",
  "Pico Ribeirão",
  "Selu Ventania",
  "Orki Farol",
  "Cata Neblina",
  "Finn Corrente",
  "Zago Cinzeiro",
  "Wara Espelho",
  "Niko Parafuso",
  "Leva Brilhante",
  "Skua Temporal",
  "Brun Rocha",
  "Queia Chama",
];

export type ArenaMascot = {
  id: string;
  ownerId: string | null;
  pokemonId: number;
  types: string[];
  name: string;
  level: number;
  force: number;
  agility: number;
  instinct: number;
  vitality: number;
  charisma: number;
  happiness: number;
  hp: number;
  combatRole: CombatRole;
  personality?: string | null;
};

function arenaTypes(m: ArenaMascot) {
  return m.types?.length ? m.types : getPokemonTypes(m.pokemonId);
}
function arenaElement(m: ArenaMascot) {
  return arenaTypes(m)[0] ?? getPokemonElement(m.pokemonId);
}

export type ArenaLoot = {
  coins: number;
  exp: number;
  food: number;
  sweet: number;
};

export type ArenaTurnLog = {
  turn: number;
  /** Evento extra de postura desbloqueável (dano/cura secundária): não é um ataque direto do mascote. */
  reaction?: boolean;
  /** Round em que a ação ocorreu (Liga Semanal/Rush; ausente em combates antigos). */
  round?: number;
  actorId: string;
  actorName: string;
  actorOwnerId: string | null;
  actorPokemonId?: number;
  actorLevel?: number;
  targetId: string;
  targetName: string;
  targetOwnerId: string | null;
  targetPokemonId?: number;
  targetLevel?: number;
  targetHpAfter?: number;
  action: "ATTACK" | "DEFEND" | "HEAL" | "ABILITY";
  damage: number;
  attackerType: string;
  defenderType: string;
  multiplier: number;
  advantageApplied: boolean;
  /** Passo de tipo (−2..+2): +40%/+20%/0/−20%/−40%. Ausente em combates antigos. */
  typeStep?: number;
  /** Pontos de dano adicionados por vantagem (+) ou removidos por resistência (−). */
  typeDelta?: number;
  /** Acerto crítico (+15% de dano). Ausente em combates antigos. */
  critical?: boolean;
  /** O ator assumiu o sprite deste mascote (Transformação do Ditto). */
  transform?: { pokemonId: number };
  actorRole?: string;
  targetRole?: string;
  effect?: string;
  /** Dano indireto absorvido por um Guardião, identificado sem depender do texto do replay. */
  guardianIntercept?: { mascotId: string; damage: number };
  /** Debuffs aplicados/removidos neste evento (origem e valores), para o ícone do replay. */
  debuffEvents?: DebuffEvent[];
};

export type ArenaCombatRuntime = {
  turn: number;
  round: number;
  hp: Record<string, number>;
  debuffs: Record<
    string,
    Partial<Record<"force" | "agility" | "instinct" | "vitality", number>>
  >;
  healCount: Record<string, number>;
  survivorUsed: string[];
  /** Ações de suporte pendentes de cancelamento pelo Sabotador (09/12). */
  supportCancel?: Record<string, number>;
  /** Escudo de cura excedente por mascote (09/12). */
  healShield?: Record<string, number>;
  duelistLock: Record<string, string>;
  hitTaken: string[];
  dramaticSaveUsed: string[];
  travessoFirstHit: string[];
  playfulTeamBuff: Record<"A" | "D", boolean>;
  guard: { team: "A" | "D"; reduction: number } | null;
  rngCounter: number;
  abilities?: AbilityRuntime;
  /** Estado das posturas desbloqueáveis entre segmentos (Arena Draft). */
  stance?: StanceState;
};

export type ArenaCombatOptions = {
  runtime?: ArenaCombatRuntime;
  /** Último número de ação incluído neste segmento. */
  stopAtTurn?: number;
  maxTurns?: number;
  /** Seed canônica da partida. Quando omitida, mantém o comportamento aleatório tradicional. */
  seed?: number;
  /** Habilidades passivas (Arena Draft, Arena Z treino e Rei do Rio). Sem isto o combate é idêntico ao de sempre. */
  abilities?: AbilityLineup;
  /** Limite de rodadas (Rei do Rio). Ao atingir, vence quem tem mais HP total. Ausente = sem limite de rodadas. */
  maxRounds?: number;
};

const combatRng = new AsyncLocalStorage<() => number>();
function arenaRandom() {
  return combatRng.getStore()?.() ?? Math.random();
}

function rand(min: number, max: number) {
  return Math.floor(arenaRandom() * (max - min + 1)) + min;
}

function pick<T>(items: T[]) {
  return items[Math.floor(arenaRandom() * items.length)];
}

function seededRng(seed: number) {
  let value = seed % 2147483647;
  if (value <= 0) value += 2147483646;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function seededRand(rng: () => number, min: number, max: number) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function seededPick<T>(rng: () => number, items: T[]) {
  return items[Math.floor(rng() * items.length)];
}

function levelBand(level: number) {
  const min = Math.max(1, Math.floor((level - 1) / 5) * 5 + 1);
  return { min, max: min + 4 };
}

export function toArenaMascot(
  m: {
    id: string;
    playerId: string;
    pokemonId: number;
    nickname: string | null;
    level: number;
    statForce: number;
    statAgility: number;
    statInstinct: number;
    statVitality: number;
    statCharisma?: number | null;
    happiness: number;
    combatRole?: string | null;
    preferredCombatRole?: string | null;
    personality?: string | null;
    speciesNameOverride?: string | null;
    primaryTypeOverride?: string | null;
    secondaryTypeOverride?: string | null;
  },
  debuffPct = 0,
): ArenaMascot {
  const mult = 1 - debuffPct;
  const charisma = m.statCharisma ?? 10;
  return {
    id: m.id,
    ownerId: m.playerId,
    pokemonId: m.pokemonId,
    personality: m.personality ?? null,
    name: m.nickname ?? m.speciesNameOverride ?? getPokemonName(m.pokemonId),
    types: m.primaryTypeOverride
      ? ([m.primaryTypeOverride, m.secondaryTypeOverride].filter(
          Boolean,
        ) as string[])
      : getPokemonTypes(m.pokemonId),
    level: m.level,
    force: Math.max(1, Math.round(m.statForce * mult)),
    agility: Math.max(1, Math.round(m.statAgility * mult)),
    instinct: Math.max(1, Math.round(m.statInstinct * mult)),
    vitality: Math.max(1, Math.round(m.statVitality * mult)),
    charisma: Math.max(1, Math.round(charisma * mult)),
    happiness: m.happiness,
    hp: Math.max(
      10,
      Math.round((55 + m.level * 6 + m.statVitality * 4) * mult),
    ),
    // Ordem de prioridade da postura: papel escolhido para o time > preferência
    // salva do jogador no mascote > recomendação por status. Assim o combate
    // sempre respeita o que o jogador selecionou/salvou.
    combatRole: normalizeCombatRole(
      m.combatRole ??
        m.preferredCombatRole ??
        recommendCombatRole({
          statForce: m.statForce,
          statAgility: m.statAgility,
          statInstinct: m.statInstinct,
          statVitality: m.statVitality,
          statCharisma: charisma,
        }),
    ),
  };
}

function makeBotMascot(
  index: number,
  levelMin: number,
  levelMax: number,
  rng: () => number = Math.random,
): ArenaMascot {
  const pokemonIds = [
    1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 15, 18, 20, 22, 24, 25, 26, 28, 31, 34, 36,
    38, 40, 45, 49, 51, 53, 55, 57, 59, 62, 65, 68, 71, 73, 76, 78, 80, 82, 85,
    87, 89, 91, 94, 95, 97, 99, 101, 103, 105, 106, 107, 110, 112, 115, 117,
    119, 121, 123, 124, 125, 126, 127, 128, 130, 131, 134, 135, 136, 139, 141,
    143, 149, 154, 157, 160, 162, 164, 166, 168, 169, 171, 178, 181, 184, 185,
    186, 189, 195, 196, 197, 199, 203, 205, 208, 210, 212, 214, 217, 219, 221,
    224, 226, 229, 230, 232, 237, 241, 242, 248,
  ];
  const pokemonId = seededPick(rng, pokemonIds);
  const level = seededRand(rng, levelMin, levelMax);
  const stats = {
    force: seededRand(rng, 8, 14) + Math.floor(level / 2),
    agility: seededRand(rng, 8, 14) + Math.floor(level / 2),
    instinct: seededRand(rng, 8, 14) + Math.floor(level / 3),
    vitality: seededRand(rng, 8, 14) + Math.floor(level / 2),
    charisma: seededRand(rng, 8, 14) + Math.floor(level / 3),
  };
  return {
    id: `bot-${index}-${pokemonId}-${level}`,
    ownerId: null,
    pokemonId,
    types: getPokemonTypes(pokemonId),
    name: `${getPokemonName(pokemonId)} Bot`,
    level,
    force: stats.force,
    agility: stats.agility,
    instinct: stats.instinct,
    vitality: stats.vitality,
    charisma: stats.charisma,
    happiness: 70,
    hp: 55 + level * 6 + stats.vitality * 4,
    combatRole: recommendCombatRole({
      statForce: stats.force,
      statAgility: stats.agility,
      statInstinct: stats.instinct,
      statVitality: stats.vitality,
      statCharisma: stats.charisma,
    }),
  };
}

function alive(team: ArenaMascot[], hp: Map<string, number>) {
  return team.filter((m) => (hp.get(m.id) ?? 0) > 0);
}

// Motor de habilidades da luta em andamento (síncrono; cada execução o redefine).
let activeAbilityEngine: AbilityEngine | null = null;
// Efeitos das posturas desbloqueáveis do combate em andamento (null quando nenhuma está em campo).
let activeStanceEngine: StanceEngine<ArenaMascot> | null = null;

function getEffectiveStat(
  m: ArenaMascot,
  debuffs: Map<
    string,
    Partial<Record<"force" | "agility" | "instinct" | "vitality", number>>
  >,
  stat: "force" | "agility" | "instinct" | "vitality",
) {
  const pct = debuffs.get(m.id)?.[stat] ?? 0;
  const boost = (stat === "agility" && activeAbilityEngine ? activeAbilityEngine.agilityMult(m.id) : 1) * (stat !== "agility" && activeAbilityEngine ? activeAbilityEngine.statMult(m.id, stat) : 1) * (activeStanceEngine?.statMult(m.id, stat) ?? 1);
  return Math.max(1, Math.round(m[stat] * (1 - pct) * boost));
}

function aliveEncourageBonus(team: ArenaMascot[], hp: Map<string, number>, consumeCancel?: (id: string) => boolean) {
  const encouragers = team.filter(
    (m) => m.combatRole === "ENCOURAGER" && (hp.get(m.id) ?? 0) > 0,
  );
  if (encouragers.length === 0) return 0;
  const best = encouragers.sort((a, b) => b.charisma - a.charisma)[0];
  if (consumeCancel?.(best.id)) return 0;
  return getEncouragerBonus(best.charisma);
}

function chooseRoleTarget(
  actor: ArenaMascot,
  opponents: ArenaMascot[],
  hp: Map<string, number>,
) {
  const defenders = opponents.filter((m) => m.combatRole === "DEFENDER");
  const lowestHp = [...opponents].sort(
    (a, b) => (hp.get(a.id) ?? 0) - (hp.get(b.id) ?? 0),
  )[0];

  if (actor.combatRole === "FLANK") {
    const slipChance = getFlankBypassChance(actor.agility);
    if (arenaRandom() < slipChance) return lowestHp ?? pick(opponents);
  }

  if (actor.combatRole === "SCOUT") {
    return lowestHp ?? pick(opponents);
  }

  if (defenders.length > 0) {
    const pullChance = getDefenderPullChance(actor.combatRole === "ATTACKER");
    if (arenaRandom() < pullChance)
      return [...defenders].sort((a, b) => b.vitality - a.vitality)[0];
  }

  if (actor.combatRole === "ATTACKER")
    return (
      [...opponents].sort((a, b) => b.force - a.force)[0] ?? pick(opponents)
    );
  if (actor.combatRole === "OPPORTUNIST")
    return (
      [...opponents].sort((a, b) => a.instinct - b.instinct)[0] ??
      pick(opponents)
    );
  if (actor.combatRole === "DUELIST")
    return (
      [...opponents].sort((a, b) => b.force - a.force)[0] ?? pick(opponents)
    );
  if (actor.combatRole === "SABOTEUR") {
    const encouragers = opponents.filter((m) => isSupportRole(m.combatRole));
    if (encouragers.length > 0) return pick(encouragers);
  }
  if (actor.combatRole === "PROVOKER")
    return (
      [...opponents].sort((a, b) => b.force - a.force)[0] ?? pick(opponents)
    );
  return pick(opponents);
}

function roleDamageMultiplier(actor: ArenaMascot, target: ArenaMascot) {
  let mult = 1;
  // Original 5 roles
  if (actor.combatRole === "ATTACKER")
    mult *= 1 + getAttackerDamageBonus(actor.force);
  if (actor.combatRole === "ATTACKER" && target.combatRole === "DEFENDER")
    mult *= 1.15;
  if (actor.combatRole === "FLANK")
    mult *= 1 + getFlankDamageBonus(actor.agility);
  if (
    actor.combatRole === "FLANK" &&
    ["ENCOURAGER", "OPPORTUNIST", "HEALER"].includes(target.combatRole)
  )
    mult *= 1.12;
  if (actor.combatRole === "OPPORTUNIST" && actor.instinct > target.instinct)
    mult *= 1.1;
  // New 8 roles
  if (actor.combatRole === "DUELIST")
    mult *= 1 + getDuelistDamageBonus(actor.force, actor.instinct);
  if (actor.combatRole === "SPECIALIST") {
    const maxStat = Math.max(
      actor.force,
      actor.agility,
      actor.instinct,
      actor.vitality,
      actor.charisma,
    );
    mult *= 1 + getSpecialistDamageBonus(maxStat);
  }
  if (actor.combatRole === "PROVOKER") mult *= getProvokerDamageMult();
  if (actor.combatRole === "SCOUT") mult *= 0.95;
  if (actor.combatRole === "GUARDIAN") mult *= 0.9;
  if (actor.combatRole === "HEALER") mult *= 0.8;
  // Defensive roles
  if (target.combatRole === "DEFENDER")
    mult *= 1 - getDefenderReduction(target.vitality);
  if (target.combatRole === "FLANK")
    mult *= 1 - Math.min(0.25, target.agility / 360);
  if (target.combatRole === "GUARDIAN")
    mult *= 1 - getGuardianReduction(target.vitality);
  if (target.combatRole === "SURVIVOR") {
    // Gets tougher as HP drops (checked by caller, but base reduction here)
    mult *= 1 - getSurvivorReduction(target.vitality);
  }
  return mult;
}

function tryApplyOpportunistDebuff(
  actor: ArenaMascot,
  target: ArenaMascot,
  debuffs: Map<
    string,
    Partial<Record<"force" | "agility" | "instinct" | "vitality", number>>
  >,
  apply?: (stat: "force" | "agility" | "instinct" | "vitality", amount: number) => void,
) {
  if (actor.combatRole !== "OPPORTUNIST") return null;
  const opportunist = getOpportunistProfile(
    getEffectiveStat(actor, debuffs, "instinct"),
  );
  // Sempre aplica no alvo atacado: Agilidade + Vitalidade, divididos quase igualmente.
  // Não acumula (vale o maior por atributo), mesmo vindo de Oportunistas diferentes.
  const split = splitOpportunistDebuff(opportunist.debuffPct * debuffResistanceFactor(actor, target));
  if (split.length === 0) return null;
  const current = debuffs.get(target.id) ?? {};
  if (apply) for (const part of split) apply(part.stat, part.pct);
  else {
    const next = { ...current };
    for (const part of split) next[part.stat] = Math.max(current[part.stat] ?? 0, part.pct);
    debuffs.set(target.id, next);
  }
  return `Oportunista reduziu ${describeOpportunistSplit(split)} de ${target.name} (resistência aplicada).`;
}

function trySaboteurDisrupt(
  actor: ArenaMascot,
  attacked: ArenaMascot,
  opponents: ArenaMascot[],
  hp: Map<string, number>,
  supportCancel: Map<string, number>,
): string | null {
  if (actor.combatRole !== "SABOTEUR") return null;
  if (isUpdate1209Live()) {
    // Ao atacar um suporte vivo: chance de cancelar a próxima ação de suporte dele (acumula).
    if (!isSupportRole(attacked.combatRole) || (hp.get(attacked.id) ?? 0) <= 0) return null;
    if (arenaRandom() >= getSaboteurProcChance(actor.instinct, actor.agility)) return null;
    supportCancel.set(attacked.id, (supportCancel.get(attacked.id) ?? 0) + 1);
    return `Sabotador ${actor.name} interferiu: a próxima ação de suporte de ${attacked.name} será cancelada.`;
  }
  const chance = getSaboteurProcChance(actor.instinct, actor.agility);
  if (arenaRandom() > chance) return null;
  const encouragers = opponents.filter(
    (m) => isSupportRole(m.combatRole) && (hp.get(m.id) ?? 0) > 0,
  );
  if (encouragers.length === 0)
    return `Sabotador ${actor.name} interferiu no ritmo inimigo.`;
  const target = pick(encouragers);
  return `Sabotador ${actor.name} bloqueou efeitos de suporte de ${target.name} neste turno.`;
}

function tryHealerAction(
  actor: ArenaMascot,
  allies: ArenaMascot[],
  opponents: ArenaMascot[],
  hp: Map<string, number>,
  healCount: Map<string, number>,
  healFactor: (id: string) => number = () => 1,
  support?: { consumeCancel: (id: string) => boolean; shield: Map<string, number> },
): {
  effect: string;
  targetId: string;
  targetName: string;
  healAmount: number;
  targetHpAfter: number;
  suppressionPct: number;
} | null {
  if (actor.combatRole !== "HEALER") return null;
  const count = healCount.get(actor.id) ?? 0;
  const maxHeals = 2 + Math.floor((actor.charisma + actor.vitality) / 40);
  if (count >= maxHeals) return null;
  const wounded = allies.filter(
    (m) =>
      m.id !== actor.id &&
      (hp.get(m.id) ?? 0) > 0 &&
      (hp.get(m.id) ?? 0) < m.hp,
  );
  if (wounded.length === 0) return null;
  wounded.sort((a, b) => (hp.get(a.id) ?? 0) - (hp.get(b.id) ?? 0));
  const target = wounded[0];
  if (support?.consumeCancel(actor.id)) {
    return {
      effect: `Sabotador inimigo interferiu: a cura de ${actor.name} foi cancelada.`,
      targetId: actor.id,
      targetName: actor.name,
      healAmount: 0,
      targetHpAfter: hp.get(actor.id) ?? 0,
      suppressionPct: 0,
    };
  }
  const suppressionPct = aliveSaboteurSuppression(opponents, hp, actor);
  const heal = Math.max(
    1,
    Math.round(getHealerHealAmount(actor) * (1 - suppressionPct) * healFactor(target.id)),
  );
  const currentHp = hp.get(target.id) ?? 0;
  const healed = resolveHealWithShield(currentHp, target.hp, heal, support?.shield.get(target.id) ?? 0);
  const targetHpAfter = healed.newHp;
  const effectiveHeal = targetHpAfter - currentHp;
  hp.set(target.id, targetHpAfter);
  if (support && healed.shieldGained > 0) support.shield.set(target.id, healed.shield);
  healCount.set(actor.id, count + 1);
  return {
    effect: `Cuidador ${actor.name} curou ${target.name} em ${effectiveHeal} HP (${count + 1}/${maxHeals}).${healed.shieldGained > 0 ? ` Cura excedente virou escudo de ${healed.shieldGained}.` : ""}${suppressionPct > 0 ? ` Sabotador inimigo reduziu a cura em ${Math.round(suppressionPct * 100)}%.` : ""}`,
    targetId: target.id,
    targetName: target.name,
    healAmount: effectiveHeal,
    targetHpAfter,
    suppressionPct,
  };
}

function tryGuardianIntercept(
  target: ArenaMascot,
  allies: ArenaMascot[],
  hp: Map<string, number>,
  damage: number,
): {
  newDamage: number;
  guardianDamage: number;
  guardianId: string;
  effect: string;
} | null {
  const guardians = allies.filter(
    (m) =>
      m.combatRole === "GUARDIAN" &&
      m.id !== target.id &&
      (hp.get(m.id) ?? 0) > 0,
  );
  if (guardians.length === 0) return null;
  const guardian = guardians[0];
  const absorbPct = getGuardianIntercept(guardian.vitality, guardian.charisma);
  const absorbed = Math.round(damage * absorbPct);
  const remaining = damage - absorbed;
  const gHp = hp.get(guardian.id) ?? 0;
  hp.set(guardian.id, Math.max(0, gHp - absorbed));
  return {
    newDamage: remaining,
    guardianDamage: absorbed,
    guardianId: guardian.id,
    effect: `Guardião ${guardian.name} protegeu ${target.name}, absorvendo ${absorbed} de dano.`,
  };
}

function trySurvivorLastStand(
  target: ArenaMascot,
  damage: number,
  hp: Map<string, number>,
  survivorUsed: Set<string>,
): { newDamage: number; effect: string } | null {
  if (target.combatRole !== "SURVIVOR") return null;
  const currentHp = hp.get(target.id) ?? 0;
  if (currentHp - damage > 0) return null;
  if (survivorUsed.has(target.id)) return null;
  survivorUsed.add(target.id);
  return {
    newDamage: currentHp - 1,
    effect: `Sobrevivente ${target.name} resistiu ao golpe fatal e sobreviveu com 1 HP!`,
  };
}

function tryProvokerRedirect(
  actor: ArenaMascot,
  target: ArenaMascot,
  opponents: ArenaMascot[],
  hp: Map<string, number>,
  consumeCancel?: (id: string) => boolean,
): ArenaMascot | null {
  const provokers = opponents.filter(
    (m) =>
      m.combatRole === "PROVOKER" &&
      m.id !== target.id &&
      (hp.get(m.id) ?? 0) > 0,
  );
  if (provokers.length === 0) return null;
  const provoker = provokers[0];
  const chance = getProvokerChance(provoker.charisma, provoker.instinct);
  if (arenaRandom() > chance) return null;
  if (consumeCancel?.(provoker.id)) return null;
  return provoker;
}

function aliveScoutBonus(team: ArenaMascot[], hp: Map<string, number>) {
  const scouts = team.filter(
    (m) => m.combatRole === "SCOUT" && (hp.get(m.id) ?? 0) > 0,
  );
  if (scouts.length === 0) return 0;
  const best = scouts[0];
  return getScoutBonus(best.agility, best.instinct);
}

function aliveSaboteurSuppression(
  opponents: ArenaMascot[],
  hp: Map<string, number>,
  target?: ArenaMascot,
) {
  const saboteurs = opponents.filter(
    (m) => m.combatRole === "SABOTEUR" && (hp.get(m.id) ?? 0) > 0,
  );
  if (saboteurs.length === 0) return 0;
  const best = saboteurs.sort(
    (a, b) => b.instinct + b.agility - (a.instinct + a.agility),
  )[0];
  return (
    getSaboteurSuppression(best.instinct, best.agility) *
    (target ? debuffResistanceFactor(best, target) : 1)
  );
}

function runArenaCombatInternal(
  attackers: ArenaMascot[],
  defenders: ArenaMascot[],
  options: ArenaCombatOptions = {},
) {
  const previous = options.runtime;
  const hp = new Map<string, number>(Object.entries(previous?.hp ?? {}));
  for (const m of [...attackers, ...defenders])
    if (!hp.has(m.id)) hp.set(m.id, m.hp);

  const log: ArenaTurnLog[] = [];
  const debuffs = new Map<
    string,
    Partial<Record<"force" | "agility" | "instinct" | "vitality", number>>
  >(Object.entries(previous?.debuffs ?? {}));
  const st = createStanceEngine<ArenaMascot>(hp, { A: attackers, D: defenders }, previous?.stance);
  activeStanceEngine = st;
  const healCount = new Map<string, number>(
    Object.entries(previous?.healCount ?? {}),
  );
  const survivorUsed = new Set<string>(previous?.survivorUsed ?? []);
  const supportCancel = new Map<string, number>(Object.entries(previous?.supportCancel ?? {}));
  const healShield = new Map<string, number>(Object.entries(previous?.healShield ?? {}));
  const consumeSupportCancel = (id: string) => {
    const n = supportCancel.get(id) ?? 0;
    if (n <= 0) return false;
    supportCancel.set(id, n - 1);
    return true;
  };
  const duelistLock = new Map<string, string>(
    Object.entries(previous?.duelistLock ?? {}),
  );
  // Estado dos efeitos de personalidade:
  const hitTaken = new Set<string>(previous?.hitTaken ?? []);
  const dramaticSaveUsed = new Set<string>(previous?.dramaticSaveUsed ?? []);
  const travessoFirstHit = new Set<string>(previous?.travessoFirstHit ?? []);
  const playfulTeamBuff: Record<"A" | "D", boolean> =
    previous?.playfulTeamBuff ?? {
      A: rollPlayfulTeamBuff(attackers, arenaRandom),
      D: rollPlayfulTeamBuff(defenders, arenaRandom),
    };
  // Leal: escolhe um aliado para proteger (maior Carisma do time, exceto ele).
  const loyalAlly = new Map<string, ArenaMascot>();
  for (const team of [attackers, defenders])
    for (const m of team) {
      if (m.personality !== "LOYAL") continue;
      const mate = team
        .filter((x) => x.id !== m.id)
        .sort((x, y) => y.charisma - x.charisma)[0];
      if (mate) loyalAlly.set(m.id, mate);
    }
  let turn = previous?.turn ?? 1;
  let round = previous?.round ?? 1;
  let guard: { team: "A" | "D"; reduction: number } | null =
    previous?.guard ?? null;
  // Alto o bastante para o combate resolver por nocaute (curas são limitadas e o
  // dano é sempre >=1, então sempre termina antes disso). O desempate por HP só
  // entra no caso patológico de bater neste teto. Antes era 80 e cortava lutas
  // no meio, encerrando o replay antes do fim real.
  const maxTurns = options.maxTurns ?? 1000;
  const segmentEnd = Math.min(options.stopAtTurn ?? maxTurns, maxTurns);

  // Habilidades passivas: só existem quando o chamador (Arena Draft) as informa.
  const abilityEngine = options.abilities
    ? createAbilityEngine(
        options.abilities,
        { attackers, defenders, hp, debuffs, rand: arenaRandom, typesOf: arenaTypes, getRound: () => round },
        previous?.abilities,
      )
    : null;
  activeAbilityEngine = abilityEngine;
  const pushAbilityLog = (e: { actor: ArenaMascot; target?: ArenaMascot; text: string; heal?: number; hpAfter?: number; events?: DebuffEvent[]; transform?: { pokemonId: number } }) => {
    const target = e.target ?? e.actor;
    log.push({
      turn,
      actorId: e.actor.id,
      actorName: e.actor.name,
      actorOwnerId: e.actor.ownerId,
      targetId: target.id,
      targetName: target.name,
      targetOwnerId: target.ownerId,
      action: "ABILITY",
      damage: e.heal ?? 0,
      targetHpAfter: e.hpAfter,
      attackerType: arenaElement(e.actor),
      defenderType: arenaElement(target),
      multiplier: 1,
      advantageApplied: false,
      actorRole: getCombatRoleLabel(e.actor.combatRole),
      targetRole: getCombatRoleLabel(target.combatRole),
      effect: e.text,
      ...(e.events?.length ? { debuffEvents: e.events } : {}),
      ...(e.transform ? { transform: e.transform } : {}),
    });
  };
  const flushAbilityLog = () => {
    if (!abilityEngine) return;
    for (const e of abilityEngine.flushStandalone()) pushAbilityLog(e);
  };
  if (abilityEngine) {
    abilityEngine.onBattleStart();
    flushAbilityLog();
  }

  while (
    alive(attackers, hp).length > 0 &&
    alive(defenders, hp).length > 0 &&
    turn <= segmentEnd &&
    (options.maxRounds === undefined || round <= options.maxRounds)
  ) {
    if (abilityEngine) {
      abilityEngine.onRoundStart(round);
      flushAbilityLog();
    }
    st?.roundStart(round, debuffs);
    const aAlive = alive(attackers, hp);
    const dAlive = alive(defenders, hp);
    const all = [
      ...aAlive.map((m) => ({ mascot: m, side: "A" as const })),
      ...dAlive.map((m) => ({ mascot: m, side: "D" as const })),
    ].map((entry) => ({
      ...entry,
      initiative:
        getEffectiveStat(entry.mascot, debuffs, "agility") *
          personalityAgilityMult(
            entry.mascot,
            round,
            playfulTeamBuff[entry.side],
          ) +
        (arenaRandom() * 6 - 3),
    }));
    all.sort((x, y) => y.initiative - x.initiative);

    for (const entry of all) {
      if ((hp.get(entry.mascot.id) ?? 0) <= 0) continue;
      const actor = entry.mascot;
      const enemyTeam = entry.side === "A" ? defenders : attackers;
      const effAgility =
        getEffectiveStat(actor, debuffs, "agility") *
        personalityAgilityMult(actor, round, playfulTeamBuff[entry.side]);
      const actionProfile = getCombatActionsPerRound(
        effAgility,
        alive(enemyTeam, hp).map((m) =>
          getEffectiveStat(m, debuffs, "agility"),
        ),
      );

      for (
        let actionIndex = 0;
        actionIndex < actionProfile.actions;
        actionIndex++
      ) {
        const opponents = alive(enemyTeam, hp);
        const allies = entry.side === "A" ? attackers : defenders;
        if (opponents.length === 0) break;
        if ((hp.get(actor.id) ?? 0) <= 0) break; // caiu no meio da própria rodada (reflexo)

        // Habilidades: estados alterados (queimadura, sono, paralisia, confusão) e efeitos do início da ação.
        if (abilityEngine) {
          const start = abilityEngine.onActionStart(actor, actionIndex);
          flushAbilityLog();
          if ((hp.get(actor.id) ?? 0) <= 0) break; // caiu por queimadura/confusão
          if (start.skip) {
            turn++;
            continue;
          }
        }

        // HEALER: may heal instead of attacking
        const healResult = tryHealerAction(
          actor,
          allies,
          opponents,
          hp,
          healCount,
          (id) => st?.healFactor(id) ?? 1,
          { consumeCancel: consumeSupportCancel, shield: healShield },
        );
        if (healResult) {
          log.push({
            turn,
            actorId: actor.id,
            actorName: actor.name,
            actorOwnerId: actor.ownerId,
            targetId: healResult.targetId,
            targetName: healResult.targetName,
            targetOwnerId: actor.ownerId,
            action: "HEAL",
            damage: healResult.healAmount,
            targetHpAfter: healResult.targetHpAfter,
            attackerType: arenaElement(actor),
            defenderType: arenaElement(actor),
            multiplier: 1,
            advantageApplied: false,
            actorRole: getCombatRoleLabel(actor.combatRole),
            targetRole: getCombatRoleLabel(actor.combatRole),
            effect: `${healResult.effect}${actionIndex > 0 ? ` Ação extra por Agilidade (${actionIndex + 1}/${actionProfile.actions}).` : ""}`,
          });
          turn++;
          continue;
        }

        // DUELIST: lock onto previous target if alive
        let target: ArenaMascot;
        if (actor.combatRole === "DUELIST" && duelistLock.has(actor.id)) {
          const locked = opponents.find(
            (m) => m.id === duelistLock.get(actor.id),
          );
          target = locked ?? chooseRoleTarget(actor, opponents, hp);
        } else {
          target = chooseRoleTarget(actor, opponents, hp);
        }
        if (actor.combatRole === "DUELIST")
          duelistLock.set(actor.id, target.id);

        // PROVOKER: may redirect attacker to self
        let provoked = tryProvokerRedirect(actor, target, opponents, hp, consumeSupportCancel);
        // Habilidades: Hélice/Valente ignoram o Provocador (chance).
        const ignoredProvoker = provoked && abilityEngine ? abilityEngine.ignoresProvoker(actor) : null;
        if (ignoredProvoker) provoked = null;
        if (provoked) target = provoked;
        const abilityNotes: string[] = [];
        if (ignoredProvoker) abilityNotes.push(ignoredProvoker);

        const attackerType = arenaElement(actor);
        let defenderType = arenaElement(target);
        let multiplier = getTypeAdvantageMultiplier(
          arenaTypes(actor),
          arenaTypes(target),
        );
        const defendChance =
          actor.combatRole === "DEFENDER"
            ? 0.2
            : actor.combatRole === "GUARDIAN"
              ? 0.15
              : 0.1;
        const defend = arenaRandom() < defendChance;

        if (defend) {
          const reduction =
            actor.combatRole === "DEFENDER"
              ? 0.45
              : actor.combatRole === "GUARDIAN"
                ? 0.38
                : 0.32;
          guard = { team: entry.side, reduction };
          log.push({
            turn,
            actorId: actor.id,
            actorName: actor.name,
            actorOwnerId: actor.ownerId,
            targetId: actor.id,
            targetName: actor.name,
            targetOwnerId: actor.ownerId,
            action: "DEFEND",
            damage: 0,
            attackerType,
            defenderType: attackerType,
            multiplier: 1,
            advantageApplied: false,
            actorRole: getCombatRoleLabel(actor.combatRole),
            targetRole: getCombatRoleLabel(actor.combatRole),
            effect: `${getCombatRoleLabel(actor.combatRole)} preparou defesa (${Math.round(reduction * 100)}%).${actionIndex > 0 ? ` Ação extra por Agilidade (${actionIndex + 1}/${actionProfile.actions}).` : ""}${abilityEngine ? (() => { const extra = abilityEngine.onDefend(actor).join(" "); return extra ? ` ${extra}` : ""; })() : ""}`,
          });
          turn++;
          continue;
        }

        // Habilidades: Apaixonado pode impedir o ataque contra quem o encantou.
        if (abilityEngine) {
          const charm = abilityEngine.onTargetChosen(actor, target);
          if (charm.cancel) {
            flushAbilityLog();
            turn++;
            continue;
          }
        }
        // Habilidades: Para-raios pode desviar o golpe para outro mascote.
        if (abilityEngine) {
          const redirect = abilityEngine.maybeRedirect(actor, target);
          if (redirect) {
            target = redirect.target;
            abilityNotes.push(redirect.note);
            defenderType = arenaElement(target);
            multiplier = getTypeAdvantageMultiplier(arenaTypes(actor), arenaTypes(target));
          }
        }
        // Posturas desbloqueáveis: podem trocar o alvo (Explosivo, Comandante, Estrategista) e somar dano.
        let stanceRawAdd = 0, stanceDmgMult = 1;
        const stanceNotes: string[] = [];
        if (st) {
          const begin = st.beginAttack(actor, opponents, target);
          stanceNotes.push(...begin.notes);
          if (begin.target) {
            target = begin.target; provoked = null;
            defenderType = arenaElement(target);
            multiplier = getTypeAdvantageMultiplier(arenaTypes(actor), arenaTypes(target));
          }
          stanceRawAdd = begin.rawAdd; stanceDmgMult = begin.dmgMult;
        }
        const force = getEffectiveStat(actor, debuffs, "force");
        const instinct = getEffectiveStat(actor, debuffs, "instinct");
        const vitality = getEffectiveStat(target, debuffs, "vitality");
        const bestEncourager = allies
          .filter(
            (m) => m.combatRole === "ENCOURAGER" && (hp.get(m.id) ?? 0) > 0,
          )
          .sort((a, b) => b.charisma - a.charisma)[0];
        const saboteurSuppression = aliveSaboteurSuppression(
          opponents,
          hp,
          bestEncourager,
        );
        let encourage =
          aliveEncourageBonus(allies, hp, consumeSupportCancel) * (1 - saboteurSuppression);
        let scoutBonus = aliveScoutBonus(allies, hp);
        // Habilidades: Reforço e Ignorar bônus mexem nos bônus de equipe.
        if (abilityEngine) {
          const bm = abilityEngine.buffMods({ actor, target, encourage, scout: scoutBonus });
          encourage = bm.encourage;
          scoutBonus = bm.scout;
          abilityNotes.push(...bm.notes);
        }
        const isLastOfSide =
          all.filter((e) => e.side === entry.side).at(-1)?.mascot.id === actor.id;
        const abilityAtk = abilityEngine
          ? abilityEngine.attackBonus({ actor, target, multiplier, isLastOfSide })
          : null;
        if (abilityAtk) abilityNotes.push(...abilityAtk.notes);
        const abilityDef = abilityEngine
          ? abilityEngine.defense({ actor, target, multiplier })
          : null;
        if (abilityDef) abilityNotes.push(...abilityDef.notes);
        const duelistBonus =
          actor.combatRole === "DUELIST" &&
          duelistLock.get(actor.id) === target.id
            ? 1.12
            : 1;

        // SURVIVOR: extra damage when low HP
        const actorHpPct = (hp.get(actor.id) ?? 0) / actor.hp;
        const survivorDmgBonus =
          actor.combatRole === "SURVIVOR" && actorHpPct < getSurvivorThreshold() ? 1.15 : 1;

        // SURVIVOR: extra reduction when low HP (target)
        const targetHpPct = (hp.get(target.id) ?? 0) / target.hp;
        const survivorDefBonus =
          target.combatRole === "SURVIVOR" && targetHpPct < getSurvivorThreshold() ? 0.75 : 1;

        const persOff = personalityOffenseMult(actor, target, hp, hitTaken);
        // Feedback roxo da personalidade quando o bônus ofensivo ativa. O Dramático
        // entra em "fúria" (+10% de dano) com HP < 35% e antes não deixava nenhuma
        // pista no log — parecia bug. Agora registra a ativação (o texto contém "HP",
        // então o EffectChips o classifica como personalidade/roxo).
        let persOffNote: string | null = null;
        if (persOff > 1) {
          const pct = Math.round((persOff - 1) * 100);
          if (actor.personality === "DRAMATIC")
            persOffNote = `Dramático ${actor.name} entrou em fúria com HP baixo (+${pct}% de dano).`;
          else if (actor.personality === "PROUD")
            persOffNote = `Orgulho de ${actor.name} em alta: personalidade rende +${pct}% de dano.`;
          else if (actor.personality === "COMPETITIVE")
            persOffNote = `Competitivo ${actor.name} encara um alvo mais forte: personalidade rende +${pct}% de dano.`;
          else if (actor.personality === "TIMID")
            persOffNote = `Tímido ${actor.name} reage após ser atingido: personalidade rende +${pct}% de dano.`;
          else if (actor.personality === "CURIOUS")
            persOffNote = `Curioso ${actor.name} estuda o oponente: personalidade rende +${pct}% de dano.`;
        }
        const persDef = personalityDefenseMult(target, hp, hitTaken);
        // Leal: +5% enquanto o aliado protegido estiver vivo e abaixo de 35% de HP.
        const loyalMate = loyalAlly.get(actor.id);
        let loyalMult = 1;
        let loyalNote: string | null = null;
        if (loyalMate) {
          const mateHp = hp.get(loyalMate.id) ?? 0;
          if (mateHp > 0 && mateHp / loyalMate.hp < 0.35) {
            loyalMult = 1.05;
            loyalNote = `🤝 Leal ${actor.name} defende ${loyalMate.name} em perigo (+5%).`;
          } else loyalNote = `🤝 Leal ${actor.name} protege ${loyalMate.name}.`;
        }
        const raw =
          (force * 1.8 + actor.level * 2 + instinct * 0.7 + rand(0, 12)) *
          (1 + encourage + scoutBonus) *
          roleDamageMultiplier(actor, target) *
          duelistBonus *
          survivorDmgBonus *
          persOff *
          loyalMult *
          (1 + (abilityAtk?.off ?? 0)) * stanceDmgMult + stanceRawAdd;
        const mitigation =
          (vitality * 0.8 + target.level) * (1 - (abilityAtk?.ignore ?? 0));
        const guarded =
          guard && guard.team !== entry.side ? guard.reduction : 0;
        const typeStep = Math.round((multiplier - 1) / 0.2); // −2..+2
        const defBundle = (1 - guarded) * survivorDefBonus * persDef * (abilityDef?.factor ?? 1);
        let damage = Math.max(1, Math.round((raw * multiplier - mitigation) * defBundle));
        // Dano paralelo SEM vantagem/resistência de tipo (p/ medir o delta).
        let damageNeutral = Math.max(1, Math.round((raw - mitigation) * defBundle));
        // Habilidades: Golpe duplo soma um segundo impacto.
        if (abilityAtk?.extraHit) {
          damage += Math.max(1, Math.round(damage * abilityAtk.extraHit));
          damageNeutral += Math.max(1, Math.round(damageNeutral * abilityAtk.extraHit));
        }

        // Acerto crítico (mecânica padrão): Instinto + Carisma, +15% de dano.
        const crit = rollCritical(instinct, actor.charisma ?? 0, arenaRandom);
        if (crit.hit) {
          damage = Math.max(1, Math.round(damage * (1 + CRIT_DAMAGE_BONUS)));
          damageNeutral = Math.max(1, Math.round(damageNeutral * (1 + CRIT_DAMAGE_BONUS)));
        }
        // PROVOKER: attacker deals less damage when redirected
        if (provoked) { const pm = getProvokerRedirectMult(); damage = Math.round(damage * pm); damageNeutral = Math.round(damageNeutral * pm); }
        const typeDelta = damage - damageNeutral;

        // GUARDIAN: may intercept damage for target
        const guardianIntercept = tryGuardianIntercept(
          target,
          entry.side === "A" ? defenders : attackers,
          hp,
          damage,
        );
        if (guardianIntercept) {
          damage = guardianIntercept.newDamage;
          const guardianMascot = [...attackers, ...defenders].find(
            (m) => m.id === guardianIntercept.guardianId,
          );
          if (abilityEngine && guardianMascot) {
            const ge = abilityEngine.guardianExtra(guardianMascot, damage, target);
            damage = ge.damage;
            if (ge.note) abilityNotes.push(ge.note);
          }
        }

        if (st) { const pre = st.preHit(actor, target, damage); damage = pre.damage; stanceNotes.push(...pre.notes); }
        const careShield = healShield.get(target.id) ?? 0;
        if (careShield > 0 && damage > 0) {
          const ab = absorbWithShield(damage, careShield);
          damage = ab.damage; healShield.set(target.id, ab.shield);
          if (ab.absorbed > 0) stanceNotes.push(`Escudo de cura de ${target.name} absorveu ${ab.absorbed}.`);
        }
        const targetHpBefore = hp.get(target.id) ?? 0;

        // SURVIVOR: last stand (survive lethal once)
        const survivorLS = trySurvivorLastStand(
          target,
          damage,
          hp,
          survivorUsed,
        );
        if (survivorLS) damage = survivorLS.newDamage;
        // Habilidades: Resistência (Sturdy) segura um golpe fatal.
        if (abilityEngine && !survivorLS) {
          const sv = abilityEngine.survive(target, damage);
          if (sv) {
            damage = sv.damage;
            abilityNotes.push(sv.note);
          }
        }

        // Dramático: 1x por batalha, 25% de sobreviver a um golpe fatal com 1 HP.
        let dramaticEffect: string | null = null;
        if (
          target.personality === "DRAMATIC" &&
          !dramaticSaveUsed.has(target.id)
        ) {
          const cur = hp.get(target.id) ?? 0;
          if (cur - damage <= 0 && arenaRandom() < 0.25) {
            damage = cur - 1;
            dramaticSaveUsed.add(target.id);
            dramaticEffect = `Dramático ${target.name} fez um último ato e sobreviveu com 1 HP!`;
          }
        }

        const newHp = Math.max(0, (hp.get(target.id) ?? 0) - damage);
        hp.set(target.id, newHp);
        let dramaticRechargeEffect: string | null = null;
        const guardianKnockedOut = Boolean(
          guardianIntercept &&
          (hp.get(guardianIntercept.guardianId) ?? 0) === 0,
        );
        if (
          (newHp === 0 || guardianKnockedOut) &&
          actor.personality === "DRAMATIC"
        ) {
          dramaticSaveUsed.delete(actor.id);
          dramaticRechargeEffect = `Dramático ${actor.name} conquistou um K.O. e recuperou sua chance de último ato.`;
        }
        if (damage > 0) hitTaken.add(target.id);
        guard = null;
        if (abilityEngine && abilityDef?.heal && newHp > 0)
          abilityEngine.healTarget(target, abilityDef.heal);

        const debuffEffect = tryApplyOpportunistDebuff(
          actor,
          target,
          debuffs,
          abilityEngine
            ? (stat, amount) => {
                abilityNotes.push(
                  ...abilityEngine.applyDebuff({ target, source: actor, stat, pct: amount, label: "Postura Oportunista" }),
                );
              }
            : undefined,
        );
        // Travesso: 1º ataque contra cada inimigo, 15% de -8%×resistência no atributo mais útil.
        let travessoEffect: string | null = null;
        const travessoKey = `${actor.id}:${target.id}`;
        if (!travessoFirstHit.has(travessoKey)) {
          travessoFirstHit.add(travessoKey);
          const tv = rollTravessoDebuff(actor, target, arenaRandom);
          if (tv) {
            if (abilityEngine) {
              abilityNotes.push(
                ...abilityEngine.applyDebuff({
                  target,
                  source: actor,
                  stat: tv.stat as "force" | "agility" | "instinct" | "vitality",
                  pct: tv.amount,
                  label: "Personalidade Travesso",
                }),
              );
            } else {
              const cur = debuffs.get(target.id) ?? {};
              debuffs.set(target.id, {
                ...cur,
                [tv.stat]: Math.max(cur[tv.stat] ?? 0, tv.amount),
              });
            }
            travessoEffect = `Travessura de ${actor.name}: -${Math.round(tv.amount * 100)}% de ${tv.stat} de ${target.name}.`;
          }
        }
        if (debuffEffect) st?.tagOpportunist(target.id);
        const saboteurEffect = trySaboteurDisrupt(actor, target, opponents, hp, supportCancel);
        const targetHpAfterMain = hp.get(target.id) ?? newHp;
        const stancePost = st?.postHit(actor, target, targetHpBefore - targetHpAfterMain);
        if (stancePost) stanceNotes.push(...stancePost.notes);
        const abilityAfter = abilityEngine
          ? abilityEngine.afterHit({ actor, target, damage })
          : [];
        const typeNote = formatTypeNote(arenaTypes(actor), arenaTypes(target), typeStep, typeDelta);
        const effects =
          [
            typeNote,
            ...stanceNotes,
            actionIndex > 0
              ? `Agilidade: ação extra (${actionIndex + 1}/${actionProfile.actions}).`
              : null,
            encourage > 0
              ? `Encorajador ativo: +${Math.round(encourage * 100)}% impulso.`
              : null,
            scoutBonus > 0
              ? `Batedor ativo: +${Math.round(scoutBonus * 100)}% precisão.`
              : null,
            loyalNote,
            crit.hit ? criticalNote(actor.name, crit.chance) : null,
            persOffNote,
            debuffEffect,
            travessoEffect,
            dramaticEffect,
            dramaticRechargeEffect,
            saboteurEffect,
            guardianIntercept?.effect,
            survivorLS?.effect,
            provoked
              ? `Provocador ${provoked.name} desviou o ataque para si!`
              : null,
            actor.combatRole === "DUELIST"
              ? `Duelista ${actor.name} focou em ${target.name}.`
              : null,
            ...abilityNotes,
            ...abilityAfter,
          ]
            .filter(Boolean)
            .join(" ") || undefined;

        log.push({
          turn,
          actorId: actor.id,
          actorName: actor.name,
          actorOwnerId: actor.ownerId,
          targetId: target.id,
          targetName: target.name,
          targetOwnerId: target.ownerId,
          action: "ATTACK",
          damage,
          round,
          targetHpAfter: targetHpAfterMain,
          attackerType,
          defenderType,
          multiplier,
          advantageApplied: typeStep > 0,
          typeStep,
          typeDelta,
          ...(crit.hit ? { critical: true } : {}),
          actorRole: getCombatRoleLabel(actor.combatRole),
          targetRole: getCombatRoleLabel(target.combatRole),
          effect: effects,
          ...(() => {
            const dbg = abilityEngine?.flushEvents();
            return dbg?.length ? { debuffEvents: dbg } : {};
          })(),
        });
        if (abilityEngine)
          for (const c of abilityEngine.flushHpChanges())
            pushAbilityLog({ actor: c.by, target: c.m, hpAfter: c.hpAfter, heal: c.heal, text: c.text });
        turn++;
        for (const r of stancePost?.reactions ?? []) {
          const by = [...attackers, ...defenders].find((m) => m.id === r.actorId);
          const to = [...attackers, ...defenders].find((m) => m.id === r.targetId);
          if (!by || !to) continue;
          log.push({
            turn, actorId: by.id, actorName: by.name, actorOwnerId: by.ownerId, targetId: to.id, targetName: to.name, targetOwnerId: to.ownerId,
            action: r.kind === "HEAL" ? "HEAL" : "ATTACK", damage: r.amount, targetHpAfter: r.hpAfter,
            attackerType: arenaElement(by), defenderType: arenaElement(to), multiplier: 1, advantageApplied: false, typeStep: 0, typeDelta: 0,
            actorRole: getCombatRoleLabel(by.combatRole), targetRole: getCombatRoleLabel(to.combatRole), effect: r.text, reaction: true,
          });
          turn++;
          // Liquid Ooze: roubo de vida da postura Sanguinário também é punido.
          if (abilityEngine && r.kind === "HEAL" && r.actorId === r.targetId) {
            abilityEngine.onLifesteal(by, r.amount);
            flushAbilityLog();
          }
        }
      }
    }
    st?.roundEnd();
    round++;
  }

  const aHp = alive(attackers, hp).reduce(
    (sum, m) => sum + (hp.get(m.id) ?? 0),
    0,
  );
  const dHp = alive(defenders, hp).reduce(
    (sum, m) => sum + (hp.get(m.id) ?? 0),
    0,
  );
  const result: ArenaBattleResult =
    aHp === dHp ? "DRAW" : aHp > dHp ? "ATTACKER_WIN" : "DEFENDER_WIN";
  const defeated = [...attackers, ...defenders].filter(
    (m) => (hp.get(m.id) ?? 0) <= 0,
  );
  const runtime: ArenaCombatRuntime = {
    turn,
    round,
    hp: Object.fromEntries(hp),
    debuffs: Object.fromEntries(debuffs),
    healCount: Object.fromEntries(healCount),
    survivorUsed: [...survivorUsed],
    supportCancel: Object.fromEntries(supportCancel),
    healShield: Object.fromEntries(healShield),
    duelistLock: Object.fromEntries(duelistLock),
    hitTaken: [...hitTaken],
    dramaticSaveUsed: [...dramaticSaveUsed],
    travessoFirstHit: [...travessoFirstHit],
    playfulTeamBuff,
    guard,
    rngCounter: previous?.rngCounter ?? 0,
    ...(abilityEngine ? { abilities: abilityEngine.snapshot() } : {}),
    ...(st ? { stance: st.snapshot() } : {}),
  };
  activeAbilityEngine = null;
  activeStanceEngine = null;
  const finished =
    alive(attackers, hp).length === 0 ||
    alive(defenders, hp).length === 0 ||
    turn > maxTurns;
  return {
    result,
    log,
    rounds: turn - 1,
    defeatedMascotIds: defeated.filter((m) => m.ownerId).map((m) => m.id),
    runtime,
    finished,
  };
}

export function runArenaCombat(
  attackers: ArenaMascot[],
  defenders: ArenaMascot[],
  options: ArenaCombatOptions = {},
) {
  if (options.seed === undefined)
    return runArenaCombatInternal(attackers, defenders, options);
  const start = options.runtime?.rngCounter ?? 0;
  const seeded = seededRng(options.seed);
  for (let index = 0; index < start; index++) seeded();
  let calls = start;
  const result = combatRng.run(
    () => {
      calls += 1;
      return seeded();
    },
    () => runArenaCombatInternal(attackers, defenders, options),
  );
  result.runtime.rngCounter = calls;
  return result;
}

export type ArenaLootFull = ArenaLoot & {
  egg?: "COMMON" | "RARE" | "SPECIAL";
  buffItem?: string; // tipo do ShopItem (ex: "MASCOT_BUFF_STAT")
};

type ArenaItemSpoil = {
  kind: "MASCOT_BUFF";
  type: string;
  quantity: number;
  label: string;
};

const BUFF_ITEM_POOL = [
  "MASCOT_BUFF_EXP",
  "MASCOT_BUFF_STAT",
  "MASCOT_BUFF_HAPPY",
  "MASCOT_BUFF_LUCK",
  "MASCOT_BUFF_MOOD",
];

function botReward(
  levelMin: number,
  levelMax: number,
  difficulty: ArenaDifficulty = "normal",
): ArenaLootFull {
  const tier = Math.ceil(levelMax / 5);
  const eggRoll = Math.random();
  const eggChance = tier >= 8 ? 0.12 : tier >= 6 ? 0.08 : tier >= 4 ? 0.05 : 0;
  const rareEggChance = tier >= 10 ? 0.04 : tier >= 8 ? 0.02 : 0;
  let egg: "COMMON" | "RARE" | "SPECIAL" | undefined;
  if (eggRoll < rareEggChance) egg = "RARE";
  else if (eggRoll < eggChance) egg = "COMMON";

  // Chance de item buff no dificil — entra no cofre e pode ser roubado em PvP
  let buffItem: string | undefined;
  if (difficulty === "hard" && Math.random() < 0.2) {
    // 20% de chance no Difícil
    const pool =
      Math.random() < 0.2 ? [...LEAGUE_SHOP_ITEM_TYPES] : BUFF_ITEM_POOL;
    buffItem = pool[Math.floor(Math.random() * pool.length)];
  }

  return {
    coins: rand(10 * tier, 28 * tier),
    exp: rand(14 * tier, 36 * tier),
    food: Math.random() < Math.min(0.45, tier * 0.05) ? 1 : 0,
    sweet: Math.random() < Math.min(0.2, tier * 0.025) ? 1 : 0,
    egg,
    buffItem,
  };
}

function getBotRewardRange(
  levelMax: number,
  diffRewardMult = 1.2 /* Normal */,
) {
  const tier = Math.ceil(levelMax / 5);
  const m = diffRewardMult * PVE_REWARD_MULT;
  return {
    coinsMin: Math.round(10 * tier * m),
    coinsMax: Math.round(28 * tier * m),
    expMin: Math.round(14 * tier * m),
    expMax: Math.round(36 * tier * m),
    foodChance: Math.min(45, tier * 5),
    sweetChance: Math.min(20, tier * 2.5),
  };
}

function getEffectiveTeamLevel(attackers: ArenaMascot[]) {
  const levels = attackers.map((m) => m.level).sort((a, b) => b - a);
  const avgLevel =
    levels.reduce((sum, level) => sum + level, 0) / Math.max(1, levels.length);
  const topCount = Math.max(1, Math.ceil(levels.length / 2));
  const topAvg =
    levels.slice(0, topCount).reduce((sum, level) => sum + level, 0) / topCount;
  const maxLevel = levels[0] ?? 1;
  return Math.max(
    1,
    Math.round(Math.max(avgLevel, topAvg * 0.9, maxLevel * 0.72)),
  );
}

function buildBotOpponent(
  attackers: ArenaMascot[],
  difficulty: ArenaDifficulty = "normal",
  seed?: number,
) {
  const rng = seed !== undefined ? seededRng(seed) : Math.random;
  const avgLevel = getEffectiveTeamLevel(attackers);
  const diff = DIFFICULTY_CONFIG[difficulty];
  const adjustedLevel = Math.max(1, avgLevel + diff.levelOffset);
  const band = levelBand(adjustedLevel);
  // A dificuldade altera niveis e recompensas, nunca o tamanho do time.
  const botSize = Math.min(6, Math.max(1, attackers.length));
  // Seed determinístico: usa seed se fornecido, caso contrário gera aleatório
  const nameSeed =
    seed !== undefined
      ? seed % BOT_NAMES.length
      : Math.floor(rng() * BOT_NAMES.length);
  const botName = BOT_NAMES[nameSeed];
  const defenders = Array.from({ length: botSize }, (_, index) =>
    makeBotMascot(index + 1, band.min, band.max, rng),
  );
  return {
    avgLevel,
    band,
    botSize,
    botName,
    defenders,
    rewardRange: getBotRewardRange(band.max, diff.rewardMult),
    difficulty,
  };
}

/** Desafios PvE: bot da equipe com níveis extras (curva de dificuldade própria), sem mexer na Arena Z. */
export function buildPveChallengeOpponent(attackers: ArenaMascot[], extraLevels: number, tough = false) {
  const base = getEffectiveTeamLevel(attackers) + Math.max(0, extraLevels) + (tough ? 4 : 0);
  const band = levelBand(Math.max(1, base));
  const size = Math.min(6, Math.max(1, attackers.length));
  return {
    botName: BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)],
    defenders: Array.from({ length: size }, (_, i) => makeBotMascot(i + 1, band.min, band.max)),
  };
}

function splitDefeatedLoot(loot: ArenaLoot) {
  return {
    stolen: {
      coins: Math.floor(loot.coins * ARENA_Z_CONFIG.defeatedLootStolenPct),
      exp: Math.floor(loot.exp * ARENA_Z_CONFIG.defeatedLootStolenPct),
      food: Math.floor(loot.food * ARENA_Z_CONFIG.defeatedLootStolenPct),
      sweet: Math.floor(loot.sweet * ARENA_Z_CONFIG.defeatedLootStolenPct),
    },
    burned: {
      coins: Math.floor(loot.coins * ARENA_Z_CONFIG.defeatedLootBurnPct),
      exp: Math.floor(loot.exp * ARENA_Z_CONFIG.defeatedLootBurnPct),
      food: Math.floor(loot.food * ARENA_Z_CONFIG.defeatedLootBurnPct),
      sweet: Math.floor(loot.sweet * ARENA_Z_CONFIG.defeatedLootBurnPct),
    },
  };
}

export async function getArenaBotPreview(
  playerId: string,
  teamId: string,
  difficulty: ArenaDifficulty = "normal",
  options?: { lastBattleAt?: Date | null },
) {
  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    include: {
      members: {
        include: {
          mascot: {
            select: {
              id: true,
              playerId: true,
              pokemonId: true,
              nickname: true,
              level: true,
              statForce: true,
              statAgility: true,
              statInstinct: true,
              statVitality: true,
              statCharisma: true,
              happiness: true,
              arenaState: true,
              restingUntil: true,
              preferredCombatRole: true,
              personality: true,
            },
          },
        },
        orderBy: { slot: "asc" },
      },
    },
  });
  if (
    !team ||
    team.playerId !== playerId ||
    team.status !== "ACTIVE" ||
    team.members.length === 0
  )
    return null;
  const attackers = team.members.map((m) =>
    toArenaMascot({ ...m.mascot, combatRole: m.combatRole }),
  );
  // Seed baseado no teamId + dificuldade + hora do dia (muda a cada 10min → bot muda mas é estável por período)
  const hourSlot = Math.floor(Date.now() / (10 * 60 * 1000));
  const seed =
    parseInt(teamId.replace(/[^0-9]/g, "").slice(-4) || "0") + hourSlot;
  const bot = buildBotOpponent(attackers, difficulty, seed);
  const diff = DIFFICULTY_CONFIG[difficulty];
  // Último combate da equipe (para mostrar cooldown)
  const hasPrefetchedCooldown =
    options && Object.prototype.hasOwnProperty.call(options, "lastBattleAt");
  const lastBattle = hasPrefetchedCooldown
    ? options?.lastBattleAt
      ? { createdAt: options.lastBattleAt }
      : null
    : await prisma.arenaBattle.findFirst({
        where: { attackTeamId: teamId, type: "BOT" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
  // Retorna timestamp absoluto para o cliente calcular remaining = until - Date.now()
  // Isso evita dessincronização quando a página demora a chegar ao cliente
  const cooldownUntil = lastBattle
    ? new Date(
        lastBattle.createdAt.getTime() +
          ARENA_Z_CONFIG.botCooldownMinutes * 60_000,
      )
    : null;
  return {
    trainerName: bot.botName,
    levelBandMin: bot.band.min,
    levelBandMax: bot.band.max,
    rewardRange: bot.rewardRange,
    difficulty,
    difficultyLabel: diff.label,
    difficultyColor: diff.color,
    injuryRisk:
      difficulty === "easy"
        ? "Baixo"
        : difficulty === "normal"
          ? "Médio"
          : "Alto",
    cooldownUntil,
    /** @deprecated use cooldownUntil */
    cooldownMs: cooldownUntil
      ? Math.max(0, cooldownUntil.getTime() - Date.now())
      : 0,
    mascots: bot.defenders.map((m) => ({
      id: m.id,
      pokemonId: m.pokemonId,
      name: m.name,
      level: m.level,
      type: arenaElement(m),
      force: m.force,
      agility: m.agility,
      vitality: m.vitality,
    })),
  };
}

/** Dados partilhados da arena (times ativos) — cacheado 60s para todos os usuários */
const getActiveArenaTeams = unstable_cache(
  async () => {
    return prisma.arenaTeam.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        name: true,
        roomLevel: true,
        isTraining: true,
        vaultCoins: true,
        vaultExp: true,
        enteredAt: true,
        playerId: true,
        player: { select: { id: true, displayName: true, casualMode: true, arenaNeutralizedUntil: true } },
        members: {
          select: {
            slot: true,
            mascot: {
              select: { pokemonId: true, nickname: true, level: true },
            },
          },
          orderBy: { slot: "asc" },
        },
      },
      orderBy: { enteredAt: "asc" },
      take: 200,
    });
  },
  ["arena-active-teams"],
  { revalidate: 60, tags: ["arena-active-teams"] },
);

/** Retorna dados das salas para o painel de inspeção (grid de salas) */
export async function getRoomsData(viewerPlayerId?: string) {
  const teams = await getActiveArenaTeams();

  // Times que o viewer já lutou (para revelar nomes dos pokémons)
  // distinct: uma linha por time enfrentado em vez de até 500 batalhas
  const revealedTeamIds = new Set<string>();
  if (viewerPlayerId) {
    const foughtBattles = await prisma.arenaBattle.findMany({
      where: {
        attackerPlayerId: viewerPlayerId,
        type: { in: ["PVP"] },
        defenseTeamId: { not: null },
      },
      select: { defenseTeamId: true },
      distinct: ["defenseTeamId"],
      take: 200,
    });
    foughtBattles.forEach((b) => {
      if (b.defenseTeamId) revealedTeamIds.add(b.defenseTeamId);
    });
  }

  function mapTeam(t: (typeof teams)[number], viewerId?: string) {
    const isOwn = viewerId ? t.playerId === viewerId : false;
    const revealed = isOwn || revealedTeamIds.has(t.id);
    return {
      id: t.id,
      name: t.name,
      playerName: t.player.displayName,
      playerId: t.player.id,
      isCasual: t.player.casualMode,
      // Proteção ativa (Zona de Neutralização); a UI mostra o timer e bloqueia o ataque.
      neutralizedUntil: isNeutralized(t.player.arenaNeutralizedUntil) ? new Date(t.player.arenaNeutralizedUntil!).toISOString() : null,
      isTraining: t.isTraining,
      isOwn,
      vaultCoins: isOwn ? t.vaultCoins : null,
      vaultExp: isOwn ? t.vaultExp : null,
      enteredAt: t.enteredAt,
      members: t.members.map((m) => ({
        slot: m.slot,
        pokemonId: m.mascot.pokemonId,
        level: m.mascot.level,
        name: revealed
          ? (m.mascot.nickname ?? getPokemonName(m.mascot.pokemonId))
          : null,
      })),
    };
  }

  const rooms = ARENA_ROOMS.map((roomLevel) => {
    const roomTeams = teams.filter(
      (t) => !t.isTraining && t.roomLevel === roomLevel,
    );
    return {
      roomLevel,
      teamCount: roomTeams.length,
      teams: roomTeams.map((t) => mapTeam(t, viewerPlayerId)),
    };
  });

  // Salas de Treinamento — separadas das salas por nível; a de habilidades é à parte
  const abilityRoomOpen = !arenaZAbilitiesLive();
  const trainingTeams = teams.filter((t) => t.isTraining && (!abilityRoomOpen || !isAbilityTrainingTeam(t)));
  const trainingRoom = {
    roomLevel: 0,
    isTraining: true,
    teamCount: trainingTeams.length,
    teams: trainingTeams.map((t) => mapTeam(t, viewerPlayerId)),
  };
  const abilityTrainingTeams = abilityRoomOpen ? teams.filter((t) => isAbilityTrainingTeam(t)) : [];
  const abilityTrainingRoom = {
    roomLevel: TRAINING_ABILITY_ROOM,
    isTraining: true,
    teamCount: abilityTrainingTeams.length,
    teams: abilityTrainingTeams.map((t) => mapTeam(t, viewerPlayerId)),
  };

  return { rooms, trainingRoom, abilityTrainingRoom };
}

/** Top 2 jogadores — reutiliza o cache de times ativos, sem query extra */
export async function getTopArenaPlayers() {
  const teams = await getActiveArenaTeams();

  // Tempo na arena = tempo de parede desde a PRIMEIRA entrada do jogador, não a
  // soma por equipe (3 times por 1h = 1h na arena, não 3h).
  const playerStats = new Map<
    string,
    { displayName: string; teamCount: number; firstEnteredMs: number }
  >();
  for (const t of teams) {
    const enteredMs = new Date(t.enteredAt).getTime();
    const prev = playerStats.get(t.player.id);
    if (prev) {
      prev.teamCount++;
      prev.firstEnteredMs = Math.min(prev.firstEnteredMs, enteredMs);
    } else {
      playerStats.set(t.player.id, {
        displayName: t.player.displayName,
        teamCount: 1,
        firstEnteredMs: enteredMs,
      });
    }
  }

  return [...playerStats.entries()]
    .map(([id, s]) => {
      const totalHours = (Date.now() - s.firstEnteredMs) / 3_600_000;
      return { id, displayName: s.displayName, teamCount: s.teamCount, totalHours, score: s.teamCount * 100 + totalHours };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
}

function remainingLoot(
  loot: ArenaLoot,
  stolen: ArenaLoot,
  burned: ArenaLoot,
): ArenaLoot {
  return {
    coins: Math.max(0, loot.coins - stolen.coins - burned.coins),
    exp: Math.max(0, loot.exp - stolen.exp - burned.exp),
    food: Math.max(0, loot.food - stolen.food - burned.food),
    sweet: Math.max(0, loot.sweet - stolen.sweet - burned.sweet),
  };
}

function hasLoot(loot: ArenaLoot) {
  return loot.coins > 0 || loot.exp > 0 || loot.food > 0 || loot.sweet > 0;
}

async function dropArenaGroundSpoils(
  tx: Prisma.TransactionClient,
  loot: ArenaLoot | null | undefined,
  sourcePlayerId?: string | null,
  sourceBattleId?: string | null,
  itemPayload?: ArenaItemSpoil[] | null,
) {
  if ((!loot || !hasLoot(loot)) && (!itemPayload || itemPayload.length === 0))
    return;
  await tx.arenaGroundSpoil.create({
    data: {
      sourceBattleId: sourceBattleId ?? null,
      sourcePlayerId: sourcePlayerId ?? null,
      coins: loot?.coins ?? 0,
      exp: loot?.exp ?? 0,
      food: loot?.food ?? 0,
      sweet: loot?.sweet ?? 0,
      itemPayload:
        itemPayload && itemPayload.length > 0
          ? (itemPayload as unknown as Prisma.InputJsonValue)
          : undefined,
      status: "AVAILABLE",
    },
  });
}

async function maybeFindArenaGroundSpoils(
  tx: Prisma.TransactionClient,
  winnerPlayerId: string,
  winnerTeamId: string,
) {
  const available = await tx.arenaGroundSpoil.findMany({
    where: {
      status: "AVAILABLE",
      OR: [
        { sourcePlayerId: null },
        { sourcePlayerId: { not: winnerPlayerId } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 8,
  });
  if (available.length === 0) return null;

  const chance = Math.min(0.75, 0.25 + available.length * 0.06);
  if (Math.random() > chance) return null;

  const spoil = pick(available);
  await tx.arenaGroundSpoil.update({
    where: { id: spoil.id },
    data: {
      status: "CLAIMED",
      foundByPlayerId: winnerPlayerId,
      claimedAt: new Date(),
    },
  });
  const items = Array.isArray(spoil.itemPayload)
    ? (spoil.itemPayload as unknown as ArenaItemSpoil[])
    : [];
  await tx.arenaTeam.update({
    where: { id: winnerTeamId },
    data: {
      vaultCoins: { increment: spoil.coins },
      vaultExp: { increment: spoil.exp },
      vaultFood: { increment: spoil.food },
      vaultSweet: { increment: spoil.sweet },
    },
  });
  for (const item of items) {
    if (item.kind === "MASCOT_BUFF" && item.type) {
      await tx.playerGift.create({
        data: {
          playerId: winnerPlayerId,
          type: "CUSTOM",
          title: `Espolio da Arena: ${item.label}`,
          description:
            "Item encontrado no chao da Arena Z apos uma vitoria PvP. Resgate para enviar ao inventario.",
          payload: {
            rewardKind: "MASCOT_BUFF",
            buffType: item.type,
            source: "ARENA_GROUND_SPOIL",
            quantity: item.quantity,
          } as unknown as Prisma.InputJsonValue,
        },
      });
    }
  }
  return {
    coins: spoil.coins,
    exp: spoil.exp,
    food: spoil.food,
    sweet: spoil.sweet,
    items,
  };
}

async function creditArenaLoot(
  tx: Prisma.TransactionClient,
  playerId: string,
  loot: ArenaLoot,
  description: string,
  pveDailyCoinsCap = PVE_DAILY_COINS_CAP,
  pvpCoins = 0, // parte de loot.coins vinda de PvP: não entra no limite diário PvE
) {
  const exempt = Math.min(loot.coins, pvpCoins);
  let payableCoins = loot.coins - exempt;
  if (payableCoins > 0) {
    const todayBRT = new Date().toLocaleDateString("sv-SE", {
      timeZone: "America/Sao_Paulo",
    });
    const player = await tx.player.findUnique({
      where: { id: playerId },
      select: { arenaPveCoinsDate: true, arenaPveCoinsEarned: true },
    });
    const earnedToday =
      player?.arenaPveCoinsDate === todayBRT
        ? (player.arenaPveCoinsEarned ?? 0)
        : 0;
    const available = Math.max(0, pveDailyCoinsCap - earnedToday);
    payableCoins = Math.min(payableCoins, available);
    if (payableCoins > 0) {
      await tx.player.update({
        where: { id: playerId },
        data: {
          arenaPveCoinsDate: todayBRT,
          arenaPveCoinsEarned: earnedToday + payableCoins,
        },
      });
    }
  }
  payableCoins += exempt;

  if (payableCoins > 0) {
    await creditCoins(tx, {
      playerId,
      type: "BET_WON",
      amount: payableCoins,
      description:
        payableCoins < loot.coins
          ? `${description} (${payableCoins}/${loot.coins} ZC creditados pelo limite diario da Arena)`
          : description,
    });
  }
  if (loot.food > 0) {
    await tx.mascotFoodItem.upsert({
      where: { playerId_type: { playerId, type: "FOOD" } },
      update: { quantity: { increment: loot.food } },
      create: { playerId, type: "FOOD", quantity: loot.food },
    });
  }
  if (loot.sweet > 0) {
    await tx.mascotFoodItem.upsert({
      where: { playerId_type: { playerId, type: "SWEET" } },
      update: { quantity: { increment: loot.sweet } },
      create: { playerId, type: "SWEET", quantity: loot.sweet },
    });
  }
}

async function getArenaExpMascotIds(
  teamId: string,
  playerId: string,
  enteredAt: Date,
): Promise<string[]> {
  const ids = new Set<string>();

  const members = await prisma.arenaTeamMember.findMany({
    where: { teamId },
    select: { mascotId: true },
  });
  members.forEach((member) => ids.add(member.mascotId));

  const battles = await prisma.arenaBattle.findMany({
    where: {
      createdAt: { gte: enteredAt },
      OR: [{ attackTeamId: teamId }, { defenseTeamId: teamId }],
    },
    select: { turnLog: true },
  });

  for (const battle of battles) {
    const turns = Array.isArray(battle.turnLog) ? battle.turnLog : [];
    for (const rawTurn of turns) {
      if (!rawTurn || typeof rawTurn !== "object") continue;
      const turn = rawTurn as {
        actorId?: unknown;
        actorOwnerId?: unknown;
        targetId?: unknown;
        targetOwnerId?: unknown;
      };
      if (turn.actorOwnerId === playerId && typeof turn.actorId === "string")
        ids.add(turn.actorId);
      if (turn.targetOwnerId === playerId && typeof turn.targetId === "string")
        ids.add(turn.targetId);
    }
  }

  if (ids.size === 0) return [];

  const validMascots = await prisma.mascot.findMany({
    where: { id: { in: [...ids] }, playerId },
    select: { id: true },
  });

  return validMascots.map((mascot) => mascot.id);
}

async function distributeArenaExp(
  mascotIds: string[],
  totalExp: number,
): Promise<void> {
  if (totalExp <= 0) return;
  if (mascotIds.length === 0)
    throw new Error("Nenhum mascote elegivel para receber EXP da Arena.");
  const expPerMascot = Math.max(1, Math.floor(totalExp / mascotIds.length));
  const results = await Promise.allSettled(
    mascotIds.map((mascotId) =>
      addExp(mascotId, expPerMascot, { ignoreBenchPenalty: true }),
    ),
  );
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length > 0) {
    throw new Error(
      `Falha ao distribuir EXP da Arena para ${failed.length}/${mascotIds.length} mascote(s).`,
    );
  }
}

function assertTeamReady(team: {
  members: Array<{
    mascot: {
      arenaState: string;
      restingUntil: Date | null;
      nickname: string | null;
      pokemonId: number;
    };
  }>;
}) {
  const now = new Date();
  for (const member of team.members) {
    const name =
      member.mascot.nickname ?? getPokemonName(member.mascot.pokemonId);
    if (member.mascot.arenaState === "INJURED")
      throw new Error(`${name} esta ferido e precisa de Atendimento SUS.`);
    if (member.mascot.restingUntil && member.mascot.restingUntil > now)
      throw new Error(
        `${name} esta em repouso ate ${member.mascot.restingUntil.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`,
      );
  }
}

export async function validateArenaMascots(
  playerId: string,
  mascotIds: string[],
) {
  const unique = [...new Set(mascotIds)].filter(Boolean);
  if (unique.length < 1 || unique.length > 6)
    throw new Error("Selecione de 1 a 6 mascotes.");

  const mascots = await prisma.mascot.findMany({
    where: { id: { in: unique }, playerId },
    include: { expeditions: { where: { status: "ACTIVE" }, take: 1 }, routine: { select: { status: true, locationType: true } }, stanceUnlocks: { select: { stanceKey: true } } },
  });
  if (mascots.length !== unique.length)
    throw new Error("Um ou mais mascotes nao pertencem ao jogador.");
  const { season } = await playerSeasonFilter(playerId);
  if (season && mascots.some((mascot) => mascot.season !== season)) throw new Error(SEASON_MODE_BLOCKED);

  const now = new Date();
  for (const m of mascots) {
    if (m.routine?.status === "ACTIVE")
      throw new Error(
        `${m.nickname ?? getPokemonName(m.pokemonId)} esta ocupado no Refugio. Retire-o da area publica antes de montar a equipe.`,
      );
    if (m.expeditions.length > 0)
      throw new Error(
        `${m.nickname ?? getPokemonName(m.pokemonId)} esta em expedicao.`,
      );
    if (m.bazarListed)
      throw new Error(
        `${m.nickname ?? getPokemonName(m.pokemonId)} esta anunciado no Bazar.`,
      );
    if (m.arenaState === "INJURED")
      throw new Error(
        `${m.nickname ?? getPokemonName(m.pokemonId)} esta ferido.`,
      );
    if (m.arenaState === "RESTING" && m.restingUntil && m.restingUntil > now)
      throw new Error(
        `${m.nickname ?? getPokemonName(m.pokemonId)} esta em repouso.`,
      );
    if (m.arenaState === "TRACE_HIDING" || m.arenaState === "TRACE_HUNTING")
      throw new Error(
        `${m.nickname ?? getPokemonName(m.pokemonId)} esta em Cacada de Rastros.`,
      );
    if (m.arenaState === "ARENA")
      throw new Error(
        `${m.nickname ?? getPokemonName(m.pokemonId)} ja esta em uma equipe da Arena.`,
      );
    // Cooldown de re-entrada: FREE + restingUntil no futuro = saiu da arena recentemente
    if (m.arenaState === "FREE" && m.restingUntil && m.restingUntil > now) {
      const rem = Math.ceil(
        (m.restingUntil.getTime() - now.getTime()) / 60_000,
      );
      throw new Error(
        `${m.nickname ?? getPokemonName(m.pokemonId)} ainda esta em cooldown de re-entrada na Arena (${rem} min).`,
      );
    }
  }
  return mascots;
}

export const RETIRE_COOLDOWN_MS = 10 * 60_000; // 10 min após sair com recompensas
export const ARENA_ENTRY_COOLDOWN_MS = 30 * 60_000; // 30 min por mascote após retirada normal
export const ARENA_ENTRY_COOLDOWN_ABANDON_MS = 15 * 60_000; // 15 min por mascote após abandono sem recompensas

/** Verifica se algum dos mascotes está em cooldown pós-retirada (10 min) */
async function checkRetireCooldown(mascotIds: string[]): Promise<void> {
  const cooldownSince = new Date(Date.now() - RETIRE_COOLDOWN_MS);
  const blocked = await prisma.arenaTeamMember.findFirst({
    where: {
      mascotId: { in: mascotIds },
      team: { status: "RETIRED", retiredAt: { gte: cooldownSince } },
    },
    include: {
      mascot: { select: { nickname: true, pokemonId: true } },
      team: { select: { retiredAt: true } },
    },
  });
  if (!blocked) return;
  const name =
    blocked.mascot.nickname ?? getPokemonName(blocked.mascot.pokemonId);
  const retiredMs = blocked.team.retiredAt
    ? new Date(blocked.team.retiredAt).getTime()
    : Date.now();
  const remaining = Math.ceil(
    (RETIRE_COOLDOWN_MS - (Date.now() - retiredMs)) / 60_000,
  );
  throw new Error(
    `${name} precisa esperar ${remaining} min antes de entrar em nova equipe (saiu com recompensas recentemente).`,
  );
}

function applyBondModifiersToArenaMascots(
  team: ArenaMascot[],
  modifiers: Map<string, number>,
) {
  return team.map((mascot) => {
    const mult = modifiers.get(mascot.id) ?? 1;
    if (mult === 1) return mascot;
    return {
      ...mascot,
      force: Math.max(1, Math.round(mascot.force * mult)),
      vitality: Math.max(1, Math.round(mascot.vitality * mult)),
      hp: Math.max(10, Math.round(mascot.hp * mult)),
    };
  });
}

async function assertPvpExitUnlocked(teamId: string): Promise<void> {
  const since = new Date(
    Date.now() - ARENA_Z_CONFIG.pvpExitLockMinutes * 60_000,
  );
  const recentAttack = await prisma.arenaBattle.findFirst({
    where: {
      type: "PVP",
      attackTeamId: teamId,
      createdAt: { gt: since },
    },
    select: { createdAt: true },
    orderBy: { createdAt: "desc" },
  });

  if (!recentAttack) return;
  const unlockAt =
    recentAttack.createdAt.getTime() +
    ARENA_Z_CONFIG.pvpExitLockMinutes * 60_000;
  const remaining = Math.max(1, Math.ceil((unlockAt - Date.now()) / 1000));
  const min = Math.floor(remaining / 60);
  const sec = remaining % 60;
  throw new Error(
    `Esta equipe atacou outro jogador recentemente. Aguarde ${min}:${sec.toString().padStart(2, "0")} para abandonar ou coletar recompensas.`,
  );
}

export async function createArenaTeam(
  playerId: string,
  name: string,
  mascotIds: string[],
  roomLevel: ArenaRoom | typeof TRAINING_ABILITY_ROOM = 100,
  combatRoles?: Record<string, string>,
  isTraining = false,
) {
  if (mascotIds.length > 6) throw new Error("Máximo de 6 mascotes por equipe.");
  if (!isTraining && !ARENA_ROOMS.includes(roomLevel as ArenaRoom))
    throw new Error("Sala inválida.");

  const mascots = await validateArenaMascots(playerId, mascotIds);

  for (const mascot of mascots) {
    const requested = combatRoles?.[mascot.id];
    const role = requested ? normalizeCombatRole(requested) : defaultCombatRoleFor(mascot, mascot.stanceUnlocks.map((unlock) => unlock.stanceKey));
    if (isTrainingStance(role) && !mascot.stanceUnlocks.some((unlock) => unlock.stanceKey === role)) {
      throw new Error(`${mascot.nickname ?? getPokemonName(mascot.pokemonId)} ainda não desbloqueou a postura ${getCombatRoleLabel(role)}.`);
    }
  }

  // Valida nível apenas para salas normais (treino não tem teto de nível)
  if (!isTraining) {
    for (const m of mascots) {
      if (m.level > roomLevel) {
        throw new Error(
          `${m.nickname ?? getPokemonName(m.pokemonId)} (nível ${m.level}) está acima do máximo da sala (nível ${roomLevel}).`,
        );
      }
    }
  }

  // Limite de 3 equipes simultâneas por jogador (treinamento conta no mesmo limite)
  const activeCount = await prisma.arenaTeam.count({
    where: { playerId, status: "ACTIVE" },
  });
  if (activeCount >= ARENA_MAX_TEAMS) {
    throw new Error(
      `Você já tem ${ARENA_MAX_TEAMS} equipes ativas na Arena. Retire uma antes de criar uma nova.`,
    );
  }

  // Nome padrão: "Time do [primeiro pokemon] de [player]"
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: { displayName: true },
  });
  const firstName = mascots[0].nickname ?? getPokemonName(mascots[0].pokemonId);
  const teamName =
    name.trim() ||
    `Time do ${firstName} de ${player?.displayName ?? "Jogador"}`;

  // Bloqueia mascotes em cooldown pós-retirada (10 min)
  await checkRetireCooldown(mascots.map((m) => m.id));

  // Bloqueia mascotes que já estão em outra equipe ativa
  const alreadyInTeam = await prisma.arenaTeamMember.findMany({
    where: {
      mascotId: { in: mascots.map((m) => m.id) },
      team: { status: "ACTIVE" },
    },
    include: { team: { select: { name: true } } },
  });
  if (alreadyInTeam.length > 0) {
    const names = alreadyInTeam.map(
      (m) =>
        `Mascote (${m.mascotId.slice(-4)}) já está na equipe "${m.team.name}"`,
    );
    throw new Error(names[0]);
  }

  return prisma.$transaction(
    async (tx) => {
      const activeLinks = await tx.arenaTeamMember.findMany({
        where: {
          mascotId: { in: mascots.map((m) => m.id) },
          team: { status: "ACTIVE" },
        },
        include: { team: { select: { name: true } } },
      });
      if (activeLinks.length > 0) {
        throw new Error(
          `Mascote ja esta na equipe "${activeLinks[0].team.name}". Atualize a pagina e tente novamente.`,
        );
      }

      // Reconfirma limite 3 dentro da transação
      const activeNow = await tx.arenaTeam.count({
        where: { playerId, status: "ACTIVE" },
      });
      if (activeNow >= ARENA_MAX_TEAMS)
        throw new Error("Limite de equipes atingido.");

      const lockedMascots = await tx.mascot.updateMany({
        where: {
          id: { in: mascots.map((m) => m.id) },
          playerId,
          arenaState: { in: ["FREE", "RESTING"] },
          arenaTeamMembers: { none: { team: { status: "ACTIVE" } } },
          OR: [{ routine: null }, { routine: { status: { not: "ACTIVE" } } }],
        },
        // Não mexe em isEquipped/isFavorite: o mascote equipado (ou favorito)
        // continua com o status ao entrar na equipe. Antes ele era desequipado,
        // perdia 50% de EXP (regra do banco) e bagunçava a ordem dos favoritos.
        data: {
          arenaState: "ARENA",
          restingUntil: null,
          injuredAt: null,
        },
      });
      if (lockedMascots.count !== mascots.length) {
        throw new Error(
          "Um mascote deixou de estar disponivel. Atualize a pagina e tente novamente.",
        );
      }

      const team = await tx.arenaTeam.create({
        data: {
          playerId,
          name: teamName,
          roomLevel: isTraining ? (roomLevel === TRAINING_ABILITY_ROOM ? TRAINING_ABILITY_ROOM : 0) : roomLevel,
          isTraining,
          members: {
            create: mascots.map((m, index) => ({
              mascotId: m.id,
              slot: index + 1,
              combatRole: combatRoles?.[m.id]
                ? normalizeCombatRole(combatRoles[m.id])
                : defaultCombatRoleFor(m, m.stanceUnlocks.map((unlock) => unlock.stanceKey)),
            })),
          },
        },
      });
      return team;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function addMascotToArenaTeam(
  playerId: string,
  teamId: string,
  mascotId: string,
) {
  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    include: { members: { orderBy: { slot: "asc" } } },
  });
  if (!team || team.playerId !== playerId)
    throw new Error("Equipe nao encontrada.");
  if (team.status !== "ACTIVE")
    throw new Error("Apenas equipes ativas podem receber mascotes.");
  if (team.members.length >= 6) throw new Error("A equipe ja tem 6 mascotes.");

  // Bloqueia mascote em cooldown pós-retirada
  await checkRetireCooldown([mascotId]);

  const [mascot] = await validateArenaMascots(playerId, [mascotId]);

  // Respeita o limite de nível da sala (treino não tem teto)
  if (!team.isTraining && mascot.level > (team.roomLevel ?? 999)) {
    throw new Error(
      `${mascot.nickname ?? getPokemonName(mascot.pokemonId)} (nível ${mascot.level}) está acima do limite desta sala (nível ${team.roomLevel}). Escolha um mascote dentro do limite.`,
    );
  }
  const usedSlots = new Set(team.members.map((member) => member.slot));
  const slot = [1, 2, 3, 4, 5, 6].find(
    (candidate) => !usedSlots.has(candidate),
  );
  if (!slot) throw new Error("Sem slot livre na equipe.");

  return prisma.$transaction(
    async (tx) => {
      const activeLink = await tx.arenaTeamMember.findFirst({
        where: { mascotId: mascot.id, team: { status: "ACTIVE" } },
        include: { team: { select: { name: true } } },
      });
      if (activeLink)
        throw new Error(
          `Mascote ja esta na equipe "${activeLink.team.name}". Atualize a pagina e tente novamente.`,
        );

      const locked = await tx.mascot.updateMany({
        where: {
          id: mascot.id,
          playerId,
          arenaState: { in: ["FREE", "RESTING"] },
          arenaTeamMembers: { none: { team: { status: "ACTIVE" } } },
          OR: [{ routine: null }, { routine: { status: { not: "ACTIVE" } } }],
        },
        // Mantém isEquipped/isFavorite (ver createArenaTeam).
        data: {
          arenaState: "ARENA",
          restingUntil: null,
          injuredAt: null,
        },
      });
      if (locked.count !== 1)
        throw new Error(
          "Mascote deixou de estar disponivel. Atualize a pagina e tente novamente.",
        );

      const member = await tx.arenaTeamMember.create({
        data: {
          teamId,
          mascotId: mascot.id,
          slot,
          combatRole: defaultCombatRoleFor(mascot, mascot.stanceUnlocks.map((unlock) => unlock.stanceKey)),
        },
      });
      return member;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function setArenaTeamMemberCombatRole(
  playerId: string,
  teamId: string,
  mascotId: string,
  combatRole: string,
) {
  const role = normalizeCombatRole(combatRole);
  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    select: { playerId: true, status: true },
  });
  if (!team || team.playerId !== playerId)
    throw new Error("Equipe nao encontrada.");
  if (team.status !== "ACTIVE")
    throw new Error("Apenas equipes ativas podem alterar postura.");
  if (isTrainingStance(role)) {
    const unlocked = await prisma.mascotStanceUnlock.findFirst({ where: { mascotId, stanceKey: role } });
    if (!unlocked) throw new Error("Esta postura ainda está bloqueada para este mascote.");
  }

  const updated = await prisma.arenaTeamMember.updateMany({
    where: { teamId, mascotId },
    data: { combatRole: role },
  });
  if (updated.count === 0)
    throw new Error("Mascote nao encontrado nesta equipe.");
}

/**
 * Abandona ou remove uma equipe. Equipes ativas do próprio jogador são
 * encerradas sem recompensa e preservadas como RETIRED para evitar que o
 * histórico de batalhas bloqueie/falhe durante a exclusão. Admin e equipes já
 * encerradas continuam podendo ser apagados definitivamente.
 */
export async function deleteArenaTeam(
  playerId: string,
  teamId: string,
  isAdmin = false,
) {
  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    include: {
      members: true,
      player: { include: { user: { select: { role: true } } } },
    },
  });
  if (!team) throw new Error("Equipe nao encontrada.");
  if (!isAdmin && team.playerId !== playerId) throw new Error("Sem permissao.");
  if (!isAdmin && team.status === "ACTIVE") await assertPvpExitUnlocked(teamId);

  await prisma.$transaction(async (tx) => {
    // Libera todos os mascotes (feridos permanecem feridos, apenas sai do ARENA)
    // Abandono sem recompensas → sem cooldown de re-entrada
    await tx.mascot.updateMany({
      where: {
        id: { in: team.members.map((m) => m.mascotId) },
        arenaState: { not: "INJURED" },
      },
      data: { arenaState: "FREE", restingUntil: null },
    });

    if (!isAdmin && team.status === "ACTIVE") {
      // Abandono NÃO credita o cofre e NÃO define retiredAt (sem penalidade de
      // retirada). O registro encerrado mantém referências históricas estáveis.
      await tx.arenaTeam.update({
        where: { id: teamId },
        data: {
          status: "RETIRED",
          vaultCoins: 0,
          vaultExp: 0,
          vaultFood: 0,
          vaultSweet: 0,
          pendingBotJson: Prisma.DbNull,
          pendingBotDifficulty: null,
          retiredAt: null,
        },
      });
    } else {
      // Equipes já encerradas e remoções administrativas são definitivas.
      await tx.arenaTeam.delete({ where: { id: teamId } });
    }
  });
}

/** Admin: remove TODOS os registros de arena (batalhas, times) de contas admin. */
export async function purgeAdminArenaData(): Promise<{
  teams: number;
  battles: number;
}> {
  const adminPlayers = await prisma.player.findMany({
    where: { user: { role: { in: ["ADMIN", "SUPER_ADMIN"] } } },
    select: { id: true },
  });
  const adminIds = adminPlayers.map((p) => p.id);
  if (adminIds.length === 0) return { teams: 0, battles: 0 };

  // Remove batalhas envolvendo admins
  const deletedBattles = await prisma.arenaBattle.deleteMany({
    where: {
      OR: [
        { attackerPlayerId: { in: adminIds } },
        { defenderPlayerId: { in: adminIds } },
      ],
    },
  });

  // Remove equipes de admins (libera mascotes antes via transação)
  const adminTeams = await prisma.arenaTeam.findMany({
    where: { playerId: { in: adminIds } },
    include: { members: true },
  });
  let teamsRemoved = 0;
  for (const team of adminTeams) {
    await prisma.mascot.updateMany({
      where: { id: { in: team.members.map((m) => m.mascotId) } },
      data: { arenaState: "FREE", restingUntil: null },
    });
    await prisma.arenaTeam.delete({ where: { id: team.id } });
    teamsRemoved++;
  }

  return { teams: teamsRemoved, battles: deletedBattles.count };
}

/** Admin: lista todas as equipes (de qualquer jogador) para o painel de remoção. */
export async function listAllArenaTeamsForAdmin() {
  const teams = await prisma.arenaTeam.findMany({
    where: { status: { in: ["ACTIVE", "DEFEATED"] } },
    select: {
      id: true,
      name: true,
      status: true,
      roomLevel: true,
      isTraining: true,
      vaultCoins: true,
      enteredAt: true,
      player: { select: { displayName: true } },
      _count: { select: { members: true } },
    },
    orderBy: [
      { isTraining: "asc" },
      { roomLevel: "asc" },
      { enteredAt: "asc" },
    ],
    take: 500,
  });
  return teams.map((t) => ({
    id: t.id,
    name: t.name,
    status: t.status,
    roomLevel: t.roomLevel,
    isTraining: t.isTraining,
    vaultCoins: t.vaultCoins,
    playerName: t.player.displayName,
    memberCount: t._count.members,
  }));
}

/** Admin: remove TODAS as equipes da arena (qualquer jogador), liberando mascotes.
 *  Não credita cofres — é uma limpeza administrativa. */
export async function deleteAllArenaTeams(): Promise<{ teams: number }> {
  const teams = await prisma.arenaTeam.findMany({
    where: { status: { in: ["ACTIVE", "DEFEATED"] } },
    include: { members: { select: { mascotId: true } } },
  });
  let removed = 0;
  // Processa em lotes para não estourar uma única transação
  const BATCH = 20;
  for (let i = 0; i < teams.length; i += BATCH) {
    const batch = teams.slice(i, i + BATCH);
    await prisma.$transaction(async (tx) => {
      for (const team of batch) {
        await tx.mascot.updateMany({
          where: {
            id: { in: team.members.map((m) => m.mascotId) },
            arenaState: { not: "INJURED" },
          },
          data: { arenaState: "FREE", restingUntil: null },
        });
        await tx.arenaTeam.delete({ where: { id: team.id } });
        removed++;
      }
    });
  }
  return { teams: removed };
}

export async function retireArenaTeam(playerId: string, teamId: string) {
  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    include: {
      members: true,
      player: { select: { casualMode: true } },
    },
  });
  if (!team || team.playerId !== playerId)
    throw new Error("Equipe nao encontrada.");
  if (!["ACTIVE", "DEFEATED"].includes(team.status))
    throw new Error("Equipe ja retirada.");

  // Equipes de treinamento: sem vault, sem EXP, sem checks de PvP — apenas libera os mascotes
  if (team.isTraining) {
    await prisma.$transaction(async (tx) => {
      await tx.mascot.updateMany({
        where: {
          id: { in: team.members.map((m) => m.mascotId) },
          arenaState: { not: "INJURED" },
        },
        data: { arenaState: "FREE", restingUntil: null },
      });
      await tx.arenaTeam.update({
        where: { id: team.id },
        data: {
          status: "RETIRED",
          vaultCoins: 0,
          vaultExp: 0,
          vaultFood: 0,
          vaultSweet: 0,
        },
      });
    });
    return {
      coins: 0,
      exp: 0,
      food: 0,
      sweet: 0,
      effectiveMult: 1,
      pveCapReached: false,
      pveCoinsCapped: 0,
      pveCoinsBeyondCap: 0,
      hadPenalty: false,
    };
  }

  if (team.status === "ACTIVE") await assertPvpExitUnlocked(teamId);

  // Bloqueia saída se há ataque PvP não visto — defensor precisa visualizar primeiro
  const unseenPvp = await getUnseenPvpAttack(teamId);
  if (unseenPvp) {
    throw Object.assign(
      new Error(
        `Voce foi atacado por ${unseenPvp.attackerName} antes de sair. Visualize o combate e tente novamente.`,
      ),
      { unseenPvp },
    );
  }

  // Aplica renda passiva antes de calcular o cofre final (re-lê após atualização)
  await applyPassiveIncome(teamId).catch(() => null);
  const refreshed = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    include: { members: true },
  });
  if (refreshed) {
    team.vaultCoins = refreshed.vaultCoins;
    team.vaultPvpCoins = refreshed.vaultPvpCoins;
    team.vaultExp = refreshed.vaultExp;
    team.vaultFood = refreshed.vaultFood;
    team.vaultSweet = refreshed.vaultSweet;
  }

  // Multiplicador por tempo na Arena
  const mult = getTeamTimeMultiplier(team.enteredAt);
  // Penalidade PvP: se retirou dentro de 2h da última batalha
  const lastBattleAt = team.lastBattleAt ? new Date(team.lastBattleAt) : null;
  const hadRecentBattle = lastBattleAt
    ? Date.now() - lastBattleAt.getTime() <
      ARENA_Z_CONFIG.pvpQuickExitPenaltyHours * 3_600_000
    : false;

  // Todas as equipes são BOTH — multiplicador de tempo aplica apenas à renda passiva PvP estimada
  const hoursActive =
    (Date.now() - new Date(team.enteredAt).getTime()) / 3_600_000;
  const cappedHours = Math.min(hoursActive, PASSIVE_MAX_HOURS);
  const memberCount = team.members.length;
  const estimatedPvpCoins = Math.floor(
    cappedHours * memberCount * PASSIVE_COINS_PER_MASCOT_PER_H,
  );
  const estimatedPvpExp = Math.floor(
    cappedHours * memberCount * PASSIVE_EXP_PER_MASCOT_PER_H,
  );
  // Roubo/defesa PvP: fora do limite diário PvE e sem multiplicador de tempo
  const stolenCoins = Math.min(team.vaultCoins, team.vaultPvpCoins ?? 0);
  const pvpCoins = Math.min(team.vaultCoins - stolenCoins, estimatedPvpCoins);
  const pvpExp = Math.min(team.vaultExp, estimatedPvpExp);
  const pveCoins = Math.max(0, team.vaultCoins - stolenCoins - pvpCoins);
  const pveExp = Math.max(0, team.vaultExp - pvpExp);
  const pvpPart = applyMultiplierToVault(
    { coins: pvpCoins, exp: pvpExp, food: 0, sweet: 0 },
    mult,
    hadRecentBattle,
  );

  // Cap diário PvE: calcula quanto do PvE pode ser creditado hoje
  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: {
      arenaPveCoinsDate: true,
      arenaPveCoinsEarned: true,
      displayName: true,
    },
  });
  const todayBRT = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
  });
  const earnedToday =
    player?.arenaPveCoinsDate === todayBRT
      ? (player.arenaPveCoinsEarned ?? 0)
      : 0;
  const pveDailyCoinsCap = await getActiveArenaDailyZcLimit();
  const pveAvailable = Math.max(0, pveDailyCoinsCap - earnedToday);
  const pveCoinsCapped = Math.min(pveCoins, pveAvailable);

  const vaultFinal = {
    coins: team.player.casualMode ? 0 : pveCoinsCapped + pvpPart.coins + stolenCoins,
    exp: team.player.casualMode ? 0 : pveExp + pvpPart.exp,
    food: team.vaultFood,
    sweet: team.vaultSweet,
    effectiveMult: pvpPart.effectiveMult,
    pveCapReached: pveCoins > 0 && pveCoinsCapped < pveCoins,
    pveCoinsCapped,
    pveCoinsBeyondCap: pveCoins - pveCoinsCapped,
  };
  const expMascotIds = await getArenaExpMascotIds(
    team.id,
    playerId,
    team.enteredAt,
  );
  if (vaultFinal.exp > 0 && expMascotIds.length === 0) {
    throw new Error(
      "Nao foi possivel identificar quais mascotes devem receber a EXP do cofre. A equipe nao foi retirada.",
    );
  }

  await prisma.$transaction(async (tx) => {
    if (vaultFinal.coins > 0) {
      await creditCoins(tx, {
        playerId,
        type: "BET_WON",
        amount: vaultFinal.coins,
        description: `Cofre Arena Z (×${vaultFinal.effectiveMult.toFixed(1)}): ${vaultFinal.coins} ZC`,
      });
    }
    if (vaultFinal.food > 0) {
      await tx.mascotFoodItem.upsert({
        where: { playerId_type: { playerId, type: "FOOD" } },
        update: { quantity: { increment: vaultFinal.food } },
        create: { playerId, type: "FOOD", quantity: vaultFinal.food },
      });
    }
    if (vaultFinal.sweet > 0) {
      await tx.mascotFoodItem.upsert({
        where: { playerId_type: { playerId, type: "SWEET" } },
        update: { quantity: { increment: vaultFinal.sweet } },
        create: { playerId, type: "SWEET", quantity: vaultFinal.sweet },
      });
    }
    // Cooldown de re-entrada só se cofre tinha ≥ 1 ZC resgatado (retiredAt marca isso)
    const hadCoins = team.vaultCoins > 0;
    const entryCooldownUntil = hadCoins
      ? new Date(Date.now() + RETIRE_COOLDOWN_MS)
      : null;
    for (const member of team.members) {
      await tx.mascot.updateMany({
        where: { id: member.mascotId, arenaState: { not: "INJURED" } },
        data: { arenaState: "FREE", restingUntil: entryCooldownUntil },
      });
    }
    // Atualiza contador PvE diário do jogador
    if (pveCoinsCapped > 0) {
      await tx.player.update({
        where: { id: playerId },
        data: {
          arenaPveCoinsDate: todayBRT,
          arenaPveCoinsEarned: earnedToday + pveCoinsCapped,
        },
      });
    }
    await tx.arenaTeam.update({
      where: { id: team.id },
      data: {
        status: "RETIRED",
        vaultCoins: 0,
        vaultPvpCoins: 0,
        vaultExp: 0,
        vaultFood: 0,
        vaultSweet: 0,
        retiredAt: hadCoins ? new Date() : null,
      },
    });
  });

  await distributeArenaExp(expMascotIds, vaultFinal.exp);
  if ((vaultFinal.coins > 0 || vaultFinal.exp > 0) && player?.displayName) {
    await publishLeagueTicker({
      type: "ARENA_VAULT_COLLECTED",
      message: `${player.displayName} coletou ${vaultFinal.coins.toLocaleString("pt-BR")} ZC e ${vaultFinal.exp.toLocaleString("pt-BR")} EXP na Sala ${team.roomLevel ?? "Livre"} da Arena Z!`,
      href: "/arena-z",
      priority: 2,
      ttlHours: 5,
      sampleRate: 0.3,
    });
  }

  return { ...vaultFinal, hadPenalty: hadRecentBattle };
}

export async function syncDefeatedArenaTeams(playerId: string) {
  const teams = await prisma.arenaTeam.findMany({
    where: { playerId, status: "ACTIVE" },
    include: {
      members: {
        include: {
          mascot: {
            select: {
              id: true,
              playerId: true,
              pokemonId: true,
              nickname: true,
              level: true,
              statForce: true,
              statAgility: true,
              statInstinct: true,
              statVitality: true,
              statCharisma: true,
              happiness: true,
              arenaState: true,
              restingUntil: true,
            },
          },
        },
      },
    },
  });

  const activeMascotIds = new Set(
    teams.flatMap((team) => team.members.map((member) => member.mascotId)),
  );
  const updated = {
    teams: 0,
    deletedEmptyTeams: 0,
    releasedOrphans: 0,
    removedInvalidMembers: 0,
  };

  await prisma.$transaction(async (tx) => {
    for (const team of teams) {
      const invalidMembers = team.members.filter(
        (member) =>
          member.mascot.arenaState === "INJURED" ||
          member.mascot.arenaState === "RESTING" ||
          !!member.mascot.restingUntil,
      );
      const survivors = team.members.filter(
        (member) => !invalidMembers.some((invalid) => invalid.id === member.id),
      );

      if (invalidMembers.length > 0) {
        await tx.arenaTeamMember.deleteMany({
          where: { id: { in: invalidMembers.map((member) => member.id) } },
        });
        updated.removedInvalidMembers += invalidMembers.length;
      }

      const legacyResting = survivors.filter(
        (member) =>
          member.mascot.restingUntil || member.mascot.arenaState === "RESTING",
      );
      if (legacyResting.length > 0) {
        await tx.mascot.updateMany({
          where: {
            id: { in: legacyResting.map((member) => member.mascotId) },
            arenaState: { not: "INJURED" },
          },
          data: { arenaState: "ARENA", restingUntil: null },
        });
      }

      if (survivors.length === 0) {
        await tx.arenaTeam.delete({ where: { id: team.id } });
        updated.deletedEmptyTeams++;
      }
    }

    const orphans = await tx.mascot.updateMany({
      where: {
        playerId,
        arenaState: "ARENA",
        id:
          activeMascotIds.size > 0
            ? { notIn: [...activeMascotIds] }
            : undefined,
        arenaTeamMembers: { none: { team: { status: "ACTIVE" } } },
      },
      data: { arenaState: "FREE", restingUntil: null, injuredAt: null },
    });
    updated.releasedOrphans = orphans.count;
  });

  updated.teams = teams.length;
  return updated;
}

/**
 * Verifica se a equipe foi atacada por PvP e o defensor ainda não "viu" o combate.
 * Retorna o ID da batalha bloqueante ou null se está livre para agir.
 */
export async function getUnseenPvpAttack(teamId: string): Promise<{
  battleId: string;
  attackerName: string;
  happenedAt: Date;
} | null> {
  try {
    const battle = await prisma.arenaBattle.findFirst({
      where: { defenseTeamId: teamId, type: "PVP", seenByDefender: false },
      orderBy: { createdAt: "desc" },
      include: {
        attackerPlayer: { select: { displayName: true, ptcglNick: true } },
      },
    });
    if (!battle) return null;
    // O aviso é entregue uma única vez: ao devolvê-lo o ataque já conta como visto, assim
    // fechar/atualizar a página sem abrir o replay não trava a equipe para sempre.
    await markPvpDefenseSeenForTeam(teamId);
    return {
      battleId: battle.id,
      attackerName:
        battle.attackerPlayer?.displayName ??
        battle.attackerPlayer?.ptcglNick ??
        "outro jogador",
      happenedAt: battle.createdAt,
    };
  } catch {
    // Coluna seenByDefender pode não existir se a migration ainda não foi rodada; trata como nenhum ataque pendente
    return null;
  }
}

/** Marca todos os ataques PvP desta equipe como vistos pelo defensor */
export async function markPvpDefenseSeenForTeam(teamId: string): Promise<void> {
  try {
    await prisma.arenaBattle.updateMany({
      where: { defenseTeamId: teamId, type: "PVP", seenByDefender: false },
      data: { seenByDefender: true },
    });
  } catch {
    // Silencioso — migration pode ainda não ter sido aplicada
  }
}

export async function runBotBattle(
  playerId: string,
  teamId: string,
  difficulty: ArenaDifficulty = "normal",
) {
  await syncDefeatedArenaTeams(playerId).catch(() => null);

  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    include: {
      members: {
        include: {
          mascot: {
            select: {
              id: true,
              playerId: true,
              pokemonId: true,
              nickname: true,
              level: true,
              statForce: true,
              statAgility: true,
              statInstinct: true,
              statVitality: true,
              statCharisma: true,
              happiness: true,
              arenaState: true,
              restingUntil: true,
              abilityChoice: true,
              abilityTypeChoice: true,
              hiddenAbilityUnlocked: true,
            },
          },
        },
        orderBy: { slot: "asc" },
      },
      player: { select: { displayName: true } },
    },
  });
  if (!team || team.playerId !== playerId)
    throw new Error("Equipe nao encontrada.");
  if (team.status !== "ACTIVE") throw new Error("Equipe nao esta ativa.");
  if (team.members.length === 0) throw new Error("Equipe vazia.");

  // Admin: força debug mode automaticamente (sem cooldown, sem efeito no ranking/loot)
  const ownerUser = await prisma.player.findUnique({
    where: { id: playerId },
    include: { user: { select: { role: true } } },
  });
  const isAdminPlayer = ["ADMIN", "SUPER_ADMIN"].includes(
    ownerUser?.user.role ?? "",
  );
  const isCasualPlayer = ownerUser?.casualMode ?? false;
  if (isAdminPlayer) {
    // Debug mode automático para admin: roda combate sem persistir resultado real
    const attackers = team.members.map((m) =>
      toArenaMascot({ ...m.mascot, combatRole: m.combatRole }),
    );
    const bot = buildBotOpponent(attackers, difficulty);
    const adminPlan = arenaAbilityPlan(team, true);
    const combat = runArenaCombat(attackers, bot.defenders, adminPlan ? { abilities: adminPlan.lineup } : undefined);
    const won = combat.result === "ATTACKER_WIN";
    const diff = DIFFICULTY_CONFIG[difficulty];
    const fakeReward: ArenaLootFull = won
      ? {
          coins: Math.round(rand(5, 30) * diff.rewardMult * PVE_REWARD_MULT),
          exp: Math.round(rand(10, 50) * diff.rewardMult * PVE_REWARD_MULT),
          food: 0,
          sweet: 0,
        }
      : { coins: 0, exp: 0, food: 0, sweet: 0 };
    const allMascotsAdmin = new Map(
      [...attackers, ...bot.defenders].map((m) => [m.id, m]),
    );
    return {
      won,
      result: combat.result,
      botName: bot.botName,
      reward: fakeReward,
      rounds: combat.rounds,
      difficulty,
      difficultyLabel: diff.label,
      teamDefeated: false,
      preservedLoot: null,
      burnedLoot: null,
      stolenByBotLoot: null,
      injuredMascotIds: [],
      injuredMascots: [],
      playerMascots: attackers.map((m) => ({
        id: m.id,
        pokemonId: m.pokemonId,
        name: m.name,
        level: m.level,
        maxHp: m.hp,
      })),
      botMascots: bot.defenders.map((m) => ({
        id: m.id,
        pokemonId: m.pokemonId,
        name: m.name,
        level: m.level,
        maxHp: m.hp,
        type: getPokemonElement(m.pokemonId),
      })),
      highlights: combat.log
        .filter((t) => t.action === "ATTACK")
        .sort((a, b) => b.damage - a.damage)
        .slice(0, 3)
        .map((t) => ({
          turn: t.turn,
          actorName: t.actorName,
          targetName: t.targetName,
          damage: t.damage,
          advantageApplied: t.advantageApplied,
        })),
      battleAnimation: combat.log
        .filter(
          (t) =>
            t.action === "ATTACK" ||
            t.action === "DEFEND" ||
            t.action === "HEAL",
        )
        .map((t) => ({
          turn: t.turn,
          action: t.action,
          attackerId: t.actorId,
          attackerName: t.actorName,
          attackerPokemonId: allMascotsAdmin.get(t.actorId)?.pokemonId ?? 0,
          defenderId: t.targetId,
          defenderName: t.targetName,
          defenderPokemonId: allMascotsAdmin.get(t.targetId)?.pokemonId ?? 0,
          damage: t.damage,
          advantageApplied: t.advantageApplied,
          actorRole: t.actorRole,
          targetRole: t.targetRole,
          effect: t.effect,
          isPlayerAttacker: t.actorOwnerId !== null,
        })),
      debugMode: true,
    };
  }

  // Equipe de treino: combate em memória apenas (sem recompensas, lesões, ranking ou cooldown)
  if (team.isTraining) {
    const attackers = team.members.map((m) =>
      toArenaMascot({ ...m.mascot, combatRole: m.combatRole }),
    );
    const bot = buildBotOpponent(attackers, difficulty);
    const abilityPlan = arenaAbilityPlan(team);
    const combat = runArenaCombat(
      attackers,
      bot.defenders,
      abilityPlan ? { abilities: abilityPlan.lineup } : undefined,
    );
    const won = combat.result === "ATTACKER_WIN";
    const allMascots = new Map(
      [...attackers, ...bot.defenders].map((m) => [m.id, m]),
    );
    return {
      won,
      result: combat.result,
      botName: bot.botName,
      reward: { coins: 0, exp: 0, food: 0, sweet: 0 },
      rounds: combat.rounds,
      difficulty,
      difficultyLabel: DIFFICULTY_CONFIG[difficulty].label,
      teamDefeated: false,
      preservedLoot: null,
      burnedLoot: null,
      stolenByBotLoot: null,
      injuredMascotIds: [],
      injuredMascots: [],
      playerMascots: attackers.map((m, i) => ({
        id: m.id,
        pokemonId: m.pokemonId,
        name: m.name,
        level: m.level,
        maxHp: m.hp,
        slot: i + 1,
        ability: abilityPlan?.states[m.id] ?? null,
      })),
      botMascots: bot.defenders.map((m) => ({
        id: m.id,
        pokemonId: m.pokemonId,
        name: m.name,
        level: m.level,
        maxHp: m.hp,
        type: getPokemonElement(m.pokemonId),
      })),
      highlights: combat.log
        .filter((t) => t.action === "ATTACK")
        .sort((a, b) => b.damage - a.damage)
        .slice(0, 3)
        .map((t) => ({
          turn: t.turn,
          actorName: t.actorName,
          targetName: t.targetName,
          damage: t.damage,
          advantageApplied: t.advantageApplied,
        })),
      battleAnimation: combat.log
        .filter(
          (t) =>
            t.action === "ATTACK" ||
            t.action === "DEFEND" ||
            t.action === "HEAL" ||
            t.action === "ABILITY",
        )
        .map((t) => ({
          turn: t.turn,
          action: t.action,
          attackerId: t.actorId,
          attackerName: t.actorName,
          attackerPokemonId: allMascots.get(t.actorId)?.pokemonId ?? 0,
          defenderId: t.targetId,
          defenderName: t.targetName,
          defenderPokemonId: allMascots.get(t.targetId)?.pokemonId ?? 0,
          damage: t.damage,
          advantageApplied: t.advantageApplied,
          actorRole: t.actorRole,
          targetRole: t.targetRole,
          effect: t.effect,
          hpAfter: t.targetHpAfter,
          debuffEvents: t.debuffEvents,
          isPlayerAttacker: t.actorOwnerId !== null,
        })),
      debugMode: true,
    };
  }

  // Se esta equipe foi atacada por PvP e o defensor ainda não viu — bloqueia o PvE
  const unseenPvp = await getUnseenPvpAttack(teamId);
  if (unseenPvp) {
    throw Object.assign(
      new Error(
        `Voce foi atacado por ${unseenPvp.attackerName} antes de iniciar PvE. Veja o resultado do combate e tente novamente.`,
      ),
      { blockedByUnseenPvp: true, unseenPvp },
    );
  }

  assertTeamReady(team);

  // Aplica renda passiva acumulada antes da batalha
  await applyPassiveIncome(teamId).catch(() => null);

  // Cooldown PvE separado por equipe (usa lastPveBattleAt)
  if (team.lastPveBattleAt) {
    const elapsed = Date.now() - new Date(team.lastPveBattleAt).getTime();
    const cooldownMs = ARENA_Z_CONFIG.botCooldownMinutes * 60_000;
    if (elapsed < cooldownMs) {
      const remaining = Math.ceil((cooldownMs - elapsed) / 1000);
      throw new Error(`Aguarde ${remaining}s antes do proximo combate PvE.`);
    }
  }

  // Cap diário PvE
  const pvePlayerData = await prisma.player.findUnique({
    where: { id: playerId },
    select: { arenaPveCoinsDate: true, arenaPveCoinsEarned: true },
  });
  const pveTodayBRT = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
  });
  const pveEarnedToday =
    pvePlayerData?.arenaPveCoinsDate === pveTodayBRT
      ? (pvePlayerData.arenaPveCoinsEarned ?? 0)
      : 0;
  const pveDailyCoinsCap = await getActiveArenaDailyZcLimit();
  if (pveEarnedToday >= pveDailyCoinsCap) {
    throw new Error(
      `Você atingiu o limite diário de ${pveDailyCoinsCap} ZC PvE. O limite reseta à meia-noite (horário de Brasília).`,
    );
  }

  const teamDebuffPct = getArenaDebuffPct(team.enteredAt);
  let attackers = team.members.map((m) =>
    toArenaMascot({ ...m.mascot, combatRole: m.combatRole }, teamDebuffPct),
  );
  attackers = applyBondModifiersToArenaMascots(
    attackers,
    await getBondCombatModifier(attackers.map((m) => m.id)),
  );

  // Bot determinístico: usa pendingBotJson se disponível
  const useDifficulty =
    (team.pendingBotDifficulty as ArenaDifficulty | null) ?? difficulty;
  const diff = DIFFICULTY_CONFIG[useDifficulty];
  let band: { min: number; max: number };
  let botName: string;
  let defenders: ArenaMascot[];

  if (team.pendingBotJson) {
    // Usa o bot que o jogador viu no preview
    const locked = team.pendingBotJson as {
      botName: string;
      band: { min: number; max: number };
      defenders: ArenaMascot[];
    };
    band = locked.band;
    botName = locked.botName;
    // Corrige também bots travados antes desta regra entrar em vigor.
    defenders = locked.defenders.slice(0, attackers.length);
    if (defenders.length < attackers.length) {
      const rebuilt = buildBotOpponent(attackers, useDifficulty);
      defenders = rebuilt.defenders;
      band = rebuilt.band;
      botName = rebuilt.botName;
    }
  } else {
    const bot = buildBotOpponent(attackers, useDifficulty);
    band = bot.band;
    botName = bot.botName;
    defenders = bot.defenders;
  }

  const pvePlan = arenaAbilityPlan(team);
  const combat = runArenaCombat(attackers, defenders, pvePlan ? { abilities: pvePlan.lineup } : undefined);
  const won = combat.result === "ATTACKER_WIN";
  // Recompensa escalada pela dificuldade
  const baseReward = won
    ? botReward(band.min, band.max, useDifficulty)
    : {
        coins: 0,
        exp: 0,
        food: 0,
        sweet: 0,
        egg: undefined,
        buffItem: undefined,
      };
  const reward: ArenaLootFull = won
    ? {
        coins: isCasualPlayer
          ? 0
          : Math.round(baseReward.coins * diff.rewardMult * PVE_REWARD_MULT),
        exp: isCasualPlayer
          ? 0
          : Math.round(baseReward.exp * diff.rewardMult * PVE_REWARD_MULT),
        food: baseReward.food,
        sweet: baseReward.sweet,
        egg: baseReward.egg,
      }
    : baseReward;
  // Pokémon derrotados em combate ficam feridos independente do resultado
  // (mesmo na vitória, mascotes que caíram ficam indisponíveis para curar e recompor a equipe)
  const defeatedInCombat = combat.defeatedMascotIds;
  const injuryChance = 0.25 * diff.injuryChanceMult;
  const injuredMascotIds =
    defeatedInCombat.length > 0
      ? defeatedInCombat
      : !won && Math.random() < injuryChance
        ? [pick(attackers).id]
        : [];
  const teamDefeated = !won && injuredMascotIds.length >= team.members.length;
  const currentVault: ArenaLoot = {
    coins: isCasualPlayer ? 0 : team.vaultCoins,
    exp: isCasualPlayer ? 0 : team.vaultExp,
    food: team.vaultFood,
    sweet: team.vaultSweet,
  };
  const defeatSplit = teamDefeated ? splitDefeatedLoot(currentVault) : null;
  const defeatPreserved = defeatSplit
    ? remainingLoot(currentVault, defeatSplit.stolen, defeatSplit.burned)
    : null;
  const defeatExpMascotIds = teamDefeated
    ? await getArenaExpMascotIds(team.id, playerId, team.enteredAt)
    : [];

  await prisma.$transaction(async (tx) => {
    const battle = await tx.arenaBattle.create({
      data: {
        type: "BOT",
        result: combat.result,
        attackerPlayerId: playerId,
        attackTeamId: team.id,
        botName,
        levelBandMin: band.min,
        levelBandMax: band.max,
        winnerPlayerId: won ? playerId : null,
        loserPlayerId: won ? null : playerId,
        rounds: combat.rounds,
        turnLog: combat.log as unknown as Prisma.InputJsonValue,
        lootResult: {
          ...(teamDefeated
            ? {
                reward,
                preserved: defeatPreserved,
                burned: defeatSplit?.burned,
                stolenByBot: defeatSplit?.stolen,
                teamDefeated: true,
              }
            : reward),
          replayMascots: [
            ...attackers.map((mascot, i) => ({ mascot, side: "A" as const, slot: i + 1 })),
            ...defenders.map((mascot, i) => ({ mascot, side: "D" as const, slot: i + 1 })),
          ].map(({ mascot, side, slot }) => ({
            id: mascot.id,
            slot, // ordem de ativação das habilidades
            pokemonId: mascot.pokemonId,
            name: mascot.name,
            level: mascot.level,
            ownerId: mascot.ownerId,
            maxHp: mascot.hp,
            // Lado do confronto (A = atacante, D = defensor). Necessário para separar
            // os times num treino "espelho" (self vs self), em que os dois lados têm
            // o mesmo dono e não dá para distinguir só pelo ownerId.
            side,
          })),
        } as unknown as Prisma.InputJsonValue,
        injuredMascotIds: injuredMascotIds as unknown as Prisma.InputJsonValue,
      },
    });
    if (teamDefeated && defeatPreserved) {
      await creditArenaLoot(
        tx,
        playerId,
        defeatPreserved,
        `Cofre restante Arena Z apos K.O. total contra ${botName}`,
        pveDailyCoinsCap,
      );
      await dropArenaGroundSpoils(tx, defeatSplit?.burned, playerId, battle.id);
      // Deleta o time: cascata remove os ArenaTeamMember automaticamente
      await tx.arenaTeam.delete({ where: { id: team.id } });
    } else {
      await tx.arenaTeam.update({
        where: { id: team.id },
        data: {
          vaultCoins: { increment: reward.coins },
          vaultExp: { increment: reward.exp },
          vaultFood: { increment: reward.food },
          vaultSweet: { increment: reward.sweet },
          lastBattleAt: new Date(),
          lastPveBattleAt: new Date(),
          pendingBotJson: Prisma.JsonNull,
          pendingBotDifficulty: null,
        },
      });
    }
    // Entrega ovo diretamente ao inventário (não vai pro cofre)
    if (reward.egg && won) {
      await tx.mascotEgg.create({
        data: { playerId, type: reward.egg, origin: `Arena Z bot ${botName}` },
      });
    }
    // Item buff (Difícil) — vai pro cofre da equipe para poder ser roubado em PvP
    // Guardado como nota no vault via evento; entrega direta ao inventário na retirada
    if (reward.buffItem && won) {
      const shopItem = await tx.shopItem.findFirst({
        where: { type: reward.buffItem as never, active: true },
        select: { id: true },
      });
      if (shopItem) {
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId, itemId: shopItem.id } },
          update: { quantity: { increment: 1 } },
          create: { playerId, itemId: shopItem.id, quantity: 1 },
        });
        await tx.mascotEvent
          .create({
            data: {
              mascotId: team.members[0]?.mascotId ?? "",
              emoji: "🎁",
              description: `Arena Z Difícil: item especial (${reward.buffItem}) adicionado ao inventário!`,
            },
          })
          .catch(() => null);
      }
    }
    // Se o time não foi deletado (teamDefeated já cuida via cascade), remove membros feridos
    if (won) {
      const syncTicketDrop = await maybeDropSyncTicket(
        tx,
        playerId,
        "arena-pve",
      );
      if (syncTicketDrop && team.members[0]?.mascotId) {
        await tx.mascotEvent
          .create({
            data: {
              mascotId: team.members[0].mascotId,
              emoji: "DS",
              description:
                "Encontrou uma metade de ticket do Desafio Sincronizado na Arena Z.",
            },
          })
          .catch(() => null);
      }
    }
    if (!teamDefeated && injuredMascotIds.length > 0) {
      await tx.arenaTeamMember.deleteMany({
        where: { teamId: team.id, mascotId: { in: injuredMascotIds } },
      });
    }
    for (const member of team.members) {
      const injured = injuredMascotIds.includes(member.mascotId);
      // Vitória/derrota segue o resultado da batalha (o time todo venceu ou
      // perdeu), não a lesão individual do mascote.
      await tx.mascot.update({
        where: { id: member.mascotId },
        data: {
          ...(injured
            ? { arenaState: "INJURED", injuredAt: new Date(), isEquipped: false }
            : { arenaState: "ARENA", restingUntil: null }),
          ...(won ? { battleWins: { increment: 1 } } : { battleLosses: { increment: 1 } }),
        },
      });
      await tx.mascotEvent.create({
        data: {
          mascotId: member.mascotId,
          emoji: injured ? "!" : "AZ",
          description: injured
            ? `Saiu ferido da Arena Z contra ${botName}.`
            : `Lutou na Arena Z contra ${botName}${won ? " e acumulou loot no cofre." : "."}`,
        },
      });
    }
  });

  const botDamage = sumLogDamage(combat.log, playerId);
  const botFx = countLogEffects(combat.log, playerId);
  await bumpRecap(playerId, { arenaPveBattles: 1, arenaDamageDealt: botDamage.dealt, arenaDamageTaken: botDamage.taken, buffsApplied: botFx.buffs, debuffsApplied: botFx.debuffs });

  if (!isCasualPlayer && teamDefeated && defeatPreserved)
    await distributeArenaExp(defeatExpMascotIds, defeatPreserved.exp);

  return {
    won,
    result: combat.result,
    botName,
    reward,
    rounds: combat.rounds,
    difficulty,
    difficultyLabel: diff.label,
    teamDefeated,
    preservedLoot: defeatPreserved,
    burnedLoot: defeatSplit?.burned ?? null,
    stolenByBotLoot: defeatSplit?.stolen ?? null,
    injuredMascotIds,
    injuredMascots: team.members
      .filter((member) => injuredMascotIds.includes(member.mascotId))
      .map(
        (member) =>
          member.mascot.nickname ?? getPokemonName(member.mascot.pokemonId),
      ),
    playerMascots: attackers.map((m) => ({
      id: m.id,
      pokemonId: m.pokemonId,
      name: m.name,
      level: m.level,
      maxHp: m.hp,
    })),
    botMascots: defenders.map((m) => ({
      id: m.id,
      pokemonId: m.pokemonId,
      name: m.name,
      level: m.level,
      maxHp: m.hp,
      type: arenaElement(m),
    })),
    highlights: combat.log
      .filter((turn) => turn.action === "ATTACK")
      .sort((a, b) => b.damage - a.damage)
      .slice(0, 3)
      .map((turn) => ({
        turn: turn.turn,
        actorName: turn.actorName,
        targetName: turn.targetName,
        damage: turn.damage,
        advantageApplied: turn.advantageApplied,
      })),
    battleAnimation: (() => {
      const allMascots = new Map(
        [...attackers, ...defenders].map((m) => [m.id, m]),
      );
      return combat.log
        .filter(
          (t) =>
            t.action === "ATTACK" ||
            t.action === "DEFEND" ||
            t.action === "HEAL",
        )
        .map((t) => ({
          turn: t.turn,
          action: t.action,
          attackerId: t.actorId,
          attackerName: t.actorName,
          attackerPokemonId: allMascots.get(t.actorId)?.pokemonId ?? 0,
          defenderId: t.targetId,
          defenderName: t.targetName,
          defenderPokemonId: allMascots.get(t.targetId)?.pokemonId ?? 0,
          damage: t.damage,
          advantageApplied: t.advantageApplied,
          actorRole: t.actorRole,
          targetRole: t.targetRole,
          effect: t.effect,
          isPlayerAttacker: t.actorOwnerId !== null,
        }));
    })(),
  };
}

// ── Bot determinístico: salva o bot antes da batalha ─────────────────────────

export async function lockBotForTeam(
  playerId: string,
  teamId: string,
  difficulty: ArenaDifficulty = "normal",
) {
  const team = await prisma.arenaTeam.findUnique({
    where: { id: teamId },
    include: {
      members: {
        include: {
          mascot: {
            select: {
              id: true,
              playerId: true,
              pokemonId: true,
              nickname: true,
              level: true,
              statForce: true,
              statAgility: true,
              statInstinct: true,
              statVitality: true,
              statCharisma: true,
              happiness: true,
              arenaState: true,
              restingUntil: true,
              preferredCombatRole: true,
              personality: true,
            },
          },
        },
        orderBy: { slot: "asc" },
      },
    },
  });
  if (!team || team.playerId !== playerId)
    throw new Error("Equipe nao encontrada.");
  if (team.status !== "ACTIVE") throw new Error("Equipe nao esta ativa.");

  // Bloqueia lock de bot se há PvP não-visto (mesmo mecanismo de runBotBattle)
  const unseenPvp = await getUnseenPvpAttack(teamId);
  if (unseenPvp) {
    throw Object.assign(
      new Error(
        `Voce foi atacado por ${unseenPvp.attackerName} antes deste combate. Visualize o resultado e tente novamente.`,
      ),
      { blockedByUnseenPvp: true, unseenPvp },
    );
  }

  const attackers = team.members.map((m) =>
    toArenaMascot({ ...m.mascot, combatRole: m.combatRole }),
  );
  const hourSlot = Math.floor(Date.now() / (10 * 60 * 1000));
  const seed =
    parseInt(teamId.replace(/[^0-9]/g, "").slice(-4) || "0") + hourSlot;
  const bot = buildBotOpponent(attackers, difficulty, seed);

  const botJson = {
    botName: bot.botName,
    band: bot.band,
    defenders: bot.defenders,
  };
  await prisma.arenaTeam.update({
    where: { id: teamId },
    data: {
      pendingBotJson:
        botJson as unknown as import("@prisma/client").Prisma.InputJsonValue,
      pendingBotDifficulty: difficulty,
    },
  });
  return {
    trainerName: bot.botName,
    levelBandMin: bot.band.min,
    levelBandMax: bot.band.max,
    difficulty,
    difficultyLabel: DIFFICULTY_CONFIG[difficulty].label,
    mascots: bot.defenders.map((m) => ({
      id: m.id,
      pokemonId: m.pokemonId,
      name: m.name,
      level: m.level,
      type: arenaElement(m),
      force: m.force,
      agility: m.agility,
      vitality: m.vitality,
    })),
  };
}

// ── Ranking público ───────────────────────────────────────────────────────────

async function _getArenaRanking(limit: number) {
  type AggregatedRow = {
    playerId: string;
    name: string;
    wins: bigint;
    losses: bigint;
    draws: bigint;
    stolenCoins: bigint;
    stolenExp: bigint;
  };

  // A agregação acontece no PostgreSQL sobre TODO o histórico elegível. Isso
  // evita tanto a antiga janela móvel de 500 batalhas quanto enviar todos os
  // replays/JSONs ao servidor apenas para contar o ranking.
  const rows = await prisma.$queryRaw<AggregatedRow[]>(Prisma.sql`
    WITH eligible AS (
      SELECT b.*
      FROM "arena_battles" b
      LEFT JOIN "arena_teams" at ON at."id" = b."attackTeamId"
      -- Comparar o enum DIRETO (sem ::text): o cast desabilitava os índices
      -- (status_type / type_createdAt) e forçava seq scan de toda a tabela.
      WHERE b."status" = 'RESOLVED'::"ArenaBattleStatus"
        -- Ranking é só PvP: PvE (BOT), treino e auto-ataque não contam.
        AND b."type" = 'PVP'::"ArenaBattleType"
        AND b."attackerPlayerId" IS DISTINCT FROM b."defenderPlayerId"
        -- Treino não conta (sem vencedor/perdedor, só gerava empates falsos).
        AND COALESCE(at."isTraining", false) = false
        -- Treino antigo cujo time foi apagado não tem vencedor: fora também.
        AND (b."winnerPlayerId" IS NOT NULL OR b."result"::text = 'DRAW')
        AND NOT EXISTS (
          SELECT 1
          FROM "players" ap
          JOIN "users" au ON au."id" = ap."userId"
          WHERE au."role"::text IN ('ADMIN', 'SUPER_ADMIN')
            AND ap."id" IN (b."attackerPlayerId", b."defenderPlayerId")
        )
    ), participant_stats AS (
      SELECT
        b."attackerPlayerId" AS "playerId",
        CASE WHEN b."winnerPlayerId" = b."attackerPlayerId" THEN 1 ELSE 0 END AS wins,
        CASE WHEN b."loserPlayerId" = b."attackerPlayerId" AND b."result"::text <> 'DRAW' THEN 1 ELSE 0 END AS losses,
        CASE WHEN b."result"::text = 'DRAW' THEN 1 ELSE 0 END AS draws,
        CASE WHEN b."winnerPlayerId" = b."attackerPlayerId"
          THEN COALESCE((b."lootResult"->>'coins')::numeric, 0) ELSE 0 END AS coins,
        CASE WHEN b."winnerPlayerId" = b."attackerPlayerId"
          THEN COALESCE((b."lootResult"->>'exp')::numeric, 0) ELSE 0 END AS exp
      FROM eligible b
      WHERE b."attackerPlayerId" IS NOT NULL

      UNION ALL

      SELECT
        b."defenderPlayerId" AS "playerId",
        CASE WHEN b."winnerPlayerId" = b."defenderPlayerId" THEN 1 ELSE 0 END AS wins,
        CASE WHEN b."loserPlayerId" = b."defenderPlayerId" AND b."result"::text <> 'DRAW' THEN 1 ELSE 0 END AS losses,
        CASE WHEN b."result"::text = 'DRAW' THEN 1 ELSE 0 END AS draws,
        CASE WHEN b."winnerPlayerId" = b."defenderPlayerId"
          THEN COALESCE((b."lootResult"->>'coins')::numeric, 0) ELSE 0 END AS coins,
        CASE WHEN b."winnerPlayerId" = b."defenderPlayerId"
          THEN COALESCE((b."lootResult"->>'exp')::numeric, 0) ELSE 0 END AS exp
      FROM eligible b
      WHERE b."defenderPlayerId" IS NOT NULL
    )
    SELECT
      p."id" AS "playerId",
      COALESCE(NULLIF(p."displayName", ''), p."ptcglNick", '?') AS name,
      SUM(s.wins)::bigint AS wins,
      SUM(s.losses)::bigint AS losses,
      SUM(s.draws)::bigint AS draws,
      ROUND(SUM(s.coins))::bigint AS "stolenCoins",
      ROUND(SUM(s.exp))::bigint AS "stolenExp"
    FROM participant_stats s
    JOIN "players" p ON p."id" = s."playerId"
    GROUP BY p."id", p."displayName", p."ptcglNick"
    ORDER BY wins DESC, "stolenCoins" DESC, losses ASC
    LIMIT ${Math.max(1, Math.min(100, limit))}
  `);

  return rows.map((row) => ({
    playerId: row.playerId,
    name: row.name,
    wins: Number(row.wins),
    losses: Number(row.losses),
    draws: Number(row.draws),
    stolenCoins: Number(row.stolenCoins),
    stolenExp: Number(row.stolenExp),
  }));
}

export const getArenaRanking = unstable_cache(
  (limit = 20) => _getArenaRanking(limit),
  ["arena-ranking"],
  { revalidate: 120, tags: ["arena-ranking"] }, // 2 min — ranking muda raramente
);

/** Verifica se as colunas da reformulação Jun/2026 existem — cacheado 5 min */
export const getCachedDbReady = unstable_cache(
  () =>
    prisma.$queryRaw<[{ exists: boolean }]>`
        SELECT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'arena_teams' AND column_name = 'roomLevel'
        ) AS exists
      `
      .then((r) => r[0]?.exists ?? false)
      .catch(() => false),
  ["arena-db-ready"],
  { revalidate: 300, tags: ["arena-db-ready"] },
);

/** Times ACTIVE resumidos para exibição PvP — combate real busca stats completos sob demanda. */
export const getCachedOpponentTeams = unstable_cache(
  () =>
    prisma.arenaTeam.findMany({
      where: { status: "ACTIVE" },
      include: {
        player: { select: { displayName: true, ptcglNick: true, arenaNeutralizedUntil: true } },
        members: {
          include: {
            mascot: {
              select: {
                id: true,
                pokemonId: true,
                nickname: true,
                level: true,
                arenaState: true,
                restingUntil: true,
              },
            },
          },
          orderBy: { slot: "asc" },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
    }),
  ["arena-opponent-teams"],
  { revalidate: 60, tags: ["arena-active-teams"] },
);

// ── Ataque oportunista de rival ───────────────────────────────────────────────

export async function runOpportunisticAttack(
  attackerPlayerId: string,
  targetMascotId: string,
) {
  // Verifica se mascote alvo está ferido e se atacante é rival
  const targetMascot = await prisma.mascot.findUnique({
    where: { id: targetMascotId },
    include: {
      player: { select: { id: true, displayName: true, arenaNeutralizedUntil: true } },
      relationsAsA: { where: { mascotBId: { not: undefined } } },
      relationsAsB: { where: { relationshipScore: { lte: -15 } } },
    },
  });
  if (!targetMascot) throw new Error("Mascote nao encontrado.");
  if (targetMascot.arenaState !== "INJURED")
    throw new Error("Mascote nao esta ferido.");
  if (isNeutralized(targetMascot.player.arenaNeutralizedUntil))
    throw new Error(`Este jogador está protegido pela Zona de Neutralização por mais ${formatProtectionLeft(targetMascot.player.arenaNeutralizedUntil!)}.`);

  // Verifica se o atacante tem um mascote com relação RIVAL com o mascote alvo
  const rivalRelation = await prisma.mascotRelation.findFirst({
    where: {
      relationshipScore: { lte: -15 },
      OR: [
        { mascotA: { playerId: attackerPlayerId }, mascotBId: targetMascotId },
        { mascotB: { playerId: attackerPlayerId }, mascotAId: targetMascotId },
      ],
    },
    select: { id: true },
  });
  if (!rivalRelation)
    throw new Error(
      "Seu time nao tem rivais com este mascote. Apenas rivais podem atacar mascotes feridos.",
    );

  const attackerPlayer = await prisma.player.findUnique({
    where: { id: attackerPlayerId },
    select: {
      displayName: true,
      arenaNeutralizedUntil: true,
      arenaTeams: {
        where: { status: "ACTIVE" },
        orderBy: { updatedAt: "desc" },
        take: 1,
        select: { id: true, name: true },
      },
      mascots: {
        where: { isEquipped: true },
        take: 1,
        select: { id: true, nickname: true, pokemonId: true },
      },
    },
  });
  if (!attackerPlayer) throw new Error("Atacante nao encontrado.");
  if (isNeutralized(attackerPlayer.arenaNeutralizedUntil))
    throw new Error(`Sua Zona de Neutralização está ativa (restam ${formatProtectionLeft(attackerPlayer.arenaNeutralizedUntil!)}): enquanto ela durar você não pode atacar.`);
  const attackerTeam = attackerPlayer.arenaTeams[0];
  if (!attackerTeam)
    throw new Error(
      "Voce precisa ter uma equipe ativa na Arena Z para receber a EXP roubada.",
    );
  const equippedMascot = attackerPlayer.mascots[0];
  if (!equippedMascot)
    throw new Error(
      "Equipe um mascote antes de atacar para que ele receba a EXP roubada.",
    );
  const equippedMascotName =
    equippedMascot.nickname ?? getPokemonName(equippedMascot.pokemonId);

  // Verifica se já atacou este mascote neste período de ferimento
  const recentOpportunistic = await prisma.arenaBattle.findFirst({
    where: {
      type: "OPPORTUNISTIC",
      attackerPlayerId,
      defenderPlayerId: targetMascot.playerId,
      createdAt: { gte: targetMascot.injuredAt ?? new Date(0) },
    },
  });
  if (recentOpportunistic)
    throw new Error("Voce ja atacou este mascote neste periodo de ferimento.");

  // Pequeno roubo: 5-15 EXP + chance de 1 petisco
  // Roubo real: nunca remove mais EXP do que o alvo possui. O valor vai para
  // o cofre da equipe ativa, ficando visivel e sem se perder em um mascote
  // aleatorio do banco.
  const stolenExp = Math.min(rand(5, 15), Math.max(0, targetMascot.exp));
  const stolenFood = Math.random() < 0.3 ? 1 : 0;
  const extraRestMs = rand(15, 45) * 60 * 1000; // 15-45 min a mais de repouso

  await prisma.$transaction(async (tx) => {
    // Registra a batalha oportunista
    await tx.arenaBattle.create({
      data: {
        type: "OPPORTUNISTIC",
        result: "ATTACKER_WIN",
        attackerPlayerId,
        defenderPlayerId: targetMascot.playerId,
        rounds: 1,
        turnLog: [
          {
            turn: 1,
            actorName: `${attackerPlayer.displayName} (oportunista)`,
            damage: stolenExp,
            action: "ATTACK",
          },
        ] as unknown as import("@prisma/client").Prisma.InputJsonValue,
        lootResult: {
          stolen: { exp: stolenExp, food: stolenFood },
          targetMascotId,
          creditedMascotId: equippedMascot.id,
          creditedMascotName: equippedMascotName,
        } as unknown as import("@prisma/client").Prisma.InputJsonValue,
        winnerPlayerId: attackerPlayerId,
        loserPlayerId: targetMascot.playerId,
      },
    });
    // Transfere a EXP do alvo diretamente ao mascote equipado do atacante.
    if (stolenExp > 0) {
      await tx.mascot.update({
        where: { id: targetMascotId },
        data: { exp: { decrement: stolenExp } },
      });
      await tx.mascot.update({
        where: { id: equippedMascot.id },
        data: { exp: { increment: stolenExp } },
      });
    }
    if (stolenFood > 0) {
      await tx.arenaTeam.update({
        where: { id: attackerTeam.id },
        data: { vaultSweet: { increment: stolenFood } },
      });
    }
    // Aumenta tempo de repouso do alvo
    const currentRest = targetMascot.restingUntil ?? new Date();
    const newRest = new Date(
      Math.max(currentRest.getTime(), Date.now()) + extraRestMs,
    );
    await tx.mascot.update({
      where: { id: targetMascotId },
      data: { restingUntil: newRest },
    });
    // Log de evento no mascote ferido
    await tx.mascotEvent.create({
      data: {
        mascotId: targetMascotId,
        emoji: "😈",
        description: `${attackerPlayer.displayName} aproveitou o ferimento e roubou ${stolenExp} EXP${stolenFood > 0 ? " e 1 petisco" : ""}. Repouso aumentado em ${Math.floor(extraRestMs / 60000)} min.`,
      },
    });
  });

  return {
    stolenExp,
    stolenFood,
    extraRestMinutes: Math.floor(extraRestMs / 60000),
    equippedMascotName,
  };
}

// ── Formata turno de combate para exibição legível ────────────────────────────

type PartialTurnLog = {
  turn: number;
  actorName: string;
  targetName?: string;
  damage?: number;
  advantageApplied?: boolean;
  action: string;
  actorOwnerId?: string | null;
  targetOwnerId?: string | null;
};

export function formatTurnLog(log: PartialTurnLog[]): string[] {
  return log.map((turn) => {
    if (turn.action === "DEFEND") {
      return `Turno ${turn.turn}: ${turn.actorName} adotou postura defensiva.`;
    }
    const isBot = turn.actorOwnerId === null || turn.actorOwnerId === undefined;
    const targetIsBot =
      turn.targetOwnerId === null || turn.targetOwnerId === undefined;
    const actorTag = isBot ? " (bot)" : "";
    const targetTag = targetIsBot ? " (bot)" : "";
    const advantage = turn.advantageApplied ? " com vantagem de tipo!" : "";
    return `Turno ${turn.turn}: ${turn.actorName}${actorTag} atacou ${turn.targetName ?? "alvo"}${targetTag} causando ${turn.damage ?? 0} de dano${advantage}`;
  });
}

// ── Helpers PvP: recompensas de defesa, drops de ovo ─────────────────────────

/** Rolagem ponderada simples — retorna true com probabilidade `chance` (0–1) */
function roll(chance: number): boolean {
  return Math.random() < chance;
}

/** Retorna o tipo de ovo dropado (ou null) com base nas probabilidades da tabela */
function rollPvpEggDrop(
  scenario:
    | "easy"
    | "balanced"
    | "hard"
    | "rival"
    | "defense"
    | "perfect_defense",
): import("@prisma/client").EggType | null {
  const tables: Record<
    typeof scenario,
    { type: import("@prisma/client").EggType; chance: number }[]
  > = {
    easy: [
      { type: "COMMON", chance: 0.05 },
      { type: "RARE", chance: 0.0025 },
    ],
    balanced: [
      { type: "COMMON", chance: 0.09 },
      { type: "RARE", chance: 0.004 },
      { type: "SPECIAL", chance: 0.0025 },
    ],
    hard: [
      { type: "COMMON", chance: 0.14 },
      { type: "RARE", chance: 0.0075 },
      { type: "SPECIAL", chance: 0.004 },
      { type: "EVENT", chance: 0.0025 },
    ],
    rival: [
      { type: "COMMON", chance: 0.16 },
      { type: "RARE", chance: 0.009 },
      { type: "SPECIAL", chance: 0.005 },
      { type: "EVENT", chance: 0.0025 },
    ],
    defense: [
      { type: "COMMON", chance: 0.08 },
      { type: "RARE", chance: 0.0035 },
      { type: "SPECIAL", chance: 0.0025 },
    ],
    perfect_defense: [
      { type: "COMMON", chance: 0.125 },
      { type: "RARE", chance: 0.006 },
      { type: "SPECIAL", chance: 0.0035 },
      { type: "EVENT", chance: 0.0025 },
    ],
  };
  // Percorre do mais raro ao mais comum (raridades não se acumulam)
  const table = [...tables[scenario]].reverse();
  for (const entry of table) {
    if (roll(entry.chance)) return entry.type;
  }
  return null;
}

/** Calcula o nível total de um time (soma dos níveis dos membros) */
function teamTotalLevel(members: { mascot: { level: number } }[]): number {
  return members.reduce((s, m) => s + m.mascot.level, 0);
}

export async function runPvpBattle(
  playerId: string,
  attackTeamId: string,
  defenseTeamId: string,
) {
  if (attackTeamId === defenseTeamId)
    throw new Error("Escolha duas equipes diferentes.");

  const mascotBattleSelect = {
    id: true,
    playerId: true,
    pokemonId: true,
    nickname: true,
    level: true,
    statForce: true,
    statAgility: true,
    statInstinct: true,
    statVitality: true,
    statCharisma: true,
    happiness: true,
    arenaState: true,
    restingUntil: true,
    abilityChoice: true,
              abilityTypeChoice: true,
    hiddenAbilityUnlocked: true,
  } as const;
  const [attackTeam, defenseTeam] = await Promise.all([
    prisma.arenaTeam.findUnique({
      where: { id: attackTeamId },
      include: {
        members: {
          include: { mascot: { select: mascotBattleSelect } },
          orderBy: { slot: "asc" },
        },
        player: { select: { id: true, displayName: true } },
      },
    }),
    prisma.arenaTeam.findUnique({
      where: { id: defenseTeamId },
      include: {
        members: {
          include: { mascot: { select: mascotBattleSelect } },
          orderBy: { slot: "asc" },
        },
        player: { select: { id: true, displayName: true } },
      },
    }),
  ]);

  if (!attackTeam || attackTeam.playerId !== playerId)
    throw new Error("Equipe atacante nao encontrada.");
  if (!defenseTeam) throw new Error("Equipe defensora nao encontrada.");

  // Treino: ambos os times devem ser de treinamento; pode atacar o próprio time
  const isTrainingBattle = attackTeam.isTraining && defenseTeam.isTraining;
  const isAbilityTraining = !arenaZAbilitiesLive() && isTrainingBattle && isAbilityTrainingTeam(attackTeam);
  if (!arenaZAbilitiesLive() && isTrainingBattle && isAbilityTrainingTeam(attackTeam) !== isAbilityTrainingTeam(defenseTeam)) {
    throw new Error(
      "A sala de treino com habilidades só enfrenta equipes da mesma sala (ambas com habilidades).",
    );
  }
  if (!isTrainingBattle) {
    // Fora do treino, ambos devem ser do modo normal E de jogadores diferentes
    if (attackTeam.isTraining || defenseTeam.isTraining) {
      throw new Error(
        "Equipes de treinamento só podem combater entre si. Ambas as equipes precisam ser de treino.",
      );
    }
    if (defenseTeam.playerId === playerId)
      throw new Error("PvP precisa desafiar uma equipe de outro jogador.");
  }

  // Regra de sala: só pode atacar salas iguais ou superiores (não se aplica ao treino)
  if (!isTrainingBattle) {
    const atkRoom = attackTeam.roomLevel ?? 0;
    const defRoom = defenseTeam.roomLevel ?? 0;
    if (atkRoom > defRoom) {
      throw new Error(
        `Sua equipe está na Sala ${atkRoom} e não pode atacar a Sala ${defRoom}. Equipes de salas mais altas só podem ser atacadas por salas iguais ou inferiores.`,
      );
    }
  }

  // Bloqueia admins de participar de PvP real (não se aplica ao treino)
  const [attackUser, defenseUser] = await Promise.all([
    prisma.player.findUnique({
      where: { id: attackTeam.playerId },
      include: { user: { select: { role: true } } },
    }),
    prisma.player.findUnique({
      where: { id: defenseTeam.playerId },
      include: { user: { select: { role: true } } },
    }),
  ]);
  if (!isTrainingBattle) {
    const isAdminBattle =
      ["ADMIN", "SUPER_ADMIN"].includes(attackUser?.user.role ?? "") ||
      ["ADMIN", "SUPER_ADMIN"].includes(defenseUser?.user.role ?? "");
    if (isAdminBattle)
      throw new Error(
        "Contas admin nao participam de PvP real. Use o modo debug para testes.",
      );
    // Zona de Neutralização: quem está protegido não é atacado — e também não ataca (sem escudo de ataque).
    if (isNeutralized(defenseUser?.arenaNeutralizedUntil))
      throw new Error(
        `🛡️ ${defenseTeam.player.displayName} está protegido pela Zona de Neutralização e não pode ser atacado. Proteção restante: ${formatProtectionLeft(defenseUser!.arenaNeutralizedUntil!)}.`,
      );
    if (isNeutralized(attackUser?.arenaNeutralizedUntil))
      throw new Error(
        `Sua Zona de Neutralização está ativa (restam ${formatProtectionLeft(attackUser!.arenaNeutralizedUntil!)}): enquanto ela durar você não pode atacar no PvP.`,
      );
  }
  if (attackTeam.status !== "ACTIVE" || defenseTeam.status !== "ACTIVE")
    throw new Error("As duas equipes precisam estar ativas.");
  if (attackTeam.members.length === 0 || defenseTeam.members.length === 0)
    throw new Error("As equipes precisam ter mascotes.");

  // Batalha casual: sem cooldown nem movimentação de cofre quando qualquer jogador está no Modo Casual
  const isCasualBattle =
    !isTrainingBattle && !!(attackUser?.casualMode || defenseUser?.casualMode);

  // Cooldown e anti-spam (pulados em batalhas de treino e casuais)
  if (!isTrainingBattle && !isCasualBattle) {
    const lastPvp = await prisma.arenaBattle.findFirst({
      where: { type: "PVP", attackTeamId: attackTeamId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (lastPvp) {
      const elapsed = Date.now() - lastPvp.createdAt.getTime();
      const pvpCooldown = ARENA_Z_CONFIG.pvpCooldownMinutes * 60_000;
      if (elapsed < pvpCooldown) {
        const rem = Math.ceil((pvpCooldown - elapsed) / 1000);
        throw new Error(`Aguarde ${rem}s antes do proximo ataque PvP.`);
      }
    }
    const lastVsSameTeam = await prisma.arenaBattle.findFirst({
      where: { type: "PVP", attackTeamId, defenseTeamId },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    if (lastVsSameTeam) {
      const elapsed = Date.now() - lastVsSameTeam.createdAt.getTime();
      if (elapsed < 30 * 60_000) {
        throw new Error(
          "Aguarde 30 min antes de atacar o mesmo time novamente.",
        );
      }
    }
  }

  assertTeamReady(attackTeam);
  assertTeamReady(defenseTeam);

  // Aplica renda passiva para ambos os times antes da batalha PvP
  await Promise.all([
    applyPassiveIncome(attackTeamId).catch(() => null),
    applyPassiveIncome(defenseTeamId).catch(() => null),
  ]);

  const attackDebuffPct = getArenaDebuffPct(attackTeam.enteredAt);
  const defenseDebuffPct = getArenaDebuffPct(defenseTeam.enteredAt);
  let attackers = attackTeam.members.map((m) =>
    toArenaMascot({ ...m.mascot, combatRole: m.combatRole }, attackDebuffPct),
  );
  let defenders = defenseTeam.members.map((m) =>
    toArenaMascot({ ...m.mascot, combatRole: m.combatRole }, defenseDebuffPct),
  );
  attackers = applyBondModifiersToArenaMascots(
    attackers,
    await getBondCombatModifier(attackers.map((m) => m.id)),
  );
  defenders = applyBondModifiersToArenaMascots(
    defenders,
    await getBondCombatModifier(defenders.map((m) => m.id)),
  );
  const attackPlan = isAbilityTraining || arenaZAbilitiesLive() ? arenaAbilityPlan(attackTeam, true) : null;
  const defensePlan = isAbilityTraining || arenaZAbilitiesLive() ? arenaAbilityPlan(defenseTeam, true) : null;
  const combat = runArenaCombat(
    attackers,
    defenders,
    attackPlan && defensePlan
      ? { abilities: { ...attackPlan.lineup, ...defensePlan.lineup } }
      : undefined,
  );
  const attackerWon = combat.result === "ATTACKER_WIN";
  const defenderWon = combat.result === "DEFENDER_WIN";
  const draw = combat.result === "DRAW";
  const winnerTeam = attackerWon
    ? attackTeam
    : defenderWon
      ? defenseTeam
      : null;
  const loserTeam = attackerWon ? defenseTeam : defenderWon ? attackTeam : null;

  // ── Cenário PvP: determina tipo de batalha para drops e recompensas ────────
  const atkTotal = teamTotalLevel(attackTeam.members);
  const defTotal = teamTotalLevel(defenseTeam.members);
  const levelRatio = atkTotal > 0 && defTotal > 0 ? atkTotal / defTotal : 1;
  const isBalanced = levelRatio >= 0.8 && levelRatio <= 1.25;
  const attackerStronger = levelRatio > 1.25;
  const defenderStronger = levelRatio < 0.8;

  // Verifica relação de RIVAL entre mascotes dos dois jogadores
  const isRival = await prisma.mascotRelation
    .findFirst({
      where: {
        relationshipScore: { lte: -15 },
        OR: [
          {
            mascotA: { playerId: attackTeam.playerId },
            mascotB: { playerId: defenseTeam.playerId },
          },
          {
            mascotA: { playerId: defenseTeam.playerId },
            mascotB: { playerId: attackTeam.playerId },
          },
        ],
      },
      select: { id: true },
    })
    .then((r) => !!r)
    .catch(() => false);

  // Cenário de ataque (para drops do atacante que venceu)
  const attackScenario: "easy" | "balanced" | "hard" | "rival" = isRival
    ? "rival"
    : isBalanced
      ? "balanced"
      : attackerStronger
        ? "easy"
        : "hard";

  // Cenário de defesa (para drops do defensor que venceu)
  const perfectDefense = defenderWon && attackerStronger; // defensor venceu sendo mais fraco
  const defenseScenario: "defense" | "perfect_defense" = perfectDefense
    ? "perfect_defense"
    : "defense";

  // Drops de ovo: apenas em batalhas não-treino
  const attackerEgg =
    !isTrainingBattle && attackerWon ? rollPvpEggDrop(attackScenario) : null;
  const defenderEgg =
    !isTrainingBattle && defenderWon ? rollPvpEggDrop(defenseScenario) : null;

  // Recompensas ZC de defesa bem-sucedida (vão para o cofre do defensor)
  let defenseRewardCoins = 0;
  if (defenderWon) {
    const baseMin = isBalanced ? 75 : 40;
    const baseMax = isBalanced ? 125 : 90;
    defenseRewardCoins = Math.floor(
      baseMin + Math.random() * (baseMax - baseMin + 1),
    );
    if (isRival) defenseRewardCoins += 25;
    if (perfectDefense) defenseRewardCoins += 40;
  }

  // IDs dos mascotes defensores que sobreviveram (para dar EXP de defesa)
  const survivingDefenderMascotIds = defenderWon
    ? defenseTeam.members
        .map((m) => m.mascotId)
        .filter((id) => !combat.defeatedMascotIds.includes(id))
    : [];
  const injuredMascotIds = loserTeam
    ? combat.defeatedMascotIds.filter((id) =>
        loserTeam.members.some((member) => member.mascotId === id),
      )
    : [];
  if (loserTeam && injuredMascotIds.length === 0) {
    injuredMascotIds.push(pick(loserTeam.members).mascotId);
  }
  // Mascotes do time VENCEDOR que também caíram em combate ficam feridos (mas o time não é dissolvido)
  const winnerInjuredIds = winnerTeam
    ? combat.defeatedMascotIds.filter((id) =>
        winnerTeam.members.some((member) => member.mascotId === id),
      )
    : [];
  const loserTeamDefeated =
    !!loserTeam && injuredMascotIds.length >= loserTeam.members.length;
  const losingLootWithMultiplier = loserTeam
    ? applyMultiplierToVault(
        {
          coins: loserTeam.vaultCoins,
          exp: loserTeam.vaultExp,
          food: loserTeam.vaultFood,
          sweet: loserTeam.vaultSweet,
        },
        getTeamTimeMultiplier(loserTeam.enteredAt),
        false,
      )
    : { coins: 0, exp: 0, food: 0, sweet: 0, effectiveMult: 1 };
  const losingLoot: ArenaLoot = {
    coins: losingLootWithMultiplier.coins,
    exp: losingLootWithMultiplier.exp,
    food: losingLootWithMultiplier.food,
    sweet: losingLootWithMultiplier.sweet,
  };
  const lootSplit = loserTeamDefeated ? splitDefeatedLoot(losingLoot) : null;
  const preserved = lootSplit
    ? remainingLoot(losingLoot, lootSplit.stolen, lootSplit.burned)
    : null;
  const loserDefeatExpMascotIds =
    loserTeamDefeated && loserTeam
      ? await getArenaExpMascotIds(
          loserTeam.id,
          loserTeam.playerId,
          loserTeam.enteredAt,
        )
      : [];
  let foundGroundSpoils: ArenaLoot | null = null;
  const pveDailyCoinsCap = await getActiveArenaDailyZcLimit();
  let pvpBattleId: string | null = null;

  await prisma.$transaction(async (tx) => {
    const battle = await tx.arenaBattle.create({
      data: {
        type: "PVP",
        result: combat.result,
        attackerPlayerId: attackTeam.playerId,
        defenderPlayerId: defenseTeam.playerId,
        attackTeamId: attackTeam.id,
        defenseTeamId: defenseTeam.id,
        winnerPlayerId: isTrainingBattle
          ? null
          : (winnerTeam?.playerId ?? null),
        loserPlayerId: isTrainingBattle ? null : (loserTeam?.playerId ?? null),
        rounds: combat.rounds,
        turnLog: combat.log as unknown as Prisma.InputJsonValue,
        lootResult: {
          stolen: lootSplit?.stolen ?? { coins: 0, exp: 0, food: 0, sweet: 0 },
          burned: lootSplit?.burned ?? { coins: 0, exp: 0, food: 0, sweet: 0 },
          preserved: preserved ?? { coins: 0, exp: 0, food: 0, sweet: 0 },
          defenseRewardCoins,
          attackerEgg: attackerEgg ?? null,
          defenderEgg: defenderEgg ?? null,
          replayMascots: [
            ...attackers.map((mascot, i) => ({ mascot, side: "A" as const, slot: i + 1 })),
            ...defenders.map((mascot, i) => ({ mascot, side: "D" as const, slot: i + 1 })),
          ].map(({ mascot, side, slot }) => ({
            id: mascot.id,
            slot, // ordem de ativação das habilidades
            pokemonId: mascot.pokemonId,
            name: mascot.name,
            level: mascot.level,
            ownerId: mascot.ownerId,
            maxHp: mascot.hp,
            // Lado do confronto (A = atacante, D = defensor). Necessário para separar
            // os times num treino "espelho" (self vs self), em que os dois lados têm
            // o mesmo dono e não dá para distinguir só pelo ownerId.
            side,
            // Habilidade e % efetivo (treino de habilidades) para o card do replay.
            ability: attackPlan?.states[mascot.id] ?? defensePlan?.states[mascot.id] ?? null,
          })),
        } as unknown as Prisma.InputJsonValue,
        injuredMascotIds: injuredMascotIds as unknown as Prisma.InputJsonValue,
      },
    });
    pvpBattleId = battle.id;

    if (!isTrainingBattle && !isCasualBattle && winnerTeam && lootSplit) {
      await tx.arenaTeam.update({
        where: { id: winnerTeam.id },
        data: {
          vaultCoins: { increment: lootSplit.stolen.coins },
          vaultPvpCoins: { increment: lootSplit.stolen.coins },
          vaultExp: { increment: lootSplit.stolen.exp },
          vaultFood: { increment: lootSplit.stolen.food },
          vaultSweet: { increment: lootSplit.stolen.sweet },
          lastBattleAt: new Date(),
        },
      });
      await dropArenaGroundSpoils(
        tx,
        lootSplit.burned,
        loserTeam?.playerId ?? null,
        battle.id,
      );
      foundGroundSpoils = await maybeFindArenaGroundSpoils(
        tx,
        winnerTeam.playerId,
        winnerTeam.id,
      );
    }

    // Recompensa ZC de defesa bem-sucedida → adicionada ao cofre do defensor (pulado em batalhas casuais)
    if (
      !isTrainingBattle &&
      !isCasualBattle &&
      defenseRewardCoins > 0 &&
      defenseTeam.status === "ACTIVE"
    ) {
      await tx.arenaTeam.update({
        where: { id: defenseTeam.id },
        data: {
          vaultCoins: { increment: defenseRewardCoins },
          vaultPvpCoins: { increment: defenseRewardCoins },
        },
      });
    }

    // Drops de ovo e ticket de sync: apenas em batalhas não-treino
    if (!isTrainingBattle) {
      if (attackerEgg) {
        await tx.mascotEgg.create({
          data: {
            playerId: attackTeam.playerId,
            type: attackerEgg,
            origin: `Vitória PvP contra ${defenseTeam.player.displayName}`,
          },
        });
      }
      if (defenderEgg) {
        await tx.mascotEgg.create({
          data: {
            playerId: defenseTeam.playerId,
            type: defenderEgg,
            origin: `Defesa PvP contra ${attackTeam.player.displayName}`,
          },
        });
      }
      if (winnerTeam) {
        await maybeDropSyncTicket(tx, winnerTeam.playerId, "arena-pvp");
      }
    }

    if (!isTrainingBattle && !isCasualBattle && winnerTeam) {
      const witnessMascotId = winnerTeam.members[0]?.mascotId ?? null;
      await maybeRevealOrderClueFromArenaPvp({
        playerId: winnerTeam.playerId,
        mascotId: witnessMascotId,
        won: true,
      }).catch(() => null);
    }

    if (!isTrainingBattle && !isCasualBattle && loserTeam && preserved) {
      if (loserTeamDefeated) {
        await creditArenaLoot(
          tx,
          loserTeam.playerId,
          preserved,
          "Cofre restante Arena Z apos K.O. total em PvP",
          pveDailyCoinsCap,
          Math.min(loserTeam.vaultPvpCoins, preserved.coins),
        );
        await tx.arenaTeam.delete({ where: { id: loserTeam.id } });
      } else {
        await tx.arenaTeam.update({
          where: { id: loserTeam.id },
          data: {
            vaultCoins: preserved.coins,
            vaultPvpCoins: Math.min(loserTeam.vaultPvpCoins, preserved.coins),
            vaultExp: preserved.exp,
            vaultFood: preserved.food,
            vaultSweet: preserved.sweet,
            lastBattleAt: new Date(),
          },
        });
      }
    }

    if (draw || isTrainingBattle) {
      await tx.arenaTeam.updateMany({
        where: { id: { in: [attackTeam.id, defenseTeam.id] } },
        data: { lastBattleAt: new Date() },
      });
    }

    const allMembers = [...attackTeam.members, ...defenseTeam.members];

    if (isTrainingBattle) {
      // Treino: mascotes permanecem no time, sem lesões, sem stats de vitória/derrota
      for (const member of allMembers) {
        await tx.mascotEvent.create({
          data: {
            mascotId: member.mascotId,
            emoji: "🥊",
            description: "Participou de um combate de treinamento na Arena Z.",
          },
        });
      }
    } else {
      if (loserTeam && injuredMascotIds.length > 0) {
        await tx.arenaTeamMember.deleteMany({
          where: { teamId: loserTeam.id, mascotId: { in: injuredMascotIds } },
        });
      }
      // Feridos do time vencedor também saem da equipe (mas o time continua ativo)
      if (winnerTeam && winnerInjuredIds.length > 0) {
        await tx.arenaTeamMember.deleteMany({
          where: { teamId: winnerTeam.id, mascotId: { in: winnerInjuredIds } },
        });
      }
      for (const member of allMembers) {
        const isLoserInjured = injuredMascotIds.includes(member.mascotId);
        const isWinnerInjured = winnerInjuredIds.includes(member.mascotId);
        const injured = isLoserInjured || isWinnerInjured;
        // Vitória/derrota segue o RESULTADO DO TIME, não a lesão: um mascote do
        // time vencedor que caiu em combate ainda é uma vitória (antes era
        // contado como derrota, e ficou comum desde que o combate roda até o fim).
        const teamWon = !!winnerTeam && member.teamId === winnerTeam.id;
        const teamLost = !!loserTeam && member.teamId === loserTeam.id;
        await tx.mascot.update({
          where: { id: member.mascotId },
          data: {
            ...(injured
              ? { arenaState: "INJURED", injuredAt: new Date(), restingUntil: null, isEquipped: false }
              : { arenaState: "ARENA", restingUntil: null }),
            ...(teamWon ? { battleWins: { increment: 1 } } : {}),
            ...(teamLost ? { battleLosses: { increment: 1 } } : {}),
          },
        });
        await tx.mascotEvent.create({
          data: {
            mascotId: member.mascotId,
            emoji: injured ? "PVP!" : "PVP",
            description: injured
              ? "Saiu ferido de um combate PvP da Arena Z e precisa de Atendimento SUS."
              : `Participou de um combate PvP da Arena Z${teamWon ? " e protegeu/roubou loot." : "."}`,
          },
        });
      }
    }
  });

  if (pvpBattleId) {
    const atk = sumLogDamage(combat.log, attackTeam.playerId);
    const def = sumLogDamage(combat.log, defenseTeam.playerId);
    const atkFx = countLogEffects(combat.log, attackTeam.playerId);
    const defFx = countLogEffects(combat.log, defenseTeam.playerId);
    await bumpRecap(attackTeam.playerId, { arenaPvpAttacks: 1, arenaDamageDealt: atk.dealt, arenaDamageTaken: atk.taken, buffsApplied: atkFx.buffs, debuffsApplied: atkFx.debuffs });
    await bumpRecap(defenseTeam.playerId, { arenaPvpDefenses: 1, arenaDamageDealt: def.dealt, arenaDamageTaken: def.taken, buffsApplied: defFx.buffs, debuffsApplied: defFx.debuffs });
  }

  // Jornadas de postura: a Arena-Z PvP real (não treino) conta para os mascotes dos dois lados.
  if (!isTrainingBattle && pvpBattleId) {
    await recordLeagueBattleProgress(prisma, {
      battleId: pvpBattleId, resolvedAt: new Date(), source: "ARENA_Z", log: combat.log as never,
      lineupA: attackers.map((m) => ({ ...m, maxHp: m.hp })), lineupB: defenders.map((m) => ({ ...m, maxHp: m.hp })),
      winner: attackerWon ? "A" : defenderWon ? "B" : "DRAW", rounds: combat.rounds,
    }).catch((err) => console.error("[training-journey] arena-z", err));
  }

  if (!isTrainingBattle && !isCasualBattle && loserTeamDefeated && preserved)
    await distributeArenaExp(loserDefeatExpMascotIds, preserved.exp);

  // EXP de defesa para mascotes defensores sobreviventes (30 EXP base + 20 extra se perfeita) — não no treino
  if (
    !isTrainingBattle &&
    !isCasualBattle &&
    survivingDefenderMascotIds.length > 0
  ) {
    const defenseExp = perfectDefense ? 50 : 30;
    await Promise.all(
      survivingDefenderMascotIds.map((id) =>
        addExp(id, defenseExp, { ignoreBenchPenalty: true }).catch(() => null),
      ),
    );
  }

  if (!isTrainingBattle && !isCasualBattle && winnerTeam && loserTeam) {
    await publishLeagueTicker({
      type: "ARENA_PVP_WIN",
      message: `${winnerTeam.player.displayName} derrotou ${loserTeam.player.displayName} na Arena Z!`,
      href: "/arena-z",
      priority: 2,
      ttlHours: 6,
      sampleRate: 0.35,
    });
  }

  const allMascots = new Map(
    [...attackers, ...defenders].map((m) => [m.id, m]),
  );

  return {
    battleId: pvpBattleId,
    result: combat.result,
    attackerWon,
    isTrainingBattle,
    winnerName: winnerTeam?.player.displayName ?? null,
    loserName: loserTeam?.player.displayName ?? null,
    stolen:
      attackerWon && !isTrainingBattle && !isCasualBattle
        ? (lootSplit?.stolen ?? { coins: 0, exp: 0, food: 0, sweet: 0 })
        : { coins: 0, exp: 0, food: 0, sweet: 0 },
    defenseRewardCoins:
      isTrainingBattle || isCasualBattle ? 0 : defenseRewardCoins,
    defenderEgg: isTrainingBattle ? null : defenderEgg,
    attackerEgg: isTrainingBattle ? null : attackerEgg,
    foundGroundSpoils:
      attackerWon && !isTrainingBattle ? foundGroundSpoils : null,
    loserTeamDefeated: isTrainingBattle ? false : loserTeamDefeated,
    playerTeamName: attackTeam.player.displayName,
    botName: defenseTeam.player.displayName,
    playerMascots: attackers.map((m, i) => ({
      id: m.id,
      pokemonId: m.pokemonId,
      name: m.name,
      level: m.level,
      maxHp: m.hp,
      slot: i + 1,
      ability: attackPlan?.states[m.id] ?? null,
    })),
    botMascots: defenders.map((m, i) => ({
      id: m.id,
      pokemonId: m.pokemonId,
      name: m.name,
      level: m.level,
      maxHp: m.hp,
      slot: i + 1,
      ability: defensePlan?.states[m.id] ?? null,
    })),
    // Cada alvo só aparece uma vez: o golpe que zera o HP dele. Esta lista é
    // consumida por objetivos como “consiga um KO contra mascote do tipo Água”.
    knockedOutOpponents: combat.log
      .filter((turn) => turn.action === "ATTACK" && turn.actorOwnerId === attackTeam.playerId && turn.targetOwnerId === defenseTeam.playerId && (turn.targetHpAfter ?? 1) <= 0)
      .map((turn) => ({
        id: turn.targetId,
        pokemonId: allMascots.get(turn.targetId)?.pokemonId ?? turn.targetPokemonId ?? 0,
        attackerPokemonId: allMascots.get(turn.actorId)?.pokemonId ?? turn.actorPokemonId ?? 0,
      })),
    battleAnimation: combat.log
      .filter(
        (t) =>
          t.action === "ATTACK" || t.action === "DEFEND" || t.action === "HEAL" || t.action === "ABILITY",
      )
      .map((t) => ({
        turn: t.turn,
        action: t.action,
        attackerId: t.actorId,
        attackerName: t.actorName,
        attackerPokemonId: allMascots.get(t.actorId)?.pokemonId ?? 0,
        defenderId: t.targetId,
        defenderName: t.targetName,
        defenderPokemonId: allMascots.get(t.targetId)?.pokemonId ?? 0,
        damage: t.damage,
        advantageApplied: t.advantageApplied,
        actorRole: t.actorRole,
        targetRole: t.targetRole,
        effect: t.effect,
        hpAfter: t.targetHpAfter,
        debuffEvents: t.debuffEvents,
        isPlayerAttacker: t.actorOwnerId === attackTeam.playerId,
      })),
  };
}

export async function healMascotSus(playerId: string, mascotId: string) {
  const mascot = await prisma.mascot.findUnique({
    where: { id: mascotId },
    include: {
      relationsAsA: {
        where: { type: "FRIEND" },
        include: {
          mascotB: {
            select: { playerId: true, statVitality: true, happiness: true },
          },
        },
      },
      relationsAsB: {
        where: { type: "FRIEND" },
        include: {
          mascotA: {
            select: { playerId: true, statVitality: true, happiness: true },
          },
        },
      },
    },
  });
  if (!mascot || mascot.playerId !== playerId)
    throw new Error("Mascote nao encontrado.");
  if (mascot.arenaState !== "INJURED")
    throw new Error("Mascote nao esta ferido.");

  // Base: 90 min (1.5h)
  const baseRestMs = ARENA_Z_CONFIG.restAfterSusHours * 3_600_000;

  // Redução por vitality+happiness do mascote ferido (até 20 min)
  const vitalFactor = Math.min(
    20 * 60_000,
    Math.floor((mascot.statVitality + mascot.happiness) / 5) * 60_000,
  );

  // Redução por Super Amigos acumulados (visitas anteriores)
  const bonusReductionMs = (mascot.susRestBonusMinutes ?? 0) * 60_000;

  // Redução por amigos online que têm mascotes com alta felicidade
  const friends = [
    ...mascot.relationsAsA.map((r) => r.mascotB),
    ...mascot.relationsAsB.map((r) => r.mascotA),
  ];
  const friendReductionMs = Math.min(15 * 60_000, friends.length * 3 * 60_000); // até 15 min (5 amigos)

  const effectiveRestMs = Math.max(
    30 * 60_000,
    baseRestMs - bonusReductionMs - vitalFactor - friendReductionMs,
  );
  const restingUntil = new Date(Date.now() + effectiveRestMs);

  const susUnitCost = await susCostFor(playerId, ARENA_Z_CONFIG.susCost);
  await prisma.$transaction(async (tx) => {
    if (susUnitCost > 0) await creditCoins(tx, {
      playerId,
      type: "ADMIN_ADJUSTMENT",
      amount: -susUnitCost,
      description: `Atendimento SUS Arena Z para ${mascot.nickname ?? getPokemonName(mascot.pokemonId)}`,
    });
    await tx.mascot.update({
      where: { id: mascot.id },
      data: {
        arenaState: "RESTING",
        injuredAt: null,
        restingUntil,
        susRestBonusMinutes: 0,
      },
    });
    const reductions: string[] = [];
    if (bonusReductionMs > 0)
      reductions.push(`${mascot.susRestBonusMinutes}min por Super Amigos`);
    if (vitalFactor > 0)
      reductions.push(
        `${Math.floor(vitalFactor / 60_000)}min por vitalidade/felicidade`,
      );
    if (friendReductionMs > 0)
      reductions.push(
        `${Math.floor(friendReductionMs / 60_000)}min por ${friends.length} amigo(s)`,
      );
    const bonusNote =
      reductions.length > 0 ? ` (reduzido: ${reductions.join(", ")})` : "";
    await tx.mascotEvent.create({
      data: {
        mascotId: mascot.id,
        emoji: "🏥",
        description: `Recebeu Atendimento SUS. Repouso até ${restingUntil.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.${bonusNote}`,
      },
    });

    // Gera evento social: amigos que ajudaram
    if (friends.length > 0) {
      await tx.mascotEvent.create({
        data: {
          mascotId: mascot.id,
          emoji: "🤝",
          description: `${friends.length} amigo(s) ajudaram na recuperação, reduzindo o tempo de repouso.`,
        },
      });
    }
  });
}

/** Recupera vários mascotes no SUS em uma única transação (ou todos, ou nenhum). */
export async function healMascotsSus(playerId: string, mascotIds: string[]) {
  const ids = [...new Set(mascotIds.filter(Boolean))];
  if (ids.length === 0) throw new Error("Nenhum mascote foi selecionado.");
  const mascots = await prisma.mascot.findMany({
    where: { id: { in: ids }, playerId },
    include: {
      relationsAsA: { where: { type: "FRIEND" }, include: { mascotB: { select: { playerId: true, statVitality: true, happiness: true } } } },
      relationsAsB: { where: { type: "FRIEND" }, include: { mascotA: { select: { playerId: true, statVitality: true, happiness: true } } } },
    },
  });
  if (mascots.length !== ids.length) throw new Error("Mascote nao encontrado.");
  if (mascots.some((mascot) => mascot.arenaState !== "INJURED")) throw new Error("Todos os mascotes precisam estar feridos.");

  const baseRestMs = ARENA_Z_CONFIG.restAfterSusHours * 3_600_000;
  const recoveries = mascots.map((mascot) => {
    const vitalFactor = Math.min(20 * 60_000, Math.floor((mascot.statVitality + mascot.happiness) / 5) * 60_000);
    const bonusReductionMs = (mascot.susRestBonusMinutes ?? 0) * 60_000;
    const friends = [...mascot.relationsAsA.map((r) => r.mascotB), ...mascot.relationsAsB.map((r) => r.mascotA)];
    const friendReductionMs = Math.min(15 * 60_000, friends.length * 3 * 60_000);
    const restingUntil = new Date(Date.now() + Math.max(30 * 60_000, baseRestMs - bonusReductionMs - vitalFactor - friendReductionMs));
    return { mascot, friends, bonusReductionMs, vitalFactor, friendReductionMs, restingUntil };
  });

  const susUnitCostAll = await susCostFor(playerId, ARENA_Z_CONFIG.susCost);
  await prisma.$transaction(async (tx) => {
    if (susUnitCostAll > 0) await creditCoins(tx, {
      playerId,
      type: "ADMIN_ADJUSTMENT",
      amount: -(susUnitCostAll * recoveries.length),
      description: `Atendimento SUS Arena Z para ${recoveries.length} mascote${recoveries.length === 1 ? "" : "s"}`,
    });
    for (const recovery of recoveries) {
      const { mascot, friends, bonusReductionMs, vitalFactor, friendReductionMs, restingUntil } = recovery;
      await tx.mascot.update({ where: { id: mascot.id }, data: { arenaState: "RESTING", injuredAt: null, restingUntil, susRestBonusMinutes: 0 } });
      const reductions: string[] = [];
      if (bonusReductionMs > 0) reductions.push(`${mascot.susRestBonusMinutes}min por Super Amigos`);
      if (vitalFactor > 0) reductions.push(`${Math.floor(vitalFactor / 60_000)}min por vitalidade/felicidade`);
      if (friendReductionMs > 0) reductions.push(`${Math.floor(friendReductionMs / 60_000)}min por ${friends.length} amigo(s)`);
      const bonusNote = reductions.length > 0 ? ` (reduzido: ${reductions.join(", ")})` : "";
      await tx.mascotEvent.create({ data: { mascotId: mascot.id, emoji: "🏥", description: `Recebeu Atendimento SUS. Repouso até ${restingUntil.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}.${bonusNote}` } });
      if (friends.length > 0) await tx.mascotEvent.create({ data: { mascotId: mascot.id, emoji: "🤝", description: `${friends.length} amigo(s) ajudaram na recuperação, reduzindo o tempo de repouso.` } });
    }
  });
  return { recovered: recoveries.length };
}

/** Usa o escudo diário para proteger mascote de um amigo no SUS */
export async function useSusShield(
  shieldOwnerPlayerId: string,
  targetMascotId: string,
) {
  const targetMascot = await prisma.mascot.findUnique({
    where: { id: targetMascotId },
    include: { player: { select: { displayName: true } } },
  });
  if (!targetMascot) throw new Error("Mascote nao encontrado.");
  if (
    targetMascot.arenaState !== "INJURED" &&
    targetMascot.arenaState !== "RESTING"
  ) {
    throw new Error("Mascote nao esta ferido nem em repouso.");
  }
  if (targetMascot.playerId === shieldOwnerPlayerId)
    throw new Error("Nao pode usar o escudo em si mesmo.");

  // Verifica amizade entre os dois jogadores
  const friendship = await prisma.mascotRelation.findFirst({
    where: {
      type: "FRIEND",
      OR: [
        {
          mascotA: { playerId: shieldOwnerPlayerId },
          mascotB: { playerId: targetMascot.playerId },
        },
        {
          mascotB: { playerId: shieldOwnerPlayerId },
          mascotA: { playerId: targetMascot.playerId },
        },
      ],
    },
  });
  if (!friendship)
    throw new Error("Voce nao tem amizade com o dono deste mascote.");

  // Verifica se ainda tem escudo hoje
  const todayBRT = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
  });
  const shieldPlayer = await prisma.player.findUnique({
    where: { id: shieldOwnerPlayerId },
    select: { susShieldDate: true, displayName: true },
  });
  if (shieldPlayer?.susShieldDate === todayBRT) {
    throw new Error(
      "Voce ja usou seu escudo diario. O escudo reseta a meia-noite (horario de Brasilia).",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.player.update({
      where: { id: shieldOwnerPlayerId },
      data: { susShieldDate: todayBRT },
    });
    // Mesmo efeito da Política de Fraqueza (item): apenas revive o mascote,
    // deixando-o livre para o combate. Sem buff permanente.
    await tx.mascot.update({
      where: { id: targetMascotId },
      data: {
        arenaState: "FREE",
        injuredAt: null,
        restingUntil: null,
        susRestBonusMinutes: 0,
      },
    });
    await tx.mascotEvent.create({
      data: {
        mascotId: targetMascotId,
        emoji: "🛡️",
        description: `${shieldPlayer?.displayName ?? "Um amigo"} usou uma Política de Fraqueza! Recuperação completa e mascote de volta ao combate.`,
      },
    });
    await recordPlayerActivity(tx, {
      playerId: shieldOwnerPlayerId,
      category: "ARENA",
      action: "ARENA_DAILY_SHIELD_USED",
      summary: `Escudo diário usado em ${targetMascot.nickname ?? getPokemonName(targetMascot.pokemonId)} de ${targetMascot.player.displayName}`,
      source: "ARENA_Z_SUS_SHIELD",
      entityType: "mascot",
      entityId: targetMascotId,
      amount: -1,
      unit: "DAILY_SHIELD",
      before: {
        arenaState: targetMascot.arenaState,
        restingUntil: targetMascot.restingUntil?.toISOString() ?? null,
      },
      after: { arenaState: "FREE", restingUntil: null },
      metadata: {
        targetPlayerId: targetMascot.playerId,
        targetPlayerName: targetMascot.player.displayName,
      },
    });
  });

  return { recovered: true };
}

// ── Tutorial bonus ────────────────────────────────────────────────────────────

export async function claimArenaTutorialBonus(
  playerId: string,
): Promise<{ error?: string; claimed?: boolean }> {
  try {
    const player = await prisma.player.findUnique({
      where: { id: playerId },
      select: { arenaTutorialClaimed: true },
    });
    if (!player) return { error: "Jogador nao encontrado." };
    if (player.arenaTutorialClaimed) return { claimed: false };
    const [proteinItem, waterItem] = await Promise.all([
      prisma.shopItem.findFirst({
        where: { type: "MASCOT_BUFF_STAT", active: true },
        select: { id: true },
      }),
      prisma.shopItem.findFirst({
        where: { type: "MASCOT_BUFF_MOOD", active: true },
        select: { id: true },
      }),
    ]);
    await prisma.$transaction(async (tx) => {
      await tx.player.update({
        where: { id: playerId },
        data: { arenaTutorialClaimed: true },
      });
      await tx.zikaCoinWallet.upsert({
        where: { playerId },
        update: {
          balance: { increment: 200 },
          totalEarned: { increment: 200 },
        },
        create: { playerId, balance: 200, totalEarned: 200 },
      });
      await tx.mascotFoodItem.upsert({
        where: { playerId_type: { playerId, type: "FOOD" } },
        update: { quantity: { increment: 3 } },
        create: { playerId, type: "FOOD", quantity: 3 },
      });
      await tx.mascotEgg.createMany({
        data: [
          { playerId, type: "COMMON", origin: "Bônus Arena Z Tutorial" },
          { playerId, type: "RARE", origin: "Bônus Arena Z Tutorial" },
          { playerId, type: "SPECIAL", origin: "Bônus Arena Z Tutorial" },
        ],
      });
      if (proteinItem)
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId, itemId: proteinItem.id } },
          update: { quantity: { increment: 1 } },
          create: { playerId, itemId: proteinItem.id, quantity: 1 },
        });
      if (waterItem)
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId, itemId: waterItem.id } },
          update: { quantity: { increment: 1 } },
          create: { playerId, itemId: waterItem.id, quantity: 1 },
        });
    });
    return { claimed: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro." };
  }
}

// ─────────────────────────────────────────────────────────────────────────────

export async function adminSetMascotArenaState(
  mascotId: string,
  state: "FREE" | "INJURED" | "RESTING",
) {
  const restingUntil =
    state === "RESTING"
      ? new Date(Date.now() + ARENA_Z_CONFIG.restAfterSusHours * 3_600_000)
      : null;
  await prisma.mascot.update({
    where: { id: mascotId },
    data: {
      arenaState: state,
      injuredAt: state === "INJURED" ? new Date() : null,
      restingUntil,
    },
  });
}

export async function cleanupExpiredArenaResting(
  targetPlayerId?: string,
): Promise<{
  releasedResting: number;
  clearedCooldowns: number;
}> {
  const now = new Date();
  const wherePlayer = targetPlayerId ? { playerId: targetPlayerId } : {};

  // Checagem barata antes dos UPDATEs: esta função roda em todo load da página
  // da Arena e quase nunca tem algo a limpar — disparar os updateMany sempre
  // gerava churn de escrita e inchaço (bloat) na tabela mascots.
  const hasExpired = await prisma.mascot.findFirst({
    where: {
      ...wherePlayer,
      restingUntil: { lte: now },
      arenaState: { in: ["RESTING", "FREE"] },
    },
    select: { id: true },
  });
  if (!hasExpired) return { releasedResting: 0, clearedCooldowns: 0 };

  const released = await prisma.mascot.updateMany({
    where: {
      ...wherePlayer,
      arenaState: "RESTING",
      restingUntil: { lte: now },
    },
    data: { arenaState: "FREE", restingUntil: null, injuredAt: null },
  });

  const cooldowns = await prisma.mascot.updateMany({
    where: {
      ...wherePlayer,
      arenaState: "FREE",
      restingUntil: { lte: now },
    },
    data: { restingUntil: null },
  });

  return {
    releasedResting: released.count,
    clearedCooldowns: cooldowns.count,
  };
}

// ── Reparo de estado da Arena (admin) ─────────────────────────────────────────
/**
 * Corrige inconsistências de estado na Arena Z:
 * 1. Mascotes com arenaState=ARENA que não pertencem a nenhum time ativo → FREE
 * 2. Mascotes com arenaState=RESTING e restingUntil no passado → FREE
 * 3. Times ACTIVE sem nenhum membro → deletados
 * 4. Times com mascotes em ARENA/RESTING sem o mascote ter ArenaTeamMember correspondente → corrigido
 */
export async function adminRepairArenaStates(targetPlayerId?: string): Promise<{
  fixedOrphanArena: number;
  fixedExpiredResting: number;
  deletedEmptyTeams: number;
  fixedMismatchedTeamMembers: number;
  details: string[];
}> {
  const details: string[] = [];
  const wherePlayer = targetPlayerId ? { playerId: targetPlayerId } : {};

  // 1. Mascotes em ARENA sem ArenaTeamMember ativo
  const arenaButNoTeam = await prisma.mascot.findMany({
    where: {
      ...wherePlayer,
      arenaState: "ARENA",
      arenaTeamMembers: { none: {} },
    },
    select: { id: true, nickname: true, pokemonId: true, playerId: true },
  });
  if (arenaButNoTeam.length > 0) {
    await prisma.mascot.updateMany({
      where: { id: { in: arenaButNoTeam.map((m) => m.id) } },
      data: { arenaState: "FREE", restingUntil: null },
    });
    for (const m of arenaButNoTeam) {
      details.push(
        `[ARENA→FREE] ${m.nickname ?? `#${m.pokemonId}`} (player ${m.playerId})`,
      );
    }
  }

  // 2. Mascotes em RESTING com restingUntil no passado
  const expiredResting = await prisma.mascot.findMany({
    where: {
      ...wherePlayer,
      arenaState: "RESTING",
      restingUntil: { lt: new Date() },
    },
    select: { id: true, nickname: true, pokemonId: true, playerId: true },
  });
  if (expiredResting.length > 0) {
    await prisma.mascot.updateMany({
      where: { id: { in: expiredResting.map((m) => m.id) } },
      data: { arenaState: "FREE", restingUntil: null },
    });
    for (const m of expiredResting) {
      details.push(
        `[RESTING_EXPIRED→FREE] ${m.nickname ?? `#${m.pokemonId}`} (player ${m.playerId})`,
      );
    }
  }

  // 2b. Mascotes FREE com restingUntil no passado (cooldown de re-entrada expirado)
  await prisma.mascot
    .updateMany({
      where: {
        ...wherePlayer,
        arenaState: "FREE",
        restingUntil: { lt: new Date() },
      },
      data: { restingUntil: null },
    })
    .catch(() => null);

  // 3. Times ACTIVE sem nenhum membro
  const emptyActiveTeams = await prisma.arenaTeam.findMany({
    where: { ...wherePlayer, status: "ACTIVE", members: { none: {} } },
    select: { id: true, name: true, playerId: true },
  });
  if (emptyActiveTeams.length > 0) {
    await prisma.arenaTeam.deleteMany({
      where: { id: { in: emptyActiveTeams.map((t) => t.id) } },
    });
    for (const t of emptyActiveTeams) {
      details.push(`[EMPTY_TEAM_DELETED] ${t.name} (player ${t.playerId})`);
    }
  }

  // 4. ArenaTeamMembers cujo mascote NÃO está em arenaState=ARENA (mismatch)
  const mismatchedMembers = await prisma.arenaTeamMember.findMany({
    where: {
      team: { status: "ACTIVE", ...wherePlayer },
      mascot: { arenaState: { not: "ARENA" } },
    },
    include: {
      mascot: {
        select: { id: true, nickname: true, pokemonId: true, arenaState: true },
      },
      team: { select: { id: true, name: true } },
    },
  });
  const fixedIds: string[] = [];
  for (const member of mismatchedMembers) {
    if (member.mascot.arenaState === "FREE") {
      // Mascote FREE mas ainda registrado como membro — corrige para ARENA
      await prisma.mascot.update({
        where: { id: member.mascot.id },
        data: { arenaState: "ARENA" },
      });
      details.push(
        `[FREE→ARENA mismatch fixed] ${member.mascot.nickname ?? `#${member.mascot.pokemonId}`} na equipe ${member.team.name}`,
      );
      fixedIds.push(member.mascot.id);
    }
    // Se INJURED ou RESTING — remover do time (já é o comportamento de syncDefeated)
    if (
      member.mascot.arenaState === "INJURED" ||
      member.mascot.arenaState === "RESTING"
    ) {
      await prisma.arenaTeamMember.delete({ where: { id: member.id } });
      details.push(
        `[MEMBER_REMOVED injured/resting] ${member.mascot.nickname ?? `#${member.mascot.pokemonId}`} da equipe ${member.team.name}`,
      );
      fixedIds.push(member.mascot.id);
    }
  }

  // 5. Times que ficaram com 0 membros após remoção
  const nowEmptyAfterFix = await prisma.arenaTeam.findMany({
    where: { ...wherePlayer, status: "ACTIVE", members: { none: {} } },
    select: { id: true, name: true },
  });
  if (nowEmptyAfterFix.length > 0) {
    await prisma.arenaTeam.deleteMany({
      where: { id: { in: nowEmptyAfterFix.map((t) => t.id) } },
    });
    for (const t of nowEmptyAfterFix)
      details.push(`[EMPTY_AFTER_FIX_DELETED] ${t.name}`);
  }

  return {
    fixedOrphanArena: arenaButNoTeam.length,
    fixedExpiredResting: expiredResting.length,
    deletedEmptyTeams: emptyActiveTeams.length + nowEmptyAfterFix.length,
    fixedMismatchedTeamMembers: fixedIds.length,
    details,
  };
}
