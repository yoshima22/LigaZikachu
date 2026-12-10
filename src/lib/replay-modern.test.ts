import test from "node:test";
import assert from "node:assert/strict";
import { buildModernReplay } from "@/lib/replay-modern";
import { statusesAt } from "@/lib/replay-status";

const A = [{ id: "a", name: "Pikachu", pokemonId: 25, maxHp: 100 }];
const B = [{ id: "b", name: "Bulbasaur", pokemonId: 1, maxHp: 50 }];
const base = { turn: 1, actorId: "a", targetId: "b", damage: 0, attackerType: "electric" };

test("veneno/areia sem damage derrubam o HP no replay", () => {
  const d = buildModernReplay(A, B, [
    { ...base, action: "ATTACK", damage: 20 },
    { ...base, turn: 2, action: "ABILITY", actorId: "b", targetId: "b", targetHpAfter: 0, effect: "☠️ Bulbasaur perdeu 30 HP envenenado." },
  ]);
  assert.equal(d.turns[1].targetHpAfter, 0);
});

test("cura de habilidade vira HEAL e usa o HP gravado", () => {
  const d = buildModernReplay(A, B, [
    { ...base, action: "ATTACK", damage: 30 },
    { ...base, turn: 2, action: "ABILITY", actorId: "b", targetId: "b", damage: 10, targetHpAfter: 30, effect: "✨ x: curou 10 HP." },
  ]);
  assert.equal(d.turns[1].action, "HEAL");
  assert.equal(d.turns[1].targetHpAfter, 30);
});

test("terreno elétrico aparece como buff nos aliados do tipo", () => {
  const d = buildModernReplay(A, B, [
    { ...base, action: "ABILITY", actorId: "a", targetId: "a", effect: "✨ Electric Surge de Pikachu: aliados do tipo Elétrico causam 8% mais dano nesta rodada." },
    { ...base, turn: 2, action: "ATTACK", damage: 5 },
    { ...base, turn: 3, action: "ATTACK", damage: 5 },
  ]);
  const s = statusesAt(d, 2).get("a") ?? [];
  assert.ok(s.some((x) => x.label.includes("Ambiente") && x.kind === "buff"));
});
