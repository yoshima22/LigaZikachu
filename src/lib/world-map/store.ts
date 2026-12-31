import "server-only";
// Progresso e conteúdo do World Mode no banco. Tudo que muda um progresso passa por aqui, com trava por jogador e modo.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resolveAbilitySlug } from "@/lib/abilities";
import { getPokemonName, getSpriteUrl, mascotTypes } from "@/lib/mascot-data";
import { eggTypeLabel } from "@/lib/redeem-codes";
import { ROLES } from "./battle";
import { GYMS, ITEMS, KEYS, MATERIALS, PLACES, STAMINA } from "./content";
import { applyContent, cleanValue, fieldOf, type Overrides, type Value } from "./edit";
import { Refused, newSave, readSave, type Mascot, type Save } from "./game";
import { NODES } from "./map";
import { play, poolOf, type Move, type Played, type VariantId } from "./play";
import { SAMPLES } from "./samples";

type Db = Prisma.TransactionClient;
const json = (value: unknown) => value as Prisma.InputJsonValue;
const lock = (tx: Db, key: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;

/** Mascotes do jogador, de todas as temporadas; o modo escolhido filtra. */
export async function loadMascots(playerId: string, ids?: string[], db: Db = prisma): Promise<Mascot[]> {
  if (ids && !ids.length) return [];
  const rows = await db.mascot.findMany({
    where: { playerId, bazarListed: false, ...(ids && { id: { in: ids } }) }, orderBy: [{ season: "desc" }, { level: "desc" }], take: 1000,
    select: { id: true, season: true, hatchedFromEggType: true, isShiny: true, arenaState: true, pokemonId: true, nickname: true, speciesNameOverride: true, primaryTypeOverride: true, secondaryTypeOverride: true, staticSpriteUrlOverride: true, abilityChoice: true, hiddenAbilityUnlocked: true, abilityTypeChoice: true, level: true, personality: true, preferredCombatRole: true, statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true },
  });
  return rows.map((row) => ({
    id: row.id, season: row.season, origin: row.hatchedFromEggType, originLabel: row.hatchedFromEggType ? eggTypeLabel(row.hatchedFromEggType) : "Origem sem registro, conta como Raro", shiny: row.isShiny, hurt: row.arenaState === "INJURED", pokemonId: row.pokemonId, name: row.nickname?.trim() || row.speciesNameOverride || getPokemonName(row.pokemonId), level: row.level, personality: row.personality, types: mascotTypes(row),
    role: ROLES.find((role) => role.id === row.preferredCombatRole)?.id ?? "ATTACKER", sprite: row.staticSpriteUrlOverride ?? getSpriteUrl(row.pokemonId),
    force: row.statForce, agility: row.statAgility, charisma: row.statCharisma, instinct: row.statInstinct, vitality: row.statVitality,
    ability: resolveAbilitySlug({ pokemonId: row.pokemonId, choice: row.abilityChoice, hiddenUnlocked: row.hiddenAbilityUnlocked }), abilityType: row.abilityTypeChoice,
  }));
}

// ---------- progresso
export type Loaded = { save: Save | null; offset: number; now: number };
export async function loadGame(playerId: string, variant: VariantId): Promise<Loaded> {
  const row = await prisma.worldMapSave.findUnique({ where: { playerId_variant: { playerId, variant } } }), offset = row?.clockOffset ?? 0, now = Date.now() + offset;
  return { save: row && readSave(row.save, now), offset, now };
}
/** Lê, muda e grava um progresso sem perder nada feito ao mesmo tempo. */
function change<T extends { save: Save }>(playerId: string, variant: VariantId, offset: number | null, run: (save: Save, now: number, tx: Db, found: boolean) => Promise<T>): Promise<T & Loaded> {
  return prisma.$transaction(async (tx) => {
    await lock(tx, `mundo:${playerId}:${variant}`);
    const where = { playerId_variant: { playerId, variant } }, row = await tx.worldMapSave.findUnique({ where }), clock = offset ?? row?.clockOffset ?? 0, now = Date.now() + clock;
    const result = await run(row ? readSave(row.save, now) : newSave(now), now, tx, row !== null), data = { save: json(result.save), clockOffset: clock };
    await tx.worldMapSave.upsert({ where, create: { playerId, variant, ...data }, update: data });
    return { ...result, offset: clock, now };
  }, { timeout: 15_000 });
}
/** Uma jogada. `offset` é o relógio de teste do admin; quem abrir o modo ao público deve passar 0. */
export async function playMove(playerId: string, variant: VariantId, move: Move, offset: number): Promise<Played & Loaded> {
  await loadContent();
  return change(playerId, variant, offset, async (save, now, tx) => {
    // Só a busca precisa de todos os mascotes; o resto usa os já capturados e o que está na frente.
    const mascots = move.type === "track" ? poolOf(await loadMascots(playerId, undefined, tx), variant)
      : [...(await loadMascots(playerId, [...save.caught, ...(save.wild ? [save.wild.id] : [])].filter((id) => !id.startsWith("sample-")), tx)), ...SAMPLES];
    const outcome = play(save, move, { now, mascots });
    // Derrotado numa tentativa de captura: fica ferido na conta. Só vale para mascote livre do próprio jogador.
    if (outcome.defeated && !outcome.defeated.sample) await tx.mascot.updateMany({ where: { id: outcome.defeated.id, playerId, arenaState: "FREE", bazarListed: false }, data: { arenaState: "INJURED", injuredAt: new Date(), restingUntil: null, isEquipped: false } });
    return outcome;
  });
}
/** Ferramentas de teste e a importação do progresso que estava no navegador. Só para admin: aceita o progresso como veio. */
export const replaceGame = (playerId: string, variant: VariantId, value: unknown, offset: number, onlyIfNew = false) =>
  change(playerId, variant, offset, async (save, now, _tx, found) => ({ save: onlyIfNew && found ? save : readSave(value, now) }));

// ---------- painel: jogadores
export const SAVE_LOG = "world_map_save", CONTENT_LOG = "world_map_content";
export async function listGames(search: string) {
  const rows = await prisma.worldMapSave.findMany({ where: search ? { player: { displayName: { contains: search, mode: "insensitive" } } } : {}, orderBy: { updatedAt: "desc" }, take: 100, include: { player: { select: { displayName: true } } } });
  return rows.map((row) => { const save = readSave(row.save, Date.now()); return { playerId: row.playerId, variant: row.variant as VariantId, name: row.player.displayName, updatedAt: row.updatedAt.getTime(), at: save.at, coins: save.coins, badges: save.badges.length, travelling: save.trip !== null }; });
}
/** O que o admin pode mudar num progresso. `stamina: true` enche. */
export type Patch = Partial<Pick<Save, "at" | "coins" | "badges" | "keys" | "bag" | "chest" | "mats">> & { stamina?: true };
export const PATCH_KEYS = ["at", "coins", "badges", "keys", "bag", "chest", "mats"] as const;
const amounts = (value: unknown, known: object) => value !== null && typeof value === "object" && !Array.isArray(value) && Object.entries(value).every(([id, n]) => Object.hasOwn(known, id) && Number.isInteger(n) && n > 0 && n <= 999);
const VALID: Record<(typeof PATCH_KEYS)[number], (value: unknown) => boolean> = {
  at: (value) => typeof value === "string" && NODES.has(value), coins: (value) => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 1_000_000,
  badges: (value) => Array.isArray(value) && new Set(value).size === value.length && value.every((id) => GYMS.some((gym) => gym.id === id)), keys: (value) => Array.isArray(value) && new Set(value).size === value.length && value.every((id) => typeof id === "string" && Object.hasOwn(KEYS, id)),
  bag: (value) => amounts(value, ITEMS), chest: (value) => amounts(value, ITEMS), mats: (value) => amounts(value, MATERIALS),
};
const same = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const sorted = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)) : value);
/** Muda o progresso de um jogador e anota no histórico. `before` é o que o admin via: se o jogador mexeu nisso no meio tempo, recusa. */
export function editGame(actorId: string, playerId: string, variant: VariantId, before: Patch, patch: Patch) {
  return change(playerId, variant, null, async (save, now, tx, found) => {
    if (!found) throw new Refused("Este jogador ainda não começou neste modo.");
    const changed = PATCH_KEYS.filter((key) => patch[key] !== undefined);
    if (!changed.length && !patch.stamina) throw new Refused("Nada mudou.");
    for (const key of changed) {
      if (!VALID[key](patch[key])) throw new Refused("Há um valor inválido.");
      if (!same(before[key], save[key])) throw new Refused("O jogador mexeu nisto enquanto você editava. Recarregue a página e tente de novo.");
    }
    const next: Save = { ...save, ...Object.fromEntries(changed.map((key) => [key, patch[key]])) };
    if (patch.at) Object.assign(next, { trip: null, wild: null, lastCenter: PLACES[patch.at]?.center ? patch.at : save.lastCenter, visited: [...new Set([...save.visited, patch.at])] });
    if (patch.stamina) next.stamina = { value: STAMINA.max, at: now };
    const pick = (from: Save) => json({ ...Object.fromEntries(changed.map((key) => [key, from[key]])), ...(patch.stamina && { stamina: Math.floor(from.stamina.value) }) });
    await tx.auditLog.create({ data: { actorUserId: actorId, entityType: SAVE_LOG, entityId: `${playerId}:${variant}`, action: "world_map.save_edited", before: pick(save), after: pick(next) } });
    return { save: next };
  });
}

// ---------- painel: conteúdo
const CONTENT = "mundo-conteudo";
/** Lê as mudanças do admin e já as põe em vigor neste processo. */
export async function loadContent(): Promise<Overrides> {
  const overrides = ((await prisma.appSetting.findUnique({ where: { key: CONTENT }, select: { value: true } }))?.value ?? {}) as Overrides;
  applyContent(overrides);
  return overrides;
}
/** Grava as mudanças. `null` volta ao original. */
export async function editContent(actorId: string, changes: Record<string, Value | null>): Promise<Overrides> {
  const list = Object.entries(changes).map(([key, value]) => {
    const field = fieldOf(key), clean = field && value !== null ? cleanValue(field, value) : null;
    if (!field || (value !== null && clean === null)) throw new Refused(field ? `Valor inválido em “${field.label}”.` : "Campo desconhecido.");
    return { key, field, value: clean !== null && same(clean, field.original) ? null : clean };
  });
  if (!list.length) throw new Refused("Nada mudou.");
  return prisma.$transaction(async (tx) => {
    await lock(tx, CONTENT);
    const old = ((await tx.appSetting.findUnique({ where: { key: CONTENT }, select: { value: true } }))?.value ?? {}) as Overrides, next = { ...old };
    for (const { key, value } of list) if (value === null) delete next[key]; else next[key] = value;
    const real = list.filter(({ key, field }) => !same(old[key] ?? field.original, next[key] ?? field.original));
    await tx.appSetting.upsert({ where: { key: CONTENT }, create: { key: CONTENT, value: json(next) }, update: { value: json(next) } });
    if (real.length) await tx.auditLog.createMany({ data: real.map(({ key, field }) => ({ actorUserId: actorId, entityType: CONTENT_LOG, entityId: key, action: key in next ? "world_map.content_edited" : "world_map.content_restored", before: json(old[key] ?? field.original), after: json(next[key] ?? field.original) })) });
    return next;
  });
}
export async function loadHistory() {
  const rows = await prisma.auditLog.findMany({ where: { entityType: { in: [SAVE_LOG, CONTENT_LOG] } }, orderBy: { createdAt: "desc" }, take: 100, include: { actor: { select: { name: true, player: { select: { displayName: true } } } } } });
  const players = await prisma.player.findMany({ where: { id: { in: rows.filter((row) => row.entityType === SAVE_LOG).map((row) => row.entityId.split(":")[0]) } }, select: { id: true, displayName: true } });
  return rows.map((row) => {
    const [playerId, variant] = row.entityId.split(":"), content = row.entityType === CONTENT_LOG, field = content ? fieldOf(row.entityId) : undefined;
    return { id: row.id, when: row.createdAt.getTime(), who: row.actor?.player?.displayName ?? row.actor?.name ?? "Conta apagada", content, variant: content ? null : variant, what: content ? (field ? `${field.group}: ${field.label}` : row.entityId) : players.find((player) => player.id === playerId)?.displayName ?? "Jogador apagado", before: row.before, after: row.after };
  });
}
