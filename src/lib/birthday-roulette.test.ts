import assert from "node:assert/strict";
import { BIRTHDAY_KITS, birthdayKitLines } from "./birthday-roulette";

// Preços da loja em 01/01/2027. Se a loja mudar, atualize aqui e reequilibre os kits.
const PRICE: Record<string, number> = {
  MEGA: 15000, TM: 6500, MILESTONE: 5000, RARE: 2380, SPECIAL: 4725, LAB: 12000,
  "Proteína Zika": 4500, "Vitamina Chocante": 750, "Amuleto da Sorte": 1200, "Ovo da Sorte": 1300,
  "Cesta de Piquenique Chocante": 2125, "Compartilhador Geral de XP": 8000,
  "Pena Arco-Íris Rara Potente": 2000, "Pena Arco-Íris de Evento Potente": 2600,
  "Pena Arco-Íris Especial Potente": 3100, "Pena Arco-Íris de Laboratório Potente": 4200,
};

assert.equal(new Set(BIRTHDAY_KITS.map((kit) => kit.id)).size, BIRTHDAY_KITS.length);
for (const kit of BIRTHDAY_KITS) {
  let value = (kit.coins ?? 0) + (kit.food ?? 0) * 20 + (kit.sweet ?? 0) * 100 + (kit.choice ? PRICE[kit.choice] : 0);
  for (const [key, qty] of [...(kit.eggs ?? []), ...(kit.shop ?? [])]) {
    assert.ok(PRICE[key], `${kit.id}: sem preço para ${key}`);
    value += PRICE[key] * qty;
  }
  assert.ok(value >= 24500 && value <= 25500, `${kit.id} vale ${value} ZC`);
  assert.ok(birthdayKitLines(kit).length > 0);
}
