import assert from "node:assert/strict";
import test from "node:test";
import { LEAGUE_ITEMS, WEEKLY_MODIFIERS } from "../app/(app)/combates/liga-semanal/constants";
import { applyItems, applyModifier, type LeagueMascot } from "./league-combat";

const mascot = (over: Partial<LeagueMascot> = {}): LeagueMascot => ({
  id: "m", ownerId: "p", pokemonId: 25, types: ["electric"], name: "M", level: 100, slot: 1, combatRole: "ATTACKER",
  force: 120, agility: 110, instinct: 100, vitality: 90, charisma: 50, hp: 1015, ...over,
});
const mod = (id: string) => WEEKLY_MODIFIERS.find((m) => m.id === id)!;
const item = (code: string) => LEAGUE_ITEMS.find((i) => i.effectCode === code)!;
const total = (m: LeagueMascot) => m.force + m.agility + m.instinct + m.vitality + m.charisma;

test("todo modificador mexe em algum mascote nível 100 e o texto traz os números", () => {
  const types = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"];
  const stats = ["force", "agility", "instinct", "vitality", "charisma"] as const;
  const team = types.flatMap((t) => stats.map((s) => mascot({ types: [t], force: 80, agility: 80, instinct: 80, vitality: 80, charisma: 81, [s]: 130 })));
  for (const m of WEEKLY_MODIFIERS) {
    assert.ok(applyModifier(team, m).some((x, i) => total(x) !== total(team[i])), m.id);
    assert.match(m.example, /[+−]\d+%/, m.id);
  }
});

test("favorece e prejudica; o Enguiça reduz só a penalidade em 20%; HP segue a Vitalidade", () => {
  assert.equal(applyModifier([mascot()], mod("SEMANA_FORTOES"))[0].force, 144);
  const fast = mascot({ agility: 130, vitality: 100 });
  const hit = applyModifier([fast], mod("SEMANA_FORTOES"))[0];
  assert.deepEqual([hit.vitality, hit.hp], [88, fast.hp - 48]);
  assert.equal(applyModifier([fast], mod("SEMANA_FORTOES"), [item("ENGUICA_STRATEGY")])[0].vitality, 90);
});

test("modificador gravado no formato antigo continua valendo", () => {
  const old = { id: "NOITE_SOMBRIA", effectType: "TYPE_BOOST", affectedTypes: ["dark", "ghost"], affectedStats: ["instinct"], bonusPct: 5 } as never;
  assert.deepEqual(applyModifier([mascot({ types: ["dark"] }), mascot()], old).map((m) => m.instinct), [105, 100]);
});

test("item negativo enfraquece o rival, nunca quem usou", () => {
  const spray = [item("CONFUSION_SPRAY")];
  assert.equal(applyItems([mascot()], spray, [])[0].agility, 110);
  assert.equal(applyItems([mascot()], [], spray)[0].agility, 105);
});
