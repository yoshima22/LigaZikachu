// Calendário de recompensas do Passe Apoiador (sem "use server" — apenas dados)

export type DayRewardItem = {
  type: "COINS" | "LIGA_CASH" | "EGG" | "FOOD" | "SWEET" | "RARE_SWEET" | "STICKER_PACK" | "SHOP_ITEM" | "ZIKALOOT" | "STONE_CHOICE" | "STONE_RANDOM";
  coins?: number;
  ligaCash?: number;
  eggType?: string;
  quantity?: number;
  /** Chance aumentada do ovo (pontos percentuais de raridade elevada ao chocar). */
  rarityBonusPct?: number;
  packName?: string;
  shopItemName?: string;
  zikalootSpecial?: boolean;
};

export type DayReward = {
  day: number;
  label: string;
  type: "COINS" | "LIGA_CASH" | "EGG" | "FOOD" | "SWEET" | "RARE_SWEET" | "STICKER_PACK" | "SHOP_ITEM" | "ZIKALOOT" | "STONE_CHOICE";
  coins?: number;
  ligaCash?: number;
  eggType?: string;
  foodType?: string;
  foodQty?: number;
  packId?: string;
  packName?: string;
  shopItemName?: string;
  zikalootSpecial?: boolean;
  emoji: string;
  isMilestone?: boolean;
  /** Formato novo: preserva recompensas repetidas no mesmo dia. */
  rewards?: DayRewardItem[];
};

/**
 * Converte tanto calendarios antigos (campos achatados) quanto os novos em uma
 * lista uniforme. Isso mantem todos os passes existentes compativeis.
 */
export function expandDayReward(reward: DayReward): DayRewardItem[] {
  if (Array.isArray(reward.rewards) && reward.rewards.length > 0) {
    return reward.rewards.filter((item): item is DayRewardItem => Boolean(item?.type));
  }

  const items: DayRewardItem[] = [];
  if (reward.coins && reward.coins > 0) items.push({ type: "COINS", coins: reward.coins });
  if (reward.ligaCash && reward.ligaCash > 0) items.push({ type: "LIGA_CASH", ligaCash: reward.ligaCash });
  if (reward.eggType || reward.type === "EGG") {
    items.push({ type: "EGG", eggType: reward.eggType ?? "COMMON", quantity: reward.foodQty ?? 1 });
  }
  if ((reward.foodType === "FOOD" || reward.type === "FOOD") && !reward.eggType) {
    items.push({ type: "FOOD", quantity: reward.foodQty ?? 1 });
  }
  if (reward.foodType === "SWEET" || reward.type === "SWEET") {
    items.push({ type: "SWEET", quantity: reward.foodQty ?? 1 });
  }
  if (reward.foodType === "RARE_SWEET" || reward.type === "RARE_SWEET") {
    items.push({ type: "RARE_SWEET", quantity: reward.foodQty ?? 1 });
  }
  if (reward.type === "STICKER_PACK" && reward.packName) {
    items.push({ type: "STICKER_PACK", packName: reward.packName });
  }
  if (reward.shopItemName) items.push({ type: "SHOP_ITEM", shopItemName: reward.shopItemName });
  if (reward.type === "ZIKALOOT") {
    items.push({ type: "ZIKALOOT", zikalootSpecial: reward.zikalootSpecial ?? false });
  }
  return items;
}

// Schedules padrão por label. Cada label pode ser sobrescrito via PassScheduleConfig no DB.
export const PASS_SCHEDULE_DEFAULTS: Record<string, DayReward[]> = {};

export const PASS_SCHEDULE: DayReward[] = [
  { day:  1, label: "200 ZikaCoins + Ovo Especial",                  type: "EGG",          eggType: "SPECIAL",  coins: 200,  emoji: "🥚" },
  { day:  2, label: "150 ZikaCoins",                                  type: "COINS",        coins: 150,          emoji: "🪙" },
  { day:  3, label: "400 ZikaCoins + Pacote Comum de Figurinhas",    type: "STICKER_PACK", packName: "Pacote Comum", coins: 400, emoji: "🃏" },
  { day:  4, label: "500 ZikaCoins",                                  type: "COINS",        coins: 500,          emoji: "🪙" },
  { day:  5, label: "1 Doce de Mascote + 1 Água Fresca",             type: "SWEET",        foodType: "SWEET",   foodQty: 2,  emoji: "🍬" },
  { day:  6, label: "500 ZikaCoins + Ticket ZikaLoot",               type: "ZIKALOOT",     coins: 500,          emoji: "🎟️" },
  { day:  7, label: "Pacote Deluxe + Vitamina Chocante",             type: "STICKER_PACK", packName: "Pacote Deluxe", shopItemName: "Vitamina Chocante", emoji: "🃏", isMilestone: true },
  { day:  8, label: "600 ZikaCoins + 1 Ovo Comum",                   type: "EGG",          eggType: "COMMON",   coins: 600,  foodQty: 1, emoji: "🥚" },
  { day:  9, label: "500 ZikaCoins + 3 Comidas de Mascote",          type: "FOOD",         foodType: "FOOD",    foodQty: 3,  coins: 500, emoji: "🍖" },
  { day: 10, label: "600 ZikaCoins + 1 Ovo Comum",                   type: "EGG",          eggType: "COMMON",   coins: 600,  foodQty: 1, emoji: "🥚" },
  { day: 11, label: "600 ZikaCoins",                                  type: "COINS",        coins: 600,          emoji: "🪙" },
  { day: 12, label: "Pacote Comum (geração aleatória) + Bala de Mel", type: "STICKER_PACK", packName: "Pacote Comum", foodType: "SWEET", foodQty: 1, emoji: "🃏" },
  { day: 13, label: "600 ZikaCoins + Doce de Mascote + Ticket ZikaLoot", type: "ZIKALOOT", coins: 600, foodType: "SWEET", foodQty: 1, emoji: "🎟️" },
  { day: 14, label: "700 ZikaCoins",                                  type: "COINS",        coins: 700,          emoji: "🪙", isMilestone: true },
  { day: 15, label: "1 Ovo da Sorte",                                 type: "EGG",          eggType: "SPECIAL",  foodQty: 1,  emoji: "🍀", isMilestone: true },
  { day: 16, label: "650 ZikaCoins + 1 Comida de Mascote",           type: "FOOD",         foodType: "FOOD",    foodQty: 1,  coins: 650, emoji: "🍖" },
  { day: 17, label: "Pacote Deluxe + 1 Ovo Comum",                   type: "STICKER_PACK", packName: "Pacote Deluxe", eggType: "COMMON", foodQty: 1, emoji: "🃏" },
  { day: 18, label: "650 ZikaCoins + Política de Fraqueza",          type: "SHOP_ITEM",    shopItemName: "Política de Fraqueza", coins: 650, emoji: "📋" },
  { day: 19, label: "800 ZikaCoins",                                  type: "COINS",        coins: 800,          emoji: "🪙" },
  { day: 20, label: "1 Ovo Raro",                                     type: "EGG",          eggType: "RARE",     foodQty: 1,  emoji: "🥚" },
  { day: 21, label: "700 ZikaCoins + Ticket ZikaLoot Especial",      type: "ZIKALOOT",     zikalootSpecial: true, coins: 700, emoji: "⭐", isMilestone: true },
  { day: 22, label: "1 Cesta de Piquenique Chocante",                type: "SHOP_ITEM",    shopItemName: "Cesta de Piquenique Chocante", emoji: "🧺" },
  { day: 23, label: "800 ZikaCoins + Pacote Deluxe (gen. aleatória)", type: "STICKER_PACK", packName: "Pacote Deluxe", coins: 800, emoji: "🃏" },
  { day: 24, label: "900 ZikaCoins",                                  type: "COINS",        coins: 900,          emoji: "🪙" },
  { day: 25, label: "1 Ticket de Férias",                            type: "SHOP_ITEM",    shopItemName: "Ticket de Férias", emoji: "🏖️" },
  { day: 26, label: "700 ZikaCoins + 1 Ovo Raro",                    type: "EGG",          eggType: "RARE",     coins: 700,  foodQty: 1, emoji: "🥚" },
  { day: 27, label: "1.000 ZikaCoins + Amuleto da Sorte",            type: "SHOP_ITEM",    shopItemName: "Amuleto da Sorte", coins: 1000, emoji: "🔮" },
  { day: 28, label: "Item Forte Rotativo do Ciclo",                  type: "SHOP_ITEM",    shopItemName: "[Rotativo]", emoji: "🎁", isMilestone: true },
  { day: 29, label: "1.200 ZikaCoins",                               type: "COINS",        coins: 1200,         emoji: "🪙" },
  { day: 30, label: "1.000 ZikaCoins + Recompensa Premium Rotativa", type: "SHOP_ITEM",    shopItemName: "[Rotativo Premium]", coins: 1000, emoji: "🌟", isMilestone: true },
];

// Segundo schedule — dias 1-2 diferentes, resto igual ao PASS_SCHEDULE
export const PASS_SCHEDULE_VIP: DayReward[] = [
  { day:  1, label: "500 ZikaCoins + 1 Ovo Comum",                   type: "EGG",          eggType: "COMMON",   coins: 500,  foodQty: 1, emoji: "🥚" },
  { day:  2, label: "400 ZikaCoins + 2 Comidas de Mascote",          type: "FOOD",         foodType: "FOOD",    foodQty: 2,  coins: 400, emoji: "🍖" },
  ...PASS_SCHEDULE.slice(2), // dias 3-30 idênticos
];

// Segundo passe de batalha — mesmo equilíbrio/pacing do primeiro, mas com
// recompensas focadas em OVOS (sem ovos de lab), ZC progressivo ao longo dos
// dias, 2 tickets ZikaLoot Especiais, Ovo da Sorte, Vitaminas Chocantes,
// 1 Proteína Zika no fim e Ovo Especial no dia 1.
export const PASS_SCHEDULE_BATTLE2: DayReward[] = [
  { day:  1, label: "200 ZikaCoins + Ovo Especial",             type: "EGG",       eggType: "SPECIAL", coins: 200, foodQty: 1, emoji: "🥚", isMilestone: true },
  { day:  2, label: "150 ZikaCoins",                            type: "COINS",     coins: 150,  emoji: "🪙" },
  { day:  3, label: "1 Ovo Comum",                              type: "EGG",       eggType: "COMMON",  foodQty: 1, emoji: "🥚" },
  { day:  4, label: "200 ZikaCoins + Vitamina Chocante",        type: "SHOP_ITEM", shopItemName: "Vitamina Chocante", coins: 200, emoji: "⚡" },
  { day:  5, label: "250 ZikaCoins + 1 Ovo Comum",              type: "EGG",       eggType: "COMMON",  coins: 250, foodQty: 1, emoji: "🥚" },
  { day:  6, label: "300 ZikaCoins + 3 Comidas de Mascote",     type: "FOOD",      foodType: "FOOD",   foodQty: 3, coins: 300, emoji: "🍖" },
  { day:  7, label: "300 ZikaCoins + 1 Ovo Raro",              type: "EGG",       eggType: "RARE",    coins: 300, foodQty: 1, emoji: "🥚", isMilestone: true },
  { day:  8, label: "350 ZikaCoins",                            type: "COINS",     coins: 350,  emoji: "🪙" },
  { day:  9, label: "300 ZikaCoins + 2 Doces de Mascote",       type: "SWEET",     foodType: "SWEET",  foodQty: 2, coins: 300, emoji: "🍬" },
  { day: 10, label: "350 ZikaCoins + Ticket ZikaLoot Especial", type: "ZIKALOOT",  zikalootSpecial: true, coins: 350, emoji: "⭐" },
  { day: 11, label: "400 ZikaCoins + 1 Ovo Raro",              type: "EGG",       eggType: "RARE",    coins: 400, foodQty: 1, emoji: "🥚" },
  { day: 12, label: "400 ZikaCoins",                            type: "COINS",     coins: 400,  emoji: "🪙" },
  { day: 13, label: "400 ZikaCoins + 1 Ovo Comum",              type: "EGG",       eggType: "COMMON",  coins: 400, foodQty: 1, emoji: "🥚" },
  { day: 14, label: "450 ZikaCoins + Ovo da Sorte",             type: "SHOP_ITEM", shopItemName: "Ovo da Sorte", coins: 450, emoji: "🍀", isMilestone: true },
  { day: 15, label: "450 ZikaCoins + 1 Ovo Raro",              type: "EGG",       eggType: "RARE",    coins: 450, foodQty: 1, emoji: "🥚" },
  { day: 16, label: "500 ZikaCoins + Vitamina Chocante",       type: "SHOP_ITEM", shopItemName: "Vitamina Chocante", coins: 500, emoji: "⚡" },
  { day: 17, label: "500 ZikaCoins + 1 Ovo Comum",              type: "EGG",       eggType: "COMMON",  coins: 500, foodQty: 1, emoji: "🥚" },
  { day: 18, label: "550 ZikaCoins",                            type: "COINS",     coins: 550,  emoji: "🪙" },
  { day: 19, label: "550 ZikaCoins + 1 Ovo Raro",              type: "EGG",       eggType: "RARE",    coins: 550, foodQty: 1, emoji: "🥚" },
  { day: 20, label: "600 ZikaCoins + Ovo Especial",            type: "EGG",       eggType: "SPECIAL", coins: 600, foodQty: 1, emoji: "🥚" },
  { day: 21, label: "600 ZikaCoins + Ticket ZikaLoot Especial", type: "ZIKALOOT",  zikalootSpecial: true, coins: 600, emoji: "⭐", isMilestone: true },
  { day: 22, label: "650 ZikaCoins",                            type: "COINS",     coins: 650,  emoji: "🪙" },
  { day: 23, label: "650 ZikaCoins + 1 Ovo Raro",              type: "EGG",       eggType: "RARE",    coins: 650, foodQty: 1, emoji: "🥚" },
  { day: 24, label: "650 ZikaCoins + 3 Comidas de Mascote",     type: "FOOD",      foodType: "FOOD",   foodQty: 3, coins: 650, emoji: "🍖" },
  { day: 25, label: "700 ZikaCoins + Ovo Especial",            type: "EGG",       eggType: "SPECIAL", coins: 700, foodQty: 1, emoji: "🥚" },
  { day: 26, label: "750 ZikaCoins + Proteína Zika",           type: "SHOP_ITEM", shopItemName: "Proteína Zika", coins: 750, emoji: "💪" },
  { day: 27, label: "800 ZikaCoins + 1 Ovo Raro",             type: "EGG",       eggType: "RARE",    coins: 800, foodQty: 1, emoji: "🥚" },
  { day: 28, label: "900 ZikaCoins + Ovo Especial",           type: "EGG",       eggType: "SPECIAL", coins: 900, foodQty: 1, emoji: "🥚", isMilestone: true },
  { day: 29, label: "1.050 ZikaCoins",                          type: "COINS",     coins: 1050, emoji: "🪙" },
  { day: 30, label: "1.200 ZikaCoins + Ovo Especial",          type: "EGG",       eggType: "SPECIAL", coins: 1200, foodQty: 1, emoji: "🌟", isMilestone: true },
];

// Mapa de schedules padrão por label (usado como fallback se DB não tiver)
PASS_SCHEDULE_DEFAULTS["Passe Apoiador"]    = PASS_SCHEDULE;
PASS_SCHEDULE_DEFAULTS["Passe Gold"]        = PASS_SCHEDULE_VIP;
PASS_SCHEDULE_DEFAULTS["Passe Diamante"]    = PASS_SCHEDULE_VIP;
PASS_SCHEDULE_DEFAULTS["Passe Especial"]    = PASS_SCHEDULE_VIP;
PASS_SCHEDULE_DEFAULTS["Passe Apoiador II"] = PASS_SCHEDULE_BATTLE2;
