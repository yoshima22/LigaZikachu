// npx tsx src/lib/world-map/play.test.ts
import assert from "node:assert/strict";
import { quizFor } from "./battle";
import { GYMS, ITEMS, NPCS, PLACES } from "./content";
import { FIELDS, applyContent, cleanValue, fieldOf } from "./edit";
import { act, newSave, STARTER_ID } from "./game";
import { TUNING, levelsAt } from "./map";
import { play, type Move } from "./play";
import { SAMPLES } from "./samples";
import { FIND_BY_ID, QUESTS } from "./story";

const now = Date.UTC(2027, 0, 5, 15), context = { now, mascots: SAMPLES, random: () => 0.99 };
const started = play(newSave(now), { type: "starter", index: 1 }, context).save;

// Quem pede não decide o resultado da luta.
const rival = NPCS.find((npc) => !npc.rules && npc.team.length === 1)!, there = { ...started, at: rival.place };
assert.throws(() => play(there, { type: "battle", npc: rival.id, won: true, completed: true, hp: {} } as unknown as Move, context), /inválido/);
assert.throws(() => play(there, { type: "fight", npc: rival.id, picks: ["sample-25"], answer: null }, context), /está no time/);
assert.throws(() => play(there, { type: "fight", npc: "ninguem", picks: [STARTER_ID], answer: null }, context), /disponível/);
const fought = play(there, { type: "fight", npc: rival.id, picks: [STARTER_ID], answer: null }, context);
assert(fought.fight && fought.save.fights === 1);
assert.equal(fought.save.beaten.includes(rival.id), fought.fight.won && fought.fight.completed);
assert.throws(() => play(started, { type: "buy", item: "constructor" } as unknown as Move, context), /desconhecido/);
assert.throws(() => play(started, { type: "ganhar" } as unknown as Move, context), /inválido/);
const wild = { ...there, wild: { id: "sample-25", place: there.at, hp: 1, turns: 0, tries: 0 } };
assert.throws(() => play(wild, { type: "attack", picks: [STARTER_ID], turns: 99 }, context), /turnos/);
const weakened = play(wild, { type: "attack", picks: [STARTER_ID], turns: 2 }, context);
assert(weakened.skirmish && (weakened.save.wild?.hp ?? 0) < 1);

// A charada é a mesma até a próxima luta.
const quizzer = GYMS.find((gym) => gym.rules.some((rule) => rule.kind === "quiz"))!;
assert.deepEqual(quizFor(quizzer, { fights: 3 }), quizFor(quizzer, { fights: 3 }));
assert(new Set([1, 2, 3, 4, 5].map((fights) => JSON.stringify(quizFor(quizzer, { fights })))).size > 1);

// Quem já chegou está no destino antes da próxima ação.
const going = act(started, { type: "travel", to: "route-1" }, { ...context, random: () => 0.99 }).save;
assert.equal(play({ ...going, trip: { ...going.trip!, ambushes: [] } }, { type: "search" }, { ...context, now: now + 86_400_000 }).save.at, "route-1");

// Painel: as mudanças valem na hora e somem quando o campo volta ao original.
assert(FIELDS.length > 2000 && new Set(FIELDS.map((field) => field.key)).size === FIELDS.length);
assert(FIELDS.every((field) => cleanValue(field, field.original) !== null), "algum valor original não passa na própria regra");
const price = ITEMS.pocao.price, market = PLACES["viridian-city"].market, [quest] = QUESTS, title = quest.title, find = quest.finds[0];
applyContent({ "item:pocao:preco": 7, "lugar:route-1:nivel-min": 40, "lugar:route-1:itens": { reviver: 1 }, "lugar:route-1:moedas": 0, [`missao:${quest.id}:titulo`]: "Outro", [`missao:${quest.id}:${find.id}:nome`]: "Peça", "lugar:viridian-city:mercado": ["corda"], "item:lanche:preco": -5, "nao-existe": 1 });
assert.deepEqual([ITEMS.pocao.price, levelsAt("route-1"), quest.title, FIND_BY_ID.get(find.id)!.name, PLACES["viridian-city"].market], [7, [40, 40], "Outro", "Peça", ["corda"]]);
assert(ITEMS.lanche.price > 0, "valor inválido é ignorado");
const dug = play({ ...started, at: "route-1", quests: Object.fromEntries(QUESTS.map((item) => [item.id, { ending: 0 }])) }, { type: "search" }, context).save;
assert.equal(dug.bag.reviver, 1);
applyContent({});
assert.deepEqual([ITEMS.pocao.price, TUNING["route-1"].min, quest.title, PLACES["viridian-city"].market], [price, 1, title, market]);
assert.equal(cleanValue(fieldOf("lugar:route-1:itens")!, { reviver: 1.5 }), null);
assert.equal(cleanValue(fieldOf("item:pocao:nome")!, "   "), null);
console.log(`ok: ${FIELDS.length} campos editáveis`);
