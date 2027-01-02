// npx tsx src/lib/season-mode.test.ts
import assert from "node:assert/strict";
import { currentSeason, seasonFilter, seasonModeApplies } from "./season-mode";

assert.equal(currentSeason(new Date("2027-01-01T02:59:59Z")), 1);
assert.equal(currentSeason(new Date("2027-01-01T03:00:00Z")), 2);

const monday = new Date("2027-01-04T03:00:00Z");
assert.equal(seasonModeApplies(null), false);
assert.equal(seasonModeApplies("2027-01-05T12:00:00Z"), true);
assert.equal(seasonModeApplies("2027-01-05T12:00:00Z", monday), false); // ligado no meio da liga
assert.equal(seasonModeApplies("2027-01-03T12:00:00Z", monday), true); // ligado antes
assert.deepEqual(seasonFilter("2027-01-05T12:00:00Z", monday), {});
assert.deepEqual(seasonFilter(null), {});
console.log("modo temporada: ok");
