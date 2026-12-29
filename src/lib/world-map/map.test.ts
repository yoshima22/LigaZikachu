// npx tsx src/lib/world-map/map.test.ts
import assert from "node:assert/strict";
import { canEnter, fight, lineupProblem, ruleMet, makeQuiz, type Fighter } from "./battle";
import { BAG_SIZE, BOAT_FARE, GYMS, ITEMS, KEYS, LOCKS, NPCS, NPC_BY_ID, PLACES, PORTS, REGIONS, REGION_IDS, STAMINA, type Key, type RegionId } from "./content";
import { act, badgesIn, bagCount, gymAt, hpOf, meansOf, rosterOf, routeTo, starterOf, STARTER_ID, newSave, npcsAt, readSave, shiftSave, staminaAt, tripStatus, type Action, type Mascot, type Save } from "./game";
import { MAPS, NODES, regionOf, boatStatus, edgeKey, isRevealed, passage, planTrip, positionAt } from "./map";
import { existsSync } from "node:fs";
import { SAMPLES } from "./samples";
import { INFO, SPOTS, spotsIn, trainerSpot } from "./spots";

// ---------- dados
const ALL = REGION_IDS.map((region) => MAPS[region]), MAP = { nodes: ALL.flatMap((map) => map.nodes), edges: ALL.flatMap((map) => map.edges) };
assert.equal(NODES.size, MAP.nodes.length, "nome de local repetido entre regiões");
for (const region of REGION_IDS) {
  const { gyms, zones, places, npcs, locks, rows, info, trainers, start, hub, goal } = REGIONS[region];
  assert.equal(gyms.length, 8);
  for (const id of [start, hub, goal, ...Object.keys(places), ...Object.keys(rows), ...Object.keys(info), ...zones.flatMap((zone) => zone.places), ...[...npcs, ...gyms].map((npc) => npc.place), ...Object.keys(locks).flatMap((id) => id.split("~"))]) assert(NODES.has(id) && regionOf(id) === region, `${region}: local de fora: ${id}`);
  for (const id of Object.keys(trainers)) assert(npcs.some((npc) => npc.id === id), `posição sem treinador: ${id}`);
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
assert.deepEqual([boatStatus(at(6, 59)).open, boatStatus(at(7)).open, boatStatus(at(8, 59)).open, boatStatus(at(9)).open], [false, true, true, false]);
assert.deepEqual([boatStatus(at(6, 30)).minutes, boatStatus(at(21)).minutes, boatStatus(at(23)).minutes], [30, 60, 480]);
const none = { badges: 6, keys: [], team: [], boat: false };
assert.equal(passage("pallet-town", "route-21", none)!.by, null);
assert.equal(passage("pallet-town", "route-21", { ...none, boat: true })!.boat, true);
assert.deepEqual([passage("route-21", "pallet-town", { ...none, boat: true, team: [{ name: "Poliwhirl", types: ["water"] }] })].map((gate) => [gate!.by, gate!.boat]), [["Poliwhirl", false]]);
assert.equal(isRevealed("cerulean-city", 0), false);
assert.equal(planTrip("pallet-town", "cerulean-city", { ...none, badges: 0 }), null, "a névoa esconde Cerulean");

assert(MAP.edges.every((edge) => planTrip(edge.a, edge.b, { badges: 8, keys: Object.keys(KEYS) as Key[], team: [{ name: "", types: ["water"] }], boat: true })!.stamina <= STAMINA.max), "há trecho que nem a stamina cheia paga");

// ---------- ações
const team = SAMPLES.filter((mascot) => ![["water"], ["electric"], ["fire"], ["grass"], ["bug"]].some(([type]) => mascot.types.includes(type))).slice(0, 6); // time sem atalhos
let now = at(10);
const run = (save: Save, action: Action, random = () => 0.99) => act(save, action, { now, mascots: SAMPLES, random }).save;
let save = run(newSave(now), { type: "team", ids: team.map((mascot) => mascot.id) });
assert.throws(() => run(save, { type: "travel", to: "cerulean-city" }), /caminho conhecido/);
assert.throws(() => run({ ...save, team: [] }, { type: "team", ids: SAMPLES.map((mascot) => mascot.id) }), /no máximo 6/);

const going = run(save, { type: "travel", to: "viridian-city" }, () => 0); // 0 = sempre intercepta
const total = going.trip!.minutes;
assert.equal(staminaAt(going, now), STAMINA.max - Math.round(total * STAMINA.perMinute));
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
assert.equal(npcsAt(run(going, { type: "flee" }), "route-1").length, 1, "quem foge ainda encontra o treinador");
assert.equal(run({ ...save, repel: true }, { type: "travel", to: "viridian-city" }, () => 0).trip!.ambushes.length, 0);
now += total * 60_000;
save = run(passed, { type: "settle" });
assert.equal(save.at, "viridian-city");
assert.equal(gymAt(save, "viridian-city")!.state, "waiting", "Giovanni é o último");
assert.throws(() => run(save, { type: "battle", npc: "giovanni", won: true, completed: true, hp: {} }), /não está disponível/);

// inicial de Johto
const begun = run(newSave(now), { type: "starter", index: 1 });
assert.deepEqual([begun.team, starterOf(begun)!.pokemonId, starterOf(begun)!.level], [[STARTER_ID], 155, 5]);
assert.throws(() => run(begun, { type: "starter", index: 0 }), /já foi escolhido/);
assert.equal(starterOf({ ...begun, beaten: NPCS.slice(0, 9).map((npc) => npc.id) })!.pokemonId, 156, "evolui com as vitórias");

// trocar de destino no meio da viagem
const trip0 = run({ ...save, stamina: { value: STAMINA.max, at: now } }, { type: "travel", to: "pewter-city" }), half = now;
now += trip0.trip!.minutes * 60_000 * 0.2;
const spot = tripStatus(trip0.trip!, now).share * trip0.trip!.minutes, before = staminaAt(trip0, now);
const turned = run(trip0, { type: "travel", to: "pallet-town" });
assert.equal(turned.trip!.stops.at(-1)!.id, "pallet-town");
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
const offer = { give: { items: { pocao: 1 }, coins: 10 }, get: { items: { corda: 2 }, coins: 0 } } as const;
const traded = run({ ...save, bag: { pocao: 2 } }, { type: "trade", ...offer });
assert.deepEqual([traded.bag, traded.coins], [{ pocao: 1, corda: 2 }, save.coins - 10]);
assert.throws(() => run({ ...save, at: "route-1" }, { type: "trade", ...offer }), /dentro de uma cidade/);
assert.throws(() => run({ ...save, bag: {} }, { type: "trade", ...offer }), /não tem mais/);
assert.throws(() => run(save, { type: "trade", give: { items: {}, coins: -5 }, get: { items: {}, coins: 0 } }), /inválida/);

// mochila e baú
const full = { ...save, bag: { pocao: BAG_SIZE } };
assert.throws(() => run({ ...full, coins: 999 }, { type: "buy", item: "pocao" }), /cheia/);
const stored = run(full, { type: "store", item: "pocao" });
assert.deepEqual([bagCount(stored), stored.chest.pocao], [BAG_SIZE - 1, 1]);
assert.throws(() => run({ ...stored, at: "route-1" }, { type: "take", item: "pocao" }), /ponto com baú/);
assert.throws(() => run({ ...save, at: "route-1" }, { type: "team", ids: [] }), /ponto com baú/);
const healed = run({ ...save, at: "route-1", bag: { pocao: 1 } }, { type: "use", item: "pocao", mascot: team[0].id });
assert.deepEqual([hpOf(healed, team[0].id), healed.bag], [0.9, {}]);
assert.throws(() => run({ ...save, hp: { [team[0].id]: 0 }, bag: { pocao: 1 } }, { type: "use", item: "pocao", mascot: team[0].id }), /desmaiado/);
assert.equal(run({ ...going, bag: { corda: 1 } }, { type: "use", item: "corda" }).at, "pallet-town");
const looked = run(save, { type: "search" }, () => 0);
assert.throws(() => run(looked, { type: "search" }), /mais tarde/);
assert(looked.coins > save.coins);

// progresso salvo
assert.deepEqual(readSave(JSON.parse(JSON.stringify(save)), now), save);
assert.equal(readSave({ version: 9 }, now).at, "pallet-town");
assert.equal(tripStatus(shiftSave(going, 5000).trip!, now + 5000).share, tripStatus(going.trip!, now).share);

// ---------- do começo ao fim, sem mascote nenhum para abrir caminho: dá para zerar as três regiões comprando os itens
const clock = now;
let days = 0;
save = newSave(now);
const win = (npc: string) => { save = run(save, { type: "battle", npc, won: true, completed: true, hp: {} }); };
const go = (to: string) => {
  for (let tries = 0; save.at !== to; tries++) {
    assert(tries < 200, `preso em ${save.at} indo para ${to}`);
    const plan = planTrip(save.at, to, meansOf(save, SAMPLES, now));
    assert(plan, `sem rota até ${to}`);
    // Para no meio quando a viagem inteira passa da stamina máxima.
    const reach = plan.blocked.length ? null : plan.stops.slice(1).reverse().find((stop) => { const part = planTrip(save.at, stop.id, meansOf(save, SAMPLES, now)); return part && !part.blocked.length && part.stamina <= staminaAt(save, now); });
    if (!reach) { assert(plan.blocked.every((gate) => gate.lock.boat), `bloqueado: ${plan.blocked[0]?.lock.reason}`); now += 30 * 60_000; continue; }
    save = run(save, { type: "travel", to: reach.id });
    now += save.trip!.minutes * 60_000;
    save = run(save, { type: "settle" });
    for (const npc of npcsAt(save, save.at)) win(npc.id);
  }
};
const cross = (to: string) => { save = run(save, { type: "cross", to }); now += save.trip!.minutes * 60_000; save = run(save, { type: "settle" }); assert.equal(save.at, to); };
/** Onde comprar cada item-chave antes de ir atrás de um líder. */
const SHOPPING: Record<string, [place: string, key: Key]> = { erika: ["cerulean-city", "lanterna"], koga: ["lavender-town", "flauta"], sabrina: ["celadon-city", "cha"], whitney: ["azalea-town", "facao"], morty: ["goldenrod-city", "regador"], clair: ["mahogany-town", "casaco"], flannery: ["mauville-city", "picareta"], tateliza: ["fortree-city", "detector"] };
const shutPort = { ...save, at: "viridian-city" };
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
  for (const node of MAPS[region].nodes) assert(planTrip(goal, node.id, { ...meansOf(save, SAMPLES, now), boat: true, team: [{ name: "", types: ["water"] }], keys: Object.keys(KEYS) as Key[] }) || node.id === goal, `sem caminho até ${node.id}`);
};
tour("kanto");
days = (now - clock) / 86_400_000;
go("viridian-city");
const abroad = run(save, { type: "cross", to: "new-bark-town" });
assert.equal(routeTo(abroad, "pallet-town", SAMPLES, now), null, "não muda de rumo entre regiões");
assert.equal(tripStatus(abroad.trip!, now).share, 0);
assert(Number.isFinite(positionAt(abroad.trip!.points, 0.5).x));
cross("new-bark-town");
assert.equal(badgesIn(save), 0, "cada região conta as próprias insígnias");
assert.equal(planTrip("new-bark-town", "pallet-town", meansOf(save, SAMPLES, now)), null);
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
assert(Object.values(ITEMS).every((item) => item.price > 0));
console.log(`ok: ${MAP.nodes.length} pontos, ${NPC_BY_ID.size} treinadores; vencendo tudo, a Liga de Kanto fica a ${days.toFixed(1)} dias de viagem (${save.coins} moedas no fim das três regiões, ${((now - clock) / 86_400_000).toFixed(1)} dias)`);
