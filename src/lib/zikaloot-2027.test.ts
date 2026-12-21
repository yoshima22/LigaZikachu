import assert from "node:assert/strict";
import test from "node:test";
import { randomInt } from "node:crypto";
import { DEFAULT_ZL27_CONFIG, countHits, drawNumbers, EVENT_END, LAST_SLOT, oddsFor, openSlot, rollScratch, slotDrawAt, validPicks } from "./zikaloot-2027";

test("calendar: first draw 26/12 02:00, last 10/01 22:00 BRT", () => {
  assert.equal(slotDrawAt(0).toISOString(), "2026-12-26T05:00:00.000Z");
  assert.equal(EVENT_END.toISOString(), "2027-01-11T01:00:00.000Z");
  assert.equal(LAST_SLOT, 190);
  assert.equal(openSlot(new Date("2026-12-26T04:59:00Z")), 0);
  assert.equal(openSlot(new Date("2026-12-26T05:00:00Z")), 1);
  assert.equal(openSlot(new Date("2027-01-11T01:00:00Z")), null);
});

test("hits and picks use 1..30", () => {
  assert.equal(countHits([1, 2, 3, 4, 5, 6, 7, 8], [2, 4, 30, 25, 23, 8]), 3);
  assert.ok(validPicks([1, 2, 3, 4, 5, 6, 7, 30]));
  assert.ok(!validPicks([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.ok(!validPicks([1, 2, 3, 4, 5, 6, 7, 31]));
  assert.ok(!validPicks([1, 1, 2, 3, 4, 5, 6, 7]));
  assert.equal(oddsFor(6), 21206); // C(30,8)/C(24,2)
});

test("draw gives 6 distinct numbers in range", () => {
  for (let i = 0; i < 500; i++) {
    const d = drawNumbers();
    assert.equal(new Set(d).size, 6);
    assert.ok(d.every((n) => n >= 1 && n <= 30));
  }
});

test("scratch: win = exactly one symbol 3x, loss = no symbol 3x", () => {
  const counts = (cells: string[]) => cells.reduce((m, c) => m.set(c, (m.get(c) ?? 0) + 1), new Map<string, number>());
  let wins = 0;
  for (let i = 0; i < 2000; i++) {
    const { cells, winId } = rollScratch(DEFAULT_ZL27_CONFIG, randomInt);
    assert.equal(cells.length, 6);
    const triples = [...counts(cells)].filter(([, n]) => n >= 3);
    if (winId) { wins++; assert.deepEqual(triples, [[winId, 3]]); } else assert.equal(triples.length, 0);
  }
  assert.ok(wins > 400 && wins < 600, `~25% wins, got ${wins}`); // 25% de 2000
  assert.ok(rollScratch(DEFAULT_ZL27_CONFIG, randomInt, true).winId);
  assert.equal(rollScratch({ ...DEFAULT_ZL27_CONFIG, scratch: { winChancePct: 100, items: [] } }, randomInt).winId, null);
});

test("default config passes its own schema (admin save would block otherwise)", async () => {
  const { zl27ConfigSchema } = await import("./zikaloot-2027-config");
  assert.ok(zl27ConfigSchema.safeParse(DEFAULT_ZL27_CONFIG).success);
});
