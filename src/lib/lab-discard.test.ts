import assert from "node:assert/strict";
import test from "node:test";
import { calculateLabDust, UNDO_DISCARD_COST } from "@/app/(app)/laboratorio/dust";
import { discardWarnings } from "@/app/(app)/laboratorio/rarity";
import { mascotThumb } from "@/lib/pve-challenge/sprite";

test("shiny, legendary and mythical mascots ask for an extra confirmation", () => {
  assert.deepEqual(discardWarnings({ pokemonId: 25 }), []);
  assert.deepEqual(discardWarnings({ pokemonId: 25, isShiny: true }), ["Shiny"]);
  assert.deepEqual(discardWarnings({ pokemonId: 150 }), ["Lendário"]);
  assert.deepEqual(discardWarnings({ pokemonId: 151, isShiny: true }), ["Shiny", "Mítico"]);
  assert.deepEqual(discardWarnings({ pokemonId: 10043, megaEvolvedFromPokemonId: 150 }), ["Lendário"]);
});

test("undoing always costs more than the discard paid", () => {
  assert.ok(UNDO_DISCARD_COST > calculateLabDust("SPECIAL", 3));
});

test("thumbnails use the local shiny sprite", () => {
  assert.equal(mascotThumb({ pokemonId: 25, isShiny: true }, true), "/sprites/pokemon/shiny/25.png");
  assert.equal(mascotThumb({ pokemonId: 25, isShiny: false }), "/sprites/pokemon/25.png");
});
