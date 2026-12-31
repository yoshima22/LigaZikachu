import assert from "node:assert/strict";
import { WELCOME_BACK_SCHEDULE, welcomeBackExpiresAt } from "./welcome-back-pass";

const eggs = WELCOME_BACK_SCHEDULE.flatMap((d) => d.rewards ?? []).filter((r) => r.type === "EGG");
assert.equal(WELCOME_BACK_SCHEDULE.length, 7);
assert.equal(eggs.reduce((n, e) => n + e.quantity!, 0), 8);
// Todo ovo é no mínimo Raro e tem chance aumentada (o sorteio limita em 20).
for (const e of eggs) assert.ok(e.eggType !== "COMMON" && e.rarityBonusPct! >= 10 && e.rarityBonusPct! <= 20);

const end = "2027-01-08T03:00:00.000Z"; // 08/01 00h BRT
assert.equal(welcomeBackExpiresAt(new Date("2027-01-01T03:00:00Z"), 7).toISOString(), end); // 00:00 BRT
assert.equal(welcomeBackExpiresAt(new Date("2027-01-02T02:59:00Z"), 7).toISOString(), end); // 23:59 BRT
