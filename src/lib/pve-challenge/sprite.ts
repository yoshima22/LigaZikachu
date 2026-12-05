import { getShinySprite, getSpriteUrl, getStaticSpriteUrl } from "@/lib/mascot-data";

type SpriteSource = {
  pokemonId: number;
  isShiny?: boolean | null;
  staticSpriteUrlOverride?: string | null;
  animatedSpriteUrlOverride?: string | null;
};

/** Sprite para cards/listas (animado quando existe). Respeita imagem customizada e shiny. */
export function mascotSprite(m: SpriteSource): string {
  return m.animatedSpriteUrlOverride || m.staticSpriteUrlOverride || (m.isShiny ? getShinySprite(m.pokemonId, true) : getSpriteUrl(m.pokemonId, true));
}

/** Sprite estático (replay em canvas). Respeita imagem customizada e shiny. */
export function mascotStaticSprite(m: SpriteSource): string {
  return m.staticSpriteUrlOverride || m.animatedSpriteUrlOverride || (m.isShiny ? getShinySprite(m.pokemonId, false) : getStaticSpriteUrl(m.pokemonId));
}
