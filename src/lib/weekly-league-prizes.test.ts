import assert from "node:assert/strict";
import test from "node:test";
import { rollWeeklyLeagueBox, weeklyPrizeForRank } from "./weekly-league-prizes";

const coins = (rank: number) => rollWeeklyLeagueBox(rank).find((r) => r.id === "coins")!.quantity;
const extras = (rank: number) => rollWeeklyLeagueBox(rank).filter((r) => r.id !== "coins").reduce((n, r) => n + r.quantity, 0);

test("ZC por colocação nunca aumenta ao descer na tabela", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 10, 11, 15, 16, 40].map(coins), [2500, 2000, 1600, 1300, 1100, 1000, 800, 800, 600, 600, 400, 400]);
});

test("todos ganham 1 ovo; o pódio ganha 3, 2 e 1 itens a mais", () => {
  assert.deepEqual([1, 2, 3, 4, 17].map(extras), [4, 3, 2, 1, 1]);
});

test("campeão sempre ganha mais que a mesma posição da divisão de baixo", () => {
  for (let rank = 1; rank <= 8; rank++) {
    const [a, b, c] = ["A", "B", "C"].map((tier) => weeklyPrizeForRank(rank, tier).coins);
    assert.ok(a > b && b > c, `posição ${rank}: ${a}/${b}/${c}`);
  }
  assert.equal(rollWeeklyLeagueBox(1, "C").find((r) => r.id === "coins")!.quantity, 1000);
});

test("prêmio repetido soma na mesma linha (ids únicos)", () => {
  const box = rollWeeklyLeagueBox(1, null, () => 0.4); // sempre Ovo de Evento
  assert.deepEqual(box.map((r) => [r.id, r.quantity]), [["coins", 2500], ["event-egg", 4]]);
  assert.equal(rollWeeklyLeagueBox(3, null, () => 0.99).at(-1)!.id, "special-egg");
});
