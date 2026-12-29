// Conteúdo do modo Mapa (protótipo). Tudo aqui vale só dentro do modo: não mexe em ZikaCoin, itens nem mascotes da liga.

import type { StatusKind } from "@/lib/abilities/status";
import { HOENN } from "./hoenn";
import { JOHTO } from "./johto";
import { KANTO } from "./kanto";
import type { Gym, Npc, Region } from "./kit";

export type { Gym, Lock, Npc, Rule } from "./kit";

// ---------- itens
export const KEYS = {
  lanterna: { name: "Lanterna", text: "Ilumina cavernas escuras.", price: 120 },
  facao: { name: "Facão de trilha", text: "Abre trilhas fechadas pelo mato alto.", price: 120 },
  flauta: { name: "Flauta", text: "Acorda o Snorlax que dorme nas rotas 12 e 16.", price: 180 },
  cha: { name: "Chá gelado", text: "O que os guardas de Saffron mais querem.", price: 150 },
  regador: { name: "Regador", text: "Espanta a árvore esquisita da Rota 36.", price: 150 },
  casaco: { name: "Casaco térmico", text: "Aguenta o frio do Ice Path.", price: 200 },
  picareta: { name: "Picareta", text: "Quebra as pedras que fecham estradas e túneis.", price: 160 },
  oculos: { name: "Óculos de areia", text: "Protege os olhos na tempestade do deserto.", price: 130 },
  detector: { name: "Detector", text: "Mostra o Kecleon invisível que fecha a Rota 120.", price: 180 },
} as const;
export type Key = keyof typeof KEYS;

export type Effect =
  | { kind: "heal"; share: number } | { kind: "healAll"; share: number } | { kind: "revive"; share: number } | { kind: "cure"; only?: StatusKind[] }
  | { kind: "stamina"; amount: number } | { kind: "repel" } | { kind: "escape" } | { kind: "hurry"; share: number };
export type Item = { name: string; text: string; price: number; effect: Effect };
export const ITEMS = {
  pocao: { name: "Poção", text: "Recupera 40% da vida de um mascote.", price: 30, effect: { kind: "heal", share: 0.4 } },
  superpocao: { name: "Super Poção", text: "Recupera 80% da vida de um mascote.", price: 65, effect: { kind: "heal", share: 0.8 } },
  reviver: { name: "Reviver", text: "Levanta um mascote desmaiado com metade da vida.", price: 90, effect: { kind: "revive", share: 0.5 } },
  orvalho: { name: "Frasco de orvalho", text: "Recupera 30% da vida do time inteiro.", price: 95, effect: { kind: "healAll", share: 0.3 } },
  cinza: { name: "Cinza vulcânica", text: "Recupera 60% da vida do time inteiro.", price: 170, effect: { kind: "healAll", share: 0.6 } },
  antidoto: { name: "Antídoto", text: "Cura veneno e queimadura de um mascote.", price: 25, effect: { kind: "cure", only: ["POISON", "BURN"] } },
  curatotal: { name: "Cura Total", text: "Cura qualquer estado alterado de um mascote.", price: 55, effect: { kind: "cure" } },
  lanche: { name: "Lanche de viagem", text: "Devolve 25 de stamina.", price: 35, effect: { kind: "stamina", amount: 25 } },
  marmita: { name: "Marmita do montanhista", text: "Devolve 60 de stamina.", price: 75, effect: { kind: "stamina", amount: 60 } },
  repelente: { name: "Repelente", text: "Na próxima viagem, nenhum treinador intercepta você.", price: 45, effect: { kind: "repel" } },
  corda: { name: "Corda de fuga", text: "Volta na hora ao último ponto com baú. Funciona até no meio da viagem.", price: 60, effect: { kind: "escape" } },
  apito: { name: "Apito de carona", text: "Corta pela metade o tempo que falta da viagem atual.", price: 80, effect: { kind: "hurry", share: 0.5 } },
} satisfies Record<string, Item>;
export type ItemId = keyof typeof ITEMS;
export const BAG_SIZE = 12;
export const START_BAG: Partial<Record<ItemId, number>> = { pocao: 2, lanche: 1 };
export const START_COINS = 200;

/** Iniciais de Johto: exclusivos da aventura, sobem 1 nível por treinador ou líder vencido e evoluem no caminho. */
export const STARTERS = [
  { line: [[1, 152], [16, 153], [32, 154]], role: "GUARDIAN", personality: "SERENE", spread: [0.18, 0.16, 0.2, 0.2, 0.26] },
  { line: [[1, 155], [14, 156], [36, 157]], role: "ATTACKER", personality: "COMPETITIVE", spread: [0.26, 0.24, 0.13, 0.19, 0.18] },
  { line: [[1, 158], [18, 159], [30, 160]], role: "DUELIST", personality: "PROUD", spread: [0.27, 0.15, 0.12, 0.18, 0.28] },
] as const;
export const STARTER_LEVEL = 5;

// ---------- regiões
export type RegionId = "kanto" | "johto" | "hoenn";
export const REGIONS: Record<RegionId, Region> = { kanto: KANTO, johto: JOHTO, hoenn: HOENN };
export const REGION_IDS = Object.keys(REGIONS) as RegionId[];
const all = Object.values(REGIONS), merge = <T,>(of: (region: Region) => Record<string, T>): Record<string, T> => Object.assign({}, ...all.map(of));
export const GYMS: Gym[] = all.flatMap((region) => region.gyms);
export const NPCS: Npc[] = all.flatMap((region) => region.npcs);
export const NPC_BY_ID = new Map<string, Npc>([...NPCS, ...GYMS].map((item) => [item.id, item]));
export const PLACES = merge((region) => region.places), LOCKS = merge((region) => region.locks);
export const soldAt = (key: Key, region: RegionId) => { const sells = (places: Region["places"]) => Object.keys(places).find((id) => places[id].keys?.includes(key)); return sells(REGIONS[region].places) ?? sells(PLACES)!; };

/** Ligações entre regiões, nos dois sentidos. Para usar, o destino precisa estar aberto e fora da névoa. */
export type Port = { ends: [string, string]; name: string; text: string; coins: number; minutes: number };
export const PORTS: Port[] = [
  { ends: ["viridian-city", "new-bark-town"], name: "Portão da Liga", text: "A trilha a pé entre Kanto e Johto.", coins: 0, minutes: 45 },
  { ends: ["saffron-city", "goldenrod-city"], name: "Trem Magnético", text: "O jeito mais rápido de ir de Saffron a Goldenrod.", coins: 80, minutes: 10 },
  { ends: ["vermilion-city", "olivine-city"], name: "Navio S.S. Aqua", text: "Liga os portos de Vermilion e Olivine.", coins: 60, minutes: 25 },
  { ends: ["olivine-city", "littleroot-town"], name: "Navio para Hoenn", text: "Cruza o mar entre Olivine e Hoenn. O último trecho é de caminhão de mudança.", coins: 100, minutes: 60 },
];

/** Horários de Brasília em que há barco, [abre, fecha). */
export const BOAT_HOURS: [number, number][] = [[7, 9], [12, 14], [18, 22]];
export const BOAT_FARE = 40;

// ---------- stamina e viagem
export const STAMINA = { max: 100, minutesPerPoint: 5, perMinute: 1.5 };
export const SEARCH = { stamina: 8, hours: 12 };
export const FLEE_STAMINA = 10;
export const INTERCEPT_CHANCE = 0.55;
