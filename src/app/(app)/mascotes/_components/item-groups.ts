// Categorias e ordem automática dos Itens Especiais (puro, sem React).
import { isMegaStoneType } from "@/lib/mega-evolution";

export type GroupableItem = {
  id: string; name: string; type: string; bound?: boolean;
  metadata?: { eggTier?: string; commonSpeciesOnly?: boolean } | null;
};

export const ITEM_GROUPS = [
  { key: "feather", label: "Penas Arco-Íris", emoji: "🌈" },
  { key: "potent", label: "Penas Potentes", emoji: "🌟" },
  { key: "exp", label: "Experiência", emoji: "⚡" },
  { key: "boost", label: "Atributos e humor", emoji: "💊" },
  { key: "heal", label: "Cura e descanso", emoji: "🩹" },
  { key: "tm", label: "TMs", emoji: "💿" },
  { key: "mega", label: "Mega Evolução", emoji: "🔮" },
  { key: "other", label: "Outros", emoji: "✨" },
] as const;
export type ItemGroupKey = (typeof ITEM_GROUPS)[number]["key"];

const TYPES_BY_GROUP: Partial<Record<ItemGroupKey, string[]>> = {
  exp: ["LUCKY_EGG", "PICNIC_BASKET", "MASCOT_BUFF_EXP", "XP_SHARE", "XP_SHARE_TEAM", "VACATION_TICKET"],
  boost: ["MASCOT_BUFF_STAT", "MASCOT_BUFF_LUCK", "MASCOT_BUFF_HAPPY", "MASCOT_BUFF_MOOD"],
  heal: ["FIRST_AID_KIT", "WEAKNESS_POLICY", "ANTIDOTE"],
  tm: ["ABILITY_TM"],
  mega: ["MEGA_REVERTER"],
};
const TIERS = ["COMMON", "RARE", "EVENT", "SPECIAL", "LAB"];

export function itemGroup(item: GroupableItem): ItemGroupKey {
  // Pena comum só serve em espécies comuns; as potentes (e a Primordial) servem em qualquer uma.
  if (item.type === "RAINBOW_FEATHER") return item.metadata?.commonSpeciesOnly ? "feather" : "potent";
  if (isMegaStoneType(item.type)) return "mega";
  return ITEM_GROUPS.find((g) => TYPES_BY_GROUP[g.key]?.includes(item.type))?.key ?? "other";
}

/** Agrupa por categoria. Com `only`, mostra apenas essas categorias, na ordem em que foram escolhidas. */
export function organizeItems<T extends GroupableItem>(items: T[], only: ItemGroupKey[] = []): T[] {
  const order = only.length ? only : ITEM_GROUPS.map((g) => g.key);
  const rank = (item: T) => {
    const group = itemGroup(item);
    const inner = item.type === "RAINBOW_FEATHER" ? TIERS.indexOf(item.metadata?.eggTier ?? "") : TYPES_BY_GROUP[group]?.indexOf(item.type) ?? 0;
    return order.indexOf(group) * 100 + inner;
  };
  return items
    .filter((item) => order.includes(itemGroup(item)))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "pt-BR") || Number(!!a.bound) - Number(!!b.bound));
}
