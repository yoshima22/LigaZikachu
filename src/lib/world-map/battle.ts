import { runLeagueCombat, toLeagueMascot, type LeagueBattleResult, type LeagueMascot } from "@/lib/league-combat";
import { buildTrainingAbilityPlan } from "@/lib/arena-z-training-abilities";
import { STATUS_INFO, type StatusKind } from "@/lib/abilities/status";
import { COMBAT_ROLE_LABELS, getCombatRoleLabel, type CombatRole } from "@/lib/combat-roles";
import { getPokemonName, PERSONALITY_LABEL, TYPE_ADVANTAGE, TYPE_LABELS_PT } from "@/lib/mascot-data";
import { CHARM, type Npc, type Rule } from "./content";
import { leagueUnit, type Mascot, type Save } from "./game";

// Força do adversário em relação à média de quem o jogador colocou na luta.
const TIERS = { easy: { stats: 0.76, level: -1 }, hard: { stats: 0.86, level: 0 }, leader: { stats: 0.9, level: 0 } };
const SPREAD: Record<string, [force: number, agility: number, charisma: number, instinct: number, vitality: number]> = {
  ATTACKER: [0.3, 0.2, 0.1, 0.16, 0.24], DEFENDER: [0.17, 0.12, 0.13, 0.18, 0.4], FLANK: [0.22, 0.32, 0.1, 0.16, 0.2], OPPORTUNIST: [0.18, 0.2, 0.1, 0.32, 0.2],
};
/** Confusão, susto e paixão passam quando a luta acaba. */
const LASTING: StatusKind[] = ["POISON", "BURN", "FREEZE", "SLEEP", "PARALYSIS"];
const NPC_ROLES = Object.keys(SPREAD);
/** Posturas do protótipo: só as comuns, sem as que a liga desbloqueia. */
export const ROLES = (["ATTACKER", "DEFENDER", "FLANK", "OPPORTUNIST", "DUELIST", "GUARDIAN", "HEALER", "ENCOURAGER", "SABOTEUR", "SCOUT", "PROVOKER", "SPECIALIST", "SURVIVOR"] satisfies CombatRole[]).map((id) => ({ id, label: COMBAT_ROLE_LABELS[id] }));

export type Fighter = Mascot & { hp: number; status?: StatusKind };
export type Line = { id: string; ownerId: string; name: string; pokemonId: number; level: number; role: string; types: string[]; maxHp: number; startHp: number; ability: ReturnType<typeof buildTrainingAbilityPlan>["states"][string] | null };
export type Fight = {
  won: boolean; completed: boolean; rounds: number; log: LeagueBattleResult["log"]; mine: Line[]; theirs: Line[];
  hp: Record<string, number>; status: Record<string, StatusKind>; reason: string | null; // vida de 0 a 1 e estados com que cada um saiu
};

export const typeLabel = (type: string) => TYPE_LABELS_PT[type] ?? type;
const list = (items: string[]) => items.join(", ").replace(/, ([^,]*)$/, " ou $1");
const types = (ids: string[]) => list(ids.map(typeLabel));
const roles = (ids: string[]) => list(ids.map((id) => getCombatRoleLabel(id)));
const personalities = (ids: string[]) => list(ids.map((id) => PERSONALITY_LABEL[id] ?? id));

export function ruleText(rule: Rule): string {
  switch (rule.kind) {
    case "ban": return `Não entram mascotes de ${types(rule.types)}.`;
    case "needType": return `Leve pelo menos um mascote de ${types(rule.types)}.`;
    case "maxLevel": return `Ninguém acima do nível ${rule.max}.`;
    case "personality": return `Leve pelo menos um mascote ${personalities(rule.any)}.`;
    case "roles": return `Só valem as posturas ${roles(rule.only)}.`;
    case "distinctTypes": return "Nenhum tipo pode se repetir entre os seus mascotes.";
    case "distinctRoles": return "Cada mascote precisa de uma postura diferente.";
    case "minPicks": return `Leve pelo menos ${rule.min} mascotes.`;
    case "startStatus": return `Seu time entra ${STATUS_INFO[rule.status].adjective}.`;
    case "quiz": return `Responda à charada antes da luta. Se errar, seu time começa com ${Math.round(rule.penalty * 100)}% a menos de vida.`;
    case "hp": return `Termine com pelo menos ${Math.round(rule.min * 100)}% da vida do time.`;
    case "rounds": return `Vença em até ${rule.max} rodadas.`;
    case "survivors": return `Vença com pelo menos ${rule.min} mascotes de pé.`;
  }
}
/** true ou false para o que se confere antes da luta; null para o que só se sabe depois. */
export function ruleMet(rule: Rule, picks: Mascot[]): boolean | null {
  switch (rule.kind) {
    case "ban": return !picks.some((m) => m.types.some((type) => rule.types.includes(type)));
    case "needType": return picks.some((m) => m.types.some((type) => rule.types.includes(type)));
    case "maxLevel": return picks.every((m) => m.level <= rule.max);
    case "personality": return picks.some((m) => m.personality !== null && rule.any.includes(m.personality));
    case "roles": return picks.every((m) => rule.only.includes(m.role));
    case "distinctTypes": { const all = picks.flatMap((m) => m.types); return new Set(all).size === all.length; }
    case "distinctRoles": return new Set(picks.map((m) => m.role)).size === picks.length;
    case "minPicks": case "survivors": return picks.length >= rule.min;
    default: return null;
  }
}
/** O que impede a escalação de entrar na luta, ou null. */
export function lineupProblem(npc: Npc, picks: Fighter[]): string | null {
  if (!picks.length) return "Escolha quem vai lutar.";
  if (picks.length > npc.team.length) return `No máximo ${npc.team.length} nesta luta.`;
  if (picks.some((mascot) => mascot.hp <= 0)) return "Há mascote desmaiado na escalação.";
  const broken = npc.rules?.find((rule) => ruleMet(rule, picks) === false);
  return broken ? ruleText(broken) : null;
}
/** O time consegue montar alguma escalação aceita? (posturas podem ser trocadas na hora) */
export function canEnter(npc: Npc, team: Fighter[]): boolean {
  const free = npc.rules?.filter((rule) => rule.kind !== "roles" && rule.kind !== "distinctRoles"), ready = team.filter((mascot) => mascot.hp > 0);
  for (let mask = 1; mask < 1 << ready.length; mask++) if (!lineupProblem({ ...npc, rules: free }, ready.filter((_, i) => mask & (1 << i)))) return true;
  return false;
}

export type Quiz = { question: string; options: string[]; answer: number };
export function makeQuiz(random: () => number = Math.random): Quiz {
  const all = Object.keys(TYPE_ADVANTAGE).filter((type) => TYPE_ADVANTAGE[type].length), type = all[Math.floor(random() * all.length)];
  const right = TYPE_ADVANTAGE[type][Math.floor(random() * TYPE_ADVANTAGE[type].length)];
  const wrong = Object.keys(TYPE_ADVANTAGE).filter((item) => !TYPE_ADVANTAGE[type].includes(item)).map((item) => [random(), item] as const).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, item]) => item);
  const answer = Math.floor(random() * 4);
  return { question: `Contra qual destes tipos o tipo ${typeLabel(type)} leva vantagem?`, options: [...wrong.slice(0, answer), right, ...wrong.slice(answer)].map(typeLabel), answer };
}

/** A charada de um treinador depende só dele e de quantas lutas o jogador já fez: fechar e abrir não troca a pergunta, e o servidor chega à mesma. */
export function quizFor(npc: Npc, save: Pick<Save, "fights">): Quiz | null {
  if (!npc.rules?.some((rule) => rule.kind === "quiz")) return null;
  let seed = [...`${npc.id}:${save.fights}`].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  return makeQuiz(() => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), seed | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; });
}

/** Luta com o motor da liga, habilidades incluídas. `quizMissed` aplica a pena da charada; `charm` é o elemento reforçado por um amuleto. */
export function fight(npc: Npc, picks: Fighter[], quizMissed = false, charm: string | null = null): Fight {
  const problem = lineupProblem(npc, picks);
  if (problem) throw new Error(problem);
  const rules = npc.rules ?? [], tier = TIERS[npc.tier], mean = (of: (mascot: Fighter) => number) => picks.reduce((sum, mascot) => sum + of(mascot), 0) / picks.length;
  const total = mean((m) => m.force + m.agility + m.charisma + m.instinct + m.vitality) * tier.stats * (1 + (picks.length - npc.team.length) * 0.08), level = Math.max(1, Math.round(mean((m) => m.level)) + tier.level);
  const mine = picks.map((m, i) => { const unit = leagueUnit(m, i + 1); return charm && m.types.includes(charm) ? { ...unit, force: Math.round(unit.force * CHARM) } : unit; });
  // O adversário nunca leva mais gente que o jogador.
  const theirs = npc.team.slice(-picks.length).map((pokemonId, i) => {
    const role = NPC_ROLES[(pokemonId + i) % NPC_ROLES.length], [force, agility, charisma, instinct, vitality] = SPREAD[role].map((share) => Math.max(1, Math.round(share * total)));
    return toLeagueMascot({ id: `${npc.id}#${i}`, playerId: npc.id, pokemonId, nickname: getPokemonName(pokemonId), level, statForce: force, statAgility: agility, statInstinct: instinct, statVitality: vitality, statCharisma: charisma }, i + 1, role);
  });
  const penalty = rules.reduce((share, rule) => share * (rule.kind === "quiz" && quizMissed ? 1 - rule.penalty : 1), 1);
  const start = new Map(mine.map((unit, i) => [unit.id, Math.max(1, Math.round(unit.hp * picks[i].hp * penalty))]));
  const imposed = rules.find((rule) => rule.kind === "startStatus")?.status;
  const immune = (m: Fighter, status: StatusKind) => m.types.some((type) => STATUS_INFO[status].immuneTypes.includes(type));
  const statuses = Object.fromEntries(picks.flatMap((m) => { const status = m.status ?? (imposed && !immune(m, imposed) ? imposed : undefined); return status ? [[m.id, status]] : []; }));
  const { result, hp, status, lines } = clash(picks, mine, theirs, theirs, start, statuses);

  const won = result.winner === "A", standing = Object.values(hp).filter((value) => value > 0).length;
  const share = mine.reduce((sum, unit) => sum + hp[unit.id] * unit.hp, 0) / mine.reduce((sum, unit) => sum + unit.hp, 0);
  const reason = rules.flatMap((rule) => (rule.kind === "hp" && share < rule.min ? `Seu time terminou com ${Math.round(share * 100)}% da vida.` : rule.kind === "rounds" && result.rounds > rule.max ? `A luta levou ${result.rounds} rodadas.` : rule.kind === "survivors" && standing < rule.min ? `Só ${standing} de pé.` : []))[0] ?? null;
  return { won, completed: !reason, rounds: result.rounds, log: result.log, hp, status, reason: won ? reason : null, ...lines };
}

type Ability = Parameters<typeof buildTrainingAbilityPlan>[0];
const choices = (list: Mascot[]): Ability => list.map((m) => ({ id: m.id, pokemonId: m.pokemonId, abilityChoice: m.ability, hiddenAbilityUnlocked: true, abilityTypeChoice: m.abilityType }));
/** Roda o motor da liga e lê como cada um saiu. `start`: vida inicial em pontos. */
function clash(picks: Fighter[], mine: LeagueMascot[], theirs: LeagueMascot[], theirChoices: Ability, start: Map<string, number>, statuses: Record<string, StatusKind>, maxRounds?: number) {
  const plans = [buildTrainingAbilityPlan(choices(picks)), buildTrainingAbilityPlan(theirChoices)];
  const result = runLeagueCombat(mine, theirs, null, [], [], { startingHp: start, includeFinalHp: true, startingStatus: statuses, maxRounds, abilities: { ...plans[0].lineup, ...plans[1].lineup } });
  const left = (units: LeagueMascot[]) => Object.fromEntries(units.map((unit) => [unit.id, Math.min(1, Math.max(0, (result.finalHpById?.[unit.id] ?? 0) / unit.hp))])), hp = left(mine), wildHp = left(theirs), all = { ...hp, ...wildHp };
  const lasting = Object.fromEntries(Object.entries(result.finalStatusById ?? {}).filter(([id, kind]) => all[id] > 0 && LASTING.includes(kind)));
  const line = (plan: (typeof plans)[number]) => (unit: LeagueMascot): Line => ({ id: unit.id, ownerId: unit.ownerId, name: unit.name, pokemonId: unit.pokemonId, level: unit.level, role: getCombatRoleLabel(unit.combatRole), types: unit.types, maxHp: unit.hp, startHp: start.get(unit.id) ?? unit.hp, ability: plan.states[unit.id] ?? null });
  return { result, hp, wildHp, status: Object.fromEntries(Object.entries(lasting).filter(([id]) => id in hp)), wildStatus: Object.fromEntries(Object.entries(lasting).filter(([id]) => id in wildHp)), lines: { mine: mine.map(line(plans[0])), theirs: theirs.map(line(plans[1])) } };
}

export type Skirmish = Pick<Fight, "rounds" | "log" | "mine" | "theirs" | "hp" | "status"> & { wildHp: number; wildStatus?: StatusKind };
/**
 * Alguns turnos contra um mascote do próprio jogador, para enfraquecê-lo antes da bola. Ele segura a força para não
 * esmagar um time iniciante (no máximo um pouco acima do mais forte dos escolhidos, batendo menos) e aguenta mais, para
 * cada turno tirar uma fatia da vida que dê para controlar. Números medidos: um atacante parecido tira uns 15% por turno, três tiram uns 25%.
 */
export function skirmish(target: Fighter, picks: Fighter[], turns: number): Skirmish {
  if (!picks.length || picks.some((mascot) => mascot.hp <= 0)) throw new Error("Escolha quem vai lutar.");
  const total = (m: Mascot) => m.force + m.agility + m.charisma + m.instinct + m.vitality, held = Math.min(1, (Math.max(...picks.map(total)) * (1 + 0.12 * (picks.length - 1))) / total(target)), cut = (value: number) => Math.max(1, Math.round(value * held));
  const foe: Mascot = { ...target, level: Math.min(target.level, Math.max(...picks.map((m) => m.level)) + 2), force: cut(target.force * 0.6), agility: cut(target.agility), charisma: cut(target.charisma), instinct: cut(target.instinct * 0.8), vitality: cut(target.vitality) };
  const mine = picks.map((m, i) => leagueUnit(m, i + 1)), base = leagueUnit(foe), theirs = [{ ...base, ownerId: "wild", hp: Math.round(base.hp * (1.6 + 0.7 * picks.length)) }];
  const start = new Map([...mine.map((unit, i) => [unit.id, Math.max(1, Math.round(unit.hp * picks[i].hp))] as const), [target.id, Math.max(1, Math.round(theirs[0].hp * target.hp))] as const]);
  const statuses = Object.fromEntries([...picks, target].flatMap((m) => (m.status ? [[m.id, m.status]] : [])));
  const { result, hp, status, wildHp, wildStatus, lines } = clash(picks, mine, theirs, choices([target]), start, statuses, turns);
  return { rounds: result.rounds, log: result.log, hp, status, wildHp: wildHp[target.id], wildStatus: wildStatus[target.id], mine: lines.mine, theirs: lines.theirs.map((unit) => ({ ...unit, level: target.level })) }; // o jogador vê o nível de verdade
}
