// Gera o mapa de Kanto (imagem em fatias + pontos + caminhos) a partir dos dados públicos do pret/pokefirered.
// Uso: node scripts/build-world-map.mjs
// ATENÇÃO: a arte é da Nintendo e o repositório não declara licença. Só protótipo interno.
import { inflateSync } from "node:zlib";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import sharp from "sharp";

const SRC = "https://raw.githubusercontent.com/pret/pokefirered/master/";
const OUT = "public/mundo/kanto";
const SLICES = 4;

let free = 16;
const queue = [];
async function get(path) {
  if (free) free--; else await new Promise((go) => queue.push(go));
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetch(SRC + path, { signal: AbortSignal.timeout(20_000) });
        if (!response.ok) throw new Error(`${response.status} ${path}`);
        return Buffer.from(await response.arrayBuffer());
      } catch (error) { if (attempt === 3) throw error; }
    }
  } finally { const next = queue.shift(); if (next) next(); else free++; }
}
const text = async (path) => (await get(path)).toString("utf8");
const json = async (path) => JSON.parse(await text(path));
const words = (buffer) => new Uint16Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + (buffer.length & ~1)));

/** Índices de cor de um PNG indexado (o sharp devolveria as cores já aplicadas). */
function pngIndices(file) {
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20), depth = file[24], type = file[25];
  assert((type === 3 || type === 0) && depth <= 8 && !file[28], "PNG fora do formato esperado");
  const parts = [];
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at);
    if (file.toString("latin1", at + 4, at + 8) === "IDAT") parts.push(file.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), stride = Math.ceil((width * depth) / 8), pixels = new Uint8Array(width * height);
  let above = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], line = Uint8Array.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i ? line[i - 1] : 0, b = above[i], c = i ? above[i - 1] : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      line[i] += [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
    }
    for (let x = 0; x < width; x++) pixels[y * width + x] = (line[(x * depth) >> 3] >> (8 - depth - ((x * depth) & 7))) & ((1 << depth) - 1);
    above = line;
  }
  return { width, pixels };
}

// ---------- tilesets
const [headers, graphicsH, metatilesH, { layouts }, groups] = await Promise.all([
  text("src/data/tilesets/headers.h"), text("src/data/tilesets/graphics.h"), text("src/data/tilesets/metatiles.h"),
  json("data/layouts/layouts.json"), json("data/maps/map_groups.json"),
]);
const dirOf = (source, symbol) => source.match(new RegExp(`\\b${symbol}\\[\\][^;]*?"(data/tilesets/[^"]+?)/[^/"]+"`))?.[1]
  ?? source.match(new RegExp(`\\b${symbol}\\[\\]\\[16\\][^;]*?"(data/tilesets/[^"]+?)/palettes/`))?.[1]
  ?? (symbol.endsWith("_General") ? "data/tilesets/primary/general" : undefined); // este fica declarado em outro arquivo
const tilesets = new Map();
function tileset(name) {
  if (!tilesets.has(name)) tilesets.set(name, (async () => {
    const body = headers.match(new RegExp(`${name} =\\s*\\{([^}]*)\\}`))[1];
    const symbol = (field) => body.match(new RegExp(`\\.${field} = (\\w+)`))[1];
    const palettes = dirOf(graphicsH, symbol("palettes")).replace(/\/palettes$/, "");
    return {
      tiles: pngIndices(await get(`${dirOf(graphicsH, symbol("tiles"))}/tiles.png`)),
      metatiles: words(await get(`${dirOf(metatilesH, symbol("metatiles"))}/metatiles.bin`)),
      palettes: await Promise.all(Array.from({ length: 13 }, async (_, i) => (await text(`${palettes}/palettes/${String(i).padStart(2, "0")}.pal`)).trim().split(/\r?\n/).slice(3).map((line) => line.split(" ").map(Number)))),
    };
  })());
  return tilesets.get(name);
}

// ---------- mapas, encaixados pelas conexões
const isOutdoor = (name) => /^(Route\d+(_North|_South)?|(Pallet|Lavender)Town|(Viridian|Pewter|Cerulean|Vermilion|Celadon|Fuchsia)City|SaffronCity(_Connection)?|CinnabarIsland|IndigoPlateau_Exterior)$/.test(name);
const maps = {};
await Promise.all(groups.group_order.flatMap((key) => groups[key]).filter(isOutdoor).map(async (name) => {
  const map = await json(`data/maps/${name}/map.json`), layout = layouts.find((item) => item.id === map.layout);
  const [blocks, border, primary, secondary] = await Promise.all([get(layout.blockdata_filepath).then(words), get(layout.border_filepath).then(words), tileset(layout.primary_tileset), tileset(layout.secondary_tileset)]);
  maps[map.id.slice(4)] = { ...map, w: layout.width, h: layout.height, bw: layout.border_width, bh: layout.border_height, blocks, border, primary, secondary };
}));
const links = (id) => (maps[id].connections ?? []).map((item) => ({ ...item, map: item.map.slice(4) }));
// Saffron tem dois mapas: o de fora (usado aqui) e o de dentro, maior, que é onde estão as portas.
const inner = maps.SAFFRON_CITY, city = maps.SAFFRON_CITY_CONNECTION;
assert.deepEqual(links("SAFFRON_CITY"), links("SAFFRON_CITY_CONNECTION")); // mesma origem nos dois
const INNER = [10, 7]; // canto do mapa de fora dentro do de dentro (os blocos batem 100% nesse ponto)
for (const y of [0, 20, city.h - 1]) for (const x of [0, 20, city.w - 1]) assert.equal(inner.blocks[(y + INNER[1]) * inner.w + x + INNER[0]] & 0x3ff, city.blocks[y * city.w + x] & 0x3ff);
city.warp_events = inner.warp_events.map((warp) => ({ ...warp, x: warp.x - INNER[0], y: warp.y - INNER[1] }));
// A volta da Rota 6 para Saffron está desalinhada nos dados originais (um portão esconde isso no jogo).
maps.ROUTE6.connections.find((item) => item.direction === "up").offset = -12;
delete maps.SAFFRON_CITY;

const at = { PALLET_TOWN: [0, 0] };
for (const id of Object.keys(at).concat()) {
  const pending = [id];
  while (pending.length) {
    const from = pending.shift(), [x, y] = at[from];
    for (const { map: to, direction, offset } of links(from)) {
      const spot = { up: [x + offset, y - maps[to]?.h], down: [x + offset, y + maps[from].h], left: [x - maps[to]?.w, y + offset], right: [x + maps[from].w, y + offset] }[direction];
      if (at[to]) assert.deepEqual(at[to], spot, `${from} -> ${to} não encaixa`);
      else { at[to] = spot; pending.push(to); }
    }
  }
}
assert.equal(Object.keys(at).length, Object.keys(maps).length, "sobrou mapa solto");
const MARGIN = 8;
const minX = Math.min(...Object.values(at).map(([x]) => x)) - MARGIN, minY = Math.min(...Object.values(at).map(([, y]) => y)) - MARGIN;
for (const id in at) { maps[id].x = at[id][0] - minX; maps[id].y = at[id][1] - minY; }
const even = (value) => Math.ceil(value / SLICES) * SLICES;
const W = even(Math.max(...Object.values(maps).map((map) => map.x + map.w)) + MARGIN), H = even(Math.max(...Object.values(maps).map((map) => map.y + map.h)) + MARGIN);

const owner = new Array(W * H).fill(null), solid = new Uint8Array(W * H).fill(2), water = new Uint8Array(W * H);
for (const [id, map] of Object.entries(maps)) for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
  const cell = (map.y + y) * W + map.x + x, block = map.blocks[y * map.w + x];
  owner[cell] = id; solid[cell] = (block >> 10) & 3 ? 1 : 0; water[cell] = Number(block >> 12 === 1);
}

// ---------- preenchimento entre os mapas
// Trabalha em células de 2x2 quadros (o tamanho de uma árvore). Perto de um mapa vale o tipo da borda dele;
// longe, o tipo mais próximo com ruído, para as divisas não ficarem retas.
const SEA = 1, FOREST = 2, ROCK = 3, SAND = 4, GRASS = 5;
const CW = W / 2, CH = H / 2, NEAR = 3;
assert(Object.values(maps).every((map) => map.x % 2 === 0 && map.y % 2 === 0 && map.w % 2 === 0), "mapa fora da grade de 2x2");
const colorOf = (map, id) => { // cor média do bloco já montado (a camada de cima cobre a de baixo)
  const set = id < 640 ? map.primary : map.secondary, shown = [];
  for (let part = 0; part < 8; part++) {
    const entry = set.metatiles[(id < 640 ? id : id - 640) * 8 + part], tile = entry & 1023, palette = entry >> 12;
    const sheet = (tile < 640 ? map.primary : map.secondary).tiles, index = tile < 640 ? tile : tile - 640, columns = sheet.width / 8;
    for (let i = 0; i < 64; i++) { const color = sheet.pixels[(Math.floor(index / columns) * 8 + (i >> 3)) * sheet.width + (index % columns) * 8 + (i & 7)]; if (color) shown[(part & 3) * 64 + i] = (palette < 7 ? map.primary : map.secondary).palettes[palette][color]; }
  }
  return shown.reduce((sum, color) => sum.map((value, k) => value + color[k]), [0, 0, 0]);
};
const kindOf = (map, id) => { const [r, g, b] = colorOf(map, id); return b > g && b > r ? SEA : g > r ? FOREST : ROCK; };
const seeds = [], biome = new Uint8Array(CW * CH), reach = new Uint16Array(CW * CH).fill(9999), source = new Uint8Array(CW * CH);
const isMap = (cx, cy) => cx >= 0 && cy >= 0 && cx < CW && cy < CH && owner[cy * 2 * W + cx * 2] !== null;
for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) if (isMap(cx, cy) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !isMap(cx + dx, cy + dy))) {
  const map = maps[owner[cy * 2 * W + cx * 2]], block = map.blocks[(cy * 2 - map.y) * map.w + cx * 2 - map.x] & 1023;
  source[cy * CW + cx] = kindOf(map, block) === SEA ? SEA : kindOf(map, map.border[0] & 1023);
  reach[cy * CW + cx] = 0; seeds.push(cy * CW + cx);
}
for (let i = 0; i < seeds.length; i++) { const cell = seeds[i], x = cell % CW, y = (cell / CW) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, next = ny * CW + nx; if (nx < 0 || ny < 0 || nx >= CW || ny >= CH || isMap(nx, ny) || reach[next] !== 9999) continue; reach[next] = reach[cell] + 1; source[next] = source[cell]; seeds.push(next); } }
const hash = (x, y, seed) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
const noise = (x, y, size, seed) => { const gx = x / size, gy = y / size, x0 = Math.floor(gx), y0 = Math.floor(gy), ease = (t) => t * t * (3 - 2 * t), u = ease(gx - x0), v = ease(gy - y0); return (hash(x0, y0, seed) * (1 - u) + hash(x0 + 1, y0, seed) * u) * (1 - v) + (hash(x0, y0 + 1, seed) * (1 - u) + hash(x0 + 1, y0 + 1, seed) * u) * v; };
const inside = (value, size) => Math.min(size - 1, Math.max(0, Math.round(value)));
for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) {
  const cell = cy * CW + cx, bend = Math.min(22, reach[cell] * 1.6);
  const wave = (seed) => (noise(cx, cy, 17, seed) - 0.5) * 2 + (noise(cx, cy, 7, seed + 5) - 0.5);
  biome[cell] = reach[cell] <= NEAR ? source[cell] : source[inside(cy + wave(2) * bend, CH) * CW + inside(cx + wave(1) * bend, CW)] || source[cell];
}
// Tira pontas e ilhotas de uma célula só: cada célula longe dos mapas segue a maioria das vizinhas.
for (let pass = 0; pass < 6; pass++) { const old = biome.slice(); for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) { const cell = cy * CW + cx; if (reach[cell] <= NEAR) continue; const votes = [0, 0, 0, 0]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) votes[old[inside(cy + dy, CH) * CW + inside(cx + dx, CW)]]++; biome[cell] = votes.indexOf(Math.max(...votes)); } }
// Praia na costa e uma faixa de grama antes da mata ou da pedra; clareiras quebram as matas grandes.
const beside = (grid, cx, cy, kind) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!isMap(cx + dx, cy + dy) && grid[inside(cy + dy, CH) * CW + inside(cx + dx, CW)] === kind) return true; return false; };
for (const [near, becomes] of [[SEA, SAND], [SAND, GRASS]]) { const old = biome.slice(); for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) { const cell = cy * CW + cx; if (!isMap(cx, cy) && (old[cell] === FOREST || old[cell] === ROCK) && beside(old, cx, cy, near)) biome[cell] = becomes; } }
for (let cy = 0; cy < CH; cy++) for (let cx = 0; cx < CW; cx++) { const cell = cy * CW + cx; if (biome[cell] === FOREST && reach[cell] > 4 && noise(cx, cy, 9, 40) > 0.74) biome[cell] = GRASS; if (biome[cell] === ROCK && reach[cell] > 5 && noise(cx, cy, 10, 77) > 0.68) biome[cell] = noise(cx, cy, 10, 77) > 0.78 ? FOREST : GRASS; }

const TREES = maps.ROUTE1.border.map((block) => block & 1023), DEEP = maps.ROUTE19.border.map((block) => block & 1023);
const kindAt = (x, y) => { const cx = inside(x >> 1, CW), cy = inside(y >> 1, CH); return isMap(cx, cy) ? 0 : biome[cy * CW + cx]; };
// Bordas de um bloco 3x3 do jogo: [canto, topo, canto, lado, meio, lado, canto, base, canto].
const SHORE = [268, 269, 270, 276, 277, 278, 284, 285, 286], SHORE_INNER = [293, 294, 301, 302];
const DUNE = [211, 212, 213, 219, 220, 221, 227, 228, 229], DUNE_INNER = [258, 259, 260, 261];
const CLIFF = [104, 105, 106, 112, 113, 114, 120, 121, 122];
function patch(x, y, other, set, inner) {
  const out = (dx, dy) => other.includes(kindAt(x + dx, y + dy));
  const row = out(0, -1) ? 0 : out(0, 1) ? 2 : 1, column = out(-1, 0) ? 0 : out(1, 0) ? 2 : 1;
  if (row !== 1 || column !== 1) return set[row * 3 + column];
  const corner = [[-1, -1], [1, -1], [-1, 1], [1, 1]].findIndex(([dx, dy]) => out(dx, dy));
  return corner >= 0 && inner ? inner[corner] : null;
}
function fillAt(x, y) {
  const kind = kindAt(x, y), spot = (y & 1) * 2 + (x & 1), chance = hash(x, y, 9);
  if (kind === SEA) return DEEP[spot];
  if (kind === FOREST) return spot > 1 && ![0, FOREST].includes(kindAt(x, y + 1)) ? 34 + spot : TREES[spot]; // 36 e 37: tronco
  if (kind === SAND) return patch(x, y, [SEA], SHORE, SHORE_INNER) ?? patch(x, y, [GRASS, FOREST, ROCK], DUNE, DUNE_INNER) ?? 277;
  if (kind === ROCK) return patch(x, y, [GRASS, FOREST, SAND, SEA], CLIFF, null) ?? 113;
  if (spot > 1 && kindAt(x, y + 1) === FOREST) return 12 + spot; // 14 e 15: ponta da copa sobre a grama
  return chance > 0.97 ? 4 : [1, 8, 9, 16, 17][Math.floor(chance * 40) % 5];
}

const image = Buffer.alloc(W * H * 256 * 3);
for (let cell = 0; cell < W * H; cell++) {
  const map = maps[owner[cell] ?? "ROUTE1"], px = cell % W, py = (cell / W) | 0;
  const id = owner[cell] ? map.blocks[(py - map.y) * map.w + px - map.x] & 1023 : fillAt(px, py);
  const set = id < 640 ? map.primary : map.secondary, base = (id < 640 ? id : id - 640) * 8;
  for (let part = 0; part < 8; part++) {
    const entry = set.metatiles[base + part] ?? 0, tile = entry & 1023, palette = entry >> 12;
    const sheet = (tile < 640 ? map.primary : map.secondary).tiles, index = tile < 640 ? tile : tile - 640;
    const colors = (palette < 7 ? map.primary : map.secondary).palettes[palette];
    const columns = sheet.width / 8, tx = (index % columns) * 8, ty = Math.floor(index / columns) * 8;
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
      const color = sheet.pixels[(ty + (entry & 2048 ? 7 - v : v)) * sheet.width + tx + (entry & 1024 ? 7 - u : u)] ?? 0;
      if (!color && part) continue;
      const to = ((py * 16 + ((part >> 1) & 1) * 8 + v) * W * 16 + px * 16 + (part & 1) * 8 + u) * 3;
      if (!color) { image[to] = image[to + 1] = image[to + 2] = 0; continue; }
      image.set(colors?.[color] ?? [255, 0, 255], to);
    }
  }
}

// ---------- pontos
const warp = (id, target, dy = 1) => { const found = maps[id].warp_events.filter((item) => item.dest_map.includes(target)); assert(found.length, `${id} sem ${target}`); return [found[0].x + maps[id].x, found[0].y + maps[id].y + dy]; };
const between = (id, target) => { const [a, b] = target.map((name) => warp(id, name[0], name[1])); return [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)]; };
const inMap = (id, x, y) => [maps[id].x + x, maps[id].y + y];
const CITIES = { PALLET_TOWN: "Pallet Town", VIRIDIAN_CITY: "Viridian City", PEWTER_CITY: "Pewter City", CERULEAN_CITY: "Cerulean City", VERMILION_CITY: "Vermilion City", LAVENDER_TOWN: "Lavender Town", CELADON_CITY: "Celadon City", SAFFRON_CITY_CONNECTION: "Saffron City", FUCHSIA_CITY: "Fuchsia City", CINNABAR_ISLAND: "Cinnabar Island", INDIGO_PLATEAU_EXTERIOR: "Indigo Plateau" };
const idOf = (id) => ({ SAFFRON_CITY_CONNECTION: "saffron-city", INDIGO_PLATEAU_EXTERIOR: "indigo-plateau", ROUTE21_NORTH: "route-21" })[id] ?? id.toLowerCase().replace(/_/g, "-").replace(/^route(\d)/, "route-$1");
const spots = {
  ROUTE2: warp("ROUTE2", "FOREST_SOUTH", 3), ROUTE4: warp("ROUTE4", "ROUTE4_POKEMON_CENTER", 2), ROUTE10: warp("ROUTE10", "ROUTE10_POKEMON_CENTER", 2),
  ROUTE23: warp("ROUTE23", "VICTORY_ROAD_1F", 12), ROUTE21_NORTH: inMap("ROUTE21_NORTH", 12, 48), ROUTE20: inMap("ROUTE20", 98, 10),
};

const cost = (cell, allowed) => (!allowed.has(owner[cell]) || solid[cell] === 2 ? Infinity : solid[cell] ? 14 : water[cell] ? 1.5 : 1);
/** Caminho mais barato entre dois quadros; parede é cara, mas passa (portões e cavernas ficam no meio da rota). */
function walk(from, to, ids) {
  const allowed = new Set(ids), start = from[1] * W + from[0], goal = to[1] * W + to[0];
  const best = new Map([[start, 0]]), previous = new Map(), done = new Set(), buckets = [[start]];
  for (let step = 0; step < buckets.length; step++) for (const cell of buckets[step] ?? []) {
    if (done.has(cell)) continue;
    done.add(cell);
    if (cell === goal) { step = Infinity; break; }
    for (const delta of [1, -1, W, -W]) {
      const next = cell + delta, turn = previous.has(cell) && cell - previous.get(cell) !== delta ? 1 : 0;
      const total = best.get(cell) + cost(next, allowed) + turn;
      if (total < (best.get(next) ?? Infinity)) { best.set(next, total); previous.set(next, cell); (buckets[Math.ceil(total * 2)] ??= []).push(next); }
    }
  }
  assert(done.has(goal), `sem caminho até ${to}`);
  const path = [goal];
  while (path[0] !== start) path.unshift(previous.get(path[0]));
  const corners = path.filter((cell, i) => !i || i === path.length - 1 || cell - path[i - 1] !== path[i + 1] - cell);
  return { tiles: path.length - 1, path: corners.map((cell) => [cell % W, (cell / W) | 0]) };
}

const doorOf = (id) => [["POKEMON_CENTER_1F"], ["PLAYERS_HOUSE"]].map(([name]) => maps[id].warp_events.find((item) => item.dest_map.includes(name))).filter(Boolean).map((item) => [item.x + maps[id].x, Math.min(item.y + 2, maps[id].h - 1) + maps[id].y])[0];
const nodes = {};
for (const id of Object.keys(maps)) {
  if (id === "ROUTE21_SOUTH") continue;
  let spot = CITIES[id] ? doorOf(id) : spots[id];
  if (!spot) { // meio do caminho entre as duas primeiras saídas da rota
    const map = maps[id], exits = links(id).map(({ direction, map: other }) => {
      const o = maps[other], x0 = Math.max(map.x, o.x), x1 = Math.min(map.x + map.w, o.x + o.w), y0 = Math.max(map.y, o.y), y1 = Math.min(map.y + map.h, o.y + o.h);
      const cells = direction === "up" || direction === "down" ? Array.from({ length: x1 - x0 }, (_, i) => [x0 + i, direction === "up" ? map.y : map.y + map.h - 1]) : Array.from({ length: y1 - y0 }, (_, i) => [direction === "left" ? map.x : map.x + map.w - 1, y0 + i]);
      const open = cells.filter(([x, y]) => !solid[y * W + x]);
      return (open.length ? open : cells)[Math.floor((open.length || cells.length) / 2)];
    });
    const center = [map.x + (map.w >> 1), map.y + (map.h >> 1)];
    const { path, tiles } = walk(exits[0], exits[1] ?? center, [id]);
    let left = tiles >> 1;
    spot = path[0];
    for (let i = 1; i < path.length && left > 0; i++) { const [dx, dy] = [path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]], size = Math.min(left, Math.abs(dx + dy)); spot = [path[i - 1][0] + Math.sign(dx) * size, path[i - 1][1] + Math.sign(dy) * size]; left -= size; }
  }
  nodes[id] = { id: idOf(id), name: CITIES[id] ?? `Rota ${id.match(/\d+/)[0]}`, type: CITIES[id] ? "city" : "route", spot };
}
const special = (id, name, spot) => { nodes[id] = { id: idOf(id), name, type: "special", spot }; };
special("VIRIDIAN_FOREST", "Viridian Forest", between("ROUTE2", [["FOREST_SOUTH", 0], ["FOREST_NORTH", 0]]));
special("MT_MOON", "Mt. Moon", between("ROUTE4", [["MT_MOON_1F", -1], ["MT_MOON_B1F", -1]]));
special("ROCK_TUNNEL", "Rock Tunnel", inMap("ROUTE10", 8, 58));
special("POWER_PLANT", "Power Plant", warp("ROUTE10", "POWER_PLANT"));
special("DIGLETTS_CAVE", "Diglett's Cave", warp("ROUTE11", "DIGLETTS_CAVE"));
special("SEAFOAM_ISLANDS", "Seafoam Islands", warp("ROUTE20", "SEAFOAM"));
special("VICTORY_ROAD", "Victory Road", between("ROUTE23", [["VICTORY_ROAD_1F", -4], ["VICTORY_ROAD_2F", -4]]));

// ---------- ligações
const edges = [], seen = new Set();
const edge = (a, b, regions, tunnel = false) => {
  const key = [a, b].sort().join();
  if (seen.has(key)) return;
  seen.add(key);
  const from = nodes[a].spot, to = nodes[b].spot;
  edges.push({ a: nodes[a].id, b: nodes[b].id, ...(tunnel ? { tunnel, tiles: Math.round(Math.hypot(from[0] - to[0], from[1] - to[1])), path: [from, to] } : walk(from, to, regions)) });
};
const THROUGH = [["ROUTE2", "PEWTER_CITY", "VIRIDIAN_FOREST"], ["ROUTE4", "CERULEAN_CITY", "MT_MOON"], ["ROUTE10", "LAVENDER_TOWN", "ROCK_TUNNEL"], ["ROUTE23", "INDIGO_PLATEAU_EXTERIOR", "VICTORY_ROAD"]];
for (const [a, b, middle] of THROUGH) { seen.add([a, b].sort().join()); edge(a, middle, [a]); edge(middle, b, [a, b]); }
for (const id of Object.keys(maps)) for (const { map: other } of links(id)) {
  if (id === "ROUTE21_SOUTH" || other === "ROUTE21_SOUTH") { if (id === "CINNABAR_ISLAND") edge("ROUTE21_NORTH", "CINNABAR_ISLAND", ["ROUTE21_NORTH", "ROUTE21_SOUTH", "CINNABAR_ISLAND"]); continue; }
  edge(id, other, [id, other]);
}
edge("ROUTE10", "POWER_PLANT", ["ROUTE10"]);
edge("ROUTE20", "SEAFOAM_ISLANDS", ["ROUTE20"]);
edge("ROUTE11", "DIGLETTS_CAVE", ["ROUTE11"]);
edge("DIGLETTS_CAVE", "ROUTE2", [], true);
edge("ROUTE5", "ROUTE6", [], true); // passagens subterrâneas que contornam Saffron
edge("ROUTE7", "ROUTE8", [], true);

// ---------- saída
await mkdir(OUT, { recursive: true });
const raw = { raw: { width: W * 16, height: H * 16, channels: 3 } };
const [sw, sh] = [(W * 16) / SLICES, (H * 16) / SLICES];
const files = [sharp(image, raw).resize(W * 4, H * 4, { kernel: "lanczos3" }).webp({ quality: 82 }).toFile(`${OUT}/geral.webp`)];
for (let row = 0; row < SLICES; row++) for (let column = 0; column < SLICES; column++)
  files.push(sharp(image, raw).extract({ left: column * sw, top: row * sh, width: sw, height: sh }).webp({ lossless: true }).toFile(`${OUT}/${row}-${column}.webp`));
const sizes = await Promise.all(files);
const list = Object.values(nodes).map(({ spot: [x, y], ...node }) => ({ ...node, x, y })).sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
// Canto de cada mapa do jogo, para posicionar prédios e pessoas pelas coordenadas originais.
const origins = Object.fromEntries(Object.entries(maps).filter(([id]) => id !== "ROUTE21_SOUTH").map(([id, map]) => [idOf(id), map === city ? [map.x - INNER[0], map.y - INNER[1]] : [map.x, map.y]]));
await writeFile("src/world-data/kanto/map.json", JSON.stringify({ width: W, height: H, slices: SLICES, origins, nodes: list, edges }) + "\n");
console.log(`${W}x${H} quadros, ${list.length} pontos, ${edges.length} ligações, ${(sizes.reduce((sum, file) => sum + file.size, 0) / 1024 / 1024).toFixed(1)} MB (visão geral ${(sizes[0].size / 1024).toFixed(0)} KB)`);

// ---------- pessoas, líderes, insígnias e a Dra. Cleide
const LOOKS = "youngster lass bug_catcher hiker policeman man boy little_boy little_girl woman_1 woman_2 woman_3 old_man_1 old_man_2 old_woman fat_man balding_man scientist rocket_m sailor fisher biker rocker beauty camper picnicker poke_maniac black_belt crush_girl swimmer_m_water swimmer_f_water cooltrainer_m cooltrainer_f worker_m nurse clerk prof_oak daisy mom bill mr_fuji captain gentleman blue lance channeler gym_guy".split(" ");
const LEADERS = ["brock", "misty", "surge", "erika", "koga", "sabrina", "blaine", "giovanni"];
await Promise.all(["gente", "lideres", "insignias"].map((folder) => mkdir(`public/mundo/${folder}`, { recursive: true })));
const download = async (url) => { const response = await fetch(url, { signal: AbortSignal.timeout(20_000) }); assert(response.ok, `${response.status} ${url}`); return Buffer.from(await response.arrayBuffer()); };
await Promise.all([
  ...LOOKS.map(async (look) => { // só o quadro parado de frente
    const sheet = sharp(await get(`graphics/object_events/pics/people/${look}.png`)), { height } = await sheet.metadata();
    await sheet.extract({ left: 0, top: 0, width: look === "biker" ? 32 : 16, height }).png().toFile(`public/mundo/gente/${look}.png`);
  }),
  // Mesma origem dos líderes da raid de Johto (scripts/upload-johto-leaders.ts).
  ...LEADERS.map(async (id) => writeFile(`public/mundo/lideres/${id}.png`, await download(`https://play.pokemonshowdown.com/sprites/trainers/${id === "surge" ? "ltsurge" : id}.png`))),
  ...LEADERS.map(async (id, i) => writeFile(`public/mundo/insignias/${id}.png`, await download(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/badges/${i + 1}.png`))),
  sharp("public/images/dra-cleide-lab-hero.png").resize({ height: 1000 }).webp({ quality: 86 }).toFile("public/mundo/dra-cleide.webp"),
]);
