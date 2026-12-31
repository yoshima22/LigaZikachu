// Passe "Bem-vindo de Volta": presente para quem ficou mais de 35 dias fora (só dados, sem banco).
import type { DayReward, DayRewardItem } from "@/app/(app)/passe-apoiador/schedule";

export const WELCOME_BACK_LABEL = "Passe Bem-vindo de Volta";
export const WELCOME_BACK_IMAGE = "/images/bem-vindo-de-volta.webp";
export const WELCOME_BACK_SEEN_KEY = "welcome-back-2026-12";
/** app_settings: lista de playerIds com direito ao passe. Sem a linha, ninguém recebe. */
export const WELCOME_BACK_ELIGIBLE_KEY = "welcome-back:eligible";

const egg = (eggType: string, quantity: number, rarityBonusPct: number): DayRewardItem => ({ type: "EGG", eggType, quantity, rarityBonusPct });
const zc = (coins: number): DayRewardItem => ({ type: "COINS", coins });
const shop = (shopItemName: string, n = 1): DayRewardItem[] => Array.from({ length: n }, () => ({ type: "SHOP_ITEM", shopItemName }));

const DAYS: [emoji: string, label: string, rewards: DayRewardItem[]][] = [
  ["🥚", "2 Ovos Raros (+12% de chance) + 1.000 ZikaCoins", [egg("RARE", 2, 12), zc(1000)]],
  ["🍖", "50 Comidas + 15 Doces de Mascote + 2 Águas Frescas", [{ type: "FOOD", quantity: 50 }, { type: "SWEET", quantity: 15 }, ...shop("Água Fresca", 2)]],
  ["🌟", "Ovo Especial (+12% de chance) + Pena Especial", [egg("SPECIAL", 1, 12), ...shop("Pena Arco-Íris Especial")]],
  ["🧺", "1.000 ZikaCoins + Cesta de Piquenique Chocante + 2 Vitaminas Chocantes", [zc(1000), ...shop("Cesta de Piquenique Chocante"), ...shop("Vitamina Chocante", 2)]],
  ["🥚", "3 Ovos Especiais (+16% de chance) + 2 Penas Raras Potentes", [egg("SPECIAL", 3, 16), ...shop("Pena Arco-Íris Rara Potente", 2)]],
  ["💪", "1.500 ZikaCoins + Proteína Zika + 5 Doces Raros", [zc(1500), ...shop("Proteína Zika"), { type: "RARE_SWEET", quantity: 5 }]],
  // 20 é o teto de chance aumentada do sorteio de ovos.
  ["🏆", "Ovo de Laboratório (+10% de chance) + Ovo Especial (+20% de chance) + Pena de Laboratório Potente + 2.000 ZikaCoins", [egg("LAB", 1, 10), egg("SPECIAL", 1, 20), ...shop("Pena Arco-Íris de Laboratório Potente"), zc(2000)]],
];

export const WELCOME_BACK_SCHEDULE: DayReward[] = DAYS.map(([emoji, label, rewards], i) => ({
  day: i + 1, emoji, label, type: rewards[0].type as DayReward["type"], rewards, ...(i === DAYS.length - 1 ? { isMilestone: true } : {}),
}));

/** Meia-noite BRT depois do último dia do passe: o dia 1 é o do primeiro acesso, seja qual for a hora. */
export function welcomeBackExpiresAt(now: Date, days: number): Date {
  const ymd = now.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return new Date(new Date(`${ymd}T00:00:00-03:00`).getTime() + days * 86_400_000);
}
