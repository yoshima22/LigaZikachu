/**
 * Pontos de SUPORTE do relatório: mascotes que não causam dano mas decidem a luta
 * (guardião, defensor, curandeiro, encorajador, leal, saboteur/oportunista...).
 * Parte vem direto do log (cura, interceptação, debuffs); parte é estimada de bônus
 * passivos que o motor só grava como texto/redução (defensor, encorajador).
 */
import { getDefenderReduction, getGuardianReduction, getSurvivorReduction } from "@/lib/combat-roles";

export type SupportMember = { id: string; role: string; vitality: number };
export type SupportTurn = {
  actorId: string; targetId: string; action: string; damage: number;
  effect?: string; guardianIntercept?: { mascotId: string; damage: number } | null; debuffEvents?: unknown[] | null;
};
export type Support = { guard: number; heal: number; buff: number; debuff: number };

/** Pontos por 1% de debuff aplicado no inimigo (−5% de um atributo = 100 pts). */
export const DEBUFF_POINTS_PER_PCT = 20;
/** Pontos fixos cada vez que um Leal cobre um aliado. */
export const LOYAL_POINTS = 40;

export const supportPoints = (s: Partial<Support> | undefined) => Math.round((s?.guard ?? 0) + (s?.heal ?? 0) + (s?.buff ?? 0) + (s?.debuff ?? 0));

/** Pesos da pontuação (exibidos nas regras). */
export const SCORE_RULES = { ko: 500, win: 300, clone: 1000, receivedPenalty: 0.2 } as const;

type ScoreFight = { won: boolean; clone: boolean; dealt: number; received: number; kos: number; per: Record<string, Partial<Support>> };
/** Pontuação da run (ranking): dano + suporte + K.O.s + vitórias + clones − 20% do dano recebido. */
export function runScore(fights: ScoreFight[]) {
  const wins = fights.filter((f) => f.won).length;
  const clones = fights.filter((f) => f.won && f.clone).length;
  const dealt = fights.reduce((s, f) => s + f.dealt, 0);
  const received = fights.reduce((s, f) => s + f.received, 0);
  const kos = fights.reduce((s, f) => s + f.kos, 0);
  const support = fights.reduce((s, f) => s + Object.values(f.per).reduce((a, m) => a + supportPoints(m), 0), 0);
  return Math.max(0, Math.round(dealt + support + kos * SCORE_RULES.ko + wins * SCORE_RULES.win + clones * SCORE_RULES.clone - received * SCORE_RULES.receivedPenalty));
}

const reduction = (m: SupportMember) =>
  m.role === "DEFENDER" ? getDefenderReduction(m.vitality)
  : m.role === "GUARDIAN" ? getGuardianReduction(m.vitality)
  : m.role === "SURVIVOR" ? getSurvivorReduction(m.vitality)
  : 0;

export function computeSupport(log: SupportTurn[], mine: SupportMember[]): Record<string, Support> {
  const out: Record<string, Support> = Object.fromEntries(mine.map((m) => [m.id, { guard: 0, heal: 0, buff: 0, debuff: 0 }]));
  const byId = new Map(mine.map((m) => [m.id, m]));
  const encouragers = mine.filter((m) => m.role === "ENCOURAGER");
  for (const t of log) {
    const actorMine = byId.has(t.actorId);
    const targetMine = byId.has(t.targetId);
    // Guardião: dano indireto absorvido no lugar do aliado.
    if (t.guardianIntercept && out[t.guardianIntercept.mascotId]) out[t.guardianIntercept.mascotId].guard += t.guardianIntercept.damage;
    // Cura (ação de Curandeiro ou habilidade que cura aliado).
    if (actorMine && targetMine && t.damage > 0 && (t.action === "HEAL" || (t.action === "ABILITY" && /cur|recupera|regener/i.test(t.effect ?? "")))) out[t.actorId].heal += t.damage;
    // Defensor/Guardião/Sobrevivente: dano que a redução de papel evitou nos golpes recebidos.
    if (t.action === "ATTACK" && targetMine && !actorMine) {
      const m = byId.get(t.targetId)!;
      const r = reduction(m);
      if (r > 0 && r < 1) out[m.id].guard += Math.round(t.damage * (r / (1 - r)));
    }
    // Encorajador: parte do dano dos aliados que veio do bônus de impulso.
    if (t.action === "ATTACK" && actorMine && t.effect && encouragers.length) {
      const hit = /Encorajador ativo: \+(\d+)%/.exec(t.effect);
      if (hit) {
        const b = Number(hit[1]) / 100;
        const best = encouragers[0];
        out[best.id].buff += Math.round(t.damage * (b / (1 + b)));
      }
    }
    // Leal cobrindo um aliado.
    if (actorMine && t.effect && t.effect.includes(`Leal`) && t.effect.includes("defende")) out[t.actorId].buff += LOYAL_POINTS;
    // Debuffs aplicados por mim em inimigos (Saboteur, Oportunista, habilidades).
    for (const ev of (t.debuffEvents ?? []) as { kind?: string; targetId?: string; sourceId?: string | null; pct?: number }[]) {
      if (ev.kind === "APPLY" && ev.sourceId && out[ev.sourceId] && ev.targetId && !byId.has(ev.targetId)) out[ev.sourceId].debuff += Math.round((ev.pct ?? 0) * 100 * DEBUFF_POINTS_PER_PCT);
    }
  }
  return out;
}
