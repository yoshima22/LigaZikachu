import assert from "node:assert/strict";
import test from "node:test";
import { weeklyLeagueKey } from "./weekly-league-key";

process.env.TZ = "UTC"; // fuso do servidor (Vercel)

/** Fórmula antiga: a chave das ligas já gravadas não pode mudar. */
function oldKey(now: Date) {
  const jan1 = new Date(now.getFullYear(), 0, 1);
  const days = Math.floor((now.getTime() - jan1.getTime()) / 86400000);
  return `${now.getFullYear()}-W${String(Math.ceil((days + jan1.getDay() + 1) / 7)).padStart(2, "0")}`;
}

test("a liga de 28/12/2026 mantém a chave até a sexta 01/01/2027", () => {
  for (const d of ["2026-12-28T12:00Z", "2026-12-31T23:59Z", "2027-01-01T00:01Z", "2027-01-01T23:59Z"]) assert.equal(weeklyLeagueKey(new Date(d)), "2026-W53");
  assert.equal(weeklyLeagueKey(new Date("2027-01-04T12:00Z")), "2027-W02");
});

test("nos demais dias a chave é igual à antiga", () => {
  for (let t = Date.UTC(2026, 5, 1, 0, 1); t < Date.UTC(2026, 11, 31, 23); t += 3600_000) assert.equal(weeklyLeagueKey(new Date(t)), oldKey(new Date(t)));
  for (let t = Date.UTC(2027, 0, 3, 0, 1); t < Date.UTC(2027, 11, 25); t += 3600_000) assert.equal(weeklyLeagueKey(new Date(t)), oldKey(new Date(t)));
});
