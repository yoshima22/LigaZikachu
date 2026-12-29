// Conteúdo do modo Mapa (protótipo). Tudo aqui vale só dentro do modo: não mexe em ZikaCoin, itens nem mascotes da liga.

import type { StatusKind } from "@/lib/abilities/status";

// ---------- itens
export const KEYS = {
  lanterna: { name: "Lanterna", text: "Ilumina o Rock Tunnel.", price: 120 },
  facao: { name: "Facão de trilha", text: "Abre o mato alto da saída da Diglett's Cave.", price: 120 },
  flauta: { name: "Flauta", text: "Acorda o Snorlax que dorme nas rotas 12 e 16.", price: 180 },
  cha: { name: "Chá gelado", text: "O que os guardas de Saffron mais querem.", price: 150 },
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

// ---------- desafios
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

/** Na ordem em que precisam ser vencidos. */
export const GYMS: Gym[] = [
  { id: "brock", place: "pewter-city", name: "Brock", type: "rock", team: [74, 95], tier: "leader", coins: 200, intro: "Pedra não precisa de pressa. Mostre que você também sabe aguentar.", rules: [{ kind: "maxLevel", max: 20 }, { kind: "hp", min: 0.2 }] },
  { id: "misty", place: "cerulean-city", name: "Misty", type: "water", team: [120, 121], tier: "leader", coins: 240, intro: "A arena está alagada. Quem não sabe nadar fica na arquibancada!", rules: [{ kind: "ban", types: ["fire", "rock", "ground"] }, { kind: "needType", types: ["water", "grass", "electric"] }] },
  { id: "surge", place: "vermilion-city", name: "Lt. Surge", type: "electric", team: [100, 125, 26], tier: "leader", coins: 280, intro: "O gerador aguenta pouco tempo, recruta. Aqui só se ataca!", rules: [{ kind: "roles", only: ["ATTACKER", "FLANK", "DUELIST", "SPECIALIST"] }, { kind: "maxLevel", max: 28 }, { kind: "rounds", max: 9 }] },
  { id: "erika", place: "celadon-city", name: "Erika", type: "grass", team: [114, 70, 45], tier: "leader", coins: 320, intro: "Um belo jardim nunca tem uma flor só. E só recebe visitas gentis.", rules: [{ kind: "distinctTypes" }, { kind: "personality", any: ["SERENE", "LOYAL", "TIMID", "PLAYFUL", "CURIOUS"] }] },
  { id: "koga", place: "fuchsia-city", name: "Koga", type: "poison", team: [109, 89, 110], tier: "leader", coins: 360, intro: "Você já respirou o meu veneno. Só não percebeu ainda.", rules: [{ kind: "startStatus", status: "POISON" }, { kind: "maxLevel", max: 38 }] },
  { id: "sabrina", place: "saffron-city", name: "Sabrina", type: "psychic", team: [64, 122, 65], tier: "leader", coins: 400, intro: "Eu já vi esta luta. Surpreenda-me.", rules: [{ kind: "distinctRoles" }, { kind: "needType", types: ["dark", "ghost", "bug"] }] },
  { id: "blaine", place: "cinnabar-island", name: "Blaine", type: "fire", team: [58, 78, 59], tier: "leader", coins: 440, intro: "Primeiro a charada, depois o incêndio!", rules: [{ kind: "quiz", penalty: 0.3 }, { kind: "needType", types: ["water", "rock", "ground"] }] },
  { id: "giovanni", place: "viridian-city", name: "Giovanni", type: "ground", team: [111, 34, 31, 112], tier: "leader", coins: 600, intro: "Quem lidera não abandona ninguém. Vamos ver do que você é feito.", rules: [{ kind: "minPicks", min: 3 }, { kind: "personality", any: ["PROUD", "COMPETITIVE", "CHAOTIC", "DRAMATIC", "MISCHIEVOUS"] }, { kind: "survivors", min: 2 }] },
];

const npc = (place: string, name: string, team: number[], intro: string, extra: Partial<Npc> = {}): Npc => ({ id: `${place}:${name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]+/g, "-")}`, place, name, team, intro, tier: "easy", coins: 60 + team.length * 20, intercepts: true, ...extra });
/** Cada um luta até ser vencido uma vez; depois some do mapa daquele jogador. */
export const NPCS: Npc[] = [
  npc("route-1", "Joãozinho", [16], "Meu Pidgey e eu treinamos a semana inteira para este momento!"),
  npc("route-22", "Rival Téo", [21, 56], "Você por aqui? Então vamos ver quem chega primeiro na Liga.", { tier: "hard", coins: 140 }),
  npc("viridian-forest", "Íris", [10, 13], "Shhh! Você está assustando os insetos."),
  npc("viridian-forest", "Milo", [11, 14], "A floresta recompensa a paciência. Já a pressa…", { tier: "hard", coins: 120, rules: [{ kind: "startStatus", status: "POISON" }] }),
  npc("route-3", "Gil", [74, 41], "Subida boa é subida com batalha no meio."),
  npc("mt-moon", "Cientista perdido", [81, 100], "Meus fósseis! Você veio roubar meus fósseis!"),
  npc("mt-moon", "Dupla Rocket", [23, 109], "Esta caverna já tem dono. Passe a mochila!", { tier: "hard", coins: 180, rules: [{ kind: "startStatus", status: "POISON" }] }),
  npc("route-24", "Guarda da ponte", [43, 69, 63], "Ninguém cruza a Ponte Pepita sem vencer cinco... tá bom, só eu.", { tier: "hard", coins: 200 }),
  npc("route-25", "Beto", [35, 39], "Eu coleciono derrotas. Dos outros, claro."),
  npc("route-6", "Casal de campistas", [19, 48], "Lutamos juntos desde o acampamento de 2009!"),
  npc("route-11", "Rui", [58, 52], "Aposto que você perde. Aposto mesmo, valendo moeda."),
  npc("digletts-cave", "Escavador Nino", [50, 51], "Cuidado onde pisa, o chão aqui também luta."),
  npc("route-9", "Nara", [56, 66], "Trilha, sol e uma boa batalha. O dia está completo."),
  npc("rock-tunnel", "Tobias", [74, 75, 95], "No escuro, quem enxerga primeiro vence.", { tier: "hard", coins: 200 }),
  npc("power-plant", "Guardião elétrico", [82, 101, 125], "Zona de alta tensão. Último aviso.", { tier: "hard", coins: 320, rules: [{ kind: "ban", types: ["water", "flying"] }, { kind: "startStatus", status: "PARALYSIS" }] }),
  npc("route-8", "Lia", [109, 88], "Minha moto está na oficina. Meu mau humor, não."),
  npc("route-7", "Vendedora ambulante", [52, 37], "Desconto só para quem me vencer!"),
  npc("route-16", "Gangue da ciclovia", [88, 109, 20], "Sem bicicleta? Então paga o pedágio.", { tier: "hard", coins: 220 }),
  npc("route-17", "Ciclista veloz", [84, 85], "Tente me acompanhar!", { rules: [{ kind: "rounds", max: 8 }], coins: 180 }),
  npc("route-18", "Observador de aves", [17, 22], "Silêncio, por favor. Ah, dane-se, vamos lutar."),
  npc("route-12", "Pescador Ivo", [129, 118, 130], "Dez horas de pesca e você espantou o peixe!", { tier: "hard", coins: 220 }),
  npc("route-13", "Criadora de aves", [17, 18], "Elas voam baixo quando vai chover derrota."),
  npc("route-14", "Motoqueiro Tuca", [109, 110], "Rota boa, asfalto ruim, batalha garantida."),
  npc("route-15", "Dupla de irmãs", [35, 36], "Uma ataca, a outra ri de você."),
  npc("route-19", "Nadador Caio", [72, 116], "A água está ótima. Para mim."),
  npc("route-20", "Nadadora Bia", [90, 119], "Cuidado com a correnteza!"),
  npc("route-21", "Marujo Nico", [98, 99], "Terra firme é para os fracos."),
  npc("seafoam-islands", "Guardião do gelo", [86, 87, 124], "Poucos chegam aqui. Menos ainda voltam aquecidos.", { tier: "hard", coins: 380, rules: [{ kind: "startStatus", status: "FREEZE" }] }),
  npc("route-23", "Veterana Dora", [57, 67, 76], "Oito insígnias? Eu também tinha, na sua idade.", { tier: "hard", coins: 340 }),
  npc("victory-road", "Último da fila", [68, 105, 112], "Depois de mim, só os grandes. Aproveite a vista.", { tier: "hard", coins: 400 }),
  npc("indigo-plateau", "Elite de Kanto", [131, 94, 149], "Bem-vindo ao topo. Agora prove que merece ficar.", { tier: "leader", coins: 1500, intercepts: false }),
];
export const NPC_BY_ID = new Map<string, Npc>([...NPCS, ...GYMS].map((item) => [item.id, item]));

// ---------- locais
export type Place = { center?: boolean; market?: ItemId[]; keys?: Key[]; soon?: string };
export const PLACES: Record<string, Place> = {
  "pallet-town": { center: true, market: ["pocao", "lanche"] },
  "viridian-city": { center: true, market: ["pocao", "antidoto", "repelente", "lanche"], soon: "Portão para Johto" },
  "pewter-city": { center: true, market: ["pocao", "antidoto", "marmita"] },
  "route-4": { center: true, market: ["corda", "pocao"] },
  "cerulean-city": { center: true, market: ["pocao", "superpocao", "antidoto", "orvalho"], keys: ["lanterna"], soon: "Loja de bicicletas" },
  "vermilion-city": { center: true, market: ["superpocao", "curatotal", "lanche", "repelente"], keys: ["facao"], soon: "Navio para outras regiões" },
  "route-10": { center: true, market: ["pocao", "corda"] },
  "lavender-town": { center: true, market: ["reviver", "superpocao", "curatotal"], keys: ["flauta"] },
  "celadon-city": { center: true, market: ["superpocao", "reviver", "curatotal", "marmita", "repelente"], keys: ["cha"] },
  "saffron-city": { center: true, market: ["apito", "superpocao", "reviver"], soon: "Trem para Johto" },
  "fuchsia-city": { center: true, market: ["apito", "orvalho", "antidoto", "marmita"] },
  "cinnabar-island": { center: true, market: ["cinza", "superpocao", "curatotal", "marmita"] },
  "indigo-plateau": { center: true, market: ["cinza", "reviver", "superpocao", "marmita"] },
};

/** Insígnias necessárias para o local aparecer no mapa. O que não está aqui aparece desde o começo. */
export const ZONES: { badges: number; name: string; places: string[] }[] = [
  { badges: 1, name: "Montanhas do norte", places: ["route-3", "route-4", "mt-moon", "cerulean-city", "route-24", "route-25"] },
  { badges: 2, name: "Porto de Vermilion", places: ["route-5", "route-6", "vermilion-city", "route-11", "digletts-cave"] },
  { badges: 3, name: "Leste e Celadon", places: ["route-9", "route-10", "rock-tunnel", "power-plant", "lavender-town", "route-8", "route-7", "celadon-city"] },
  { badges: 4, name: "Costa sul", places: ["route-12", "route-13", "route-14", "route-15", "route-16", "route-17", "route-18", "fuchsia-city"] },
  { badges: 5, name: "Saffron", places: ["saffron-city"] },
  { badges: 6, name: "Ilhas do sul", places: ["route-19", "route-20", "route-21", "seafoam-islands", "cinnabar-island"] },
  { badges: 8, name: "Caminho da Liga", places: ["route-23", "victory-road", "indigo-plateau"] },
];

// ---------- passagens
/** Passa quem tiver o item-chave, ou um mascote de um dos tipos no time, ou embarcar no horário do barco. */
export type Lock = { reason: string; key?: Key; types?: string[]; boat?: boolean };
const lock = (edges: string[], value: Lock) => edges.map((id) => [id, value] as const);
export const LOCKS: Record<string, Lock> = Object.fromEntries([
  ...lock(["rock-tunnel~route-10"], { reason: "O Rock Tunnel é um breu.", key: "lanterna", types: ["electric", "fire"] }),
  ...lock(["digletts-cave~route-2"], { reason: "Mato alto fecha a saída da caverna.", key: "facao", types: ["grass", "bug"] }),
  ...lock(["route-5~saffron-city", "route-6~saffron-city", "route-7~saffron-city", "route-8~saffron-city"], { reason: "O guarda do portão está com sede.", key: "cha" }),
  ...lock(["route-12~route-13", "route-16~route-17"], { reason: "Um Snorlax dorme no meio da rota.", key: "flauta" }),
  ...lock(["power-plant~route-10"], { reason: "O rio corre forte demais para barcos.", types: ["water"] }),
  ...lock(["fuchsia-city~route-19", "cinnabar-island~route-20", "cinnabar-island~route-21", "pallet-town~route-21"], { reason: "Daqui em diante só pela água.", types: ["water"], boat: true }),
]);
/** Horários de Brasília em que há barco, [abre, fecha). */
export const BOAT_HOURS: [number, number][] = [[7, 9], [12, 14], [18, 22]];
export const BOAT_FARE = 40;

// ---------- stamina e viagem
export const STAMINA = { max: 100, minutesPerPoint: 5, perMinute: 1.5 };
export const SEARCH = { stamina: 8, hours: 12 };
export const FLEE_STAMINA = 10;
export const INTERCEPT_CHANCE = 0.55;
