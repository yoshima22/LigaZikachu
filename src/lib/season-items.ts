import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

const FOOD_TYPES = ["FOOD", "SWEET", "RARE_SWEET"] as const;
// Únicos e equipáveis: escondidos, a loja deixaria comprar de novo. Ficam sempre visíveis.
const SHARED_TYPES = ["TITLE", "BANNER", "FRAME"];

/** Guarda as unidades de temporadas anteriores. O resto do jogo só enxerga `quantity`, então passa a ver apenas as atuais. */
export async function stashOldItems(tx: Tx, playerId: string) {
  await tx.$executeRaw`
    INSERT INTO season_item_stash ("playerId", "itemKey", quantity, "boundQuantity")
    SELECT i."playerId", i."itemId", i."legacyQuantity", LEAST(i."boundQuantity", i."legacyQuantity")
    FROM player_inventory i JOIN shop_items s ON s.id = i."itemId"
    WHERE i."playerId" = ${playerId} AND i."legacyQuantity" > 0 AND s.type NOT IN ('TITLE', 'BANNER', 'FRAME')
    FOR UPDATE OF i
    ON CONFLICT ("playerId", "itemKey") DO UPDATE SET
      quantity = season_item_stash.quantity + EXCLUDED.quantity, "boundQuantity" = season_item_stash."boundQuantity" + EXCLUDED."boundQuantity"`;
  await tx.$executeRaw`
    UPDATE player_inventory i SET quantity = i.quantity - i."legacyQuantity",
      "boundQuantity" = i."boundQuantity" - LEAST(i."boundQuantity", i."legacyQuantity"), "legacyQuantity" = 0
    FROM shop_items s
    WHERE s.id = i."itemId" AND i."playerId" = ${playerId} AND i."legacyQuantity" > 0 AND s.type NOT IN ('TITLE', 'BANNER', 'FRAME')`;
  await tx.$executeRaw`
    INSERT INTO season_item_stash ("playerId", "itemKey", quantity, "boundQuantity")
    SELECT f."playerId", f.type::text, f."legacyQuantity", LEAST(f."boundQuantity", f."legacyQuantity")
    FROM mascot_food_items f WHERE f."playerId" = ${playerId} AND f."legacyQuantity" > 0
    FOR UPDATE
    ON CONFLICT ("playerId", "itemKey") DO UPDATE SET
      quantity = season_item_stash.quantity + EXCLUDED.quantity, "boundQuantity" = season_item_stash."boundQuantity" + EXCLUDED."boundQuantity"`;
  await tx.$executeRaw`
    UPDATE mascot_food_items SET quantity = quantity - "legacyQuantity",
      "boundQuantity" = "boundQuantity" - LEAST("boundQuantity", "legacyQuantity"), "legacyQuantity" = 0
    WHERE "playerId" = ${playerId} AND "legacyQuantity" > 0`;
}

/** Devolve ao inventário tudo o que estava guardado, ainda marcado como de temporada anterior. */
export async function restoreOldItems(tx: Tx, playerId: string) {
  const stash = await tx.seasonItemStash.findMany({ where: { playerId } });
  // Item apagado da loja enquanto estava guardado não pode impedir o jogador de desligar o modo.
  const known = new Set<string>([...FOOD_TYPES, ...(await tx.shopItem.findMany({ where: { id: { in: stash.map((s) => s.itemKey) } }, select: { id: true } })).map((i) => i.id)]);
  for (const { itemKey, quantity, boundQuantity } of stash) {
    if (!known.has(itemKey)) continue;
    await creditItem(tx, playerId, itemKey, quantity, quantity, boundQuantity);
  }
  await tx.seasonItemStash.deleteMany({ where: { playerId } });
}

async function creditItem(tx: Tx, playerId: string, key: string, quantity: number, legacyQuantity: number, boundQuantity = 0) {
  const create = { playerId, quantity, legacyQuantity, boundQuantity };
  const update = { quantity: { increment: quantity }, legacyQuantity: { increment: legacyQuantity }, boundQuantity: { increment: boundQuantity } };
  const type = FOOD_TYPES.find((food) => food === key);
  if (type) await tx.mascotFoodItem.upsert({ where: { playerId_type: { playerId, type } }, update, create: { ...create, type } });
  else await tx.playerInventory.upsert({ where: { playerId_itemId: { playerId, itemId: key } }, update, create: { ...create, itemId: key } });
}

/** Devolução de itens reservados no Bazar: as unidades antigas voltam como antigas (e escondidas, se o modo estiver ligado). */
export async function returnItems(tx: Tx, playerId: string, key: string, quantity: number, legacy: unknown) {
  const old = Math.min(quantity, Math.max(0, Math.floor(Number(legacy) || 0)));
  const hide = old > 0
    && Boolean((await tx.player.findUnique({ where: { id: playerId }, select: { seasonModeSince: true } }))?.seasonModeSince)
    && !(await tx.shopItem.count({ where: { id: key, type: { in: SHARED_TYPES as never } } }));
  if (hide) {
    await tx.seasonItemStash.upsert({
      where: { playerId_itemKey: { playerId, itemKey: key } },
      update: { quantity: { increment: old } },
      create: { playerId, itemKey: key, quantity: old },
    });
  }
  const visible = hide ? quantity - old : quantity;
  if (visible > 0) await creditItem(tx, playerId, key, visible, hide ? 0 : old);
}
