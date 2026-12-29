import type { ArenaTurnLog } from "./arena-z";
import { CRIT_DAMAGE_BONUS, criticalNote, rollCritical } from "./critical";
import { getPokemonElement, getPokemonTypes, getTypeAdvantageMultiplier, getTypeAdvantageStep, getPokemonName, PERSONALITY_LABEL, formatTypeNote } from "./mascot-data";
import { PERSONALITY_AFFINITY } from "./personality-design";
import { debuffResistanceFactor } from "./personality-combat";
import { normalizeCombatRole, getCombatRoleLabel, getCombatActionsPerRound, getHealerHealAmount, getOpportunistProfile, splitOpportunistDebuff, describeOpportunistSplit, isSupportRole, getAttackerDamageBonus, getDefenderReduction, getDuelistDamageBonus, getEncouragerBonus, getFlankBypassChance, getFlankDamageBonus, getGuardianIntercept, getGuardianReduction, getProvokerChance, getSaboteurSuppression, getScoutBonus, getSpecialistDamageBonus, getSurvivorReduction, type CombatRole } from "./combat-roles";
import type { WeeklyModifier, LeagueItemDef } from "@/app/(app)/combates/liga-semanal/constants";
import type { WeeklyLeagueSabotageConfig } from "@/lib/raid-event";
import type { BondCombatLink, OpposingBondCombatEffect } from "@/lib/mascot-bonds";
import { createStanceEngine, type StanceEngine, type StanceReaction } from "./stance-effects";
import { absorbWithShield, getDefenderPullChance, getProvokerDamageMult, getProvokerRedirectMult, getSaboteurProcChance, getSurvivorThreshold, resolveHealWithShield } from "./combat-roles";
import { isUpdate1209Live } from "./update-2026-12-09";
import { createAbilityEngine, emptyAbilityRuntime, type AbilityEngine, type AbilityLineup, type AbilityRuntime, type AbilityStandalone } from "./abilities/combat";
import { STATUS_INFO, type StatusKind } from "./abilities/status";

// ── Types ──────────────────────────────────────────────────────────────────

// Efeitos das posturas desbloqueáveis do combate em andamento (null quando nenhuma está em campo).
let activeStance: StanceEngine<LeagueMascot> | null = null;
// Habilidades passivas do combate em andamento (null quando o modo não as informa).
let activeAbility: AbilityEngine<LeagueMascot> | null = null;

export type LeagueMascot = {
  id: string;
  ownerId: string;
  pokemonId: number;
  types: string[];
  name: string;
  level: number;
  force: number;
  agility: number;
  instinct: number;
  vitality: number;
  charisma: number;
  hp: number;
  combatRole: CombatRole;
  slot: number;
  personality?: string | null;
};

export type LeagueBattleResult = {
  winner: "A" | "B" | "DRAW";
  teamASurvivors: number;
  teamBSurvivors: number;
  teamADamageDealt: number;
  teamBDamageDealt: number;
  teamADamageTaken: number;
  teamBDamageTaken: number;
  log: ArenaTurnLog[];
  rounds: number;
  lineupA: LeagueMascot[];
  lineupB: LeagueMascot[];
  reserveLineupA?: LeagueMascot[];
  reserveEntered?: boolean;
  /** Opt-in authoritative HP after all indirect effects (e.g. Guardian interception). */
  finalHpById?: Record<string, number>;
  /** Estados sofridos e não curados por quem terminou de pé, mesmo que a duração na luta já tenha acabado (só com `startingStatus`). */
  finalStatusById?: Record<string, StatusKind>;
};

export type LeagueCombatOptions = {
  weeklySabotage?: WeeklyLeagueSabotageConfig | null;
  initiativeTeam?: "A" | "B" | null;
  initiativeMascotIds?: string[];
  instinctChaos?: boolean;
  midBattleReroll?: boolean;
  lastMascotVitalityBonus?: number;
  // HP inicial por mascote (World Mode: dano persistente entre batalhas). O
  // valor máximo continua sendo `mascot.hp`; ausente = começa com vida cheia.
  startingHp?: Map<string, number>;
  // Limite de rodadas (World Mode: escaramuças curtas para enfraquecer o
  // selvagem antes da captura). Ausente = 150 (batalha completa).
  maxRounds?: number;
  bondLinks?: BondCombatLink[];
  opposingBondEffects?: OpposingBondCombatEffect[];
  /** Torre solo: segunda dupla entra no mesmo encontro após a queda dos ativos. */
  reserveTeamA?: LeagueMascot[];
  includeFinalHp?: boolean;
  /** Habilidades passivas dos dois times (id do mascote -> habilidade). Ausente = luta sem habilidades. */
  abilities?: AbilityLineup;
  /** Estados alterados com que os mascotes entram (modo Mapa). Exige `abilities`, que pode ser um plano vazio. */
  startingStatus?: Record<string, StatusKind>;
};

function runtimeWithStatus(statuses: Record<string, StatusKind>): AbilityRuntime {
  const runtime = emptyAbilityRuntime();
  for (const [id, kind] of Object.entries(statuses)) {
    const until = STATUS_INFO[kind].duration[1];
    if (kind === "FREEZE") runtime.freeze[id] = { stacks: [{ since: 0, until }], lockRound: null, sourceName: "luta anterior" };
    else runtime.status[id] = { kind, since: 0, until, sourceId: null, sourceName: "luta anterior" };
  }
  return runtime;
}
/** Anota os estados ativos na rodada; quem perdeu o estado antes da hora foi curado e sai da lista. */
function trackStatus(suffered: Map<string, { kind: StatusKind; until: number }>, runtime: AbilityRuntime, round: number) {
  const active = new Map<string, { kind: StatusKind; until: number }>(Object.entries(runtime.status).map(([id, { kind, until }]) => [id, { kind, until }]));
  for (const [id, { stacks }] of Object.entries(runtime.freeze)) if (!active.has(id)) active.set(id, { kind: "FREEZE", until: Math.max(0, ...stacks.map((stack) => stack.until)) });
  for (const [id, { until }] of suffered) if (!active.has(id) && round <= until) suffered.delete(id);
  for (const [id, status] of active) suffered.set(id, status);
}

// ── Helpers ────────────────────────────────────────────────────────────────

function rand(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pick<T>(items: readonly T[]) {
  return items[Math.floor(Math.random() * items.length)];
}

function alive(team: LeagueMascot[], hp: Map<string, number>) {
  return team.filter(m => (hp.get(m.id) ?? 0) > 0);
}

function statTotal(m: LeagueMascot) { return m.force + m.agility + m.instinct + m.vitality + m.charisma; }

// Multiplicador ofensivo por personalidade do atacante (depende de HP atual e
// de estado com memória). O combate roda uma vez; o resultado fica no log.
function personalityOffenseMult(actor: LeagueMascot, target: LeagueMascot, hp: Map<string, number>, hitTaken: Set<string>) {
  const hpPct = (hp.get(actor.id) ?? 0) / actor.hp;
  switch (actor.personality) {
    case "PROUD":       return hpPct > 0.70 ? 1.06 : 1;                                   // acima de 70% de HP
    case "DRAMATIC":    return hpPct < 0.35 ? 1.10 : 1;                                   // perigoso com pouca vida
    case "SERENE":      return 0.96;                                                       // -4% de dano direto
    case "COMPETITIVE": return (target.level > actor.level || statTotal(target) > statTotal(actor)) ? 1.07 : 1;
    case "CURIOUS":     return statTotal(target) >= statTotal(actor) ? 1.05 : 1;          // foco na maior ameaça
    case "TIMID":       return hitTaken.has(actor.id) ? 1.05 : 1;                         // +Instinto após o 1º golpe
    case "CHAOTIC":     return 0.92 + Math.random() * 0.20;                               // volatilidade -8% a +12%
    case "GLUTTON":     return 0.96;                                                       // -4% de dano direto (resiste a controle)
    default:            return 1;
  }
}

// Multiplicador defensivo por personalidade do alvo (dano recebido).
function personalityDefenseMult(target: LeagueMascot, hp: Map<string, number>, hitTaken: Set<string>) {
  const hpPct = (hp.get(target.id) ?? 0) / target.hp;
  if (target.personality === "LAZY" && hpPct > 0.50) return 0.92;                          // protegido quando descansado
  if (target.personality === "TIMID" && !hitTaken.has(target.id)) return 0.90;             // -10% antes do 1º golpe
  return 1;
}

// ── Build mascot from DB data ──────────────────────────────────────────────

export function toLeagueMascot(m: {
  id: string;
  playerId: string;
  pokemonId: number;
  nickname: string | null;
  level: number;
  statForce: number;
  statAgility: number;
  statInstinct: number;
  statVitality: number;
  statCharisma: number;
  speciesNameOverride?: string | null;
  primaryTypeOverride?: string | null;
  secondaryTypeOverride?: string | null;
  personality?: string | null;
  diseasedAt?: Date | string | null;
}, slot: number, role?: string | null): LeagueMascot {
  const combatRole = normalizeCombatRole(role);
  const disease = m.diseasedAt ? 0.6 : 1;
  const effective = (value: number) => Math.max(1, Math.floor(value * disease));
  return {
    id: m.id,
    ownerId: m.playerId,
    pokemonId: m.pokemonId,
    personality: m.personality ?? null,
    name: m.nickname || m.speciesNameOverride || getPokemonName(m.pokemonId),
    types: m.primaryTypeOverride ? [m.primaryTypeOverride, m.secondaryTypeOverride].filter(Boolean) as string[] : getPokemonTypes(m.pokemonId),
    level: m.level,
    force: effective(m.statForce),
    agility: effective(m.statAgility),
    instinct: effective(m.statInstinct),
    vitality: effective(m.statVitality),
    charisma: effective(m.statCharisma),
    hp: Math.max(10, Math.round((55 + m.level * 6 + m.statVitality * 4) * disease)),
    combatRole,
    slot,
  };
}

function typesOf(m: LeagueMascot) { return m.types?.length ? m.types : getPokemonTypes(m.pokemonId); }
function elementOf(m: LeagueMascot) { return typesOf(m)[0] ?? getPokemonElement(m.pokemonId); }

// ── Apply modifier ─────────────────────────────────────────────────────────

export function applyModifier(team: LeagueMascot[], mod: WeeklyModifier | null): LeagueMascot[] {
  if (!mod || mod.effectType === "CLEAN_FIGHT") return team;
  return team.map(m => {
    const types = typesOf(m);
    const copy = { ...m };

    const statMap: Record<string, keyof LeagueMascot> = {
      force: "force", agility: "agility", instinct: "instinct",
      vitality: "vitality", charisma: "charisma",
    };

    if (mod.effectType === "STAT_BOOST" && mod.affectedStats) {
      for (const s of mod.affectedStats) {
        const key = statMap[s];
        if (key && typeof copy[key] === "number" && (copy[key] as number) >= 30) {
          (copy as unknown as Record<string, number>)[key as string] = Math.round((copy[key] as number) * (1 + mod.bonusPct / 100));
        }
      }
    }

    if (mod.effectType === "TYPE_BOOST" && mod.affectedTypes && mod.affectedStats) {
      const match = mod.affectedTypes.some(t => types.includes(t));
      if (match) {
        for (const s of mod.affectedStats) {
          const key = statMap[s];
          if (key && typeof copy[key] === "number") {
            (copy as unknown as Record<string, number>)[key as string] = Math.round((copy[key] as number) * (1 + mod.bonusPct / 100));
          }
        }
      }
    }

    if (mod.effectType === "LEVEL_BOOST" && m.level <= 20) {
      copy.force = Math.round(m.force * (1 + mod.bonusPct / 100));
      copy.agility = Math.round(m.agility * (1 + mod.bonusPct / 100));
      copy.instinct = Math.round(m.instinct * (1 + mod.bonusPct / 100));
      copy.vitality = Math.round(m.vitality * (1 + mod.bonusPct / 100));
      copy.charisma = Math.round(m.charisma * (1 + mod.bonusPct / 100));
    }

    copy.hp = Math.max(10, Math.round(55 + copy.level * 6 + copy.vitality * 4));
    return copy;
  });
}

export function applyWeeklyLeagueSabotage(team: LeagueMascot[], sabotage: WeeklyLeagueSabotageConfig | null | undefined): LeagueMascot[] {
  if (!sabotage) return team;
  const affectedSlots = new Set(sabotage.affectedSlots);
  const affectedStats = new Set(sabotage.affectedStats);

  return team.map((m) => {
    if (!affectedSlots.has(m.slot)) return m;
    const copy = { ...m };

    if (affectedStats.has("force")) copy.force = Math.max(1, Math.round(copy.force * sabotage.statMultiplier));
    if (affectedStats.has("agility")) copy.agility = Math.max(1, Math.round(copy.agility * sabotage.statMultiplier));
    if (affectedStats.has("instinct")) copy.instinct = Math.max(1, Math.round(copy.instinct * sabotage.statMultiplier));
    if (affectedStats.has("vitality")) copy.vitality = Math.max(1, Math.round(copy.vitality * sabotage.statMultiplier));
    if (affectedStats.has("charisma")) copy.charisma = Math.max(1, Math.round(copy.charisma * sabotage.statMultiplier));
    copy.hp = Math.max(10, Math.round(55 + copy.level * 6 + copy.vitality * 4));
    return copy;
  });
}

// ── Apply items ────────────────────────────────────────────────────────────

export function applyItems(
  team: LeagueMascot[],
  opponentTeam: LeagueMascot[],
  selfItems: LeagueItemDef[],
  opponentItems: LeagueItemDef[],
): { team: LeagueMascot[]; opponentTeam: LeagueMascot[] } {
  let t = team.map(m => ({ ...m }));
  let o = opponentTeam.map(m => ({ ...m }));

  for (const item of selfItems) {
    switch (item.effectCode) {
      case "CAPTAIN_BAND": {
        const slot1 = t.find(m => m.slot === 1);
        if (slot1) {
          slot1.force = Math.round(slot1.force * 1.04);
          slot1.agility = Math.round(slot1.agility * 1.04);
          slot1.instinct = Math.round(slot1.instinct * 1.04);
          slot1.vitality = Math.round(slot1.vitality * 1.04);
          slot1.charisma = Math.round(slot1.charisma * 1.04);
          slot1.hp = Math.max(10, Math.round(55 + slot1.level * 6 + slot1.vitality * 4));
        }
        break;
      }
      case "FORMATION_WHISTLE":
        for (const m of t) m.agility = Math.round(m.agility * 1.05);
        break;
      case "BENCH_SHIELD":
        for (const m of t.filter(x => x.slot >= 5)) m.vitality = Math.round(m.vitality * 1.06);
        break;
      case "CHEER_FLAG":
        for (const m of t.filter(x => x.charisma >= Math.max(x.force, x.agility, x.instinct, x.vitality)))
          m.charisma = Math.round(m.charisma * 1.05);
        break;
      case "ANALYSIS_LANTERN":
        for (const m of t.filter(x => ["OPPORTUNIST", "SCOUT", "SABOTEUR"].includes(x.combatRole)))
          m.instinct = Math.round(m.instinct * 1.05);
        break;
      case "ROUND_BOOTS":
        for (const m of t.filter(x => x.agility >= 25)) {
          m.agility = Math.round(m.agility * 1.05);
        }
        break;
      case "LOCKER_TONIC":
        for (const m of t) m.hp = Math.round(m.hp * 1.05);
        break;
      case "ENGUICA_STRATEGY":
        // Handled at modifier level — reduces penalty impact by 20%
        // (applied in applyModifier if penalty flag is set; here we mark the team)
        break;
    }
  }

  for (const item of opponentItems) {
    switch (item.effectCode) {
      case "CONFUSION_SPRAY":
        for (const m of o) m.agility = Math.round(m.agility * 0.95);
        break;
      case "FIELD_SAND":
        for (const m of o) m.agility = Math.round(m.agility * 0.95);
        break;
      case "ANNOYING_WHISTLE":
        for (const m of o.filter(x => ["ENCOURAGER", "HEALER", "PROVOKER"].includes(x.combatRole)))
          m.charisma = Math.round(m.charisma * 0.95);
        break;
      case "EMBARRASSING_TAPE": {
        const target = pick(o);
        if (target) target.agility = Math.round(target.agility * 0.94);
        break;
      }
      case "PROVOCATION_TICKET": {
        const strongest = [...o].sort((a, b) => b.force - a.force)[0];
        if (strongest) {
          strongest.force = Math.round(strongest.force * 1.04);
          strongest.vitality = Math.round(strongest.vitality * 0.94);
          strongest.hp = Math.max(10, Math.round(55 + strongest.level * 6 + strongest.vitality * 4));
        }
        break;
      }
      case "WRONG_SIGN": {
        const slot1 = o.find(m => m.slot === 1);
        if (slot1) slot1.instinct = Math.round(slot1.instinct * 0.92);
        break;
      }
      case "EVIL_EYE":
        for (const m of o) m.instinct = Math.round(m.instinct * 0.95);
        break;
      case "CROWD_NOISE":
        for (const m of o) {
          m.agility = Math.round(m.agility * 0.96);
          m.instinct = Math.round(m.instinct * 0.96);
        }
        break;
    }
  }

  return { team: t, opponentTeam: o };
}

// ── Main combat simulation ─────────────────────────────────────────────────

export function runLeagueCombat(
  teamA: LeagueMascot[],
  teamB: LeagueMascot[],
  modifier: WeeklyModifier | null = null,
  itemsA: LeagueItemDef[] = [],
  itemsB: LeagueItemDef[] = [],
  options: LeagueCombatOptions = {},
): LeagueBattleResult {
  let a = applyWeeklyLeagueSabotage(applyModifier(teamA, modifier), options.weeklySabotage);
  let b = applyWeeklyLeagueSabotage(applyModifier(teamB, modifier), options.weeklySabotage);

  const appliedA = applyItems(a, b, itemsA, itemsB);
  a = appliedA.team;
  b = appliedA.opponentTeam;
  const appliedB = applyItems(b, a, itemsB, itemsA);
  b = appliedB.team;
  const initialA = a;
  const reserveTeamA = options.reserveTeamA?.length
    ? applyItems(
        applyWeeklyLeagueSabotage(applyModifier(options.reserveTeamA, modifier), options.weeklySabotage),
        b, itemsA, itemsB,
      ).team
    : null;
  if (reserveTeamA) {
    const occupied = new Set([...a, ...b].map((mascot) => mascot.id));
    if (reserveTeamA.some((mascot) => occupied.has(mascot.id)) ||
        new Set(reserveTeamA.map((mascot) => mascot.id)).size !== reserveTeamA.length)
      throw new Error("Reservas repetidas na formação de combate.");
  }

  const log: ArenaTurnLog[] = [];
  const bondLinks = options.bondLinks ?? [];
  const opposingBondEffects = options.opposingBondEffects ?? [];
  const opposingBondHits = new Map<string, number>();
  for (const link of bondLinks) {
    const first = [...a, ...b].find((mascot) => mascot.id === link.mascotAId);
    const second = [...a, ...b].find((mascot) => mascot.id === link.mascotBId);
    if (!first || !second) continue;
    log.push({
      turn: 0, actorId: first.id, actorName: first.name, actorOwnerId: first.ownerId, actorPokemonId: first.pokemonId, actorLevel: first.level,
      targetId: second.id, targetName: second.name, targetOwnerId: second.ownerId, targetPokemonId: second.pokemonId, targetLevel: second.level,
      action: "DEFEND", damage: 0, attackerType: elementOf(first), defenderType: elementOf(second), multiplier: 1, advantageApplied: false,
      actorRole: getCombatRoleLabel(first.combatRole), targetRole: getCombatRoleLabel(second.combatRole),
      effect: `LAÇO:${link.kind}:${link.label}: ${link.damagePct > 0 ? "+" : ""}${link.damagePct}% de dano${link.defensePct ? ` e ${link.defensePct > 0 ? "-" : "+"}${Math.abs(link.defensePct)}% de dano recebido` : ""}.`,
    });
  }
  for (const effect of opposingBondEffects) {
    const first = [...a, ...b].find((mascot) => mascot.id === effect.attackerId);
    const second = [...a, ...b].find((mascot) => mascot.id === effect.targetId);
    if (!first || !second) continue;
    const pairKey = [first.id, second.id].sort().join(":");
    if (!log.some((entry) => entry.effect?.startsWith("LAÇO:OPONENTES:") && [entry.actorId, entry.targetId].sort().join(":") === pairKey)) log.push({ turn: 0, actorId: first.id, actorName: first.name, actorOwnerId: first.ownerId, actorPokemonId: first.pokemonId, actorLevel: first.level, targetId: second.id, targetName: second.name, targetOwnerId: second.ownerId, targetPokemonId: second.pokemonId, targetLevel: second.level, action: "DEFEND", damage: 0, attackerType: elementOf(first), defenderType: elementOf(second), multiplier: 1, advantageApplied: false, actorRole: getCombatRoleLabel(first.combatRole), targetRole: getCombatRoleLabel(second.combatRole), effect: `LAÇO:OPONENTES:${effect.label}: ${effect.damagePct > 0 ? "+" : ""}${effect.damagePct}% de dano${effect.directHitLimit ? ` nos ${effect.directHitLimit} primeiro(s) confronto(s) direto(s)` : " contra este mascote"}.` });
  }
  if (options.weeklySabotage) {
    const percent = Math.round((1 - options.weeklySabotage.statMultiplier) * 100);
    const slots = options.weeklySabotage.affectedSlots.join(", ");
    const effect = `Ordem da Trapaca: slots ${slots} lutam com -${percent}% nos atributos.`;
    const affected = [...a, ...b].filter((mascot) => options.weeklySabotage?.affectedSlots.includes(mascot.slot));
    for (const mascot of affected) {
      log.push({
        turn: 0,
        actorId: mascot.id,
        actorName: mascot.name,
        actorOwnerId: mascot.ownerId,
        actorPokemonId: mascot.pokemonId,
        actorLevel: mascot.level,
        targetId: mascot.id,
        targetName: mascot.name,
        targetOwnerId: mascot.ownerId,
        targetPokemonId: mascot.pokemonId,
        targetLevel: mascot.level,
        action: "DEFEND",
        damage: 0,
        attackerType: elementOf(mascot),
        defenderType: elementOf(mascot),
        multiplier: 1,
        advantageApplied: false,
        actorRole: getCombatRoleLabel(mascot.combatRole),
        targetRole: getCombatRoleLabel(mascot.combatRole),
        effect,
      });
    }
  }

  const hp = new Map<string, number>();
  for (const m of [...a, ...b])
    hp.set(
      m.id,
      options.startingHp
        ? Math.max(0, Math.min(m.hp, options.startingHp.get(m.id) ?? m.hp))
        : m.hp,
    );

  const debuffs = new Map<string, Partial<Record<"force" | "agility" | "instinct" | "vitality", number>>>();
  const st = createStanceEngine<LeagueMascot>(hp, { A: [...a, ...(reserveTeamA ?? [])], B: b });
  activeStance = st;
  const everyone = () => [...a, ...b, ...(reserveTeamA ?? [])];
  const pushStanceLog = (r: StanceReaction) => {
    const by = everyone().find((m) => m.id === r.actorId); const to = everyone().find((m) => m.id === r.targetId);
    if (!by || !to) return;
    log.push({
      turn: actionNum, round, actorId: by.id, actorName: by.name, actorOwnerId: by.ownerId, actorPokemonId: by.pokemonId, actorLevel: by.level,
      targetId: to.id, targetName: to.name, targetOwnerId: to.ownerId, targetPokemonId: to.pokemonId, targetLevel: to.level,
      action: r.kind === "HEAL" ? "HEAL" : "ATTACK", damage: r.amount, ...(ab ? { targetHpAfter: r.hpAfter } : {}), attackerType: elementOf(by), defenderType: elementOf(to),
      multiplier: 1, advantageApplied: false, typeStep: 0, typeDelta: 0,
      actorRole: getCombatRoleLabel(by.combatRole), targetRole: getCombatRoleLabel(to.combatRole), effect: r.text, reaction: true,
    });
    actionNum++;
    // Liquid Ooze: roubo de vida da postura Sanguinário também é punido.
    if (ab && r.kind === "HEAL" && r.actorId === r.targetId) { ab.onLifesteal(by, r.amount); flushAbilityLog(); }
  };
  const ab: AbilityEngine<LeagueMascot> | null = options.abilities
    ? createAbilityEngine<LeagueMascot>(options.abilities, { attackers: a, defenders: b, hp, debuffs, rand: Math.random, typesOf, getRound: () => round }, options.startingStatus && runtimeWithStatus(options.startingStatus))
    : null;
  activeAbility = ab;
  const suffered = new Map<string, { kind: StatusKind; until: number }>();
  const pushAbilityLog = (e: AbilityStandalone<LeagueMascot>) => {
    const by = e.actor; const to = e.target ?? e.actor;
    log.push({
      turn: actionNum, round, actorId: by.id, actorName: by.name, actorOwnerId: by.ownerId, actorPokemonId: by.pokemonId, actorLevel: by.level,
      targetId: to.id, targetName: to.name, targetOwnerId: to.ownerId, targetPokemonId: to.pokemonId, targetLevel: to.level,
      action: "ABILITY", damage: e.heal ?? 0, targetHpAfter: e.hpAfter, attackerType: elementOf(by), defenderType: elementOf(to),
      multiplier: 1, advantageApplied: false,
      actorRole: getCombatRoleLabel(by.combatRole), targetRole: getCombatRoleLabel(to.combatRole), effect: e.text,
      ...(e.events?.length ? { debuffEvents: e.events } : {}),
      ...(e.transform ? { transform: e.transform } : {}),
    });
  };
  const flushAbilityLog = () => { for (const e of ab?.flushStandalone() ?? []) pushAbilityLog(e); };
  const healCount = new Map<string, number>();
  const survivorUsed = new Set<string>();
  // Atualização 09/12: ações de suporte canceladas pelo Sabotador e escudo de cura excedente.
  const supportCancel = new Map<string, number>();
  const healShield = new Map<string, number>();
  const consumeSupportCancel = (id: string) => {
    const n = supportCancel.get(id) ?? 0;
    if (n <= 0) return false;
    supportCancel.set(id, n - 1);
    return true;
  };
  const lastMascotBoostUsed = new Set<"A" | "B">();
  let midBattleRerolled = false;
  const duelistLock = new Map<string, string>();
  // Estado para efeitos de personalidade com memória:
  const hitTaken = new Set<string>();                 // mascote já sofreu o 1º golpe (Tímido)
  const dramaticSaveUsed = new Set<string>();          // Dramático já usou a sobrevivência (1x/batalha)
  const travessoFirstHit = new Set<string>();          // "actorId:targetId" já teve o 1º ataque (Travesso)
  // Brincalhão: ao entrar, 12% de chance de dar +5% de Agilidade ao time por 2 rounds.
  const playfulRoll = (team: LeagueMascot[]) => team.filter(m => m.personality === "PLAYFUL").some(() => Math.random() < 0.50);
  const playfulTeamBuff: Record<"A" | "B", boolean> = { A: playfulRoll(a), B: playfulRoll(b) };
  // Leal: escolhe um aliado para proteger (maior Carisma do time, exceto ele).
  const loyalAlly = new Map<string, LeagueMascot>();
  for (const team of [a, b]) for (const m of team) {
    if (m.personality !== "LOYAL") continue;
    const mate = team.filter(x => x.id !== m.id).sort((x, y) => y.charisma - x.charisma)[0];
    if (mate) loyalAlly.set(m.id, mate);
  }
  let round = 1;
  let actionNum = 1;
  let totalDmgA = 0;
  let totalDmgB = 0;
  let reserveEntered = false;
  const availableReserve = () => reserveTeamA?.some((mascot) =>
    (options.startingHp?.get(mascot.id) ?? mascot.hp) > 0) ?? false;

  const roundCap = reserveTeamA
    ? Math.max(1, Math.min(180, options.maxRounds ?? 180))
    : Math.max(1, Math.min(150, options.maxRounds ?? 150));
  ab?.onBattleStart();
  flushAbilityLog();
  while (alive(b, hp).length > 0 && round <= roundCap &&
    (alive(a, hp).length > 0 || (!reserveEntered && availableReserve()))) {
    if (alive(a, hp).length === 0 && reserveTeamA && !reserveEntered) {
      reserveEntered = true;
      a = reserveTeamA;
      for (const mascot of a)
        hp.set(mascot.id, options.startingHp
          ? Math.max(0, Math.min(mascot.hp, options.startingHp.get(mascot.id) ?? mascot.hp))
          : mascot.hp);
      // Estado do inimigo, efeitos e contadores permanecem no mesmo combate.
      playfulTeamBuff.A = playfulRoll(a);
      for (const mascot of a) {
        if (mascot.personality !== "LOYAL") continue;
        const mate = a.filter((candidate) => candidate.id !== mascot.id)
          .sort((left, right) => right.charisma - left.charisma)[0];
        if (mate) loyalAlly.set(mascot.id, mate);
      }
      const herald = a.find((mascot) => (hp.get(mascot.id) ?? 0) > 0)!;
      log.push({
        turn: actionNum++, actorId: herald.id, actorName: herald.name,
        actorOwnerId: herald.ownerId, actorPokemonId: herald.pokemonId,
        actorLevel: herald.level, targetId: herald.id, targetName: herald.name,
        targetOwnerId: herald.ownerId, targetPokemonId: herald.pokemonId,
        targetLevel: herald.level, action: "DEFEND", damage: 0,
        attackerType: elementOf(herald), defenderType: elementOf(herald),
        multiplier: 1, advantageApplied: false,
        actorRole: getCombatRoleLabel(herald.combatRole),
        targetRole: getCombatRoleLabel(herald.combatRole),
        effect: "Reservas da Torre entraram no mesmo combate após a queda dos dois ativos.",
      });
    }
    if (options.lastMascotVitalityBonus) {
      for (const [side, team] of [["A", a], ["B", b]] as const) {
        const standing = alive(team, hp);
        if (standing.length === 1 && !lastMascotBoostUsed.has(side)) {
          const mascot = standing[0];
          const bonus = options.lastMascotVitalityBonus;
          mascot.vitality += bonus;
          mascot.hp += bonus * 4;
          hp.set(mascot.id, (hp.get(mascot.id) ?? 0) + bonus * 4);
          lastMascotBoostUsed.add(side);
          log.push({
            turn: actionNum++, actorId: mascot.id, actorName: mascot.name, actorOwnerId: mascot.ownerId, actorPokemonId: mascot.pokemonId, actorLevel: mascot.level,
            targetId: mascot.id, targetName: mascot.name, targetOwnerId: mascot.ownerId, targetPokemonId: mascot.pokemonId, targetLevel: mascot.level,
            action: "DEFEND", damage: 0, attackerType: elementOf(mascot), defenderType: elementOf(mascot),
            multiplier: 1, advantageApplied: false, actorRole: getCombatRoleLabel(mascot.combatRole), targetRole: getCombatRoleLabel(mascot.combatRole),
            effect: `Virada Final: ${mascot.name} recebeu +${bonus} de Vitalidade e ${bonus * 4} HP por ser o último mascote da equipe.`,
          });
        }
      }
    }

    if (options.midBattleReroll && !midBattleRerolled && round >= 4) {
      const statKeys = ["force", "agility", "instinct", "vitality", "charisma"] as const;
      for (const mascot of [...alive(a, hp), ...alive(b, hp)]) {
        const stat = pick(statKeys);
        const delta = rand(-20, 20);
        mascot[stat] = Math.max(1, mascot[stat] + delta);
        log.push({
          turn: actionNum++, actorId: mascot.id, actorName: mascot.name, actorOwnerId: mascot.ownerId, actorPokemonId: mascot.pokemonId, actorLevel: mascot.level,
          targetId: mascot.id, targetName: mascot.name, targetOwnerId: mascot.ownerId, targetPokemonId: mascot.pokemonId, targetLevel: mascot.level,
          action: "DEFEND", damage: 0, attackerType: elementOf(mascot), defenderType: elementOf(mascot),
          multiplier: 1, advantageApplied: false, actorRole: getCombatRoleLabel(mascot.combatRole), targetRole: getCombatRoleLabel(mascot.combatRole),
          effect: `Pane na Arena: ${mascot.name} teve ${stat} ${delta >= 0 ? `aumentado em ${delta}` : `reduzido em ${Math.abs(delta)}`}.`,
        });
      }
      midBattleRerolled = true;
    }

    if (ab && options.startingStatus) trackStatus(suffered, ab.snapshot(), round);
    ab?.onRoundStart(round);
    flushAbilityLog();
    st?.roundStart(round, debuffs);
    const aAlive = alive(a, hp);
    const bAlive = alive(b, hp);
    const all = [
      ...aAlive.map(m => ({ mascot: m, side: "A" as const })),
      ...bAlive.map(m => ({ mascot: m, side: "B" as const })),
    ];
    const priorityIds = new Set(options.initiativeMascotIds ?? []);
    all.sort((x, y) => {
      const xPriority = priorityIds.has(x.mascot.id) ? 2 : options.initiativeTeam === x.side ? 1 : 0;
      const yPriority = priorityIds.has(y.mascot.id) ? 2 : options.initiativeTeam === y.side ? 1 : 0;
      return yPriority - xPriority || getStat(y.mascot, debuffs, "agility") - getStat(x.mascot, debuffs, "agility") + rand(-3, 3);
    });

    for (const entry of all) {
      if ((hp.get(entry.mascot.id) ?? 0) <= 0) continue;
      const actor = entry.mascot;
      const enemyTeam = entry.side === "A" ? b : a;
      // Agilidade efetiva para as ações extras: Elétrico (mais no 1º round) e
      // Brincalhão (buff de time nos 2 primeiros rounds).
      let effAgility = getStat(actor, debuffs, "agility");
      if (actor.personality === "ELECTRIC") effAgility *= round === 1 ? 1.12 : 1.05;
      if (round <= 2 && playfulTeamBuff[entry.side]) effAgility *= 1.05;
      const actionProfile = getCombatActionsPerRound(effAgility, alive(enemyTeam, hp).map((m) => getStat(m, debuffs, "agility")));

      for (let actionIndex = 0; actionIndex < actionProfile.actions; actionIndex++) {
      // Uma ação anterior do ciclo pode alterar o estado da luta. Nunca deixe
      // um ator nocauteado prosseguir nem reutilize um alvo já eliminado.
      if ((hp.get(actor.id) ?? 0) <= 0) break;
      const opponents = alive(enemyTeam, hp);
      const allies = entry.side === "A" ? a : b;
      if (opponents.length === 0) break;

      // Habilidades: estados alterados (queimadura, sono, paralisia...) e efeitos do início da ação.
      if (ab) {
        const start = ab.onActionStart(actor, actionIndex);
        flushAbilityLog();
        if ((hp.get(actor.id) ?? 0) <= 0) break;
        if (start.skip) { actionNum++; continue; }
      }

      // HEALER action
      if (actor.combatRole === "HEALER") {
        const count = healCount.get(actor.id) ?? 0;
        const maxHeals = 2 + Math.floor((actor.charisma + actor.vitality) / 40);
        if (count < maxHeals) {
          const wounded = allies.filter(m => m.id !== actor.id && (hp.get(m.id) ?? 0) > 0 && (hp.get(m.id) ?? 0) < m.hp);
          if (wounded.length > 0 && consumeSupportCancel(actor.id)) {
            log.push({
              turn: actionNum, round, actorId: actor.id, actorName: actor.name, actorOwnerId: actor.ownerId, actorPokemonId: actor.pokemonId, actorLevel: actor.level,
              targetId: actor.id, targetName: actor.name, targetOwnerId: actor.ownerId, targetPokemonId: actor.pokemonId, targetLevel: actor.level,
              action: "HEAL", damage: 0,
              attackerType: elementOf(actor), defenderType: elementOf(actor),
              multiplier: 1, advantageApplied: false,
              actorRole: getCombatRoleLabel(actor.combatRole), targetRole: getCombatRoleLabel(actor.combatRole),
              effect: `Sabotador inimigo interferiu: a cura de ${actor.name} foi cancelada.`,
            });
            actionNum++;
            continue;
          }
          if (wounded.length > 0) {
            wounded.sort((x, y) => (hp.get(x.id) ?? 0) - (hp.get(y.id) ?? 0));
            const target = wounded[0];
            const healSupp = saboteurSuppression(opponents, hp, actor);
            const heal = Math.max(1, Math.round(getHealerHealAmount(actor) * (1 - healSupp) * (st?.healFactor(target.id) ?? 1)));
            const healed = resolveHealWithShield(hp.get(target.id) ?? 0, target.hp, heal, healShield.get(target.id) ?? 0);
            hp.set(target.id, healed.newHp);
            if (healed.shieldGained > 0) healShield.set(target.id, healed.shield);
            healCount.set(actor.id, count + 1);
            log.push({
              turn: actionNum, round, actorId: actor.id, actorName: actor.name, actorOwnerId: actor.ownerId, actorPokemonId: actor.pokemonId, actorLevel: actor.level,
              targetId: target.id, targetName: target.name, targetOwnerId: target.ownerId, targetPokemonId: target.pokemonId, targetLevel: target.level,
              action: "HEAL", damage: heal, ...(ab ? { targetHpAfter: healed.newHp } : {}),
              attackerType: elementOf(actor), defenderType: elementOf(target),
              multiplier: 1, advantageApplied: false,
              actorRole: getCombatRoleLabel(actor.combatRole), targetRole: getCombatRoleLabel(target.combatRole),
              effect: `Cuidador ${actor.name} curou ${target.name} em ${heal} HP (${count + 1}/${maxHeals}).${healed.shieldGained > 0 ? ` Cura excedente virou escudo de ${healed.shieldGained}.` : ""}${actionIndex > 0 ? ` Ação extra por Agilidade (${actionIndex + 1}/${actionProfile.actions}).` : ""}`,
            });
            actionNum++;
            continue;
          }
        }
      }

      // Target selection
      let target: LeagueMascot;
      if (actor.combatRole === "DUELIST" && duelistLock.has(actor.id)) {
        const locked = opponents.find(m => m.id === duelistLock.get(actor.id));
        target = locked ?? selectTarget(actor, opponents, hp);
      } else {
        target = selectTarget(actor, opponents, hp);
      }
      if (actor.combatRole === "DUELIST") duelistLock.set(actor.id, target.id);

      const abilityNotes: string[] = [];
      // PROVOKER redirect
      const provokers = opponents.filter(m => m.combatRole === "PROVOKER" && m.id !== target.id && (hp.get(m.id) ?? 0) > 0);
      let provoked = false;
      if (provokers.length > 0) {
        const p = provokers[0];
        const chance = getProvokerChance(p.charisma, p.instinct) * (1 - saboteurSuppression(allies, hp, p));
        if (Math.random() < chance && !consumeSupportCancel(p.id)) {
          // Habilidades: Hélice/Valente ignoram o Provocador (chance).
          const ignored = ab?.ignoresProvoker(actor);
          if (ignored) abilityNotes.push(ignored);
          else { target = p; provoked = true; }
        }
      }

      // Proteção adicional para futuras posturas que redirecionem alvos.
      if ((hp.get(target.id) ?? 0) <= 0) {
        const refreshedOpponents = alive(enemyTeam, hp);
        if (refreshedOpponents.length === 0) break;
        target = selectTarget(actor, refreshedOpponents, hp);
      }

      if (ab) {
        // A liga não tem a ação "defender" da Arena: a defesa preparada arma com as mesmas chances de lá.
        if (Math.random() < (actor.combatRole === "DEFENDER" ? 0.2 : actor.combatRole === "GUARDIAN" ? 0.15 : 0.1)) abilityNotes.push(...ab.onDefend(actor));
        // Apaixonado pode impedir o ataque; Para-raios pode desviar o golpe.
        if (ab.onTargetChosen(actor, target).cancel) { flushAbilityLog(); actionNum++; continue; }
        const redirect = ab.maybeRedirect(actor, target);
        if (redirect) { target = redirect.target; abilityNotes.push(redirect.note); }
      }

      // Posturas desbloqueáveis: podem trocar o alvo (Explosivo, Comandante, Estrategista) e somar dano.
      let stanceRawAdd = 0, stanceDmgMult = 1;
      const stanceNotes: string[] = [];
      if (st) {
        const begin = st.beginAttack(actor, opponents, target);
        stanceNotes.push(...begin.notes);
        if (begin.target) { target = begin.target; provoked = false; }
        stanceRawAdd = begin.rawAdd; stanceDmgMult = begin.dmgMult;
      }

      const attackerType = elementOf(actor);
      const defenderType = elementOf(target);
      const typeStep = getTypeAdvantageStep(typesOf(actor), typesOf(target));
      const multiplier = 1 + typeStep * 0.2;

      const force = getStat(actor, debuffs, "force");
      const instinct = getStat(actor, debuffs, "instinct");
      const vitality = getStat(target, debuffs, "vitality");

      let chaosCritical = false;
      if (options.instinctChaos) {
        const missChance = Math.min(0.24, 0.04 + instinct / 700);
        if (Math.random() < missChance) {
          log.push({
            turn: actionNum++, actorId: actor.id, actorName: actor.name, actorOwnerId: actor.ownerId, actorPokemonId: actor.pokemonId, actorLevel: actor.level,
            targetId: target.id, targetName: target.name, targetOwnerId: target.ownerId, targetPokemonId: target.pokemonId, targetLevel: target.level,
            action: "ATTACK", damage: 0, attackerType, defenderType, multiplier, advantageApplied: multiplier > 1,
            actorRole: getCombatRoleLabel(actor.combatRole), targetRole: getCombatRoleLabel(target.combatRole),
            effect: `Instinto Confuso: ${actor.name} errou o ataque (${Math.round(missChance * 100)}% de risco).`,
          });
          continue;
        }
        chaosCritical = Math.random() < Math.min(0.38, 0.08 + instinct / 500);
      }

      let encourage = aliveEncourageBonus(allies, hp, opponents, consumeSupportCancel);
      let scoutBonus = aliveScoutBonus(allies, hp);
      if (ab) {
        const mods = ab.buffMods({ actor, target, encourage, scout: scoutBonus });
        encourage = mods.encourage; scoutBonus = mods.scout; abilityNotes.push(...mods.notes);
      }
      const abilityAtk = ab?.attackBonus({ actor, target, multiplier, isLastOfSide: all.filter((e) => e.side === entry.side).at(-1)?.mascot.id === actor.id });
      const abilityDef = ab?.defense({ actor, target, multiplier });
      abilityNotes.push(...(abilityAtk?.notes ?? []), ...(abilityDef?.notes ?? []));
      const duelistMult = actor.combatRole === "DUELIST" && duelistLock.get(actor.id) === target.id ? 1.12 : 1;
      const survivorDmg = actor.combatRole === "SURVIVOR" && ((hp.get(actor.id) ?? 0) / actor.hp) < getSurvivorThreshold() ? 1.15 : 1;
      const survivorDef = target.combatRole === "SURVIVOR" && ((hp.get(target.id) ?? 0) / target.hp) < getSurvivorThreshold() ? 0.75 : 1;

      const roleMult = roleDamageMult(actor, target);
      const persOff = personalityOffenseMult(actor, target, hp, hitTaken);
      const persDef = personalityDefenseMult(target, hp, hitTaken);
      // Leal: enquanto o aliado protegido estiver vivo e abaixo de 35% de HP,
      // recebe +5%. Sempre mostra claramente quem é o aliado no replay.
      const loyalMate = loyalAlly.get(actor.id);
      let loyalMult = 1; let loyalNote: string | null = null;
      if (loyalMate) {
        const mateHp = hp.get(loyalMate.id) ?? 0;
        if (mateHp > 0 && mateHp / loyalMate.hp < 0.35) { loyalMult = 1.05; loyalNote = `🤝 Leal ${actor.name} defende ${loyalMate.name} em perigo (+5%).`; }
        else loyalNote = `🤝 Leal ${actor.name} protege ${loyalMate.name}.`;
      }
      const raw = (force * 1.8 + actor.level * 2 + instinct * 0.7 + rand(0, 12))
        * (1 + encourage + scoutBonus) * roleMult * duelistMult * survivorDmg * persOff * loyalMult * (1 + (abilityAtk?.off ?? 0)) * stanceDmgMult + stanceRawAdd;
      const mitigation = (vitality * 0.8 + target.level) * (1 - (abilityAtk?.ignore ?? 0));
      // Mitigação fixa sai antes das porcentagens (tipo e função defensiva), senão
      // ela come quase todo golpe já reduzido e o dano despenca para ~0.
      const defMult = roleDefenseMult(target) * (abilityDef?.factor ?? 1);
      const afterArmor = Math.max(0, raw - mitigation);
      let damage = Math.max(1, Math.round(afterArmor * multiplier * defMult * survivorDef * persDef));
      // Dano paralelo SEM vantagem/resistência de tipo, p/ medir quanto o tipo
      // somou/removeu (mostrado entre parênteses no log/replay).
      let damageNeutral = Math.max(1, Math.round(afterArmor * defMult * survivorDef * persDef));
      // Habilidades: Golpe duplo soma um segundo impacto.
      if (abilityAtk?.extraHit) {
        damage += Math.max(1, Math.round(damage * abilityAtk.extraHit));
        damageNeutral += Math.max(1, Math.round(damageNeutral * abilityAtk.extraHit));
      }
      const eligibleBondFamilies = (mascotId: string) => {
        const eligible = bondLinks.filter((link) => (link.mascotAId === mascotId || link.mascotBId === mascotId) && (hp.get(link.mascotAId === mascotId ? link.mascotBId : link.mascotAId) ?? 0) > 0);
        const friendship = eligible.filter((link) => ["COLLEAGUE", "FRIEND", "SUPER_FRIEND"].includes(link.kind)).sort((a, b) => (b.damagePct + b.defensePct) - (a.damagePct + a.defensePct))[0];
        const rivalry = eligible.filter((link) => ["RIVAL", "ENEMY", "NEMESIS"].includes(link.kind)).sort((a, b) => (b.damagePct + Math.abs(b.defensePct)) - (a.damagePct + Math.abs(a.defensePct)))[0];
        return [friendship, rivalry].filter((link): link is BondCombatLink => Boolean(link));
      };
      // Amizades repetidas e rivalidades repetidas não empilham. Porém, a
      // melhor de cada família pode atuar ao mesmo tempo e todas as duplas
      // continuam registradas para consulta no replay.
      const offensiveBondPct = eligibleBondFamilies(actor.id).reduce((sum, link) => sum + link.damagePct, 0);
      const defensiveBondPct = eligibleBondFamilies(target.id).reduce((sum, link) => sum + link.defensePct, 0);
      if (offensiveBondPct) { const f = 1 + offensiveBondPct / 100; damage = Math.max(1, Math.round(damage * f)); damageNeutral = Math.max(1, Math.round(damageNeutral * f)); }
      if (defensiveBondPct) { const f = 1 - defensiveBondPct / 100; damage = Math.max(1, Math.round(damage * f)); damageNeutral = Math.max(1, Math.round(damageNeutral * f)); }
      const opposingBond = opposingBondEffects.find((effect) => effect.attackerId === actor.id && effect.targetId === target.id);
      if (opposingBond) {
        const key = `${actor.id}:${target.id}`;
        const hits = opposingBondHits.get(key) ?? 0;
        if (opposingBond.directHitLimit === null || hits < opposingBond.directHitLimit) { const f = 1 + opposingBond.damagePct / 100; damage = Math.max(1, Math.round(damage * f)); damageNeutral = Math.max(1, Math.round(damageNeutral * f)); }
        opposingBondHits.set(key, hits + 1);
      }
      if (chaosCritical) { damage = Math.max(1, Math.round(damage * 1.5)); damageNeutral = Math.max(1, Math.round(damageNeutral * 1.5)); }
      // Acerto crítico (mecânica padrão): Instinto + Carisma, +15% de dano.
      const crit = rollCritical(instinct, actor.charisma ?? 0, Math.random);
      if (crit.hit) { damage = Math.max(1, Math.round(damage * (1 + CRIT_DAMAGE_BONUS))); damageNeutral = Math.max(1, Math.round(damageNeutral * (1 + CRIT_DAMAGE_BONUS))); }
      if (provoked) { const pm = getProvokerRedirectMult(); damage = Math.round(damage * pm); damageNeutral = Math.round(damageNeutral * pm); }
      // Quanto o tipo somou (+) ou removeu (−) do dano deste golpe.
      const typeDelta = damage - damageNeutral;

      // GUARDIAN intercept
      const guardians = (entry.side === "A" ? b : a).filter(m => m.combatRole === "GUARDIAN" && m.id !== target.id && (hp.get(m.id) ?? 0) > 0);
      let guardianEffect: string | null = null;
      let guardianIntercept: { mascotId: string; damage: number } | undefined;
      let guardianKnockedOut = false;
      if (guardians.length > 0) {
        const g = guardians[0];
        const absorbPct = getGuardianIntercept(g.vitality, g.charisma);
        const absorbed = Math.round(damage * absorbPct);
        damage -= absorbed;
        guardianIntercept = { mascotId: g.id, damage: Math.min(hp.get(g.id) ?? 0, absorbed) };
        hp.set(g.id, Math.max(0, (hp.get(g.id) ?? 0) - absorbed));
        guardianKnockedOut = (hp.get(g.id) ?? 0) === 0;
        guardianEffect = `Guardião ${g.name} absorveu ${absorbed} de dano.`;
        const extra = ab?.guardianExtra(g, damage, target);
        if (extra) { damage = extra.damage; if (extra.note) abilityNotes.push(extra.note); }
      }

      if (st) { const pre = st.preHit(actor, target, damage); damage = pre.damage; stanceNotes.push(...pre.notes); }
      // Escudo do Cuidador (cura excedente).
      const careShield = healShield.get(target.id) ?? 0;
      if (careShield > 0 && damage > 0) {
        const ab = absorbWithShield(damage, careShield);
        damage = ab.damage; healShield.set(target.id, ab.shield);
        if (ab.absorbed > 0) stanceNotes.push(`Escudo de cura de ${target.name} absorveu ${ab.absorbed}.`);
      }
      const targetHpBefore = hp.get(target.id) ?? 0;

      // SURVIVOR last stand
      let survivorEffect: string | null = null;
      if (target.combatRole === "SURVIVOR" && !survivorUsed.has(target.id)) {
        const cur = hp.get(target.id) ?? 0;
        if (cur - damage <= 0) {
          damage = cur - 1;
          survivorUsed.add(target.id);
          survivorEffect = `Sobrevivente ${target.name} resistiu ao golpe fatal!`;
        }
      }

      // Habilidades: Resistência (Sturdy) segura um golpe fatal.
      const sturdy = survivorEffect ? null : ab?.survive(target, damage);
      if (sturdy) { damage = sturdy.damage; abilityNotes.push(sturdy.note); }

      // Dramático: 1x por batalha, 25% de chance de sobreviver a um golpe fatal com 1 HP.
      let dramaticEffect: string | null = null;
      if (target.personality === "DRAMATIC" && !dramaticSaveUsed.has(target.id)) {
        const cur = hp.get(target.id) ?? 0;
        if (cur - damage <= 0 && Math.random() < 0.25) {
          damage = cur - 1;
          dramaticSaveUsed.add(target.id);
          dramaticEffect = `Dramático ${target.name} fez um último ato e sobreviveu com 1 HP!`;
        }
      }

      const newHp = Math.max(0, (hp.get(target.id) ?? 0) - damage);
      hp.set(target.id, newHp);
      // Dramático recupera a tentativa de último ato ao conquistar um K.O.
      // Remover do Set não muda os 25%; apenas permite uma nova rolagem fatal.
      let dramaticRechargeEffect: string | null = null;
      if ((newHp === 0 || guardianKnockedOut) && actor.personality === "DRAMATIC") {
        dramaticSaveUsed.delete(actor.id);
        dramaticRechargeEffect = `Dramático ${actor.name} conquistou um K.O. e recuperou sua chance de último ato.`;
      }
      if (damage > 0) hitTaken.add(target.id); // marca o 1º golpe (Tímido)
      if (entry.side === "A") totalDmgA += damage; else totalDmgB += damage;
      if (ab && abilityDef?.heal && newHp > 0) ab.healTarget(target, abilityDef.heal);

      // Opportunist debuff
      let debuffEffect: string | null = null;
      if (actor.combatRole === "OPPORTUNIST") {
        // Sempre aplica: Agilidade e Vitalidade do alvo atacado, divididos quase igualmente. Não soma (vale o maior).
        const split = splitOpportunistDebuff(getOpportunistProfile(instinct).debuffPct * debuffResistanceFactor(actor, target));
        if (split.length > 0) {
          if (ab) for (const part of split) abilityNotes.push(...ab.applyDebuff({ target, source: actor, stat: part.stat, pct: part.pct, label: "Postura Oportunista" }));
          else {
            const cur = debuffs.get(target.id) ?? {};
            const next = { ...cur };
            for (const part of split) next[part.stat] = Math.max(cur[part.stat] ?? 0, part.pct);
            debuffs.set(target.id, next);
          }
          debuffEffect = `Oportunista reduziu ${describeOpportunistSplit(split)} de ${target.name} (resistência aplicada).`;
        }
      }

      // Travesso: no 1º ataque contra cada inimigo, 15% de chance de reduzir em 8%
      // o atributo mais útil do alvo por 1 round (beneficia toda a equipe ao atacá-lo).
      let travessoEffect: string | null = null;
      const travessoKey = `${actor.id}:${target.id}`;
      if (actor.personality === "MISCHIEVOUS" && !travessoFirstHit.has(travessoKey)) {
        travessoFirstHit.add(travessoKey);
        if (Math.random() < 0.15) {
          const debuffable = ["force", "agility", "instinct", "vitality"] as const;
          const aff = PERSONALITY_AFFINITY[target.personality ?? ""]?.veryUseful;
          const stat = (aff && (debuffable as readonly string[]).includes(aff))
            ? aff as typeof debuffable[number]
            : debuffable.reduce((best, s) => (target[s] > target[best] ? s : best), "force");
          const amount = 0.08 * debuffResistanceFactor(actor, target);
          if (ab) abilityNotes.push(...ab.applyDebuff({ target, source: actor, stat: stat as "force" | "agility" | "instinct" | "vitality", pct: amount, label: "Personalidade Travesso" }));
          else {
            const cur = debuffs.get(target.id) ?? {};
            debuffs.set(target.id, { ...cur, [stat]: Math.max(cur[stat] ?? 0, amount) });
          }
          travessoEffect = `Travessura de ${actor.name}: -${Math.round(amount * 100)}% de ${stat} de ${target.name}.`;
        }
      }

      if (debuffEffect) st?.tagOpportunist(target.id);
      // Sabotador: ao atacar um suporte, chance de cancelar a próxima ação de suporte dele (acumula).
      if (actor.combatRole === "SABOTEUR" && isUpdate1209Live() && isSupportRole(target.combatRole) && newHp > 0
          && Math.random() < getSaboteurProcChance(instinct, getStat(actor, debuffs, "agility"))) {
        supportCancel.set(target.id, (supportCancel.get(target.id) ?? 0) + 1);
        stanceNotes.push(`Sabotador ${actor.name} interferiu: a próxima ação de suporte de ${target.name} será cancelada.`);
      }
      const targetHpAfterMain = hp.get(target.id) ?? 0;
      const stancePost = st?.postHit(actor, target, targetHpBefore - targetHpAfterMain);
      if (stancePost) stanceNotes.push(...stancePost.notes);
      if (ab) abilityNotes.push(...ab.afterHit({ actor, target, damage }));
      const debuffEvents = ab?.flushEvents() ?? [];
      const typeNote = formatTypeNote(typesOf(actor), typesOf(target), typeStep, typeDelta);
      const effects = [
        typeNote,
        ...stanceNotes,
        actionIndex > 0 ? `Agilidade: ação extra (${actionIndex + 1}/${actionProfile.actions}).` : null,
        encourage > 0 ? `Encorajador: +${Math.round(encourage * 100)}%.` : null,
        scoutBonus > 0 ? `Batedor: +${Math.round(scoutBonus * 100)}%.` : null,
        debuffEffect, guardianEffect, survivorEffect, dramaticEffect, dramaticRechargeEffect, travessoEffect,
        provoked ? `Provocador desviou o ataque!` : null,
        chaosCritical ? "Instinto Confuso: acerto crítico de +50% de dano!" : null,
        crit.hit ? criticalNote(actor.name, crit.chance) : null,
        loyalNote,
        persOff !== 1 && actor.personality ? `Personalidade ${PERSONALITY_LABEL[actor.personality] ?? actor.personality}: ${persOff > 1 ? "+" : ""}${Math.round((persOff - 1) * 100)}% de dano.` : null,
        persDef !== 1 && target.personality ? `Personalidade ${PERSONALITY_LABEL[target.personality] ?? target.personality}: ${Math.round((persDef - 1) * 100)}% de dano recebido.` : null,
        ...abilityNotes,
      ].filter(Boolean).join(" ") || undefined;

      log.push({
        turn: actionNum, round, actorId: actor.id, actorName: actor.name, actorOwnerId: actor.ownerId, actorPokemonId: actor.pokemonId, actorLevel: actor.level,
        targetId: target.id, targetName: target.name, targetOwnerId: target.ownerId, targetPokemonId: target.pokemonId, targetLevel: target.level,
        action: "ATTACK", damage, attackerType, defenderType, multiplier, advantageApplied: typeStep > 0, typeStep, typeDelta,
        actorRole: getCombatRoleLabel(actor.combatRole), targetRole: getCombatRoleLabel(target.combatRole),
        effect: effects,
        ...(crit.hit ? { critical: true } : {}),
        ...(guardianIntercept ? { guardianIntercept } : {}),
        ...(ab ? { targetHpAfter: targetHpAfterMain } : {}),
        ...(debuffEvents.length ? { debuffEvents } : {}),
      });
      for (const c of ab?.flushHpChanges() ?? []) pushAbilityLog({ actor: c.by, target: c.m, hpAfter: c.hpAfter, heal: c.heal, text: c.text });
      actionNum++;
      for (const reaction of stancePost?.reactions ?? []) pushStanceLog(reaction);
      }
    }
    st?.roundEnd();
    round++;
  }
  if (ab && options.startingStatus) trackStatus(suffered, ab.snapshot(), round);
  activeStance = null;
  activeAbility = null;

  const aSurvivors = alive(a, hp).length;
  const bSurvivors = alive(b, hp).length;
  const aHpTotal = alive(a, hp).reduce((s, m) => s + (hp.get(m.id) ?? 0), 0);
  const bHpTotal = alive(b, hp).reduce((s, m) => s + (hp.get(m.id) ?? 0), 0);
  const winner = aHpTotal === bHpTotal ? "DRAW" as const : aHpTotal > bHpTotal ? "A" as const : "B" as const;

  return {
    winner,
    teamASurvivors: aSurvivors,
    teamBSurvivors: bSurvivors,
    teamADamageDealt: totalDmgA,
    teamBDamageDealt: totalDmgB,
    teamADamageTaken: totalDmgB,
    teamBDamageTaken: totalDmgA,
    log,
    ...(options.includeFinalHp ? { finalHpById: Object.fromEntries(hp), ...(options.startingStatus ? { finalStatusById: Object.fromEntries([...suffered].filter(([id]) => (hp.get(id) ?? 0) > 0).map(([id, { kind }]) => [id, kind])) } : {}) } : {}),
    rounds: round - 1,
    // Cópias já com modificador semanal, sabotagem e itens aplicados. O replay
    // precisa deste snapshot para não tentar deduzir HP a partir do dano total.
    lineupA: initialA.map((mascot) => ({ ...mascot })),
    lineupB: b.map((mascot) => ({ ...mascot })),
    ...(reserveTeamA ? {
      reserveLineupA: reserveTeamA.map((mascot) => ({ ...mascot })),
      reserveEntered,
    } : {}),
  };
}

// ── Internal combat helpers ────────────────────────────────────────────────

function getStat(m: LeagueMascot, debuffs: Map<string, Partial<Record<string, number>>>, stat: string) {
  const pct = debuffs.get(m.id)?.[stat] ?? 0;
  const stance = activeStance && (stat === "force" || stat === "agility" || stat === "instinct" || stat === "vitality") ? activeStance.statMult(m.id, stat) : 1;
  const ability = !activeAbility ? 1 : stat === "agility" ? activeAbility.agilityMult(m.id) : activeAbility.statMult(m.id, stat as "force" | "instinct" | "vitality");
  return Math.max(1, Math.round((m as unknown as Record<string, number>)[stat] * (1 - pct) * stance * ability));
}

function selectTarget(actor: LeagueMascot, opponents: LeagueMascot[], hp: Map<string, number>) {
  const lowestHp = [...opponents].sort((a, b) => (hp.get(a.id) ?? 0) - (hp.get(b.id) ?? 0))[0];
  const defenders = opponents.filter(m => m.combatRole === "DEFENDER");

  if (actor.combatRole === "FLANK" || actor.combatRole === "SCOUT") {
    const slip = getFlankBypassChance(actor.agility);
    if (Math.random() < slip) return lowestHp ?? pick(opponents);
  }
  if (defenders.length > 0) {
    const pull = getDefenderPullChance(actor.combatRole === "ATTACKER");
    if (Math.random() < pull) return [...defenders].sort((a, b) => b.vitality - a.vitality)[0];
  }
  if (actor.combatRole === "ATTACKER" || actor.combatRole === "DUELIST" || actor.combatRole === "PROVOKER")
    return [...opponents].sort((a, b) => b.force - a.force)[0] ?? pick(opponents);
  if (actor.combatRole === "OPPORTUNIST")
    return [...opponents].sort((a, b) => a.instinct - b.instinct)[0] ?? pick(opponents);
  if (actor.combatRole === "SABOTEUR") {
    const supp = opponents.filter(m => isSupportRole(m.combatRole));
    if (supp.length > 0) return pick(supp);
  }
  return pick(opponents);
}

function roleDamageMult(actor: LeagueMascot, target: LeagueMascot) {
  let mult = 1;
  if (actor.combatRole === "ATTACKER") mult *= 1 + getAttackerDamageBonus(actor.force);
  if (actor.combatRole === "ATTACKER" && target.combatRole === "DEFENDER") mult *= 1.15;
  if (actor.combatRole === "FLANK") mult *= 1 + getFlankDamageBonus(actor.agility);
  if (actor.combatRole === "FLANK" && ["ENCOURAGER", "OPPORTUNIST", "HEALER"].includes(target.combatRole)) mult *= 1.12;
  if (actor.combatRole === "OPPORTUNIST" && actor.instinct > target.instinct) mult *= 1.1;
  if (actor.combatRole === "DUELIST") mult *= 1 + getDuelistDamageBonus(actor.force, actor.instinct);
  if (actor.combatRole === "SPECIALIST") {
    const max = Math.max(actor.force, actor.agility, actor.instinct, actor.vitality, actor.charisma);
    mult *= 1 + getSpecialistDamageBonus(max);
  }
  if (actor.combatRole === "PROVOKER") mult *= getProvokerDamageMult();
  if (actor.combatRole === "SCOUT") mult *= 0.95;
  if (actor.combatRole === "GUARDIAN") mult *= 0.90;
  if (actor.combatRole === "HEALER") mult *= 0.80;
  return mult;
}

// Reduções percentuais do alvo: aplicadas DEPOIS da mitigação fixa, para que
// Defensor/Guardião/Sobrevivente cortem uma fatia proporcional e não zerem o golpe.
function roleDefenseMult(target: LeagueMascot) {
  if (target.combatRole === "DEFENDER") return 1 - getDefenderReduction(target.vitality);
  if (target.combatRole === "GUARDIAN") return 1 - getGuardianReduction(target.vitality);
  if (target.combatRole === "SURVIVOR") return 1 - getSurvivorReduction(target.vitality);
  return 1;
}

// Supressão do Sabotador: reduz a eficácia dos SUPORTES inimigos (Provocador,
// Encorajador e Cuidador). Escala com Instinto + Agilidade do melhor sabotador.
function saboteurSuppression(opponents: LeagueMascot[], hp: Map<string, number>, target?: LeagueMascot) {
  const saboteurs = opponents.filter(m => m.combatRole === "SABOTEUR" && (hp.get(m.id) ?? 0) > 0);
  if (saboteurs.length === 0) return 0;
  const best = saboteurs.sort((a, b) => (b.instinct + b.agility) - (a.instinct + a.agility))[0];
  return getSaboteurSuppression(best.instinct, best.agility) * (target ? debuffResistanceFactor(best, target) : 1);
}

function aliveEncourageBonus(team: LeagueMascot[], hp: Map<string, number>, opponents: LeagueMascot[], consumeCancel?: (id: string) => boolean) {
  const enc = team.filter(m => m.combatRole === "ENCOURAGER" && (hp.get(m.id) ?? 0) > 0);
  if (enc.length === 0) return 0;
  const best = enc.sort((a, b) => b.charisma - a.charisma)[0];
  if (consumeCancel?.(best.id)) return 0;
  return getEncouragerBonus(best.charisma) * (1 - saboteurSuppression(opponents, hp, best));
}

function aliveScoutBonus(team: LeagueMascot[], hp: Map<string, number>) {
  const scouts = team.filter(m => m.combatRole === "SCOUT" && (hp.get(m.id) ?? 0) > 0);
  if (scouts.length === 0) return 0;
  const best = scouts[0];
  return getScoutBonus(best.agility, best.instinct);
}
