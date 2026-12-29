// Regras do modo Mapa. Funções puras (estado + ação + hora -> novo estado): hoje rodam no navegador;
// quando o modo for para o banco, a mesma função decide no servidor.
import { getPokemonName, getPokemonTypes, getSpriteUrl } from "@/lib/mascot-data";
import { resolveAbilitySlug } from "@/lib/abilities";
import type { StatusKind } from "@/lib/abilities/status";
import { toLeagueMascot } from "@/lib/league-combat";
import { BAG_SIZE, BOAT_FARE, FLEE_STAMINA, GYMS, INTERCEPT_CHANCE, ITEMS, KEYS, NPCS, NPC_BY_ID, PLACES, PORTS, REGIONS, SEARCH, STAMINA, START_BAG, START_COINS, STARTERS, STARTER_LEVEL, type Gym, type ItemId, type Key, type Npc, type Port, type RegionId } from "./content";
import { NODES, boatStatus, isRevealed, regionOf, planStops, planTrip, type Means, type Plan, type Point } from "./map";

export type Mascot = {
  id: string; pokemonId: number; name: string; level: number; types: string[]; role: string; personality: string | null; sprite: string;
  force: number; agility: number; charisma: number; instinct: number; vitality: number;
  ability: string | null; abilityType?: string | null;
  season?: number;
  sample?: boolean; // de exemplo, enquanto ninguém tem mascote da Temporada 2
};
export type Trip = { stops: Plan["stops"]; points: Point[]; minutes: number; startedAt: number; ambushes: { share: number; npc: string }[]; boat: boolean; stamina: number };
export type Save = {
  version: 1; at: string; trip: Trip | null; stamina: { value: number; at: number }; coins: number;
  badges: string[]; beaten: string[]; keys: Key[]; bag: Partial<Record<ItemId, number>>; chest: Partial<Record<ItemId, number>>;
  team: string[]; roles: Record<string, string>; hp: Record<string, number>; // vida de 0 a 1; ausente = cheia
  status: Record<string, StatusKind>; // estado alterado que ficou da última luta
  starter: number | null; // posição em STARTERS
  repel: boolean; lastCenter: string; searched: Record<string, number>;
};
export const TEAM_SIZE = 6;
const MINUTE = 60_000;

export const newSave = (now: number): Save => ({
  version: 1, at: "pallet-town", trip: null, stamina: { value: STAMINA.max, at: now }, coins: START_COINS, badges: [], beaten: [], keys: [],
  bag: { ...START_BAG }, chest: {}, team: [], roles: {}, hp: {}, status: {}, starter: null, repel: false, lastCenter: "pallet-town", searched: {},
});

export const STARTER_ID = "starter";
/** O inicial é calculado do progresso: cada vitória vale um nível. */
export function starterOf(save: Pick<Save, "starter" | "beaten" | "badges">): Mascot | null {
  if (save.starter === null || !STARTERS[save.starter]) return null;
  const { line, role, personality, spread } = STARTERS[save.starter], level = STARTER_LEVEL + save.beaten.length + save.badges.length;
  const pokemonId = [...line].reverse().find(([from]) => level >= from)![1], total = 55 + level * 5;
  const [force, agility, charisma, instinct, vitality] = spread.map((share) => Math.round(share * total));
  return { id: STARTER_ID, pokemonId, name: getPokemonName(pokemonId), level, types: getPokemonTypes(pokemonId), role, personality, sprite: getSpriteUrl(pokemonId), force, agility, charisma, instinct, vitality, ability: resolveAbilitySlug({ pokemonId }) };
}
/** Todos que o jogador pode pôr no time: o inicial e os mascotes da liga. */
export const rosterOf = (save: Save, mascots: Mascot[]) => { const starter = starterOf(save); return starter ? [starter, ...mascots] : mascots; };
/** A vida máxima é a mesma que o motor da liga calcula. */
export const leagueUnit = (m: Mascot, slot = 1, role = m.role) => toLeagueMascot({ id: m.id, playerId: "player", pokemonId: m.pokemonId, nickname: m.name, level: m.level, statForce: m.force, statAgility: m.agility, statInstinct: m.instinct, statVitality: m.vitality, statCharisma: m.charisma, primaryTypeOverride: m.types[0], secondaryTypeOverride: m.types[1], personality: m.personality }, slot, role);

// ---------- leituras
export const regionNow = (save: Pick<Save, "at">) => regionOf(save.at);
export const badgesIn = (save: Save, region: RegionId = regionNow(save)) => REGIONS[region].gyms.filter((gym) => save.badges.includes(gym.id)).length;
export const nextGym = (save: Save) => REGIONS[regionNow(save)].gyms.find((gym) => !save.badges.includes(gym.id));
/** Ligações com outras regiões que saem de um local. `closed` diz o que falta para usar. */
export const portsAt = (save: Save, place: string): { port: Port; to: string; closed: string | null }[] => PORTS.filter((port) => port.ends.includes(place)).map((port) => {
  const to = port.ends[port.ends[0] === place ? 1 : 0], region = REGIONS[regionOf(to)], before = region.needs;
  const missing = before && badgesIn(save, before) < REGIONS[before].gyms.length;
  return { port, to, closed: missing ? `Vença os ${REGIONS[before].gyms.length} líderes de ${REGIONS[before].name} para embarcar.` : isRevealed(to, badgesIn(save, regionOf(to))) ? null : `${NODES.get(to)!.name} ainda está na névoa. Chegue lá por ${region.name} primeiro.` };
});
export const staminaAt = (save: Save, now: number) => Math.min(STAMINA.max, save.stamina.value + Math.max(0, now - save.stamina.at) / MINUTE / STAMINA.minutesPerPoint);
export const bagCount = (save: Save) => Object.values(save.bag).reduce((sum, amount) => sum + (amount ?? 0), 0);
export const hpOf = (save: Save, id: string) => save.hp[id] ?? 1;
export const teamOf = (save: Save, mascots: Mascot[]) => save.team.flatMap((id) => mascots.find((mascot) => mascot.id === id) ?? []);
export const hasCenter = (save: Save) => !save.trip && Boolean(PLACES[save.at]?.center);
export const meansOf = (save: Save, mascots: Mascot[], now: number): Means => ({
  badges: badgesIn(save), keys: save.keys, boat: boatStatus(now).open && save.coins >= BOAT_FARE,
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
export type TripStatus = { share: number; minutesLeft: number; ambush: Npc | null; arrived: boolean };
/** Uma interceptação segura o relógio da viagem até ser resolvida. */
export function tripStatus(trip: Trip, now: number): TripStatus {
  const share = Math.min(1, Math.max(0, (now - trip.startedAt) / MINUTE / trip.minutes));
  const stop = trip.ambushes.find((item) => item.share <= share);
  const real = stop ? stop.share : share;
  return { share: real, minutesLeft: (1 - real) * trip.minutes, ambush: stop ? NPC_BY_ID.get(stop.npc) ?? null : null, arrived: !stop && share >= 1 };
}
/** Contra quem o jogador pode lutar agora. */
export function canFight(save: Save, npcId: string, now: number): boolean {
  if (save.trip) return tripStatus(save.trip, now).ambush?.id === npcId;
  const gym = gymAt(save, save.at);
  return (gym?.gym.id === npcId && gym.state === "open") || npcsAt(save, save.at).some((npc) => npc.id === npcId);
}
/**
 * Caminho até um destino. Quem já está viajando segue até a próxima parada e muda de rumo ali: `stamina` vira a
 * diferença a pagar (negativa devolve) e `minutes` o tempo que falta.
 */
export function routeTo(save: Save, to: string, mascots: Mascot[], now: number): { plan: Plan; stamina: number; minutes: number; turnAt: string | null } | null {
  if (regionOf(to) !== regionNow(save) || (save.trip && regionOf(save.trip.stops.at(-1)!.id) !== regionNow(save)) || !isRevealed(to, badgesIn(save))) return null;
  const means = meansOf(save, mascots, now);
  if (!save.trip) { const plan = planTrip(save.at, to, means); return plan && { plan, stamina: plan.stamina, minutes: plan.minutes, turnAt: null }; }
  const { trip } = save, { share } = tripStatus(trip, now), index = Math.max(1, trip.stops.findIndex((stop) => stop.share > share)), turn = trip.stops[index];
  const tail = turn.id === to ? null : planTrip(turn.id, to, means);
  if (turn.id !== to && !tail) return null;
  const walked = trip.stops.slice(0, index + 1).map((stop) => stop.id);
  const plan = { ...planStops([...walked, ...(tail?.stops.slice(1).map((stop) => stop.id) ?? [])], means), passages: tail?.passages ?? [], blocked: tail?.blocked ?? [] };
  // ponytail: a devolução supõe gasto igual por trecho; com barco no meio erra alguns pontos.
  return { plan, stamina: (tail?.stamina ?? 0) - Math.round(trip.stamina * (1 - turn.share)), minutes: plan.minutes - share * trip.minutes, turnAt: turn.id };
}
export const isCity = (id: string) => NODES.get(id)?.type === "city";
export const searchReadyIn = (save: Save, now: number) => Math.max(0, ((save.searched[save.at] ?? -Infinity) + SEARCH.hours * 60 * MINUTE - now) / MINUTE);

// ---------- ações
export type Action =
  | { type: "travel"; to: string } | { type: "cross"; to: string } | { type: "settle" } | { type: "flee" } | { type: "heal" } | { type: "search" }
  | { type: "buy"; item: ItemId } | { type: "buyKey"; key: Key } | { type: "use"; item: ItemId; mascot?: string }
  | { type: "store"; item: ItemId } | { type: "take"; item: ItemId } | { type: "team"; ids: string[] } | { type: "role"; mascot: string; role: string }
  | { type: "battle"; npc: string; won: boolean; completed: boolean; hp: Record<string, number>; status?: Record<string, StatusKind> }
  | { type: "starter"; index: number } | { type: "trade"; give: Offer; get: Offer };
/** O que um lado põe na mesa de troca: só itens e moedas do modo. */
export type Offer = { items: Partial<Record<ItemId, number>>; coins: number };
export type Context = { now: number; mascots: Mascot[]; random?: () => number };
export type Outcome = { save: Save; note?: string };

const fail = (message: string): never => { throw new Error(message); };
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
/** Tira o obstáculo atual e faz o relógio da viagem voltar a correr de onde parou. */
function resume(trip: Trip, now: number): Trip {
  const { share, ambush } = tripStatus(trip, now);
  return ambush ? { ...trip, startedAt: now - share * trip.minutes * MINUTE, ambushes: trip.ambushes.filter((item) => item.npc !== ambush.id) } : trip;
}

/** Aplica uma ação ou lança um erro com a mensagem para o jogador. */
export function act(save: Save, action: Action, { now, mascots: owned, random = Math.random }: Context): Outcome {
  const mascots = rosterOf(save, owned);
  switch (action.type) {
    case "settle": {
      if (!save.trip || !tripStatus(save.trip, now).arrived) return { save };
      const at = save.trip.stops[save.trip.stops.length - 1].id;
      return { save: { ...save, at, trip: null, lastCenter: PLACES[at]?.center ? at : save.lastCenter } };
    }
    case "travel": {
      if (save.trip && tripStatus(save.trip, now).ambush) fail("Resolva a interceptação primeiro.");
      const route = routeTo(save, action.to, mascots, now);
      if (!route) return fail("Não há caminho conhecido até lá.");
      const { plan, turnAt } = route;
      if (plan.blocked.length) fail(plan.blocked[0].lock.reason);
      const boat = plan.passages.some((item) => item.boat), turn = turnAt ? plan.stops.findIndex((stop) => stop.id === turnAt) : 0;
      const ambushes = save.repel ? [] : plan.stops.slice(Math.max(1, turn), -1).flatMap((stop) => {
        const rival = npcsAt(save, stop.id).find((npc) => npc.intercepts);
        return rival && random() < INTERCEPT_CHANCE ? [{ share: stop.share, npc: rival.id }] : [];
      }).slice(0, 2);
      return { save: { ...save, stamina: spendStamina(save, now, route.stamina), coins: save.coins - (boat ? BOAT_FARE : 0), repel: save.trip ? save.repel : false, trip: { stops: plan.stops, points: plan.points, minutes: plan.minutes, startedAt: now - (plan.minutes - route.minutes) * MINUTE, ambushes, boat, stamina: plan.stamina } } };
    }
    case "cross": {
      if (save.trip) fail("Espere chegar.");
      const found = portsAt(save, save.at).find((item) => item.to === action.to);
      if (!found) return fail("Não há ligação daqui até lá.");
      if (found.closed) fail(found.closed);
      if (save.coins < found.port.coins) fail("Moedas insuficientes.");
      const { x, y } = NODES.get(save.at)!; // fica no embarque até chegar: os dois lados são mapas diferentes
      return { save: { ...save, coins: save.coins - found.port.coins, trip: { stops: [{ id: save.at, share: 0 }, { id: action.to, share: 1 }], points: [[x, y], [x, y]], minutes: found.port.minutes, startedAt: now, ambushes: [], boat: false, stamina: 0 } } };
    }
    case "flee": {
      const trip = save.trip ?? fail("Você não está viajando."), { ambush } = tripStatus(trip, now);
      if (!ambush) fail("Ninguém está no seu caminho.");
      return { save: { ...save, trip: resume(trip, now), stamina: { value: Math.max(0, staminaAt(save, now) - FLEE_STAMINA), at: now } }, note: `Você deu a volta e perdeu ${FLEE_STAMINA} de stamina.` };
    }
    case "heal":
      needCenter(save);
      return { save: { ...save, hp: {}, status: {} }, note: "Vida e estados do time recuperados." };
    case "search": {
      if (save.trip) fail("Espere chegar.");
      if (searchReadyIn(save, now) > 0) fail("Você já vasculhou este lugar. Volte mais tarde.");
      const stamina = spendStamina(save, now, SEARCH.stamina), found = { ...save, stamina, searched: { ...save.searched, [save.at]: now } };
      const finds: ItemId[] = ["pocao", "pocao", "antidoto", "lanche", "lanche", "repelente", "corda", "superpocao", "reviver"];
      if (random() < 0.45 || bagCount(save) >= BAG_SIZE) { const coins = 15 + Math.floor(random() * 26); return { save: { ...found, coins: save.coins + coins }, note: `Você achou ${coins} moedas.` }; }
      const item = finds[Math.floor(random() * finds.length)];
      return { save: { ...found, bag: add(save.bag, item, 1) }, note: `Você achou: ${ITEMS[item].name}.` };
    }
    case "buy": {
      const { price, name } = ITEMS[action.item];
      if (save.trip || !PLACES[save.at]?.market?.includes(action.item)) fail("Este mercado não vende isso.");
      if (save.coins < price) fail("Moedas insuficientes.");
      if (bagCount(save) >= BAG_SIZE) fail("Mochila cheia. Guarde algo no baú.");
      return { save: { ...save, coins: save.coins - price, bag: add(save.bag, action.item, 1) }, note: `${name} na mochila.` };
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
      if (to === "bag" && bagCount(save) >= BAG_SIZE) fail("Mochila cheia.");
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
          if (hp >= 1) fail(`${target.name} já está com a vida cheia.`);
          return { save: { ...used, hp: { ...save.hp, [target.id]: Math.min(1, hp + effect.share) } }, note: `${name} usada em ${target.name}.` };
        }
        case "cure": {
          if (!target) return fail("Escolha um mascote do time.");
          const kind = save.status[target.id];
          if (!kind) return fail(`${target.name} não tem nenhum estado alterado.`);
          if ("only" in effect && !(effect.only as StatusKind[]).includes(kind)) fail(`${name} não cura este estado.`);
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
          return { save: { ...used, repel: true }, note: "Ninguém vai interceptar sua próxima viagem." };
        case "escape":
          if (!save.trip && save.at === save.lastCenter) fail("Você já está em um ponto com baú.");
          return { save: { ...used, at: save.lastCenter, trip: null }, note: "Você voltou ao último ponto com baú." };
        case "hurry": {
          const trip = save.trip ?? fail("Use durante uma viagem."), { share, ambush } = tripStatus(trip, now);
          if (ambush) fail("Resolva a interceptação primeiro.");
          const next = share + (1 - share) * effect.share;
          return { save: { ...used, trip: { ...trip, startedAt: now - next * trip.minutes * MINUTE, ambushes: trip.ambushes.filter((item) => item.share > next) } }, note: "Você pegou uma carona." };
        }
      }
      return fail("Item sem efeito.");
    }
    case "battle": {
      if (!canFight(save, action.npc, now)) fail("Este desafio não está disponível.");
      const npc = NPC_BY_ID.get(action.npc)!, gym = GYMS.some((item) => item.id === npc.id), won = action.won && action.completed;
      const next: Save = { ...save, hp: { ...save.hp, ...action.hp }, trip: save.trip && resume(save.trip, now), status: { ...Object.fromEntries(Object.entries(save.status).filter(([id]) => !(id in action.hp))), ...action.status } };
      if (!won) return { save: next, note: action.won ? "Você venceu a luta, mas não cumpriu o desafio." : `Desta vez a vitória foi de ${npc.name}.` };
      return { save: { ...next, coins: save.coins + npc.coins, beaten: gym ? save.beaten : [...save.beaten, npc.id], badges: gym ? [...save.badges, npc.id] : save.badges }, note: `Vitória! +${npc.coins} moedas.` };
    }
    case "starter":
      if (save.starter !== null || !STARTERS[action.index]) fail("O inicial já foi escolhido.");
      return { save: { ...save, starter: action.index, team: [STARTER_ID, ...save.team].slice(0, TEAM_SIZE) }, note: "Sua aventura começou!" };
    case "trade": {
      if (save.trip || !isCity(save.at)) fail("Trocas só podem ser feitas dentro de uma cidade.");
      const { give, get } = action, given = Object.entries(give.items) as [ItemId, number][], got = Object.entries(get.items) as [ItemId, number][];
      if ([give.coins, get.coins, ...given.map(([, n]) => n), ...got.map(([, n]) => n)].some((n) => !Number.isInteger(n) || n < 0)) fail("Oferta inválida.");
      if (save.coins < give.coins) fail("Moedas insuficientes.");
      if (given.some(([id, n]) => (save.bag[id] ?? 0) < n)) fail("Você não tem mais os itens oferecidos.");
      const bag = [...given.map(([id, n]) => [id, -n] as const), ...got].reduce((box, [id, n]) => add(box, id, n), save.bag), next = { ...save, bag, coins: save.coins - give.coins + get.coins };
      if (bagCount(next) > BAG_SIZE) fail("Não cabe na mochila. Guarde algo no baú.");
      return { save: next, note: "Troca concluída." };
    }
  }
}

/** Lê um progresso salvo. Qualquer coisa fora do formato vira começo novo. */
export function readSave(value: unknown, now: number): Save {
  const saved = value as Save | null;
  const fresh = newSave(now);
  if (!saved || typeof saved !== "object" || saved.version !== 1 || typeof saved.stamina?.value !== "number" || !Array.isArray(saved.badges) || !Array.isArray(saved.team)) return fresh;
  return { ...fresh, ...saved, trip: saved.trip && { ...saved.trip, stamina: saved.trip.stamina ?? 0 } }; // viagens salvas antes de guardar a stamina
}
/** Move todas as horas guardadas junto com o relógio de teste. */
export const shiftSave = (save: Save, by: number): Save => ({
  ...save, stamina: { ...save.stamina, at: save.stamina.at + by }, trip: save.trip && { ...save.trip, startedAt: save.trip.startedAt + by },
  searched: Object.fromEntries(Object.entries(save.searched).map(([id, at]) => [id, at + by])),
});
