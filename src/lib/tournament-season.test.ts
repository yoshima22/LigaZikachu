import assert from "node:assert/strict";
import test from "node:test";
import { seasonForDate } from "./tournament-season";

const seasons = [
  { id: "t1", startDate: new Date("2026-05-01T00:00:00Z") },
  { id: "t2", startDate: new Date("2027-01-01T03:00:00Z") },
];

test("torneio de 2027 (horário de Brasília) cai na Temporada 2", () => {
  assert.equal(seasonForDate(seasons, new Date("2026-12-31T23:59:00-03:00"))?.id, "t1");
  assert.equal(seasonForDate(seasons, new Date("2027-01-01T00:00:00-03:00"))?.id, "t2");
  assert.equal(seasonForDate(seasons, new Date("2027-12-31T20:00:00-03:00"))?.id, "t2");
  assert.equal(seasonForDate(seasons, new Date("2025-01-01T00:00:00Z")), null);
});
