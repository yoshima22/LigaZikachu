import "server-only";
// Dados do criador em app_settings: `trainer:<playerId>` (personagem), `trainer-owned:<playerId>` (peças adquiridas)
// e `trainer-rules` (o que está bloqueado para todos).
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeRules, onlyAllowed, validKeys, type Access, type Rules } from "./access";
import { normalizeTrainer, type Trainer } from "./trainer";

const RULES = "trainer-rules";
const trainerKey = (playerId: string) => `trainer:${playerId}`;
const ownedKey = (playerId: string) => `trainer-owned:${playerId}`;

export type TrainerState = { trainer: Trainer | null; rules: Rules; owned: string[] };

export async function loadTrainerState(playerId: string | null): Promise<TrainerState> {
  const keys = playerId ? [RULES, trainerKey(playerId), ownedKey(playerId)] : [RULES];
  const rows = await prisma.appSetting.findMany({ where: { key: { in: keys } }, select: { key: true, value: true } });
  const get = (key: string) => rows.find((row) => row.key === key)?.value;
  const rules = normalizeRules(get(RULES));
  const owned = playerId ? validKeys(get(ownedKey(playerId))) : [];
  const saved = playerId ? get(trainerKey(playerId)) : undefined;
  return { trainer: saved ? onlyAllowed(normalizeTrainer(saved), rules, new Set(owned)) : null, rules, owned };
}

/** Personagens de vários jogadores numa consulta só. Quem não montou o seu fica de fora. */
export async function loadTrainers(playerIds: string[]): Promise<Record<string, Trainer>> {
  if (!playerIds.length) return {};
  const keys = [RULES, ...playerIds.flatMap((id) => [trainerKey(id), ownedKey(id)])];
  const rows = await prisma.appSetting.findMany({ where: { key: { in: keys } }, select: { key: true, value: true } });
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const rules = normalizeRules(values.get(RULES));
  return Object.fromEntries(playerIds.flatMap((id) => {
    const saved = values.get(trainerKey(id));
    return saved ? [[id, onlyAllowed(normalizeTrainer(saved), rules, new Set(validKeys(values.get(ownedKey(id)))))]] : [];
  }));
}

/** Só grava peças que existem e que o jogador pode usar. Devolve null se alguma estiver bloqueada para ele. */
export async function saveTrainer(playerId: string, value: unknown): Promise<Trainer | null> {
  const trainer = normalizeTrainer(value);
  const { rules, owned } = await loadTrainerState(playerId);
  if (JSON.stringify(onlyAllowed(trainer, rules, new Set(owned))) !== JSON.stringify(trainer)) return null;
  const key = trainerKey(playerId);
  await prisma.appSetting.upsert({ where: { key }, create: { key, value: trainer }, update: { value: trainer } });
  return trainer;
}

/** Lê, altera e grava uma chave sem perder mudanças feitas ao mesmo tempo. */
async function change<T extends Prisma.InputJsonValue>(key: string, update: (value: unknown) => T): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    const value = update((await tx.appSetting.findUnique({ where: { key }, select: { value: true } }))?.value);
    await tx.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
    return value;
  });
}

export function setAccess(pieces: string[], access: Access): Promise<Rules> {
  return change(RULES, (value) => {
    const rules = normalizeRules(value);
    for (const key of validKeys(pieces)) if (access === "free") delete rules[key]; else rules[key] = access;
    return rules;
  });
}

/** Entrega ou retira peças de um jogador. É o ponto que a futura loja de roupas deve chamar. */
export function setOwned(playerId: string, pieces: string[], owns: boolean): Promise<string[]> {
  return change(ownedKey(playerId), (value) => {
    const owned = new Set(validKeys(value));
    for (const key of validKeys(pieces)) if (owns) owned.add(key); else owned.delete(key);
    return [...owned];
  });
}
