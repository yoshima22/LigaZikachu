// Conteúdo de um dia do passe pronto para a tela: nome, ícone original e quantidade (sem banco).
import { expandDayReward, type DayReward } from "@/app/(app)/passe-apoiador/schedule";
import { FX_EMOJI } from "@/lib/amigo-oculto/catalog";
import { eggImageUrl, getHatchedEggLabel } from "@/lib/egg-origin";
import { getShopItemEmoji } from "@/lib/shop-config";

export type PassDayItem = { name: string; qty: number; imageUrl: string | null; emoji: string; note?: string; currency?: boolean };

/** `shop` e `packs` na mesma ordem de preferência usada no resgate; `typeImages` = imagem da loja por tipo. */
export type PassItemLookup = {
  shop: { name: string; type: string; imageUrl: string | null }[];
  packs: { name: string; imageUrl: string | null }[];
  typeImages: Record<string, string>;
};

export function buildPassDayItems(reward: DayReward, { shop, packs, typeImages }: PassItemLookup): PassDayItem[] {
  const out = new Map<string, PassDayItem>();
  // Recompensas repetidas no mesmo dia viram uma linha só, somando a quantidade.
  const add = (item: PassDayItem) => {
    if (item.qty <= 0) return;
    const key = `${item.name}|${item.note ?? ""}`;
    const same = out.get(key);
    if (same) same.qty += item.qty;
    else out.set(key, item);
  };

  for (const r of expandDayReward(reward)) {
    const qty = Math.max(1, Math.floor(r.quantity ?? 1));
    switch (r.type) {
      case "COINS": add({ name: "ZikaCoins", qty: Math.floor(r.coins ?? 0), imageUrl: null, emoji: "🪙", currency: true }); break;
      case "LIGA_CASH": add({ name: "LigaCash", qty: Math.floor(r.ligaCash ?? r.coins ?? 0), imageUrl: null, emoji: "💎", currency: true }); break;
      case "EGG": {
        const type = r.eggType ?? "COMMON";
        add({
          name: getHatchedEggLabel(type) ?? "Ovo", qty: Math.min(10, qty), emoji: "🥚",
          imageUrl: typeImages[type.startsWith("EGG_") ? type : `EGG_${type}`] ?? eggImageUrl(type),
          note: r.rarityBonusPct ? `+${r.rarityBonusPct}% de chance` : undefined,
        });
        break;
      }
      case "FOOD": add({ name: "Comida de Mascote", qty, imageUrl: typeImages.MASCOT_FOOD ?? null, emoji: FX_EMOJI.FOOD }); break;
      case "SWEET": add({ name: "Doce de Mascote", qty, imageUrl: typeImages.MASCOT_SWEET ?? null, emoji: FX_EMOJI.SWEET }); break;
      case "RARE_SWEET": add({ name: "Doce Raro", qty, imageUrl: typeImages.MASCOT_RARE_SWEET ?? null, emoji: FX_EMOJI.RARE_SWEET }); break;
      case "STICKER_PACK": {
        if (!r.packName) break;
        const pack = packs.find((p) => p.name.includes(r.packName!));
        add({ name: pack?.name ?? r.packName, qty: 1, imageUrl: pack?.imageUrl ?? null, emoji: "🎴", note: "Abre na hora" });
        break;
      }
      case "SHOP_ITEM": {
        if (!r.shopItemName) break;
        const wanted = r.shopItemName.toLowerCase();
        const item = shop.find((s) => s.name.toLowerCase() === wanted) ?? shop.find((s) => s.name.toLowerCase().includes(wanted));
        add({ name: item?.name ?? r.shopItemName, qty: 1, imageUrl: item?.imageUrl ?? null, emoji: getShopItemEmoji(item?.type ?? "") });
        break;
      }
      case "ZIKALOOT": {
        const type = r.zikalootSpecial ? "ZIKALOOT_TICKET_SPECIAL" : "ZIKALOOT_TICKET";
        add({ name: r.zikalootSpecial ? "Ticket ZikaLoot Especial" : "Ticket ZikaLoot", qty: 1, imageUrl: typeImages[type] ?? null, emoji: "🎟️" });
        break;
      }
      case "STONE_CHOICE": add({ name: "Mega-pedra", qty: Math.min(10, qty), imageUrl: null, emoji: FX_EMOJI.MEGA, note: "À sua escolha" }); break;
      case "STONE_RANDOM": add({ name: "Mega-pedra", qty: 1, imageUrl: null, emoji: FX_EMOJI.MEGA, note: "Sorteada na hora" }); break;
    }
  }
  return [...out.values()];
}
