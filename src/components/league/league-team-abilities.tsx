"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setMascotAbilityAction, setMascotAbilityTypeAction } from "@/app/(app)/mascotes/actions";
import { AbilityAllocator } from "@/components/ability-lineup";
import { availableAbilities, getAbilityInfo, resolveAbilitySlug } from "@/lib/abilities";
import { getPokemonName } from "@/lib/mascot-data";

export type LeagueAbilityMascot = {
  id: string; pokemonId: number; isShiny?: boolean; nickname?: string | null;
  statForce: number; statAgility: number; statInstinct: number; statVitality: number; statCharisma: number;
  abilityChoice?: string | null; abilityTypeChoice?: string | null; hiddenAbilityUnlocked?: boolean;
};

/** Habilidades de um time da Liga Semanal/Rush. A escolha é a do próprio mascote; a prioridade é a ordem dos slots. */
export function LeagueTeamAbilities({ mascots, onSaved }: { mascots: LeagueAbilityMascot[]; onSaved: () => void }) {
  const [picks, setPicks] = useState<Record<string, { ability?: string | null; type?: string | null }>>({});
  const [pending, start] = useTransition();
  const save = (id: string, next: { ability?: string | null; type?: string | null }, action: () => Promise<{ error?: string }>) => {
    const before = picks[id];
    setPicks((p) => ({ ...p, [id]: { ...p[id], ...next } }));
    start(async () => {
      const r = await action().catch(() => ({ error: "Não foi possível salvar. Tente de novo." }));
      if (r.error) { toast.error(r.error); setPicks((p) => ({ ...p, [id]: before ?? {} })); return; }
      toast.success("Habilidade salva.");
      onSaved();
    });
  };
  return (
    <AbilityAllocator
      bySlotOrder
      locked={pending}
      note="A escolha é salva no mascote e vale em todos os modos."
      onChangeAbility={(id, slug) => save(id, { ability: slug, type: null }, () => setMascotAbilityAction(id, slug))}
      onChangeType={(id, type) => save(id, { type }, () => setMascotAbilityTypeAction(id, type))}
      mascots={mascots.map((m, slot) => {
        const pick = picks[m.id];
        const hiddenUnlocked = Boolean(m.hiddenAbilityUnlocked);
        const ability = resolveAbilitySlug({ pokemonId: m.pokemonId, choice: pick?.ability ?? m.abilityChoice, hiddenUnlocked });
        return {
          id: m.id, slot, pokemonId: m.pokemonId, isShiny: m.isShiny, name: m.nickname || getPokemonName(m.pokemonId), ability,
          options: availableAbilities(m.pokemonId, hiddenUnlocked),
          canChooseType: getAbilityInfo(ability)?.effectCode === "TIPO_ESCOLHIDO",
          typeChoice: pick?.type !== undefined ? pick.type : m.abilityTypeChoice,
          stats: { force: m.statForce, agility: m.statAgility, charisma: m.statCharisma, instinct: m.statInstinct, vitality: m.statVitality },
        };
      })}
    />
  );
}
