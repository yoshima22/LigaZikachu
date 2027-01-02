import assert from "node:assert/strict";
import { buildPassDayItems } from "./pass-day-items";

const items = buildPassDayItems(
  {
    day: 1, label: "", type: "EGG", emoji: "🥚",
    rewards: [
      { type: "SHOP_ITEM", shopItemName: "pena" }, { type: "SHOP_ITEM", shopItemName: "Pena" },
      { type: "SHOP_ITEM", shopItemName: "Ticket de Férias" },
      { type: "EGG", eggType: "RARE", quantity: 2 }, { type: "EGG", eggType: "RARE", quantity: 1, rarityBonusPct: 10 },
      { type: "COINS", coins: 300 }, { type: "COINS", coins: 200 },
    ],
  },
  {
    shop: [{ name: "Pena Potente", type: "RAINBOW_FEATHER", imageUrl: "potente" }, { name: "Pena", type: "RAINBOW_FEATHER", imageUrl: "pena" }, { name: "Ticket de Férias do Prof. Carvalho", type: "VACATION_TICKET", imageUrl: null }],
    packs: [], typeImages: { EGG_RARE: "raro" },
  },
);
assert.deepEqual(items.map((i) => [i.name, i.qty, i.imageUrl, i.note]), [
  ["Pena", 2, "pena", undefined], // nome exato ganha do parcial; repetidos somam
  ["Ticket de Férias do Prof. Carvalho", 1, null, undefined],
  ["Ovo Raro", 2, "raro", undefined],
  ["Ovo Raro", 1, "raro", "+10% de chance"],
  ["ZikaCoins", 500, null, undefined],
]);
assert.equal(items[1].emoji, "🏖️");
console.log("ok");
