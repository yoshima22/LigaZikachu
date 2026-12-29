// npx tsx src/lib/trainer-creator/trainer.test.ts
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { accessOf, canSee, canUse, normalizeRules, onlyAllowed, validKeys } from "./access";
import { styleLabel } from "./labels";
import { colorsOf, DEFAULT_TRAINER, inGroup, layersFor, normalizeTrainer, randomTrainer, SLOTS, stylesIn, stylesOf, swatch, type View } from "./trainer";

const VIEWS: View[] = ["w", "r", "k"];
// Toda peça, em toda cor e pose, aponta para um arquivo que existe; nenhum arquivo sobra.
const used = new Set<string>();
let combos = 0;
for (const slot of SLOTS) for (const style of stylesOf(slot)) for (const color of colorsOf(slot, style)) for (const view of VIEWS) {
  const { layers } = layersFor({ ...DEFAULT_TRAINER, [slot]: { style, color } }, view);
  assert.equal(layers.length, slot === "base" || style === "eyes" ? 1 : 2, `${slot} ${style} ${color} ${view} sumiu`);
  for (const { url, recolor } of layers) {
    used.add(url);
    for (const hex of Object.values(recolor ?? {})) assert.match(hex, /^#[0-9a-f]{6}$/, `${slot} ${style} ${color}`);
  }
  if (view === "w") combos++;
}
for (const url of used) assert.ok(existsSync(`public${url}`), url);
assert.equal(used.size, VIEWS.reduce((n, v) => n + readdirSync(`public/personagem/${v}`).length, 0));

// O padrão é só o corpo.
assert.equal(layersFor(DEFAULT_TRAINER, "w").layers.length, 1);
assert.deepEqual(normalizeTrainer(null), DEFAULT_TRAINER);

// Dados inválidos são descartados; dados válidos passam intactos.
assert.deepEqual(normalizeTrainer({ base: { style: "x", color: "neon" }, top: { style: "constructor" }, hair: "nope" }), DEFAULT_TRAINER);
for (let i = 0; i < 200; i++) { const t = randomTrainer(); assert.equal(JSON.stringify(normalizeTrainer(t)), JSON.stringify(t)); }
for (const slot of ["base", "eyes"] as const) for (const color of colorsOf(slot, stylesOf(slot)[0])) assert.ok(swatch(slot, color));
// Toda peça tem nome próprio em português e, onde há grupos, aparece em pelo menos um. Cabelo é sempre de um só.
for (const slot of SLOTS) {
  const styles = stylesOf(slot), names = styles.map((style) => styleLabel(slot, style));
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), [], `${slot}: nomes repetidos`);
  styles.forEach((style, i) => {
    assert.ok(names[i] && names[i] !== style && !names[i].includes("undefined"), `${slot} ${style} sem nome`);
    const groups = (["m", "f"] as const).filter((group) => inGroup(slot, style, group));
    assert.ok(slot === "hair" ? groups.length === 1 : groups.length > 0, `${slot} ${style} grupo`);
  });
}
for (const slot of ["hair", "top", "bottom"] as const) console.log(slot, ...(["m", "f"] as const).map((g) => `${g}: ${stylesOf(slot).filter((s) => inGroup(slot, s, g)).length}`));

assert.deepEqual([...stylesIn("top", "f")].sort(), stylesOf("top").filter((s) => inGroup("top", s, "f")).sort());
assert.ok(!inGroup("top", stylesIn("top", "f")[0], "m") && inGroup("top", stylesIn("top", "f").at(-1)!, "m"));

// Bloqueios: cadeado aparece mas não usa; escondido nem aparece; adquirir libera os dois.
const rules = normalizeRules({ "hat:crown": "locked", "hat:santa": "hidden", "base:m": "locked", "eyes:eyes": "hidden", "hat:nada": "locked", "top:hoodie": "free" });
assert.deepEqual(rules, { "hat:crown": "locked", "hat:santa": "hidden" });
const none = new Set<string>(), bought = new Set(["hat:crown", "hat:santa"]);
assert.deepEqual([canSee(rules, none, "hat", "crown"), canUse(rules, none, "hat", "crown")], [true, false]);
assert.deepEqual([canSee(rules, none, "hat", "santa"), canUse(rules, none, "hat", "santa")], [false, false]);
for (const style of ["crown", "santa"]) assert.ok(canSee(rules, bought, "hat", style) && canUse(rules, bought, "hat", style));
assert.equal(accessOf(rules, "hat", "beanie"), "free");
const crowned = normalizeTrainer({ hat: { style: "crown", color: colorsOf("hat", "crown")[0] } });
assert.equal(onlyAllowed(crowned, rules, none).hat, null);
assert.deepEqual(onlyAllowed(crowned, rules, bought), crowned);
assert.deepEqual(validKeys(["hat:crown", "hat:crown", "base:m", 3, "x"]), ["hat:crown"]);
assert.deepEqual(validKeys("hat:crown"), []);
for (let i = 0; i < 200; i++) { const t = randomTrainer(Math.random, (slot, style) => canUse(rules, none, slot, style)); assert.deepEqual(onlyAllowed(t, rules, none), t); }

console.log(`ok: ${combos} opções de peça e cor`);
