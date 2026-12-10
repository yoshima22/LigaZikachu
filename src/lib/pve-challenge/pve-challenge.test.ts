import assert from "node:assert/strict";
import test from "node:test";
import {
  applyDailyCap,
  coinMultiplier,
  coinScale,
  coinsForWin,
  isEliteBattle,
  rewardBreakdown,
  debuffPct,
  enemyExtraLevels,
  isDoppelBattle,
  pickDoppel,
  PVE_CONFIG,
  settleBank,
} from "./config";

test("debuff: 2% a cada 2 batalhas, com teto", () => {
  assert.equal(debuffPct(0), 0);
  assert.equal(debuffPct(1), 0);
  assert.equal(debuffPct(2), 0.02);
  assert.equal(debuffPct(15), 0.14);
  assert.equal(debuffPct(500), PVE_CONFIG.debuffCapPct);
});

test("adversario escala e tem teto", () => {
  assert.equal(enemyExtraLevels(0), 0);
  assert.equal(enemyExtraLevels(10), 5);
  assert.equal(enemyExtraLevels(9999), PVE_CONFIG.enemyLevelCap);
});

test("doppelganger so no modo certo e nos marcos", () => {
  assert.equal(isDoppelBattle("RESISTENCIA", 5), false);
  assert.equal(isDoppelBattle("DOPPELGANGER", 5), true);
  assert.equal(isDoppelBattle("DOPPELGANGER", 6), false);
  assert.equal(isDoppelBattle("DOPPELGANGER", 0), false);
});

test("desistir tambem tem taxa, derrota custa mais", () => {
  const quit = settleBank(1000, "QUIT");
  const defeat = settleBank(1000, "DEFEAT");
  assert.equal(quit.kept + quit.lost, 1000);
  assert.ok(quit.lost > 0 && defeat.lost > quit.lost);
});

test("limite diario corta o ganho", () => {
  assert.deepEqual(applyDailyCap(0, 100), { granted: 100, capped: false });
  const r = applyDailyCap(PVE_CONFIG.dailyCoinCap - 10, 100);
  assert.equal(r.granted, 10);
  assert.equal(r.capped, true);
  assert.equal(applyDailyCap(PVE_CONFIG.dailyCoinCap + 5, 50).granted, 0);
});

test("ajuste de economia: -40% (25% + 20%) a partir de 10/12 (BRT)", () => {
  assert.equal(coinScale(Date.parse("2026-12-10T02:59:00Z")), 1); // ainda 09/12 em BRT
  assert.equal(coinScale(Date.parse("2026-12-10T03:00:00Z")), 0.6);
});

test("moedas crescem e doppel paga bonus", () => {
  assert.ok(coinsForWin(10, false) > coinsForWin(1, false));
  assert.equal(coinsForWin(5, true) - coinsForWin(5, false), Math.round(PVE_CONFIG.doppelCoinBonus * coinScale()));
});

test("pickDoppel respeita faixa e ignora o proprio jogador", () => {
  const pool = [
    { power: 1000, playerId: "a" },
    { power: 100, playerId: "b" },
    { power: 900, playerId: "me" },
    { power: 5000, playerId: "c" },
  ];
  assert.equal(pickDoppel(pool, "me", 1000, () => 0, false, 7)?.playerId, "a"); // teto da faixa
  assert.equal(pickDoppel(pool, "me", 1000, () => 0)?.playerId, undefined); // 1º clone: só equipes mais fracas
  assert.equal(pickDoppel([{ power: 600, playerId: "w" }], "me", 1000, () => 0)?.playerId, "w");
  assert.equal(pickDoppel([{ power: 5000, playerId: "c" }], "me", 1000), null);
  assert.equal(pickDoppel([], "me", 1000), null);
});

test("clones: multiplicador acumula com teto e elite tem bonus extra", () => {
  assert.equal(coinMultiplier(0), 1);
  assert.equal(coinMultiplier(2), 1.2);
  assert.equal(coinMultiplier(99), 1 + PVE_CONFIG.cloneMultCap);
  assert.equal(isEliteBattle("DOPPELGANGER", 20), true);
  assert.equal(isEliteBattle("DOPPELGANGER", 5), false);
  assert.equal(isEliteBattle("RESISTENCIA", 15), false);
  const normal = rewardBreakdown(10, true, false, 0).total;
  assert.equal(rewardBreakdown(10, true, true, 0).total - normal, Math.round((PVE_CONFIG.doppelCoinBonus + PVE_CONFIG.eliteBonus) * coinScale()) - Math.round(PVE_CONFIG.doppelCoinBonus * coinScale()));
  assert.equal(coinsForWin(10, false, false, 5), Math.round(Math.round(rewardBreakdown(10, false, false, 5).base * 1.5) * coinScale()));
});

import { computeSupport } from "./support";
test("suporte: guardiao, cura e debuff geram pontos para quem os causou", () => {
  const mine = [{ id: "g", role: "GUARDIAN", vitality: 60 }, { id: "h", role: "HEALER", vitality: 40 }, { id: "s", role: "SABOTEUR", vitality: 40 }];
  const r = computeSupport([
    { actorId: "e", targetId: "x", action: "ATTACK", damage: 10, guardianIntercept: { mascotId: "g", damage: 30 } },
    { actorId: "h", targetId: "g", action: "HEAL", damage: 50 },
    { actorId: "s", targetId: "e", action: "ABILITY", damage: 0, debuffEvents: [{ kind: "APPLY", targetId: "e", sourceId: "s", pct: 0.05 }] },
  ], mine);
  assert.equal(r.g.guard, 30);
  assert.equal(r.h.heal, 50);
  assert.equal(r.s.debuff, 100);
});
