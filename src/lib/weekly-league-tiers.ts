/**
 * Divisões da Liga Semanal (puro: usado no servidor e na tela).
 * A divisão fica gravada em cada inscrito; `null` = semana sem divisões
 * (ligas antigas e a semana classificatória).
 */
import { swissPairSlot, type PairingPlayer, type PairingResult } from "@/lib/league-pairing";

export type WeeklyTier = "A" | "B" | "C";

export const WEEKLY_TIERS: { id: WeeklyTier; name: string; pokemonId: number; color: string }[] = [
  { id: "A", name: "Liga Mewtwo", pokemonId: 150, color: "#c084fc" },
  { id: "B", name: "Liga Dragonite", pokemonId: 149, color: "#fb923c" },
  { id: "C", name: "Liga Pikachu", pokemonId: 25, color: "#facc15" },
];

/** Primeira semana com divisões. A liga encerrada antes dela serve de classificatória. */
export const WEEKLY_TIERS_START = new Date("2027-01-04T00:00:00Z");

/** A semana anterior à estreia define as divisões. */
export function isQualifierWeek(weekStart: string | Date): boolean {
  const left = WEEKLY_TIERS_START.getTime() - new Date(weekStart).getTime();
  return left > 0 && left < 8 * 86_400_000;
}

/** Quantos sobem e quantos descem por semana. */
export const TIER_MOVES = 2;
const A_SIZE = 6;
const B_SIZE = 6;
const C_MIN = 3; // com 2, os mesmos dois lutariam a semana inteira

export const weeklyTier = (id: string | null | undefined) => WEEKLY_TIERS.find((t) => t.id === id) ?? null;

/** Tamanho de cada divisão, da A para a C. A e B são sempre pares (sem folga); se o total for ímpar, a folga fica na última. */
export function tierSizes(players: number): [number, number, number] {
  const rest = players - A_SIZE;
  if (rest < 2) return [players, 0, 0];
  if (rest < 4 + C_MIN) return [A_SIZE, rest, 0];
  const b = Math.min(B_SIZE, Math.floor((rest - C_MIN) / 2) * 2);
  return [A_SIZE, b, rest - b];
}

export type PreviousResult = { playerId: string; tier: string | null };

/**
 * Monta as divisões da nova semana, da A para a C: cada divisão é preenchida por
 * ordem de direito à vaga. Quem subiu sempre sobe, e a vaga de quem ficou fora vai
 * para o próximo melhor da divisão de baixo.
 * @param previous Resultado da última liga encerrada, do melhor ao pior dentro de cada divisão.
 * @param returning Última divisão de quem não jogou a última liga: volta exatamente uma abaixo.
 */
export function assignTiers(entrants: string[], previous: PreviousResult[], returning = new Map<string, string>()): Map<string, WeeklyTier> {
  const of = (tier: WeeklyTier) => previous.filter((p) => p.tier === tier).map((p) => p.playerId);
  const back = (tier: WeeklyTier) => [...returning].filter(([, t]) => t === tier).map(([id]) => id);
  const [a, b, c] = [of("A"), of("B"), of("C")];
  const up = (list: string[]) => list.slice(0, TIER_MOVES);
  // Quem já está entre os que sobem não entra entre os que descem (divisões pequenas).
  const down = (list: string[]) => list.slice(Math.max(TIER_MOVES, list.length - TIER_MOVES));
  const mid = (list: string[]) => list.slice(TIER_MOVES, Math.max(TIER_MOVES, list.length - TIER_MOVES));
  const general = previous.some((p) => p.tier) ? [] : previous.map((p) => p.playerId); // classificatória: vale a tabela geral
  const lower = [...mid(c), ...down(c), ...down(b), ...general, ...back("B"), ...back("C"), ...entrants];
  const entering = new Set(entrants);
  const sizes = tierSizes(entering.size);
  const result = new Map<string, WeeklyTier>();
  const fill = (tier: WeeklyTier, size: number, order: string[]) => {
    for (const id of order) {
      if (size <= 0) return;
      if (!entering.has(id) || result.has(id)) continue;
      result.set(id, tier);
      size--;
    }
  };
  fill("A", sizes[0], [...up(a), ...mid(a), ...up(b), ...mid(b), ...down(a), ...up(c), ...back("A"), ...lower]);
  // Quem volta da A tira a vaga do pior que ficaria na B, nunca a de quem subiu da C.
  fill("B", sizes[1], [...up(b), ...down(a), ...up(c), ...back("A"), ...mid(b), ...lower]);
  fill("C", sizes[2], [...mid(b), ...back("A"), ...lower, ...up(c), ...down(a)]);
  return result;
}

/** Acrescenta a posição dentro da divisão. A lista já deve vir na ordem da tabela. */
export function withTierRank<T extends { tier?: string | null }>(standings: T[]): (T & { rank: number })[] {
  const count = new Map<string | null, number>();
  return standings.map((p) => {
    const key = p.tier ?? null;
    const rank = (count.get(key) ?? 0) + 1;
    count.set(key, rank);
    return { ...p, rank };
  });
}

/** O que acontece com esta posição no fim da semana. */
export function tierZone(tier: string | null | undefined, rank: number, tierCount: number, hasLower: boolean): "up" | "down" | null {
  if (!tier) return null;
  if (tier !== "A" && rank <= TIER_MOVES) return "up";
  if (hasLower && rank > Math.max(TIER_MOVES, tierCount - TIER_MOVES)) return "down";
  return null;
}

/** Sorteia os confrontos de uma rodada sem misturar divisões. */
export function pairWithinTiers(
  players: (PairingPlayer & { tier?: string | null })[],
  faced: Map<string, Map<string, number>>,
  todayPaired: Map<string, Set<string>>,
  byeCount: Map<string, number>,
  seed: string,
): PairingResult {
  const tiers = [...new Set(players.map((p) => p.tier ?? null))];
  return tiers.flatMap((tier) => swissPairSlot(players.filter((p) => (p.tier ?? null) === tier), faced, todayPaired, byeCount, seed));
}
