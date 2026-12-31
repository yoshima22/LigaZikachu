// npx tsx src/lib/world-map/map.test.ts
import assert from "node:assert/strict";
import { canEnter, fight, lineupProblem, ruleMet, makeQuiz, skirmish, type Fighter } from "./battle";
import { AMULET, BAG_SIZE, BALL_SIZE, BOAT_FARE, CRAFTS, GYMS, ITEMS, KEYS, LINES, LOCKS, MATERIALS, NPCS, NPC_BY_ID, PLACES, PORTS, QUEST_PAY, REFUSE_STAMINA, REGIONS, REGION_IDS, STAMINA, specialtyOf, type ItemId, type Key, type RegionId } from "./content";
import { act, badgesIn, ballCount, byBoat, catchChance, destination, fleeChance, looseOf, prizeOf, bagCount, gymAt, huntSpots, hpOf, meansOf, rosterOf, routeTo, starterOf, STARTER_ID, newSave, npcsAt, readSave, shiftSave, staminaAt, tripStatus, waysTo, type Action, type Mascot, type Save } from "./game";
import { COURSES, MAPS, NODES, boatsNow, edgeKey, isRevealed, levelsAt, passage, placeOn, planTrip, portLeaves, portTimes, positionAt, regionOf, sailingsAt, shipAt } from "./map";
import { LIFE, elementsAt } from "./life";
import { advise, bestBall, nextStep } from "./capture";
import { existsSync } from "node:fs";
import { SAMPLES } from "./samples";
import { PADS, sceneOf } from "./scene";
import { INFO, SPOTS, spotsIn, trainerSpot } from "./spots";
import { FINDS, QUESTS, areasOf, isKnown, merchantAt, questPlaces, questState, tipOf, whoIs } from "./story";

// ---------- dados
const ALL = REGION_IDS.map((region) => MAPS[region]), MAP = { nodes: ALL.flatMap((map) => map.nodes), edges: ALL.flatMap((map) => map.edges) };
assert.equal(NODES.size, MAP.nodes.length, "nome de local repetido entre regiões");
for (const region of REGION_IDS) {
  const { gyms, zones, places, npcs, locks, rows, info, trainers, start, hub, goal } = REGIONS[region];
  assert.equal(gyms.length, 8);
  for (const id of [start, hub, goal, ...Object.keys(places), ...Object.keys(rows), ...Object.keys(info), ...zones.flatMap((zone) => zone.places), ...[...npcs, ...gyms].map((npc) => npc.place), ...Object.keys(locks).flatMap((id) => id.split("~"))]) assert(NODES.has(id) && regionOf(id) === region, `${region}: local de fora: ${id}`);
  for (const id of Object.keys(trainers)) assert(NPC_BY_ID.has(id), `posição sem treinador: ${id}`);
}
for (const { ends } of PORTS) assert(ends.every((id) => NODES.has(id)) && regionOf(ends[0]) !== regionOf(ends[1]));
const ZONES = REGION_IDS.flatMap((region) => REGIONS[region].zones);
const edges = new Set(MAP.edges.map((edge) => edgeKey(edge.a, edge.b)));
for (const id of Object.keys(LOCKS)) assert(edges.has(id), `bloqueio sem ligação: ${id}`);
for (const id of [...Object.keys(PLACES), ...ZONES.flatMap((zone) => zone.places), ...[...NPC_BY_ID.values()].map((npc) => npc.place)]) assert(NODES.has(id), `local inexistente: ${id}`);
assert.equal(NPC_BY_ID.size, NPCS.length + GYMS.length, "id de treinador repetido");
for (const key of Object.keys(KEYS)) assert(Object.values(PLACES).some((place) => place.keys?.includes(key as Key)), `${key} não está à venda`);
for (const edge of MAP.edges) for (const [id, point] of [[edge.a, edge.path[0]], [edge.b, edge.path.at(-1)!]] as const) assert.deepEqual([...point], [NODES.get(id)!.x, NODES.get(id)!.y], `caminho não começa em ${id}`);

// ---------- prédios, pessoas e informações
for (const node of MAP.nodes) assert(INFO[node.id], `sem informação: ${node.id}`);
for (const { place, look, x, y } of [...SPOTS, ...NPCS.map((npc) => ({ place: npc.place, ...trainerSpot(npc.id)! }))]) {
  assert(NODES.has(place) && look && existsSync(`public/mundo/gente/${look}.png`), `sem sprite: ${place} ${look}`);
  assert(x >= 0 && y >= 0 && x < MAPS[regionOf(place)].width && y < MAPS[regionOf(place)].height, `fora do mapa: ${place}`);
}
for (const [id, place] of Object.entries(PLACES)) if (place.center) assert(spotsIn(id).some((spot) => spot.kind === "center"), `sem Centro para clicar: ${id}`);
for (const gym of GYMS) assert(spotsIn(gym.place).some((spot) => spot.kind === "gym") && existsSync(`public/mundo/lideres/${gym.id}.png`), `sem ginásio para clicar: ${gym.name}`);

// ---------- horários e passagens
const at = (hour: number, minute = 0) => Date.UTC(2027, 0, 5, hour + 3, minute); // hora de Brasília
const SAILED = new Set(LINES.flatMap((line) => line.via.slice(1).map((stop, i) => edgeKey(line.via[i], stop))));
// Fora de portões, cavernas e túneis, o caminho só anda em linha reta pelos quadros; o resto fica marcado como escondido.
for (const edge of MAP.edges) edge.path.slice(1).forEach(([x, y], i) => assert(x === edge.path[i][0] || y === edge.path[i][1] || edge.under?.includes(i), `corta caminho pela parede: ${edge.a} ${edge.b}`));
for (const edge of MAP.edges) if (edge.water && !SAILED.has(edgeKey(edge.a, edge.b))) assert(LOCKS[edgeKey(edge.a, edge.b)]?.key === "prancha", `anda sobre a água: ${edge.a} ${edge.b}`);
// Balseiro: cobra um barco, sai na hora e só surfa dentro da água.
const pond = { badges: 6, keys: [], team: [], boat: true, now: at(3) }, raft = planTrip("ecruteak-city", "mahogany-town", pond)!, swim = planTrip("route-42", "ecruteak-city", { ...pond, keys: ["prancha"] })!;
assert(byBoat(raft.legs) && raft.legs[0].start === 0 && !byBoat(swim.legs), "balsa sai a qualquer hora e a prancha não paga");
assert.equal(planTrip("ecruteak-city", "mahogany-town", { ...pond, boat: false })!.blocked.length, 1);
assert(placeOn(swim.legs, 0.5).wet && !placeOn(swim.legs, swim.minutes - 0.5).wet && !placeOn(raft.legs, 0.5).wet && placeOn(raft.legs, raft.legs[0].end - 0.5).wet, "surfa só na parte molhada, nos dois sentidos");
for (const line of COURSES) {
  assert(line.minutes < line.half, `${line.name} não tem tempo de embarque`);
  const from = (place: string, time: number) => sailingsAt(place, time).find((item) => item.line.id === line.id)!, leaves = from(line.via[0], at(0)).times[0];
  const [boat, middle, landed] = [leaves, leaves + (line.minutes * 60_000) / 2, leaves + (line.minutes + 1) * 60_000].map((time) => boatsNow(line.region, time).find((item) => item.line.id === line.id)!);
  assert.deepEqual([boat.to, middle.sailing, landed.sailing, landed.to], [line.via.at(-1), true, false, line.via[0]], line.name);
  assert(Math.abs(from(line.via.at(-1)!, leaves).next - (leaves + line.half * 60_000)) < 1000, `${line.name} volta no horário`);
}
assert.equal(sailingsAt("fuchsia-city", at(23, 59))[0].next, at(30), "depois do último barco, só às 6h");
const aqua = PORTS.find((port) => port.name.includes("Aqua"))!;
assert.equal(portLeaves(aqua, "vermilion-city", at(10, 5)), at(11));
assert(portTimes(aqua, "olivine-city", at(10)).includes(at(6, 30)));
assert.equal(shipAt(aqua, "vermilion-city", at(10, 58))!.away, 0);
assert.equal(shipAt(aqua, "vermilion-city", at(11, 10)), null);
const none = { badges: 6, keys: [], team: [], boat: false, now: at(10) };
assert.equal(passage("pallet-town", "route-21", none)!.by, null);
assert.equal(passage("pallet-town", "route-21", { ...none, boat: true })!.boat, true);
assert.deepEqual([passage("route-21", "pallet-town", { ...none, boat: true, team: [{ name: "Poliwhirl", types: ["water"] }] })].map((gate) => [gate!.by, gate!.boat]), [["Poliwhirl", false]]);
const sea = planTrip("fuchsia-city", "cinnabar-island", { ...none, boat: true })!, ferry = COURSES.find((line) => line.id === "sul")!;
assert(sea.legs.every((leg) => leg.by === "boat") && sea.stamina === 0);
assert(Math.abs(sea.minutes - sea.legs[0].start - ferry.minutes) < 0.01, "sem espera nas paradas do meio");
const aboard = placeOn(sea.legs, sea.legs[0].start + 12), seen = boatsNow("kanto", none.now + (sea.legs[0].start + 12) * 60_000).find((boat) => boat.line.id === "sul")!;
assert(Math.hypot(aboard.x - seen.x, aboard.y - seen.y) < 0.5, "o passageiro anda junto com o barco");
assert(planTrip("fuchsia-city", "cinnabar-island", { ...none, keys: ["prancha"] })!.legs.every((leg) => leg.by === "surf"));
const ride = planTrip("pallet-town", "viridian-city", { ...none, keys: ["bicicleta"] })!, stroll = planTrip("pallet-town", "viridian-city", none)!;
assert(Math.abs(ride.minutes * 2 - stroll.minutes) < 0.01 && ride.stamina < stroll.stamina, "a bicicleta corta o tempo pela metade");
const sprint = planTrip("pallet-town", "viridian-city", { ...none, keys: ["bicicleta"], fast: true })!;
assert(Math.abs(sprint.minutes * 3 - stroll.minutes) < 0.01 && sprint.stamina > stroll.stamina && planTrip("pallet-town", "viridian-city", { ...none, fast: true })!.minutes === stroll.minutes, "acelerar cansa mais e só vale de bicicleta");
assert.equal(isRevealed("cerulean-city", 0), false);
assert.equal(planTrip("pallet-town", "cerulean-city", { ...none, badges: 0 }), null, "a névoa esconde Cerulean");

assert(MAP.edges.every((edge) => planTrip(edge.a, edge.b, { badges: 8, keys: Object.keys(KEYS) as Key[], team: [{ name: "", types: ["water"] }], boat: true, now: at(10) })!.stamina <= STAMINA.max), "há trecho que nem a stamina cheia paga");

// ---------- ações
const team = SAMPLES.filter((mascot) => ![["water"], ["electric"], ["fire"], ["grass"], ["bug"]].some(([type]) => mascot.types.includes(type))).slice(0, 6); // time sem atalhos
let now = at(10);
const everyone = SAMPLES.map((mascot) => mascot.id);
const run = (save: Save, action: Action, random = () => 0.99) => act(save, action, { now, mascots: SAMPLES, random }).save;
let save = run({ ...newSave(now), caught: everyone }, { type: "team", ids: team.map((mascot) => mascot.id) });
assert.throws(() => run(save, { type: "travel", to: "cerulean-city" }), /caminho conhecido/);
assert.throws(() => run({ ...save, team: [] }, { type: "team", ids: SAMPLES.map((mascot) => mascot.id) }), /no máximo 6/);

const going = run(save, { type: "travel", to: "viridian-city" }, () => 0); // 0 = sempre intercepta
const total = going.trip!.minutes;
assert.equal(staminaAt(going, now), STAMINA.max - Math.round(total * STAMINA.perMinute));
assert(going.trip!.ambushes.length >= 1 && run(save, { type: "travel", to: "route-1" }, () => 0).trip!.ambushes.length === 1, "o desafio pode vir já no primeiro trecho");
now += total * 60_000;
const stuck = tripStatus(going.trip!, now);
assert.equal(stuck.ambush?.name, "Joãozinho");
assert.equal(stuck.arrived, false);
assert.deepEqual(tripStatus(going.trip!, now + 9e7), stuck, "o tempo para durante a interceptação");
assert.throws(() => run(going, { type: "battle", npc: "brock", won: true, completed: true, hp: {} }), /não está disponível/);
const passed = run(going, { type: "battle", npc: stuck.ambush!.id, won: true, completed: true, hp: { [team[0].id]: 0.5 } });
assert.equal(npcsAt(passed, "route-1").length, 0, "treinador vencido some");
assert.equal(hpOf(passed, team[0].id), 0.5);
assert.equal(tripStatus(passed.trip!, now).ambush, null);
assert(Math.abs(tripStatus(passed.trip!, now).share - stuck.share) < 1e-9, "a viagem continua de onde parou");
const refused = run(going, { type: "flee" });
assert.equal(npcsAt(refused, "route-1").length, 1, "quem recusa ainda encontra o treinador");
assert(Math.abs(staminaAt(going, now) - staminaAt(refused, now) - REFUSE_STAMINA) < 1e-9);
assert.equal(run({ ...save, repel: 1 }, { type: "travel", to: "viridian-city" }, () => 0).trip!.ambushes.length, 0);
assert.equal(run({ ...save, repel: 3 }, { type: "travel", to: "viridian-city" }, () => 0).repel, 2);
assert.equal(run({ ...save, hp: Object.fromEntries(everyone.map((id) => [id, 0])) }, { type: "travel", to: "viridian-city" }, () => 0).trip!.ambushes.length, 0, "ninguém desafia um time desmaiado");
now += total * 60_000;
save = run(passed, { type: "settle" });
assert.equal(save.at, "viridian-city");
assert.equal(gymAt(save, "viridian-city")!.state, "waiting", "Giovanni é o último");
assert.throws(() => run(save, { type: "battle", npc: "giovanni", won: true, completed: true, hp: {} }), /não está disponível/);

// inicial de Johto
const begun = run(newSave(now), { type: "starter", index: 1 });
assert.deepEqual([begun.team, starterOf(begun)!.pokemonId, starterOf(begun)!.level], [[STARTER_ID], 155, 5]);
assert.throws(() => run(begun, { type: "starter", index: 0 }), /já foi escolhido/);
assert.equal(starterOf({ ...begun, beaten: NPCS.filter((npc) => !npc.road).slice(0, 9).map((npc) => npc.id) })!.pokemonId, 156, "evolui com as vitórias");
assert.equal(starterOf({ ...begun, beaten: NPCS.map((npc) => npc.id) })!.level, 14, "sem insígnia, o inicial para no nível 14");

// trocar de destino no meio da viagem
const trip0 = run({ ...save, stamina: { value: STAMINA.max, at: now } }, { type: "travel", to: "pewter-city" }), half = now;
now += trip0.trip!.minutes * 60_000 * 0.2;
const spot = tripStatus(trip0.trip!, now).share * trip0.trip!.minutes, before = staminaAt(trip0, now);
const turned = run(trip0, { type: "travel", to: "pallet-town" });
assert.equal(destination(turned.trip!), "pallet-town");
assert(Math.abs(tripStatus(turned.trip!, now).share * turned.trip!.minutes - spot) < 1e-6, "não anda sozinho ao mudar de rumo");
assert(Math.abs(before - staminaAt(turned, now) - routeTo(trip0, "pallet-town", SAMPLES, now)!.stamina) < 1e-6);
const shorter = run(trip0, { type: "travel", to: "route-2" });
assert(staminaAt(shorter, now) > before, "encurtar devolve stamina");
now = half;

// vida e estados persistem até serem curados
const sick = { ...save, hp: { [team[0].id]: 0.4 }, status: { [team[0].id]: "POISON" as const, [team[1].id]: "SLEEP" as const }, bag: { antidoto: 1, curatotal: 1 } };
assert.deepEqual(run(sick, { type: "use", item: "antidoto", mascot: team[0].id }).status, { [team[1].id]: "SLEEP" });
assert.throws(() => run(sick, { type: "use", item: "antidoto", mascot: team[1].id }), /não cura/);
assert.deepEqual([run(sick, { type: "heal" }).status, run(sick, { type: "heal" }).hp], [{}, {}]);

// trocas
const offer = { give: { items: { pocao: 1 }, coins: 90 }, get: { items: { corda: 2 }, coins: 0 } } as const;
const traded = run({ ...save, bag: { pocao: 2 } }, { type: "trade", ...offer });
assert.deepEqual([traded.bag, traded.coins], [{ pocao: 1, corda: 2 }, save.coins - 90]);
assert.throws(() => run({ ...save, at: "route-1" }, { type: "trade", ...offer }), /dentro de uma cidade/);
assert.throws(() => run({ ...save, bag: {} }, { type: "trade", ...offer }), /não tem mais/);
assert.throws(() => run(save, { type: "trade", give: { items: {}, coins: -5 }, get: { items: {}, coins: 0 } }), /inválida/);

// mochila e baú
const full = { ...save, bag: { pocao: BAG_SIZE } };
assert.throws(() => run({ ...full, coins: 999 }, { type: "buy", item: "pocao" }), /cheia/);
const stored = run(full, { type: "store", item: "pocao" });
assert.deepEqual([bagCount(stored), stored.chest.pocao], [BAG_SIZE - 1, 1]);
assert.equal(ballCount(run({ ...full, coins: 999 }, { type: "buy", item: "pokebola" })), 1, "as bolas têm bolsa própria");
assert.throws(() => run({ ...full, coins: 999, bag: { pokebola: BALL_SIZE } }, { type: "buy", item: "pokebola" }), /cheia/);
assert.throws(() => run({ ...stored, at: "route-1" }, { type: "take", item: "pocao" }), /ponto com baú/);
assert.throws(() => run({ ...save, at: "route-1" }, { type: "team", ids: [] }), /ponto com baú/);
const healed = run({ ...save, at: "route-1", bag: { pocao: 1 } }, { type: "use", item: "pocao", mascot: team[0].id });
assert.deepEqual([hpOf(healed, team[0].id), healed.bag], [0.8, {}]);
assert.throws(() => run({ ...save, hp: { [team[0].id]: 0 }, bag: { pocao: 1 } }, { type: "use", item: "pocao", mascot: team[0].id }), /desmaiado/);
assert.equal(run({ ...going, bag: { corda: 1 } }, { type: "use", item: "corda" }).at, "pallet-town");
const looked = run(save, { type: "search" }, () => 0);
assert.throws(() => run(looked, { type: "search" }), /mais tarde/);
assert(looked.coins > save.coins);

// barco: embarca, espera, desiste, chega
const port = { ...save, at: "fuchsia-city", badges: GYMS.slice(0, 6).map((gym) => gym.id), stamina: { value: STAMINA.max, at: now }, team: [team[0].id], coins: 100 };
const sailed = run(port, { type: "travel", to: "cinnabar-island" });
assert(byBoat(sailed.trip!.legs) && sailed.coins === 100 - BOAT_FARE);
assert.equal(run({ ...port, keys: ["passe"], coins: 0 }, { type: "travel", to: "cinnabar-island" }).coins, 0, "o passe viaja de graça");
assert.equal(run(sailed, { type: "travel", to: "fuchsia-city" }).coins, 100, "desistir antes de embarcar devolve a passagem");
now += (sailed.trip!.legs[0].start + 5) * 60_000;
assert.equal(run(sailed, { type: "travel", to: "fuchsia-city" }).coins, 100 - BOAT_FARE);
assert.throws(() => run({ ...sailed, bag: { apito: 1 } }, { type: "use", item: "apito" }), /barco/);
now = half;

// busca e captura
const wood = { ...save, at: "viridian-forest", caught: [] as string[], team: [], stamina: { value: 50, at: now }, bag: { pokebola: 3, masterbola: 1 } };
assert.throws(() => run({ ...wood, at: "viridian-city" }, { type: "track" }), /fora das cidades/);
const missed = run(wood, { type: "track" }, () => 0.99);
assert.deepEqual([missed.wild, staminaAt(missed, now)], [null, 47]);
assert(run({ ...wood, lure: true }, { type: "track" }, () => 0.99).wild, "o mel garante o encontro");
const found = Array.from({ length: 40 }, (_, i) => run({ ...wood, lure: true }, { type: "track" }, () => i / 40).wild!.id);
assert(found.every((id) => SAMPLES.find((mascot) => mascot.id === id)!.level <= 20), "a floresta só tem até o nível 20");
assert.throws(() => run({ ...wood, at: "route-1", caught: SAMPLES.filter((mascot) => mascot.level <= 20).map((mascot) => mascot.id) }, { type: "track" }), /nível 1 ao 20/);
for (const region of REGION_IDS) for (let level = 1; level <= 100; level++) assert(MAPS[region].nodes.some(({ id, type }) => type !== "city" && levelsAt(id)[0] <= level && levelsAt(id)[1] >= level), `nível ${level} não aparece em ${region}`);
assert(SAMPLES.every((mascot) => huntSpots({ ...wood, badges: GYMS.map((gym) => gym.id) }, mascot).length === 2));
const met = run(wood, { type: "track" }, () => 0);
assert.throws(() => run(met, { type: "travel", to: "route-2" }), /na sua frente/);
const target = SAMPLES.find((mascot) => mascot.id === met.wild!.id)!;
const kept = act(met, { type: "throw", item: "pokebola" }, { now, mascots: SAMPLES, random: () => 0 });
assert.deepEqual([kept.save.caught, kept.save.team, kept.save.wild, kept.throw!.result, kept.save.bag.pokebola], [[target.id], [target.id], null, "caught", 2]);
assert.equal(act(met, { type: "throw", item: "masterbola" }, { now, mascots: SAMPLES, random: () => 0.999 }).throw!.result, "caught");
const broke = act(met, { type: "throw", item: "pokebola" }, { now, mascots: SAMPLES, random: () => 0.99 });
assert.deepEqual([broke.throw!.result, broke.save.wild!.tries], ["broke", 1]);
let draws = 0;
const fled = act(met, { type: "throw", item: "pokebola" }, { now, mascots: SAMPLES, random: () => (draws++ ? 0 : 0.99) });
assert.deepEqual([fled.throw!.result, fled.save.wild, looseOf(fled.save, SAMPLES, now).length], ["fled", null, SAMPLES.length]);
const beat = act(met, { type: "skirmish", turns: 2, hp: {}, wildHp: 0 }, { now, mascots: SAMPLES });
assert.deepEqual([beat.defeated!.id, beat.save.wild, looseOf(beat.save, SAMPLES, now).length, looseOf(beat.save, SAMPLES, now + 25 * 3_600_000).length], [target.id, null, SAMPLES.length - 1, SAMPLES.length]);
const wildAt = (hp: number, extra = {}) => ({ id: target.id, place: "route-19", hp, turns: 0, tries: 0, ...extra });
const chanceOf = (origin: string, hp = 0.3, item: ItemId = "pokebola", extra = {}) => catchChance(item, wildAt(hp, extra), { ...target, origin });
assert(chanceOf("COMMON") > chanceOf("RARE") && chanceOf("RARE") > chanceOf("CELESTIAL") && chanceOf("RARE", 0.1) > chanceOf("RARE", 1) && chanceOf("RARE", 0.3, "ultrabola") > chanceOf("RARE", 0.3, "grandebola"));
assert(chanceOf("RARE", 0.3, "pokebola", { status: "SLEEP" }) > chanceOf("RARE") && chanceOf("RARE", 0.3, "mergulhobola") > chanceOf("RARE") && chanceOf("RARE", 0.3, "timerbola", { turns: 10 }) > chanceOf("RARE", 0.3, "grandebola"));
assert(catchChance("pokebola", wildAt(0.3), { ...target, level: 5 }) > catchChance("pokebola", wildAt(0.3), { ...target, level: 90 }));
assert(fleeChance(wildAt(1), { ...target, origin: "CELESTIAL" }) > fleeChance(wildAt(1), { ...target, origin: "COMMON" }));
for (const region of REGION_IDS) for (const node of MAPS[region].nodes) if (node.type !== "city") assert(elementsAt(node.id).length, `sem elemento: ${node.id}`);
for (const region of REGION_IDS) assert(NPCS.filter((npc) => npc.road && regionOf(npc.place) === region).length > LIFE[region].trainers.length * 0.75, "desafiantes demais ficaram de fora");
for (const npc of NPC_BY_ID.values()) assert(prizeOf(npc) === null || prizeOf(npc)![0] in ITEMS);
for (const scene of Object.keys(PADS)) assert(existsSync(`public/mundo/cenas/${scene}.webp`) && MAP.nodes.some((node) => sceneOf(node.id) === scene), `cenário sem imagem ou sem lugar: ${scene}`);
for (const id of [...Object.keys(ITEMS), ...Object.keys(KEYS)]) assert(existsSync(`public/mundo/itens/${id}.png`), `sem ícone: ${id}`);
for (const id of Object.keys(ITEMS) as ItemId[]) assert(id === "masterbola" || ITEMS[id].city || CRAFTS.some((craft) => craft.item === id) || Object.values(PLACES).some((place) => place.market?.includes(id)), `${id} não está à venda`);

// ---------- missões, moradores e livro
const people = SPOTS;
assert.equal(new Set(FINDS.map((find) => find.id)).size, FINDS.length, "id de item de missão repetido");
for (const region of REGION_IDS) for (const { place } of REGIONS[region].gyms) assert(specialtyOf(place), `sem especialidade: ${place}`);
for (const who of [...QUESTS.map((quest) => quest.giver), ...FINDS.flatMap((find) => [...(find.from ? [find.from] : []), ...find.clues.map((clue) => clue.who)]), ...CRAFTS.map((craft) => craft.who), AMULET.who]) assert.equal(people.filter((item) => whoIs(item) === who).length, 1, `pessoa inexistente ou repetida: ${who}`);
for (const find of FINDS) {
  assert(NODES.has(find.place) && existsSync(`public/mundo/itens/missao-${find.icon}.png`), `item sem lugar ou ícone: ${find.id}`);
  if (find.how === "loja") assert(PLACES[find.place]?.market && find.price! > 0, `${find.id}: não há loja em ${find.place}`);
  if (find.how === "pessoa") assert(find.replies!.some((reply) => reply.cost === undefined) && find.replies!.some((reply) => Number(reply.cost) > 0), `${find.id}: precisa de um jeito de graça e um pago`);
}
for (const type of Object.keys(MATERIALS)) assert(existsSync(`public/mundo/itens/material-${type}.png`), `sem ícone: ${type}`);
const roams = (types: string[], open: (place: string) => boolean) => MAP.nodes.some((node) => node.type !== "city" && open(node.id) && elementsAt(node.id).slice(0, 2).some((type) => types.includes(type)));
for (const quest of QUESTS) {
  const badges = Object.fromEntries(REGION_IDS.map((region) => [region, Math.max(0, ...questPlaces(quest).filter((place) => regionOf(place) === region).map((place) => REGIONS[region].zones.find((zone) => zone.places.includes(place))?.badges ?? 0))]));
  const open = (place: string) => (badges[regionOf(place)] ?? 0) >= (REGIONS[regionOf(place)].zones.find((zone) => zone.places.includes(place))?.badges ?? 0) && regionOf(place) === regionOf(questPlaces(quest)[0]);
  for (const type of Object.keys(quest.mats ?? {})) assert(roams([type], open), `${quest.id}: material ${type} fora de alcance`);
  for (const item of Object.keys(quest.goods ?? {}) as ItemId[]) assert(Object.entries(PLACES).some(([place, { market }]) => open(place) && market?.includes(item)), `${quest.id}: ${item} não se vende por perto`);
}
// Todas do começo ao fim, uma vez de cada jeito.
for (const way of [0, 1] as const) {
  const move = (from: Save, action: Action, at = from.at) => act({ ...from, at }, action, { now, mascots: [], random: () => 0.5 }).save, home = (who: string) => who.split("/")[0];
  let trip: Save = { ...newSave(now), badges: GYMS.map((gym) => gym.id), coins: 9999, stamina: { value: 100, at: now } };
  for (const quest of QUESTS) {
    if (quest.after && quest.after[1] !== way) { assert.equal(questState(trip, quest), "hidden"); continue; }
    assert.equal(questState(trip, quest), "offer", quest.id);
    assert.throws(() => move(trip, { type: "accept", quest: quest.id, paid: false }, "indigo-plateau"), /mais perto/);
    const paid = way === 1, start = trip.coins;
    trip = move(trip, { type: "accept", quest: quest.id, paid }, home(quest.giver));
    assert.equal(trip.coins, start + (paid ? QUEST_PAY.ahead : 0));
    for (const find of quest.finds) {
      for (const clue of find.clues) trip = move(trip, { type: "talk", who: clue.who }, home(clue.who));
      assert(isKnown(trip, find), find.id);
      if (find.how === "loja") trip = move(trip, { type: "buyFind", find: find.id }, find.place);
      else if (find.how === "chao") trip = move({ ...trip, stamina: { value: 100, at: now } }, { type: "search" }, find.place);
      else {
        const wrong = find.replies!.findIndex((reply) => reply.cost === "ofende"), free = find.replies!.findIndex((reply) => reply.cost === undefined), buy = find.replies!.findIndex((reply) => Number(reply.cost) > 0), ask = (reply: number) => move(trip, { type: "ask", find: find.id, reply }, find.place);
        if (way && wrong >= 0) { trip = ask(wrong); assert.throws(() => ask(free), /só pagando/); trip = ask(buy); } else trip = ask(free);
      }
      assert(trip.finds.includes(find.id), `${quest.id}: não deu para conseguir ${find.id}`);
    }
    if (quest.goods || quest.mats) assert.equal(questState({ ...trip, bag: {}, mats: {} }, quest), "open");
    trip = { ...trip, bag: { ...quest.goods }, mats: { ...quest.mats } };
    assert.equal(questState(trip, quest), "ready");
    const before = trip.coins;
    trip = move(trip, { type: "deliver", quest: quest.id, ending: way }, home(quest.giver));
    assert.equal(trip.coins - before, Math.round(quest.endings[way].coins * (paid ? 1 : QUEST_PAY.thanks)));
    assert.deepEqual([questState(trip, quest), trip.mats], ["done", {}]);
    assert.throws(() => move(trip, { type: "deliver", quest: quest.id, ending: way }, home(quest.giver)), /faltam/);
  }
}
assert(QUESTS.some((quest) => questState(newSave(now), quest) === "offer") && QUESTS.some((quest) => questState(newSave(now), quest) === "hidden"));
for (const item of people) assert(tipOf(newSave(now), whoIs(item), now).length > 5);

// Especialidades, efeitos, oficinas, mercador e selos.
const rich = { ...save, coins: 999, bag: {} as Save["bag"] };
const treat = run({ ...rich, at: "celadon-city" }, { type: "buy", item: "perfume" });
assert.throws(() => run(treat, { type: "buy", item: "perfume" }), /Só uma por dia/);
assert.throws(() => run({ ...rich, at: "pallet-town" }, { type: "buy", item: "perfume" }), /não vende/);
const scented = run(treat, { type: "use", item: "perfume" });
assert.throws(() => run({ ...scented, bag: { chaninja: 1 } }, { type: "use", item: "chaninja" }), /Só um efeito/);
const lured = run({ ...scented, at: "route-4", caught: [], team: [], stamina: { value: 50, at: now } }, { type: "track" });
assert(SAMPLES.find((mascot) => mascot.id === lured.wild!.id)!.types.includes("grass") && lured.boost === null);
const sailor = run({ ...port, boost: { kind: "ticket" as const }, coins: 0 }, { type: "travel", to: "cinnabar-island" }), landedAt = now + (sailor.trip!.minutes + 1) * 60_000;
assert.deepEqual([sailor.coins, run(sailor, { type: "travel", to: "fuchsia-city" }).coins, act(sailor, { type: "settle" }, { now: landedAt, mascots: SAMPLES }).save.boost], [0, 0, null], "o bilhete vale uma viagem e não vira moeda");
const fought = (boost: Save["boost"]) => run({ ...save, at: "route-3", boost }, { type: "battle", npc: npcsAt(save, "route-3")[0].id, won: true, completed: true, hp: { a: 0.5, b: 0.5 }, status: { a: "BURN", b: "POISON" } });
assert.deepEqual([fought({ kind: "ward", only: ["BURN"] }).status.a, fought({ kind: "ward", only: ["BURN"] }).status.b, fought({ kind: "charm", type: "fire", left: 2 }).boost], [undefined, "POISON", { kind: "charm", type: "fire", left: 1 }]);
assert(fought({ kind: "luck" }).coins > fought(null).coins && fought({ kind: "luck" }).boost === null);
const crafted = run({ ...rich, at: "azalea-town", mats: { water: 1, bug: 2 } }, { type: "craft", index: 0 });
assert.deepEqual([crafted.bag, crafted.mats], [{ redebola: 1 }, { bug: 1 }]);
assert.throws(() => run({ ...rich, at: "azalea-town", mats: { water: 1 } }, { type: "craft", index: 0 }), /Faltam materiais/);
assert.deepEqual(run({ ...rich, at: "fallarbor-town", mats: { fire: 4 } }, { type: "amulet", element: "fire" }).boost, { kind: "charm", type: "fire", left: AMULET.left });
for (const region of REGION_IDS) for (let week = 0; week < 30; week++) { const found = merchantAt(region, now + week * 7 * 86_400_000); assert(new Set(found.items).size === 3 && found.until > now + week * 7 * 86_400_000 && regionOf(found.place) === region && found.items.every((item) => ITEMS[item])); }
for (const region of REGION_IDS) assert.equal(areasOf(region).flatMap((area) => area.places).length, MAPS[region].nodes.length, "cada lugar em uma área");

const [, ...others] = areasOf("kanto")[0].places.filter((id) => id !== "route-1"), nearly = { ...rich, at: "pallet-town", visited: [others[0], ...areasOf("kanto")[0].places.filter((id) => id !== "route-1")] };
const walked = run(nearly, { type: "travel", to: "route-1" }), stamped = act(walked, { type: "settle" }, { now: now + 86_400_000, mascots: SAMPLES });
assert(stamped.save.visited.includes("route-1") && stamped.note?.includes("Área completa") && stamped.save.coins === walked.coins + 80);
assert.throws(() => run(walked, { type: "talk", who: "pallet-town/Moradora" }), /mais perto/, "em viagem não se conversa");
const { visited: _v, finds: _f, quests: _q, ...bare } = { ...newSave(now), at: "cerulean-city", badges: ["brock"] };
assert.deepEqual([readSave(JSON.parse(JSON.stringify(bare)), now).visited.sort(), readSave(JSON.parse(JSON.stringify(bare)), now).finds], [["cerulean-city", "pallet-town", "pewter-city"], []]);
assert.equal(shiftSave({ ...save, daily: { perfume: now } }, 1000).daily.perfume - now, shiftSave({ ...save, searched: { x: now } }, 1000).searched.x - now);

// O barco não troca de desenho sem parar numa diagonal: em duas travessias, no máximo uma dúzia de viradas.
for (const course of COURSES) {
  let turns = 0, last = -1;
  for (let second = 0; second < course.half * 120; second += 2) { const { direction } = boatsNow(course.region, at(10) + second * 1000).find((boat) => boat.line.id === course.id)!; if (direction !== last) turns++; last = direction; }
  assert(turns <= 24, `${course.name} vira ${turns} vezes em duas travessias`);
}

// Dicas de captura.
{
  const pool = SAMPLES.slice(0, 6), fresh: Save = { ...newSave(now), starter: 0, team: [STARTER_ID], at: "route-1" }, roster = rosterOf(fresh, pool);
  assert(["here", "go", "higher"].includes(nextStep(fresh, pool, roster, now).kind) && nextStep({ ...fresh, bag: {} }, pool, roster, now).kind === "balls" && nextStep({ ...fresh, hp: { [STARTER_ID]: 0 } }, pool, roster, now).kind === "heal" && nextStep(fresh, [], roster, now).kind === "done");
  const wild = { id: pool[3].id, place: "route-1", hp: 1, turns: 0, tries: 0 }, tip = advise(fresh, wild, pool[3], [{ ...roster[0], hp: 1 }], 6)!;
  assert(nextStep({ ...fresh, wild }, pool, roster, now).kind === "wild" && tip.forecast.risk === 0 && tip.forecast.chance > bestBall(fresh, wild, pool[3])!.chance);
  assert.equal(bestBall({ ...fresh, bag: { pokebola: 1, masterbola: 1 } }, wild, pool[3])!.item, "pokebola");
}

// Como chegar em outra região: direto, ou pela do meio.
const homeward = { ...newSave(now), at: "pallet-town" };
assert.deepEqual([waysTo(homeward, "johto").via, waysTo(homeward, "johto").ways.length, waysTo(homeward, "hoenn").via, waysTo({ ...homeward, at: "littleroot-town" }, "kanto").via], ["johto", 3, "johto", "johto"]);
assert(waysTo(homeward, "johto").ways.every((way) => regionOf(way.from) === "kanto" && way.closed?.includes("8 líderes de Kanto")));
assert(waysTo({ ...homeward, badges: GYMS.map((gym) => gym.id) }, "johto").ways.every((way) => !way.closed));

const seen40 = new Set<number>();
// A barca olha para o destino: Olivine fica a leste de Cianwood.
for (let minute = 0; minute < 180; minute++) { const ferry = boatsNow("johto", now + minute * 60_000).find((boat) => boat.line.id === "cianwood")!; assert.equal(ferry.side, ferry.to === "olivine-city" ? 2 : 1); seen40.add(ferry.direction); }
assert(seen40.has(0) && seen40.has(3), "a barca de Cianwood também navega de frente e de costas");

// progresso salvo
assert.deepEqual(readSave(JSON.parse(JSON.stringify(save)), now), save);
assert.equal(readSave({ version: 9 }, now).at, "pallet-town");
const { caught: _caught, wild: _wild, down: _down, lure: _lure, ...dated } = save;
const older = readSave({ ...dated, team: [STARTER_ID, team[0].id], repel: true, trip: { stops: [{ id: "pallet-town", share: 0 }, { id: "viridian-city", share: 1 }], points: [], minutes: 9, startedAt: now, ambushes: [], boat: false, stamina: 5 } }, now);
assert.deepEqual([older.caught, older.repel, older.trip, older.at], [[team[0].id], 1, null, "viridian-city"], "progresso de antes da captura");
assert.equal(tripStatus(shiftSave(going, 5000).trip!, now + 5000).share, tripStatus(going.trip!, now).share);

// ---------- do começo ao fim, sem mascote nenhum para abrir caminho: dá para zerar as três regiões comprando os itens
const clock = now;
let days = 0;
save = newSave(now);
const win = (npc: string) => { save = run(save, { type: "battle", npc, won: true, completed: true, hp: {} }); };
const go = (to: string) => {
  for (let tries = 0; save.at !== to; tries++) {
    assert(tries < 200, `preso em ${save.at} indo para ${to}`);
    const plan = planTrip(save.at, to, meansOf(save, [], now));
    assert(plan, `sem rota até ${to}`);
    // Para no meio quando a viagem inteira passa da stamina máxima.
    const reach = plan.blocked.length ? null : [...plan.legs].reverse().find((stop) => { const part = planTrip(save.at, stop.to, meansOf(save, [], now)); return part && !part.blocked.length && part.stamina <= staminaAt(save, now); });
    if (!reach) { assert(!plan.blocked.length, `bloqueado: ${plan.blocked[0]?.lock.reason}`); now += 30 * 60_000; continue; }
    save = run(save, { type: "travel", to: reach.to });
    now += save.trip!.minutes * 60_000;
    save = run(save, { type: "settle" });
    for (const npc of npcsAt(save, save.at)) win(npc.id);
  }
};
const cross = (to: string) => { save = run(save, { type: "cross", to }); now += save.trip!.minutes * 60_000; save = run(save, { type: "settle" }); assert.equal(save.at, to); };
/** Onde comprar cada item-chave antes de ir atrás de um líder. */
const SHOPPING: Record<string, [place: string, key: Key]> = { erika: ["cerulean-city", "lanterna"], koga: ["lavender-town", "flauta"], sabrina: ["celadon-city", "cha"], whitney: ["azalea-town", "facao"], morty: ["goldenrod-city", "regador"], clair: ["mahogany-town", "casaco"], flannery: ["mauville-city", "picareta"], tateliza: ["fortree-city", "detector"] };
const shutPort = { ...save, at: "route-22" };
assert.throws(() => run(shutPort, { type: "cross", to: "new-bark-town" }), /8 líderes de Kanto/);
const tour = (region: RegionId) => {
  const { gyms, goal, start } = REGIONS[region];
  assert.equal(save.at, start);
  for (const gym of gyms) {
    const errand = SHOPPING[gym.id];
    if (errand && !save.keys.includes(errand[1])) { go(errand[0]); save = run(save, { type: "buyKey", key: errand[1] }); }
    go(gym.place);
    assert.equal(gymAt(save, gym.place)!.state, "open", `${gym.name} fora de ordem`);
    win(gym.id);
  }
  go(goal);
  assert.equal(badgesIn(save), 8);
  for (const node of MAPS[region].nodes) assert(planTrip(goal, node.id, { ...meansOf(save, [], now), boat: true, team: [{ name: "", types: ["water"] }], keys: Object.keys(KEYS) as Key[] }) || node.id === goal, `sem caminho até ${node.id}`);
};
tour("kanto");
days = (now - clock) / 86_400_000;
go("route-22");
const abroad = run(save, { type: "cross", to: "new-bark-town" });
assert.equal(routeTo(abroad, "pallet-town", SAMPLES, now), null, "não muda de rumo entre regiões");
assert.equal(tripStatus(abroad.trip!, now).share, 0);
assert(Number.isFinite(positionAt(abroad.trip!.points, 0.5).x));
cross("new-bark-town");
assert.equal(badgesIn(save), 0, "cada região conta as próprias insígnias");
assert.equal(planTrip("new-bark-town", "pallet-town", meansOf(save, [], now)), null);
tour("johto");
go("olivine-city");
cross("vermilion-city");
assert.equal(badgesIn(save), 8, "Kanto continua completo na volta");
cross("olivine-city");
cross("littleroot-town");
tour("hoenn");
assert.equal(save.badges.length, 24);
assert(save.coins >= BOAT_FARE);

// ---------- lutas
const fighters: Fighter[] = SAMPLES.map((mascot) => ({ ...mascot, hp: 1 }));
assert.match(lineupProblem(NPC_BY_ID.get("misty")!, [fighters.find((mascot) => mascot.types.includes("fire"))!])!, /Não entram/);
assert.match(lineupProblem(NPC_BY_ID.get("sabrina")!, fighters.slice(0, 2).map((mascot) => ({ ...mascot, role: "ATTACKER" })))!, /postura diferente/);
assert.match(lineupProblem(NPC_BY_ID.get("brock")!, fighters.filter((mascot) => mascot.level > 20).slice(0, 1))!, /nível 20/);
assert.match(lineupProblem(NPC_BY_ID.get("brock")!, fighters.slice(0, 3))!, /No máximo 2/);
for (const npc of NPC_BY_ID.values()) assert(canEnter(npc, fighters), `ninguém dos exemplos entra em ${npc.name}`);
for (const npc of NPC_BY_ID.values()) { const pick = fighters.find((mascot) => !lineupProblem({ ...npc, rules: npc.rules?.filter((rule) => rule.kind !== "roles") }, [mascot])); if (pick && !npc.rules?.some((rule) => rule.kind === "roles")) assert.equal(fight(npc, [pick]).theirs.length, 1, npc.name); }
for (const gym of GYMS) assert(canEnter(gym, fighters), `ninguém dos exemplos entra em ${gym.name}`);
assert(canEnter(GYMS[0], [{ ...rosterOf(begun, [])[0], hp: 1 }]), "o inicial sozinho precisa conseguir enfrentar Brock");
assert.equal(ruleMet({ kind: "rounds", max: 3 }, fighters), null);
let poisoned = 0;
for (let i = 0; i < 60; i++) {
  const quiz = makeQuiz();
  assert.equal(new Set(quiz.options).size, 4);
  const pair = [{ ...fighters[2], hp: 0.5 }, fighters[(i % 8) + 3]], result = fight(NPC_BY_ID.get("koga")!, pair);
  assert.equal(result.mine[0].startHp, Math.max(1, Math.round(result.mine[0].maxHp * 0.5)));
  assert.equal(result.theirs.length, 2);
  assert(result.log.some((entry) => entry.effect?.includes("envenenado")), "Koga começa envenenando");
  for (const [id, value] of Object.entries(result.hp)) { assert(value >= 0 && value <= 1); if (result.status[id]) { assert(value > 0); poisoned++; } }
  if (!result.won) assert(Object.values(result.hp).every((value) => value === 0) || result.rounds > 20);
}
assert(poisoned > 0, "o veneno de Koga precisa ficar depois da luta");
assert.equal(positionAt([[0, 0], [10, 0]], 0.5).x, 5);
assert.equal(positionAt([[0, 0], [0, -4]], 0.5).direction, 3);
// ---------- economia (as regras estão escritas em content.ts, junto dos preços)
const near = (price: number, fair: number, what: string) => assert(Math.abs(price - fair) <= Math.max(6, fair * 0.1), `${what}: custa ${price}, a conta dá ${fair.toFixed(0)}`);
for (const [id, { effect, price }] of Object.entries(ITEMS)) {
  if (effect.kind === "heal") near(price, effect.share * 100 * (["aguafresca", "limonada", "leite"].includes(id) ? 0.85 : 1) + (effect.cure ? 40 : 0), id);
  if (effect.kind === "healAll") near(price, effect.share * 300, id);
  if (effect.kind === "revive") near(price, 50 + effect.share * 100, id);
  if (effect.kind === "ball" && effect.power !== Infinity) near(price, effect.bonus ? 50 : 20 * effect.power ** 1.6, id);
  if (effect.kind === "stamina") near(price, effect.amount * 1.2 * (ITEMS[id as ItemId].city ? 0.85 : 1), id);
}
const lacking = Object.entries(PLACES).flatMap(([place, { market }]) => (market ? ["ball", "heal", "stamina"].filter((kind) => !market.some((id) => ITEMS[id].effect.kind === kind && ITEMS[id].price <= 100)).map((kind) => `${place}: ${kind}`) : []));
assert.deepEqual(lacking, [], "mercado sem o básico");
/** O que se ganha numa área: as lutas dela e o líder que a encerra. */
const income = (region: RegionId, stage: number) => { const { zones, gyms } = REGIONS[region], stageOf = (place: string) => zones.find((zone) => zone.places.includes(place))?.badges ?? 0; return NPCS.filter((npc) => regionOf(npc.place) === region && stageOf(npc.place) === stage).reduce((sum, npc) => sum + npc.coins, 0) + (gyms[stage]?.coins ?? 0); };
const roads = new Set(Object.values(LOCKS).filter((lock) => lock.key && !lock.boat).map((lock) => lock.key));
for (const key of Object.keys(KEYS) as Key[]) {
  const [region, place] = REGION_IDS.flatMap((id) => Object.entries(REGIONS[id].places).filter(([, item]) => item.keys?.includes(key)).map(([name]) => [id, name] as const))[0], stage = REGIONS[region].zones.find((zone) => zone.places.includes(place))?.badges ?? 0, share = KEYS[key].price / income(region, stage);
  const [least, most] = roads.has(key) && key !== "prancha" ? [0.09, 0.16] : [0.05, 0.32];
  assert(share >= least && share <= most, `${key}: custa ${(share * 100).toFixed(0)}% do que se ganha na área`);
}
assert(PORTS.every((port) => port.ends.every((id) => port.at?.[id] ?? port.ship?.docks[id])), "ligação sem lugar de embarque");
assert(Object.values(ITEMS).every((item) => item.price > 0));
console.log(`ok: ${MAP.nodes.length} pontos, ${NPC_BY_ID.size} treinadores; vencendo tudo, a Liga de Kanto fica a ${days.toFixed(1)} dias de viagem (${save.coins} moedas no fim das três regiões, ${((now - clock) / 86_400_000).toFixed(1)} dias)`);
