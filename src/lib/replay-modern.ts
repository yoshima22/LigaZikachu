// Normaliza lineups + turnLog (formato do motor de combate) para o formato
// animado do replay "moderno". Puro: sem I/O, reutilizável no admin e na liga.
import { getStaticSpriteUrl, getPokemonTypes, getPokemonName } from "@/lib/mascot-data";
import type { Combatant, ReplayTurn, ReplayData } from "@/components/replay/replay-canvas";
import { shortEffectLabel } from "@/lib/replay-status";

export type ReplayLineMon = { id: string; name?: string | null; pokemonId?: number; maxHp?: number | null; startHp?: number | null; hp?: number | null; role?: string | null; ability?: { slug: string; state?: string; factor?: number; reason?: string | null; slot?: number } | null };
export type ReplayLogEntry = {
  turn: number;
  actorId: string;
  targetId: string;
  action: "ATTACK" | "DEFEND" | "HEAL" | "ABILITY";
  attackerType?: string;
  damage: number;
  advantageApplied?: boolean;
  typeStep?: number;
  typeDelta?: number;
  critical?: boolean;
  transform?: { pokemonId: number } | null;
  multiplier?: number;
  actorRole?: string;
  targetRole?: string;
  effect?: string;
  targetHpAfter?: number;
  guardianIntercept?: { mascotId: string; damage: number } | null;
  debuffEvents?: unknown[] | null;
};

export function buildModernReplay(
  lineupA: ReplayLineMon[],
  lineupB: ReplayLineMon[],
  log: ReplayLogEntry[],
  opts: { bgUrl?: string; tv?: { name: string; points: number }[]; winnerName?: string | null; sideNames?: { A: string; B: string } } = {},
): ReplayData {
  const bgUrl = opts.bgUrl ?? "/replay-lab/arena.webp";
  // Postura de quem não a trouxe no lineup (ex.: Arena Z): o log grava em cada turno.
  const roleFromLog = (id: string) => {
    for (const e of log) {
      if (e.actorId === id && e.actorRole) return e.actorRole;
      if (e.targetId === id && e.targetRole) return e.targetRole;
    }
    return undefined;
  };
  const toCombatant = (mon: ReplayLineMon, side: "A" | "B"): Combatant => {
    const pokemonId = mon.pokemonId ?? 0;
    return {
      id: mon.id,
      name: mon.name ?? (pokemonId ? getPokemonName(pokemonId) : "?"),
      pokemonId,
      type: getPokemonTypes(pokemonId)[0] ?? "normal",
      sprite: getStaticSpriteUrl(pokemonId),
      maxHp: Math.max(1, mon.maxHp ?? mon.hp ?? 100),
      startHp: mon.startHp ?? undefined,
      side,
      role: mon.role ?? roleFromLog(mon.id),
      types: getPokemonTypes(pokemonId),
      ability: mon.ability ?? null,
    };
  };
  const teams: Combatant[] = [
    ...lineupA.map((m) => toCombatant(m, "A")),
    ...lineupB.map((m) => toCombatant(m, "B")),
  ];

  // HP corrido (cosmético) a partir do dano/cura do log — garante números e
  // nocautes coerentes mesmo quando targetHpAfter não vem gravado.
  const maxById = new Map(teams.map((c) => [c.id, c.maxHp]));
  const hp = new Map(teams.map((c) => [c.id, c.startHp ?? c.maxHp]));

  const hpOf = (id: string) => hp.get(id) ?? maxById.get(id) ?? 1;
  const turns: ReplayTurn[] = [];
  for (const e of log) {
    // ABILITY com "damage" > 0 é cura de habilidade (o motor grava a cura nesse campo).
    const abilityHeal = e.action === "ABILITY" && e.damage > 0;
    const isHeal = e.action === "HEAL" || abilityHeal;
    const isSelfish = e.action === "DEFEND";
    const debuffOnly = e.action === "ABILITY" && e.damage === 0;
    const hpAfterLogged = typeof e.targetHpAfter === "number" && e.targetHpAfter >= 0 ? Math.min(e.targetHpAfter, maxById.get(e.targetId) ?? e.targetHpAfter) : undefined;
    const guardianId = e.guardianIntercept?.mascotId ?? null;
    const gDmg = e.guardianIntercept?.damage ?? 0;

    // HP corrido espelhando o motor: no HEAL o alvo cura; num ataque o ALVO
    // perde `damage` (já reduzido pela absorção) E o GUARDIÃO perde o que
    // absorveu. O log não grava HP absoluto, então reconstruímos por subtração.
    let targetHpAfter = hpOf(e.targetId);
    let guardianHpAfter: number | undefined;
    if (isHeal) {
      targetHpAfter = abilityHeal && hpAfterLogged !== undefined ? hpAfterLogged : Math.min(maxById.get(e.targetId) ?? 1, hpOf(e.targetId) + e.damage);
      hp.set(e.targetId, targetHpAfter);
    } else if (debuffOnly) {
      // Veneno, areia, condenação etc.: dano sem "damage", só com o HP resultante.
      if (hpAfterLogged !== undefined) { targetHpAfter = hpAfterLogged; hp.set(e.targetId, targetHpAfter); }
    } else if (!isSelfish) {
      // O HP gravado pelo motor corrige a deriva por subtração (danos indiretos não aparecem no log).
      targetHpAfter = hpAfterLogged ?? Math.max(0, hpOf(e.targetId) - e.damage);
      hp.set(e.targetId, targetHpAfter);
      if (guardianId) {
        guardianHpAfter = Math.max(0, hpOf(guardianId) - gDmg);
        hp.set(guardianId, guardianHpAfter);
      }
    }

    turns.push({
      turn: e.turn,
      actorId: e.actorId,
      targetId: e.targetId,
      action: abilityHeal ? "HEAL" : e.action,
      attackerType: e.attackerType,
      damage: e.damage,
      advantageApplied: e.advantageApplied,
      typeStep: e.typeStep,
      typeDelta: e.typeDelta,
      critical: e.critical,
      transform: e.transform ?? undefined,
      multiplier: e.multiplier,
      targetHpAfter,
      actorRole: e.actorRole,
      targetRole: e.targetRole,
      effect: e.effect,
      // Só um rótulo curto sobe no campo; a frase completa fica na legenda.
      abilityName: abilityHeal ? shortEffectLabel(e.effect) : isHeal ? "Cura" : isSelfish ? "Defesa" : debuffOnly ? shortEffectLabel(e.effect) : undefined,
      guardianInterceptId: guardianId,
      guardianHpAfter,
      guardianInterceptDamage: guardianId ? gDmg : undefined,
      debuff: debuffOnly,
      debuffEvents: e.debuffEvents ?? undefined,
    });
  }

  return { teams, turns, bgUrl, winnerName: opts.winnerName ?? null, sideNames: opts.sideNames, tv: opts.tv };
}
