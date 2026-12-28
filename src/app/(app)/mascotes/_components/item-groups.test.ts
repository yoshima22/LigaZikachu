// npx tsx "src/app/(app)/mascotes/_components/item-groups.test.ts"
import assert from "node:assert/strict";
import { itemGroup, organizeItems } from "./item-groups";

const it = (name: string, type: string, metadata: object | null = null, bound = false) => ({ id: name + bound, name, type, metadata, bound });
const items = [
  it("Reversor", "MEGA_REVERTER"), it("Cesta", "PICNIC_BASKET"), it("Rara Potente", "RAINBOW_FEATHER", { eggTier: "RARE" }),
  it("Lab", "RAINBOW_FEATHER", { eggTier: "LAB", commonSpeciesOnly: true }), it("Item novo", "TIPO_FUTURO"), it("Pedra", "MEGA_STONE_ABSOLITE"),
  it("Comum", "RAINBOW_FEATHER", { eggTier: "COMMON", commonSpeciesOnly: true }, true), it("Comum", "RAINBOW_FEATHER", { eggTier: "COMMON", commonSpeciesOnly: true }),
  it("Ovo da Sorte", "LUCKY_EGG"),
];
const names = (list: typeof items) => list.map((i) => i.name + (i.bound ? "*" : ""));
// Tipo desconhecido vai para "Outros", nunca some.
assert.deepEqual(names(organizeItems(items)), ["Comum", "Comum*", "Lab", "Rara Potente", "Ovo da Sorte", "Cesta", "Pedra", "Reversor", "Item novo"]);
assert.deepEqual(names(organizeItems(items, ["exp", "feather"])), ["Ovo da Sorte", "Cesta", "Comum", "Comum*", "Lab"]); // ordem escolhida no filtro
assert.equal(itemGroup(items[5]), "mega");
console.log("organização de itens: ok");
