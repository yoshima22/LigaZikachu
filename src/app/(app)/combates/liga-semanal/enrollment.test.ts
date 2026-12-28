// npx tsx "src/app/(app)/combates/liga-semanal/enrollment.test.ts"
import assert from "node:assert/strict";
import { clearStandbyFromNotes, isStandbyActive, setStandbyUntilInNotes } from "@/lib/account-standby";
import { findAutoEnrollPlayers, findEligibleWeeklyPlayers, isAutoEnrollOff, setAutoEnrollInNotes } from "./enrollment";

const off = setAutoEnrollInNotes("anotação do admin", false);
assert.ok(isAutoEnrollOff(off) && off?.startsWith("anotação do admin"));
assert.equal(setAutoEnrollInNotes(off, false), off); // idempotente
assert.equal(setAutoEnrollInNotes(off, true), "anotação do admin");
assert.equal(setAutoEnrollInNotes(setAutoEnrollInNotes(null, false), true), null);

// Convive com o standby, que usa o mesmo campo.
const both = setStandbyUntilInNotes(off, new Date(Date.now() + 86_400_000));
assert.ok(isAutoEnrollOff(both) && isStandbyActive(both) && isAutoEnrollOff(clearStandbyFromNotes(both)));
assert.ok(isStandbyActive(setAutoEnrollInNotes(both, true)));

const row = (id: string, notes: string | null, mascots = 18) => ({ id, notes, _count: { mascots } });
const client = { player: { findMany: async () => [row("normal", null), row("desligou", off), row("standby", both), row("poucos", null, 17)] } } as never;
void (async () => {
  assert.deepEqual((await findAutoEnrollPlayers(client)).map((p) => p.id), ["normal"]);
  // Quem desligou não pode ser expulso da liga em que já está.
  assert.deepEqual((await findEligibleWeeklyPlayers(client)).map((p) => p.id), ["normal", "desligou"]);
  console.log("inscrição automática: ok");
})();
