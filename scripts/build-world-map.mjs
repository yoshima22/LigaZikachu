// Gera o mapa de uma região (imagem em fatias + pontos + caminhos) a partir de dados públicos de mapas no formato GBA.
// Uso: node scripts/build-world-map.mjs kanto|johto|hoenn|arte   ("arte" baixa pessoas, líderes e insígnias)
// Com "caminhos" depois da região, revê só os caminhos que entram na água (map.json); com "imagens", refaz só as imagens.
// Fontes: Kanto = pret/pokefirered, Hoenn = pret/pokeemerald, Johto = evilchinesefood/PKMN-World (mapas feitos por fãs).
// ATENÇÃO: a arte é da Nintendo e dos autores desses projetos, sem licença declarada. Só protótipo interno.
import { inflateSync } from "node:zlib";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import sharp from "sharp";

const GITHUB = "https://raw.githubusercontent.com/", FIRERED = `${GITHUB}pret/pokefirered/master/`;
const SLICES = 4;
// `sea`: de onde vem o mar aberto; `onePalette`: as rotas de Johto usam os mesmos desenhos com quatro paletas, e aqui vale a da cidade inicial.
// `split`: quantos blocos e paletas são do conjunto principal. Posições em quadros, contadas do canto do próprio mapa.
const REGIONS = {
  kanto: {
    src: FIRERED, start: "PALLET_TOWN", sea: "ROUTE19", split: { tiles: 640, palettes: 7 },
    outdoor: /^(Route\d+(_North|_South)?|(Pallet|Lavender)Town|(Viridian|Pewter|Cerulean|Vermilion|Celadon|Fuchsia)City|SaffronCity(_Connection)?|CinnabarIsland|IndigoPlateau_Exterior)$/,
    ids: { SAFFRON_CITY_CONNECTION: "saffron-city", INDIGO_PLATEAU_EXTERIOR: "indigo-plateau", ROUTE21_NORTH: "route-21" }, merge: { ROUTE21_SOUTH: "ROUTE21_NORTH" },
    cities: { PALLET_TOWN: "Pallet Town", VIRIDIAN_CITY: "Viridian City", PEWTER_CITY: "Pewter City", CERULEAN_CITY: "Cerulean City", VERMILION_CITY: "Vermilion City", LAVENDER_TOWN: "Lavender Town", CELADON_CITY: "Celadon City", SAFFRON_CITY_CONNECTION: "Saffron City", FUCHSIA_CITY: "Fuchsia City", CINNABAR_ISLAND: "Cinnabar Island", INDIGO_PLATEAU_EXTERIOR: "Indigo Plateau" },
    spots: { ROUTE2: ["FOREST_SOUTH", 3], ROUTE4: ["ROUTE4_POKEMON_CENTER", 2], ROUTE10: ["ROUTE10_POKEMON_CENTER", 2], ROUTE23: ["VICTORY_ROAD_1F", 12], ROUTE21_NORTH: [12, 48], ROUTE20: [98, 10] },
    specials: [
      ["VIRIDIAN_FOREST", "Viridian Forest", ["ROUTE2", "FOREST_SOUTH", 0], ["ROUTE2", "FOREST_NORTH", 0]], ["MT_MOON", "Mt. Moon", ["ROUTE4", "MT_MOON_1F", -1], ["ROUTE4", "MT_MOON_B1F", -1]],
      ["ROCK_TUNNEL", "Rock Tunnel", ["ROUTE10", 8, 58]], ["POWER_PLANT", "Power Plant", ["ROUTE10", "POWER_PLANT", 1]], ["DIGLETTS_CAVE", "Diglett's Cave", ["ROUTE11", "DIGLETTS_CAVE", 1]],
      ["SEAFOAM_ISLANDS", "Seafoam Islands", ["ROUTE20", "SEAFOAM", 1]], ["VICTORY_ROAD", "Victory Road", ["ROUTE23", "VICTORY_ROAD_1F", -4], ["ROUTE23", "VICTORY_ROAD_2F", -4]],
    ],
    through: [["ROUTE2", "PEWTER_CITY", "VIRIDIAN_FOREST"], ["ROUTE4", "CERULEAN_CITY", "MT_MOON"], ["ROUTE10", "LAVENDER_TOWN", "ROCK_TUNNEL"], ["ROUTE23", "INDIGO_PLATEAU_EXTERIOR", "VICTORY_ROAD"]],
    extra: [["ROUTE10", "POWER_PLANT"], ["ROUTE20", "SEAFOAM_ISLANDS"], ["ROUTE11", "DIGLETTS_CAVE"]],
    tunnels: [["DIGLETTS_CAVE", "ROUTE2"], ["ROUTE10", "ROCK_TUNNEL"], ["ROUTE5", "ROUTE6"], ["ROUTE7", "ROUTE8"]], // os dois últimos contornam Saffron por baixo da terra
  },
  johto: {
    src: `${GITHUB}evilchinesefood/PKMN-World/master/`, start: "NEW_BARK_TOWN", onePalette: true, sea: "ROUTE40", split: { tiles: 640, palettes: 7 },
    outdoor: /^(NewBarkTown|(Cherrygrove|Violet|Goldenrod|Ecruteak|Olivine|Cianwood|Blackthorn)City|AzaleaTown|Mahoganytown|LakeOfRage|MtSilver_Outside|RuinsOfAlph_Outside|OlivineCity_PortOutside|Route(2[6-9]|3\d|4[0-6])(North)?)$/,
    ids: { MAHOGANYTOWN: "mahogany-town", MT_SILVER_OUTSIDE: "mt-silver", RUINS_OF_ALPH_OUTSIDE: "ruins-of-alph" }, merge: { ROUTE26NORTH: "ROUTE26", OLIVINE_CITY_PORT_OUTSIDE: "OLIVINE_CITY" },
    cities: { NEW_BARK_TOWN: "New Bark Town", CHERRYGROVE_CITY: "Cherrygrove City", VIOLET_CITY: "Violet City", AZALEA_TOWN: "Azalea Town", GOLDENROD_CITY: "Goldenrod City", ECRUTEAK_CITY: "Ecruteak City", OLIVINE_CITY: "Olivine City", CIANWOOD_CITY: "Cianwood City", MAHOGANYTOWN: "Mahogany Town", BLACKTHORN_CITY: "Blackthorn City" },
    places: { LAKE_OF_RAGE: "Lake of Rage", MT_SILVER_OUTSIDE: "Mt. Silver", RUINS_OF_ALPH_OUTSIDE: "Ruins of Alph" },
    spots: { ROUTE32: ["POKEMON_CENTER", 2], MT_SILVER_OUTSIDE: ["POKEMON_CENTER", 2], LAKE_OF_RAGE: [32, 36], RUINS_OF_ALPH_OUTSIDE: [25, 23], ROUTE41: [40, 42] },
    specials: [
      ["DARK_CAVE", "Dark Cave", ["ROUTE31", "DARK_CAVE", 1]], ["UNION_CAVE", "Union Cave", ["ROUTE32", "UNION_CAVE", 2], ["ROUTE33", "UNION_CAVE", 1]], ["SLOWPOKE_WELL", "Slowpoke Well", ["AZALEA_TOWN", "SLOWPOKE_WELL", 1]],
      ["ILEX_FOREST", "Ilex Forest", ["AZALEA_TOWN", "ILEX_FOREST", 6], ["ROUTE34", "ILEX_FOREST", 6]], ["NATIONAL_PARK", "National Park", ["ROUTE35", "NATIONAL_PARK", 0], ["ROUTE36", "NATIONAL_PARK", 0]],
      ["BURNED_TOWER", "Burned Tower", ["ECRUTEAK_CITY", "BURNED_TOWER", 1]], ["WHIRL_ISLANDS", "Whirl Islands", ["ROUTE41", "WHIRL_ISLANDS", 1]], ["MT_MORTAR", "Mt. Mortar", ["ROUTE42", 40, 12]],
      ["ICE_PATH", "Ice Path", ["ROUTE44", "ICE_PATH", 1]], ["TOHJO_FALLS", "Tohjo Falls", ["ROUTE27", "TOHJO_FALLS", 1]],
    ],
    through: [["ROUTE32", "ROUTE33", "UNION_CAVE"], ["AZALEA_TOWN", "ROUTE34", "ILEX_FOREST"], ["ROUTE35", "ROUTE36", "NATIONAL_PARK"], ["ROUTE44", "BLACKTHORN_CITY", "ICE_PATH"]],
    extra: [["ROUTE31", "DARK_CAVE"], ["AZALEA_TOWN", "SLOWPOKE_WELL"], ["ECRUTEAK_CITY", "BURNED_TOWER"], ["ROUTE41", "WHIRL_ISLANDS"], ["ROUTE42", "MT_MORTAR"], ["ROUTE27", "TOHJO_FALLS"]],
    tunnels: [["DARK_CAVE", "ROUTE45"], ["UNION_CAVE", "ROUTE33"], ["ROUTE36", "RUINS_OF_ALPH_OUTSIDE"]], // o último é um portão
  },
  hoenn: {
    src: `${GITHUB}pret/pokeemerald/master/`, start: "LITTLEROOT_TOWN", sea: "ROUTE105", islands: ["DEWFORD_TOWN"], split: { tiles: 512, palettes: 6 },
    outdoor: /^(Route1[0-3]\d|(Littleroot|Oldale|Dewford|Lavaridge|Fallarbor|Verdanturf|Pacifidlog)Town|(Petalburg|Slateport|Mauville|Rustboro|Fortree|Lilycove|Mossdeep|Sootopolis|EverGrande)City)$/,
    ids: {}, merge: {}, inset: { SOOTOPOLIS_CITY: ["ROUTE126", 10, 10] }, // a cidade fica dentro da cratera da Rota 126
    cities: { LITTLEROOT_TOWN: "Littleroot Town", OLDALE_TOWN: "Oldale Town", PETALBURG_CITY: "Petalburg City", RUSTBORO_CITY: "Rustboro City", DEWFORD_TOWN: "Dewford Town", SLATEPORT_CITY: "Slateport City", MAUVILLE_CITY: "Mauville City", VERDANTURF_TOWN: "Verdanturf Town", FALLARBOR_TOWN: "Fallarbor Town", LAVARIDGE_TOWN: "Lavaridge Town", FORTREE_CITY: "Fortree City", LILYCOVE_CITY: "Lilycove City", MOSSDEEP_CITY: "Mossdeep City", SOOTOPOLIS_CITY: "Sootopolis City", PACIFIDLOG_TOWN: "Pacifidlog Town", EVER_GRANDE_CITY: "Ever Grande City" },
    spots: { ROUTE104: ["MR_BRINEYS_HOUSE", 2], ROUTE126: [40, 5], ROUTE122: [20, 33] },
    specials: [
      ["PETALBURG_WOODS", "Petalburg Woods", ["ROUTE104", 28, 37]], ["RUSTURF_TUNNEL", "Rusturf Tunnel", ["ROUTE116", "RUSTURF_TUNNEL", 1]], ["GRANITE_CAVE", "Granite Cave", ["ROUTE106", "GRANITE_CAVE", 1]],
      ["ABANDONED_SHIP", "Navio abandonado", ["ROUTE108", "ABANDONED_SHIP", 1]], ["NEW_MAUVILLE", "New Mauville", ["ROUTE110", "NEW_MAUVILLE", 1]], ["FIERY_PATH", "Fiery Path", ["ROUTE112", "FIERY_PATH", 1]], ["MT_CHIMNEY", "Mt. Chimney", ["ROUTE112", 17, 18]],
      ["DESERT_RUINS", "Deserto", ["ROUTE111", 20, 62]], ["METEOR_FALLS", "Meteor Falls", ["ROUTE114", "METEOR_FALLS", 1], ["ROUTE115", "METEOR_FALLS", 1]], ["WEATHER_INSTITUTE", "Instituto do Clima", ["ROUTE119", "WEATHER_INSTITUTE", 1]],
      ["SAFARI_ZONE", "Zona Safari de Hoenn", ["ROUTE121", "SAFARI_ZONE", 1]], ["MT_PYRE", "Mt. Pyre", ["ROUTE122", "MT_PYRE", -4]], ["SHOAL_CAVE", "Shoal Cave", ["ROUTE125", "SHOAL_CAVE", 1]], ["SKY_PILLAR", "Sky Pillar", ["ROUTE131", "SKY_PILLAR", 1]],
      ["VICTORY_ROAD_HOENN", "Victory Road de Hoenn", ["EVER_GRANDE_CITY", "VICTORY_ROAD", 1]], ["HOENN_LEAGUE", "Liga de Hoenn", ["EVER_GRANDE_CITY", "POKEMON_LEAGUE", 2]],
    ],
    through: [["ROUTE104", "RUSTBORO_CITY", "PETALBURG_WOODS"], ["ROUTE116", "VERDANTURF_TOWN", "RUSTURF_TUNNEL"], ["ROUTE114", "ROUTE115", "METEOR_FALLS"]],
    extra: [["ROUTE106", "GRANITE_CAVE"], ["ROUTE108", "ABANDONED_SHIP"], ["ROUTE110", "NEW_MAUVILLE"], ["ROUTE112", "FIERY_PATH"], ["ROUTE112", "MT_CHIMNEY"], ["ROUTE111", "DESERT_RUINS"], ["ROUTE119", "WEATHER_INSTITUTE"], ["ROUTE121", "SAFARI_ZONE"], ["ROUTE122", "MT_PYRE"], ["ROUTE125", "SHOAL_CAVE"], ["ROUTE131", "SKY_PILLAR"], ["ROUTE126", "SOOTOPOLIS_CITY"], ["EVER_GRANDE_CITY", "VICTORY_ROAD_HOENN"], ["VICTORY_ROAD_HOENN", "HOENN_LEAGUE"]],
    tunnels: [],
  },
};
const ONLY_PATHS = process.argv[3] === "caminhos", ONLY_IMAGES = process.argv[3] === "imagens", WHAT = process.argv[2], REGION = REGIONS[WHAT];
if (WHAT !== "arte") assert(REGION, "Diga a região: kanto, johto, hoenn ou arte");
const OUT = `public/mundo/${WHAT}`;

let free = 16;
const queue = [];
async function get(path, src = REGION?.src ?? FIRERED) {
  if (free) free--; else await new Promise((go) => queue.push(go));
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetch(src + path, { signal: AbortSignal.timeout(20_000) });
        if (!response.ok) throw new Error(`${response.status} ${path}`);
        return Buffer.from(await response.arrayBuffer());
      } catch (error) { if (attempt === 3) throw error; }
    }
  } finally { const next = queue.shift(); if (next) next(); else free++; }
}
const text = async (path, src) => (await get(path, src)).toString("utf8");
const json = async (path, src) => JSON.parse(await text(path, src));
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

if (REGION) await region(); else await art();

async function region() {
// ---------- tilesets
/** Abre um dos projetos: devolve quem monta um mapa com blocos e desenhos. */
async function open(src, split) {
  const [headers, graphicsH, metatilesH, { layouts }] = await Promise.all([
    text("src/data/tilesets/headers.h", src), text("src/data/tilesets/graphics.h", src), text("src/data/tilesets/metatiles.h", src),
    json("data/layouts/layouts.json", src),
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
        tiles: pngIndices(await get(`${dirOf(graphicsH, symbol("tiles"))}/tiles.png`, src)),
        metatiles: words(await get(`${dirOf(metatilesH, body.match(/TILESET_METATILES\((\w+)/)?.[1] ?? symbol("metatiles"))}/metatiles.bin`, src)),
        palettes: await Promise.all(Array.from({ length: 13 }, async (_, i) => (await text(`${palettes}/palettes/${String(i).padStart(2, "0")}.pal`, src)).trim().split(/\r?\n/).slice(3).map((line) => line.split(" ").map(Number)))),
      };
    })());
    return tilesets.get(name);
  }
  return async (name) => {
    const map = await json(`data/maps/${name}/map.json`, src), layout = layouts.find((item) => item.id === map.layout);
    const [blocks, border, primary, secondary] = await Promise.all([get(layout.blockdata_filepath, src).then(words), get(layout.border_filepath, src).then(words), tileset(layout.primary_tileset), tileset(layout.secondary_tileset)]);
    return { ...map, split, w: layout.width, h: layout.height, blocks, border, primary, secondary };
  };
}

// ---------- mapas, encaixados pelas conexões
const [load, groups] = await Promise.all([open(REGION.src, REGION.split), json("data/maps/map_groups.json")]);
const maps = {};
await Promise.all([...new Set(groups.group_order.flatMap((key) => groups[key]))].filter((name) => REGION.outdoor.test(name)).map(load)).then((list) => { for (const map of list.sort((a, b) => a.id.localeCompare(b.id))) maps[map.id.slice(4)] = map; }); // ordem fixa
if (REGION.onePalette) for (const map of Object.values(maps)) map.primary = { ...map.primary, palettes: maps[REGION.start].primary.palettes };
const links = (id) => (maps[id].connections ?? []).map((item) => ({ ...item, map: item.map.slice(4) })).filter((item) => item.map in maps || item.map === "SAFFRON_CITY" || item.map === "SAFFRON_CITY_CONNECTION");
const INNER = [10, 7]; // canto do Saffron de fora dentro do de dentro (os blocos batem 100% nesse ponto)
if (WHAT === "kanto") {
  // Saffron tem dois mapas: o de fora (usado aqui) e o de dentro, maior, que é onde estão as portas.
  const inner = maps.SAFFRON_CITY, city = maps.SAFFRON_CITY_CONNECTION;
  assert.deepEqual(links("SAFFRON_CITY"), links("SAFFRON_CITY_CONNECTION")); // mesma origem nos dois
  for (const y of [0, 20, city.h - 1]) for (const x of [0, 20, city.w - 1]) assert.equal(inner.blocks[(y + INNER[1]) * inner.w + x + INNER[0]] & 0x3ff, city.blocks[y * city.w + x] & 0x3ff);
  city.warp_events = inner.warp_events.map((warp) => ({ ...warp, x: warp.x - INNER[0], y: warp.y - INNER[1] }));
  // A volta da Rota 6 para Saffron está desalinhada nos dados originais (um portão esconde isso no jogo).
  maps.ROUTE6.connections.find((item) => item.direction === "up").offset = -12;
  delete maps.SAFFRON_CITY;
}

const at = { [REGION.start]: [0, 0] };
{
  const pending = [REGION.start];
  while (pending.length) {
    const from = pending.shift(), [x, y] = at[from];
    for (const { map: to, direction, offset } of links(from)) {
      const spot = { up: [x + offset, y - maps[to]?.h], down: [x + offset, y + maps[from].h], left: [x - maps[to]?.w, y + offset], right: [x + maps[from].w, y + offset] }[direction];
      // Em Johto e Hoenn alguns encaixes divergem poucos quadros entre os dois lados (portões escondem isso no jogo): vale o primeiro.
      if (at[to]) assert(WHAT !== "kanto" || String(at[to]) === String(spot), `${from} -> ${to} não encaixa`);
      else { at[to] = spot; pending.push(to); }
    }
  }
}
for (const [id, [host, x, y]] of Object.entries(REGION.inset ?? {})) at[id] = [at[host][0] + x, at[host][1] + y];
assert.equal(Object.keys(at).length, Object.keys(maps).length, "sobrou mapa solto");
const MARGIN = 8;
const minX = Math.min(...Object.values(at).map(([x]) => x)) - MARGIN, minY = Math.min(...Object.values(at).map(([, y]) => y)) - MARGIN;
for (const id in at) { maps[id].x = at[id][0] - minX; maps[id].y = at[id][1] - minY; }
const even = (value) => Math.ceil(value / SLICES) * SLICES;
const W = even(Math.max(...Object.values(maps).map((map) => map.x + map.w)) + MARGIN), H = even(Math.max(...Object.values(maps).map((map) => map.y + map.h)) + MARGIN);

const owner = new Array(W * H).fill(null), solid = new Uint8Array(W * H).fill(2), water = new Uint8Array(W * H);
const layers = Object.entries(maps).sort(([a], [b]) => Number(a in (REGION.inset ?? {})) - Number(b in (REGION.inset ?? {})) || Number(a in REGION.cities) - Number(b in REGION.cities) || a.localeCompare(b));
// Cidade dentro de outro mapa: só a parte oval aparece, para não virar um quadrado no meio do mar.
const oval = (map, x, y) => Math.abs((x + 0.5) / map.w * 2 - 1) ** 2.4 + Math.abs((y + 0.5) / map.h * 2 - 1) ** 2.4 <= 1;
for (const [id, map] of layers) for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
  if (id in (REGION.inset ?? {}) && !oval(map, x, y)) continue;
  const cell = (map.y + y) * W + map.x + x, block = map.blocks[y * map.w + x];
  owner[cell] = id; solid[cell] = (block >> 10) & 3 ? 1 : 0; water[cell] = Number(block >> 12 === 1);
}

// ---------- o que fica entre os mapas
// Nada é inventado: em volta de cada mapa aparece a borda que o próprio jogo repete ali, e dali em diante há nuvens.
// Onde a borda não continua o desenho do mapa (penhasco, prédio, rio), a nuvem já cobre o corte. O mar aberto segue mar.
const painted = new Map();
const colorOf = (map, id) => { // cor média do bloco já montado (a camada de cima cobre a de baixo)
  const key = `${map.id}:${id}`;
  if (painted.has(key)) return painted.get(key);
  const { tiles: T, palettes: P } = map.split, set = id < T ? map.primary : map.secondary, shown = [];
  for (let part = 0; part < 8; part++) {
    const entry = set.metatiles[(id < T ? id : id - T) * 8 + part], tile = entry & 1023, palette = entry >> 12;
    const sheet = (tile < T ? map.primary : map.secondary).tiles, index = tile < T ? tile : tile - T, columns = sheet.width / 8;
    for (let i = 0; i < 64; i++) { const color = sheet.pixels[(Math.floor(index / columns) * 8 + (i >> 3)) * sheet.width + (index % columns) * 8 + (i & 7)]; if (color) shown[(part & 3) * 64 + i] = (palette < P ? map.primary : map.secondary).palettes[palette][color]; }
  }
  const color = shown.reduce((sum, item) => sum.map((value, k) => value + item[k] / 256), [0, 0, 0]);
  painted.set(key, color);
  return color;
};
const isWater = (map, id) => { const [r, g, b] = colorOf(map, id); return b > 110 && b > r + 45 && b > g + 18; };
const isTree = ([r, g, b]) => g > r - 8 && b < g * 0.7 && r + g + b < 500;
const blockAt = (cell) => { const map = maps[owner[cell]]; return [map, map.blocks[(((cell / W) | 0) - map.y) * map.w + (cell % W) - map.x] & 1023]; };
const borderAt = (map, cell) => map.border[((((cell / W) | 0) - map.y) % 2 + 2) % 2 * 2 + ((cell % W - map.x) % 2 + 2) % 2] & 1023;
const around = (cell, size = 1) => { const x = cell % W, y = (cell / W) | 0, list = []; for (let v = Math.max(0, y - size); v <= Math.min(H - 1, y + size); v++) for (let u = Math.max(0, x - size); u <= Math.min(W - 1, x + size); u++) if (u !== x || v !== y) list.push(v * W + u); return list; };
/** Para cada quadro, a semente mais próxima e a distância até ela. */
function nearest(seeds) {
  const from = new Int32Array(W * H).fill(-1), far = new Float64Array(W * H).fill(Infinity), line = [...seeds];
  for (const cell of line) { from[cell] = cell; far[cell] = 0; }
  for (const cell of line) for (const next of around(cell)) { const seed = from[cell], size = Math.hypot(next % W - seed % W, ((next / W) | 0) - ((seed / W) | 0)); if (size < far[next] - 1e-6) { far[next] = size; from[next] = seed; line.push(next); } }
  return { from, far };
}
const all = Array.from({ length: W * H }, (_, cell) => cell), rim = new Set(all.filter((cell) => owner[cell] !== null && around(cell).some((next) => owner[next] === null)));
/** Junta os quadros vizinhos de um conjunto em grupos. */
function groupsOf(cells) { const left = new Set(cells), found = []; for (const seed of left) { left.delete(seed); const run = [seed]; for (const cell of run) for (const next of around(cell)) if (left.delete(next)) run.push(next); found.push(run); } return found; }
const coast = new Set(groupsOf([...rim].filter((cell) => isWater(...blockAt(cell)))).filter((run) => run.length >= 12).flat()); // rio e lagoa não viram mar
// Ilha, ou trecho curto de terra no meio da costa: em volta é mar, e só o corte ganha umas nuvens.
const isle = new Set(groupsOf([...rim].filter((cell) => !coast.has(cell))).flatMap((run) => (run.length < 30 && run.some((cell) => around(cell, 2).some((next) => coast.has(next))) ? run : run.filter((cell) => { const [map] = blockAt(cell); return REGION.islands?.includes(owner[cell]) || isWater(map, borderAt(map, cell)); }))));
const { from: closest, far: away } = nearest(rim), voids = all.filter((cell) => owner[cell] === null), ocean = new Set(voids.filter((cell) => coast.has(closest[cell]) || isle.has(closest[cell])));
for (const run of groupsOf(ocean)) if (run.length < 400 || !run.some((cell) => coast.has(closest[cell]))) for (const cell of run) ocean.delete(cell);
/** A borda do jogo continua o desenho deste quadro? */
const follows = (cell) => { const [map, id] = blockAt(cell), back = borderAt(map, cell), a = colorOf(map, id), b = colorOf(map, back); return id === back || (isTree(a) && isTree(b)); };
const torn = new Set([...rim].filter((cell) => !coast.has(cell) && !follows(cell)));
const ragged = nearest(torn).far, land = nearest(voids.filter((cell) => !ocean.has(cell)));
const offshore = nearest(ocean).far;
const cover = Float32Array.from(all, (cell) => { // acima de zero há nuvem
  const mine = owner[cell] !== null, seed = !mine && !ocean.has(cell) ? cell : land.from[cell], start = seed < 0 ? 0 : ragged[closest[seed]] < 3 ? -0.2 : 3.5;
  const bank = seed < 0 ? -99 : seed === cell ? Math.min(away[cell] - start, offshore[cell] - 2) : -land.far[cell] - (mine ? Math.max(0, start) : 0);
  return Math.max(bank, mine ? 0.3 - ragged[cell] : 3.4 - ragged[cell]);
});
const hash = (x, y, seed) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
const inside = (value, size) => Math.min(size - 1, Math.max(0, value));
/** Altura dos gomos da nuvem num ponto, de 0 a 1: o mais alto entre os gomos vizinhos. */
const puff = (x, y, size, seed) => { const gx = Math.floor(x / size), gy = Math.floor(y / size); let top = 0; for (let v = gy - 1; v <= gy + 1; v++) for (let u = gx - 1; u <= gx + 1; u++) top = Math.max(top, 1 - Math.hypot(x / size - u - hash(u, v, seed), y / size - v - hash(u, v, seed + 1)) / (0.75 + hash(u, v, seed + 2) * 0.5)); return top; };
const soft = (x, y, size, seed) => { const gx = x / size, gy = y / size, x0 = Math.floor(gx), y0 = Math.floor(gy), ease = (t) => t * t * (3 - 2 * t), u = ease(gx - x0), v = ease(gy - y0); return (hash(x0, y0, seed) * (1 - u) + hash(x0 + 1, y0, seed) * u) * (1 - v) + (hash(x0, y0 + 1, seed) * (1 - u) + hash(x0 + 1, y0 + 1, seed) * u) * v; };
const DOT = 4, CLOUDW = W * 16 / DOT, CLOUDH = H * 16 / DOT, CLOUD = [[192, 208, 230], [200, 215, 234], [208, 222, 239], [226, 235, 247]];
/** Tom da nuvem em cada ponto de 4 pixels: 0 é céu aberto. */
const clouds = new Uint8Array(CLOUDW * CLOUDH);
for (let y = 0; y < CLOUDH && !ONLY_PATHS; y++) for (let x = 0; x < CLOUDW; x++) {
  const tx = x * DOT / 16, ty = y * DOT / 16, gx = tx - 0.5, gy = ty - 0.5, x0 = Math.floor(gx), y0 = Math.floor(gy), u = gx - x0, v = gy - y0, at = (dx, dy) => cover[inside(y0 + dy, H) * W + inside(x0 + dx, W)];
  const base = (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  if (base < -7) continue;
  // Perto dos mapas a beirada é recortada por gomos grandes e pequenos; por cima do desenho ela só avança um pouco.
  const small = puff(tx, ty, 3, 1), big = puff(tx, ty, 8, 11), on = owner[inside(Math.floor(ty), H) * W + inside(Math.floor(tx), W)] !== null;
  const height = base + (small - 0.5) * 2 + (big - 0.5) * (on ? 3 : 6);
  if (height > 0) clouds[y * CLOUDW + x] = height < 0.4 ? 2 : height < 1.2 ? 4 : 1 + Math.min(3, Math.floor(1.1 + (soft(tx, ty, 26, 31) + soft(tx, ty, 9, 41) * 0.5) * 1.7)); // beirada clara, miolo com sombras largas
}

// Encosta em volta da cidade: cada bloco da beira copia o da cratera original com os mesmos lados na água.
const stamps = new Map();
for (const [id, [host]] of Object.entries(REGION.inset ?? {})) {
  const city = maps[id], base = maps[host], known = {}, sides = (inner) => [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dy]) => Number(!inner(dx, dy))).join("");
  const land = (x, y) => !isWater(base, base.blocks[y * base.w + x] & 1023);
  for (let y = 32; y < 63; y++) for (let x = 24; x < 62; x++) if (land(x, y)) { const key = sides((dx, dy) => land(x + dx, y + dy)), block = base.blocks[y * base.w + x] & 1023; (known[key] ??= {})[block] = (known[key][block] ?? 0) + 1; }
  for (let y = 0; y < city.h; y++) for (let x = 0; x < city.w; x++) { if (!oval(city, x, y)) continue; const key = sides((dx, dy) => oval(city, x + dx, y + dy)), best = key !== "0000" && Object.entries(known[key] ?? {}).sort((a, b) => b[1] - a[1])[0]; if (best) stamps.set((city.y + y) * W + city.x + x, [base, Number(best[0])]); }
}
const DEEP = maps[REGION.sea];
const image = Buffer.alloc(W * H * 256 * 3);
for (let cell = 0; cell < W * H && !ONLY_PATHS; cell++) {
  const px = cell % W, py = (cell / W) | 0, own = maps[owner[cell]];
  const near = own ?? (ocean.has(cell) || (offshore[cell] < 8 && away[cell] > 5) ? DEEP : maps[owner[closest[cell]]]);
  const [map, id] = stamps.get(cell) ?? (own ? blockAt(cell) : [near, borderAt(near, cell)]);
  const { tiles: T, palettes: P } = map.split, set = id < T ? map.primary : map.secondary, base = (id < T ? id : id - T) * 8;
  for (let part = 0; part < 8; part++) {
    const entry = set.metatiles[base + part] ?? 0, tile = entry & 1023, palette = entry >> 12;
    const sheet = (tile < T ? map.primary : map.secondary).tiles, index = tile < T ? tile : tile - T;
    const colors = (palette < P ? map.primary : map.secondary).palettes[palette];
    const columns = sheet.width / 8, tx = (index % columns) * 8, ty = Math.floor(index / columns) * 8;
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
      const color = sheet.pixels[(ty + (entry & 2048 ? 7 - v : v)) * sheet.width + tx + (entry & 1024 ? 7 - u : u)] ?? 0;
      if (!color && part) continue;
      const to = ((py * 16 + ((part >> 1) & 1) * 8 + v) * W * 16 + px * 16 + (part & 1) * 8 + u) * 3;
      if (!color) { image[to] = image[to + 1] = image[to + 2] = 0; continue; }
      const ink = colors?.[color] ?? [255, 0, 255];
      image.set(ink, to);
    }
  }
}
for (let y = 0; y < CLOUDH && !ONLY_PATHS; y++) for (let x = 0; x < CLOUDW; x++) {
  const tone = clouds[y * CLOUDW + x], shadow = !tone && y > 2 && clouds[(y - 3) * CLOUDW + x];
  if (!tone && !shadow) continue;
  for (let v = 0; v < DOT; v++) for (let u = 0; u < DOT; u++) { const to = ((y * DOT + v) * W * 16 + x * DOT + u) * 3; for (let k = 0; k < 3; k++) image[to + k] = tone ? CLOUD[tone - 1][k] : image[to + k] * 0.72; }
}

// ---------- pontos
const warp = (id, target, dy = 1) => { const found = maps[id].warp_events.filter((item) => item.dest_map.includes(target)); assert(found.length, `${id} sem ${target}`); return [found[0].x + maps[id].x, found[0].y + maps[id].y + dy]; };
/** [mapa, porta, deslocamento] ou [mapa, x, y]. */
const place = ([id, x, y]) => (typeof x === "string" ? warp(id, x, y) : [maps[id].x + x, maps[id].y + y]);
const { cities: CITIES, places: PLACES = {}, merge: MERGE } = REGION, mainOf = (id) => MERGE[id] ?? id;
const idOf = (id) => REGION.ids[id] ?? id.toLowerCase().replace(/_/g, "-").replace(/^route(\d)/, "route-$1");

const cost = (cell, allowed) => (!allowed.has(mainOf(owner[cell])) || solid[cell] === 2 ? Infinity : solid[cell] ? 14 : water[cell] ? wetCost : 1);
let wetCost = 1.5;
/** Caminho mais barato entre dois quadros; parede é cara, mas passa (portões e cavernas ficam no meio da rota). */
function walk(from, to, ids) {
  const start = from[1] * W + from[0], goal = to[1] * W + to[0], allowed = new Set([...ids, mainOf(owner[start]), mainOf(owner[goal])]);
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
  assert(done.has(goal), `sem caminho de ${from} (${owner[start]}) até ${to} (${owner[goal]}) por ${ids}`);
  const path = [goal];
  while (path[0] !== start) path.unshift(previous.get(path[0]));
  const corners = path.filter((cell, i) => !i || i === path.length - 1 || cell - path[i - 1] !== path[i + 1] - cell);
  return { tiles: path.length - 1, path: corners.map((cell) => [cell % W, (cell / W) | 0]) };
}
/** Trechos do caminho dentro da água, em quadros desde o começo. Poça de um ou dois quadros não conta. */
function wetIn(path, least = 3) {
  const cells = path.slice(1).flatMap(([x, y], i) => { const [a, b] = path[i], size = Math.abs(x - a) + Math.abs(y - b); return Array.from({ length: size }, (_, k) => (b + Math.sign(y - b) * (k + 1)) * W + a + Math.sign(x - a) * (k + 1)); });
  const runs = [];
  cells.forEach((cell, i) => { const last = runs[runs.length - 1]; if (!water[cell] || solid[cell]) return; if (last && i + 1 - last[1] <= 3) last[1] = i + 1; else runs.push([i, i + 1]); });
  return runs.filter(([start, end]) => end - start >= least);
}
/** Caminho entre dois pontos. Se ele entra na água e há uma volta toda por terra, vale a volta; senão fica o caminho, com a parte molhada em `water`. */
function road(from, to, ids, found = walk(from, to, ids)) {
  const wet = wetIn(found.path);
  if (!wet.length) return found;
  wetCost = 8;
  const dry = walk(from, to, ids);
  wetCost = 1.5;
  return wetIn(dry.path, 1).length ? { ...found, water: wet } : dry;
}

const doorOf = (id) => ["POKEMON_CENTER", "POKECENTER", "PLAYERS_HOUSE", "BRENDANS_HOUSE"].map((name) => maps[id].warp_events.find((item) => item.dest_map.includes(name))).filter(Boolean).map((item) => [item.x + maps[id].x, Math.min(item.y + 2, maps[id].h - 1) + maps[id].y])[0];
/** Mapas vizinhos às vezes se sobrepõem: leva o ponto ao quadro livre mais próximo que é mesmo deste mapa. */
const snap = (id, x, y) => {
    if (owner[y * W + x] === id) return [x, y];
    const map = maps[id], free = [];
    for (let v = map.y; v < map.y + map.h; v++) for (let u = map.x; u < map.x + map.w; u++) if (owner[v * W + u] === id && !solid[v * W + u]) free.push([u, v]);
    return free.reduce((best, item) => (Math.abs(item[0] - x) + Math.abs(item[1] - y) < Math.abs(best[0] - x) + Math.abs(best[1] - y) ? item : best));
};
const nodes = {};
for (const id of Object.keys(maps)) {
  if (MERGE[id]) continue;
  let spot = CITIES[id] ? doorOf(id) : REGION.spots[id] && place([id, ...REGION.spots[id]]);
  if (!spot) { // meio do caminho entre as duas primeiras saídas da rota
    const map = maps[id], exits = links(id).map(({ direction, map: other }) => {
      const o = maps[other], x0 = Math.max(map.x, o.x), x1 = Math.min(map.x + map.w, o.x + o.w), y0 = Math.max(map.y, o.y), y1 = Math.min(map.y + map.h, o.y + o.h);
      const cells = direction === "up" || direction === "down" ? Array.from({ length: x1 - x0 }, (_, i) => [x0 + i, direction === "up" ? map.y : map.y + map.h - 1]) : Array.from({ length: y1 - y0 }, (_, i) => [direction === "left" ? map.x : map.x + map.w - 1, y0 + i]);
      const open = cells.filter(([x, y]) => !solid[y * W + x]);
      return (open.length ? open : cells)[Math.floor((open.length || cells.length) / 2)];
    });
    const center = [map.x + (map.w >> 1), map.y + (map.h >> 1)];
    const [from, to] = [exits[0], exits[1] ?? center].map(([x, y]) => snap(id, x, y)), { path, tiles } = walk(from, to, [id]);
    let left = tiles >> 1;
    spot = path[0];
    for (let i = 1; i < path.length && left > 0; i++) { const [dx, dy] = [path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]], size = Math.min(left, Math.abs(dx + dy)); spot = [path[i - 1][0] + Math.sign(dx) * size, path[i - 1][1] + Math.sign(dy) * size]; left -= size; }
  }
  nodes[id] = { id: idOf(id), name: CITIES[id] ?? PLACES[id] ?? `Rota ${id.match(/\d+/)[0]}`, type: CITIES[id] ? "city" : PLACES[id] ? "special" : "route", spot };
}
for (const [id, name, first, second = first] of REGION.specials) { const [a, b] = [place(first), place(second)]; nodes[id] = { id: idOf(id), name, type: "special", spot: [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)] }; }

// ---------- ligações
const FILE = `src/world-data/${WHAT}/map.json`, old = ONLY_PATHS ? JSON.parse(await readFile(FILE, "utf8")) : null;
const edges = [], seen = new Set();
const kept = (a, b) => {
  const same = old?.edges.find((item) => [nodes[a].id, nodes[b].id].sort().join() === [item.a, item.b].sort().join());
  return same && { tiles: same.tiles, path: same.a === nodes[a].id ? same.path : [...same.path].reverse() };
};
const edge = (a, b, regions, tunnel = false) => {
  const key = [a, b].sort().join();
  if (seen.has(key)) return;
  seen.add(key);
  const from = nodes[a].spot, to = nodes[b].spot;
  edges.push({ a: nodes[a].id, b: nodes[b].id, ...(tunnel ? { tunnel, tiles: Math.round(Math.hypot(from[0] - to[0], from[1] - to[1])), path: [from, to] } : road(from, to, regions, kept(a, b))) });
};
for (const [a, b] of REGION.tunnels) edge(a, b, [], true);
// Os mapas de fãs de Johto não marcam toda a água no relevo: ali vale também a cor do bloco.
if (WHAT === "johto") for (let cell = 0; cell < W * H; cell++) { const map = maps[owner[cell]]; if (map && !solid[cell] && isWater(map, map.blocks[(((cell / W) | 0) - map.y) * map.w + (cell % W) - map.x] & 1023)) water[cell] = 1; }
for (const [a, b, middle] of REGION.through) { seen.add([a, b].sort().join()); edge(a, middle, [a, b]); edge(middle, b, [a, b]); }
for (const id of Object.keys(maps)) for (const { map: other } of links(id)) if (mainOf(id) !== mainOf(other)) edge(mainOf(id), mainOf(other), [mainOf(id), mainOf(other)]);
for (const [a, b] of REGION.extra) edge(a, b, [a, b]);

// ---------- saída
await Promise.all([OUT, `src/world-data/${WHAT}`].map((folder) => mkdir(folder, { recursive: true })));
const raw = { raw: { width: W * 16, height: H * 16, channels: 3 } };
const [sw, sh] = [(W * 16) / SLICES, (H * 16) / SLICES];
const files = ONLY_PATHS ? [] : [sharp(image, raw).resize(W * 4, H * 4, { kernel: "lanczos3" }).webp({ quality: 82 }).toFile(`${OUT}/geral.webp`)];
for (let row = 0; row < SLICES && !ONLY_PATHS; row++) for (let column = 0; column < SLICES; column++)
  files.push(sharp(image, raw).extract({ left: column * sw, top: row * sh, width: sw, height: sh }).webp({ lossless: true }).toFile(`${OUT}/${row}-${column}.webp`));
const sizes = await Promise.all(files);
const list = Object.values(nodes).map(({ spot: [x, y], ...node }) => ({ ...node, x, y })).sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
// Canto de cada mapa do jogo, para posicionar prédios e pessoas pelas coordenadas originais.
const origins = Object.fromEntries(Object.entries(maps).filter(([id]) => !MERGE[id]).map(([id, map]) => [idOf(id), id === "SAFFRON_CITY_CONNECTION" ? [map.x - INNER[0], map.y - INNER[1]] : [map.x, map.y]]));
// Mantém a ordem e o sentido do arquivo antigo, para o diff mostrar só o que mudou.
if (old) edges.splice(0, edges.length, ...old.edges.map((item) => {
  const now = edges.find((next) => [next.a, next.b].sort().join() === [item.a, item.b].sort().join());
  if (now.a === item.a) return now;
  const { a, b, water: wet, ...rest } = now;
  return { a: b, b: a, ...rest, path: [...now.path].reverse(), ...(wet && { water: wet.map(([start, end]) => [now.tiles - end, now.tiles - start]).reverse() }) };
}));
if (!ONLY_IMAGES) await writeFile(FILE, JSON.stringify({ width: W, height: H, slices: SLICES, origins, nodes: list, edges }) + "\n");
console.log(`${WHAT}: ${W}x${H} quadros, ${list.length} pontos, ${edges.length} ligações, ${(sizes.reduce((sum, file) => sum + file.size, 0) / 1024 / 1024).toFixed(1)} MB (visão geral ${((sizes[0]?.size ?? 0) / 1024).toFixed(0)} KB)`);
}

async function art() {
// ---------- pessoas, líderes, insígnias e a Dra. Cleide
const LOOKS = "youngster lass bug_catcher hiker policeman man boy little_boy little_girl woman_1 woman_2 woman_3 old_man_1 old_man_2 old_woman fat_man balding_man scientist rocket_m sailor fisher biker rocker beauty camper picnicker poke_maniac black_belt crush_girl swimmer_m_water swimmer_f_water cooltrainer_m cooltrainer_f worker_m nurse clerk prof_oak daisy mom bill mr_fuji captain gentleman blue lance channeler gym_guy".split(" ");
// Moradores que só existem nos outros dois projetos.
const GUESTS = { [REGIONS.hoenn.src]: ["prof_birch", "steven", "wally", "scott"], [REGIONS.johto.src]: ["prof_elm", "kurt", "eusine", "sage", "kimono_girl", "red/red_normal"] };
// Desafiantes de rota que só existem em Hoenn (src/world-data/<região>/life.json).
GUESTS[REGIONS.hoenn.src].push(..."rich_boy tuber_f tuber_m psychic_m hex_maniac ninja_boy pokefan_m pokefan_f running_triathlete_m running_triathlete_f cycling_triathlete_m cycling_triathlete_f reporter_f cameraman team_aqua/aqua_member_m team_aqua/aqua_member_f team_magma/magma_member_m team_magma/magma_member_f".split(" "));
// Ícones: nosso id do item (src/lib/world-map/content.ts) -> nome no PokeAPI.
const ICONS = Object.fromEntries("pokebola:poke-ball grandebola:great-ball ultrabola:ultra-ball masterbola:master-ball redebola:net-ball mergulhobola:dive-ball ninhobola:nest-ball timerbola:timer-ball pocao:potion superpocao:super-potion hiperpocao:hyper-potion pocaomax:max-potion restauradora:full-restore aguafresca:fresh-water limonada:lemonade leite:moomoo-milk reviver:revive revivermax:max-revive orvalho:big-root cinza:sacred-ash antidoto:antidote curaqueimadura:burn-heal curaparalisia:paralyze-heal despertar:awakening descongelante:ice-heal curatotal:full-heal lanche:sitrus-berry marmita:leftovers repelente:repel repelentemax:max-repel corda:escape-rope apito:gb-sounds mel:honey lanterna:light-ball facao:hm01 flauta:poke-flute cha:tea regador:squirt-bottle casaco:heat-rock picareta:hard-stone oculos:go-goggles detector:devon-scope bicicleta:bicycle guia:old-sea-map radar:poke-radar passe:contest-pass mochilao:explorer-kit prancha:mystic-water".split(" ").map((pair) => pair.split(":")));
// Especialidades, materiais por elemento e itens das missões (estes com o nome do PokeAPI, em quests.ts; os "zk-" são desenhados à mão).
Object.assign(ICONS, Object.fromEntries("ervaamarga:energy-root cafe:soda-pop pincel:razor-claw gotas:sea-incense bilhetecais:ss-ticket perfume:rose-incense chaninja:berry-juice pendulo:odd-incense brasacinnabar:flame-orb sinotorre:pure-incense bugalha:oran-berry loteria:amulet-coin incensotorre:luck-incense lentefarol:light-ball remedioantigo:heal-powder docefuria:rage-candy-bar presa:razor-fang granito:smooth-rock faixa:expert-belt bateria:cell-battery ovofonte:lucky-egg lencoseda:pink-scarf pena:swift-wing poeira:comet-shard perola:pearl material-normal:silk-scarf material-fire:charcoal material-water:mystic-water material-grass:miracle-seed material-electric:magnet material-ice:never-melt-ice material-fighting:black-belt material-poison:poison-barb material-ground:soft-sand material-flying:sharp-beak material-psychic:twisted-spoon material-bug:silver-powder material-rock:hard-stone material-ghost:spell-tag material-dragon:dragon-fang material-dark:black-glasses material-steel:metal-coat material-fairy:pixie-plate".split(" ").map((pair) => pair.split(":"))));
for (const [, icon] of (await readFile("src/lib/world-map/quests.ts", "utf8")).matchAll(/(?:chao|loja|pessoa)\("\w+", "[^"]+", "([\w-]+)"/g)) if (!icon.startsWith("zk-")) ICONS[`missao-${icon}`] = icon;
const BALLS = { pokebola: "poke", grandebola: "great", ultrabola: "ultra", masterbola: "master", redebola: "net", mergulhobola: "dive", ninhobola: "nest", timerbola: "timer" };
// A barca e o S.S. Tidal (seagallop.png, ss-tidal.png) não são baixados: ganharam vistas de frente e de costas desenhadas à mão.
const BOATS = { "ss-anne": [FIRERED, "misc/ss_anne"], surf: [FIRERED, "misc/surf_blob"], briney: [REGIONS.hoenn.src, "misc/mr_brineys_boat"] };
const LEADERS = "brock misty surge erika koga sabrina blaine giovanni falkner bugsy whitney morty chuck jasmine pryce clair roxanne brawly wattson flannery norman winona tateliza juan".split(" "); // na ordem das insígnias
const SHOWDOWN = "https://play.pokemonshowdown.com/sprites/trainers/";
await Promise.all(["gente", "lideres", "insignias", "itens", "bolas", "barcos"].map((folder) => mkdir(`public/mundo/${folder}`, { recursive: true })));
const download = async (url, tries = 4) => { const response = await fetch(url, { signal: AbortSignal.timeout(20_000) }); if (response.status === 429 && tries) { await new Promise((done) => setTimeout(done, 3000)); return download(url, tries - 1); } assert(response.ok, `${response.status} ${url}`); return Buffer.from(await response.arrayBuffer()); };
await Promise.all([
  ...[...LOOKS.map((look) => [look, FIRERED]), ...Object.entries(GUESTS).flatMap(([src, looks]) => looks.map((look) => [look, src]))].map(async ([look, src]) => { // só o quadro parado de frente
    const sheet = sharp(await get(`graphics/object_events/pics/people/${look}.png`, src)), { height } = await sheet.metadata();
    const { data, info } = await sheet.extract({ left: 0, top: 0, width: /biker|cycling/.test(look) ? 32 : 16, height }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    // Nos outros projetos a cor de fundo vem pintada: é a do primeiro pixel.
    if (src !== FIRERED && data[3]) { const back = data.readUIntBE(0, 3); for (let i = 0; i < data.length; i += 4) if (data.readUIntBE(i, 3) === back) data[i + 3] = 0; }
    await sharp(data, { raw: info }).png().toFile(`public/mundo/gente/${look.startsWith("team_") ? look.split("/")[1] : look.split("/")[0]}.png`);
  }),
  ...Object.entries(ICONS).map(async ([id, name]) => writeFile(`public/mundo/itens/${id}.png`, await download(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/items/${name}.png`))),
  // Bolas em três quadros (fechada, abrindo, aberta) e barcos, sem a cor de fundo.
  ...[...Object.entries(BALLS).map(([id, name]) => [`bolas/${id}`, REGIONS.hoenn.src, `balls/${name}`]), ...Object.entries(BOATS).map(([id, [src, name]]) => [`barcos/${id}`, src, `object_events/pics/${name}`])].map(async ([to, src, name]) => {
    const { data, info } = await sharp(await get(`graphics/${name}.png`, src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (data[3]) { const back = data.readUIntBE(0, 3); for (let i = 0; i < data.length; i += 4) if (data.readUIntBE(i, 3) === back) data[i + 3] = 0; }
    await sharp(data, { raw: info }).png().toFile(`public/mundo/${to}.png`);
  }),
  // Mesma origem dos líderes da raid de Johto (scripts/upload-johto-leaders.ts).
  ...LEADERS.filter((id) => id !== "tateliza").map(async (id) => writeFile(`public/mundo/lideres/${id}.png`, await download(`${SHOWDOWN}${id === "surge" ? "ltsurge" : id}.png`))),
  Promise.all(["tate", "liza"].map((name) => download(`${SHOWDOWN}${name}.png`))).then(([tate, liza]) => sharp({ create: { width: 124, height: 80, channels: 4, background: "#0000" } }).composite([{ input: tate, left: 0, top: 0 }, { input: liza, left: 44, top: 0 }]).png().toFile("public/mundo/lideres/tateliza.png")),
  ...LEADERS.map(async (id, i) => writeFile(`public/mundo/insignias/${id}.png`, await download(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/badges/${i + 1}.png`))),
  sharp("public/images/dra-cleide-lab-hero.png").resize({ height: 1000 }).webp({ quality: 86 }).toFile("public/mundo/dra-cleide.webp"),
]);
}
