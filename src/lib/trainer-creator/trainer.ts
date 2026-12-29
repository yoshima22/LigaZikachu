import rawCatalog from "./catalog.json";
import palette from "./palette.json";

export type View = "w" | "r" | "k"; // andando, correndo, bicicleta
export const SLOTS = ["base", "eyes", "hair", "face", "hat", "top", "bottom", "bag"] as const;
export type Slot = (typeof SLOTS)[number];
export type Pick = { style: string; color: string };
export type Trainer = Record<Slot, Pick | null>;
export type Layer = { url: string; recolor?: Record<string, string> };

// items: poses com arte de cada cor original. tint: tons (0 sombra, 1 luz) que mudam ao recolorir.
const catalog = rawCatalog as unknown as {
  items: Record<string, Record<string, Record<string, string>>>;
  tint: Record<string, Record<string, Record<string, Record<string, number>>>>;
  info: Record<string, Record<string, [label: string | null, group: "m" | "f" | "u"]>>; // u = serve para os dois grupos
};
// "eyes" é o olho que já vem no corpo; os outros formatos são uma camada por cima.
const items: typeof catalog.items = { ...catalog.items, eyes: { eyes: {}, ...catalog.items.eyes } };
const ramps = palette as unknown as { cloth: Record<string, string[]>; hair: Record<string, string[]>; skin: Record<string, string[]>; eyes: Record<string, string> };

// Cores originais sem equivalente exato na nossa paleta (só usadas onde o pacote não tem a pose).
const SAME_AS: Record<string, string> = { aqua: "teal", cyan: "teal", dark: "navy", light: "white", gold: "yellow", silver: "grey" };

export type Group = "m" | "f";
export const ownLabel = (slot: Slot, style: string) => catalog.info[slot]?.[style]?.[0] ?? null;
export const hasGroups = (slot: Slot) => slot in catalog.info;
export const inGroup = (slot: Slot, style: string, group: Group | null) => !group || !hasGroups(slot) || [group, "u"].includes(catalog.info[slot][style]?.[1]);
export const isRequired = (slot: Slot) => slot === "base" || slot === "eyes";
export const stylesOf = (slot: Slot) => (slot === "base" ? ["m", "f"] : Object.keys(items[slot]));
/** Peças do grupo, com as exclusivas dele antes das que servem para os dois. */
export function stylesIn(slot: Slot, group: Group | null): string[] {
  const list = stylesOf(slot).filter((style) => inGroup(slot, style, group));
  if (!group || !hasGroups(slot)) return list;
  const shared = (style: string) => Number(catalog.info[slot][style][1] === "u");
  return list.sort((a, b) => shared(a) - shared(b));
}
export function colorsOf(slot: Slot, style: string): string[] {
  if (slot === "base") return Object.keys(ramps.skin);
  if (slot === "eyes") return Object.keys(ramps.eyes);
  const extra = catalog.tint[slot]?.[style] ? Object.keys(slot === "hair" ? ramps.hair : ramps.cloth) : [];
  return [...new Set([...Object.keys(items[slot][style] ?? {}), ...extra])];
}

const spriteUrl = (view: View, slot: Slot, style: string, color: string) => `/personagem/${view}/${slot}-${style}-${color}.png`;

function mix(ramp: string[], t: number): string {
  const [from, to, k] = t < 0.5 ? [ramp[0], ramp[1], t * 2] : [ramp[1], ramp[2], t * 2 - 1];
  return "#" + [1, 3, 5].map((i) => {
    const a = parseInt(from.slice(i, i + 2), 16), b = parseInt(to.slice(i, i + 2), 16);
    return Math.round(a + (b - a) * k).toString(16).padStart(2, "0");
  }).join("");
}

function resolve(slot: Slot, { style, color }: Pick, view: View): { layer: Layer; exact: boolean } | null {
  const variants = items[slot][style] ?? {};
  if (variants[color]?.includes(view)) return { layer: { url: spriteUrl(view, slot, style, color) }, exact: true };
  const tints = catalog.tint[slot]?.[style] ?? {};
  const source = Object.keys(tints).find((c) => variants[c]?.includes(view)); // a primeira é a mais fiel para recolorir
  if (source) {
    const ramp = slot === "hair" ? ramps.hair[color] : ramps.cloth[color] ?? ramps.cloth[SAME_AS[color]];
    const recolor = ramp && Object.fromEntries(Object.entries(tints[source]).map(([hex, t]) => [hex, mix(ramp, t)]));
    return { layer: { url: spriteUrl(view, slot, style, source), recolor }, exact: Boolean(ramp) };
  }
  const sibling = style.endsWith("-f") ? null : resolve(slot, { style: `${style}-f`, color }, view);
  return sibling && { ...sibling, exact: false };
}

const LAYERS: Slot[] = ["bottom", "top", "bag", "hair", "face", "hat"]; // de baixo para cima, sobre o corpo
// Itens grandes das costas passam na frente do cabelo (o gerador já recorta a parte escondida de frente).
const OVER_HAIR = new Set(["angel-wings", "dragon-wings", "fairy-wings", "shell", "ball-pack", "sword", "guitar", "fox-tail", "jetpack"]);
const OVER_HAIR_LAYERS: Slot[] = ["bottom", "top", "hair", "bag", "face", "hat"];

/** Camadas na ordem de desenho. `substituted` = alguma peça não tem arte nessa pose e virou a mais parecida. */
export function layersFor(trainer: Trainer, view: View): { layers: Layer[]; substituted: boolean } {
  const base = trainer.base ?? DEFAULT_TRAINER.base!;
  const [shadow, mid, light] = ramps.skin[base.color];
  const recolor = { "#6a4141": shadow, "#b17d5f": mid, "#e5ab84": light, "#3b5c40": ramps.eyes[trainer.eyes?.color ?? "brown"] };
  const layers: Layer[] = [{ url: spriteUrl(view, "base", base.style, "medium"), recolor }];
  if (trainer.eyes && trainer.eyes.style !== "eyes") layers.push({ url: spriteUrl(view, "eyes", trainer.eyes.style, "green"), recolor });
  let substituted = false;
  for (const slot of OVER_HAIR.has(trainer.bag?.style ?? "") ? OVER_HAIR_LAYERS : LAYERS) {
    const pick = trainer[slot];
    if (!pick) continue;
    const found = resolve(slot, pick, view);
    if (!found?.exact) substituted = true;
    if (found) layers.push(found.layer);
  }
  return { layers, substituted };
}

// Só o corpo: sem cabelo, roupa ou acessório.
export const DEFAULT_TRAINER: Trainer = {
  base: { style: "m", color: "light" }, eyes: { style: "eyes", color: "brown" },
  hair: null, face: null, hat: null, top: null, bottom: null, bag: null,
};

/** Aceita qualquer JSON salvo e devolve só peças e cores que existem. */
export function normalizeTrainer(value: unknown): Trainer {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const out = {} as Trainer;
  for (const slot of SLOTS) {
    const pick = input[slot] as Partial<Pick> | null | undefined;
    const fallback = DEFAULT_TRAINER[slot];
    const style = typeof pick?.style === "string" && Object.hasOwn(items[slot], pick.style) ? pick.style : fallback?.style;
    if (!style) { out[slot] = null; continue; }
    const colors = colorsOf(slot, style);
    out[slot] = { style, color: colors.includes(String(pick?.color)) ? String(pick?.color) : fallback?.color ?? colors[0] };
  }
  return out;
}

export function randomTrainer(random: () => number = Math.random, allowed: (slot: Slot, style: string) => boolean = () => true): Trainer {
  const one = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
  const chance: Partial<Record<Slot, number>> = { face: 0.25, hat: 0.5, bag: 0.5 };
  const out = {} as Trainer;
  for (const slot of SLOTS) {
    const styles = stylesOf(slot).filter((s) => allowed(slot, s));
    if (!styles.length) { out[slot] = null; continue; }
    const style = one(styles);
    // Peles de fantasia (as 4 últimas) só saem quando escolhidas de propósito.
    const colors = slot === "base" ? colorsOf(slot, style).slice(0, -4) : colorsOf(slot, style);
    out[slot] = random() < (chance[slot] ?? 1) ? { style, color: one(colors) } : null;
  }
  return out;
}

/** Cor representativa para o botão da paleta. */
export function swatch(slot: Slot, color: string): string | undefined {
  if (slot === "eyes") return ramps.eyes[color];
  if (slot === "base") return ramps.skin[color]?.[2];
  return (slot === "hair" ? ramps.hair : ramps.cloth)[color]?.[1];
}
