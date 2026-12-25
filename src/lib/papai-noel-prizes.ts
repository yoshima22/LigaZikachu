// Prêmios do Papai Noel: módulo PURO (sem prisma), importável do cliente (painel admin edita/simula sorteios aqui).

/** Janela do evento (BRT): 01/12/2026 00:00 até 25/12/2026 00:00 (junto com a entrega do Amigo Oculto). */
export const SANTA_STARTS_AT = new Date("2026-12-01T03:00:00.000Z");
export const SANTA_ENDS_AT = new Date("2026-12-25T03:00:00.000Z");
export const SANTA_MIN_HOURS = 4;
export const SANTA_MAX_HOURS = 6;
/** Cada passagem fica disponível por 15 min com as chances normais; depois, mais 10 min "atrasado"; passou disso, ele vai embora e NÃO acumula. */
export const SANTA_LATE_AFTER_MIN = 15;
export const SANTA_LATE_WINDOW_MIN = 10;
export const SANTA_EXPIRE_MIN = SANTA_LATE_AFTER_MIN + SANTA_LATE_WINDOW_MIN;
export type SantaRarity = "common" | "good" | "rare" | "epic";
export type SantaEgg = "COMMON" | "RARE" | "SPECIAL" | "LAB" | "EVENT";

/** `chance` em % para quem pega NA HORA (0–15 min) e para quem pega ATRASADO (15–25 min). Cada coluna deve somar 100. */
export type SantaChance = { normal: number; late: number };
export type SantaPrize = { id: string; chance: SantaChance; name: string; plural: string; label: string; emoji: string; rarity: SantaRarity; /** presente especial (só tem chance relevante para quem chega na hora) */ bonus?: true } & (
  | { kind: "ZC"; amount: number }
  | { kind: "FOOD"; food: "FOOD" | "SWEET" | "RARE_SWEET"; amount: number }
  | { kind: "ITEM"; item: string; amount: number } // item da loja, por nome
  | { kind: "EGG"; egg: SantaEgg; amount: number }
  | { kind: "CANE"; amount: number } // soma no total de bengalas de açúcar da comunidade (Amigo Oculto), sem check-in
);

type Def = Omit<SantaPrize, "label" | "chance"> & { n: number; l: number };
const label = (p: { name: string; plural: string }, amount: number) => `${amount} ${amount === 1 ? p.name : p.plural}`;
const mk = ({ n, l, ...d }: Def): SantaPrize => ({ ...d, chance: { normal: n, late: l }, label: label(d, d.amount) } as SantaPrize);
const B = true as const;
const CANE = { name: "Bengala Doce para a comunidade", plural: "Bengalas Doces para a comunidade", emoji: "🍬" };

/**
 * Padrão. Quem pega na hora tem 55% de presentes simples + 45% de especiais; quem pega atrasado só leva simples.
 * Cada coluna soma 100.
 */
export const SANTA_PRIZES: SantaPrize[] = ([
  { id: "zc10", kind: "ZC", amount: 10, n: 15, l: 28, name: "ZikaCoin", plural: "ZikaCoins", emoji: "🪙", rarity: "common" },
  { id: "zc25", kind: "ZC", amount: 25, n: 8, l: 15, name: "ZikaCoin", plural: "ZikaCoins", emoji: "💰", rarity: "good" },
  { id: "zc50", kind: "ZC", amount: 50, n: 3, l: 4, name: "ZikaCoin", plural: "ZikaCoins", emoji: "🤑", rarity: "rare" },
  { id: "food2", kind: "FOOD", food: "FOOD", amount: 2, n: 13, l: 25, name: "Comida de mascote", plural: "Comidas de mascote", emoji: "🍖", rarity: "common" },
  { id: "sweet1", kind: "FOOD", food: "SWEET", amount: 1, n: 10, l: 20, name: "Doce de mascote", plural: "Doces de mascote", emoji: "🍬", rarity: "common" },
  { id: "sweet3", kind: "FOOD", food: "SWEET", amount: 3, n: 3, l: 4, name: "Doce de mascote", plural: "Doces de mascote", emoji: "🍭", rarity: "good" },
  { id: "rare1", kind: "FOOD", food: "RARE_SWEET", amount: 1, n: 1, l: 1, name: "Doce Raro", plural: "Doces Raros", emoji: "🎄", rarity: "rare" },
  { id: "bengala-base", kind: "CANE", amount: 1, n: 2, l: 3, ...CANE, rarity: "rare" },
  // Especiais
  { id: "agua1", kind: "ITEM", item: "Água Fresca", amount: 1, n: 11, l: 0, name: "Água Fresca", plural: "Águas Frescas", emoji: "💧", rarity: "good", bonus: B },
  { id: "agua3", kind: "ITEM", item: "Água Fresca", amount: 3, n: 3, l: 0, name: "Água Fresca", plural: "Águas Frescas", emoji: "💦", rarity: "good", bonus: B },
  { id: "pena-comum", kind: "ITEM", item: "Pena Arco-Íris Comum", amount: 1, n: 7, l: 0, name: "Pena de reset Comum", plural: "Penas de reset Comuns", emoji: "🪶", rarity: "good", bonus: B },
  { id: "pena-rara", kind: "ITEM", item: "Pena Arco-Íris Rara", amount: 1, n: 3, l: 0, name: "Pena de reset Rara", plural: "Penas de reset Raras", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "pena-evento", kind: "ITEM", item: "Pena Arco-Íris de Evento", amount: 1, n: 2, l: 0, name: "Pena de reset de Evento", plural: "Penas de reset de Evento", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "pena-lab", kind: "ITEM", item: "Pena Arco-Íris de Laboratório", amount: 1, n: 1, l: 0, name: "Pena de reset de Laboratório", plural: "Penas de reset de Laboratório", emoji: "🪶", rarity: "rare", bonus: B },
  { id: "ovo-comum", kind: "EGG", egg: "COMMON", amount: 1, n: 7.5, l: 0, name: "Ovo Comum", plural: "Ovos Comuns", emoji: "🥚", rarity: "good", bonus: B },
  { id: "ovo-raro", kind: "EGG", egg: "RARE", amount: 1, n: 4, l: 0, name: "Ovo Raro", plural: "Ovos Raros", emoji: "🥚", rarity: "rare", bonus: B },
  { id: "ovo-evento", kind: "EGG", egg: "EVENT", amount: 1, n: 2, l: 0, name: "Ovo de Evento", plural: "Ovos de Evento", emoji: "🎄", rarity: "rare", bonus: B },
  { id: "ovo-especial", kind: "EGG", egg: "SPECIAL", amount: 1, n: 2, l: 0, name: "Ovo Especial", plural: "Ovos Especiais", emoji: "🌟", rarity: "epic", bonus: B },
  { id: "bengala", kind: "CANE", amount: 1, n: 2, l: 0, ...CANE, rarity: "rare", bonus: B },
  { id: "ovo-lab", kind: "EGG", egg: "LAB", amount: 1, n: 0.5, l: 0, name: "Ovo de Laboratório", plural: "Ovos de Laboratório", emoji: "🧪", rarity: "epic", bonus: B },
] as Def[]).map(mk);

export const ALL_SANTA_PRIZES = SANTA_PRIZES;

export const SANTA_GIFT_SUMMARY = "Presente do Papai Noel: ";
export type SantaGiftTotal = { name: string; emoji: string; qty: number; times: number; /** imagem própria (loja/ovo), quando existe */ imageUrl?: string | null; cane?: boolean };

/** Soma os presentes entregues por item, na ordem da tabela. `labels` = "15 Doces de mascote" (quantidade + nome da época). */
export function totalSantaGifts(labels: string[]): SantaGiftTotal[] {
  const by = new Map<string, { emoji: string; plural: string; name: string; qty: number; times: number }>();
  for (const p of SANTA_PRIZES) if (!by.has(p.name)) by.set(p.name, { emoji: p.emoji, name: p.name, plural: p.plural, qty: 0, times: 0 });
  const canonical = new Map(SANTA_PRIZES.flatMap((p) => [[p.name, p.name], [p.plural, p.name]]));
  for (const l of labels) {
    const m = /^(\d+) (.+)$/.exec(l);
    if (!m) continue;
    const key = canonical.get(m[2]) ?? m[2];
    const t = by.get(key) ?? { emoji: "🎁", name: key, plural: key, qty: 0, times: 0 };
    t.qty += Number(m[1]);
    t.times++;
    by.set(key, t);
  }
  return [...by.values()].filter((t) => t.times > 0).map(({ plural, name, ...t }) => ({ ...t, name: t.qty === 1 ? name : plural }));
}

// ── Ajustes do admin (quantidade e % por prêmio e fase) ──

export type SantaPrizeOverride = { amount?: number; normal?: number; late?: number };
export type SantaOverrides = Record<string, SantaPrizeOverride>;

const AMOUNT_CAP: Record<SantaPrize["kind"], number> = { ZC: 100_000, FOOD: 1000, ITEM: 100, EGG: 20, CANE: 100 };

/** Limpa o que veio do cliente/banco: só ids conhecidos, números finitos e dentro dos limites; valores iguais ao padrão são descartados. */
export function sanitizeSantaOverrides(raw: unknown): SantaOverrides {
  const out: SantaOverrides = {};
  if (!raw || typeof raw !== "object") return out;
  for (const def of SANTA_PRIZES) {
    const o = (raw as Record<string, unknown>)[def.id];
    if (!o || typeof o !== "object") continue;
    const r: SantaPrizeOverride = {};
    const a = Number((o as SantaPrizeOverride).amount);
    if (Number.isFinite(a)) { const v = Math.min(Math.max(Math.round(a), 1), AMOUNT_CAP[def.kind]); if (v !== def.amount) r.amount = v; }
    for (const k of ["normal", "late"] as const) {
      const c = Number((o as SantaPrizeOverride)[k]);
      if (Number.isFinite(c)) { const v = Math.round(Math.min(Math.max(c, 0), 100) * 100) / 100; if (v !== def.chance[k]) r[k] = v; }
    }
    if (Object.keys(r).length) out[def.id] = r;
  }
  return out;
}

/** Aplica os ajustes ao padrão (quantidade, %, rótulo recalculado). */
export function applySantaOverrides(overrides?: SantaOverrides): SantaPrize[] {
  return SANTA_PRIZES.map((p) => {
    const o = overrides?.[p.id];
    if (!o) return p;
    const amount = o.amount ?? p.amount;
    return { ...p, amount, label: label(p, amount), chance: { normal: o.normal ?? p.chance.normal, late: o.late ?? p.chance.late } } as SantaPrize;
  });
}

export const santaPhaseTotal = (prizes: SantaPrize[], late: boolean) => prizes.reduce((s, p) => s + (late ? p.chance.late : p.chance.normal), 0);

/** Sorteia pela coluna da fase (as chances são normalizadas, então não precisam somar exatamente 100). `exclude` = prêmios indisponíveis. */
export function rollSantaPrize({ late = false, exclude, rand = Math.random, prizes = SANTA_PRIZES }: { late?: boolean; exclude?: ReadonlySet<string>; rand?: () => number; prizes?: SantaPrize[] } = {}): SantaPrize {
  const w = (p: SantaPrize) => (late ? p.chance.late : p.chance.normal);
  let pool = prizes.filter((p) => w(p) > 0 && !exclude?.has(p.id));
  if (!pool.length) pool = SANTA_PRIZES.filter((p) => (late ? p.chance.late : p.chance.normal) > 0 && !exclude?.has(p.id));
  if (!pool.length) return SANTA_PRIZES[0];
  let r = rand() * pool.reduce((s, p) => s + w(p), 0);
  for (const p of pool) { r -= w(p); if (r < 0) return p; }
  return pool[pool.length - 1];
}

export type SantaSlotPhase = "waiting" | "normal" | "late" | "expired";
/** Estado da passagem que começa em `slotAt`: aguardando, disponível (normal), atrasado ou já foi embora. */
export function santaSlotPhase(slotAt: Date, now = new Date()): SantaSlotPhase {
  const min = (now.getTime() - slotAt.getTime()) / 60_000;
  return min < 0 ? "waiting" : min <= SANTA_LATE_AFTER_MIN ? "normal" : min <= SANTA_EXPIRE_MIN ? "late" : "expired";
}
export const santaSlotExpiresAt = (slotAt: Date) => new Date(slotAt.getTime() + SANTA_EXPIRE_MIN * 60_000);

// ── Horários SINCRONIZADOS: o Papai Noel passa no mesmo instante para todos os jogadores ──

/** Intervalo (ms) entre a passagem k-1 e a k: sorteado entre 4 e 6 h, mas determinístico (igual em qualquer servidor, sem cron nem banco). */
function slotGapMs(k: number) {
  let a = (Math.imul(k + 1, 0x9e3779b1) ^ 0x5a17) | 0;
  a = Math.imul(a ^ (a >>> 15), 1 | a);
  a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a;
  const r = ((a ^ (a >>> 14)) >>> 0) / 4294967296;
  return Math.round((SANTA_MIN_HOURS + r * (SANTA_MAX_HOURS - SANTA_MIN_HOURS)) * 60) * 60_000;
}

/** Início de todas as passagens até `until` (as sorteadas + as extras que o admin adicionou), em ordem. */
export function santaGlobalSlots(until: Date, extra: Date[] = []): Date[] {
  const out: Date[] = [];
  let t = SANTA_STARTS_AT.getTime();
  for (let k = 0; ; k++) {
    t += slotGapMs(k);
    if (t >= SANTA_ENDS_AT.getTime() || t > until.getTime()) break;
    out.push(new Date(t));
  }
  for (const e of extra) if (e.getTime() <= until.getTime()) out.push(e);
  return out.sort((a, b) => +a - +b);
}

export type SantaGlobalState = {
  /** passagem aberta agora (até 25 min depois do início), se houver */
  current: { start: Date; phase: SantaSlotPhase } | null;
  /** próxima passagem (início depois de agora) */
  next: Date | null;
  /** próximas passagens a partir de agora (para o painel) */
  upcoming: Date[];
};

export function santaGlobalState(now = new Date(), extra: Date[] = []): SantaGlobalState {
  const horizon = new Date(now.getTime() + 36 * 3_600_000);
  const slots = santaGlobalSlots(horizon, extra);
  const started = slots.filter((s) => s <= now);
  const last = started[started.length - 1];
  const phase = last ? santaSlotPhase(last, now) : null;
  const upcoming = slots.filter((s) => s > now);
  return { current: last && phase && phase !== "expired" && phase !== "waiting" ? { start: last, phase } : null, next: upcoming[0] ?? null, upcoming: upcoming.slice(0, 8) };
}

/** Passagens extras do admin: datas válidas, entre ontem e daqui a 60 dias, no máximo 30. */
export function sanitizeExtraSlots(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const lo = Date.now() - 24 * 3_600_000, hi = Date.now() + 60 * 24 * 3_600_000;
  const ok = raw.map((x) => new Date(String(x))).filter((d) => !Number.isNaN(+d) && +d >= lo && +d <= hi).map((d) => d.toISOString());
  return [...new Set(ok)].sort().slice(-30);
}
export const extraSlotDates = (iso: string[] | undefined) => (iso ?? []).map((x) => new Date(x)).filter((d) => !Number.isNaN(+d));

/** O jogador já pegou o presente desta passagem? (totalClaims = 0 são registros antigos sem resgate) */
export const santaClaimedSlot = (row: { lastClaimAt: Date; totalClaims: number } | null | undefined, slotStart: Date) => !!row && row.totalClaims > 0 && row.lastClaimAt >= slotStart;

export function nextSantaAt(from = new Date(), rand = Math.random()): Date {
  const hours = SANTA_MIN_HOURS + rand * (SANTA_MAX_HOURS - SANTA_MIN_HOURS);
  return new Date(from.getTime() + Math.round(hours * 3_600_000));
}
