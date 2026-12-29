// O que é grátis, bloqueado ou escondido no criador, e o que cada jogador já adquiriu. Só regras puras.
import { DEFAULT_TRAINER, SLOTS, stylesOf, type Slot, type Trainer } from "./trainer";

export type Access = "free" | "locked" | "hidden"; // locked = aparece com cadeado; hidden = nem aparece. Os dois exigem adquirir.
export type Rules = Record<string, "locked" | "hidden">; // chave da peça; sem regra = grátis

export const pieceKey = (slot: Slot, style: string) => `${slot}:${style}`;
/** Corpo e olhos normais são o mínimo para existir um personagem: nunca bloqueiam. */
export const canLock = (slot: Slot, style: string) => slot !== "base" && !(slot === "eyes" && style === "eyes");
const LOCKABLE = new Set(SLOTS.flatMap((slot) => stylesOf(slot).filter((style) => canLock(slot, style)).map((style) => pieceKey(slot, style))));

export const validKeys = (value: unknown): string[] => [...new Set(Array.isArray(value) ? value.filter((key): key is string => LOCKABLE.has(key)) : [])];
export function normalizeRules(value: unknown): Rules {
  const input = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(input).filter(([key, rule]) => LOCKABLE.has(key) && (rule === "locked" || rule === "hidden"))) as Rules;
}

export const accessOf = (rules: Rules, slot: Slot, style: string): Access => rules[pieceKey(slot, style)] ?? "free";
export const canUse = (rules: Rules, owned: ReadonlySet<string>, slot: Slot, style: string) => accessOf(rules, slot, style) === "free" || owned.has(pieceKey(slot, style));
export const canSee = (rules: Rules, owned: ReadonlySet<string>, slot: Slot, style: string) => accessOf(rules, slot, style) !== "hidden" || owned.has(pieceKey(slot, style));

/** Tira do personagem o que o jogador não pode usar. */
export function onlyAllowed(trainer: Trainer, rules: Rules, owned: ReadonlySet<string>): Trainer {
  return Object.fromEntries(SLOTS.map((slot) => {
    const pick = trainer[slot];
    return [slot, pick && !canUse(rules, owned, slot, pick.style) ? DEFAULT_TRAINER[slot] : pick];
  })) as Trainer;
}
