// Conteúdo do modo Mapa (protótipo). Tudo aqui vale só dentro do modo: não mexe em ZikaCoin, itens nem mascotes da liga.

import type { StatusKind } from "@/lib/abilities/status";
import { roadTrainers } from "./life";
import { HOENN } from "./hoenn";
import { JOHTO } from "./johto";
import { KANTO } from "./kanto";
import type { Gym, Npc, Region } from "./kit";

export type { Gym, Lock, Npc, Rule } from "./kit";

// ---------- itens
/*
 * Preços: a moeda de conta é a vitória contra um desafiante de rota, que paga em média 60.
 * - Cura: 1 moeda por 1% de vida; bebidas de cidade, 15% menos; time inteiro, 3 por 1%. Reviver: 50 mais a vida que devolve. Um estado, 20; qualquer um, 40.
 * - Bola: 20 vezes a força elevada a 1,6; as que só valem em certos casos, 50.
 * - Stamina: 1,2 por ponto. Sossego na estrada: 30 por viagem, com desconto no pacote.
 * - Efeito de uma vez: 30 se é pequeno, 45 se só protege, 60 se muda a luta ou a busca; o Bilhete premiado vale mais porque devolve até LUCK_MAX.
 * - Item-chave: parte do que se ganha na área onde ele aparece primeiro (lutas e líder dela). O que abre caminho custa de 9 a 16%; o que dá conforto, de 5 a 32%.
 * map.test.ts confere essas contas. O painel do admin pode mudar qualquer preço.
 */
/** Itens-chave: não ocupam espaço. Uns abrem passagens, outros dão informação ou facilitam a viagem. */
export const KEYS = {
  lanterna: { name: "Lanterna", text: "Ilumina cavernas escuras.", price: 200 },
  facao: { name: "Facão de trilha", text: "Abre trilhas fechadas pelo mato alto.", price: 150 },
  flauta: { name: "Flauta", text: "Acorda o Snorlax que dorme nas rotas 12 e 16.", price: 250 },
  cha: { name: "Chá gelado", text: "O que os guardas de Saffron mais querem.", price: 250 },
  regador: { name: "Regador", text: "Espanta a árvore esquisita da Rota 36.", price: 200 },
  casaco: { name: "Casaco térmico", text: "Aguenta o frio do Ice Path.", price: 250 },
  picareta: { name: "Picareta", text: "Quebra as pedras que fecham estradas e túneis.", price: 350 },
  oculos: { name: "Óculos de areia", text: "Protege os olhos na tempestade do deserto.", price: 350 },
  detector: { name: "Detector", text: "Mostra o Kecleon invisível que fecha a Rota 120.", price: 250 },
  bicicleta: { name: "Bicicleta", text: "Corta pela metade o tempo das viagens por terra e gasta menos stamina.", price: 450 },
  prancha: { name: "Prancha de surfe", text: "Atravessa qualquer água a qualquer hora, sem depender de barco.", price: 950 },
  guia: { name: "Guia dos Portos", text: "Abre no quadro de barcos a grade do dia inteiro de cada porto, não só a próxima saída.", price: 100 },
  passe: { name: "Passe marítimo", text: "Os barcos das rotas de mar não cobram mais passagem.", price: 400 },
  radar: { name: "Radar de mascotes", text: "Aumenta a chance de achar um mascote em cada busca.", price: 450 },
  mochilao: { name: "Mochila grande", text: "Mais 10 espaços na mochila.", price: 450 },
} as const;
export type Key = keyof typeof KEYS;

export type BallBonus = "water" | "young" | "long" | "sea";
export type Effect =
  | { kind: "heal"; share: number; cure?: true } | { kind: "healAll"; share: number } | { kind: "revive"; share: number } | { kind: "cure"; only?: StatusKind[] }
  | { kind: "stamina"; amount: number } | { kind: "repel"; trips: number } | { kind: "escape" } | { kind: "hurry"; share: number } | { kind: "lure" }
  | { kind: "ball"; power: number; bonus?: BallBonus } // `power` multiplica a chance de captura
  | { kind: "rummage" } | { kind: "boost"; boost: Boost };
/** Efeito que fica à espera da próxima busca, luta, bola ou barco. Só um por vez. */
export type Boost = { kind: "scent"; type: string } | { kind: "ticket" } | { kind: "luck" } | { kind: "aim" } | { kind: "ward"; only: StatusKind[] } | { kind: "charm"; type: string; left: number };
export type Item = { name: string; text: string; price: number; effect: Effect; city?: string }; // `city`: especialidade, só vende lá e uma por dia
export const CHARM = 1.2, AIM = 1.5, LUCK_MAX = 150;
const cure = (name: string, text: string, only: StatusKind): Item => ({ name, text, price: 20, effect: { kind: "cure", only: [only] } });
const special = (city: string, name: string, price: number, text: string, effect: Effect): Item => ({ name, text, price, effect, city });
const boost = (value: Boost): Effect => ({ kind: "boost", boost: value });
const scent = (type: string) => boost({ kind: "scent", type }), charm = (type: string) => boost({ kind: "charm", type, left: 1 });
const ALL_ITEMS = {
  pokebola: { name: "Pokébola", text: "A bola básica para capturar.", price: 20, effect: { kind: "ball", power: 1 } },
  grandebola: { name: "Grande Bola", text: "Captura 1,5 vez melhor que a Pokébola.", price: 40, effect: { kind: "ball", power: 1.5 } },
  ultrabola: { name: "Ultra Bola", text: "Captura 2 vezes melhor que a Pokébola.", price: 60, effect: { kind: "ball", power: 2 } },
  redebola: { name: "Bola Rede", text: "Vale 2,5 contra Água e Inseto.", price: 50, effect: { kind: "ball", power: 1, bonus: "water" } },
  mergulhobola: { name: "Bola Mergulho", text: "Vale 2,5 em rotas de mar.", price: 50, effect: { kind: "ball", power: 1, bonus: "sea" } },
  ninhobola: { name: "Bola Ninho", text: "Quanto menor o nível, melhor: até 3 no nível 1.", price: 50, effect: { kind: "ball", power: 1, bonus: "young" } },
  timerbola: { name: "Bola Timer", text: "Melhora a cada turno de luta: até 3 depois de 10 turnos.", price: 50, effect: { kind: "ball", power: 1, bonus: "long" } },
  masterbola: { name: "Master Bola", text: "Nunca falha. Não se compra: é prêmio do último líder de cada região.", price: 1500, effect: { kind: "ball", power: Infinity } },
  pocao: { name: "Poção", text: "Recupera 30% da vida de um mascote.", price: 30, effect: { kind: "heal", share: 0.3 } },
  superpocao: { name: "Super Poção", text: "Recupera 55% da vida de um mascote.", price: 55, effect: { kind: "heal", share: 0.55 } },
  hiperpocao: { name: "Hiper Poção", text: "Recupera 80% da vida de um mascote.", price: 80, effect: { kind: "heal", share: 0.8 } },
  pocaomax: { name: "Poção Máxima", text: "Recupera toda a vida de um mascote.", price: 100, effect: { kind: "heal", share: 1 } },
  restauradora: { name: "Restauradora", text: "Recupera toda a vida e cura o estado de um mascote.", price: 140, effect: { kind: "heal", share: 1, cure: true } },
  aguafresca: { name: "Água Fresca", text: "Recupera 25% da vida de um mascote.", price: 20, effect: { kind: "heal", share: 0.25 } },
  limonada: { name: "Limonada", text: "Recupera 60% da vida de um mascote.", price: 50, effect: { kind: "heal", share: 0.6 } },
  leite: { name: "Leite de Miltank", text: "Recupera 75% da vida de um mascote.", price: 65, effect: { kind: "heal", share: 0.75 } },
  reviver: { name: "Reviver", text: "Levanta um mascote desmaiado com metade da vida.", price: 100, effect: { kind: "revive", share: 0.5 } },
  revivermax: { name: "Reviver Máximo", text: "Levanta um mascote desmaiado com a vida cheia.", price: 150, effect: { kind: "revive", share: 1 } },
  orvalho: { name: "Raiz de orvalho", text: "Recupera 30% da vida do time inteiro.", price: 90, effect: { kind: "healAll", share: 0.3 } },
  cinza: { name: "Cinza sagrada", text: "Recupera 60% da vida do time inteiro.", price: 180, effect: { kind: "healAll", share: 0.6 } },
  antidoto: cure("Antídoto", "Cura o veneno de um mascote.", "POISON"),
  curaqueimadura: cure("Cura Queimadura", "Cura a queimadura de um mascote.", "BURN"),
  curaparalisia: cure("Cura Paralisia", "Cura a paralisia de um mascote.", "PARALYSIS"),
  despertar: cure("Despertar", "Acorda um mascote.", "SLEEP"),
  descongelante: cure("Descongelante", "Descongela um mascote.", "FREEZE"),
  curatotal: { name: "Cura Total", text: "Cura qualquer estado alterado de um mascote.", price: 40, effect: { kind: "cure" } },
  lanche: { name: "Fruta Sitrus", text: "Devolve 25 de stamina.", price: 30, effect: { kind: "stamina", amount: 25 } },
  marmita: { name: "Marmita do montanhista", text: "Devolve 60 de stamina.", price: 70, effect: { kind: "stamina", amount: 60 } },
  repelente: { name: "Repelente", text: "Na próxima viagem, nenhum treinador para você.", price: 30, effect: { kind: "repel", trips: 1 } },
  repelentemax: { name: "Repelente Máximo", text: "Nas próximas 3 viagens, nenhum treinador para você.", price: 80, effect: { kind: "repel", trips: 3 } },
  mel: { name: "Mel", text: "Sua próxima busca encontra um mascote com certeza.", price: 30, effect: { kind: "lure" } },
  corda: { name: "Corda de fuga", text: "Volta na hora ao último ponto com baú. Funciona até no meio da viagem.", price: 60, effect: { kind: "escape" } },
  apito: { name: "Rádio de carona", text: "Corta pela metade o tempo que falta de uma viagem por terra.", price: 60, effect: { kind: "hurry", share: 0.5 } },
  ervaamarga: { name: "Erva amarga", text: "Na próxima luta, seu time não sai queimado nem congelado.", price: 45, effect: boost({ kind: "ward", only: ["BURN", "FREEZE"] }) },
  // Especialidades: uma por cidade com ginásio.
  cafe: special("viridian-city", "Café forte de Viridian", 40, "Devolve 40 de stamina.", { kind: "stamina", amount: 40 }),
  pincel: special("pewter-city", "Pincel de escavação", 40, "Deixa vasculhar de novo o lugar onde você está.", { kind: "rummage" }),
  gotas: special("cerulean-city", "Colar de gotas", 60, "Seus mascotes de Água entram com 20% mais Força na próxima luta.", charm("water")),
  bilhetecais: special("vermilion-city", "Bilhete do cais", 25, "A próxima viagem de barco sai de graça.", boost({ kind: "ticket" })),
  perfume: special("celadon-city", "Perfume de Celadon", 60, "A próxima busca acha um mascote de Planta, se houver algum solto.", scent("grass")),
  chaninja: special("fuchsia-city", "Chá ninja", 45, "Na próxima luta, seu time não sai envenenado nem com sono.", boost({ kind: "ward", only: ["POISON", "SLEEP"] })),
  pendulo: special("saffron-city", "Pêndulo de Saffron", 60, "Seus mascotes Psíquicos entram com 20% mais Força na próxima luta.", charm("psychic")),
  brasacinnabar: special("cinnabar-island", "Brasa de Cinnabar", 60, "Seus mascotes de Fogo entram com 20% mais Força na próxima luta.", charm("fire")),
  sinotorre: special("violet-city", "Sino da torre", 60, "A próxima busca acha um mascote Voador, se houver algum solto.", scent("flying")),
  bugalha: special("azalea-town", "Fruta polida do Kurt", 60, "A próxima bola tem 50% mais chance de segurar.", boost({ kind: "aim" })),
  loteria: special("goldenrod-city", "Bilhete premiado", 100, `A próxima vitória paga o dobro, até ${LUCK_MAX} moedas a mais.`, boost({ kind: "luck" })),
  incensotorre: special("ecruteak-city", "Incenso da torre", 60, "A próxima busca acha um mascote Fantasma, se houver algum solto.", scent("ghost")),
  lentefarol: special("olivine-city", "Lente do farol", 60, "A próxima busca acha um mascote Elétrico, se houver algum solto.", scent("electric")),
  remedioantigo: special("cianwood-city", "Remédio de 500 anos", 300, "Recupera toda a vida do time inteiro.", { kind: "healAll", share: 1 }),
  docefuria: special("mahogany-town", "Doce da fúria", 100, "Devolve toda a stamina.", { kind: "stamina", amount: 100 }),
  presa: special("blackthorn-city", "Presa de Blackthorn", 60, "Seus mascotes Dragão entram com 20% mais Força na próxima luta.", charm("dragon")),
  granito: special("rustboro-city", "Amuleto de granito", 60, "Seus mascotes de Pedra entram com 20% mais Força na próxima luta.", charm("rock")),
  faixa: special("dewford-town", "Faixa de Dewford", 60, "Seus mascotes Lutadores entram com 20% mais Força na próxima luta.", charm("fighting")),
  bateria: special("mauville-city", "Bateria do Wattson", 80, "Corta para um quinto o tempo que falta de uma viagem por terra.", { kind: "hurry", share: 0.2 }),
  ovofonte: special("lavaridge-town", "Ovo da fonte termal", 240, "Recupera 80% da vida do time inteiro.", { kind: "healAll", share: 0.8 }),
  lencoseda: special("petalburg-city", "Lenço do Norman", 60, "Seus mascotes Normais entram com 20% mais Força na próxima luta.", charm("normal")),
  pena: special("fortree-city", "Pena de Fortree", 110, "Nas próximas 5 viagens, nenhum treinador para você.", { kind: "repel", trips: 5 }),
  poeira: special("mossdeep-city", "Poeira de meteorito", 60, "A próxima busca acha um mascote de Metal, se houver algum solto.", scent("steel")),
  perola: special("sootopolis-city", "Pérola de Sootopolis", 60, "A próxima busca acha um mascote de Água, se houver algum solto.", scent("water")),
} satisfies Record<string, Item>;
export type ItemId = keyof typeof ALL_ITEMS;
export const ITEMS: Record<ItemId, Item> = ALL_ITEMS;
export const isBall = (id: ItemId) => ITEMS[id].effect.kind === "ball";
/** Imagem do modo. O navegador guarda imagens por um ano: a versão (next.config.mjs) muda quando alguma delas muda. */
export const art = (path: string) => `/mundo/${path}?v=${process.env.NEXT_PUBLIC_WORLD_ART ?? ""}`;
export const iconUrl = (id: string) => art(`itens/${id}.png`);
export const specialtyOf = (city: string) => (Object.keys(ITEMS) as ItemId[]).find((id) => ITEMS[id].city === city);

// ---------- materiais e oficinas
/** O que se acha vasculhando fora das cidades: um pedaço do elemento mais comum do lugar. Têm bolsa própria, sem limite. */
export const MATERIALS: Record<string, string> = { normal: "Retalho macio", fire: "Brasa viva", water: "Escama brilhante", grass: "Broto fresco", electric: "Faísca presa", ice: "Lasca de gelo", fighting: "Faixa gasta", poison: "Espinho", ground: "Areia fina", flying: "Pena solta", psychic: "Colher entortada", bug: "Casulo vazio", rock: "Pedra dura", ghost: "Fita assombrada", dragon: "Garra antiga", dark: "Lente escura", steel: "Placa de metal", fairy: "Pó de fada" };
export const materialIcon = (type: string) => iconUrl(`material-${type}`);
/** Quem transforma materiais em itens: `n` de qualquer um dos `types`, misturados. */
export const CRAFTS: { who: string; item: ItemId; types: string[]; n: number }[] = [
  { who: "azalea-town/Kurt", item: "redebola", types: ["water", "bug"], n: 2 },
  { who: "azalea-town/Kurt", item: "ninhobola", types: ["grass", "normal"], n: 2 },
  { who: "azalea-town/Kurt", item: "timerbola", types: ["rock", "steel", "ground"], n: 2 },
  { who: "azalea-town/Kurt", item: "ultrabola", types: ["dragon", "ghost", "psychic", "fairy", "dark"], n: 3 },
  { who: "lavaridge-town/Herbalista", item: "ervaamarga", types: ["grass", "fire"], n: 2 },
  { who: "lavaridge-town/Herbalista", item: "curatotal", types: ["poison", "bug"], n: 2 },
  { who: "lavaridge-town/Herbalista", item: "orvalho", types: ["fairy", "water", "grass"], n: 3 },
];
/** Amuleto feito na hora: vale nas próximas `left` lutas para um elemento. */
export const AMULET = { who: "fallarbor-town/Artesã de amuletos", n: 3, left: 3 };

// ---------- mercador, selos e missões
export const RARE_STOCK: ItemId[] = ["restauradora", "revivermax", "cinza", "pocaomax", "repelentemax", "ultrabola", "timerbola"];
/** Prêmio por carimbar todos os lugares de uma área. */
export const STAMP_PRIZE = { coins: 80, item: ["grandebola", 2] as [ItemId, number] };
/** Pagamento de missão: adiantado, ou metade a mais no fim para quem ajuda sem cobrar. */
export const QUEST_PAY = { ahead: 50, thanks: 1.5 };
/** As bolas têm uma bolsa própria e não disputam espaço com o resto. */
export const BAG_SIZE = 15, BIG_BAG = 10, BALL_SIZE = 40;
export const START_BAG: Partial<Record<ItemId, number>> = { pocao: 3, lanche: 1, pokebola: 5 };
export const START_COINS = 200;
/** Prêmio de cada líder, pela ordem dentro da região. */
export const LEADER_PRIZES: [ItemId, number][] = [["pokebola", 5], ["pokebola", 8], ["grandebola", 5], ["grandebola", 5], ["ultrabola", 3], ["ultrabola", 4], ["ultrabola", 5], ["masterbola", 1]];

/** Iniciais de Johto: exclusivos da aventura, evoluem no caminho. Líderes e treinadores da história valem 1 nível; a cada ROAD_WINS vitórias contra desafiantes de rota vem mais um. O teto sobe com as insígnias. */
export const STARTERS = [
  { line: [[1, 152], [16, 153], [32, 154]], role: "GUARDIAN", personality: "SERENE", spread: [0.18, 0.16, 0.2, 0.2, 0.26] },
  { line: [[1, 155], [14, 156], [36, 157]], role: "ATTACKER", personality: "COMPETITIVE", spread: [0.26, 0.24, 0.13, 0.19, 0.18] },
  { line: [[1, 158], [18, 159], [30, 160]], role: "DUELIST", personality: "PROUD", spread: [0.27, 0.15, 0.12, 0.18, 0.28] },
] as const;
export const STARTER_LEVEL = 5, ROAD_WINS = 3;
export const starterCap = (badges: number) => Math.min(100, 14 + badges * 6);

// ---------- regiões
export type RegionId = "kanto" | "johto" | "hoenn";
export const REGIONS: Record<RegionId, Region> = { kanto: KANTO, johto: JOHTO, hoenn: HOENN };
export const REGION_IDS = Object.keys(REGIONS) as RegionId[];
const all = Object.values(REGIONS), merge = <T,>(of: (region: Region) => Record<string, T>): Record<string, T> => Object.assign({}, ...all.map(of));
export const GYMS: Gym[] = all.flatMap((region) => region.gyms);
// Os da história são escritos à mão em cada região; os de rota vêm dos dados dos jogos (life.ts).
export const NPCS: Npc[] = all.flatMap((region) => [...region.npcs, ...roadTrainers(region.npcs, region.trainers, REGION_IDS[all.indexOf(region)])]);
export const NPC_BY_ID = new Map<string, Npc>([...NPCS, ...GYMS].map((item) => [item.id, item]));
export const PLACES = merge((region) => region.places), LOCKS = merge((region) => region.locks);
export const soldAt = (key: Key, region: RegionId) => { const sells = (places: Region["places"]) => Object.keys(places).find((id) => places[id].keys?.includes(key)); return sells(REGIONS[region].places) ?? sells(PLACES)!; };

/**
 * Barcos. Cada um vai e volta o dia inteiro pela mesma rota, passando por todas as paradas, então dá para saber onde
 * está a qualquer hora (map.ts). `beach` diz quantos quadros do caminho, em cada ponta, são terra: o gerador do mapa usa isso para achar onde o barco encosta (lanes.json).
 */
export type BoatId = "seagallop" | "ss-tidal" | "ss-anne" | "briney";
export type Line = { id: string; region: RegionId; name: string; boat: BoatId; via: string[]; beach: [number, number] };
export const LINES: Line[] = [
  { id: "sul", region: "kanto", name: "Barca do Sul", boat: "seagallop", via: ["fuchsia-city", "route-19", "route-20", "cinnabar-island"], beach: [34, 9] },
  { id: "pallet", region: "kanto", name: "Barca de Pallet", boat: "seagallop", via: ["pallet-town", "route-21", "cinnabar-island"], beach: [12, 35] },
  { id: "cianwood", region: "johto", name: "Barca de Cianwood", boat: "seagallop", via: ["olivine-city", "route-40", "route-41", "cianwood-city"], beach: [43, 4] },
  { id: "dewford", region: "hoenn", name: "Barco do Sr. Briney", boat: "briney", via: ["route-104", "route-105", "route-106", "dewford-town"], beach: [28, 51] },
  { id: "slateport", region: "hoenn", name: "Barco da Peeko", boat: "briney", via: ["dewford-town", "route-107", "route-108", "route-109", "slateport-city"], beach: [27, 64] },
  { id: "lilycove", region: "hoenn", name: "S.S. Tidal", boat: "ss-tidal", via: ["lilycove-city", "route-124", "mossdeep-city"], beach: [62, 42] },
  { id: "shoal", region: "hoenn", name: "Bote da maré", boat: "briney", via: ["mossdeep-city", "route-125", "shoal-cave"], beach: [22, 5] },
  { id: "sootopolis", region: "hoenn", name: "Barco da cratera", boat: "briney", via: ["mossdeep-city", "route-127", "route-126", "sootopolis-city"], beach: [19, 53] },
  { id: "evergrande", region: "hoenn", name: "Barca da Liga", boat: "seagallop", via: ["mossdeep-city", "route-127", "route-128", "ever-grande-city"], beach: [19, 14] },
  { id: "correnteza", region: "hoenn", name: "Barca da correnteza", boat: "seagallop", via: ["slateport-city", "route-134", "route-133", "route-132", "pacifidlog-town"], beach: [30, 3] },
  { id: "pacifidlog", region: "hoenn", name: "Barca dos Corsolas", boat: "seagallop", via: ["pacifidlog-town", "route-131", "route-130", "route-129", "route-128", "ever-grande-city"], beach: [10, 14] },
];
/** Horas de Brasília em que os barcos saem, [primeira, última). */
export const BOAT_DAY: [number, number] = [6, 24];
export const BOAT_FARE = 40;

/**
 * Ligações entre regiões, nos dois sentidos. Para usar, o destino precisa estar aberto e fora da névoa.
 * `at`: onde fica o embarque no mapa, quando não é uma doca.
 * Navio tem hora para sair: `every` minutos separam a saída de uma ponta da saída da outra. `docks`: onde ele encosta, em quadros do mapa, e para que lado sai (1 direita).
 */
export type Port = { ends: [string, string]; name: string; text: string; coins: number; minutes: number; by: "ship" | "train" | "trail"; at?: Record<string, [x: number, y: number]>; ship?: { every: number; docks: Record<string, [x: number, y: number, out: 1 | -1]> } };
export const embarkAt = (port: Port, place: string): [number, number] => { const [x, y] = port.at?.[place] ?? port.ship!.docks[place]; return [x, y]; };
export const PORTS: Port[] = [
  { ends: ["route-22", "new-bark-town"], name: "Portão da Liga", text: "A trilha a pé entre Kanto e Johto. Passa pelo portão no fim da Rota 22, a oeste de Viridian.", coins: 0, minutes: 45, by: "trail", at: { "route-22": [16, 205], "new-bark-town": [463, 313] } },
  { ends: ["saffron-city", "goldenrod-city"], name: "Trem Magnético", text: "O jeito mais rápido de ir de Saffron a Goldenrod.", coins: 80, minutes: 10, by: "train", at: { "saffron-city": [280, 137], "goldenrod-city": [172, 280] } },
  { ends: ["vermilion-city", "olivine-city"], name: "Navio S.S. Aqua", text: "Liga os portos de Vermilion e Olivine.", coins: 60, minutes: 25, by: "ship", ship: { every: 30, docks: { "vermilion-city": [289, 248, -1], "olivine-city": [132, 242, 1] } } },
  { ends: ["olivine-city", "littleroot-town"], name: "Navio para Hoenn", text: "Cruza o mar entre Olivine e Hoenn. O último trecho é de caminhão de mudança.", coins: 100, minutes: 60, by: "ship", at: { "littleroot-town": [141, 298] }, ship: { every: 90, docks: { "olivine-city": [116, 242, -1] } } },
];

// ---------- stamina e viagem
export const STAMINA = { max: 100, minutesPerPoint: 5, perMinute: 1.5 };
/** Quadros por minuto. A bicicleta também gasta menos stamina por quadro. */
export const SPEED = { foot: 4, surf: 4, bike: 8, sprint: 12, boat: 10 }; // quadros por minuto; `sprint`: bicicleta no ritmo rápido
/** Stamina de cada jeito de viajar, comparada com ir a pé pela mesma distância. */
export const EFFORT: Record<keyof typeof SPEED, number> = { foot: 1, surf: 1, bike: 0.7, sprint: 1.4, boat: 0 };
export const SEARCH = { stamina: 8, hours: 12, coins: 0.4 }; // `coins`: chance de achar moedas em vez de item
export const SEARCH_DROPS: Partial<Record<ItemId, number>> = { pokebola: 3, pocao: 2, aguafresca: 1, antidoto: 1, despertar: 1, lanche: 2, repelente: 1, corda: 1, superpocao: 1, grandebola: 1, mel: 1, reviver: 1 };
export const REFUSE_STAMINA = 3; // recusar um desafio na estrada
export const CHALLENGE = { chance: 0.45, most: 3 }; // por trecho do caminho, e no máximo por viagem

// ---------- busca e captura
/** Busca por mascotes do jogador. `chance` de achar algum; `types` é o peso extra dos 3 elementos do lugar, do mais forte ao mais fraco. */
/** Níveis dos mascotes que aparecem em cada área, pela quantidade de insígnias que abre a área. */
export const HUNT_LEVELS: [min: number, max: number][] = [[1, 20], [5, 25], [10, 30], [15, 40], [20, 50], [30, 60], [40, 70], [50, 85], [60, 100]];
export const HUNT = { stamina: 3, chance: 0.6, radar: 0.2, types: [9, 5, 3], restHours: 24, maxPicks: 3, maxTurns: 6 };
/** O quanto cada origem de ovo ajuda na captura: 1 é a mais fácil. As gerações contam como ovo comum. */
export const ORIGIN_EASE: Record<string, number> = { COMMON: 1, RARE: 0.75, SPECIAL: 0.55, LAB: 0.5, EVENT: 0.4, CELESTIAL: 0.25 };
