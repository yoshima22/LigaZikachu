import assert from "node:assert/strict";
import test from "node:test";
import { leagueAbilitiesLive } from "./abilities/schedule";
import { ABILITIES } from "./abilities/data.generated";
import { runLeagueCombat, type LeagueMascot } from "./league-combat";
import { buildModernReplay, type ReplayLogEntry } from "./replay-modern";

const ROLES = ["ATTACKER", "DEFENDER", "HEALER", "OPPORTUNIST", "GUARDIAN", "PROVOKER"] as const;
const team = (side: string): LeagueMascot[] => ROLES.map((combatRole, i) => ({
  id: `${side}${i}`, ownerId: side, pokemonId: 1 + i * 3, types: ["fire", "water", "grass", "normal", "electric", "rock"].slice(i, i + 1), name: `${side}${i}`,
  level: 50, force: 60 + i * 5, agility: 50 + i * 4, instinct: 55, vitality: 60, charisma: 50, hp: 595, combatRole, slot: i + 1, personality: null,
}));

test("só as ligas que começam em 04/01/2027 têm habilidades", () => {
  // Início da semana como o servidor grava: Semanal à meia-noite UTC, Rush à meia-noite de Brasília.
  assert.equal(leagueAbilitiesLive("2026-12-28T00:00:00.000Z"), false);
  assert.equal(leagueAbilitiesLive("2026-12-28T00:00:00-03:00"), false);
  assert.equal(leagueAbilitiesLive("2027-01-04T00:00:00.000Z"), true);
  assert.equal(leagueAbilitiesLive("2027-01-04T00:00:00-03:00"), true);
});

test("sem a opção não há habilidade no log", () => {
  assert.ok(runLeagueCombat(team("A"), team("B")).log.every((t) => t.action !== "ABILITY" && t.targetHpAfter === undefined));
});

test("toda habilidade termina a luta e o replay chega ao mesmo HP do motor", () => {
  const slugs = Object.keys(ABILITIES).filter((s) => ABILITIES[s].effect);
  let used = 0;
  for (const slug of slugs) {
    const a = team("A"), b = team("B");
    const abilities = Object.fromEntries([...a, ...b].map((m) => [m.id, { slug, factor: 1 }]));
    const r = runLeagueCombat(a, b, null, [], [], { abilities, includeFinalHp: true });
    assert.ok(r.rounds < 150, `${slug}: luta não terminou`);
    const side = (l: LeagueMascot[]) => l.map((m) => ({ ...m, maxHp: m.hp }));
    const last = new Map<string, number>();
    for (const t of buildModernReplay(side(r.lineupA) as never, side(r.lineupB) as never, r.log as unknown as ReplayLogEntry[], {}).turns) {
      last.set(t.targetId, t.targetHpAfter);
      if (t.guardianInterceptId) last.set(t.guardianInterceptId, t.guardianHpAfter!);
    }
    for (const [id, hp] of last) assert.equal(hp, r.finalHpById![id], `${slug}: HP do replay de ${id}`);
    if (r.log.some((t) => t.action === "ABILITY" || t.effect?.includes("✨"))) used++;
  }
  assert.ok(used > slugs.length * 0.7, `só ${used} de ${slugs.length} apareceram`);
});
