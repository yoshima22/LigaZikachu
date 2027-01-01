import assert from "node:assert/strict";
import test from "node:test";
import { narrateChampions, narrateFight, narrateFightDay } from "./weekly-league-narration";

const name = "Nome Bem Comprido de Treinador Exemplo"; // 38 letras

test("toda fala cabe no letreiro (320), começa com maiúscula e cita os dois lados", () => {
  for (let i = 0; i < 60; i++) for (const winnerSurvivors of [1, 2, 3, 6]) for (const winner of [name, null]) {
    const text = narrateFight({ id: `luta-${i}`, slot: 3, winner, loser: "Rival", other: name, winnerSurvivors, damage: 123456, league: "Liga Dragonite", star: i % 2 ? { name: "Charizard", damage: 9000, kos: i % 3 } : null });
    assert.ok(text.length <= 320, `${text.length}: ${text}`);
    assert.ok(text[0] === text[0].toUpperCase() && text.includes(name) && text.includes("Rival") && !/undefined|null/.test(text), text);
  }
  const all = narrateChampions(["Liga Mewtwo", "Liga Dragonite", "Liga Pikachu"].map((league) => ({ name, league })), "x");
  assert.ok(all.length <= 320 && all.includes(" e " + name + " na Liga Pikachu"), all);
  assert.ok(narrateFightDay("04/01", "Noite Sombria", "x").includes("Noite Sombria"));
});
