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

const monday = new Date("2027-01-04T00:00:00Z");
const row = (id: string, notes: string | null, mascots = 18, since: string | null = null) => ({ id, notes, seasonModeSince: since && new Date(since), _count: { mascots } });
const client = { player: { findMany: async ({ where }: { where: { id?: { in: string[] } } }) => where.id
  ? where.id.in.map((id) => row(id, null, 5)) // mascotes só da temporada
  : [row("normal", null), row("desligou", off), row("standby", both), row("poucos", null, 17),
    row("temporada", null, 300, "2027-01-04T02:00:00Z"), // domingo 23h: a liga ainda não tinha começado
    row("ligou-no-meio", null, 300, "2027-01-05T12:00:00Z")] } } as never;
void (async () => {
  assert.deepEqual((await findAutoEnrollPlayers(client, monday)).map((p) => p.id), ["normal", "ligou-no-meio"]);
  // Quem desligou não pode ser expulso da liga em que já está.
  assert.deepEqual((await findEligibleWeeklyPlayers(client, monday)).map((p) => p.id), ["normal", "desligou", "ligou-no-meio"]);
  console.log("inscrição automática: ok");
})();
