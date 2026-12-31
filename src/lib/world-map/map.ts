import hoenn from "@/world-data/hoenn/map.json";
import johto from "@/world-data/johto/map.json";
import kanto from "@/world-data/kanto/map.json";
import hoennLanes from "@/world-data/hoenn/lanes.json";
import johtoLanes from "@/world-data/johto/lanes.json";
import kantoLanes from "@/world-data/kanto/lanes.json";
import { BOAT_DAY, EFFORT, HUNT, HUNT_LEVELS, KEYS, LINES, LOCKS, REGIONS, REGION_IDS, SEARCH, SEARCH_DROPS, SPEED, STAMINA, type ItemId, type Key, type Line, type Lock, type Port, type RegionId } from "./content";

export type Point = [x: number, y: number]; // em quadros de 16px
export type MapNode = { id: string; name: string; type: "city" | "route" | "special"; x: number; y: number };
export type MapEdge = { a: string; b: string; tiles: number; path: Point[]; under?: number[]; water?: Span[] }; // `under`: segmentos do caminho que passam por dentro de portões, cavernas e túneis
/** Trecho de um caminho dentro da água, em quadros desde o começo dele. */
type Span = [start: number, end: number];
export type RegionMap = { width: number; height: number; slices: number; origins: Record<string, Point>; nodes: MapNode[]; edges: MapEdge[] };
export const MAPS = { kanto, johto, hoenn } as unknown as Record<RegionId, RegionMap>;
// Os nomes dos locais não se repetem entre as regiões, então o local já diz de qual região é.
const EDGES = REGION_IDS.flatMap((region) => MAPS[region].edges);
export const NODES = new Map(REGION_IDS.flatMap((region) => MAPS[region].nodes.map((node) => [node.id, { ...node, region }] as const)));
export const regionOf = (id: string): RegionId => NODES.get(id)?.region ?? "kanto";
export const nameOf = (id: string) => NODES.get(id)?.name ?? id;

const zoneOf = new Map(Object.values(REGIONS).flatMap((region) => region.zones).flatMap((zone) => zone.places.map((id) => [id, zone.badges] as const)));
/** O que se acha em cada local. `chance` de achar um mascote e `coins` de achar moedas em vez de item, de 0 a 1; `drops` é o peso de cada item. O painel do admin muda estes valores (edit.ts). */
export type Tuning = { min: number; max: number; chance: number; coins: number; drops: Partial<Record<ItemId, number>> };
export const TUNING: Record<string, Tuning> = Object.fromEntries([...NODES.keys()].map((id) => { const [min, max] = HUNT_LEVELS[zoneOf.get(id) ?? 0]; return [id, { min, max, chance: HUNT.chance, coins: SEARCH.coins, drops: SEARCH_DROPS }]; }));
/** Níveis que aparecem nas buscas de um local. */
export const levelsAt = (id: string): [min: number, max: number] => [TUNING[id].min, Math.max(TUNING[id].min, TUNING[id].max)];
/** `badges`: quantas insígnias da região do local. */
export const isRevealed = (id: string, badges: number) => badges >= (zoneOf.get(id) ?? 0);

export const edgeKey = (a: string, b: string) => [a, b].sort().join("~");
const edgeOf = (a: string, b: string) => EDGES.find((edge) => edgeKey(edge.a, edge.b) === edgeKey(a, b))!;
/** Caminho de uma ligação no sentido de `from`. */
const pathFrom = (edge: MapEdge, from: string) => (edge.a === from ? edge.path : [...edge.path].reverse());
const waterFrom = (edge: MapEdge, from: string) => (edge.a === from ? edge.water : edge.water?.map(([start, end]): Span => [edge.tiles - end, edge.tiles - start]).reverse());
const UNDER = new Set(EDGES.flatMap((edge) => (edge.under ?? []).flatMap((i) => [`${edge.path[i]}~${edge.path[i + 1]}`, `${edge.path[i + 1]}~${edge.path[i]}`])));
/** Se o segmento entre duas pontas seguidas de um caminho passa por dentro de um portão, caverna ou túnel. */
export const isUnder = (from: Point, to: Point) => UNDER.has(`${from}~${to}`);
/** Locais que ficam no meio da água. */
const AFLOAT = new Set(EDGES.flatMap((edge) => [edge.a, edge.b].filter((id) => waterFrom(edge, id)?.[0][0] === 0)));
export const isAfloat = (id: string) => AFLOAT.has(id);

// ---------- horários dos barcos
const MINUTE = 60_000, DAY = 86_400_000, OPENS = BOAT_DAY[0] * 60, SERVICE = (BOAT_DAY[1] - BOAT_DAY[0]) * 60;
const midnight = (now: number) => Math.floor((now - 180 * MINUTE) / DAY) * DAY + 180 * MINUTE; // meia-noite de Brasília, sem horário de verão
/** Um barco que vai e volta: cada travessia dura `minutes` e outra começa a cada `half`. As de número par saem da primeira ponta. */
type Shuttle = { minutes: number; half: number };
const crossings = ({ half }: Shuttle) => Math.floor(SERVICE / half / 2) * 2; // par: o barco dorme onde acordou
/** Próxima hora em que o barco passa por um ponto, `after` minutos depois de sair da ponta. `end`: 0 vai, 1 volta. */
function nextPass(shuttle: Shuttle, end: 0 | 1, after: number, now: number): number {
  for (let day = midnight(now); ; day += DAY) for (let i = end; i < crossings(shuttle); i += 2) {
    const time = day + (OPENS + i * shuttle.half + after) * MINUTE;
    if (time >= now - 600) return time; // folga de arredondamento
  }
}
const passes = (shuttle: Shuttle, end: 0 | 1, after: number, now: number) => Array.from({ length: crossings(shuttle) / 2 }, (_, i) => midnight(now) + (OPENS + (i * 2 + end) * shuttle.half + after) * MINUTE);
/** Onde o barco está agora. `end`: de que ponta partiu a travessia atual ou, parado, em que ponta está. */
function shuttleNow(shuttle: Shuttle, now: number): { sailing: boolean; end: 0 | 1; share: number; left: number } {
  const minute = (now - midnight(now)) / MINUTE - OPENS, index = Math.floor(minute / shuttle.half), since = minute - index * shuttle.half;
  if (minute < 0 || index >= crossings(shuttle)) return { sailing: false, end: 0, share: 0, left: (nextPass(shuttle, 0, 0, now) - now) / MINUTE };
  const end = (index % 2) as 0 | 1;
  if (since < shuttle.minutes) return { sailing: true, end, share: since / shuttle.minutes, left: shuttle.minutes - since };
  const here = end ? 0 : 1;
  return { sailing: false, end: here, share: 0, left: (nextPass(shuttle, here, 0, now) - now) / MINUTE };
}

export type Course = Line & Shuttle & { lanes: Point[][]; tiles: number; at: number[] }; // `at`: quadros desde a primeira ponta até cada parada; `lanes`: por onde o barco navega em cada trecho
const LANES = { ...kantoLanes, ...johtoLanes, ...hoennLanes } as unknown as Record<string, Point[][]>;
export const COURSES: Course[] = LINES.map((line) => {
  const at = [0];
  for (let i = 1; i < line.via.length; i++) { const edge = edgeOf(line.via[i - 1], line.via[i]); at.push(at[i - 1] + edge.tiles); }
  const tiles = at[at.length - 1], minutes = tiles / SPEED.boat;
  return { ...line, lanes: LANES[line.id], tiles, at, minutes, half: Math.ceil((minutes + 6) / 10) * 10 };
});
const COURSE = new Map(COURSES.map((course) => [course.id, course]));
/** Rota pela água entre duas paradas vizinhas de um barco. */
const laneFrom = ({ via, lanes }: Course, from: string, to: string) => { const [a, b] = [via.indexOf(from), via.indexOf(to)]; return a < b ? lanes[a] : [...lanes[b]].reverse(); };
const afterOf = (course: Course, stop: number, end: 0 | 1) => (end ? course.tiles - course.at[stop] : course.at[stop]) / SPEED.boat;

/** Quadro de horários de um ponto: cada barco que passa ali, para onde vai, quando e em quanto tempo chega. */
export type Sailing = { line: Course; to: string; next: number; minutes: number; times: number[] };
export const sailingsAt = (place: string, now: number): Sailing[] => COURSES.flatMap((line) => {
  const stop = line.via.indexOf(place), last = line.via.length - 1;
  return stop < 0 ? [] : ([0, 1] as const).filter((end) => stop !== (end ? 0 : last)).map((end) => { const after = afterOf(line, stop, end); return { line, to: line.via[end ? 0 : last], next: nextPass(line, end, after, now), minutes: line.minutes - after, times: passes(line, end, after, now) }; });
});
export type Boat = { line: Course; x: number; y: number; direction: 0 | 1 | 2 | 3; side: 1 | 2; sailing: boolean; to: string; left: number }; // `side`: para que lado fica o destino, para barcos que só têm desenho de lado
/** Barcos de uma região neste instante. Parado, `to` é o próximo destino e `left` o tempo até sair. */
export const boatsNow = (region: RegionId, now: number): Boat[] => COURSES.filter((line) => line.region === region).map((line) => {
  const { sailing, end, share, left } = shuttleNow(line, now), done = sailing ? (end ? 1 - share : share) : end;
  // Passa em cada parada na hora marcada, seja qual for o tamanho da rota pela água.
  const at = (tiles: number) => { const leg = line.at.findIndex((stop, i) => i > 0 && (tiles <= stop || i === line.lanes.length)) - 1; return positionAt(line.lanes[leg], (tiles - line.at[leg]) / (line.at[leg + 1] - line.at[leg])); };
  // A proa segue o rumo geral, sem girar a cada curva curta. O desenho de lado tem preferência: numa diagonal exata, os dois lados empatam e o barco ficaria trocando de desenho sem parar.
  const tile = done * line.tiles, spot = at(tile), back = at(tile - 12), front = at(tile + 12), sign = end ? -1 : 1, dx = (front.x - back.x) * sign, dy = (front.y - back.y) * sign;
  return { line, ...spot, direction: Math.abs(dx) * 1.7 > Math.abs(dy) ? (dx > 0 ? 2 : 1) : dy > 0 ? 0 : 3, side: (line.lanes.at(-1)!.at(-1)![0] > line.lanes[0][0][0]) === (end === 0) ? 2 : 1, sailing, to: line.via[end ? 0 : line.via.length - 1], left };
});
const shipOf = (port: Port): Shuttle | null => port.ship ? { minutes: port.minutes, half: port.ship.every } : null;
/** Quando sai o próximo navio entre regiões; trem e trilha saem na hora. */
export const portLeaves = (port: Port, from: string, now: number) => { const ship = shipOf(port); return ship ? nextPass(ship, port.ends[0] === from ? 0 : 1, 0, now) : now; };
export const portTimes = (port: Port, from: string, now: number) => { const ship = shipOf(port); return ship ? passes(ship, port.ends[0] === from ? 0 : 1, 0, now) : []; };
/** Navio visto de um porto: `away` vai de 0 (encostado) a 1 (sumiu no mar), nos primeiros e últimos minutos da travessia. */
export function shipAt(port: Port, place: string, now: number): { away: number; leaving: boolean } | null {
  const ship = shipOf(port), SHOWN = 3;
  if (!ship || !port.ship!.docks[place]) return null;
  const { sailing, end, share, left } = shuttleNow(ship, now), mine = port.ends[0] === place ? 0 : 1;
  if (!sailing) return end === mine ? { away: 0, leaving: false } : null;
  const minutes = end === mine ? share * ship.minutes : left;
  return minutes < SHOWN ? { away: minutes / SHOWN, leaving: end === mine } : null;
}

/** O que o jogador tem para atravessar as passagens neste momento. */
export type Means = { badges: number; keys: Key[]; team: { name: string; types: string[] }[]; boat: boolean; now: number; fast?: boolean }; // `boat`: pode pagar a passagem; `fast`: pedala no ritmo rápido
export type Passage = { lock: Lock; by: string | null; boat: boolean };
export function passage(a: string, b: string, means: Means): Passage | null {
  const lock = LOCKS[edgeKey(a, b)];
  if (!lock) return null;
  const helper = means.team.find((mascot) => lock.types?.some((type) => mascot.types.includes(type)));
  if (lock.key && means.keys.includes(lock.key)) return { lock, by: KEYS[lock.key].name, boat: false };
  if (helper) return { lock, by: helper.name, boat: false };
  if (lock.boat && means.boat) return { lock, by: "Barco", boat: true };
  return { lock, by: null, boat: false };
}

/** Um trecho entre dois pontos vizinhos. `start` e `end` são minutos desde a partida; entre o fim de um trecho e o começo do seguinte se espera o barco. */
export type Leg = { from: string; to: string; points: Point[]; tiles: number; by: keyof typeof SPEED; line?: string; water?: Span[]; start: number; end: number };
export type Plan = { legs: Leg[]; points: Point[]; minutes: number; stamina: number; passages: Passage[]; blocked: Passage[] };

function search(from: string, to: string, usable: (edge: MapEdge) => boolean): MapEdge[] | null {
  const best = new Map([[from, 0]]), came = new Map<string, MapEdge>(), open = new Set([from]);
  while (open.size) {
    const id = [...open].reduce((a, b) => (best.get(b)! < best.get(a)! ? b : a));
    open.delete(id);
    if (id === to) break;
    for (const edge of EDGES) {
      if ((edge.a !== id && edge.b !== id) || !usable(edge)) continue;
      const next = edge.a === id ? edge.b : edge.a, total = best.get(id)! + edge.tiles;
      if (total < (best.get(next) ?? Infinity)) { best.set(next, total); came.set(next, edge); open.add(next); }
    }
  }
  if (!best.has(to)) return null;
  const edges: MapEdge[] = [];
  for (let id = to; id !== from;) { const edge = came.get(id)!; edges.unshift(edge); id = edge.a === id ? edge.b : edge.a; }
  return edges;
}

/** Caminho mais curto pelo que está liberado. Sem saída, devolve o caminho bloqueado com o que falta. */
export function planTrip(from: string, to: string, means: Means): Plan | null {
  const known = (edge: MapEdge) => isRevealed(edge.a, means.badges) && isRevealed(edge.b, means.badges);
  const free = (edge: MapEdge) => { const gate = passage(edge.a, edge.b, means); return !gate || gate.by !== null; };
  // Quem não precisa de barco tem preferência: o barco custa moeda.
  const dry = (edge: MapEdge) => !passage(edge.a, edge.b, means)?.boat;
  const edges = search(from, to, (edge) => known(edge) && free(edge) && dry(edge)) ?? search(from, to, (edge) => known(edge) && free(edge)) ?? search(from, to, known);
  return edges?.length ? along(from, edges, means) : null;
}
/** Quantas ligações seguidas do caminho um mesmo barco cobre a partir da posição `i`, no melhor caso. */
function rideFrom(ids: string[], i: number): { line: Course; count: number } | null {
  let best: { line: Course; count: number } | null = null;
  for (const line of COURSES) {
    const stop = line.via.indexOf(ids[i]), step = line.via[stop + 1] === ids[i + 1] ? 1 : -1;
    let count = 0;
    while (stop >= 0 && i + count + 1 < ids.length && line.via[stop + step * (count + 1)] === ids[i + count + 1]) count++;
    if (count > (best?.count ?? 0)) best = { line, count };
  }
  return best;
}
/** Balseiro: leva na hora, pelo preço de um barco, onde a passagem aceita barco mas nenhuma linha passa. */
const RAFT = "balsa";

function along(from: string, edges: MapEdge[], means: Means): Plan {
  const ids = edges.reduce((list, edge) => [...list, edge.a === list[list.length - 1] ? edge.b : edge.a], [from]), gates = edges.map((edge) => passage(edge.a, edge.b, means)), legs: Leg[] = [];
  for (let i = 0; i < edges.length;) {
    const ride = rideFrom(ids, i), aboard = ride && gates.slice(i, i + ride.count).some((gate) => gate?.boat) ? ride : null;
    for (const stop = i + (aboard?.count ?? 1); i < stop; i++) legs.push({
      from: ids[i], to: ids[i + 1], points: aboard ? laneFrom(aboard.line, ids[i], ids[i + 1]) : pathFrom(edges[i], ids[i]), tiles: edges[i].tiles, start: 0, end: 0,
      ...(aboard ? { by: "boat", line: aboard.line.id } : { by: edges[i].water ? "surf" : means.keys.includes("bicicleta") ? (means.fast ? "sprint" : "bike") : "foot", ...(edges[i].water && { water: waterFrom(edges[i], ids[i]) }), ...(gates[i]?.boat && { line: RAFT }) }), // ponytail: quem surfa um trecho anda o resto dele a pé, sem bicicleta
    });
  }
  const timed = schedule(legs, means.now), passages = gates.filter((gate, i): gate is Passage => gate !== null && gates.findIndex((item) => item?.lock === gate.lock) === i);
  return { legs: timed, points: legs.flatMap((leg) => leg.points), minutes: timed[timed.length - 1].end, stamina: effortOf(legs), passages, blocked: passages.filter((item) => item.by === null) };
}

/** Stamina gasta em alguns trechos; de barco não se gasta. */
export const effortOf = (legs: Leg[]) => Math.round(legs.reduce((sum, leg) => sum + (leg.tiles / SPEED.foot) * EFFORT[leg.by], 0) * STAMINA.perMinute);

/** Põe hora em cada trecho, esperando os barcos. Os que começaram até o minuto `done` ficam como estão. `departure`: quando foi o minuto zero. */
export function schedule(legs: Leg[], departure: number, done = -1): Leg[] {
  let clock = 0;
  return legs.map((leg) => {
    if (leg.start <= done) { clock = leg.end; return leg; }
    clock = Math.max(clock, done);
    if (leg.by === "boat") {
      const course = COURSE.get(leg.line!)!, stop = course.via.indexOf(leg.from), end = course.via.indexOf(leg.to) > stop ? 0 : 1;
      clock = Math.max(clock, (nextPass(course, end, afterOf(course, stop, end), departure + clock * MINUTE) - departure) / MINUTE);
    }
    const start = clock;
    clock += leg.tiles / SPEED[leg.by];
    return { ...leg, start, end: clock };
  });
}
/** Em que trecho e lugar a viagem está em um minuto. Antes de `start` se espera o barco no ponto de partida do trecho. */
export function placeOn(legs: Leg[], minute: number) {
  const index = Math.max(0, legs.findIndex((leg) => leg.end > minute)), leg = minute >= legs[legs.length - 1].end ? legs[legs.length - 1] : legs[index];
  const waiting = minute < leg.start, share = Math.min(1, Math.max(0, (minute - leg.start) / Math.max(0.001, leg.end - leg.start)));
  const tile = share * leg.tiles, wet = waiting ? isAfloat(leg.from) : leg.by === "surf" && (leg.water?.some(([start, end]) => tile >= start && tile <= end) ?? true);
  return { leg, waiting, wet, ...positionAt(leg.points, share) };
}

/** Onde alguém está depois de percorrer `share` (0 a 1) do caminho, e para que lado olha (linha da folha de sprites). */
export function positionAt(points: Point[], share: number): { x: number; y: number; direction: 0 | 1 | 2 | 3; under: boolean } {
  const size = (i: number) => Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  let left = 0;
  for (let i = 1; i < points.length; i++) left += size(i);
  left *= Math.min(1, Math.max(0, share));
  for (let i = 1; i < points.length; i++) {
    const length = size(i);
    if (!length || (left > length && i < points.length - 1)) { left -= length; continue; }
    const [x0, y0] = points[i - 1], dx = points[i][0] - x0, dy = points[i][1] - y0, k = Math.min(1, left / length);
    return { x: x0 + dx * k, y: y0 + dy * k, direction: Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0, under: isUnder(points[i - 1], points[i]) };
  }
  const [x, y] = points[points.length - 1];
  return { x, y, direction: 0, under: false };
}
