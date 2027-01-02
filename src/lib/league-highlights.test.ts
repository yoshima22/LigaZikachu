import assert from "node:assert/strict";
import { test } from "node:test";
import { HIGHLIGHT_CATEGORIES, rankHighlights, tallyHighlights } from "./league-highlights";

test("conta cura em aliado, guarda-costas, crítico e quem ficou parado", () => {
  const m = (id: string, ownerId: string) => ({ id, name: id, pokemonId: 1, ownerId, role: "Atacante", maxHp: 100 });
  const t = (actorId: string, a: string, targetId: string, b: string, extra: object) => ({ actorId, actorName: actorId, actorOwnerId: a, targetId, targetName: targetId, targetOwnerId: b, ...extra });
  const stats = tallyHighlights([{ winnerId: "A",
    resultJson: { lineupA: [m("a1", "A"), m("a2", "A"), m("parado", "A")], lineupB: [m("b1", "B"), m("b2", "B")] },
    replayJson: [
      t("a1", "A", "b1", "B", { action: "ATTACK", damage: 100, critical: true, guardianIntercept: { mascotId: "b2", damage: 30 } }),
      t("a2", "A", "a1", "A", { action: "HEAL", damage: 50 }),
      t("a2", "A", "a2", "A", { action: "HEAL", damage: 99 }),
    ] }]);
  const by = Object.fromEntries(stats.map((s) => [s.id, s]));
  assert.deepEqual([by.a1.maxHit, by.a1.crits, by.a1.kosDealt], [130, 1, 1]);
  assert.deepEqual([by.a2.heals, by.a2.healed], [1, 50]);
  assert.deepEqual([by.b2.guarded, by.b2.survived, by.b1.survived], [30, 1, 0]);
  assert.deepEqual([by.parado.matches, by.parado.wins, by.parado.survived], [1, 1, 1]);
  const healer = HIGHLIGHT_CATEGORIES.find((c) => c.title === "Melhor Cuidador")!;
  const ranked = rankHighlights(stats.map((s) => ({ ...s, ownerName: "x" })), healer);
  assert.equal(ranked.length, 1);
  assert.match(healer.valueFn(ranked[0]), /^45 pts/);
});
