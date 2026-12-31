// Regras do modo Mapa. Funções puras (estado + ação + hora -> novo estado). Quem decide é o servidor (play.ts e store.ts);
// o navegador só usa as leituras.
import { getPokemonName, getPokemonTypes, getSpriteUrl } from "@/lib/mascot-data";
import { resolveAbilitySlug } from "@/lib/abilities";
import type { StatusKind } from "@/lib/abilities/status";
import { toLeagueMascot } from "@/lib/league-combat";
import { AIM, AMULET, BAG_SIZE, BALL_SIZE, BIG_BAG, BOAT_FARE, CHALLENGE, CRAFTS, GYMS, HUNT, ITEMS, KEYS, LEADER_PRIZES, LUCK_MAX, MATERIALS, NPCS, NPC_BY_ID, ORIGIN_EASE, PLACES, PORTS, QUEST_PAY, REFUSE_STAMINA, REGIONS, REGION_IDS, ROAD_WINS, SEARCH, STAMINA, STAMP_PRIZE, START_BAG, START_COINS, STARTERS, STARTER_LEVEL, isBall, specialtyOf, starterCap, type Boost, type Gym, type ItemId, type Key, type Npc, type Port, type RegionId } from "./content";
import { elementsAt } from "./life";
import { MAPS, NODES, TUNING, effortOf, isRevealed, levelsAt, placeOn, planTrip, portLeaves, regionOf, schedule, type Leg, type Means, type Plan, type Point } from "./map";
import { FIND_BY_ID, PEOPLE, QUEST_BY_ID, areaOf, cluesFrom, findsAt, hasFind, homeOf, merchantHere, payMaterials, questState, soldOut } from "./story";

export type Mascot = {
  id: string; pokemonId: number; name: string; level: number; types: string[]; role: string; personality: string | null; sprite: string;
  force: number; agility: number; charisma: number; instinct: number; vitality: number;
  ability: string | null; abilityType?: string | null;
  season?: number;
  sample?: boolean; // de exemplo, enquanto ninguém tem mascote da Temporada 2
  origin?: string | null; originLabel?: string; shiny?: boolean; // tipo de ovo de onde nasceu (EggType)
  hurt?: boolean; // ferido na conta: não aparece nas buscas
};
export type Trip = { legs: Leg[]; points: Point[]; minutes: number; startedAt: number; ambushes: { leg: number; share: number; npc: string }[] };
/** Mascote do jogador encontrado numa busca. `turns`: turnos de luta até aqui; `tries`: bolas jogadas. */
export type Wild = { id: string; place: string; hp: number; status?: StatusKind; turns: number; tries: number };
export type Save = {
  version: 1; at: string; trip: Trip | null; stamina: { value: number; at: number }; coins: number;
  badges: string[]; beaten: string[]; keys: Key[]; bag: Partial<Record<ItemId, number>>; chest: Partial<Record<ItemId, number>>;
  team: string[]; roles: Record<string, string>; hp: Record<string, number>; // vida de 0 a 1; ausente = cheia
  status: Record<string, StatusKind>; // estado alterado que ficou da última luta
  starter: number | null; // posição em STARTERS
  repel: number; // viagens ainda protegidas pelo repelente
  lastCenter: string; searched: Record<string, number>;
  caught: string[]; wild: Wild | null; lure: boolean; down: Record<string, number>; // `down`: quando cada um foi derrotado numa tentativa de captura
  // Missões e Livro de Aventura (story.ts). `finds`: itens de missão já obtidos; os entregues continuam na lista.
  finds: string[]; clues: string[]; met: string[]; offended: string[]; quests: Record<string, { paid?: boolean; ending?: number }>;
  mats: Record<string, number>; visited: string[]; daily: Record<string, number>; boost: Boost | null;
  fights: number; // lutas já feitas; muda a charada a cada luta
};
export const TEAM_SIZE = 6;
const MINUTE = 60_000;

export const newSave = (now: number): Save => ({
  version: 1, at: "pallet-town", trip: null, stamina: { value: STAMINA.max, at: now }, coins: START_COINS, badges: [], beaten: [], keys: [],
  bag: { ...START_BAG }, chest: {}, team: [], roles: {}, hp: {}, status: {}, starter: null, repel: 0, lastCenter: "pallet-town", searched: {}, caught: [], wild: null, lure: false, down: {},
  finds: [], clues: [], met: [], offended: [], quests: {}, mats: {}, visited: ["pallet-town"], daily: {}, boost: null, fights: 0,
});

export const STARTER_ID = "starter";
/** O inicial é calculado do progresso: a história vale um nível por vitória, e as rotas, um a cada ROAD_WINS. */
export function starterOf(save: Pick<Save, "starter" | "beaten" | "badges">): Mascot | null {
  if (save.starter === null || !STARTERS[save.starter]) return null;
  const { line, role, personality, spread } = STARTERS[save.starter], road = save.beaten.filter((id) => NPC_BY_ID.get(id)?.road).length;
  const level = Math.min(starterCap(save.badges.length), STARTER_LEVEL + save.badges.length + save.beaten.length - road + Math.floor(road / ROAD_WINS));
  const pokemonId = [...line].reverse().find(([from]) => level >= from)![1], total = 55 + level * 5;
  const [force, agility, charisma, instinct, vitality] = spread.map((share) => Math.round(share * total));
  return { id: STARTER_ID, pokemonId, name: getPokemonName(pokemonId), level, types: getPokemonTypes(pokemonId), role, personality, sprite: getSpriteUrl(pokemonId), force, agility, charisma, instinct, vitality, ability: resolveAbilitySlug({ pokemonId }) };
}
/** Todos que o jogador pode pôr no time: o inicial e os mascotes dele que já foram capturados neste modo. */
export const rosterOf = (save: Save, owned: Mascot[]) => { const starter = starterOf(save), caught = owned.filter((mascot) => save.caught.includes(mascot.id)); return starter ? [starter, ...caught] : caught; };
/** A vida máxima é a mesma que o motor da liga calcula. */
export const leagueUnit = (m: Mascot, slot = 1, role = m.role) => toLeagueMascot({ id: m.id, playerId: "player", pokemonId: m.pokemonId, nickname: m.name, level: m.level, statForce: m.force, statAgility: m.agility, statInstinct: m.instinct, statVitality: m.vitality, statCharisma: m.charisma, primaryTypeOverride: m.types[0], secondaryTypeOverride: m.types[1], personality: m.personality }, slot, role);

// ---------- leituras
export const regionNow = (save: Pick<Save, "at">) => regionOf(save.at);
/** O jogador já pisou nesta região? Antes disso o mapa dela fica fechado. */
export const reached = (save: Pick<Save, "at" | "visited">, region: RegionId) => regionNow(save) === region || save.visited.some((id) => regionOf(id) === region);
export const badgesIn = (save: Save, region: RegionId = regionNow(save)) => REGIONS[region].gyms.filter((gym) => save.badges.includes(gym.id)).length;
export const nextGym = (save: Save) => REGIONS[regionNow(save)].gyms.find((gym) => !save.badges.includes(gym.id));
/** Ligações com outras regiões que saem de um local. `closed` diz o que falta para usar. */
export const portsAt = (save: Save, place: string): { port: Port; to: string; closed: string | null }[] => PORTS.filter((port) => port.ends.includes(place)).map((port) => {
  const to = port.ends[port.ends[0] === place ? 1 : 0], region = REGIONS[regionOf(to)], before = region.needs;
  const missing = before && badgesIn(save, before) < REGIONS[before].gyms.length;
  return { port, to, closed: missing ? `Vença os ${REGIONS[before].gyms.length} líderes de ${REGIONS[before].name} para embarcar.` : isRevealed(to, badgesIn(save, regionOf(to))) ? null : `${NODES.get(to)!.name} ainda está na névoa. Chegue lá por ${region.name} primeiro.` };
});
/** Como sair da região atual rumo a outra. Sem ligação direta, `via` é a região do meio. */
export function waysTo(save: Save, target: RegionId) {
  const home = regionNow(save), linked = (a: RegionId, b: RegionId) => PORTS.some(({ ends }) => ends.some((id) => regionOf(id) === a) && ends.some((id) => regionOf(id) === b));
  const via = linked(home, target) ? target : REGION_IDS.find((id) => linked(home, id) && linked(id, target)) ?? target;
  return { via, ways: PORTS.flatMap(({ ends }) => ends.filter((id) => regionOf(id) === home).flatMap((from) => portsAt(save, from).filter(({ to, port }) => port.ends === ends && regionOf(to) === via).map((way) => ({ ...way, from })))) };
}
export const staminaAt = (save: Save, now: number) => Math.min(STAMINA.max, save.stamina.value + Math.max(0, now - save.stamina.at) / MINUTE / STAMINA.minutesPerPoint);
const count = (save: Save, balls: boolean) => (Object.entries(save.bag) as [ItemId, number][]).reduce((sum, [id, amount]) => sum + (isBall(id) === balls ? amount : 0), 0);
export const bagCount = (save: Save) => count(save, false), ballCount = (save: Save) => count(save, true);
export const bagSize = (save: Save) => BAG_SIZE + (save.keys.includes("mochilao") ? BIG_BAG : 0);
/** Quantos ainda cabem deste item. */
export const roomFor = (save: Save, item: ItemId) => (isBall(item) ? BALL_SIZE - ballCount(save) : bagSize(save) - bagCount(save));
export const hpOf = (save: Save, id: string) => save.hp[id] ?? 1;
export const teamOf = (save: Save, mascots: Mascot[]) => save.team.flatMap((id) => mascots.find((mascot) => mascot.id === id) ?? []);
export const hasCenter = (save: Save) => !save.trip && Boolean(PLACES[save.at]?.center);
export const fareOf = (save: Save) => (save.keys.includes("passe") || save.boost?.kind === "ticket" ? 0 : BOAT_FARE);
export const byBoat = (legs: Leg[] | undefined) => Boolean(legs?.some((leg) => leg.line)); // só os barcos de rota: os navios entre regiões não têm linha
export const destination = (trip: Trip) => trip.legs[trip.legs.length - 1].to;
export const meansOf = (save: Save, mascots: Mascot[], now: number): Means => ({
  badges: badgesIn(save), keys: save.keys, boat: save.coins >= fareOf(save) || byBoat(save.trip?.legs), now,
  team: teamOf(save, mascots).filter((mascot) => hpOf(save, mascot.id) > 0),
});
/** Quem ainda dá para enfrentar no local; o líder aparece à parte. */
export const npcsAt = (save: Save, place: string) => NPCS.filter((npc) => npc.place === place && !save.beaten.includes(npc.id));
export function gymAt(save: Save, place: string): { gym: Gym; state: "beaten" | "open" | "waiting"} | null {
  const gym = GYMS.find((item) => item.place === place);
  if (!gym) return null;
  const next = REGIONS[regionOf(place)].gyms.find((item) => !save.badges.includes(item.id));
  return { gym, state: save.badges.includes(gym.id) ? "beaten" : next === gym ? "open" : "waiting" };
}
export type TripStatus = { minute: number; share: number; minutesLeft: number; ambush: Npc | null; arrived: boolean };
/** Um desafio segura o relógio da viagem até ser aceito ou recusado. */
export function tripStatus(trip: Trip, now: number): TripStatus {
  const minute = Math.min(trip.minutes, Math.max(0, (now - trip.startedAt) / MINUTE));
  const stop = trip.ambushes.map(({ leg, share, npc }) => ({ npc, at: trip.legs[leg].start + (trip.legs[leg].end - trip.legs[leg].start) * share })).filter((item) => item.at <= minute).sort((a, b) => a.at - b.at)[0];
  const real = stop ? stop.at : minute;
  return { minute: real, share: trip.minutes ? real / trip.minutes : 1, minutesLeft: trip.minutes - real, ambush: stop ? NPC_BY_ID.get(stop.npc) ?? null : null, arrived: !stop && minute >= trip.minutes };
}
/** Contra quem o jogador pode lutar agora. */
export function canFight(save: Save, npcId: string, now: number): boolean {
  if (save.trip) return tripStatus(save.trip, now).ambush?.id === npcId;
  const gym = gymAt(save, save.at);
  return (gym?.gym.id === npcId && gym.state === "open") || npcsAt(save, save.at).some((npc) => npc.id === npcId);
}
/**
 * Caminho até um destino. Quem já está viajando segue até a próxima parada (ou, esperando um barco, sai de onde está) e
 * muda de rumo ali: `stamina` vira a diferença a pagar (negativa devolve), `minutes` o tempo que falta e `kept` quantos trechos da viagem atual ficam.
 */
export function routeTo(save: Save, to: string, mascots: Mascot[], now: number, fast = false): { plan: Plan; stamina: number; minutes: number; turnAt: string | null; kept: number } | null {
  if (regionOf(to) !== regionNow(save) || (save.trip && regionOf(destination(save.trip)) !== regionNow(save)) || !isRevealed(to, badgesIn(save))) return null;
  const means = { ...meansOf(save, mascots, now), fast };
  if (!save.trip) { const plan = planTrip(save.at, to, means); return plan && { plan, stamina: plan.stamina, minutes: plan.minutes, turnAt: null, kept: 0 }; }
  const { trip } = save, { minute } = tripStatus(trip, now), { leg, waiting } = placeOn(trip.legs, minute), index = trip.legs.indexOf(leg);
  const kept = trip.legs.slice(0, waiting ? index : index + 1), turn = waiting ? leg.from : leg.to, from = waiting ? minute : leg.end;
  const tail = turn === to ? null : planTrip(turn, to, { ...means, now: trip.startedAt + from * MINUTE });
  if (turn !== to && !tail) return null;
  const legs = [...kept, ...(tail?.legs ?? []).map((item) => ({ ...item, start: item.start + from, end: item.end + from }))];
  if (!legs.length) { const { x, y } = NODES.get(to)!; legs.push({ from: to, to, points: [[x, y], [x, y]], tiles: 0, by: "foot", start: minute, end: minute }); } // desistiu do barco sem sair do lugar
  const minutes = legs[legs.length - 1].end, stamina = (tail?.stamina ?? 0) - effortOf(trip.legs.slice(kept.length));
  return { plan: { legs, points: legs.flatMap((item) => item.points), minutes, stamina, passages: tail?.passages ?? [], blocked: tail?.blocked ?? [] }, stamina, minutes: minutes - minute, turnAt: turn, kept: kept.length };
}
export const isCity = (id: string) => NODES.get(id)?.type === "city";
/** Item de missão aceita não espera as 12 horas. */
export const searchReadyIn = (save: Save, now: number) => (findsAt(save, save.at, "chao").some((find) => questState(save, QUEST_BY_ID.get(find.quest)!) === "open") ? 0 : Math.max(0, ((save.searched[save.at] ?? -Infinity) + SEARCH.hours * 60 * MINUTE - now) / MINUTE));

// ---------- busca e captura
/** Mascotes do jogador que ainda podem aparecer nas buscas. */
export const looseOf = (save: Save, owned: Mascot[], now: number) => owned.filter((mascot) => !save.caught.includes(mascot.id) && !mascot.hurt && now - (save.down[mascot.id] ?? -Infinity) >= HUNT.restHours * 60 * MINUTE);
export const huntChance = (save: Save, place = save.at) => (save.lure || save.boost?.kind === "scent" ? 1 : Math.min(1, TUNING[place].chance + (save.keys.includes("radar") ? HUNT.radar : 0)));
const huntWeight = (mascot: Mascot, place: string) => 1 + elementsAt(place).reduce((sum, type, i) => sum + (mascot.types.includes(type) ? HUNT.types[i] ?? 0 : 0), 0);
const fits = (mascot: Mascot, place: string) => { const [min, max] = levelsAt(place); return mascot.level >= min && mascot.level <= max; };
/** Quem pode aparecer num local: só mascotes soltos na faixa de nível dele. */
export const looseAt = (save: Save, owned: Mascot[], place: string, now: number) => looseOf(save, owned, now).filter((mascot) => fits(mascot, place));
/** Melhores locais já abertos da região para achar um mascote, do mais provável ao menos. */
export const huntSpots = (save: Save, mascot: Mascot) => MAPS[regionNow(save)].nodes.filter(({ id, type }) => type !== "city" && isRevealed(id, badgesIn(save)) && fits(mascot, id)).map(({ id }) => id).sort((a, b) => huntWeight(mascot, b) - huntWeight(mascot, a)).slice(0, 2);
/** Facilidade de captura pela origem do ovo, de 0 a 1. Sem registro, conta como Raro. */
export const easeOf = ({ origin }: Mascot) => (origin?.startsWith("EGG_GEN") ? 0.85 : ORIGIN_EASE[origin ?? "RARE"] ?? ORIGIN_EASE.RARE);
export function ballPower(item: ItemId, wild: Wild, mascot: Mascot): number {
  const { effect } = ITEMS[item];
  if (effect.kind !== "ball") return 0;
  switch (effect.bonus) {
    case "water": return mascot.types.some((type) => type === "water" || type === "bug") ? 2.5 : 1;
    case "sea": return elementsAt(wild.place)[0] === "water" ? 2.5 : 1;
    case "young": return Math.max(1, 3 - (mascot.level - 1) / 25);
    case "long": return 1 + Math.min(2, wild.turns * 0.2);
    default: return effect.power;
  }
}
/** Chance de a bola segurar: cai com a origem, o nível e a vida; sobe com o estado alterado e com a bola. */
export function catchChance(item: ItemId, wild: Wild, mascot: Mascot): number {
  const power = ballPower(item, wild, mascot), state = !wild.status ? 1 : wild.status === "SLEEP" || wild.status === "FREEZE" ? 1.6 : 1.3;
  return power === Infinity ? 1 : Math.min(0.95, 0.6 * easeOf(mascot) * (mascot.shiny ? 0.8 : 1) * (1 - mascot.level / 200) * (1 - wild.hp * 0.75) * state * power);
}
/** A chance que vale agora, com o efeito da Fruta polida. */
export const throwChance = (save: Save, item: ItemId, wild: Wild, mascot: Mascot) => { const chance = catchChance(item, wild, mascot); return chance < 1 && save.boost?.kind === "aim" ? Math.min(0.95, chance * AIM) : chance; };
/** Chance de fugir depois de escapar de uma bola: os difíceis fogem mais, e todos se cansam das tentativas. */
export const fleeChance = (wild: Wild, mascot: Mascot) => Math.min(0.5, 0.06 + 0.3 * (1 - easeOf(mascot)) + 0.04 * wild.tries);

/** O que uma vitória rende além das moedas. */
export function prizeOf(npc: Npc): [ItemId, number] | null {
  const gym = Object.values(REGIONS).map((region) => region.gyms.findIndex((item) => item.id === npc.id)).find((index) => index >= 0);
  if (gym !== undefined) return LEADER_PRIZES[gym];
  if (!npc.road) return npc.tier === "leader" ? ["ultrabola", 5] : npc.tier === "hard" ? ["grandebola", 1] : ["pokebola", 1];
  return ([["pokebola", 1], null, ["pocao", 1], null] as const)[[...npc.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4] as [ItemId, number] | null;
}

// ---------- ações
export type Action =
  | { type: "travel"; to: string; fast?: boolean } | { type: "cross"; to: string } | { type: "settle" } | { type: "flee" } | { type: "heal" } | { type: "search" }
  | { type: "buy"; item: ItemId } | { type: "buyKey"; key: Key } | { type: "use"; item: ItemId; mascot?: string }
  | { type: "store"; item: ItemId } | { type: "take"; item: ItemId } | { type: "team"; ids: string[] } | { type: "role"; mascot: string; role: string }
  | { type: "battle"; npc: string; won: boolean; completed: boolean; hp: Record<string, number>; status?: Record<string, StatusKind> }
  | { type: "track" } | { type: "leaveWild" } | { type: "throw"; item: ItemId }
  | { type: "skirmish"; turns: number; hp: Record<string, number>; status?: Record<string, StatusKind>; wildHp: number; wildStatus?: StatusKind }
  | { type: "talk"; who: string } | { type: "accept"; quest: string; paid: boolean } | { type: "ask"; find: string; reply: number } | { type: "buyFind"; find: string } | { type: "deliver"; quest: string; ending: number }
  | { type: "craft"; index: number } | { type: "amulet"; element: string } | { type: "dropBoost" }
  | { type: "starter"; index: number } | { type: "trade"; give: Offer; get: Offer };
/** O que um lado põe na mesa de troca: só itens e moedas do modo. */
export type Offer = { items: Partial<Record<ItemId, number>>; coins: number };
export type Context = { now: number; mascots: Mascot[]; random?: () => number };
export type Throw = { item: ItemId; mascot: Mascot; shakes: number; result: "caught" | "broke" | "fled" };
/** `defeated`: mascote do jogador derrotado numa tentativa de captura, para a conta marcar como ferido. */
export type Outcome = { save: Save; note?: string; throw?: Throw; defeated?: Mascot };

/** Ação recusada pelas regras: a mensagem é para o jogador. */
export class Refused extends Error {}
export const fail = (message: string): never => { throw new Refused(message); };
/** Quanto vale um lado da troca, em moedas. */
export const worth = (offer: Offer) => offer.coins + (Object.entries(offer.items) as [ItemId, number][]).reduce((sum, [id, amount]) => sum + ITEMS[id].price * amount, 0);
export const FAIR = 0.9; // parte do valor pedido que o outro lado aceita receber
const add = (box: Partial<Record<ItemId, number>>, item: ItemId, amount: number) => {
  const total = (box[item] ?? 0) + amount, next = { ...box };
  if (total > 0) next[item] = total; else delete next[item];
  return next;
};
const spendStamina = (save: Save, now: number, amount: number) => {
  const have = staminaAt(save, now);
  if (have < amount) fail(`Falta stamina: precisa de ${amount} e você tem ${Math.floor(have)}.`);
  return { value: Math.min(STAMINA.max, have - amount), at: now };
};
const needCenter = (save: Save) => { if (!hasCenter(save)) fail("Só dá para fazer isso em um ponto com baú."); };
/** Tira o obstáculo atual e faz o relógio voltar a correr de onde parou, remarcando os barcos que ficaram para trás. */
function resume(trip: Trip, now: number): Trip {
  const { minute, ambush } = tripStatus(trip, now);
  if (!ambush) return trip;
  const startedAt = now - minute * MINUTE, legs = schedule(trip.legs, startedAt, minute);
  return { ...trip, legs, minutes: legs[legs.length - 1].end, startedAt, ambushes: trip.ambushes.filter((item) => item.npc !== ambush.id) };
}
/** Quem vai parar o jogador no caminho: treinadores dos dois lados de cada trecho por terra ou nado, em qualquer ponto dele. */
function challengers(save: Save, legs: Leg[], from: number, random: () => number): Trip["ambushes"] {
  const found: Trip["ambushes"] = [];
  legs.forEach((leg, i) => {
    if (i < from || leg.by === "boat" || found.length >= CHALLENGE.most) return;
    const rivals = [...npcsAt(save, leg.from), ...npcsAt(save, leg.to)].filter((npc) => npc.intercepts && !found.some((item) => item.npc === npc.id));
    if (rivals.length && random() < CHALLENGE.chance) found.push({ leg: i, share: 0.2 + random() * 0.6, npc: rivals[Math.floor(random() * rivals.length)].id });
  });
  return found;
}
/** Guarda um prêmio; o que não cabe na mochila vai para o baú. */
function award(save: Save, [item, amount]: [ItemId, number]): Save {
  const fits = Math.min(amount, Math.max(0, roomFor(save, item)));
  return { ...save, bag: fits ? add(save.bag, item, fits) : save.bag, chest: fits < amount ? add(save.chest, item, amount - fits) : save.chest };
}

/** Carimba o lugar no livro. A área completa paga um prêmio. */
function stamp(save: Save, place: string): Outcome {
  if (save.visited.includes(place)) return { save };
  const next = { ...save, visited: [...save.visited, place] }, area = areaOf(place);
  if (!area.places.every((id) => next.visited.includes(id))) return { save: next };
  return { save: award({ ...next, coins: save.coins + STAMP_PRIZE.coins }, STAMP_PRIZE.item), note: `Área completa no livro: ${area.name}! +${STAMP_PRIZE.coins} moedas e ${STAMP_PRIZE.item[1]}x ${ITEMS[STAMP_PRIZE.item[0]].name}.` };
}
/** Só conversa quem está no mesmo lugar. */
const needHere = (save: Save, who: string) => { if (save.trip || save.at !== homeOf(who) || !PEOPLE.has(who)) fail("Chegue mais perto para conversar."); };

/** Aplica uma ação ou lança um erro com a mensagem para o jogador. */
export function act(save: Save, action: Action, { now, mascots: owned, random = Math.random }: Context): Outcome {
  const mascots = rosterOf(save, owned);
  switch (action.type) {
    case "settle": {
      if (!save.trip || !tripStatus(save.trip, now).arrived) return { save };
      const at = destination(save.trip);
      return stamp({ ...save, at, trip: null, lastCenter: PLACES[at]?.center ? at : save.lastCenter, boost: save.boost?.kind === "ticket" && byBoat(save.trip.legs) ? null : save.boost }, at);
    }
    case "travel": {
      if (save.trip && tripStatus(save.trip, now).ambush) fail("Responda ao desafio primeiro.");
      if (save.wild) fail("Há um mascote na sua frente. Capture ou deixe ir embora primeiro.");
      const route = routeTo(save, action.to, mascots, now, action.fast);
      if (!route) return fail("Não há caminho conhecido até lá.");
      const { plan, kept, stamina } = route;
      if (plan.blocked.length) fail(plan.blocked[0].lock.reason);
      // Mudar de rumo cobra a passagem se agora há barco, ou devolve se deixou de haver.
      const fare = (Number(byBoat(plan.legs)) - Number(byBoat(save.trip?.legs))) * fareOf(save), able = teamOf(save, mascots).some((mascot) => hpOf(save, mascot.id) > 0);
      const ambushes = [...(save.trip?.ambushes.filter((item) => item.leg < kept) ?? []), ...(save.repel || !able ? [] : challengers(save, plan.legs, kept, random))];
      return { save: { ...save, stamina: spendStamina(save, now, stamina), coins: save.coins - fare, repel: save.trip ? save.repel : Math.max(0, save.repel - 1), trip: { legs: plan.legs, points: plan.points, minutes: plan.minutes, startedAt: save.trip?.startedAt ?? now, ambushes } } };
    }
    case "cross": {
      if (save.trip) fail("Espere chegar.");
      const found = portsAt(save, save.at).find((item) => item.to === action.to);
      if (!found) return fail("Não há ligação daqui até lá.");
      if (found.closed) fail(found.closed);
      if (save.coins < found.port.coins) fail("Moedas insuficientes.");
      if (save.wild) fail("Há um mascote na sua frente. Capture ou deixe ir embora primeiro.");
      const { x, y } = NODES.get(save.at)!, wait = (portLeaves(found.port, save.at, now) - now) / MINUTE, points: Point[] = [[x, y], [x, y]]; // fica no embarque até chegar: os dois lados são mapas diferentes
      return { save: { ...save, coins: save.coins - found.port.coins, trip: { legs: [{ from: save.at, to: action.to, points, tiles: 0, by: found.port.ship ? "boat" : "foot", start: wait, end: wait + found.port.minutes }], points, minutes: wait + found.port.minutes, startedAt: now, ambushes: [] } } };
    }
    case "flee": {
      const trip = save.trip ?? fail("Você não está viajando."), { ambush } = tripStatus(trip, now);
      if (!ambush) fail("Ninguém está no seu caminho.");
      return { save: { ...save, trip: resume(trip, now), stamina: { value: Math.max(0, staminaAt(save, now) - REFUSE_STAMINA), at: now } }, note: `Você recusou e seguiu caminho (${REFUSE_STAMINA} de stamina).` };
    }
    case "heal":
      needCenter(save);
      return { save: { ...save, hp: {}, status: {} }, note: "Vida e estados do time recuperados." };
    case "search": {
      if (save.trip) fail("Espere chegar.");
      if (searchReadyIn(save, now) > 0) fail("Você já vasculhou este lugar. Volte mais tarde.");
      const stamina = spendStamina(save, now, SEARCH.stamina), found: Save = { ...save, stamina, searched: { ...save.searched, [save.at]: now } };
      const [lost] = findsAt(save, save.at, "chao");
      if (lost) return { save: { ...found, finds: [...save.finds, lost.id] }, note: `Você achou: ${lost.name}! Está no Livro de Aventura.` };
      const spot = TUNING[save.at], items = (Object.entries(spot.drops) as [ItemId, number][]).flatMap(([id, weight]) => Array<ItemId>(weight).fill(id)), elements = elementsAt(save.at);
      let next: Save, note: string;
      if (random() < spot.coins || !items.length) { const coins = 20 + Math.floor(random() * 31); next = { ...found, coins: save.coins + coins }; note = `Você achou ${coins} moedas`; }
      else { const item = items[Math.floor(random() * items.length)]; next = award(found, [item, 1]); note = `Você achou: ${ITEMS[item].name}`; }
      if (!elements.length) return { save: next, note: `${note}.` };
      const roll = random(), element = elements[roll < 0.7 ? 0 : roll < 0.9 ? 1 : 2] ?? elements[0], amount = random() < 0.5 ? 2 : 1;
      return { save: { ...next, mats: { ...save.mats, [element]: (save.mats[element] ?? 0) + amount } }, note: `${note} e ${amount}x ${MATERIALS[element]}.` };
    }
    case "track": {
      if (save.trip) fail("Espere chegar.");
      if (isCity(save.at)) fail("Mascotes só aparecem fora das cidades.");
      if (save.wild) fail("Já há um mascote na sua frente.");
      const loose = looseAt(save, owned, save.at, now);
      if (!loose.length) fail(`Nenhum mascote seu do nível ${levelsAt(save.at).join(" ao ")} está solto agora.`);
      const next: Save = { ...save, stamina: spendStamina(save, now, HUNT.stamina), lure: false, boost: save.boost?.kind === "scent" ? null : save.boost };
      if (random() >= huntChance(save)) return { save: next, note: "Só rastros desta vez. Procure de novo." };
      const scent = save.boost?.kind === "scent" ? save.boost.type : null, drawn = scent ? loose.filter((item) => item.types.includes(scent)) : [], pool = drawn.length ? drawn : loose;
      let ticket = random() * pool.reduce((sum, mascot) => sum + huntWeight(mascot, save.at), 0);
      const mascot = pool.find((item) => (ticket -= huntWeight(item, save.at)) < 0) ?? pool[pool.length - 1];
      return { save: { ...next, wild: { id: mascot.id, place: save.at, hp: 1, turns: 0, tries: 0 } }, note: `${mascot.name} apareceu!` };
    }
    case "leaveWild":
      return { save: { ...save, wild: null }, note: "Você deixou o mascote ir. Ele pode aparecer de novo." };
    case "skirmish": {
      const wild = save.wild ?? fail("Não há mascote aqui."), mascot = owned.find((item) => item.id === wild.id) ?? fail("Este mascote não está mais disponível.");
      const cleared = Object.fromEntries(Object.entries(save.status).filter(([id]) => !(id in action.hp)));
      const next: Save = { ...save, hp: { ...save.hp, ...action.hp }, status: { ...cleared, ...action.status }, wild: { ...wild, hp: Math.min(1, Math.max(0, action.wildHp)), status: action.wildStatus, turns: wild.turns + action.turns } };
      if (action.wildHp > 0) return { save: next };
      return { save: { ...next, wild: null, down: { ...save.down, [wild.id]: now } }, defeated: mascot, note: `${mascot.name} foi derrotado.` };
    }
    case "throw": {
      const wild = save.wild ?? fail("Não há mascote aqui."), mascot = owned.find((item) => item.id === wild.id) ?? fail("Este mascote não está mais disponível.");
      if (!isBall(action.item) || !save.bag[action.item]) fail("Você não tem esta bola.");
      const next: Save = { ...save, bag: add(save.bag, action.item, -1), boost: save.boost?.kind === "aim" ? null : save.boost }, chance = throwChance(save, action.item, wild, mascot), roll = random(), thrown = { item: action.item, mascot };
      if (roll < chance) {
        const status = wild.status ? { ...save.status, [wild.id]: wild.status } : save.status;
        return { save: { ...next, wild: null, caught: [...save.caught, wild.id], hp: { ...save.hp, [wild.id]: wild.hp }, status, team: save.team.length < TEAM_SIZE ? [...save.team, wild.id] : save.team }, throw: { ...thrown, shakes: 3, result: "caught" }, note: `${mascot.name} foi capturado!${save.team.length < TEAM_SIZE ? " Já está no time." : " Ele espera você no baú."}` };
      }
      const shakes = Math.min(2, Math.floor((1 - (roll - chance) / (1 - chance)) * 3)); // quanto mais perto, mais a bola balança
      if (random() < fleeChance(wild, mascot)) return { save: { ...next, wild: null }, throw: { ...thrown, shakes, result: "fled" }, note: `${mascot.name} fugiu! Ele pode aparecer em outra busca.` };
      return { save: { ...next, wild: { ...wild, tries: wild.tries + 1 } }, throw: { ...thrown, shakes, result: "broke" }, note: `${mascot.name} escapou da bola!` };
    }
    case "buy": {
      const { price, name } = ITEMS[action.item];
      if (save.trip || !(PLACES[save.at]?.market?.includes(action.item) || specialtyOf(save.at) === action.item || merchantHere(save.at, now)?.items.includes(action.item))) fail("Este mercado não vende isso.");
      if (soldOut(save, action.item, now)) fail("Só uma por dia. Volte amanhã.");
      if (save.coins < price) fail("Moedas insuficientes.");
      if (roomFor(save, action.item) <= 0) fail(isBall(action.item) ? "Bolsa de bolas cheia." : "Mochila cheia. Guarde algo no baú.");
      return { save: { ...save, coins: save.coins - price, bag: add(save.bag, action.item, 1), daily: ITEMS[action.item].city ? { ...save.daily, [action.item]: now } : save.daily }, note: `${name} na mochila.` };
    }
    case "buyKey": {
      const { price, name } = KEYS[action.key];
      if (save.trip || !PLACES[save.at]?.keys?.includes(action.key)) fail("Este mercado não vende isso.");
      if (save.keys.includes(action.key)) fail("Você já tem este item.");
      if (save.coins < price) fail("Moedas insuficientes.");
      return { save: { ...save, coins: save.coins - price, keys: [...save.keys, action.key] }, note: `${name} é sua. Não ocupa espaço na mochila.` };
    }
    case "store":
    case "take": {
      needCenter(save);
      const [from, to] = action.type === "store" ? (["bag", "chest"] as const) : (["chest", "bag"] as const);
      if (!save[from][action.item]) fail("Item não encontrado.");
      if (to === "bag" && roomFor(save, action.item) <= 0) fail("Mochila cheia.");
      return { save: { ...save, [from]: add(save[from], action.item, -1), [to]: add(save[to], action.item, 1) } };
    }
    case "team": {
      needCenter(save);
      const ids = [...new Set(action.ids)].filter((id) => mascots.some((mascot) => mascot.id === id));
      if (ids.length > TEAM_SIZE) fail(`O time leva no máximo ${TEAM_SIZE} mascotes.`);
      return { save: { ...save, team: ids } };
    }
    case "role":
      return { save: { ...save, roles: { ...save.roles, [action.mascot]: action.role } } };
    case "use": {
      if (!save.bag[action.item]) fail("Este item não está na mochila.");
      const { name, effect } = ITEMS[action.item], used = { ...save, bag: add(save.bag, action.item, -1) };
      const target = teamOf(save, mascots).find((mascot) => mascot.id === action.mascot);
      const team = teamOf(save, mascots).filter((mascot) => hpOf(save, mascot.id) > 0);
      switch (effect.kind) {
        case "heal":
        case "revive": {
          if (!target) return fail("Escolha um mascote do time.");
          const hp = hpOf(save, target.id);
          if (effect.kind === "heal" && hp <= 0) fail(`${target.name} está desmaiado. Use um Reviver.`);
          if (effect.kind === "revive" && hp > 0) fail(`${target.name} não está desmaiado.`);
          const cures = effect.kind === "heal" && effect.cure && save.status[target.id];
          if (hp >= 1 && !cures) fail(`${target.name} já está com a vida cheia.`);
          const { [target.id]: _healed, ...others } = save.status;
          return { save: { ...used, status: cures ? others : save.status, hp: { ...save.hp, [target.id]: Math.min(1, hp + effect.share) } }, note: `${name} usada em ${target.name}.` };
        }
        case "cure": {
          if (!target) return fail("Escolha um mascote do time.");
          const kind = save.status[target.id];
          if (!kind) return fail(`${target.name} não tem nenhum estado alterado.`);
          if (effect.only && !effect.only.includes(kind)) fail(`${name} não cura este estado.`);
          const { [target.id]: _cured, ...status } = save.status;
          return { save: { ...used, status }, note: `${target.name} está curado.` };
        }
        case "healAll":
          if (!team.some((mascot) => hpOf(save, mascot.id) < 1)) fail("Ninguém precisa disso agora.");
          return { save: { ...used, hp: { ...save.hp, ...Object.fromEntries(team.map((mascot) => [mascot.id, Math.min(1, hpOf(save, mascot.id) + effect.share)])) } }, note: "O time recuperou o fôlego." };
        case "stamina": {
          const have = staminaAt(save, now);
          if (have >= STAMINA.max - 1) fail("Sua stamina já está cheia.");
          return { save: { ...used, stamina: { value: Math.min(STAMINA.max, have + effect.amount), at: now } }, note: "Stamina recuperada." };
        }
        case "repel":
          if (save.repel) fail("O repelente já está valendo.");
          return { save: { ...used, repel: effect.trips }, note: effect.trips > 1 ? `Ninguém vai parar você nas próximas ${effect.trips} viagens.` : "Ninguém vai parar você na próxima viagem." };
        case "lure":
          if (save.lure) fail("O cheiro do mel ainda está no ar.");
          return { save: { ...used, lure: true }, note: "Sua próxima busca vai achar um mascote." };
        case "rummage": {
          if (save.trip || searchReadyIn(save, now) <= 0) fail("Aqui ainda dá para vasculhar sem ele.");
          const { [save.at]: _again, ...searched } = save.searched;
          return { save: { ...used, searched }, note: "Pode vasculhar este lugar de novo." };
        }
        case "boost":
          if (save.boost) fail("Só um efeito por vez. O anterior ainda está valendo.");
          if (save.trip) fail("Use antes de viajar ou depois de chegar.");
          return { save: { ...used, boost: effect.boost }, note: `${name}: já está valendo.` };
        case "ball": return fail("Bolas se usam diante de um mascote. Procure um fora das cidades.");
        case "escape":
          if (!save.trip && save.at === save.lastCenter) fail("Você já está em um ponto com baú.");
          return { save: { ...used, at: save.lastCenter, trip: null, wild: null }, note: "Você voltou ao último ponto com baú." };
        case "hurry": {
          const trip = save.trip ?? fail("Use durante uma viagem."), { minute, minutesLeft, ambush } = tripStatus(trip, now);
          if (ambush) fail("Responda ao desafio primeiro.");
          if (trip.legs.some((leg) => leg.by === "boat" && leg.end > minute)) fail("Não há carona para quem ainda vai pegar o barco.");
          const next = minute + minutesLeft * effect.share;
          return { save: { ...used, trip: { ...trip, startedAt: now - next * MINUTE, ambushes: trip.ambushes.filter(({ leg, share }) => trip.legs[leg].start + (trip.legs[leg].end - trip.legs[leg].start) * share > next) } }, note: "Você pegou uma carona." };
        }
      }
      return fail("Item sem efeito.");
    }
    case "battle": {
      if (!canFight(save, action.npc, now)) fail("Este desafio não está disponível.");
      const npc = NPC_BY_ID.get(action.npc)!, gym = GYMS.some((item) => item.id === npc.id), won = action.won && action.completed, { boost } = save;
      const spent = boost?.kind === "ward" || (boost?.kind === "luck" && won) ? null : boost?.kind === "charm" ? (boost.left > 1 ? { ...boost, left: boost.left - 1 } : null) : boost;
      const status = Object.fromEntries(Object.entries(action.status ?? {}).filter(([, kind]) => !(boost?.kind === "ward" && boost.only.includes(kind)))), coins = npc.coins + (boost?.kind === "luck" ? Math.min(LUCK_MAX, npc.coins) : 0);
      const next: Save = { ...save, hp: { ...save.hp, ...action.hp }, trip: save.trip && resume(save.trip, now), status: { ...Object.fromEntries(Object.entries(save.status).filter(([id]) => !(id in action.hp))), ...status }, boost: spent, fights: save.fights + 1 };
      if (!won) return { save: next, note: action.won ? "Você venceu a luta, mas não cumpriu o desafio." : `Desta vez a vitória foi de ${npc.name}.` };
      const prize = prizeOf(npc), paid = prize ? award(next, prize) : next;
      return { save: { ...paid, coins: save.coins + coins, beaten: gym ? save.beaten : [...save.beaten, npc.id], badges: gym ? [...save.badges, npc.id] : save.badges }, note: `Vitória! +${coins} moedas${prize ? ` e ${prize[1]}x ${ITEMS[prize[0]].name}` : ""}.` };
    }
    case "talk": {
      needHere(save, action.who);
      const news = cluesFrom(save, action.who).map(({ find }) => find).filter((find) => !save.clues.includes(find.id));
      if (!news.length && save.met.includes(action.who)) return { save };
      return { save: { ...save, met: save.met.includes(action.who) ? save.met : [...save.met, action.who], clues: [...save.clues, ...news.map((find) => find.id)] }, note: news.length ? `Pista anotada no livro: ${news.map((find) => find.name).join(", ")}.` : undefined };
    }
    case "accept": {
      const quest = QUEST_BY_ID.get(action.quest) ?? fail("Missão desconhecida.");
      needHere(save, quest.giver);
      if (questState(save, quest) !== "offer") fail("Este pedido não está aberto.");
      return { save: { ...save, coins: save.coins + (action.paid ? QUEST_PAY.ahead : 0), quests: { ...save.quests, [quest.id]: action.paid ? { paid: true } : {} } }, note: `Nova missão no livro: ${quest.title}.` };
    }
    case "ask": {
      const find = FIND_BY_ID.get(action.find), reply = find?.replies?.[action.reply];
      if (!find?.from || !reply) return fail("Resposta desconhecida.");
      needHere(save, find.from);
      if (hasFind(save, find.id) || questState(save, QUEST_BY_ID.get(find.quest)!) !== "open") fail("Não há nada para pedir agora.");
      if (reply.cost === "ofende") return { save: { ...save, offended: [...new Set([...save.offended, find.id])] } };
      if (reply.cost === undefined && save.offended.includes(find.id)) fail("Depois do que você disse, só pagando.");
      if (save.coins < (reply.cost ?? 0)) fail("Moedas insuficientes.");
      return { save: { ...save, coins: save.coins - (reply.cost ?? 0), finds: [...save.finds, find.id] }, note: `Você recebeu: ${find.name}.` };
    }
    case "buyFind": {
      const find = FIND_BY_ID.get(action.find);
      if (!find?.price || save.trip || !findsAt(save, save.at, "loja").some((item) => item.id === find.id)) return fail("Não está à venda aqui.");
      if (save.coins < find.price) fail("Moedas insuficientes.");
      return { save: { ...save, coins: save.coins - find.price, finds: [...save.finds, find.id] }, note: `${find.name}: guardado com as coisas do livro.` };
    }
    case "deliver": {
      const quest = QUEST_BY_ID.get(action.quest) ?? fail("Missão desconhecida."), ending = quest.endings[action.ending] ?? fail("Escolha desconhecida.");
      needHere(save, quest.giver);
      if (questState(save, quest) !== "ready") fail("Ainda faltam coisas para entregar.");
      const bag = (Object.entries(quest.goods ?? {}) as [ItemId, number][]).reduce((box, [item, n]) => add(box, item, -n), save.bag);
      const mats = Object.entries(quest.mats ?? {}).reduce((left, [type, n]) => payMaterials(left, [type], n)!, save.mats);
      const coins = Math.round(ending.coins * (save.quests[quest.id].paid ? 1 : QUEST_PAY.thanks));
      const paid = ending.items.reduce(award, { ...save, bag, mats, coins: save.coins + coins, quests: { ...save.quests, [quest.id]: { ...save.quests[quest.id], ending: action.ending } } });
      return { save: paid, note: `${quest.title}: concluída! +${coins} moedas${ending.items.map(([item, n]) => `, ${n}x ${ITEMS[item].name}`).join("")}.` };
    }
    case "craft": {
      const recipe = CRAFTS[action.index] ?? fail("Receita desconhecida.");
      needHere(save, recipe.who);
      const mats = payMaterials(save.mats, recipe.types, recipe.n) ?? fail("Faltam materiais.");
      if (roomFor(save, recipe.item) <= 0) fail(isBall(recipe.item) ? "Bolsa de bolas cheia." : "Mochila cheia. Guarde algo no baú.");
      return { save: { ...save, mats, bag: add(save.bag, recipe.item, 1) }, note: `Feito à mão: ${ITEMS[recipe.item].name}.` };
    }
    case "amulet": {
      needHere(save, AMULET.who);
      if (save.boost) fail("Só um efeito por vez. O anterior ainda está valendo.");
      const mats = MATERIALS[action.element] ? payMaterials(save.mats, [action.element], AMULET.n) : null;
      if (!mats) return fail("Faltam materiais.");
      return { save: { ...save, mats, boost: { kind: "charm", type: action.element, left: AMULET.left } }, note: `Amuleto pronto. Vale nas próximas ${AMULET.left} lutas.` };
    }
    case "dropBoost":
      if (save.trip) fail("Espere chegar.");
      return { save: { ...save, boost: null }, note: "Efeito encerrado." };
    case "starter":
      if (save.starter !== null || !STARTERS[action.index]) fail("O inicial já foi escolhido.");
      return { save: { ...save, starter: action.index, team: [STARTER_ID, ...save.team].slice(0, TEAM_SIZE) }, note: "Sua aventura começou!" };
    case "trade": {
      if (save.trip || !isCity(save.at)) fail("Trocas só podem ser feitas dentro de uma cidade.");
      const { give, get } = action, given = Object.entries(give.items) as [ItemId, number][], got = Object.entries(get.items) as [ItemId, number][];
      if ([give.coins, get.coins, ...given.map(([, n]) => n), ...got.map(([, n]) => n)].some((n) => !Number.isInteger(n) || n < 0)) fail("Oferta inválida.");
      if (get.items.masterbola || worth(give) < worth(get) * FAIR) fail("O outro lado não aceita esta troca.");
      if (save.coins < give.coins) fail("Moedas insuficientes.");
      if (given.some(([id, n]) => (save.bag[id] ?? 0) < n)) fail("Você não tem mais os itens oferecidos.");
      const bag = [...given.map(([id, n]) => [id, -n] as const), ...got].reduce((box, [id, n]) => add(box, id, n), save.bag), next = { ...save, bag, coins: save.coins - give.coins + get.coins };
      if (bagCount(next) > bagSize(next) || ballCount(next) > BALL_SIZE) fail("Não cabe na mochila. Guarde algo no baú.");
      return { save: next, note: "Troca concluída." };
    }
  }
}

/** Lê um progresso salvo. Qualquer coisa fora do formato vira começo novo. */
export function readSave(value: unknown, now: number): Save {
  const saved = value as Save | null;
  const fresh = newSave(now);
  if (!saved || typeof saved !== "object" || saved.version !== 1 || typeof saved.stamina?.value !== "number" || !Array.isArray(saved.badges) || !Array.isArray(saved.team)) return fresh;
  const old = saved as Omit<Save, "repel"> & { repel: boolean | number; trip: { stops?: { id: string }[] } | null };
  const been = [saved.at, saved.lastCenter, "pallet-town", ...Object.keys(saved.searched ?? {}), ...[...(saved.beaten ?? []), ...saved.badges].flatMap((id) => NPC_BY_ID.get(id)?.place ?? [])];
  return {
    ...fresh, ...saved, visited: saved.visited ?? [...new Set(been)].filter((id) => NODES.has(id)), repel: Number(old.repel ?? 0),
    caught: saved.caught ?? saved.team.filter((id) => id !== STARTER_ID), // antes da captura existir, quem estava no time fica
    ...(old.trip?.stops ? { trip: null, at: old.trip.stops[old.trip.stops.length - 1].id } : {}), // viagem no formato antigo termina na hora
  };
}
/** Move todas as horas guardadas junto com o relógio de teste. */
export const shiftSave = (save: Save, by: number): Save => {
  const moved = (times: Record<string, number>) => Object.fromEntries(Object.entries(times).map(([id, at]) => [id, at + by]));
  return { ...save, stamina: { ...save.stamina, at: save.stamina.at + by }, trip: save.trip && { ...save.trip, startedAt: save.trip.startedAt + by }, searched: moved(save.searched), down: moved(save.down), daily: moved(save.daily) };
};
