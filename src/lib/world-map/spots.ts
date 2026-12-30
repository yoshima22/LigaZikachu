// O que dá para clicar dentro de cada local (prédios e pessoas) e as informações dos locais. O texto fica no arquivo de cada região.
import { REGIONS, REGION_IDS } from "./content";
import type { Region, Spot } from "./kit";
import { NODES, MAPS, regionOf } from "./map";
import { RESIDENTS } from "./residents";

export type { Spot } from "./kit";

/** Canto do mapa do local; prédios de lugares sem mapa próprio contam do ponto. */
const cornerOf = (place: string) => { const node = NODES.get(place)!; return MAPS[regionOf(place)].origins[place] ?? [node.x, node.y]; };
export const SPOTS: Spot[] = [...REGION_IDS.flatMap((region) => Object.keys(REGIONS[region].rows)), ...Object.keys(RESIDENTS)].filter((place, i, all) => all.indexOf(place) === i).flatMap((place) => [...(REGIONS[regionOf(place)].rows[place] ?? []), ...(RESIDENTS[place] ?? [])].map(([kind, x, y, name, look, owner, line, about], i) => ({ id: `${place}#${i}`, place, kind, name, look, owner, line, about, x: cornerOf(place)[0] + x, y: cornerOf(place)[1] + y })));
export const SPOT_BY_ID = new Map(SPOTS.map((spot) => [spot.id, spot]));
export const spotsIn = (place: string) => SPOTS.filter((spot) => spot.place === place);
export const trainerSpot = (npcId: string) => {
  const place = npcId.split(":")[0], found = NODES.has(place) && REGIONS[regionOf(place)].trainers[npcId];
  if (!found) return null;
  const [look, x, y, fromNode] = found, node = NODES.get(place)!, [left, top] = fromNode ? [node.x, node.y] : cornerOf(place);
  return { look, x: left + x, y: top + y };
};
export const lookUrl = (look: string) => `/mundo/gente/${look}.png`;
export const leaderUrl = (id: string) => `/mundo/lideres/${id}.png`;
export const badgeUrl = (id: string) => `/mundo/insignias/${id}.png`;
export const INFO: Region["info"] = Object.assign({}, ...Object.values(REGIONS).map((region) => region.info));
