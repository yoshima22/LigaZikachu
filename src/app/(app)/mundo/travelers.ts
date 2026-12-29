import { useEffect, useState } from "react";
import { randomTrainer, type Trainer } from "@/lib/trainer-creator/trainer";
import { KEYS, REGIONS, type Key, type RegionId } from "@/lib/world-map/content";
import type { Mascot } from "@/lib/world-map/game";
import { SAMPLES } from "@/lib/world-map/samples";
import { MAPS, NODES, regionOf, planTrip, positionAt, type Means, type Point } from "@/lib/world-map/map";

/** Treinadores de exemplo que passeiam pelo mapa, no lugar dos jogadores de verdade. */
export type Traveler = { id: string; name: string; trainer: Trainer; at: string; badges: number; team: Mascot[]; trip: { points: Point[]; to: string; minutes: number } | null; since: number; rest: number };
const NAMES = ["Bento", "Lívia", "Caco", "Yasmin", "Téo", "Marina", "Dudu", "Nina", "Ravi", "Sol", "Gael", "Iara", "Otto", "Malu", "Zeca", "Bia", "Nico", "Lara", "Tom", "Cora", "Davi", "Flor", "Igor", "Jade", "Kauê", "Lis", "Maia", "Noel", "Olga", "Pilar", "Quim", "Rosa", "Saulo", "Tainá", "Ugo", "Vera"];
// Um em cada três não sai da cidade, para sempre haver lista cheia e com quem trocar.
const settled = (region: RegionId) => { const { hub, gyms, start } = REGIONS[region]; return [...Array<string>(8).fill(hub), gyms[0].place, gyms[0].place, start, start]; };
const OPEN: Means = { badges: 8, keys: Object.keys(KEYS) as Key[], team: [{ name: "", types: ["water"] }], boat: true, now: 0 };
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
const MINUTE = 60_000;

function advance(traveler: Traveler, now: number): Traveler {
  if (traveler.since > now) return { ...traveler, since: now }; // o relógio de teste voltou
  const { trip } = traveler, elapsed = (now - traveler.since) / MINUTE;
  if (trip) return elapsed < trip.minutes ? traveler : { ...traveler, at: trip.to, trip: null, since: now, rest: 10 + Math.random() * 60 };
  if (elapsed < traveler.rest) return traveler;
  const to = pick(MAPS[regionOf(traveler.at)].edges.flatMap((edge) => (edge.a === traveler.at ? edge.b : edge.b === traveler.at ? edge.a : [])));
  const plan = planTrip(traveler.at, to, OPEN);
  return { ...traveler, since: now, trip: plan && { points: plan.points, to, minutes: plan.minutes } };
}
export function spotOf(traveler: Traveler, now: number) {
  if (traveler.trip) return { ...positionAt(traveler.trip.points, (now - traveler.since) / MINUTE / traveler.trip.minutes), moving: true };
  const { x, y } = NODES.get(traveler.at)!;
  return { x, y, direction: 0 as const, moving: false };
}
export function useTravelers(now: number, region: RegionId) {
  const [list, setList] = useState<Traveler[]>([]);
  const ready = now > 0;
  // Sorteio só no navegador, para não divergir do HTML do servidor.
  useEffect(() => { if (ready) setList(NAMES.map((name, i) => ({ id: `bot-${i}`, name, trainer: randomTrainer(), badges: Math.floor(Math.random() * 9), team: [...SAMPLES].sort(() => Math.random() - 0.5).slice(0, 3 + Math.floor(Math.random() * 4)), at: i % 3 ? pick(MAPS[region].nodes).id : settled(region)[i / 3], trip: null, since: Number.MAX_SAFE_INTEGER, rest: i % 3 ? Math.random() * 40 : Infinity }))); }, [ready, region]);
  useEffect(() => { setList((old) => { const next = old.map((item) => advance(item, now)); return next.some((item, i) => item !== old[i]) ? next : old; }); }, [now]);
  return list;
}
