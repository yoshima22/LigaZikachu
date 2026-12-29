// Uso: npx tsx scripts/build-world-trainers.ts   (depois de scripts/build-world-map.mjs)
// Tira dos jogos quem fica em cada rota (posição, aparência e time) e os tipos que aparecem em cada lugar.
// As falas não vêm daqui: são nossas (src/lib/world-map/lines.ts). Mesma ressalva de arte e dados do outro gerador.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { getPokemonName, getPokemonTypes } from "../src/lib/mascot-data";

const GITHUB = "https://raw.githubusercontent.com/";
const SOURCES = {
  kanto: { src: `${GITHUB}pret/pokefirered/master/`, merge: { "route-21": ["Route21_North", "Route21_South"] }, caves: { "viridian-forest": /^ViridianForest$/, "mt-moon": /^MtMoon_/, "rock-tunnel": /^RockTunnel_/, "power-plant": /^PowerPlant$/, "digletts-cave": /^DiglettsCave_/, "seafoam-islands": /^SeafoamIslands_/, "victory-road": /^VictoryRoad_/ } },
  johto: { src: `${GITHUB}evilchinesefood/PKMN-World/master/`, merge: { "route-26": ["Route26", "Route26North"] }, caves: { "dark-cave": /^DarkCave/, "union-cave": /^UnionCave/, "slowpoke-well": /^SlowpokeWell/, "ilex-forest": /^IlexForest/, "national-park": /^NationalPark/, "burned-tower": /^BurnedTower/, "whirl-islands": /^WhirlIslands?/, "mt-mortar": /^MtMortar/, "ice-path": /^IcePath/, "tohjo-falls": /^TohjoFalls/, "lake-of-rage": /^LakeOfRage$/, "mt-silver": /^MtSilver/, "ruins-of-alph": /^RuinsOfAlph/ } },
  hoenn: { src: `${GITHUB}pret/pokeemerald/master/`, merge: {}, caves: { "petalburg-woods": /^PetalburgWoods$/, "rusturf-tunnel": /^RusturfTunnel$/, "granite-cave": /^GraniteCave_/, "abandoned-ship": /^AbandonedShip/, "new-mauville": /^NewMauville_/, "fiery-path": /^FieryPath$/, "mt-chimney": /^(MtChimney|JaggedPass)$/, "desert-ruins": /^(MirageTower|Route111$)/, "meteor-falls": /^MeteorFalls_/, "weather-institute": /^Route119_WeatherInstitute/, "safari-zone": /^SafariZone_/, "mt-pyre": /^MtPyre_/, "shoal-cave": /^ShoalCave_/, "sky-pillar": /^SkyPillar_/, "victory-road-hoenn": /^VictoryRoad_/ } },
} as const;
/** Nomes de aparência dos jogos que não batem com os nossos arquivos. */
const LOOKS: Record<string, string> = { boy_1: "youngster", boy_2: "boy", boy_3: "youngster", girl_1: "lass", girl_2: "lass", girl_3: "lass", twin: "little_girl", fisherman: "fisher", swimmer_m: "swimmer_m_water", swimmer_f: "swimmer_f_water", man_3: "cooltrainer_m", woman_5: "cooltrainer_f", woman_2: "woman_2", man_5: "man", man_4: "man", tuber_m_swimming: "swimmer_m_water", tuber_m_water: "swimmer_m_water", tuber_m_land: "tuber_m", aqua_member_m: "aqua_member_m", expert_m: "old_man_1", expert_f: "old_woman", school_kid_m: "youngster", maniac: "poke_maniac", swimmer_m_land: "swimmer_m_water", swimmer_f_land: "swimmer_f_water", scientist_1: "scientist", little_girl_1: "little_girl" };
const PER_ROUTE = 5, PER_CAVE = 3, TEAM = 3;

const get = async (url: string) => { for (let attempt = 1; ; attempt++) try { const response = await fetch(url, { signal: AbortSignal.timeout(20_000) }); if (response.status === 404) return null; if (!response.ok) throw new Error(`${response.status} ${url}`); return await response.text(); } catch (error) { if (attempt === 3) throw error; } };
const plain = (name: string) => name.toLowerCase().replace(/♀/g, "f").replace(/♂/g, "m").replace(/^species_/, "").replace(/[^a-z0-9]/g, "");
const DEX = new Map(Array.from({ length: 1025 }, (_, i) => [plain(getPokemonName(i + 1)), i + 1]));
type Party = { name: string; team: number[]; level: number };

/** Times dos treinadores, nos dois formatos usados pelos projetos. */
async function parties(src: string): Promise<Map<string, Party>> {
  const list = new Map<string, Party>(), save = (id: string, name: string, mons: [string, number][]) => { const known = mons.flatMap(([mon, level]) => { const id = DEX.get(plain(mon)); return id ? [[id, level] as const] : []; }); if (known.length) list.set(id, { name: name.trim().split(" ").map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase()).join(" "), team: known.slice(-TEAM).map(([id]) => id), level: Math.max(...known.map(([, level]) => level)) }); };
  const showdown = await get(`${src}src/data/trainers.party`);
  if (showdown) {
    for (const block of showdown.split(/^=== /m).slice(1)) {
      const [head, ...mons] = block.split(/\r?\n\s*\r?\n/), id = head.match(/^(TRAINER_\w+) ===/)?.[1], name = head.match(/^Name: *(.+)$/m)?.[1];
      if (id && name) save(id, name, mons.flatMap((mon) => { const species = mon.trim().match(/^([^@\n(]+)(?:\(([^)]{2,})\))?/), level = Number(mon.match(/^Level: (\d+)/m)?.[1]); return species && level ? [[species[2] ?? species[1], level] as [string, number]] : []; }));
    }
    return list;
  }
  const [trainers, teams] = await Promise.all([get(`${src}src/data/trainers.h`), get(`${src}src/data/trainer_parties.h`)]);
  const byName = new Map([...teams!.matchAll(/ (sParty_\w+)\[\] = \{([\s\S]*?)\n\};/g)].map(([, id, body]) => [id, [...body.matchAll(/\.lvl = (\d+),[\s\S]*?\.species = (SPECIES_\w+)/g)].map(([, level, mon]) => [mon, Number(level)] as [string, number])]));
  for (const [, id, body] of trainers!.matchAll(/\[(TRAINER_\w+)\] =\s*\{([\s\S]*?)\n    \},/g)) save(id, body.match(/\.trainerName = _\("(.*?)"\)/)?.[1] || "?", byName.get(body.match(/sParty_\w+/)?.[0] ?? "") ?? []);
  return list;
}

type Data = { nodes: { id: string; type: string; x: number; y: number }[]; edges: { a: string; b: string; path: [number, number][]; tunnel?: boolean }[] };
export type Row = [place: string, name: string, look: string, x: number, y: number, team: number[], level: number, fromNode?: 1];
const unknown = new Set<string>();
async function region(id: keyof typeof SOURCES) {
  const { src, merge, caves } = SOURCES[id], map: Data = JSON.parse(await readFile(`src/world-data/${id}/map.json`, "utf8"));
  const [groups, layouts, teams, wild, shared] = await Promise.all([get(`${src}data/maps/map_groups.json`).then((text) => JSON.parse(text!)), get(`${src}data/layouts/layouts.json`).then((text) => JSON.parse(text!).layouts), parties(src), get(`${src}src/data/wild_encounters.json`).then((text) => JSON.parse(text!)), get(`${src}data/scripts/trainers.inc`)]);
  const names: string[] = groups.group_order.flatMap((key: string) => groups[key]);
  const scripts = new Map((shared ?? "").split(/\n(?=\w+::)/).map((block) => [block.match(/^(\w+)::/)?.[1], block]));
  const seen = new Set<string>();
  /** Treinadores de um mapa do jogo, na ordem em que aparecem. */
  async function trainersOf(name: string) {
    const [text, own] = await Promise.all([get(`${src}data/maps/${name}/map.json`), get(`${src}data/maps/${name}/scripts.inc`)]);
    if (!text) return { height: 0, list: [] };
    const data = JSON.parse(text), local = new Map([...scripts, ...(own ?? "").split(/\n(?=\w+::)/).map((block) => [block.match(/^(\w+)::/)?.[1], block] as const)]);
    const list = (data.object_events ?? []).flatMap((item: { trainer_type?: string; graphics_id: string; script: string; x: number; y: number }) => {
      if (!item.trainer_type || item.trainer_type === "TRAINER_TYPE_NONE" || item.trainer_type === "0") return [];
      const party = teams.get(local.get(item.script)?.match(/trainerbattle\w* (?:\w+, )??(TRAINER_\w+)/)?.[1] ?? "");
      const raw = item.graphics_id.replace("OBJ_EVENT_GFX_", "").toLowerCase(), look = LOOKS[raw] ?? raw;
      if (!party || seen.has(name + party.name)) return [];
      seen.add(name + party.name);
      if (!KNOWN.has(look)) { unknown.add(raw); return []; }
      return [{ ...party, look, x: item.x, y: item.y }];
    });
    return { height: layouts.find((item: { id: string }) => item.id === data.layout).height as number, list: list as (Party & { look: string; x: number; y: number })[] };
  }
  /** No máximo `most`, espalhados: nunca dois colados. */
  const spread = <T extends { x: number; y: number }>(list: T[], most: number) => { const kept: T[] = []; for (const gap of [9, 5, 2]) for (const item of list) if (kept.length < most && !kept.includes(item) && kept.every((other) => Math.hypot(other.x - item.x, other.y - item.y) >= gap)) kept.push(item); return kept; };

  const rows: Row[] = (await Promise.all(map.nodes.map(async (node): Promise<Row[]> => {
    if (node.type === "route") {
      const parts = (merge as Record<string, readonly string[]>)[node.id] ?? [`Route${node.id.split("-")[1]}`], found = await Promise.all(parts.map(trainersOf));
      // A segunda metade de uma rota partida fica abaixo da primeira (21) ou acima dela (26).
      const list = found.flatMap(({ list }, i) => list.map((item) => ({ ...item, y: item.y + (i ? (node.id === "route-26" ? -found[1].height : found[0].height) : 0) })));
      return spread(list, PER_ROUTE).map((item) => [node.id, item.name, item.look, item.x, item.y, item.team, item.level]);
    }
    const inside = (caves as Record<string, RegExp>)[node.id];
    if (!inside || node.id === "desert-ruins") return [];
    const list = (await Promise.all(names.filter((name) => inside.test(name)).map(trainersOf))).flatMap((item) => item.list);
    // Caverna não tem mapa próprio aqui: os treinadores esperam no caminho que chega até ela.
    const spots = map.edges.filter((edge) => !edge.tunnel && (edge.a === node.id || edge.b === node.id)).flatMap((edge) => { const path = edge.a === node.id ? edge.path : [...edge.path].reverse(), steps: [number, number][] = []; for (let i = 1; i < path.length; i++) { const [x0, y0] = path[i - 1], [x1, y1] = path[i], size = Math.abs(x1 - x0) + Math.abs(y1 - y0); for (let k = 1; k <= size; k++) steps.push([x0 + ((x1 - x0) / size) * k, y0 + ((y1 - y0) / size) * k]); } return [steps[5], steps[10], steps[15]].filter(Boolean); });
    return list.filter((_, i) => i % Math.max(1, Math.floor(list.length / PER_CAVE)) === 0).slice(0, Math.min(PER_CAVE, spots.length)).map((item, i) => [node.id, item.name, item.look, spots[i][0] - node.x, spots[i][1] - node.y, item.team, item.level, 1]);
  }))).flat();

  // ---------- tipos de cada lugar, pelo que aparece ali nos jogos
  const LAND = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1], WATER = [60, 30, 5, 4, 1], everywhere: Record<string, number> = {}, local: Record<string, Record<string, number>> = {};
  const camel = (id: string) => names.find((name) => plain(name) === plain(id.replace("MAP_", ""))) ?? "";
  for (const entry of wild.wild_encounter_groups[0].encounters) {
    const name = camel(entry.map), node = map.nodes.find(({ id }) => (caves as Record<string, RegExp>)[id]?.test(name) || ((merge as Record<string, readonly string[]>)[id] ?? [`Route${id.split("-")[1]}`]).includes(name));
    if (!node) continue;
    for (const [field, rates, scale] of [["land_mons", LAND, 1], ["water_mons", WATER, entry.land_mons ? 0.25 : 1]] as const) entry[field]?.mons.forEach((mon: { species: string }, i: number) => { for (const type of getPokemonTypes(DEX.get(plain(mon.species)) ?? 0) ?? []) { (local[node.id] ??= {})[type] = (local[node.id][type] ?? 0) + rates[i] * scale; everywhere[type] = (everywhere[type] ?? 0) + rates[i] * scale; } });
  }
  // Tipo comum demais na região (normal, voador) pesa menos, para os lugares ficarem diferentes entre si.
  const elements = Object.fromEntries(map.nodes.filter((node) => node.type !== "city").map(({ id }) => [id, Object.entries(local[id] ?? {}).sort(([a, x], [b, y]) => y / Math.sqrt(everywhere[b]) - x / Math.sqrt(everywhere[a])).slice(0, 3).map(([type]) => type)]));
  await mkdir(`src/world-data/${id}`, { recursive: true });
  await writeFile(`src/world-data/${id}/life.json`, `{\n"trainers": [\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n],\n"elements": ${JSON.stringify(elements)}\n}\n`);
  console.log(`${id}: ${rows.length} treinadores em ${new Set(rows.map(([place]) => place)).size} lugares; sem tipos: ${Object.entries(elements).filter(([, types]) => !types.length).map(([id]) => id).join(", ") || "nenhum"}`);
}
const KNOWN = new Set("youngster lass bug_catcher hiker policeman man boy little_boy little_girl woman_1 woman_2 woman_3 old_man_1 old_man_2 old_woman fat_man balding_man scientist rocket_m rocket_f sailor fisher biker rocker beauty camper picnicker poke_maniac black_belt crush_girl swimmer_m_water swimmer_f_water cooltrainer_m cooltrainer_f worker_m gentleman channeler rich_boy tuber_f tuber_m psychic_m hex_maniac ninja_boy pokefan_m pokefan_f running_triathlete_m running_triathlete_f cycling_triathlete_m cycling_triathlete_f reporter_f cameraman aqua_member_m aqua_member_f magma_member_m magma_member_f".split(" "));
async function main() {
  await Promise.all((Object.keys(SOURCES) as (keyof typeof SOURCES)[]).map(region));
  console.log("aparências sem arquivo:", [...unknown].join(", ") || "nenhuma");
}
void main();
