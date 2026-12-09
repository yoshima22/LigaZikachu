/**
 * Desafios PvE (Resistência + Doppelgänger) — regras puras, sem banco.
 * Tudo que o balanceamento precisa mexer fica aqui, em um único objeto.
 */
import { JOHTO_BOXES, type JohtoBoxTier } from "@/lib/johto-reward-boxes";

export const PVE_CONFIG = {
  /** Participações por dia (BRT). Admin pode liberar mais pelo botão de teste. */
  dailyRuns: 1,
  /** Teto de batalhas: sem ele uma equipe forte acumularia banco sem fim. */
  maxBattles: 60,
  /** Debuff cumulativo na equipe do jogador: 2% a cada 2 batalhas, com teto. */
  debuffEveryBattles: 2,
  debuffStepPct: 0.02,
  debuffCapPct: 0.4,
  /** O adversário também escala: +1 nível a cada 2 batalhas (curva explícita). */
  enemyLevelEveryBattles: 2,
  enemyLevelCap: 30,
  /** Taxa ao desistir (a "penalidade" não pode ser só para quem perde). */
  quitFeePct: 0.1,
  /** Perda do banco ao ser derrotado. */
  defeatLossPct: 0.5,
  /** Doppelgänger: a cada N batalhas vencidas aparece uma réplica. */
  doppelEvery: 5,
  /** Réplicas vêm das equipes escaladas na Liga Semanal nos últimos N dias (BRT). */
  /** Faixa de poder aceita ao escolher a réplica (relativa ao poder do jogador). */
  /** Faixa de poder do clone SOBE com os clones já vencidos: o primeiro é um teste justo, não uma moeda no ar. */
  doppelBandStart: [0.45, 0.85] as const,
  doppelBandStep: [0.05, 0.08] as const,
  doppelBandCap: [0.8, 1.25] as const,
  /** Clone de elite: a cada N batalhas, equipe mais forte e prêmio dobrado. */
  eliteEvery: 20,
  elitePowerBand: [0.85, 1.2] as const,
  eliteBonus: 100,
  /** Cada clone vencido soma +X% nas moedas das vitórias seguintes (teto). */
  cloneMultStep: 0.1,
  cloneMultCap: 0.5,
  /** Moeda exclusiva: máximo que se pode ganhar por dia (saldo é persistente). */
  dailyCoinCap: 1500,
  /** Ajuste de economia: a partir de `from` (dia BRT) as moedas ganhas em vitórias valem `factor`. */
  coinNerf: { from: "2026-12-10", factor: 0.75 },
  /** Recompensas */
  coinsPerWinBase: 6,
  coinsPerWinGrowth: 1.5,
  doppelCoinBonus: 40,
} as const;

export type PveKind = "RESISTENCIA" | "DOPPELGANGER";

export const PVE_KIND_LABEL: Record<PveKind, string> = {
  RESISTENCIA: "Desafio de Resistência",
  DOPPELGANGER: "Desafio Doppelgänger",
};

/** Debuff (0..cap) aplicado nos stats da equipe do jogador. `battles` = batalhas já vencidas. */
export function debuffPct(battles: number): number {
  const steps = Math.floor(Math.max(0, battles) / PVE_CONFIG.debuffEveryBattles);
  return Math.min(PVE_CONFIG.debuffCapPct, steps * PVE_CONFIG.debuffStepPct);
}

/** Níveis extras do adversário para a próxima batalha (a de número `battles + 1`). */
export function enemyExtraLevels(battles: number): number {
  return Math.min(PVE_CONFIG.enemyLevelCap, Math.floor(Math.max(0, battles) / PVE_CONFIG.enemyLevelEveryBattles));
}

/** A próxima batalha é uma réplica? (modo Doppelgänger, nas batalhas 5, 10, 15…) */
export function isDoppelBattle(kind: PveKind, nextBattleNumber: number): boolean {
  return kind === "DOPPELGANGER" && nextBattleNumber > 0 && nextBattleNumber % PVE_CONFIG.doppelEvery === 0;
}

/** A próxima batalha é um clone de elite? */
export function isEliteBattle(kind: PveKind, nextBattleNumber: number): boolean {
  return isDoppelBattle(kind, nextBattleNumber) && nextBattleNumber % PVE_CONFIG.eliteEvery === 0;
}

/** Multiplicador das moedas (1 + bônus por clones já vencidos). */
export function coinMultiplier(clonesDefeated: number): number {
  return 1 + Math.min(PVE_CONFIG.cloneMultCap, Math.max(0, clonesDefeated) * PVE_CONFIG.cloneMultStep);
}

/** Fator de moedas vigente (BRT = UTC−3, sem horário de verão). */
export function coinScale(now: number = Date.now()): number {
  const day = new Date(now - 3 * 3600_000).toISOString().slice(0, 10);
  return day >= PVE_CONFIG.coinNerf.from ? PVE_CONFIG.coinNerf.factor : 1;
}

/** Detalhe do prêmio da vitória de número `battleNumber` (1-based). */
export function rewardBreakdown(battleNumber: number, doppel: boolean, elite: boolean, clonesDefeated: number) {
  const base = Math.round(PVE_CONFIG.coinsPerWinBase + battleNumber * PVE_CONFIG.coinsPerWinGrowth);
  const mult = coinMultiplier(clonesDefeated);
  const bonus = doppel ? PVE_CONFIG.doppelCoinBonus + (elite ? PVE_CONFIG.eliteBonus : 0) : 0;
  const scale = coinScale();
  return { base, mult, bonus, scale, total: Math.round((Math.round(base * mult) + bonus) * scale) };
}

/** Moedas da vitória de número `battleNumber` (1-based). */
export function coinsForWin(battleNumber: number, doppel: boolean, elite = false, clonesDefeated = 0): number {
  return rewardBreakdown(battleNumber, doppel, elite, clonesDefeated).total;
}

/** Resultado do banco ao encerrar: `kind` define a fração mantida. */
export function settleBank(bank: number, how: "QUIT" | "DEFEAT"): { kept: number; lost: number } {
  const pct = how === "QUIT" ? PVE_CONFIG.quitFeePct : PVE_CONFIG.defeatLossPct;
  const lost = Math.floor(Math.max(0, bank) * pct);
  return { kept: Math.max(0, bank) - lost, lost };
}

/** Corta o ganho para respeitar o limite diário de moeda. */
export function applyDailyCap(alreadyEarnedToday: number, gain: number): { granted: number; capped: boolean } {
  const room = Math.max(0, PVE_CONFIG.dailyCoinCap - Math.max(0, alreadyEarnedToday));
  const granted = Math.min(Math.max(0, gain), room);
  return { granted, capped: granted < gain };
}

/** Faixa de poder aceitável para uma réplica, dado o poder da equipe do jogador. */
export function doppelPowerRange(playerPower: number, elite = false, clonesDefeated = 0): { min: number; max: number } {
  const k = Math.max(0, clonesDefeated);
  const lo = Math.min(PVE_CONFIG.doppelBandCap[0], PVE_CONFIG.doppelBandStart[0] + k * PVE_CONFIG.doppelBandStep[0]);
  const hi = Math.min(PVE_CONFIG.doppelBandCap[1], PVE_CONFIG.doppelBandStart[1] + k * PVE_CONFIG.doppelBandStep[1]);
  const band = elite ? PVE_CONFIG.elitePowerBand : ([lo, hi] as const);
  return { min: Math.floor(playerPower * band[0]), max: Math.ceil(playerPower * band[1]) };
}

// ── Itens de experiência (% do EXP necessário para o próximo nível) ─────────────

export const EXP_ITEMS = [
  { tier: 1, name: "Item de Experiência I", pct: 0.25, cost: 40 },
  { tier: 2, name: "Item de Experiência II", pct: 0.6, cost: 90 },
  { tier: 3, name: "Item de Experiência III", pct: 1.5, cost: 200 },
  { tier: 4, name: "Item de Experiência IV", pct: 4, cost: 420 },
] as const;
export type ExpTier = (typeof EXP_ITEMS)[number]["tier"];

export function expItem(tier: number) {
  return EXP_ITEMS.find((i) => i.tier === tier) ?? null;
}

/** EXP concedido: % do que falta para o próximo nível (referência: expToNextLevel). */
export function expItemAmount(tier: number, expToNext: number): number {
  const item = expItem(tier);
  return item ? Math.max(1, Math.round(expToNext * item.pct)) : 0;
}

// ── Caixas da loja (reaproveitam as tabelas de drop das caixas de Johto) ───────

export const PVE_BOXES: { id: string; tier: JohtoBoxTier; cost: number; name: string }[] = [
  { id: "common", tier: "common", cost: 1500, name: JOHTO_BOXES.common.name },
  { id: "rare", tier: "rare", cost: 4000, name: JOHTO_BOXES.rare.name },
];

export function pveBox(id: string) {
  return PVE_BOXES.find((b) => b.id === id) ?? null;
}

/** Fallback de poder quando precisamos comparar equipes (soma dos stats principais + nível). */
export function teamPower(members: { level: number; force: number; agility: number; instinct: number; vitality: number }[]): number {
  return Math.round(members.reduce((s, m) => s + m.level * 4 + m.force + m.agility + m.instinct + m.vitality, 0));
}

/** Escolhe a réplica mais próxima do poder do jogador dentro da faixa; null = usar bot de reserva. */
export function pickDoppel<T extends { power: number; playerId: string }>(
  pool: T[],
  playerId: string,
  playerPower: number,
  random: () => number = Math.random,
  elite = false,
  clonesDefeated = 0,
): T | null {
  const { min, max } = doppelPowerRange(playerPower, elite, clonesDefeated);
  const fits = pool.filter((s) => s.playerId !== playerId && s.power >= min && s.power <= max);
  return fits.length ? fits[Math.floor(random() * fits.length)] : null;
}
