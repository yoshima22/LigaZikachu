import { prisma } from "@/lib/prisma";
import { leagueAbilitiesLive } from "@/lib/abilities/schedule";
import type { AbilityLineup } from "@/lib/abilities/combat";
import { buildTrainingAbilityPlan } from "@/lib/arena-z-training-abilities";

/** Habilidades de uma luta da Semanal/Rush (prioridade = ordem dos slots) ou undefined se a liga é anterior a elas. */
export async function loadLeagueAbilities(weekStart: Date, teams: Array<Array<{ id: string }>>): Promise<AbilityLineup | undefined> {
  if (!leagueAbilitiesLive(weekStart)) return undefined;
  const rows = await prisma.mascot.findMany({
    where: { id: { in: teams.flat().map((m) => m.id) } },
    select: { id: true, pokemonId: true, abilityChoice: true, hiddenAbilityUnlocked: true, abilityTypeChoice: true },
  });
  const byId = new Map(rows.map((m) => [m.id, m]));
  return Object.assign({}, ...teams.map((team) => buildTrainingAbilityPlan(team.flatMap((m) => byId.get(m.id) ?? [])).lineup));
}
