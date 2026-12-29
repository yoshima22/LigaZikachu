// Tipos e atalhos para escrever o conteúdo de uma região (kanto.ts, johto.ts, hoenn.ts).
import type { StatusKind } from "@/lib/abilities/status";
import type { ItemId, Key, RegionId } from "./content";

/** Exigências para entrar e condições para a vitória valer. Um treinador pode ter várias. */
export type Rule =
  | { kind: "ban"; types: string[] }
  | { kind: "needType"; types: string[] } // pelo menos um mascote de um destes tipos
  | { kind: "maxLevel"; max: number }
  | { kind: "personality"; any: string[] } // pelo menos um mascote com uma destas personalidades
  | { kind: "roles"; only: string[] } // todos precisam usar uma destas posturas
  | { kind: "distinctTypes" }
  | { kind: "distinctRoles" }
  | { kind: "minPicks"; min: number }
  | { kind: "startStatus"; status: StatusKind }
  | { kind: "quiz"; penalty: number }
  | { kind: "hp"; min: number } // terminar com pelo menos esta parte da vida do time
  | { kind: "rounds"; max: number }
  | { kind: "survivors"; min: number };

export type Npc = { id: string; place: string; name: string; intro: string; team: number[]; tier: "easy" | "hard" | "leader"; coins: number; rules?: Rule[]; intercepts?: boolean };
export type Gym = Npc & { tier: "leader"; type: string; rules: Rule[] };

export const npc = (place: string, name: string, team: number[], intro: string, extra: Partial<Npc> = {}): Npc => ({ id: `${place}:${name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]+/g, "-")}`, place, name, team, intro, tier: "easy", coins: 60 + team.length * 20, intercepts: true, ...extra });

/** `soon`: o que ainda vai abrir no local. */
export type Place = { center?: boolean; market?: ItemId[]; keys?: Key[]; soon?: string };

/** Passa quem tiver o item-chave, ou um mascote de um dos tipos no time, ou embarcar no horário do barco. */
export type Lock = { reason: string; key?: Key; types?: string[]; boat?: boolean };
export const lock = (edges: string[], value: Lock) => edges.map((id) => [id, value] as const);

export type SpotKind = "center" | "market" | "gym" | "house" | "person" | "trainer";
export type Spot = { id: string; place: string; kind: SpotKind; name: string; look?: string; owner?: string; line?: string; about?: string; x: number; y: number };
export type Row = [kind: SpotKind, x: number, y: number, name: string, look: string, owner: string, line: string, about?: string];

export const NURSE = "Pode deixar comigo. Em um instante seu time estará novo em folha!";
export const center = (x: number, y: number): Row => ["center", x, y, "Centro Pokémon", "nurse", "Enfermeira Joy", NURSE];
export const market = (x: number, y: number, line = "Bem-vindo! Dê uma olhada nas prateleiras."): Row => ["market", x, y, "Mercado Pokémon", "clerk", "Atendente", line];
export const gym = (x: number, y: number): Row => ["gym", x, y, "Ginásio", "gym_guy", "Conselheiro do ginásio", "Fala, futuro campeão! Leia as regras antes de entrar."];
export const person = (x: number, y: number, look: string, name: string, line: string): Row => ["person", x, y, name, look, name, line];
/** Aparência e posição de um treinador. Sem mapa próprio (cavernas), a posição conta do ponto do local. */
export type TrainerSpot = [look: string, x: number, y: number, fromNode?: true];

export type Region = {
  name: string; start: string; hub: string; goal: string; // onde se começa, onde se juntam os jogadores e o destino final
  needs?: RegionId; // região que precisa estar completa antes
  gyms: Gym[]; // na ordem em que precisam ser vencidos
  npcs: Npc[]; // cada um luta até ser vencido uma vez
  places: Record<string, Place>;
  zones: { badges: number; name: string; places: string[] }[]; // insígnias da região para o local aparecer; o resto aparece desde o começo
  locks: Record<string, Lock>;
  // Posições em quadros, contadas do canto do mapa original (portas dos prédios, lugar das pessoas).
  // Lemas e fatos seguem as placas e os jogos oficiais, com texto próprio. As falas são da liga.
  rows: Record<string, Row[]>; trainers: Record<string, TrainerSpot>; info: Record<string, { motto?: string; text: string }>;
};
