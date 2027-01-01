import assert from "node:assert/strict";
import test from "node:test";
import { buildWeeklyReport, type ReportMatch } from "./weekly-league-report";

const line = (id: string, ownerId: string, pokemonId: number, role: string) => ({ id, ownerId, pokemonId, role, name: id, maxHp: 100 });
const match = (id: string, slot: number, won: boolean): ReportMatch => ({
  id, battleDate: "2026-12-28", battleSlot: slot, status: "RESOLVED", playerAId: "rival", playerBId: "eu",
  winnerId: won ? "eu" : "rival", isDraw: false, playerASurvivors: won ? 0 : 1, playerBSurvivors: won ? 1 : 0, playerADamageDealt: 60, playerBDamageDealt: 130,
  resultJson: { lineupA: [line("r1", "rival", 4, "Atacante"), line("g1", "rival", 95, "Guardião")], lineupB: [line("pika", "eu", 25, "Duelista")] },
  replayJson: [
    { action: "ATTACK", actorId: "r1", targetId: "pika", damage: 60, attackerType: "fire" },
    { action: "HEAL", actorId: "pika", targetId: "pika", damage: 80 },
    { action: "ATTACK", actorId: "pika", targetId: "r1", damage: 100, attackerType: "electric", guardianIntercept: { mascotId: "g1", damage: 100 } },
    { action: "ATTACK", actorId: "pika", targetId: "r1", damage: 10, attackerType: "electric" },
  ],
});

test("soma dano, nocautes (inclusive do Guardião), cura e sobreviventes do lado certo", () => {
  const r = buildWeeklyReport([match("a", 1, true), match("b", 2, false), { ...match("c", 3, true), status: "BYE", playerBId: null }], "eu", new Map([["rival", "Gary"]]));
  assert.deepEqual(r.record, { wins: 1, losses: 1, draws: 0, byes: 1, walkovers: 0 });
  const [pika] = r.mascots;
  assert.deepEqual([pika.fights, pika.damage, pika.kos, pika.taken, pika.healed, pika.survived, pika.rate], [2, 420, 4, 120, 160, 2, 0.5]);
  assert.deepEqual(r.rivalTypes, [{ type: "fire", damage: 120, share: 1 }]);
  assert.equal(r.fights[0].opponentName, "Gary");
});

test("sem lutas não quebra nem inventa dicas", () => {
  const r = buildWeeklyReport([], "eu", new Map());
  assert.deepEqual([r.tips, r.categories, r.moments, r.fights], [[], [], [], []]);
});
