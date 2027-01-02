/** Ensaia o modo temporada nos itens com jogadores reais, dentro de transações sempre desfeitas. Rodar: npx tsx scripts/test-season-items.ts */
import { config } from "dotenv";
config({ path: ".env" });
config({ path: ".env.local", override: true });
import assert from "node:assert/strict";

class Rollback extends Error {}

(async () => {
  const { prisma } = await import("@/lib/prisma");
  const { restoreOldItems, returnItems, stashOldItems } = await import("@/lib/season-items");
  const top = await prisma.playerInventory.groupBy({ by: ["playerId"], where: { legacyQuantity: { gt: 0 } }, _count: true, orderBy: { _count: { playerId: "desc" } }, take: 3 });
  const bound = await prisma.playerInventory.findFirst({ where: { boundQuantity: { gt: 0 } }, select: { playerId: true } });
  const players = [...new Set([...top.map((t) => t.playerId), ...(bound ? [bound.playerId] : [])])];
  const shared = ["TITLE", "BANNER", "FRAME"];

  for (const playerId of players) {
    await prisma.$transaction(async (tx) => {
      const snapshot = async () => ({
        items: (await tx.playerInventory.findMany({ where: { playerId }, orderBy: { itemId: "asc" }, include: { item: { select: { type: true } } } })),
        food: (await tx.mascotFoodItem.findMany({ where: { playerId }, orderBy: { type: "asc" } })),
      });
      const before = await snapshot();
      await tx.player.update({ where: { id: playerId }, data: { seasonModeSince: new Date() } });
      await stashOldItems(tx, playerId);

      const on = await snapshot();
      before.items.forEach((row, i) => {
        const now = on.items[i];
        const keep = shared.includes(row.item.type);
        assert.equal(now.quantity, keep ? row.quantity : row.quantity - row.legacyQuantity, `visível: ${row.item.type}`);
        assert.ok(now.boundQuantity <= now.quantity && now.boundQuantity >= 0);
        assert.equal(now.equipped, row.equipped);
      });
      before.food.forEach((row, i) => assert.equal(on.food[i].quantity, row.quantity - row.legacyQuantity));

      // Devolução do Bazar com o modo ligado: 2 antigas vão para o depósito, 1 atual aparece.
      const sample = before.items.find((row) => !shared.includes(row.item.type) && row.legacyQuantity > 0)!;
      await returnItems(tx, playerId, sample.itemId, 3, 2);
      await returnItems(tx, playerId, "FOOD", 3, 99); // valor absurdo nunca passa da quantidade
      const mid = await snapshot();
      const visible = (s: typeof mid) => s.items.find((r) => r.itemId === sample.itemId)!.quantity;
      assert.equal(visible(mid), visible(on) + 1);
      assert.deepEqual(mid.food.map((f) => f.quantity), on.food.map((f) => f.quantity));

      await tx.player.update({ where: { id: playerId }, data: { seasonModeSince: null } });
      await restoreOldItems(tx, playerId);
      const off = await snapshot();
      assert.equal(off.items.length, before.items.length);
      before.items.forEach((row, i) => {
        const extra = row.itemId === sample.itemId ? 3 : 0;
        const { quantity, legacyQuantity, boundQuantity, equipped } = off.items[i];
        assert.deepEqual({ quantity, legacyQuantity, boundQuantity, equipped }, { quantity: row.quantity + extra, legacyQuantity: row.legacyQuantity + (extra ? 2 : 0), boundQuantity: row.boundQuantity, equipped: row.equipped });
      });
      const foodBefore = before.food.find((f) => f.type === "FOOD");
      const foodOff = off.food.find((f) => f.type === "FOOD")!;
      assert.equal(foodOff.quantity, (foodBefore?.quantity ?? 0) + 3);
      assert.equal(foodOff.legacyQuantity, (foodBefore?.legacyQuantity ?? 0) + 3);
      assert.equal(await tx.seasonItemStash.count({ where: { playerId } }), 0);
      throw new Rollback();
    }, { timeout: 40_000 }).catch((error) => { if (!(error instanceof Rollback)) throw error; });
  }
  assert.equal(await prisma.seasonItemStash.count(), 0, "nada pode ficar gravado");
  console.log(`itens por temporada: ok (${players.length} jogadores)`);
  await prisma.$disconnect();
})().catch((error) => { console.error(error); process.exit(1); });
