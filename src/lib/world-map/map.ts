import hoenn from "@/world-data/hoenn/map.json";
import johto from "@/world-data/johto/map.json";
import kanto from "@/world-data/kanto/map.json";
import { BOAT_HOURS, KEYS, LOCKS, REGIONS, REGION_IDS, STAMINA, type Key, type Lock, type RegionId } from "./content";

export type Point = [x: number, y: number]; // em quadros de 16px
export type MapNode = { id: string; name: string; type: "city" | "route" | "special"; x: number; y: number };
export type MapEdge = { a: string; b: string; tiles: number; path: Point[]; tunnel?: boolean };
export type RegionMap = { width: number; height: number; slices: number; origins: Record<string, Point>; nodes: MapNode[]; edges: MapEdge[] };
export const MAPS = { kanto, johto, hoenn } as unknown as Record<RegionId, RegionMap>;
// Os nomes dos locais não se repetem entre as regiões, então o local já diz de qual região é.
const EDGES = REGION_IDS.flatMap((region) => MAPS[region].edges);
export const NODES = new Map(REGION_IDS.flatMap((region) => MAPS[region].nodes.map((node) => [node.id, { ...node, region }] as const)));
export const regionOf = (id: string): RegionId => NODES.get(id)?.region ?? "kanto";
export const nameOf = (id: string) => NODES.get(id)?.name ?? id;

const TILES_PER_MINUTE = 4;
export const minutesFor = (tiles: number) => Math.max(1, Math.round(tiles / TILES_PER_MINUTE));

const zoneOf = new Map(Object.values(REGIONS).flatMap((region) => region.zones).flatMap((zone) => zone.places.map((id) => [id, zone.badges] as const)));
/** `badges`: quantas insígnias da região do local. */
export const isRevealed = (id: string, badges: number) => badges >= (zoneOf.get(id) ?? 0);

const DAY = 86_400_000;
const brasilia = (now: number) => (((now - 3 * 3_600_000) % DAY) + DAY) % DAY / 3_600_000; // hora do dia, sem horário de verão
export function boatStatus(now: number): { open: boolean; minutes: number } {
  const hour = brasilia(now), open = BOAT_HOURS.find(([from, to]) => hour >= from && hour < to);
  const next = open ? open[1] : BOAT_HOURS.find(([from]) => from > hour)?.[0] ?? BOAT_HOURS[0][0] + 24;
  return { open: Boolean(open), minutes: Math.ceil((next - hour) * 60) };
}

export const edgeKey = (a: string, b: string) => [a, b].sort().join("~");
/** O que o jogador tem para atravessar as passagens neste momento. */
export type Means = { badges: number; keys: Key[]; team: { name: string; types: string[] }[]; boat: boolean };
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

export type Plan = { stops: { id: string; share: number }[]; points: Point[]; tiles: number; minutes: number; stamina: number; passages: Passage[]; blocked: Passage[] };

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
/** Junta duas partes de um caminho pelas paradas (cada uma vizinha da anterior). */
export const planStops = (ids: string[], means: Means): Plan => along(ids[0], ids.slice(1).map((id, i) => EDGES.find((edge) => edgeKey(edge.a, edge.b) === edgeKey(ids[i], id))!), means);

function along(from: string, edges: MapEdge[], means: Means): Plan {
  const total = edges.reduce((sum, edge) => sum + edge.tiles, 0);
  const stops: Plan["stops"] = [{ id: from, share: 0 }], points: Point[] = [], passages: Passage[] = [];
  let walked = 0, onBoat = false, afoot = 0;
  for (const edge of edges) {
    const forward = edge.a === stops[stops.length - 1].id, gate = passage(edge.a, edge.b, means);
    walked += edge.tiles;
    stops.push({ id: forward ? edge.b : edge.a, share: walked / total });
    points.push(...(forward ? edge.path : [...edge.path].reverse()));
    if (gate && !passages.some((item) => item.lock === gate.lock)) passages.push(gate);
    if (gate?.boat) onBoat = !onBoat; // embarca num porto, desembarca no outro
    if (!onBoat && !gate?.boat) afoot += edge.tiles;
  }
  return { stops, points, tiles: total, minutes: minutesFor(total), stamina: Math.round((afoot / TILES_PER_MINUTE) * STAMINA.perMinute), passages, blocked: passages.filter((item) => item.by === null) };
}

/** Onde alguém está depois de percorrer `share` (0 a 1) do caminho, e para que lado olha (linha da folha de sprites). */
export function positionAt(points: Point[], share: number): { x: number; y: number; direction: 0 | 1 | 2 | 3 } {
  const size = (i: number) => Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  let left = 0;
  for (let i = 1; i < points.length; i++) left += size(i);
  left *= Math.min(1, Math.max(0, share));
  for (let i = 1; i < points.length; i++) {
    const length = size(i);
    if (!length || (left > length && i < points.length - 1)) { left -= length; continue; }
    const [x0, y0] = points[i - 1], dx = points[i][0] - x0, dy = points[i][1] - y0, k = Math.min(1, left / length);
    return { x: x0 + dx * k, y: y0 + dy * k, direction: Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0 };
  }
  const [x, y] = points[points.length - 1];
  return { x, y, direction: 0 };
}
