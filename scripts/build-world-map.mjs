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
/** O que se mexe: a partir de qual pedaço (8x8) do conjunto, pasta em anim/ e a ordem dos quadros (src/tileset_anims.c de cada projeto). */
const FRLG_MOVES = [[508, "flower", [0, 1, 2, 3, 4, 3, 2, 1]], [416, "water_current_landwatersedge", [0, 1, 2, 3, 4, 5, 6, 7]], [464, "sandwatersedge", [0, 1, 2, 3, 4, 5, 6, 7]]];
const REGIONS = {
  kanto: {
    src: FIRERED, moving: ["general", ...FRLG_MOVES], start: "PALLET_TOWN", wideTrees: { tip: [14, 15], dark: [[20, 21], [22, 23]], canopy: [[28, 29], [30, 31]], trunk: [[36, 37], [38, 39]] }, molds: { rock: [104, 105, 106, 112, 113, 114, 120, 121, 122], sea: [290, 291, 292, 298, 299, 300, 0, 0, 0, 306, 307, 308], pond: [416, 417, 418, 424, 425, 426, 432, 433, 434] }, sea: "ROUTE19", shallow: 299, lake: 425, forest: "ROUTE1", rock: "ROUTE4", wild: { forest: "14 15 20-23 28-31 36-39", grass: "1 8 9 16 17", rock: "113", cliff: "104-109 112 114 115 117 120-125 131-135 139-142 176-179 186 187", shore: "288-292 296-300 304-308", sea: "283 299", deep: "473", shelf: "464-466 472 474 480-482", sand: "268-270 276-278 284-286 293 294 301 302 506-510 514-518 520-522 524-526 528 529 536 537 258-261 211-213 219-221 227-229 475 476 483 484", pond: "416-436" }, split: { tiles: 640, palettes: 7 },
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
    src: `${GITHUB}evilchinesefood/PKMN-World/master/`, moving: ["johto_general", ...FRLG_MOVES, [416, "sandwatersedge", [0, 1, 2, 3, 4, 5, 6, 7]]], checkMoves: true, wideTrees: { tip: [14, 15], dark: [[20, 21], [18, 19]], canopy: [[28, 29], [30, 31]], trunk: [[34, 35], [34, 35]] }, start: "NEW_BARK_TOWN", onePalette: true, molds: { rock: [104, 105, 106, 112, 113, 114, 120, 121, 122], sea: [290, 291, 292, 298, 299, 300, 0, 0, 0, 306, 307, 308], pond: [421, 422, 423, 416, 417, 418, 464, 465, 466] }, drop: ["ROUTE38"], sea: "ROUTE40", shallow: 299, lake: 417, forest: "ROUTE29", rock: "ROUTE45", wild: { forest: "14 15 18-21 26-31 34 35 24 25 48 49 180 181", grass: "0 1 8-10 16 17 51 95 188 433 434", rock: "113", cliff: "104-109 112 114 115 117 120-125 131-135 139-142 176-179 186 187", shore: "288-292 296-298 300 304-308 43 530 531 545 546 548-550", sea: "283 473 299", deep: "81", sand: "268-270 276-278 284-286 293 294 301 302 258-261 211-213 219-221 227-229 475 476 483 484 513", pond: "416-418 421-423 427 428 435 436 429-432 464-466" }, split: { tiles: 640, palettes: 7 },
    outdoor: /^(NewBarkTown|(Cherrygrove|Violet|Goldenrod|Ecruteak|Olivine|Cianwood|Blackthorn)City|AzaleaTown|Mahoganytown|LakeOfRage|MtSilver_Outside|RuinsOfAlph_Outside|OlivineCity_PortOutside|Route(2[6-9]|3\d|4[0-6])(North)?)$/,
    ids: { MAHOGANYTOWN: "mahogany-town", MT_SILVER_OUTSIDE: "mt-silver", RUINS_OF_ALPH_OUTSIDE: "ruins-of-alph" }, merge: { ROUTE26NORTH: "ROUTE26", OLIVINE_CITY_PORT_OUTSIDE: "OLIVINE_CITY" },
    cities: { NEW_BARK_TOWN: "New Bark Town", CHERRYGROVE_CITY: "Cherrygrove City", VIOLET_CITY: "Violet City", AZALEA_TOWN: "Azalea Town", GOLDENROD_CITY: "Goldenrod City", ECRUTEAK_CITY: "Ecruteak City", OLIVINE_CITY: "Olivine City", CIANWOOD_CITY: "Cianwood City", MAHOGANYTOWN: "Mahogany Town", BLACKTHORN_CITY: "Blackthorn City" },
    places: { LAKE_OF_RAGE: "Lake of Rage", MT_SILVER_OUTSIDE: "Mt. Silver", RUINS_OF_ALPH_OUTSIDE: "Ruins of Alph" },
    spots: { ROUTE33: [27, 23], ROUTE32: ["POKEMON_CENTER", 2], MT_SILVER_OUTSIDE: ["POKEMON_CENTER", 2], LAKE_OF_RAGE: [32, 36], RUINS_OF_ALPH_OUTSIDE: [25, 23], ROUTE41: [40, 42] },
    specials: [
      ["DARK_CAVE", "Dark Cave", ["ROUTE31", "DARK_CAVE", 1]], ["UNION_CAVE", "Union Cave", ["ROUTE32", "UNION_CAVE", 2], ["ROUTE33", "UNION_CAVE", 1]], ["SLOWPOKE_WELL", "Slowpoke Well", ["AZALEA_TOWN", "SLOWPOKE_WELL", 1]],
      ["ILEX_FOREST", "Ilex Forest", ["AZALEA_TOWN", "ILEX_FOREST", 6], ["ROUTE34", "ILEX_FOREST", 6]], ["NATIONAL_PARK", "National Park", ["ROUTE35", "NATIONAL_PARK", 0], ["ROUTE36", "NATIONAL_PARK", 0]],
      ["BURNED_TOWER", "Burned Tower", ["ECRUTEAK_CITY", "BURNED_TOWER", 1]], ["WHIRL_ISLANDS", "Whirl Islands", ["ROUTE41", "WHIRL_ISLANDS", 1]], ["MT_MORTAR", "Mt. Mortar", ["ROUTE42", 40, 12]],
      ["ICE_PATH", "Ice Path", ["ROUTE44", "ICE_PATH", 1]], ["TOHJO_FALLS", "Tohjo Falls", ["ROUTE27", "TOHJO_FALLS", 1]],
    ],
    through: [["ROUTE32", "ROUTE33", "UNION_CAVE"], ["AZALEA_TOWN", "ROUTE34", "ILEX_FOREST"], ["ROUTE35", "ROUTE36", "NATIONAL_PARK"], ["ROUTE44", "BLACKTHORN_CITY", "ICE_PATH"]],
    extra: [["ROUTE31", "DARK_CAVE"], ["AZALEA_TOWN", "SLOWPOKE_WELL"], ["ECRUTEAK_CITY", "BURNED_TOWER"], ["ROUTE41", "WHIRL_ISLANDS"], ["ROUTE42", "MT_MORTAR"], ["ROUTE27", "TOHJO_FALLS"]],
    exits: [["ILEX_FOREST", ["ROUTE34", 27, 37]]], // a mata cobre o portão do lado de Goldenrod: sai-se dela pela beira
    tunnels: [["DARK_CAVE", "ROUTE45"], ["UNION_CAVE", "ROUTE33"], ["ROUTE36", "RUINS_OF_ALPH_OUTSIDE"]], // o último é um portão
  },
  hoenn: {
    src: `${GITHUB}pret/pokeemerald/master/`, start: "LITTLEROOT_TOWN",
    moving: ["general", [508, "flower", [0, 1, 0, 2, 0, 1, 0, 2]], [432, "water", [0, 1, 2, 3, 4, 5, 6, 7]], [464, "sand_water_edge", [0, 1, 2, 3, 4, 5, 6, 0]], [480, "land_water_edge", [0, 1, 2, 3, 0, 1, 2, 3]], [496, "waterfall", [0, 1, 2, 3, 0, 1, 2, 3]]],
    molds: { rock: [104, 105, 106, 112, 113, 114, 120, 121, 122], cream: [568, 569, 570, 576, 577, 578, 584, 585, 586], sea: [392, 393, 394, 400, 368, 402, 0, 0, 0, 211, 211, 211], pond: [200, 201, 202, 208, 209, 210, 216, 217, 218] },
    // Montanhas de outra cor: de que mapa vêm as peças e quais são os blocos lisos.
    hills: { cream: { from: "ROUTE114", flat: [577, 563, 564, 553, 572, 545], also: "552-554 568-589 603 604 611-613 824-828 834 840 841 848 849" } },
    // Encosta comum que pega a cor da vizinha e volta ao normal em `reach` quadros.
    tints: { LAVARIDGE_TOWN: { tint: 625, reach: 14 }, ROUTE114: { tint: 577, reach: 2 } },
    ash: ["FALLARBOR_TOWN", "ROUTE113", "ROUTE114"],
    sea: "ROUTE105", shallow: 368, lake: 209, forest: "ROUTE101", rock: "ROUTE111", wild: { forest: "14 15 22 23 30 31 38 39 46 47 54 55 198 199 206 29 37 45 53 403 468-471 476-479 484-487 492 493 498-501 508 509 462 463 494-497", grass: "1 2 246", rock: "113 180 190 191 215 219 220 223", cliff: "104-109 112 114-118 120-125 131-135 139-143 147-150 155 156 181-183 213 214 221 222 211 212 227 228 238 239 254 255 262 263 270 271 278 279 136-138", shore: "384 385 392-394 400 402 376 377 408 410 44 60", sea: "409 369", deep: "368", sand: "280-282 288-290 296-298 283-285 291-293 299-301 325 326 389 390 397 398 405-407 413-415 421-423 411 412 419 420 429-431 437 439 445-447 370-374 358 359 375 378-383 386 388 391 399 350 351 366 367", pond: "176-178 184 186 192 194-196 200-204 208-210 216-218" }, islands: ["DEWFORD_TOWN"], split: { tiles: 512, palettes: 6 },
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
    tunnels: [], detour: { "ROUTE112,ROUTE113": ["ROUTE111"] }, // mapas a mais por onde uma ligação pode passar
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
    return { ...map, split, extra: layout.secondary_tileset, w: layout.width, h: layout.height, blocks, border, primary, secondary };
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
// O vazio é preenchido só com peças de paisagem da própria região, e a regra é uma: dois quadros só ficam lado a lado se algum mapa do jogo os põe juntos assim.
// Cada lugar começa com a borda que o jogo repete em volta do mapa mais próximo (mata, montanha ou mar). Onde isso não encaixa, `settle` acha as peças de
// transição (encosta, margem, beira da mata) de menor custo, linha por linha e coluna por coluna.
const painted = new Map();
const colorOf = (map, id) => { // cor média do bloco já montado
  const key = `${map.id}:${id}`;
  if (!painted.has(key)) { const pixels = drawBlock(map, id), sum = [0, 0, 0]; for (let i = 0; i < 768; i++) sum[i % 3] += pixels[i] / 256; painted.set(key, sum); }
  return painted.get(key);
};
/** Um bloco de 16x16 pronto, em RGB. */
function drawBlock(map, id, tint) {
  const { tiles: T, palettes: P } = map.split, set = id < T ? map.primary : map.secondary, base = (id < T ? id : id - T) * 8, out = new Uint8Array(768);
  for (let part = 0; part < 8; part++) {
    const entry = set.metatiles[base + part] ?? 0, tile = entry & 1023, palette = entry >> 12, color0 = tint?.[palette] ?? palette;
    const sheet = (tile < T ? map.primary : map.secondary).tiles, index = tile < T ? tile : tile - T;
    const colors = (color0 < P ? map.primary : map.secondary).palettes[color0], columns = sheet.width / 8, tx = (index % columns) * 8, ty = Math.floor(index / columns) * 8;
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
      const color = sheet.pixels[(ty + (entry & 2048 ? 7 - v : v)) * sheet.width + tx + (entry & 1024 ? 7 - u : u)] ?? 0;
      if (color) out.set(colors?.[color] ?? [255, 0, 255], ((((part >> 1) & 1) * 8 + v) * 16 + (part & 1) * 8 + u) * 3);
    }
  }
  return out;
}
const isWater = (map, id) => { const [r, g, b] = colorOf(map, id); return b > 110 && b > r + 45 && b > g + 18; };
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
const next = (cell, step) => { const to = cell + step; return to < 0 || to >= W * H || (Math.abs(step) === 1 && ((to / W) | 0) !== ((cell / W) | 0)) ? -1 : to; };
const all = Array.from({ length: W * H }, (_, cell) => cell), rim = new Set(all.filter((cell) => owner[cell] !== null && around(cell).some((next) => owner[next] === null)));
/** Junta os quadros vizinhos de um conjunto em grupos. */
function groupsOf(cells) { const left = new Set(cells), found = []; for (const seed of left) { left.delete(seed); const run = [seed]; for (const cell of run) for (const next of around(cell)) if (left.delete(next)) run.push(next); found.push(run); } return found; }
const coast = new Set(groupsOf([...rim].filter((cell) => isWater(...blockAt(cell)))).filter((run) => run.length >= 12).flat()); // rio e lagoa não viram mar
// Ilha, ou trecho curto de terra no meio da costa: em volta é mar.
const isle = new Set(groupsOf([...rim].filter((cell) => !coast.has(cell))).flatMap((run) => (run.length < 30 && run.some((cell) => around(cell, 2).some((next) => coast.has(next))) ? run : run.filter((cell) => { const [map] = blockAt(cell); return REGION.islands?.includes(owner[cell]) || isWater(map, borderAt(map, cell)); }))));
const { from: closest, far: away } = nearest(rim), voids = all.filter((cell) => owner[cell] === null);
const hash = (x, y, seed) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
/** Ruído suave de 0 a 1, com manchas de `size` quadros. */
const soft = (x, y, size, seed) => { const gx = x / size, gy = y / size, x0 = Math.floor(gx), y0 = Math.floor(gy), ease = (t) => t * t * (3 - 2 * t), u = ease(gx - x0), v = ease(gy - y0); return (hash(x0, y0, seed) * (1 - u) + hash(x0 + 1, y0, seed) * u) * (1 - v) + (hash(x0, y0 + 1, seed) * (1 - u) + hash(x0 + 1, y0 + 1, seed) * u) * v; };
// Longe dos mapas as divisas ondulam, para não virarem uma reta.
{ const plain = closest.slice(); for (const cell of voids) { const x = cell % W, y = (cell / W) | 0, pull = Math.min(9, away[cell] - 3) * 1.6, to = (v, size) => Math.min(size - 1, Math.max(0, Math.round(v))); if (pull > 0) closest[cell] = plain[to(y + ((soft(x, y, 13, 5) - 0.5) + (soft(x, y, 5, 6) - 0.5) * 0.6) * pull, H) * W + to(x + ((soft(x, y, 13, 7) - 0.5) + (soft(x, y, 5, 8) - 0.5) * 0.6) * pull, W)]; } }
const ocean = new Set(voids.filter((cell) => coast.has(closest[cell]) || isle.has(closest[cell])));
for (const run of groupsOf(ocean)) if (run.length < 400 || !run.some((cell) => coast.has(closest[cell]))) for (const cell of run) ocean.delete(cell);

const HOME = maps[REGION.start], DEEP = maps[REGION.sea], SPLIT = REGION.split.tiles, WILD = REGION.wild;
/** Peças: as de paisagem do conjunto principal e as do conjunto extra de quem tem borda própria (cinzas, terra vermelha). */
const pieces = [], pieceOf = new Map(), nameOf = (map, id) => (id < SPLIT ? id : `${map.extra}:${id}`);
const piece = (map, id, kind) => { const name = nameOf(map, id); if (!pieceOf.has(name)) { pieceOf.set(name, pieces.length); pieces.push({ name, map: id < SPLIT ? HOME : map, id, kind, wild: false }); } const index = pieceOf.get(name); if (kind) Object.assign(pieces[index], { kind, wild: true }); return index; };
for (const [kind, text] of Object.entries(WILD)) for (const part of text.split(" ")) { const [a, b = a] = part.split("-").map(Number); for (let id = a; id <= b; id++) piece(HOME, id, kind); }
// Montanhas de outra cor.
const hillOf = new Map(); // bloco liso -> cor da montanha
for (const [name, { from, flat, also }] of Object.entries(REGION.hills ?? {})) {
  const map = maps[from], own = `${map.extra}:`;
  for (const part of also.split(" ")) { const [a, b = a] = part.split("-").map(Number); for (let id = a; id <= b; id++) if (!flat.includes(id)) piece(map, id, "cliff"); }
  for (const id of flat) { piece(map, id, "rock"); pieces[pieceOf.get(own + id)].hill = name; hillOf.set(pieceOf.get(own + id), name); }
}
for (const part of WILD.rock.split(" ")) hillOf.set(pieceOf.get(Number(part)), "rock");
const moldPiece = (kind, slot) => { const id = REGION.molds[kind]?.[slot], hill = REGION.hills?.[kind]; return !id ? -1 : pieceOf.get(hill ? `${maps[hill.from].extra}:${id}` : id); };
// Quantas vezes o jogo põe cada par lado a lado (0) ou um sobre o outro (1).
const together = [new Map(), new Map()], count = (a, b, way, times = 1) => { const key = a * 4096 + b; together[way].set(key, (together[way].get(key) ?? 0) + times); };
for (const map of Object.values(maps)) {
  const at = (x, y) => piece(map, map.blocks[y * map.w + x] & 1023);
  for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) { if (x + 1 < map.w) count(at(x, y), at(x + 1, y), 0); if (y + 1 < map.h) count(at(x, y), at(x, y + 1), 1); }
  const edge = (x, y) => piece(map, map.border[(y & 1) * 2 + (x & 1)] & 1023);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { count(edge(x, y), edge(x + 1, y), 0, 9); count(edge(x, y), edge(x, y + 1), 1, 9); }
}
// Borda fora do conjunto principal: entram também as peças que o jogo encosta nela.
for (const map of Object.values(maps)) for (const block of map.border) if ((block & 1023) >= SPLIT) {
  const own = piece(map, block & 1023, "own");
  for (const way of [0, 1]) for (const [key, times] of together[way]) { const a = Math.floor(key / 4096), b = key % 4096, other = a === own ? b : b === own ? a : -1; if (other >= 0 && times > 2 && String(pieces[other].name).includes(":") && !pieces[other].wild) Object.assign(pieces[other], { kind: "side", wild: true }); }
}
// Cada árvore de Kanto e Johto ocupa 2x2 quadros. Que parte dela é cada peça: 0 e 1 a copa, 2 e 3 a linha da ponta e do tronco (pares à esquerda).
const quarter = new Map(), tips = new Set(), trunks = new Set(); // com ponta de árvore embaixo; com tronco em cima
if (REGION.wideTrees) {
  const trees = new Set(pieces.flatMap((item, index) => (item.kind === "forest" && item.map === HOME ? [index] : []))), border = maps[REGION.forest].border;
  for (let i = 0; i < 4; i++) quarter.set(piece(HOME, border[i] & 1023), i);
  for (let grew = true; grew;) { // da mata fechada para as beiras, sempre pela vizinhança mais comum
    grew = false; let best = 7, pick;
    for (const index of trees) if (!quarter.has(index)) {
      const votes = [0, 0, 0, 0];
      for (const way of [0, 1]) for (const [key, times] of together[way]) { const a = Math.floor(key / 4096), b = key % 4096, other = a === index ? b : b === index ? a : -1; if (other !== index && quarter.has(other)) votes[quarter.get(other) ^ (way ? 2 : 1)] += times; }
      const top = Math.max(...votes); if (top > best && top > votes.reduce((sum, value) => sum + value, 0) * 0.6) { best = top; pick = [index, votes.indexOf(top)]; }
    }
    if (pick) { quarter.set(...pick); grew = true; }
  }
  for (const [index, part] of quarter) if (part > 1) {
    const canopy = (after) => { let yes = 0, sum = 0; for (const [key, times] of together[1]) { const a = Math.floor(key / 4096), b = key % 4096; if ((after ? a : b) !== index) continue; sum += times; if ((quarter.get(after ? b : a) ?? 9) < 2) yes += times; } return yes > sum / 2; };
    if (canopy(true)) tips.add(index);
    if (canopy(false)) trunks.add(index);
  }
}
/** Encaixe que corta uma árvore ao meio ou põe a montanha lisa direto no mar. Os mapas originais têm alguns, escondidos fora da tela do jogo. */
const torn = (a, b, way) => {
  const p = quarter.get(a) ?? -1, q = quarter.get(b) ?? -1, sea = ({ kind, map, id }) => kind === "deep" || kind === "sea" || (!kind && isWater(map, id)), flat = ({ kind }) => kind === "rock";
  if (!REGION.wideTrees) return false;
  if ((sea(pieces[a]) && flat(pieces[b])) || (flat(pieces[a]) && sea(pieces[b]))) return true;
  if (way) return ((tips.has(a) || (q >= 0 && q < 2)) && !(tips.has(a) && q === p - 2)) || (((p >= 0 && p < 2) || trunks.has(b)) && !(trunks.has(b) && q === p + 2));
  return ((p >= 0 && p % 2 === 0) || q % 2 === 1) && !(p % 2 === 0 && q === p + 1 && tips.has(a) === tips.has(b) && trunks.has(a) === trunks.has(b));
};
const wild = pieces.flatMap((item, index) => (item.wild ? [index] : [])), K = wild.length, seat = new Map(wild.map((index, k) => [index, k]));
const looks = pieces.map(({ map, id, tint }) => drawBlock(map, id, tint));
// Peças iguais às comuns, só que de outra cor, encaixam como elas.
const twin = pieces.map((_, index) => index), tinted = {};
for (const [id, { tint }] of Object.entries(REGION.tints ?? {})) {
  const map = maps[id], paletteOf = (block) => (block < SPLIT ? map.primary.metatiles[block * 8] : map.secondary.metatiles[(block - SPLIT) * 8]) >> 12, swap = { [paletteOf(113)]: paletteOf(tint) };
  const common = wild.filter((index) => ["rock", "cliff"].includes(pieces[index].kind) && pieces[index].map === HOME && pieces[index].id < SPLIT);
  tinted[map.extra] = new Map(common.map((index) => [index, drawBlock(map, pieces[index].id, swap)]));
  for (const [index, { name }] of pieces.entries()) if (String(name).startsWith(`${map.extra}:`)) {
    let low = 9, best = name === `${map.extra}:${tint}` ? pieceOf.get(113) : index; // o bloco liso pode variar no salpicado
    for (const [other, look] of tinted[map.extra]) { let sum = 0; for (let i = 0; i < 768; i++) sum += Math.abs(look[i] - looks[index][i]); if (sum / 768 < low) { low = sum / 768; best = other; } }
    twin[index] = best;
    if (best !== index && hillOf.has(best) && !hillOf.has(index)) hillOf.set(index, hillOf.get(best));
  }
  if (process.env.DEBUG) console.log(id, "gêmeas:", twin.flatMap((other, index) => other !== index ? [`${pieces[index].id}=${pieces[other].id}`] : []).join(" "));
}
const clash = (a, b, way) => { // diferença entre as beiradas que se tocam, de 0 a 1
  let sum = 0;
  for (let i = 0; i < 16; i++) { const p = (way ? 240 + i : i * 16 + 15) * 3, q = (way ? i : i * 16) * 3; for (let k = 0; k < 3; k++) sum += Math.abs(looks[a][p + k] - looks[b][q + k]); }
  return Math.min(1, sum / 48 / 90);
};
const memo = [new Map(), new Map()];
const pairCost = (a, b, way) => { const key = a * 4096 + b, known = memo[way].get(key); if (known !== undefined) return known; const times = Math.max(together[way].get(key) ?? 0, together[way].get(twin[a] * 4096 + twin[b]) ?? 0), gap = times > 2 ? 0 : clash(a, b, way), value = torn(a, b, way) ? 5 + gap * 3 : times > 2 ? 0 : times ? 0.5 + gap * 2 : gap < 0.07 ? 0.6 : 3 + gap * 5; memo[way].set(key, value); return value; };
const table = [0, 1].map((way) => Float32Array.from({ length: K * K }, (_, i) => pairCost(wild[(i / K) | 0], wild[i % K], way)));
const good = table.map((costs) => wild.map((_, k) => wild.flatMap((_, q) => (costs[q * K + k] < 3 ? [q] : []))));

// Árvores inteiras ou nenhuma: `parts` diz que parte de uma árvore está em cada quadro (linha 0 ponta, 1 copa; lado 0 esquerdo, 1 direito).
const parts = new Map(), planted = new Map();
function plant() {
  const at = (cell, row, side) => { const part = parts.get(cell); return part && part[0] === row && part[1] === side; }, empty = (cell) => cell >= 0 && cell < W * H && owner[cell] === null;
  const open = (cell) => cell >= W * H || owner[cell] !== null || ["forest", "grass"].includes(goal[cell]);
  // As que o mapa original deixa pela metade na borda terminam do lado de fora.
  for (const cell of rim) { const part = quarter.get(grid[cell]); if (part !== undefined) { if (part < 2) parts.set(cell, [1, part]); else if (tips.has(grid[cell])) parts.set(cell, [0, part - 2]); } }
  const line = [...parts.keys()];
  for (const cell of line) { const [row, side] = parts.get(cell); for (const [to, a, b] of [[next(cell, side ? -1 : 1), row, 1 - side], [next(cell, row ? -W : W), 1 - row, side]]) if (to >= 0 && empty(to) && !parts.has(to)) { parts.set(to, [a, b]); line.push(to); } }
  for (const cell of voids) if (goal[cell] === "forest" && !parts.has(cell)) {
    const near = maps[owner[closest[cell]]], { x, y } = kindOf(near) === "forest" ? near : maps[REGION.forest];
    if ((cell % W - x) & 1 || !((((cell / W) | 0) - y) & 1)) continue; // só o canto de cada árvore
    const block = [cell, cell + 1, cell + W, cell + W + 1], fits = block.every((other, i) => at(other, i >> 1, i & 1) || (empty(other) && !parts.has(other) && goal[other] === "forest"));
    const above = [0, 1].every((side) => { const up = parts.get(cell + side - W); return !up || (up[0] === 1 && up[1] === side); }), below = [0, 1].every((side) => { const down = cell + side + 2 * W; return open(down) && (!parts.has(down) || at(down, 0, side)); });
    if (cell % W < W - 1 && fits && above && below) block.forEach((other, i) => parts.set(other, [i >> 1, i & 1]));
  }
  const { tip, dark, canopy, trunk } = REGION.wideTrees, put = (cell, id) => { planted.set(cell, piece(HOME, id)); goal[cell] = goal[cell] === "forest" ? "grass" : goal[cell]; };
  for (const cell of voids) {
    const part = parts.get(cell), up = parts.get(cell - W);
    if (part) { const [row, side] = part, beside = at(next(cell, side ? 1 : -1), row, 1 - side) ? 0 : 1; put(cell, row ? canopy[beside][side] : up?.[0] === 1 ? dark[beside][side] : tip[side]); goal[cell] = "forest"; }
    else if (up?.[0] === 1) put(cell, trunk[at(next(cell, up[1] ? 1 : -1), 0, 1 - up[1]) ? 0 : 1][up[1]]);
    else if (goal[cell] === "forest") goal[cell] = "grass";
  }
}

// O que cada lugar do vazio quer ser.
const kindOf = (map) => { const index = piece(map, map.border[0] & 1023); return hillOf.get(index) ?? pieces[index].kind; };
const goal = new Array(W * H).fill(null), grid = new Int32Array(W * H).fill(-1);
for (const cell of all) if (owner[cell] !== null) grid[cell] = piece(...blockAt(cell));
{
  const bulk = (cell) => { const kind = kindOf(maps[owner[closest[cell]]]); return kind === "own" && !REGION.drop?.includes(owner[closest[cell]]) && (!REGION.ash || REGION.ash.includes(owner[closest[cell]]) || pieces[grid[closest[cell]]].kind === "own") && away[cell] < (REGION.ash ? 9 : 5) + soft(cell % W, (cell / W) | 0, 9, 71) * 12 ? owner[closest[cell]] : kind === "forest" || kind === "rock" ? kind : REGION.hills?.[kind] ? (away[cell] < 4 + soft(cell % W, (cell / W) | 0, 7, 72) * 9 ? kind : "rock") : REGION.beyond?.[owner[closest[cell]]] ?? "forest"; };
  for (const cell of voids) goal[cell] = ocean.has(cell) ? "deep" : bulk(cell);
  // Rocha e água que chegam à beira do mapa continuam um pouco para fora e só então terminam, com encosta ou margem.
  const { from: touch, far } = nearest(rim), extend = new Map();
  for (const cell of rim) { const map = maps[owner[cell]], wet = isWater(...blockAt(cell)), hill = hillOf.get(grid[cell]), kind = pieces[grid[cell]].kind; if (!(owner[cell] in (REGION.inset ?? {})) && (hill || (wet && !coast.has(cell) && !isWater(map, borderAt(map, cell))))) extend.set(cell, hill ?? (kind === "pond" ? "pond" : "sea")); }
  const grown = new Set();
  for (const cell of voids) if ((goal[cell] !== "deep" || hillOf.has(grid[touch[cell]])) && extend.has(touch[cell]) && far[cell] < 2.6 + soft(cell % W, (cell / W) | 0, 6, 73) * 6) { goal[cell] = extend.get(touch[cell]); if (far[cell] < 3) grown.add(cell); }
  for (let round = 0; round < 6; round++) { // tira pontas e ilhotas de um tipo só
    const before = goal.slice();
    for (const cell of voids) if (away[cell] > 3 && !grown.has(cell)) { const votes = {}; for (const next of [cell, ...around(cell, 2)]) if (before[next]) votes[before[next]] = (votes[before[next]] ?? 0) + 1; goal[cell] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0][0]; }
  }
  // Uma serra separa as cinzas do resto.
  if (REGION.ash) { const before = goal.slice(); for (const cell of voids) if (REGION.ash.includes(before[cell]) && around(cell, 4).some((other) => before[other] && !REGION.ash.includes(before[other]))) goal[cell] = "rock"; }
  // Árvore na beira do mapa com mar acima: sobra uma faixa de terra, para a copa não ficar cortada.
  for (const cell of voids) if (goal[cell] === "deep" && [1, 2].some((n) => { const below = cell + n * W; return below < W * H && owner[below] !== null && rim.has(below) && pieces[grid[below]].kind === "forest"; })) goal[cell] = "grass";
  // As árvores ocupam 2x2 quadros: as divisas andam no mesmo passo, para nenhuma ficar pela metade.
  { const before = goal.slice(); for (const cell of voids) { const map = maps[owner[closest[cell]]], x = cell % W, y = (cell / W) | 0, first = (y - (((y - map.y) % 2 + 2) % 2)) * W + x - (((x - map.x) % 2 + 2) % 2); if (away[cell] > 2 && before[first]) goal[cell] = before[first]; } }
  // Uma faixa de grama entre a copa da primeira fileira de árvores e o que vier acima dela.
  { const before = goal.slice(); for (const cell of voids) if (before[cell] === "forest" && [W, 2 * W].some((up) => cell >= up && before[cell - up] && before[cell - up] !== "forest")) goal[cell] = "grass"; }
  // Mar raso junto da terra; clareiras e lagoas no meio da mata.
  const edge = nearest(voids.filter((cell) => goal[cell] !== "forest")).far, dry = nearest([...voids.filter((cell) => goal[cell] !== "deep"), ...[...rim].filter((cell) => !isWater(...blockAt(cell)) || pieces[grid[cell]].kind === "sea")]).far;
  for (const cell of voids) {
    const x = cell % W, y = (cell / W) | 0;
    if (goal[cell] === "deep") { if (REGION.shallow !== borderAt(DEEP, cell) && dry[cell] < 2.5 + soft(x, y, 7, 21) * 4) goal[cell] = "sea"; continue; }
    if (goal[cell] !== "forest" || away[cell] < 5 || edge[cell] < 5) continue;
    const open = soft(x, y, 11, 31) + soft(x, y, 4, 32) * 0.25;
    if (open > 0.93) goal[cell] = open > 1.03 ? "pond" : "grass";
  }
  if (REGION.wideTrees) plant();
  const group = (cell) => (owner[cell] !== null ? null : REGION.molds[goal[cell]] ? (hillLike(goal[cell]) ? "hill" : "water") : goal[cell] === "deep" ? "water" : "land"), hillLike = (name) => name === "rock" || Boolean(REGION.hills?.[name]);
  /** Peça do molde conforme os lados em que o terreno termina. */
  const cut = (cell, kind) => { const mine = group(cell), end = (step) => { const to = next(cell, step); return to >= 0 && group(to) !== null && group(to) !== mine; }, up = end(-W), down = end(W), left = end(-1), right = end(1); return (up ? 0 : down ? 6 : 3) + (left ? 0 : right ? 2 : 1); };
  const model = { forest: maps[REGION.forest], rock: maps[REGION.rock], deep: DEEP }, plain = { grass: 1, sea: REGION.shallow, pond: REGION.lake };
  for (const cell of voids) { const near = maps[owner[closest[cell]]], map = kindOf(near) === goal[cell] || owner[closest[cell]] === goal[cell] ? near : model[goal[cell]] ?? maps[goal[cell]]; grid[cell] = plain[goal[cell]] !== undefined ? piece(HOME, plain[goal[cell]]) : moldPiece(goal[cell], 4) >= 0 && goal[cell] !== "rock" ? moldPiece(goal[cell], 4) : piece(map, borderAt(map, cell)); }
  for (const cell of voids) {
    const mine = group(cell), above = cell - W;
    if (REGION.molds[goal[cell]]) { const slot = cut(cell, goal[cell]), index = slot === 4 ? -1 : moldPiece(goal[cell], slot); if (index >= 0) grid[cell] = index; }
    else if (mine === "land" && above >= 0 && group(above) === "water" && goal[above] !== "pond" && REGION.molds.sea[9]) grid[cell] = moldPiece("sea", 10);
  }
}
const OWN = { deep: { deep: 0, shelf: 0.4, sea: 0.6, shore: 1, sand: 1.3, grass: 2, forest: 3, cliff: 1.6, rock: 3 }, forest: { forest: 0, grass: 0.9, cliff: 1.1, shore: 1.4, rock: 2.2, sand: 1.8, sea: 2.2, pond: 1.6, deep: 3 }, grass: { grass: 0, forest: 0.8, cliff: 1.4, rock: 2.5, pond: 1, shore: 1.5 }, pond: { pond: 0, grass: 0.9, forest: 1.5 }, sea: { sea: 0, deep: 0.9, shelf: 0.5, shore: 0.6, sand: 1.3, grass: 1.6, cliff: 1.4 }, rock: { rock: 0, cliff: 0.7, grass: 1.3, forest: 2, shore: 1.6, sand: 6, sea: 2.4, pond: 1.8, deep: 3 } };
const wish = {}, want = (cell) => { const name = goal[cell]; return (wish[name] ??= Float32Array.from(wild, (index) => { const { kind, map, hill } = pieces[index], tall = name === "rock" || REGION.hills?.[name], base = OWN[tall ? "rock" : name] ?? OWN.forest; if (tall) return (base[kind] ?? 2.5) + (kind === "rock" && (hill ?? "rock") !== name ? 1.2 : 0); return kind === "own" ? (OWN[name] || map.extra !== maps[name].extra ? 2.5 : 0) : kind === "side" ? (OWN[name] ? 2.6 : 1.4) : (base[kind] ?? 2.5) + (OWN[name] ? 0 : 0.6); })); };
// Na beirada de um mapa, o que é parede e paisagem também pode ceder, mas custa.
const bendable = (cell) => owner[cell] !== null && solid[cell] === 1 && !(owner[cell] in (REGION.inset ?? {})) && seat.has(grid[cell]);
const original = grid.slice();
const free = new Uint8Array(W * H);
for (const cell of voids) free[cell] = 1;
for (const [cell, index] of planted) { grid[cell] = index; free[cell] = 0; }
const sides = [[1, 0], [-1, 0], [W, 1], [-W, 1]];
const costAt = (cell, step, way) => { const to = next(cell, step); return to < 0 ? 0 : step > 0 ? pairCost(grid[cell], grid[to], way) : pairCost(grid[to], grid[cell], way); };
const broken = () => all.filter((cell) => (owner[cell] === null || rimWide[cell]) && sides.some(([step, way]) => costAt(cell, step, way) >= 3));
const rimWide = new Uint8Array(W * H);
for (const cell of all) if (owner[cell] !== null && around(cell, 2).some((other) => owner[other] !== owner[cell])) { rimWide[cell] = 1; if (bendable(cell)) free[cell] = 2; }
// Montanha lisa encostada no mar dentro de um mapa original: ali também pode mudar, para ganhar encosta.
if (REGION.wideTrees) for (const cell of all) if (owner[cell] !== null && sides.some(([step, way]) => { const to = next(cell, step); return to >= 0 && owner[to] !== null && (pieces[grid[cell]].kind === "rock" || pieces[grid[to]].kind === "rock") && torn(...(step > 0 ? [grid[cell], grid[to]] : [grid[to], grid[cell]]), way); })) for (const other of [cell, ...around(cell, 2)]) if (owner[other] !== null && !(owner[other] in (REGION.inset ?? {})) && (seat.has(grid[other]) || isWater(...blockAt(other)))) { rimWide[other] = 1; free[other] = 2; }
/** Custo de cada peça ao lado de um vizinho parado: `after` diz se a peça vem depois dele. */
const rows = new Map(), beside = (fixed, way, after) => { const key = fixed * 4 + way * 2 + Number(after); if (!rows.has(key)) rows.set(key, Float32Array.from(wild, (p) => (after ? pairCost(fixed, p, way) : pairCost(p, fixed, way)))); return rows.get(key); };
const NONE = new Float32Array(K);
/** Melhor sequência de peças para uma fileira de quadros vizinhos, com o resto parado. */
function settle(run, step, way) {
  const cross = step === 1 ? W : 1, side = 1 - way, n = run.length, best = new Float32Array(n * K), back = new Int16Array(n * K);
  for (let i = 0, floor = 0; i < n; i++) {
    if (i) { floor = Infinity; for (let q = 0; q < K; q++) floor = Math.min(floor, best[(i - 1) * K + q]); }
    const cell = run[i], a = next(cell, -cross), b = next(cell, cross), first = i ? -1 : next(cell, -step), last = i === n - 1 ? next(cell, step) : -1, mine = free[cell] === 1 ? want(cell) : null;
    const A = a < 0 ? NONE : beside(grid[a], side, true), B = b < 0 ? NONE : beside(grid[b], side, false), C = first < 0 ? NONE : beside(grid[first], way, true), D = last < 0 ? NONE : beside(grid[last], way, false);
    for (let k = 0; k < K; k++) {
      const p = wild[k];
      let cost = (mine ? mine[k] : p === original[cell] ? 0 : 1.8) + (p === grid[cell] ? 0 : 0.01) + A[k] + B[k] + C[k] + D[k];
      if (i) { // primeiro só os pares que o jogo usa; os outros custam 3 ou mais e raramente ganham
        let low = Infinity, from = 0;
        for (const q of good[way][k]) { const total = best[(i - 1) * K + q] + table[way][q * K + k]; if (total < low) { low = total; from = q; } }
        if (low > floor + 3) for (let q = 0; q < K; q++) { const total = best[(i - 1) * K + q] + table[way][q * K + k]; if (total < low) { low = total; from = q; } }
        cost += low; back[i * K + k] = from;
      }
      best[i * K + k] = cost;
    }
  }
  let k = 0;
  for (let q = 1; q < K; q++) if (best[(n - 1) * K + q] < best[(n - 1) * K + k]) k = q;
  for (let i = n - 1; i >= 0; i--) { grid[run[i]] = wild[k]; k = back[i * K + k]; }
}
const tries = new Uint8Array(W * H);
if (!ONLY_PATHS) for (let round = 0, bad = broken(), before = Infinity; round < 14 && bad.length && (round < 5 || bad.length < before * 0.995); round++, before = bad.length, bad = broken()) {
  if (process.env.DEBUG) console.log(WHAT, "rodada", round, "emendas", bad.length, Math.round(performance.now() / 1000) + "s");
  const busy = new Uint8Array(W * H), reach = 2 + round % 4;
  for (const cell of bad) if (tries[cell]++ < 5) for (const other of [cell, ...around(cell, reach)]) if (free[other]) busy[other] = 1;
  for (const [step, way] of round % 2 ? [[W, 1], [1, 0]] : [[1, 0], [W, 1]]) for (let i = 0; i < (step === 1 ? H : W); i++) {
    let run = [];
    for (let j = 0; j <= (step === 1 ? W : H); j++) { const cell = step === 1 ? i * W + j : j * W + i, on = j < (step === 1 ? W : H) && busy[cell]; if (on) run.push(cell); else if (run.length) { settle(run, step, way); run = []; } }
  }
}
const left = broken(), halves = left.filter((cell) => sides.some(([step, way]) => { const to = next(cell, step); return to >= 0 && (step > 0 ? torn(grid[cell], grid[to], way) : torn(grid[to], grid[cell], way)); }));
if (process.env.DEBUG) console.log(WHAT, K, "peças; sobraram", left.length, "cortes", halves.length, halves.filter((cell) => owner[cell] === null).length, "no vazio");
// Beirada de cima de uma montanha lisa no mar: sempre a peça reta, sem repetir quinas.
if (REGION.wideTrees) { const wet = (cell) => ["deep", "sea", "pond"].includes(pieces[grid[cell]]?.kind), flat = pieceOf.get(113), straight = pieceOf.get(108); for (const cell of all) if (cell >= W && grid[cell] !== original[cell] && pieces[grid[cell]].kind === "cliff" && wet(cell - W) && [0, 1, -1].every((step) => { const to = next(cell, step); return to >= 0 && !wet(to) && original[to + W] === flat; })) { grid[cell] = straight; grid[cell + W] = flat; } }
// Só a montanha que continua a de outra cor usa as peças dela; no resto valem as comuns, tingidas no desenho.
for (const cell of all) if (owner[cell] === null ? goal[cell] !== "cream" : grid[cell] !== original[cell]) grid[cell] = twin[grid[cell]];
// Fiapo de água rasa com mar fundo dos dois lados: vira fundo também.
{ const kind = (cell) => (cell < 0 ? "" : pieces[grid[cell]].kind); for (const cell of all) if ((owner[cell] === null || rimWide[cell]) && kind(cell) === "sea" && [1, W].some((step) => kind(next(cell, step)) === "deep" && kind(next(cell, -step)) === "deep")) grid[cell] = piece(DEEP, borderAt(DEEP, cell)); }
// Elevações sobre a montanha: retângulos de encosta em volta de um topo, um degrau acima do outro.
if (!ONLY_PATHS) {
  const flat = pieceOf.get(113), taken = new Uint8Array(W * H), fits = (x, y, w, h) => { for (let v = y - 1; v <= y + h; v++) for (let u = x - 1; u <= x + w; u++) if (u < 0 || v < 0 || u >= W || v >= H || grid[v * W + u] !== flat || owner[v * W + u] !== null || taken[v * W + u]) return false; return true; };
  const raise = (x, y, w, h) => { for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) grid[(y + v) * W + x + u] = pieceOf.get([[107, 108, 109], [115, 113, 117], [123, 124, 125]][v ? v === h - 1 ? 2 : 1 : 0][u ? u === w - 1 ? 2 : 1 : 0]); for (let v = -1; v <= h; v++) for (let u = -1; u <= w; u++) taken[(y + v) * W + x + u] = 1; };
  for (let i = 0; i < W * H / 12; i++) {
    const x = Math.floor(hash(i, 1, 51) * W), y = Math.floor(hash(i, 2, 51) * H), size = Math.max(0, 1 - i / (W * H / 24)), w = 4 + Math.floor(hash(i, 3, 51) * (5 + size * 14)), h = 4 + Math.floor(hash(i, 4, 51) * (3 + size * 8));
    if (soft(x, y, 19, 52) < 0.5 || !fits(x, y, w, h)) continue; // só em algumas serras, as grandes primeiro
    raise(x, y, w, h);
    for (let a = x, b = y, c = w, d = h; c > 7 && d > 6;) { // degraus até o topo
      for (let v = 1; v < d - 1; v++) for (let u = 1; u < c - 1; u++) taken[(b + v) * W + a + u] = 0;
      const left = 2 + Math.floor(hash(a, b, 53) * (c - 7)), up = 2 + Math.floor(hash(a, b, 54) * (d - 6) * 0.5), wide = Math.max(3, c - left - 2), tall = Math.max(3, d - up - 2);
      if (!fits(a + left, b + up, wide, tall)) break;
      raise(a + left, b + up, wide, tall); [a, b, c, d] = [a + left, b + up, wide, tall];
    }
  }
  // Flores nas clareiras.
  for (const cell of voids) if (pieces[grid[cell]].kind === "grass" && away[cell] > 1 && around(cell).every((other) => pieces[grid[other]].kind === "grass" && owner[other] === null) && soft(cell % W, (cell / W) | 0, 4, 61) > 0.55 && hash(cell, 3, 62) > 0.45) grid[cell] = piece(HOME, 4);
}

// Encosta em volta da cidade: cada bloco da beira copia o da cratera original com os mesmos lados na água.
const stamps = new Map();
for (const [id, [host]] of Object.entries(REGION.inset ?? {})) {
  const city = maps[id], base = maps[host], known = {}, sides = (inner) => [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dy]) => Number(!inner(dx, dy))).join("");
  const land = (x, y) => !isWater(base, base.blocks[y * base.w + x] & 1023);
  for (let y = 32; y < 63; y++) for (let x = 24; x < 62; x++) if (land(x, y)) { const key = sides((dx, dy) => land(x + dx, y + dy)), block = base.blocks[y * base.w + x] & 1023; (known[key] ??= {})[block] = (known[key][block] ?? 0) + 1; }
  for (let y = 0; y < city.h; y++) for (let x = 0; x < city.w; x++) { if (!oval(city, x, y)) continue; const key = sides((dx, dy) => oval(city, x + dx, y + dy)), best = key !== "0000" && Object.entries(known[key] ?? {}).sort((a, b) => b[1] - a[1])[0]; if (best) stamps.set((city.y + y) * W + city.x + x, [base, Number(best[0])]); }
}
const drawnBlocks = new Map(), drawn = (map, id) => { const key = `${map.id}:${id}`; if (!drawnBlocks.has(key)) drawnBlocks.set(key, drawBlock(map, id)); return drawnBlocks.get(key); };
looks.push(...pieces.slice(looks.length).map(({ map, id, tint }) => drawBlock(map, id, tint)));
const paint = Object.entries(REGION.tints ?? {}).map(([id, { reach }]) => ({ looks: tinted[maps[id].extra], reach, far: nearest(all.filter((cell) => { const { name, kind } = pieces[grid[cell]]; return (owner[cell] !== null || goal[cell] === "cream") && String(name).startsWith(`${maps[id].extra}:`) && (hillOf.has(grid[cell]) || twin[grid[cell]] !== grid[cell] || kind === "cliff"); })).far }));
/** Peça comum perto de uma encosta de outra cor: mistura as duas conforme a distância. */
const blush = (cell) => { for (const { looks: other, reach, far } of paint) { const look = other.get(grid[cell]), part = Math.min(1, 1 - (far[cell] - 1.5) / reach); if (look && part > 0) return Buffer.from(look.map((value, i) => Math.round(value * part + looks[grid[cell]][i] * (1 - part)))); } return looks[grid[cell]]; };
const image = Buffer.alloc(W * H * 256 * 3);
for (let cell = 0; cell < W * H && !ONLY_PATHS; cell++) {
  const pixels = stamps.has(cell) ? drawBlock(...stamps.get(cell)) : owner[cell] !== null && grid[cell] === original[cell] ? drawn(...blockAt(cell)) : blush(cell);
  for (let v = 0; v < 16; v++) image.set(pixels.subarray(v * 48, v * 48 + 48), ((((cell / W) | 0) * 16 + v) * W * 16 + (cell % W) * 16) * 3);
}

if (process.env.DEBUG) { // emendas que sobraram, em vermelho
  const marked = Buffer.from(image); for (const cell of left) for (let i = 0; i < 16; i++) for (const [u, v] of [[i, 0], [i, 15], [0, i], [15, i]]) marked.set([255, 0, 0], ((((cell / W) | 0) * 16 + v) * W * 16 + (cell % W) * 16 + u) * 3);
  if (process.env.DEBUG_IMAGE) await sharp(marked, { raw: { width: W * 16, height: H * 16, channels: 3 } }).png({ compressionLevel: 3 }).toFile(`${process.env.DEBUG}/m-${WHAT}.png`);
}

// ---------- pontos
const warp = (id, target, dy = 1) => { const found = maps[id].warp_events.filter((item) => item.dest_map.includes(target)); assert(found.length, `${id} sem ${target}`); return [found[0].x + maps[id].x, found[0].y + maps[id].y + dy]; };
/** [mapa, porta, deslocamento] ou [mapa, x, y]. */
const place = ([id, x, y]) => (typeof x === "string" ? warp(id, x, y) : [maps[id].x + x, maps[id].y + y]);
const { cities: CITIES, places: PLACES = {}, merge: MERGE } = REGION, mainOf = (id) => MERGE[id] ?? id;
const idOf = (id) => REGION.ids[id] ?? id.toLowerCase().replace(/_/g, "-").replace(/^route(\d)/, "route-$1");

// Portas do jogo que dão no mesmo lugar por dentro (portões, cavernas, túneis): quem entra por uma sai pela outra.
const doors = new Map(), insides = new Map(), WINDING = /^(TERRA_CAVE|MT_MORTAR)/; // cavernas que não servem de passagem
const join = (a, b) => { if (Math.hypot(a % W - b % W, ((a / W) | 0) - ((b / W) | 0)) >= 3) for (const [from, to] of [[a, b], [b, a]]) doors.set(from, [...(doors.get(from) ?? []), to]); };
for (const map of Object.values(maps)) for (const { x, y, dest_map } of map.warp_events ?? []) {
  const inside = dest_map.replace("MAP_", "").replace(/_(B?\d+[FR]?|ROOM\d+|ENTRANCE|EXIT)$/, "").replace(/_(B?\d+F)$/, "").replace(/^(DIGLETTS_CAVE|DARK_CAVE)_.*/, "$1").replace(/^(UNDERGROUND_PATH)_(?:(NORTH|SOUTH)|EAST|WEST)$/, "$1$2").replace(/(UNDERGROUND_PATH)(NORTH|SOUTH)/, "$1_NS").replace(/CABLE_CAR/, "MT_CHIMNEY");
  insides.set(inside, [...(insides.get(inside) ?? []), (map.y + y) * W + map.x + x]);
}
for (const [inside, cells] of insides) if (!WINDING.test(inside) && !maps[inside]) cells.forEach((a, i) => cells.slice(i + 1).forEach((b) => join(a, b)));

const cost = (cell, allowed) => (!allowed.has(mainOf(owner[cell])) || solid[cell] === 2 ? Infinity : solid[cell] && !doors.has(cell) ? wallCost : water[cell] ? wetCost : 1);
let wetCost = 1.5, wallCost = 14;
/** Caminho mais barato entre dois quadros; parede é cara, mas passa (portões e cavernas ficam no meio da rota). */
function walk(from, to, ids, indoors = false) {
  const start = from[1] * W + from[0], goal = to[1] * W + to[0], allowed = new Set([...ids, mainOf(owner[start]), mainOf(owner[goal])]);
  const best = new Map([[start, 0]]), previous = new Map(), done = new Set(), buckets = [[start]];
  for (let step = 0; step < buckets.length; step++) for (const cell of buckets[step] ?? []) {
    if (done.has(cell)) continue;
    done.add(cell);
    if (cell === goal) { step = Infinity; break; }
    for (const next of [cell + 1, cell - 1, cell + W, cell - W, ...(indoors ? doors.get(cell) ?? [] : [])]) {
      const delta = next - cell, far = apart(cell, next), turn = previous.has(cell) && cell - previous.get(cell) !== delta ? 1 : 0;
      const total = best.get(cell) + cost(next, allowed) + turn + far - 1;
      if (total < (best.get(next) ?? Infinity)) { best.set(next, total); previous.set(next, cell); (buckets[Math.ceil(total * 2)] ??= []).push(next); }
    }
  }
  assert(done.has(goal), `sem caminho de ${from} (${owner[start]}) até ${to} (${owner[goal]}) por ${ids}`);
  const path = [goal];
  while (path[0] !== start) path.unshift(previous.get(path[0]));
  // Por dentro: de uma porta à outra ou atrás de dois ou mais quadros de parede.
  const wall = (cell) => cell !== undefined && solid[cell] && !doors.has(cell), hidden = (i) => apart(path[i - 1], path[i]) > 1 || (wall(path[i - 1]) && wall(path[i])) || (wall(path[i]) && wall(path[i + 1])) || (wall(path[i - 1]) && wall(path[i - 2]));
  const corners = path.map((_, i) => i).filter((i) => !i || i === path.length - 1 || path[i] - path[i - 1] !== path[i + 1] - path[i] || hidden(i) !== hidden(i + 1));
  const under = indoors ? corners.slice(1).flatMap((i, k) => (hidden(i) ? [k] : [])) : [];
  return { tiles: Math.round(path.reduce((sum, cell, i) => sum + (i ? apart(path[i - 1], cell) : 0), 0)), path: corners.map((i) => [path[i] % W, (path[i] / W) | 0]), ...(under.length && { under }), cells: path };
}
const apart = (a, b) => Math.hypot(a % W - b % W, ((a / W) | 0) - ((b / W) | 0));
/** Trechos do caminho dentro da água, em quadros desde o começo. Poça de um ou dois quadros não conta. */
function wetIn({ cells }, least = 3) {
  const runs = [];
  let at = 0;
  cells.slice(1).forEach((cell, i) => { const start = Math.round(at), last = runs[runs.length - 1]; at += apart(cells[i], cell); const end = Math.round(at); if (!water[cell] || solid[cell] || apart(cells[i], cell) > 1) return; if (last && end - last[1] <= 3) last[1] = end; else runs.push([start, end]); });
  return runs.filter(([start, end]) => end - start >= least);
}
/** Caminho entre dois pontos. Se ele entra na água e há uma volta toda por terra, vale a volta; senão fica o caminho, com a parte molhada em `water`. */
function road(from, to, ids) {
  wallCost = 60;
  const { cells, ...found } = walk(from, to, ids, true), wet = wetIn({ cells });
  wetCost = 8;
  const { cells: other, ...dry } = wet.length ? walk(from, to, ids, true) : { cells };
  wetCost = 1.5; wallCost = 14;
  return !wet.length ? found : wetIn({ cells: other }, 1).length ? { ...found, water: wet } : dry;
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

// Ponto que fica por dentro (mata, caverna, montanha): chega-se a ele pelas portas do lugar.
for (const [id, { spot: [x, y] }] of Object.entries(nodes)) if (solid[y * W + x]) for (const [inside, cells] of insides) if (inside.includes(id)) for (const cell of cells) join(y * W + x, cell);

for (const [id, exit] of REGION.exits ?? []) { const [[x, y], [u, v]] = [nodes[id].spot, place(exit)]; join(y * W + x, v * W + u); }

// ---------- ligações
const FILE = `src/world-data/${WHAT}/map.json`, old = ONLY_PATHS ? JSON.parse(await readFile(FILE, "utf8")) : null;
const edges = [], seen = new Set();
const edge = (a, b, regions) => {
  const key = [a, b].sort().join();
  if (seen.has(key)) return;
  seen.add(key);
  edges.push({ a: nodes[a].id, b: nodes[b].id, ...road(nodes[a].spot, nodes[b].spot, [...regions, ...(REGION.detour?.[key] ?? [])]) });
};
// Os mapas de fãs de Johto não marcam toda a água no relevo: ali vale também a cor do bloco.
if (WHAT === "johto") for (let cell = 0; cell < W * H; cell++) { const map = maps[owner[cell]]; if (map && !solid[cell] && isWater(map, map.blocks[(((cell / W) | 0) - map.y) * map.w + (cell % W) - map.x] & 1023)) water[cell] = 1; }
for (const [a, b] of REGION.tunnels) edge(a, b, [a, b]);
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
if (!ONLY_PATHS) {
  // Água, margens e flores: `agua.webp` tem uma linha por peça que se mexe (8 quadros) e `agua-mapa.webp` diz, em cada quadro do mapa, qual linha usar (0: nenhuma).
  const FRAMES = 8, [folder, ...moves] = REGION.moving, sheet = HOME.primary.tiles, still = sheet.pixels.slice();
  const steps = await Promise.all(moves.map(async ([first, name, order]) => ({ first, order, shots: await Promise.all([...new Set(order)].sort().map(async (i) => pngIndices(await get(`data/tilesets/primary/${folder}/anim/${name}/${i}.png`)))) })));
  const spotOf = (first, i, width) => { const x = i % width, y = Math.floor(i / width), tile = first + Math.floor(y / 8) * (width / 8) + (x >> 3), columns = sheet.width / 8; return (Math.floor(tile / columns) * 8 + y % 8) * sheet.width + (tile % columns) * 8 + x % 8; };
  // `checkMoves`: a folha de Johto guarda árvores em posições que em Kanto são água. Só se mexe o pedaço cujo desenho parado é um dos quadros da animação; a flor parada difere em poucos pontos.
  const known = new Map(), mine = (first, shots, i, width) => {
    if (!REGION.checkMoves) return true;
    const corner = i - (Math.floor(i / width) % 8) * width - (i % width) % 8, key = `${steps.findIndex((step) => step.shots === shots)}:${corner}`;
    if (!known.has(key)) known.set(key, shots.some(({ pixels }) => Array.from({ length: 64 }, (_, n) => corner + (n >> 3) * width + (n & 7)).filter((at) => pixels[at] !== still[spotOf(first, at, width)]).length <= (first === 508 ? 24 : 0)));
    return known.get(key);
  };
  const source = (cell) => stamps.get(cell) ?? (owner[cell] !== null && grid[cell] === original[cell] ? blockAt(cell) : [pieces[grid[cell]].map, pieces[grid[cell]].id]);
  const places = new Map(), strips = new Map(), index = Buffer.alloc(W * H * 3);
  for (const cell of all) { const [map, id] = source(cell), key = `${map.id}:${id}`; if (map.primary.tiles === sheet) { if (!places.has(key)) places.set(key, { map, id, cells: [], shots: [] }); places.get(key).cells.push(cell); } }
  for (let frame = 0; frame < FRAMES; frame++) {
    for (const { first, order, shots } of steps) { const shot = shots[order[frame]]; for (let i = 0; i < shot.pixels.length; i++) if (mine(first, shots, i, shot.width)) sheet.pixels[spotOf(first, i, shot.width)] = shot.pixels[i]; }
    for (const place of places.values()) place.shots.push(Buffer.from(drawBlock(place.map, place.id)));
  }
  sheet.pixels.set(still);
  for (const { shots, cells } of places.values()) {
    if (shots.every((shot) => shot.equals(shots[0]))) continue;
    const key = Buffer.concat(shots).toString("latin1");
    if (!strips.has(key)) strips.set(key, { row: strips.size + 1, shots });
    for (const cell of cells) index.writeUInt16BE(strips.get(key).row, cell * 3);
  }
  const atlas = Buffer.alloc(FRAMES * 16 * strips.size * 16 * 3);
  for (const { row, shots } of strips.values()) shots.forEach((shot, frame) => { for (let v = 0; v < 16; v++) shot.copy(atlas, (((row - 1) * 16 + v) * FRAMES * 16 + frame * 16) * 3, v * 48, v * 48 + 48); });
  files.push(sharp(atlas, { raw: { width: FRAMES * 16, height: strips.size * 16, channels: 3 } }).webp({ lossless: true }).toFile(`${OUT}/agua.webp`), sharp(index, { raw: { width: W, height: H, channels: 3 } }).webp({ lossless: true }).toFile(`${OUT}/agua-mapa.webp`));
  if (process.env.DEBUG) console.log(WHAT, strips.size, "peças que se mexem em", all.filter((cell) => index.readUInt16BE(cell * 3)).length, "quadros");
}
if (!ONLY_PATHS) await writeFile(`src/world-data/${WHAT}/lanes.json`, JSON.stringify(await lanes()) + "\n");
/** Rota de cada barco, só pela água, um trecho por parada. O casco inteiro conta, então ele desvia de ilha e pedra e para ao lado da praia. */
async function lanes() {
  const HULL = { seagallop: 4, "ss-tidal": 5, briney: 2 }, saved = JSON.parse(await readFile(FILE, "utf8")), found = {};
  const wet = Uint8Array.from(all, (cell) => Number(isWater(...(stamps.get(cell) ?? (owner[cell] !== null && grid[cell] === original[cell] ? blockAt(cell) : [pieces[grid[cell]].map, pieces[grid[cell]].id])))));
  for (const [, id, region, boat, via, near, far] of (await readFile("src/lib/world-map/content.ts", "utf8")).matchAll(/id: "(\w+)", region: "(\w+)", name: "[^"]+", boat: "([\w-]+)", via: \[([^\]]+)\], beach: \[(\d+), (\d+)\]/g)) {
    if (region !== WHAT) continue;
    const size = HULL[boat], dry = Uint8Array.from(all, (cell) => { let sum = 0; for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) { const x = cell % W - (size >> 1) + u, y = ((cell / W) | 0) - (size >> 1) + v; sum += x < 0 || y < 0 || x >= W || y >= H || !wet[y * W + x] ? 1 : 0; } return sum; });
    const stops = via.match(/[\w-]+/g), paths = stops.slice(1).map((stop, i) => { const { a, path } = saved.edges.find((item) => [item.a, item.b].includes(stop) && [item.a, item.b].includes(stops[i])); return a === stops[i] ? path : [...path].reverse(); });
    // Onde o caminho a pé chega à água, contado a partir da ponta.
    const walk = (points, steps) => { for (let i = 1; i < points.length; i++) { const [[x0, y0], [x1, y1]] = [points[i - 1], points[i]], length = Math.hypot(x1 - x0, y1 - y0); if (steps <= length) return [Math.round(x0 + (x1 - x0) * steps / (length || 1)), Math.round(y0 + (y1 - y0) * steps / (length || 1))]; steps -= length; } return points.at(-1); };
    const marks = stops.map((_, i) => (i === 0 ? walk(paths.flat(), +near) : i === stops.length - 1 ? walk(paths.flat().reverse(), +far) : paths[i][0]));
    const anchors = marks.map(([x, y]) => around(y * W + x, 14).concat(y * W + x).reduce((best, cell) => { const cost = Math.hypot(cell % W - x, ((cell / W) | 0) - y) + dry[cell] * 4; return cost < best[0] ? [cost, cell] : best; }, [Infinity, 0])[1]);
    found[id] = anchors.slice(1).map((goal, i) => {
      const cost = new Float64Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1), piles = [[anchors[i]]]; // filas por custo (décimos)
      cost[anchors[i]] = 0;
      for (let level = 0; level < piles.length; level++) for (const cell of piles[level] ?? []) {
        if (Math.round(cost[cell] * 10) !== level) continue;
        if (cell === goal) { piles.length = 0; break; }
        for (const other of around(cell)) { const step = Math.round((Math.hypot(other % W - cell % W, ((other / W) | 0) - ((cell / W) | 0)) * (1 + dry[other] * 5)) * 10) / 10, total = cost[cell] + step; if (total < cost[other] - 1e-6) { cost[other] = total; from[other] = cell; (piles[Math.round(total * 10)] ??= []).push(other); } }
      }
      const line = [goal]; while (from[line[0]] >= 0) line.unshift(from[line[0]]);
      if (process.env.DEBUG) console.log("rota", id, i, line.length, "quadros,", line.filter((cell) => dry[cell] > size * size * 0.2).length, "raspando em terra");
      const points = line.map((cell) => [cell % W, (cell / W) | 0]); // só as curvas
      return points.filter(([x, y], k) => !k || k === points.length - 1 || x - points[k - 1][0] !== points[k + 1][0] - x || y - points[k - 1][1] !== points[k + 1][1] - y);
    });
  }
  return found;
}
const sizes = await Promise.all(files);
const list = Object.values(nodes).map(({ spot: [x, y], ...node }) => ({ ...node, x, y })).sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
// Canto de cada mapa do jogo, para posicionar prédios e pessoas pelas coordenadas originais.
const origins = Object.fromEntries(Object.entries(maps).filter(([id]) => !MERGE[id]).map(([id, map]) => [idOf(id), id === "SAFFRON_CITY_CONNECTION" ? [map.x - INNER[0], map.y - INNER[1]] : [map.x, map.y]]));
// Mantém a ordem e o sentido do arquivo antigo, para o diff mostrar só o que mudou.
if (old) edges.splice(0, edges.length, ...old.edges.map((item) => {
  const now = edges.find((next) => [next.a, next.b].sort().join() === [item.a, item.b].sort().join());
  if (now.a === item.a) return now;
  const { a, b, water: wet, under, ...rest } = now;
  return { a: b, b: a, ...rest, path: [...now.path].reverse(), ...(wet && { water: wet.map(([start, end]) => [now.tiles - end, now.tiles - start]).reverse() }), ...(under && { under: under.map((i) => now.path.length - 2 - i).reverse() }) };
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
