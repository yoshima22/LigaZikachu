// Gera public/personagem/** e src/lib/trainer-creator/catalog.json a partir de um
// clone de https://github.com/Scraxemas/trainer-lab (sprites: Coffee Cup / Poltergeist).
// Uso: node scripts/build-trainer-creator.mjs <pasta-do-clone>
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { COMBOS, EXTRAS, EYES, HAIR_INK, INK, PATTERNS, SKIN_INK } from "./trainer-creator-extras.mjs";
import { CLOTHES, clothesGroup } from "./trainer-creator-clothes.mjs";
import { HAIRS, PACK_HAIRS } from "./trainer-creator-hairs.mjs";

const src = process.argv[2];
if (!src) throw new Error("Informe a pasta do clone do trainer-lab.");
const OUT = "public/personagem";
const { assets } = JSON.parse(fs.readFileSync(path.join(src, "assets/poltergeist/manifest.json"), "utf8"));

// Só o estilo pequeno (overworld). As poses grandes "trainer front/back" do pacote ficam de fora.
const VIEWS = { "overworld walk": "w", "overworld run": "r", "overworld bike": "k" };
const COLORS = ["light blue", "black", "blue", "brown", "cyan", "ginger", "green", "pink", "purple", "red", "white", "beige", "blonde",
  "navy", "wine", "grey", "aqua", "orange", "yellow", "magenta", "dark", "light", "medium", "pale", "gold", "silver"];
const COLOR_FIX = { violet: "purple", blond: "blonde" };
const STYLE_FIX = {
  "beach top": "beach", "beach bottom": "beach", "classy top": "classy", "formal top": "formal", "lord suit top": "lord suit",
  "jumpsuit top": "jumpsuit", "jumpsuit alt top": "jumpsuit alt", "lord suit pants": "lord suit", cat: "cat ears", miner: "mining", "youngster hat": "cap",
};

function parse(asset) {
  const parts = asset.source_path.toLowerCase().split("/").slice(1);
  const view = VIEWS[parts[0]];
  if (!view) return null;
  const group = parts[1];
  const folder = parts.length > 3 ? parts[2].replace(/\s+/g, " ") : null;
  const name = asset.name.toLowerCase().replace(/\s+/g, " ").trim();
  const slot = group.startsWith("base") ? "base" : group === "hats" ? "hat" : group === "carrying stuff" ? "bag"
    : group === "bottoms" ? "bottom" : group === "tops" ? "top" : "hair";
  let color = COLORS.find((c) => name.endsWith(` ${c}`) || name === c) ?? COLOR_FIX[name.split(" ").at(-1)] ?? "unico";
  let style = folder ?? name;
  let sex = "u";
  if (slot === "base") style = name[0];
  if (slot === "hair") style = String(Number(folder.replace(/\D/g, "")) + (folder.startsWith("girl") ? 4 : 0));
  if (slot === "top" || slot === "bottom") {
    if (style.startsWith("school uniform")) { sex = /girl|top f/.test(name) ? "f" : "m"; style = "school uniform"; }
    else if (/ [fm]$/.test(style)) { sex = style.at(-1); style = style.slice(0, -2); }
    style = style.replace(/^(classy|formal) bottoms?$/, "$1");
  }
  style = STYLE_FIX[style] ?? style;
  if (style === "formal" && slot === "bottom" && color === "pink") color = "red"; // só o masculino chama de rosa
  // As duas silhuetas são iguais: a versão feminina vira só mais um modelo, disponível para todos.
  if (sex === "f") style += " f";
  return { view, slot: style === "glasses" ? "face" : slot, style: style.replace(/\s+/g, "-"), color: color.replace(" ", "-") };
}

const VIEW_IDS = ["w", "r", "k"];
const hex = (d, i) => "#" + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("");
function hsl(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: max ? d / max : 0, l: 0.3 * r + 0.59 * g + 0.11 * b };
}
const read = async (file) => (await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true })).data;

fs.rmSync(OUT, { recursive: true, force: true });
for (const view of VIEW_IDS) fs.mkdirSync(path.join(OUT, view), { recursive: true });
const items = {}; // items[slot][estilo][cor] = poses com arte
const file = (view, slot, style, color) => path.join(OUT, view, `${slot}-${style}-${color}.png`);
let copied = 0;
for (const asset of assets) {
  const p = parse(asset);
  if (!p) continue;
  // O corpo usa um tom só; os outros são recoloridos na tela, junto com os olhos.
  if (p.slot === "base" && p.color !== "medium") continue;
  const to = file(p.view, p.slot, p.style, p.color);
  if (fs.existsSync(to)) throw new Error(`Colisão em ${to}: ${asset.source_path}`);
  fs.copyFileSync(path.join(src, asset.path), to);
  copied++;
  const colors = ((items[p.slot] ??= {})[p.style] ??= {});
  colors[p.color] = [...VIEW_IDS].filter((v) => (colors[p.color] ?? "").includes(v) || v === p.view).join("");
}

// Recoloração: para cada estilo, qual área muda de cor e quais tons (0 = sombra, 1 = luz) ela usa em cada variante.
const SOURCES = ["red", "blue", "green", "purple", "pink", "wine", "orange", "navy", "yellow", "brown", "beige", "dark"];
const tint = {}; // tint[slot][estilo][cor] = { "#hex": tom }
for (const slot in items) for (const style in items[slot]) {
  if (slot === "base") continue;
  const colors = Object.keys(items[slot][style]);
  const from = SOURCES.find((c) => items[slot][style][c]?.includes("w")) ?? colors[0];
  const data = Object.fromEntries(await Promise.all(colors.filter((c) => items[slot][style][c].includes("w")).map(async (c) => [c, await read(file("w", slot, style, c))])));
  const main = data[from], others = Object.keys(data).filter((c) => c !== from).map((c) => data[c]);
  const count = {};
  for (let i = 0; i < main.length; i += 4) {
    if (!main[i + 3]) continue;
    const c = hex(main, i);
    if (c === "#000000") continue;
    count[c] ??= { all: 0, varies: 0 };
    count[c].all++;
    if (!others.length || others.some((o) => hex(o, i) !== c)) count[c].varies++;
  }
  const entries = Object.entries(count).filter(([, n]) => n.varies / n.all > 0.5).map(([c, n]) => ({ c, n: n.all, ...hsl(c) }));
  if (!entries.length) continue;
  // Peça de duas cores: só a cor dominante muda (o forro do moletom continua o mesmo).
  const near = (a, b) => Math.min(Math.abs(a.h - b.h), 360 - Math.abs(a.h - b.h)) < 35 && (a.s > 0.15) === (b.s > 0.15);
  const weight = (e) => entries.filter((o) => near(e, o)).reduce((sum, o) => sum + o.n, 0);
  const seed = entries.reduce((a, b) => (weight(b) > weight(a) ? b : a));
  const region = new Set((slot === "hair" ? entries : entries.filter((e) => near(seed, e))).map((e) => e.c));
  for (const color of [from, ...Object.keys(data).filter((c) => c !== from)]) {
    const votes = {};
    for (let i = 0; i < main.length; i += 4) if (data[color][i + 3] && main[i + 3]) {
      const v = (votes[hex(data[color], i)] ??= [0, 0]);
      v[region.has(hex(main, i)) ? 0 : 1]++;
    }
    const shades = Object.keys(votes).filter((c) => c !== "#000000" && votes[c][0] > votes[c][1]).map((c) => ({ c, l: hsl(c).l }));
    const lo = Math.min(...shades.map((e) => e.l)), hi = Math.max(...shades.map((e) => e.l));
    ((tint[slot] ??= {})[style] ??= {})[color] = Object.fromEntries(shades.map((e) => [e.c, hi > lo ? Math.round(((e.l - lo) / (hi - lo)) * 100) / 100 : 0.5]));
  }
}

// ---- Peças próprias
const palette = JSON.parse(fs.readFileSync("src/lib/trainer-creator/palette.json", "utf8"));
const rgb = (color) => [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));
const save = (data, to) => sharp(data, { raw: { width: 256, height: 256, channels: 4 } }).png({ palette: true }).toFile(to);
const topLeft = (d, dir, frame) => {
  let x0 = 64, y0 = 64;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (d[((dir * 64 + y) * 256 + frame * 64 + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); }
  return [x0 / 2, y0 / 2];
};
// O boné acompanha a cabeça em todo quadro: a diferença até o quadro parado é o deslocamento.
const caps = Object.fromEntries(await Promise.all(VIEW_IDS.map(async (v) => [v, await read(file(v, "hat", "cap", "blue"))])));
const heads = Object.fromEntries(await Promise.all(VIEW_IDS.map(async (v) => [v, await read(file(v, "hair", "6", "brown"))])));
const bodies = Object.fromEntries(await Promise.all(VIEW_IDS.map(async (v) => [v, await read(file(v, "base", "m", "medium"))])));

function paint(out, piece, ink, view) {
  const left = piece.left === undefined ? piece.front : piece.left;
  const byDirection = [piece.front, left, piece.right === undefined ? left : piece.right, piece.back === undefined ? piece.front : piece.back];
  byDirection.forEach((art, dir) => {
    if (!art) return;
    const [ax, ay, rows] = art;
    const rest = topLeft(caps.w, dir, 0);
    for (let frame = 0; frame < 4; frame++) {
      const now = topLeft(caps[view], dir, frame);
      rows.forEach((row, j) => [...row].forEach((ch, i) => {
        if (ch === ".") return;
        if (!ink[ch]) throw new Error(`Cor desconhecida "${ch}" em ${piece.style}`);
        const px = Math.round((dir === 2 ? 31 - (ax + i) : ax + i) + now[0] - rest[0]);
        const py = Math.round(ay + j + now[1] - rest[1]);
        if (px < 0 || py < 0 || px > 31 || py > 31) return;
        for (const [ox, oy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const at = ((dir * 64 + py * 2 + oy) * 256 + frame * 64 + px * 2 + ox) * 4;
          if (piece.behind && dir !== 3 && (bodies[view][at + 3] || (dir === 0 && heads[view][at + 3]))) continue;
          out.set([...rgb(ink[ch]), 255], at);
        }
      }));
    }
  });
  return out;
}
const register = (slot, style, color, shades) => {
  if (items[slot]?.[style]) throw new Error(`Estilo repetido: ${slot} ${style}`);
  (items[slot] ??= {})[style] = { [color]: "wrk" };
  if (shades) (tint[slot] ??= {})[style] = { [color]: shades };
};

for (const extra of EXTRAS) {
  const ramp = palette.cloth[extra.color];
  for (const view of VIEW_IDS) await save(paint(Buffer.alloc(256 * 256 * 4), extra, { ...INK, 1: ramp[0], 2: ramp[1], 3: ramp[2] }, view), file(view, extra.slot, extra.style, extra.color));
  register(extra.slot, extra.style, extra.color, Object.fromEntries(ramp.map((c, i) => [c, i / 2])));
}
for (const eyes of EYES) {
  for (const view of VIEW_IDS) await save(paint(Buffer.alloc(256 * 256 * 4), { ...eyes, back: null }, SKIN_INK, view), file(view, "eyes", eyes.style, "green"));
  register("eyes", eyes.style, "green");
}
for (const hair of HAIRS) {
  for (const view of VIEW_IDS) {
    const base = hair.from ? await read(file(view, "hair", hair.from, "brown")) : Buffer.alloc(256 * 256 * 4);
    for (const part of hair.parts ?? [hair]) paint(base, { style: hair.style, ...part }, HAIR_INK, view);
    await save(base, file(view, "hair", hair.style, "brown"));
  }
  register("hair", hair.style, "brown", { ...tint.hair["2"].brown });
}
const fullColor = (slot, style) => {
  const color = Object.keys(tint[slot][style]).find((c) => items[slot][style][c] === "wrk");
  if (!color) throw new Error(`${slot} ${style} não tem cor completa`);
  return color;
};
for (const [slot, from, style, pattern] of PATTERNS) {
  const color = fullColor(slot, from), shades = tint[slot][from][color];
  const dark = Object.entries(shades).reduce((a, b) => (b[1] < a[1] ? b : a))[0];
  for (const view of VIEW_IDS) {
    const data = await read(file(view, slot, from, color));
    for (let dir = 0; dir < 4; dir++) for (let frame = 0; frame < 4; frame++) {
      const cells = [];
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
        const at = ((dir * 64 + y * 2) * 256 + frame * 64 + x * 2) * 4;
        if (data[at + 3] && hex(data, at) in shades) cells.push([x, y, at]);
      }
      if (!cells.length) continue;
      const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
      for (const [x, y, at] of cells) {
        const to = pattern(x - x0, y - y0, w, h);
        if (to) for (const off of [0, 4, 1024, 1028]) if (data[at + off + 3]) data.set(rgb(to === "dark" ? dark : to), at + off);
      }
    }
    await save(data, file(view, slot, style, color));
  }
  register(slot, style, color, shades);
}
for (const [slot, style, under, underColor, over] of COMBOS) {
  const color = fullColor(slot, over);
  for (const view of VIEW_IDS) await sharp(file(view, slot, under, underColor)).composite([{ input: file(view, slot, over, color) }]).png().toFile(file(view, slot, style, color));
  // Só recolore tons que não aparecem também na peça de baixo.
  const below = await read(file("w", slot, under, underColor)), used = new Set();
  for (let i = 0; i < below.length; i += 4) if (below[i + 3]) used.add(hex(below, i));
  register(slot, style, color, Object.fromEntries(Object.entries(tint[slot][over][color]).filter(([c]) => !used.has(c))));
}

// ---- Roupas em camadas
const mix = (ramp, t) => {
  const [a, b, k] = t < 0.5 ? [ramp[0], ramp[1], t * 2] : [ramp[1], ramp[2], t * 2 - 1];
  const to = rgb(b);
  return "#" + rgb(a).map((v, i) => Math.round(v + (to[i] - v) * k).toString(16).padStart(2, "0")).join("");
};
const BLOCK = [0, 4, 1024, 1028]; // os 4 pixels de cada ponto da grade 32x32
async function fabric(view, [slot, style, tone, { pattern, flare = 0 } = {}], main) {
  const source = fullColor(slot, style), shades = tint[slot][style][source], ramp = palette.cloth[tone === "main" ? main : tone];
  if (!ramp) throw new Error(`Cor desconhecida: ${tone}`);
  const data = await read(file(view, slot, style, source)), used = {};
  const dye = (at, t) => { const c = mix(ramp, t); if (tone === "main") used[c] = t; for (const off of BLOCK) data.set([...rgb(c), 255], at + off); };
  for (let dir = 0; dir < 4; dir++) for (let frame = 0; frame < 4; frame++) {
    const cloth = new Map(), id = (px, py) => py * 32 + px;
    const at = (px, py) => ((dir * 64 + py * 2) * 256 + frame * 64 + px * 2) * 4;
    for (let py = 0; py < 32; py++) for (let px = 0; px < 32; px++) {
      const i = at(px, py);
      if (data[i + 3] && hex(data, i) in shades) cloth.set(id(px, py), shades[hex(data, i)]);
    }
    if (!cloth.size) continue;
    if (flare) for (const key of [...cloth.keys()]) {
      if (cloth.has(key + 32 * flare)) continue; // só a barra alarga
      for (const side of [-1, 1]) if (!cloth.has(key + side)) cloth.set(key + side, 0);
    }
    const xs = [...cloth.keys()].map((k) => k % 32), ys = [...cloth.keys()].map((k) => k >> 5);
    const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1;
    for (const [key, t] of cloth) {
      const px = key % 32, py = key >> 5, i = at(px, py), to = pattern?.(px - x0, py - y0, w, h);
      if (to === "clear") for (const off of BLOCK) data[i + off + 3] = 0;
      else if (to && to !== "dark") for (const off of BLOCK) data.set([...rgb(to), 255], i + off);
      else dye(i, to ? 0 : t);
    }
  }
  return { data, used };
}
for (const { slot, style, color, steps } of CLOTHES) {
  const ramp = palette.cloth[color], shades = Object.fromEntries(ramp.map((c, i) => [c, i / 2]));
  for (const step of steps) if (!Array.isArray(step)) for (const c of Object.values(INK)) if (c in shades) throw new Error(`${style}: a cor ${color} coincide com uma cor fixa`);
  for (const view of VIEW_IDS) {
    const out = Buffer.alloc(256 * 256 * 4);
    for (const step of steps) {
      if (!Array.isArray(step)) { if (view !== "k") paint(out, { style, ...step }, { ...INK, 1: ramp[0], 2: ramp[1], 3: ramp[2] }, view); continue; }
      const { data, used } = await fabric(view, step, color);
      Object.assign(shades, used);
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]) data.copy(out, i, i, i + 4);
    }
    await save(out, file(view, slot, style, color));
  }
  register(slot, style, color, shades);
}

// info[slot][estilo] = [nome ou null, grupo]
const info = { hair: { ...PACK_HAIRS, ...Object.fromEntries(HAIRS.map((h) => [h.style, [h.label, h.group]])) } };
for (const slot of ["top", "bottom"]) info[slot] = Object.fromEntries(Object.keys(items[slot]).map((style) => [style, [null, clothesGroup(slot, style)]]));
for (const { slot, style, label, group } of CLOTHES) info[slot][style] = [label, group];
fs.writeFileSync("src/lib/trainer-creator/catalog.json", JSON.stringify({ items, tint, info }));
for (const slot in items) console.log(slot, Object.keys(items[slot]).length, "modelos");
console.log(`${copied} arquivos do pacote + ${(EXTRAS.length + EYES.length + HAIRS.length + PATTERNS.length + COMBOS.length + CLOTHES.length) * 3} próprios`);
