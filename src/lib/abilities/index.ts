// Habilidades passivas dos mascotes (vindas da Pokédex) adaptadas ao combate.
// Os dados vêm de data.generated.ts (gerado da planilha de balanceamento).
import { isUpdate1209Live } from "@/lib/update-2026-12-09";
import { ABILITIES, ABILITY_EFFECTS, SPECIES_ABILITIES } from "./data.generated";
import { TYPE_LABELS_PT } from "@/lib/mascot-data";
import { COMBAT_ROLE_STAT_CAP } from "@/lib/combat-roles";
import { getMegaStoneForMegaPokemon } from "@/lib/mega-evolution";

export type AbilityCategory = "Dano" | "Defesa" | "Reflexo" | "Controle" | "Suporte" | "Sobrevivência";
export const ABILITY_CATEGORIES: readonly AbilityCategory[] = ["Dano", "Defesa", "Reflexo", "Controle", "Suporte", "Sobrevivência"];

/** Quantas habilidades da mesma categoria ficam ligadas por time (as seguintes são desligadas). */
export const ABILITY_CATEGORY_LIMIT: Record<AbilityCategory, number> = {
  Dano: 2, Defesa: 2, Reflexo: 2, Controle: 2, Suporte: 2, "Sobrevivência": 1,
};
/** O 2º mascote da categoria usa a habilidade com este fator do efeito. */
export const ABILITY_REDUCED_FACTOR = 0.7;
/** Atributo em que o efeito chega ao máximo (mesmo cap das posturas). */
export const ABILITY_STAT_CAP = COMBAT_ROLE_STAT_CAP;

export type StatKey = "force" | "agility" | "charisma" | "instinct" | "vitality";
export type Stats = Partial<Record<StatKey, number>>;
const STAT_BY_LABEL: Record<string, StatKey> = {
  "Força": "force", "Agilidade": "agility", "Carisma": "charisma", "Instinto": "instinct", "Vitalidade": "vitality",
};
export const STAT_LABEL: Record<StatKey, string> = {
  force: "Força", agility: "Agilidade", charisma: "Carisma", instinct: "Instinto", vitality: "Vitalidade",
};
const TYPE_BY_LABEL: Record<string, string> = Object.fromEntries(
  Object.entries(TYPE_LABELS_PT).map(([key, label]) => [label, key]),
);

export type AbilityInfo = {
  slug: string;
  name: string;
  hasEffect: boolean;
  effectCode: string | null;
  effectName: string | null;
  category: AbilityCategory | null;
  trigger: string | null;
  /** Ativações por luta (0 = passivo, sem consumir). */
  activations: number;
  scale: StatKey | null;
  /** Efeito mínimo e máximo como fração (0.2 = 20%); null quando o efeito não é percentual. */
  min: number | null;
  max: number | null;
  param: string | null;
  template: string | null;
  /** O que a habilidade faz na Pokédex (resumo em português). */
  dex: string | null;
  /** Efeito extra próprio da habilidade, descrito em texto (ex.: não pode ser queimado). */
  extra: string | null;
};

const cache = new Map<string, AbilityInfo | null>();

export function getAbilityInfo(slug: string | null | undefined): AbilityInfo | null {
  const info = baseAbilityInfo(slug);
  if (!info || !isUpdate1209Live()) return info;
  // Revisões de 09/12/2026.
  if (info.slug === "regenerator") return { ...info, activations: 2, min: 0.10, max: 0.25 };
  if (info.slug === "multitype") return { ...info, extra: "Golpes super efetivos causam +10% de dano, mas os super efetivos recebidos causam +5% a mais." };
  return info;
}

function baseAbilityInfo(slug: string | null | undefined): AbilityInfo | null {
  if (!slug) return null;
  if (cache.has(slug)) return cache.get(slug)!;
  const def = ABILITIES[slug];
  let info: AbilityInfo | null = null;
  if (def) {
    const eff = def.effect ? ABILITY_EFFECTS[def.effect] : null;
    const o = def.o ?? {};
    const min = eff ? (o.min ?? eff.min) : null;
    const max = eff ? (o.max ?? eff.max) : null;
    info = {
      slug,
      name: def.name,
      hasEffect: Boolean(eff),
      effectCode: def.effect ?? null,
      effectName: eff?.name ?? null,
      category: (eff?.category as AbilityCategory | undefined) ?? null,
      trigger: eff?.trigger ?? null,
      activations: eff ? (o.activations ?? eff.activations) : 0,
      scale: (o.scale ?? eff?.scale) ? (STAT_BY_LABEL[(o.scale ?? eff?.scale)!] ?? null) : null,
      min: min == null ? null : min / 100,
      max: max == null ? null : max / 100,
      param: def.param ?? null,
      template: eff?.text ?? null,
      dex: def.dex ?? null,
      extra: def.x ?? null,
    };
  }
  cache.set(slug, info);
  return info;
}

/** Tipos (em inglês, como o motor usa) citados no parâmetro da habilidade. */
export function abilityTypes(info: AbilityInfo): string[] {
  if (!info.param) return [];
  return Object.entries(TYPE_BY_LABEL).filter(([label]) => info.param!.includes(label)).map(([, key]) => key);
}

/** Atributo debuffável citado no parâmetro (Intimidate -> force etc.). */
export function abilityDebuffStat(info: AbilityInfo): "force" | "agility" | "instinct" | "vitality" | null {
  const key = info.param ? STAT_BY_LABEL[info.param] : undefined;
  return key && key !== "charisma" ? key : null;
}

/** Valor do efeito (fração) para os atributos do mascote, com o fator de redução do time. */
export function abilityValue(info: AbilityInfo, stats: Stats, factor = 1): number {
  if (info.min == null || info.max == null) return 0;
  const stat = info.scale ? (stats[info.scale] ?? 0) : 0;
  const ratio = Math.min(1, Math.max(0, stat) / ABILITY_STAT_CAP);
  return (info.min + (info.max - info.min) * ratio) * factor;
}

const pct = (v: number) => `${String(Math.round(v * 1000) / 10).replace(".", ",")}%`;

/** Substitui TODOS os marcadores (um efeito pode citar mais de um valor, como o Aquecimento). */
function fill(template: string, rng: { em: string; ate: string; de: string } | null, info: AbilityInfo) {
  let text = template;
  if (rng) {
    // Concordância: "em 4% a 12%", "até 12%" e "de 4% a 12%" conforme a frase.
    text = text.replace(/em \{rng\}/g, `em ${rng.em}`).replace(/até \{rng\}/g, `até ${rng.ate}`).replace(/\{rng\}/g, rng.de);
  }
  // Parâmetro "Atributo|Tipo": {S} = atributo e {T} = tipo.
  const [first, second] = (info.param ?? "").split("|");
  return text.replace(/\{T\}/g, second ?? first ?? "").replace(/\{S\}/g, first ?? "");
}

/** Descrição em português com o intervalo do efeito. */
export function describeAbility(info: AbilityInfo): string {
  if (!info.hasEffect || !info.template) return "Sem efeito em combate nesta versão.";
  return withExtra(describeBase({ ...info, template: info.template }), info);
}

const withExtra = (text: string, info: AbilityInfo) => (info.extra ? `${text} ${info.extra}` : text);

function describeBase(info: AbilityInfo & { template: string }): string {
  const rng = info.min != null && info.max != null
    ? { em: `${pct(info.min)} a ${pct(info.max)}`, ate: pct(info.max), de: `de ${pct(info.min)} a ${pct(info.max)}` }
    : null;
  return fill(info.template, rng, info);
}

/** Descrição com o valor atual dos atributos do mascote. */
export function describeAbilityAt(info: AbilityInfo, stats: Stats, factor = 1): string {
  if (!info.hasEffect || !info.template) return describeAbility(info);
  if (info.min == null || info.max == null) return describeAbility(info);
  const v = pct(abilityValue(info, stats, factor));
  return withExtra(fill(info.template, { em: v, ate: v, de: v }, info), info);
}

// ── Mascotes e espécies ───────────────────────────────────────────────────────

export type SpeciesAbilities = { normal: string[]; hidden: string | null };

function baseSpeciesId(pokemonId: number) {
  if (pokemonId >= 201001 && pokemonId < 201100) return 201; // Unown
  if (pokemonId >= 666001 && pokemonId < 666100) return 666; // Vivillon
  return pokemonId;
}

export function getSpeciesAbilities(pokemonId: number): SpeciesAbilities {
  let entry = SPECIES_ABILITIES[pokemonId] ?? SPECIES_ABILITIES[baseSpeciesId(pokemonId)];
  // Mega sem habilidade própria usa a da forma anterior à mega.
  if (!entry || (entry[0].length === 0 && !entry[1])) {
    const stone = getMegaStoneForMegaPokemon(pokemonId);
    if (stone) entry = SPECIES_ABILITIES[stone.compatiblePokemonId];
  }
  return entry ? { normal: entry[0], hidden: entry[1] } : { normal: [], hidden: null };
}

export type AbilityMode = "REAL" | "CUSTOM";

/** Habilidades que o mascote pode usar agora (a oculta só com o TM no modo Padrão). */
export function availableAbilities(pokemonId: number, hiddenUnlocked: boolean, mode: AbilityMode = "REAL"): string[] {
  const sp = getSpeciesAbilities(pokemonId);
  const list = [...sp.normal];
  if (sp.hidden && (mode === "CUSTOM" || hiddenUnlocked) && !list.includes(sp.hidden)) list.push(sp.hidden);
  return list;
}

/** Habilidade em uso: a escolhida (se disponível) ou a primeira com efeito em combate. */
export function resolveAbilitySlug(args: {
  pokemonId: number; choice?: string | null; hiddenUnlocked?: boolean; mode?: AbilityMode;
}): string | null {
  const list = availableAbilities(args.pokemonId, Boolean(args.hiddenUnlocked), args.mode ?? "REAL");
  if (args.choice && list.includes(args.choice)) return args.choice;
  return list.find((slug) => getAbilityInfo(slug)?.hasEffect) ?? list[0] ?? null;
}

// ── Limite por categoria no time ──────────────────────────────────────────────

export type AbilitySlotState = "ACTIVE" | "REDUCED" | "OFF" | "NONE";
export type AbilitySlot = { state: AbilitySlotState; factor: number; reason: string | null };

/**
 * Índices na ordem de prioridade das habilidades. `order` = ids do mais ao menos prioritário
 * (independe da posição do mascote no time); quem não está nela vem depois, na ordem dos slots.
 */
export function abilityPriorityIndices(ids: string[], order?: ReadonlyArray<string> | null): number[] {
  const rank = new Map((order ?? []).map((id, i) => [id, i]));
  return ids.map((_, i) => i).sort((a, b) => (rank.get(ids[a]) ?? Infinity) - (rank.get(ids[b]) ?? Infinity) || a - b);
}

/**
 * Estado de cada habilidade no time em campo. A contagem por categoria segue `priority`
 * (índices, do mais prioritário ao menos; padrão = ordem dos slots): dentro do limite vale 100%;
 * o 2º usa o efeito reduzido; o excedente fica desligado. O resultado vem na ordem original.
 */
export function evaluateTeamAbilities(slugs: Array<string | null>, priority?: number[]): AbilitySlot[] {
  const seen: Record<string, number> = {};
  const out: AbilitySlot[] = new Array(slugs.length);
  for (const i of priority ?? slugs.map((_, k) => k)) {
    const info = getAbilityInfo(slugs[i]);
    if (!info || !info.hasEffect || !info.category) { out[i] = { state: "NONE", factor: 0, reason: null }; continue; }
    const index = (seen[info.category] = (seen[info.category] ?? 0) + 1);
    const limit = ABILITY_CATEGORY_LIMIT[info.category];
    if (index > limit) {
      out[i] = { state: "OFF", factor: 0, reason: `Limite de ${limit} habilidade${limit > 1 ? "s" : ""} de ${info.category} no time` };
    } else if (index === 2) {
      out[i] = { state: "REDUCED", factor: ABILITY_REDUCED_FACTOR, reason: `2º de ${info.category} no time: efeito em ${Math.round(ABILITY_REDUCED_FACTOR * 100)}%` };
    } else {
      out[i] = { state: "ACTIVE", factor: 1, reason: null };
    }
  }
  return out;
}

/** Itens na ordem de prioridade de habilidade (`order` = ids); quem não está nela segue na ordem original. */
export function sortByAbilityOrder<T extends { id: string }>(items: T[], order?: ReadonlyArray<string> | null): T[] {
  return abilityPriorityIndices(items.map((i) => i.id), order).map((i) => items[i]);
}
