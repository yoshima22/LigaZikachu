/**
 * Premiação da Liga Semanal (puro: usado na tela de regras e no encerramento).
 * Cada jogador recebe UMA caixa com tudo dentro; a entrega é feita por
 * `grantJohtoRewards` quando ele abre a caixa em /caixa-de-presentes.
 */
import type { JohtoReward } from "@/lib/johto-reward-boxes";
import type { WeeklyTier } from "@/lib/weekly-league-tiers";

export const WEEKLY_BOX_KIND = "WEEKLY_LEAGUE_BOX";

export type WeeklyPrize = { upTo: number; label: string; coins: number; items: number };

/** Semana sem divisões. Faixas em ordem: vale a primeira em que `rank <= upTo`. */
export const WEEKLY_PRIZES: WeeklyPrize[] = [
  { upTo: 1, label: "1º", coins: 2500, items: 3 },
  { upTo: 2, label: "2º", coins: 2000, items: 2 },
  { upTo: 3, label: "3º", coins: 1600, items: 1 },
  { upTo: 4, label: "4º", coins: 1300, items: 0 },
  { upTo: 5, label: "5º", coins: 1100, items: 0 },
  { upTo: 6, label: "6º", coins: 1000, items: 0 },
  { upTo: 10, label: "7º ao 10º", coins: 800, items: 0 },
  { upTo: 15, label: "11º ao 15º", coins: 600, items: 0 },
  { upTo: Infinity, label: "16º em diante", coins: 400, items: 0 },
];

const ladder = (coins: number[], items: number[]): WeeklyPrize[] => coins.map((value, i) => {
  const last = i === coins.length - 1;
  return { upTo: last ? Infinity : i + 1, label: last ? `${i + 1}º em diante` : `${i + 1}º`, coins: value, items: items[i] ?? 0 };
});

export const TIER_PRIZES: Record<WeeklyTier, WeeklyPrize[]> = {
  A: ladder([2500, 2000, 1600, 1300, 1100, 1000], [4, 3, 2, 1]),
  B: ladder([1500, 1200, 1000, 850, 750, 650, 600], [2, 1]),
  C: ladder([1000, 800, 650, 550, 450], [1]),
};

export const weeklyPrizesOf = (tier?: string | null) => TIER_PRIZES[tier as WeeklyTier] ?? WEEKLY_PRIZES;
export const weeklyPrizeForRank = (rank: number, tier?: string | null) => weeklyPrizesOf(tier).find((p) => rank <= p.upTo)!;

const SURPRISE_POOL: { weight: number; reward: Omit<JohtoReward, "quantity"> }[] = [
  { weight: 34, reward: { id: "rare-egg", label: "Ovo Raro", kind: "egg" } },
  { weight: 24, reward: { id: "event-egg", label: "Ovo de Evento", kind: "egg" } },
  { weight: 20, reward: { id: "luck", label: "Amuleto da Sorte", kind: "cosmetic" } },
  { weight: 16, reward: { id: "exp", label: "Vitamina Chocante", kind: "protein" } },
  { weight: 6, reward: { id: "special-egg", label: "Ovo Especial", kind: "egg" } },
];

/** ZC + Ovo de Evento garantido + itens surpresa do pódio. Repetidos são somados. */
export function rollWeeklyLeagueBox(rank: number, tier?: string | null, random: () => number = Math.random): JohtoReward[] {
  const prize = weeklyPrizeForRank(rank, tier);
  const rewards: JohtoReward[] = [
    { id: "coins", label: "ZikaCoins", kind: "coins", quantity: prize.coins },
    { id: "event-egg", label: "Ovo de Evento", kind: "egg", quantity: 1 },
  ];
  for (let i = 0; i < prize.items; i++) {
    const roll = random() * 100;
    let cursor = 0;
    const { reward } = SURPRISE_POOL.find((s) => (cursor += s.weight) > roll) ?? SURPRISE_POOL[0];
    const same = rewards.find((r) => r.id === reward.id);
    if (same) same.quantity++;
    else rewards.push({ ...reward, quantity: 1 });
  }
  return rewards;
}
