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
  // Sorteada na Caixa de Presentes entre as pedras de mega ativas (sem Rayquaza).
  z.object({ kind: z.literal("RANDOM_MEGA"), qty: int(1, 5) }),
]);
export type Zl27Reward = z.infer<typeof rewardSchema>;

const prizeSchema = z.object({ name: z.string().trim().min(1).max(60), rewards: z.array(rewardSchema).max(40) });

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

// Itens reais da loja (IDs de produção) usados nos padrões.
const SHOP = {
  penaLab: ["cmvzhkp7j0004o648x45o9eil", "Pena Arco-Íris de Laboratório"],
  penaLabP: ["cmrxnwp6g0002o6707n5h33s8", "Pena Arco-Íris de Laboratório Potente"],
  penaEsp: ["cmvzhko2v0003o648sdgvjsmo", "Pena Arco-Íris Especial"],
  penaEspP: ["cmq1x8obj000fjp04b9q1ys0p", "Pena Arco-Íris Especial Potente"],
  penaEvt: ["cmvzhkmy30002o6485a2f5a5o", "Pena Arco-Íris de Evento"],
  penaEvtP: ["rainbow-feather-event", "Pena Arco-Íris de Evento Potente"],
  reversor: ["cmw9hgitq0000o620zot5qp7z", "Reversor De Mega"],
  proteina: ["cmpz2zmx10007jy04x4wt7t3z", "Proteína Zika"],
  agua: ["cmpz3216d000bjy04ei3gainl", "Água Fresca"],
  mewtwoX: ["cmrjs6cyq000xo6o0c694cdms", "Mewtwonite X"],
  mewtwoY: ["cmrjs6dx2000yo6o0ofs64idl", "Mewtwonite Y"],
  garchomp: ["cmrjs5xlu000ho6o0bt407202", "Garchompite"],
  bannerMew: ["cmpvj80gh000bl804kbitidd8", "Mewtwo e Mew"],
} as const;
const it = (k: keyof typeof SHOP, qty = 1): Zl27Reward => ({ kind: "ITEM", shopItemId: SHOP[k][0], name: SHOP[k][1], qty });
const zc = (amount: number): Zl27Reward => ({ kind: "ZC", amount });
const lc = (amount: number): Zl27Reward => ({ kind: "LC", amount });
const egg = (eggType: "COMMON" | "RARE" | "SPECIAL" | "EVENT" | "LAB", qty = 1): Zl27Reward => ({ kind: "EGG", eggType, qty });
const food = (foodType: "FOOD" | "SWEET" | "RARE_SWEET", qty: number): Zl27Reward => ({ kind: "FOOD", foodType, qty });
const deluxe = (gen: 1 | 2 | 3 | 4): Zl27Reward => ({ kind: "STICKER_PACK", packName: `Pacote de Figurinhas - ${gen}ª Geração Deluxe` });
const ARCEUS: Zl27Reward = { kind: "STICKER", cardId: "cmps5w9vv00ayl104wiza0687", name: "arceus" };

// Globo 1–30, 8 marcados. Frequência esperada em ~700 apostas no evento:
// 1 acerto 1/3 (~230x) · 2: 1/3 (~230x) · 3: 1/7 (~100x) · 4: 1/37 (~19x) · 5: 1/482 (~1–2x) · 6: 1/21.206 (raro).
// Faixas comuns dão consumíveis; os itens valiosos (LC, ovos altos, penas potentes, pedras) entram de 4 acertos para cima.
export const DEFAULT_ZL27_CONFIG: Zl27Config = {
  eventName: "ZikaLoot 2027",
  ticketName: "Faísca da Temporada 2",
  ticketNamePlural: "Faíscas da Temporada 2",
  ticketIcon: "🎇",
  tiers: [
    { name: "Centelha", rewards: [zc(500), food("FOOD", 10), food("SWEET", 5)] },
    { name: "Brilho", rewards: [zc(800), food("FOOD", 20), food("SWEET", 10), egg("COMMON")] },
    { name: "Estrela", rewards: [zc(1500), food("FOOD", 35), food("SWEET", 20), food("RARE_SWEET", 2), egg("COMMON", 2), egg("RARE"), it("proteina")] },
    { name: "Cometa", rewards: [
      zc(4000), lc(200), food("FOOD", 70), food("SWEET", 45), food("RARE_SWEET", 6),
      egg("COMMON", 3), egg("RARE", 2), egg("SPECIAL"), egg("EVENT"),
      it("penaEsp"), it("penaEvt"), it("proteina", 2), it("agua"), deluxe(1),
    ] },
    { name: "Supernova", rewards: [
      zc(10000), lc(450), food("FOOD", 130), food("SWEET", 90), food("RARE_SWEET", 18),
      egg("RARE", 4), egg("SPECIAL", 3), egg("EVENT", 3), egg("LAB", 2),
      it("penaEspP", 2), it("penaEvtP", 2), it("penaLab", 2), it("penaLabP"),
      it("proteina", 4), it("agua", 3), it("reversor"), deluxe(2), deluxe(3), { kind: "RANDOM_MEGA", qty: 1 }, it("garchomp"),
    ] },
    { name: "JACKPOT da Temporada 2", rewards: [
      zc(20000), lc(850), food("FOOD", 200), food("SWEET", 150), food("RARE_SWEET", 35),
      egg("RARE", 6), egg("SPECIAL", 5), egg("EVENT", 5), egg("LAB", 5),
      it("penaLabP", 5), it("penaLab", 3), it("penaEspP", 4), it("penaEvtP", 4),
      it("proteina", 6), it("agua", 5), it("reversor", 2), deluxe(1), deluxe(2), deluxe(4),
      it("mewtwoX"), it("mewtwoY"), it("bannerMew"), ARCEUS,
    ] },
  ],
  // Fidelidade (quem jogou >=16 sorteios): entre Cometa e Supernova, com uma pedra garantida.
  consolation: { name: "Consolação da Temporada 2", rewards: [
    zc(7000), lc(350), food("FOOD", 100), food("SWEET", 70), food("RARE_SWEET", 12),
    egg("RARE", 3), egg("SPECIAL", 2), egg("EVENT", 2), egg("LAB"),
    it("penaLab"), it("penaEvtP"), it("penaEspP"), it("proteina", 3), it("agua", 2), it("reversor"),
    deluxe(3), deluxe(4), it("garchomp"),
  ] },
  // 25% das apostas ganham algo; pesos somam 1000 (peso/10 = % entre as vitórias).
  scratch: {
    winChancePct: 25,
    items: [
      { id: "zc", weight: 230, rewards: [zc(300)] },
      { id: "food", weight: 170, rewards: [food("FOOD", 15)] },
      { id: "sweet", weight: 140, rewards: [food("SWEET", 10)] },
      { id: "egg-common", weight: 90, rewards: [egg("COMMON")] },
      { id: "rare-sweet", weight: 80, rewards: [food("RARE_SWEET", 2)] },
      { id: "egg-rare", weight: 55, rewards: [egg("RARE")] },
      { id: "proteina", weight: 45, rewards: [it("proteina")] },
      { id: "agua", weight: 45, rewards: [it("agua")] },
      { id: "pena-esp", weight: 30, rewards: [it("penaEsp")] },
      { id: "pena-evt", weight: 22, rewards: [it("penaEvt")] },
      { id: "deluxe-1", weight: 10, rewards: [deluxe(1)] },
      { id: "deluxe-2", weight: 10, rewards: [deluxe(2)] },
      { id: "deluxe-3", weight: 10, rewards: [deluxe(3)] },
      { id: "deluxe-4", weight: 10, rewards: [deluxe(4)] },
      { id: "egg-special", weight: 20, rewards: [egg("SPECIAL")] },
      { id: "egg-event", weight: 13, rewards: [egg("EVENT")] },
      { id: "reversor", weight: 8, rewards: [it("reversor")] },
      { id: "mega", weight: 6, rewards: [{ kind: "RANDOM_MEGA", qty: 1 }] },
      { id: "egg-lab", weight: 4, rewards: [egg("LAB")] },
      { id: "lc", weight: 2, rewards: [lc(200)] },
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
export type RewardDisplay = { label: string; name: string; qty: string | null; image: string | null; icon: string };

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

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const eggName = (t: string) => EGG_NAME[t] ?? (t.startsWith("EGG_GEN") ? `Ovo de Geração ${t.replace("EGG_GEN", "").replace("PLUS", "+")}` : "Ovo");
/** "Pacote de Figurinhas - 1ª Geração Deluxe" → "Pacote 1ª Geração Deluxe". */
const packName = (n: string) => n.replace(/^Pacote de Figurinhas\s*-\s*/i, "Pacote ");
const EMPTY_CATALOG: RewardCatalog = { shopItems: [], packs: [], cards: [] };

/** Nome em português, quantidade separada e imagem original de um prêmio. */
export function rewardDisplay(r: Zl27Reward, c: RewardCatalog = EMPTY_CATALOG): RewardDisplay {
  const out = (name: string, n: number | null, image: string | null, icon: string, amount = false): RewardDisplay => {
    const qty = n === null ? null : amount ? n.toLocaleString("pt-BR") : n > 1 ? `x${n}` : null;
    return { name, qty, image, icon, label: amount ? `${qty} ${name}` : qty ? `${name} ${qty}` : name };
  };
  switch (r.kind) {
    case "ZC": return out("ZikaCoins", r.amount, null, "🪙", true);
    case "LC": return out("LigaCash", r.amount, null, "💎", true);
    case "EGG": {
      const shop = c.shopItems.find((i) => i.type === EGG_SHOP[r.eggType]);
      return out(shop?.name ?? eggName(r.eggType), r.qty, shop?.imageUrl ?? EGG_FALLBACK[r.eggType] ?? "/mascot/egg-common.webp", "🥚");
    }
    case "FOOD": {
      const f = FOOD_SHOP[r.foodType];
      const shop = c.shopItems.find((i) => i.type === f.type);
      return out(shop?.name ?? f.name, r.qty, shop?.imageUrl ?? null, f.icon);
    }
    case "ITEM": {
      const shop = c.shopItems.find((i) => i.id === r.shopItemId);
      return out(shop?.name ?? r.name, r.qty, shop?.imageUrl ?? null, (shop && SHOP_EMOJI[shop.type]) ?? "🎁");
    }
    case "STICKER": {
      const card = c.cards.find((x) => x.id === r.cardId);
      return out(`Figurinha ${cap(card?.name ?? r.name)}`, null, card?.imageUrl ?? null, "🃏");
    }
    case "STICKER_PACK": {
      const pack = c.packs.find((p) => p.name === r.packName);
      return out(packName(r.packName), null, pack?.imageUrl ?? null, "📦");
    }
    case "RANDOM_MEGA": return out("Pedra de Mega aleatória", r.qty, null, "🔮");
  }
}
