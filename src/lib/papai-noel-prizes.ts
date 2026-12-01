// Prêmios do Papai Noel: módulo PURO (sem prisma), importável do cliente (painel admin edita/simula sorteios aqui).

export const SANTA_MIN_HOURS = 4;
export const SANTA_MAX_HOURS = 6;
/** Cada passagem fica disponível por 15 min com as chances normais; depois, mais 10 min "atrasado"; passou disso, ele vai embora e NÃO acumula. */
export const SANTA_LATE_AFTER_MIN = 15;
export const SANTA_LATE_WINDOW_MIN = 10;
export const SANTA_EXPIRE_MIN = SANTA_LATE_AFTER_MIN + SANTA_LATE_WINDOW_MIN;
/** Padrão: chance de, num resgate atrasado (15–25 min), o sorteio usar a tabela de presentes especiais (senão, a normal). Editável no painel. */
export const SANTA_LATE_BONUS_CHANCE = 0.5;

export type SantaRarity = "common" | "good" | "rare" | "epic";
export type SantaEgg = "COMMON" | "RARE" | "SPECIAL" | "LAB" | "EVENT";

export type SantaPrize = { id: string; weight: number; name: string; plural: string; label: string; emoji: string; rarity: SantaRarity; bonus?: true } & (
  | { kind: "ZC"; amount: number }
  | { kind: "FOOD"; food: "FOOD" | "SWEET" | "RARE_SWEET"; amount: number }
  | { kind: "ITEM"; item: string; amount: number } // item da loja, por nome
  | { kind: "EGG"; egg: SantaEgg; amount: number }
  | { kind: "CANE"; amount: number } // soma no total de bengalas de açúcar da comunidade (Amigo Oculto), sem check-in
);

type Def = Omit<SantaPrize, "label"> & { label?: string };
const label = (p: { name: string; plural: string }, amount: number) => `${amount} ${amount === 1 ? p.name : p.plural}`;
const mk = (d: Def): SantaPrize => ({ ...d, label: label(d, d.amount) } as SantaPrize);
const B = true as const;

/** Tabela normal (presentes bobinhos). */
export const SANTA_PRIZES: SantaPrize[] = ([
  { id: "zc10", kind: "ZC", amount: 10, weight: 30, name: "ZikaCoin", plural: "ZikaCoins", emoji: "🪙", rarity: "common" },
  { id: "zc25", kind: "ZC", amount: 25, weight: 15, name: "ZikaCoin", plural: "ZikaCoins", emoji: "💰", rarity: "good" },
  { id: "zc50", kind: "ZC", amount: 50, weight: 5, name: "ZikaCoin", plural: "ZikaCoins", emoji: "🤑", rarity: "rare" },
  { id: "food2", kind: "FOOD", food: "FOOD", amount: 2, weight: 25, name: "Comida de mascote", plural: "Comidas de mascote", emoji: "🍖", rarity: "common" },
  { id: "sweet1", kind: "FOOD", food: "SWEET", amount: 1, weight: 20, name: "Doce de mascote", plural: "Doces de mascote", emoji: "🍬", rarity: "common" },
  { id: "sweet3", kind: "FOOD", food: "SWEET", amount: 3, weight: 4, name: "Doce de mascote", plural: "Doces de mascote", emoji: "🍭", rarity: "good" },
  { id: "rare1", kind: "FOOD", food: "RARE_SWEET", amount: 1, weight: 1, name: "Doce Raro", plural: "Doces Raros", emoji: "🎄", rarity: "rare" },
  { id: "bengala-base", kind: "CANE", amount: 1, weight: 3, name: "Bengala Doce para a comunidade", plural: "Bengalas Doces para a comunidade", emoji: "🍬", rarity: "rare" },
] as Def[]).map(mk);

/** Presentes especiais: só saem quando o jogador está atrasado (e na chance acima). Pesos relativos. */
export const SANTA_LATE_PRIZES: SantaPrize[] = ([
  { id: "agua1", kind: "ITEM", item: "Água Fresca", amount: 1, weight: 22, name: "Água Fresca", plural: "Águas Frescas", emoji: "💧", rarity: "good", bonus: B },
  { id: "agua3", kind: "ITEM", item: "Água Fresca", amount: 3, weight: 6, name: "Água Fresca", plural: "Águas Frescas", emoji: "💦", rarity: "good", bonus: B },
  { id: "pena-comum", kind: "ITEM", item: "Pena Arco-Íris Comum", amount: 1, weight: 16, name: "Pena de reset Comum", plural: "Penas de reset Comuns", emoji: "🪶", rarity: "good", bonus: B },
  { id: "pena-rara", kind: "ITEM", item: "Pena Arco-Íris Rara", amount: 1, weight: 6, name: "Pena de reset Rara", plural: "Penas de reset Raras", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "pena-evento", kind: "ITEM", item: "Pena Arco-Íris de Evento", amount: 1, weight: 4, name: "Pena de reset de Evento", plural: "Penas de reset de Evento", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "pena-lab", kind: "ITEM", item: "Pena Arco-Íris de Laboratório", amount: 1, weight: 2, name: "Pena de reset de Laboratório", plural: "Penas de reset de Laboratório", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "ovo-comum", kind: "EGG", egg: "COMMON", amount: 1, weight: 14, name: "Ovo Comum", plural: "Ovos Comuns", emoji: "🥚", rarity: "good", bonus: B },
  { id: "ovo-raro", kind: "EGG", egg: "RARE", amount: 1, weight: 9, name: "Ovo Raro", plural: "Ovos Raros", emoji: "🥚", rarity: "rare", bonus: B },
  { id: "ovo-evento", kind: "EGG", egg: "EVENT", amount: 1, weight: 5, name: "Ovo de Evento", plural: "Ovos de Evento", emoji: "🎄", rarity: "rare", bonus: B },
  { id: "ovo-especial", kind: "EGG", egg: "SPECIAL", amount: 1, weight: 4, name: "Ovo Especial", plural: "Ovos Especiais", emoji: "🌟", rarity: "epic", bonus: B },
  { id: "bengala", kind: "CANE", amount: 1, weight: 4, name: "Bengala Doce para a comunidade", plural: "Bengalas Doces para a comunidade", emoji: "🍬", rarity: "rare", bonus: B },
  { id: "ovo-lab", kind: "EGG", egg: "LAB", amount: 1, weight: 1, name: "Ovo de Laboratório", plural: "Ovos de Laboratório", emoji: "🧪", rarity: "epic", bonus: B },
] as Def[]).map(mk);

export const ALL_SANTA_PRIZES = [...SANTA_PRIZES, ...SANTA_LATE_PRIZES];

// ── Ajustes do admin (peso e quantidade por prêmio; chance de usar a tabela especial) ──

export type SantaPrizeOverride = { weight?: number; amount?: number };
export type SantaOverrides = Record<string, SantaPrizeOverride>;
export type SantaTables = { normal: SantaPrize[]; late: SantaPrize[]; lateChance: number };

const AMOUNT_CAP: Record<SantaPrize["kind"], number> = { ZC: 100_000, FOOD: 1000, ITEM: 100, EGG: 20, CANE: 100 };
export const SANTA_WEIGHT_MAX = 1000;

/** Limpa o que veio do cliente/banco: só ids conhecidos, números finitos e dentro dos limites; valores iguais ao padrão são descartados. */
export function sanitizeSantaOverrides(raw: unknown): SantaOverrides {
  const out: SantaOverrides = {};
  if (!raw || typeof raw !== "object") return out;
  for (const def of ALL_SANTA_PRIZES) {
    const o = (raw as Record<string, unknown>)[def.id];
    if (!o || typeof o !== "object") continue;
    const w = Number((o as SantaPrizeOverride).weight), a = Number((o as SantaPrizeOverride).amount);
    const r: SantaPrizeOverride = {};
    if (Number.isFinite(w)) { const v = Math.round(Math.min(Math.max(w, 0), SANTA_WEIGHT_MAX) * 100) / 100; if (v !== def.weight) r.weight = v; }
    if (Number.isFinite(a)) { const v = Math.min(Math.max(Math.round(a), 1), AMOUNT_CAP[def.kind]); if (v !== def.amount) r.amount = v; }
    if (r.weight !== undefined || r.amount !== undefined) out[def.id] = r;
  }
  return out;
}

export function sanitizeLateChance(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(Math.min(Math.max(n, 0), 1) * 1000) / 1000 : SANTA_LATE_BONUS_CHANCE;
}

/** Aplica os ajustes às tabelas padrão (peso, quantidade e rótulo recalculado). */
export function santaTables(overrides?: SantaOverrides, lateChance = SANTA_LATE_BONUS_CHANCE): SantaTables {
  const apply = (p: SantaPrize): SantaPrize => {
    const o = overrides?.[p.id];
    if (!o) return p;
    const amount = o.amount ?? p.amount;
    return { ...p, weight: o.weight ?? p.weight, amount, label: label(p, amount) } as SantaPrize;
  };
  return { normal: SANTA_PRIZES.map(apply), late: SANTA_LATE_PRIZES.map(apply), lateChance };
}

export const DEFAULT_SANTA_TABLES: SantaTables = santaTables();

export function pickSantaPrize(pool: SantaPrize[], rand = Math.random()): SantaPrize {
  const live = pool.filter((p) => p.weight > 0);
  const total = live.reduce((s, p) => s + p.weight, 0);
  let r = rand * total;
  for (const p of live) { r -= p.weight; if (r < 0) return p; }
  return live[0] ?? pool[0];
}

/** `late` = passagem atrasada. `exclude` = prêmios indisponíveis (item sem cadastro, sem edição de bengalas). */
export function rollSantaPrize({ late = false, exclude, rand = Math.random, tables = DEFAULT_SANTA_TABLES }: { late?: boolean; exclude?: ReadonlySet<string>; rand?: () => number; tables?: SantaTables } = {}): SantaPrize {
  const usable = (pool: SantaPrize[]) => pool.filter((p) => p.weight > 0 && !exclude?.has(p.id));
  const special = late && rand() < tables.lateChance ? usable(tables.late) : [];
  const pool = special.length ? special : usable(tables.normal);
  return pickSantaPrize(pool.length ? pool : DEFAULT_SANTA_TABLES.normal, rand());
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
