// Prêmios do Papai Noel: módulo PURO (sem prisma), importável do cliente (painel admin simula sorteios aqui).

export const SANTA_MIN_HOURS = 4;
export const SANTA_MAX_HOURS = 6;
/** Cada passagem fica disponível por 15 min com as chances normais; depois, mais 10 min "atrasado"; passou disso, ele vai embora e NÃO acumula. */
export const SANTA_LATE_AFTER_MIN = 15;
export const SANTA_LATE_WINDOW_MIN = 10;
export const SANTA_EXPIRE_MIN = SANTA_LATE_AFTER_MIN + SANTA_LATE_WINDOW_MIN;
/** Chance de, num resgate atrasado (15–25 min), o sorteio usar a tabela de presentes especiais (senão, a tabela normal). */
export const SANTA_LATE_BONUS_CHANCE = 0.5;

export type SantaRarity = "common" | "good" | "rare" | "epic";
export type SantaEgg = "COMMON" | "RARE" | "SPECIAL" | "LAB" | "EVENT";

export type SantaPrize = { id: string; weight: number; label: string; emoji: string; rarity: SantaRarity; bonus?: true } & (
  | { kind: "ZC"; amount: number }
  | { kind: "FOOD"; food: "FOOD" | "SWEET" | "RARE_SWEET"; amount: number }
  | { kind: "ITEM"; item: string; amount: number } // item da loja, por nome
  | { kind: "EGG"; egg: SantaEgg; amount: number }
  | { kind: "CANE" } // +1 no total de bengalas de açúcar da comunidade (Amigo Oculto), sem check-in
);

/** Tabela normal (presentes bobinhos). */
export const SANTA_PRIZES: SantaPrize[] = [
  { id: "zc10", kind: "ZC", amount: 10, weight: 30, label: "10 ZikaCoins", emoji: "🪙", rarity: "common" },
  { id: "zc25", kind: "ZC", amount: 25, weight: 15, label: "25 ZikaCoins", emoji: "💰", rarity: "good" },
  { id: "zc50", kind: "ZC", amount: 50, weight: 5, label: "50 ZikaCoins", emoji: "🤑", rarity: "rare" },
  { id: "food2", kind: "FOOD", food: "FOOD", amount: 2, weight: 25, label: "2 Comidas de mascote", emoji: "🍖", rarity: "common" },
  { id: "sweet1", kind: "FOOD", food: "SWEET", amount: 1, weight: 20, label: "1 Doce de mascote", emoji: "🍬", rarity: "common" },
  { id: "sweet3", kind: "FOOD", food: "SWEET", amount: 3, weight: 4, label: "3 Doces de mascote", emoji: "🍭", rarity: "good" },
  { id: "rare1", kind: "FOOD", food: "RARE_SWEET", amount: 1, weight: 1, label: "1 Doce Raro", emoji: "🎄", rarity: "rare" },
  { id: "bengala-base", kind: "CANE", weight: 3, label: "1 Bengala Doce para a comunidade", emoji: "🍬", rarity: "rare" },
];

const B = true as const;
/** Presentes especiais: só saem quando o jogador perdeu a passagem (e na chance acima). Pesos relativos. */
export const SANTA_LATE_PRIZES: SantaPrize[] = [
  { id: "agua1", kind: "ITEM", item: "Água Fresca", amount: 1, weight: 22, label: "1 Água Fresca", emoji: "💧", rarity: "good", bonus: B },
  { id: "agua3", kind: "ITEM", item: "Água Fresca", amount: 3, weight: 6, label: "3 Águas Frescas", emoji: "💦", rarity: "good", bonus: B },
  { id: "pena-comum", kind: "ITEM", item: "Pena Arco-Íris Comum", amount: 1, weight: 16, label: "Pena de reset Comum", emoji: "🪶", rarity: "good", bonus: B },
  { id: "pena-rara", kind: "ITEM", item: "Pena Arco-Íris Rara", amount: 1, weight: 6, label: "Pena de reset Rara", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "pena-evento", kind: "ITEM", item: "Pena Arco-Íris de Evento", amount: 1, weight: 4, label: "Pena de reset de Evento", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "pena-lab", kind: "ITEM", item: "Pena Arco-Íris de Laboratório", amount: 1, weight: 2, label: "Pena de reset de Laboratório", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "ovo-comum", kind: "EGG", egg: "COMMON", amount: 1, weight: 14, label: "1 Ovo Comum", emoji: "🥚", rarity: "good", bonus: B },
  { id: "ovo-raro", kind: "EGG", egg: "RARE", amount: 1, weight: 9, label: "1 Ovo Raro", emoji: "🥚", rarity: "rare", bonus: B },
  { id: "ovo-evento", kind: "EGG", egg: "EVENT", amount: 1, weight: 5, label: "1 Ovo de Evento", emoji: "🎄", rarity: "rare", bonus: B },
  { id: "ovo-especial", kind: "EGG", egg: "SPECIAL", amount: 1, weight: 4, label: "1 Ovo Especial", emoji: "🌟", rarity: "epic", bonus: B },
  { id: "bengala", kind: "CANE", weight: 4, label: "1 Bengala Doce para a comunidade", emoji: "🍬", rarity: "rare", bonus: B },
  { id: "ovo-lab", kind: "EGG", egg: "LAB", amount: 1, weight: 1, label: "1 Ovo de Laboratório", emoji: "🧪", rarity: "epic", bonus: B },
];

export const ALL_SANTA_PRIZES = [...SANTA_PRIZES, ...SANTA_LATE_PRIZES];

export function pickSantaPrize(pool: SantaPrize[], rand = Math.random()): SantaPrize {
  const total = pool.reduce((s, p) => s + p.weight, 0);
  let r = rand * total;
  for (const p of pool) { r -= p.weight; if (r < 0) return p; }
  return pool[0];
}

/** `late` = o jogador perdeu o horário. `exclude` = prêmios indisponíveis (item sem cadastro, sem bengala elegível). */
export function rollSantaPrize({ late = false, exclude, rand = Math.random }: { late?: boolean; exclude?: ReadonlySet<string>; rand?: () => number } = {}): SantaPrize {
  const pool = late && rand() < SANTA_LATE_BONUS_CHANCE ? SANTA_LATE_PRIZES : SANTA_PRIZES;
  const ok = exclude?.size ? pool.filter((p) => !exclude.has(p.id)) : pool;
  return pickSantaPrize(ok.length ? ok : SANTA_PRIZES, rand());
}

export type SantaSlotPhase = "waiting" | "normal" | "late" | "expired";
/** Estado da passagem que começa em `slotAt`: aguardando, disponível (normal), atrasado ou já foi embora. */
export function santaSlotPhase(slotAt: Date, now = new Date()): SantaSlotPhase {
  const min = (now.getTime() - slotAt.getTime()) / 60_000;
  return min < 0 ? "waiting" : min <= SANTA_LATE_AFTER_MIN ? "normal" : min <= SANTA_EXPIRE_MIN ? "late" : "expired";
}
export const santaSlotExpiresAt = (slotAt: Date) => new Date(slotAt.getTime() + SANTA_EXPIRE_MIN * 60_000);

export function nextSantaAt(from = new Date(), rand = Math.random()): Date {
  const hours = SANTA_MIN_HOURS + rand * (SANTA_MAX_HOURS - SANTA_MIN_HOURS);
  return new Date(from.getTime() + Math.round(hours * 3_600_000));
}
