import { z } from "zod";

// Config editável pelo admin (app_settings.zl27_config). Sem prisma aqui:
// este arquivo também é importado por componentes cliente.

const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

export const rewardSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ZC"), amount: int(1, 1_000_000) }),
  z.object({ kind: z.literal("LC"), amount: int(1, 100_000) }),
  z.object({ kind: z.literal("ITEM"), shopItemId: z.string().min(1), name: z.string().min(1).max(120), qty: int(1, 99) }),
  z.object({ kind: z.literal("EGG"), eggType: z.enum(["COMMON", "RARE", "SPECIAL", "LAB", "EVENT", "CELESTIAL", "EGG_GEN1", "EGG_GEN2", "EGG_GEN3", "EGG_GEN4", "EGG_GEN5", "EGG_GEN6", "EGG_GEN7", "EGG_GEN8", "EGG_GEN9", "EGG_GEN6PLUS"]), qty: int(1, 20) }),
  z.object({ kind: z.literal("FOOD"), foodType: z.enum(["FOOD", "SWEET", "RARE_SWEET"]), qty: int(1, 999) }),
  z.object({ kind: z.literal("STICKER"), cardId: z.string().min(1), name: z.string().min(1).max(120) }),
  z.object({ kind: z.literal("STICKER_PACK"), packName: z.string().min(1).max(120) }),
]);
export type Zl27Reward = z.infer<typeof rewardSchema>;

const prizeSchema = z.object({ name: z.string().trim().min(1).max(60), rewards: z.array(rewardSchema).max(20) });

export const zl27ConfigSchema = z.object({
  eventName: z.string().trim().min(1).max(60),
  ticketName: z.string().trim().min(1).max(40),
  ticketNamePlural: z.string().trim().min(1).max(40),
  ticketIcon: z.string().trim().min(1).max(8),
  tiers: z.array(prizeSchema).length(6), // índice 0 = 1 acerto … 5 = 6 acertos
  consolation: prizeSchema,
  scratch: z.object({
    winChancePct: z.coerce.number().min(0).max(100),
    items: z.array(z.object({
      id: z.string().min(1).max(40),
      // Nome/imagem vêm do item original (1º prêmio); label/icon são só legado.
      label: z.string().trim().max(40).optional(),
      icon: z.string().trim().max(8).optional(),
      weight: int(0, 10_000),
      rewards: z.array(rewardSchema).min(1).max(10),
    })).max(30),
  }),
});
export type Zl27Config = z.infer<typeof zl27ConfigSchema>;

// Padrões calibrados para o globo 1–30 (chances: 1/3, 1/3, 1/7, 1/37, 1/482, 1/21.206).
export const DEFAULT_ZL27_CONFIG: Zl27Config = {
  eventName: "ZikaLoot 2027",
  ticketName: "Faísca da Temporada 2",
  ticketNamePlural: "Faíscas da Temporada 2",
  ticketIcon: "🎇",
  tiers: [
    { name: "Centelha", rewards: [{ kind: "ZC", amount: 10 }] },
    { name: "Brilho", rewards: [{ kind: "ZC", amount: 30 }] },
    { name: "Estrela", rewards: [{ kind: "ZC", amount: 100 }, { kind: "FOOD", foodType: "FOOD", qty: 3 }] },
    { name: "Cometa", rewards: [{ kind: "ZC", amount: 250 }, { kind: "EGG", eggType: "COMMON", qty: 1 }] },
    { name: "Supernova", rewards: [{ kind: "LC", amount: 50 }, { kind: "EGG", eggType: "SPECIAL", qty: 1 }] },
    { name: "JACKPOT da Temporada 2", rewards: [{ kind: "LC", amount: 1000 }, { kind: "ZC", amount: 10000 }, { kind: "EGG", eggType: "CELESTIAL", qty: 1 }] },
  ],
  consolation: { name: "Consolação da Temporada 2", rewards: [{ kind: "LC", amount: 200 }, { kind: "EGG", eggType: "EVENT", qty: 1 }] },
  scratch: {
    winChancePct: 20,
    items: [
      { id: "zc", weight: 30, rewards: [{ kind: "ZC", amount: 150 }] },
      { id: "food", weight: 25, rewards: [{ kind: "FOOD", foodType: "FOOD", qty: 5 }] },
      { id: "sweet", weight: 20, rewards: [{ kind: "FOOD", foodType: "SWEET", qty: 3 }] },
      { id: "egg-common", weight: 10, rewards: [{ kind: "EGG", eggType: "COMMON", qty: 1 }] },
      { id: "rare-sweet", weight: 8, rewards: [{ kind: "FOOD", foodType: "RARE_SWEET", qty: 1 }] },
      { id: "egg-rare", weight: 5, rewards: [{ kind: "EGG", eggType: "RARE", qty: 1 }] },
      { id: "lc", weight: 2, rewards: [{ kind: "LC", amount: 5 }] },
    ],
  },
};

export function normalizeZl27Config(raw: unknown): Zl27Config {
  const parsed = zl27ConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_ZL27_CONFIG;
}

export const DECOY_ICONS: Record<string, string> = { "decoy:balão": "🎈", "decoy:meia": "🧦", "decoy:biscoito": "🍪" };

// Objetivos diários (1 bilhete cada, dia civil de Brasília).
export const OBJECTIVES = [
  { key: "CHECKIN", label: "Passar na ZikaLoot 2027 hoje", icon: "✨" },
  { key: "BATTLE", label: "Fazer 1 combate na Arena Z", icon: "⚔️" },
  { key: "WIN", label: "Vencer 1 combate na Arena Z", icon: "🏆" },
  { key: "PVE_RESIST", label: "Jogar 1 Desafio PvE: Resistência", icon: "🛡️" },
  { key: "PVE_DOPPEL", label: "Jogar 1 Desafio PvE: Doppelgänger", icon: "👥" },
] as const;
export type ObjectiveKey = (typeof OBJECTIVES)[number]["key"];

// ── Visual de um prêmio (nome + imagem originais do jogo) ────────────────────
export type RewardCatalog = {
  shopItems: { id: string; name: string; type: string; imageUrl: string | null }[];
  packs: { name: string; imageUrl: string | null }[];
  cards: { id: string; name: string; imageUrl: string | null }[];
};
export type RewardDisplay = { label: string; image: string | null; icon: string };

const EGG_SHOP: Record<string, string> = { COMMON: "EGG_COMMON", RARE: "EGG_RARE", SPECIAL: "EGG_SPECIAL", LAB: "EGG_LAB", EVENT: "EGG_EVENT" };
const EGG_FALLBACK: Record<string, string> = {
  CELESTIAL: "https://fwxqywivezsixamietps.supabase.co/storage/v1/object/public/assets/Icons/IconeOrigem_Celestial.webp",
  LAB: "https://fwxqywivezsixamietps.supabase.co/storage/v1/render/image/public/assets/items/lab-egg-v1.webp?width=256&height=256&resize=contain&quality=85&format=webp",
  EVENT: "https://fwxqywivezsixamietps.supabase.co/storage/v1/render/image/public/assets/items/event-egg-v1.webp?width=256&height=256&resize=contain&quality=85&format=webp",
};
const EGG_NAME: Record<string, string> = { COMMON: "Ovo Comum", RARE: "Ovo Raro", SPECIAL: "Ovo Especial", EVENT: "Ovo de Evento", LAB: "Ovo de Laboratório", CELESTIAL: "Ovo Celestial" };
const FOOD_SHOP: Record<string, { type: string; name: string; icon: string }> = {
  FOOD: { type: "MASCOT_FOOD", name: "Comida de Mascote", icon: "🍖" },
  SWEET: { type: "MASCOT_SWEET", name: "Doce de Mascote", icon: "🍬" },
  RARE_SWEET: { type: "MASCOT_RARE_SWEET", name: "Doce Raro", icon: "🍭" },
};
// Mesmos símbolos que a ZikaShop usa quando o item não tem imagem.
const SHOP_EMOJI: Record<string, string> = { MASCOT_FOOD: "🍖", MASCOT_SWEET: "🍬", MASCOT_BUFF_EXP: "⚡", MASCOT_BUFF_STAT: "💊", MASCOT_BUFF_HAPPY: "🍯", MASCOT_BUFF_LUCK: "🍀", MASCOT_BUFF_MOOD: "💧", TITLE: "🏷️", BANNER: "🖼️", FRAME: "🖼️" };

export function rewardDisplay(r: Zl27Reward, c: RewardCatalog): RewardDisplay {
  const qty = (n: number) => (n > 1 ? ` x${n}` : "");
  switch (r.kind) {
    case "ZC": return { label: `${r.amount.toLocaleString("pt-BR")} ZikaCoins`, image: null, icon: "🪙" };
    case "LC": return { label: `${r.amount.toLocaleString("pt-BR")} LigaCash`, image: null, icon: "💎" };
    case "EGG": {
      const shop = c.shopItems.find((i) => i.type === EGG_SHOP[r.eggType]);
      return { label: `${shop?.name ?? EGG_NAME[r.eggType] ?? `Ovo ${r.eggType}`}${qty(r.qty)}`, image: shop?.imageUrl ?? EGG_FALLBACK[r.eggType] ?? "/mascot/egg-common.webp", icon: "🥚" };
    }
    case "FOOD": {
      const f = FOOD_SHOP[r.foodType];
      const shop = c.shopItems.find((i) => i.type === f.type);
      return { label: `${shop?.name ?? f.name}${qty(r.qty)}`, image: shop?.imageUrl ?? null, icon: f.icon };
    }
    case "ITEM": {
      const shop = c.shopItems.find((i) => i.id === r.shopItemId);
      return { label: `${shop?.name ?? r.name}${qty(r.qty)}`, image: shop?.imageUrl ?? null, icon: (shop && SHOP_EMOJI[shop.type]) ?? "🎁" };
    }
    case "STICKER": {
      const card = c.cards.find((x) => x.id === r.cardId);
      return { label: `Figurinha ${card?.name ?? r.name}`, image: card?.imageUrl ?? null, icon: "🃏" };
    }
    case "STICKER_PACK": {
      const pack = c.packs.find((p) => p.name === r.packName);
      return { label: r.packName, image: pack?.imageUrl ?? null, icon: "📦" };
    }
  }
}
