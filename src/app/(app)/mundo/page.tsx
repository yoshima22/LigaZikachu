import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getPokemonName, getSpriteUrl, mascotTypes } from "@/lib/mascot-data";
import { resolveAbilitySlug } from "@/lib/abilities";
import { eggTypeLabel } from "@/lib/redeem-codes";
import { ROLES } from "@/lib/world-map/battle";
import type { Mascot } from "@/lib/world-map/game";
import { loadTrainerState } from "@/lib/trainer-creator/store";
import { WorldMap } from "./world-map";

export const dynamic = "force-dynamic";
export const metadata = { title: "World Mode" };

/** Mascotes do jogador, de todas as temporadas; o modo escolhido filtra na tela. */
async function loadMascots(playerId: string | undefined): Promise<Mascot[]> {
  if (!playerId) return [];
  const rows = await prisma.mascot.findMany({
    where: { playerId, bazarListed: false }, orderBy: [{ season: "desc" }, { level: "desc" }], take: 1000,
    select: { id: true, season: true, hatchedFromEggType: true, isShiny: true, arenaState: true, pokemonId: true, nickname: true, speciesNameOverride: true, primaryTypeOverride: true, secondaryTypeOverride: true, staticSpriteUrlOverride: true, abilityChoice: true, hiddenAbilityUnlocked: true, abilityTypeChoice: true, level: true, personality: true, preferredCombatRole: true, statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true },
  });
  return rows.map((row) => ({
    id: row.id, season: row.season, origin: row.hatchedFromEggType, originLabel: row.hatchedFromEggType ? eggTypeLabel(row.hatchedFromEggType) : "Origem sem registro, conta como Raro", shiny: row.isShiny, hurt: row.arenaState === "INJURED", pokemonId: row.pokemonId, name: row.nickname?.trim() || row.speciesNameOverride || getPokemonName(row.pokemonId), level: row.level, personality: row.personality, types: mascotTypes(row),
    role: ROLES.find((role) => role.id === row.preferredCombatRole)?.id ?? "ATTACKER", sprite: row.staticSpriteUrlOverride ?? getSpriteUrl(row.pokemonId),
    force: row.statForce, agility: row.statAgility, charisma: row.statCharisma, instinct: row.statInstinct, vitality: row.statVitality,
    ability: resolveAbilitySlug({ pokemonId: row.pokemonId, choice: row.abilityChoice, hiddenUnlocked: row.hiddenAbilityUnlocked }), abilityType: row.abilityTypeChoice,
  }));
}

// Só para admin: lê o personagem e os mascotes de quem abre; a única escrita na conta é marcar como ferido o mascote derrotado numa captura (actions.ts).
export default async function WorldModePage() {
  const user = await requirePlatformAdmin();
  const player = await prisma.player.findUnique({ where: { userId: user.id }, select: { id: true, displayName: true } });
  const [{ trainer }, mascots] = await Promise.all([loadTrainerState(player?.id ?? null), loadMascots(player?.id)]);
  return (
    <div className="mx-auto max-w-[1600px] space-y-3 px-3 py-4 sm:px-5">
      <h1 className="sr-only">World Mode</h1>
      <WorldMap trainer={trainer} name={player?.displayName ?? "Você"} mascots={mascots} />
      <p className="text-xs leading-5 text-slate-500">Em teste, só para admin. O progresso fica salvo neste navegador. A única mudança na sua conta: um mascote derrotado numa tentativa de captura fica ferido. Mapas montados com dados dos projetos pret/pokefirered (Kanto), pret/pokeemerald (Hoenn) e PKMN-World, feito por fãs (Johto). Arte e nomes pertencem a Nintendo, Creatures Inc. e GAME FREAK, sem vínculo oficial.</p>
    </div>
  );
}
