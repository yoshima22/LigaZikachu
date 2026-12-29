import { PERSONALITIES, getPokemonName, getPokemonTypes, getSpriteUrl } from "@/lib/mascot-data";
import { resolveAbilitySlug } from "@/lib/abilities";
import type { Mascot } from "./game";

// Mascotes de exemplo da Temporada 2, para testar o modo antes de alguém ter os de verdade (eles nascem a partir de 01/01/2027).
const LIST: [pokemonId: number, level: number, role: string, force: number, agility: number, charisma: number, instinct: number, vitality: number][] = [
  [2, 20, "DEFENDER", 30, 26, 30, 34, 42], [5, 21, "ATTACKER", 42, 36, 24, 30, 30], [8, 20, "GUARDIAN", 30, 24, 28, 32, 46], [25, 22, "FLANK", 32, 46, 34, 30, 24],
  [67, 21, "DUELIST", 46, 28, 20, 26, 38], [93, 22, "OPPORTUNIST", 28, 38, 24, 46, 24], [17, 19, "SCOUT", 30, 42, 26, 32, 28], [75, 20, "SURVIVOR", 38, 16, 20, 26, 54],
  [61, 20, "SPECIALIST", 34, 32, 26, 32, 36], [35, 18, "HEALER", 22, 26, 46, 30, 32], [64, 21, "SABOTEUR", 24, 38, 28, 48, 22], [148, 23, "ATTACKER", 42, 34, 28, 34, 34],
];
const ORIGINS = [["COMMON", "Ovo Comum"], ["RARE", "Ovo Raro"], ["COMMON", "Ovo Comum"], ["SPECIAL", "Ovo Especial"], ["LAB", "Ovo de Laboratório"], ["CELESTIAL", "Ovo Celestial"]] as const;
export const SAMPLES: Mascot[] = LIST.map(([pokemonId, level, role, force, agility, charisma, instinct, vitality], i) => ({
  id: `sample-${pokemonId}`, pokemonId, name: getPokemonName(pokemonId), level, role, force, agility, charisma, instinct, vitality, personality: PERSONALITIES[i % PERSONALITIES.length], ability: resolveAbilitySlug({ pokemonId }), types: getPokemonTypes(pokemonId), sprite: getSpriteUrl(pokemonId), sample: true, origin: ORIGINS[i % ORIGINS.length][0], originLabel: ORIGINS[i % ORIGINS.length][1],
}));
