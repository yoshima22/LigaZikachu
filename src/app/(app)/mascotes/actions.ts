"use server";

import { playerSeasonFilter } from "@/lib/season-mode-server";
import { claimEvolutions, type SeenEvolution } from "@/lib/evolution-seen";
import { revalidatePath, revalidateTag } from "next/cache";
import { getSessionUser, requireAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getMegaStoneByType, getMegaStoneForMegaPokemon, isMegaStoneType, MEGA_STAT_BONUS } from "@/lib/mega-evolution";
import { availableAbilities, getAbilityInfo, resolveAbilitySlug } from "@/lib/abilities";
import { getPokedexLink } from "@/lib/pokedex-link";
import { canLearnAbilityTm, readAbilityTmKey } from "@/lib/abilities/tm";
import { getSessionPlayer } from "@/lib/session";
import {
  startIncubation, hatchEgg, equipMascot, unequipMascot,
  interactWithMascot, startExpedition, claimExpedition, recalculateMood,
  skipExpedition, cancelExpedition, addExp, battleMascots, formFriendship, triggerSocialEvents,
  applyLuckyEgg, applyWeaknessPolicy, applyPicnicBasket, applyVacationTicket,
  claimVacation, applyXpShare, removeXpShare, mascotHasXpShare, applyRainbowFeather,
  rollEggChoicesForPlayer, getEggRollContext, getOwnedBaseCounts, getDisabledEggPokemonIds, isFeedInteraction } from "@/lib/mascot";
import { cleanupExpiredArenaResting, healMascotSus } from "@/lib/arena-z";
import { NEUTRALIZATION_ZONE_HOURS, NEUTRALIZATION_ZONE_TYPE, brtDayKey, formatProtectionLeft, isNeutralized } from "@/lib/arena-neutralization";
import { clearRunawayWarningIfRecovered, defaultBondOptions } from "@/lib/mascot-bonds";
import type { InteractionType, ExpeditionDuration } from "@/lib/mascot";
import { getEggPityProgress } from "@/lib/egg-pity";
import type { ExpeditionMode } from "@/lib/mascot-data";
import { EGG_SHINY_CHANCE, PERSONALITIES, feedBaseExp, getMascotRarity, getMascotStatusGrowthMultiplier, getPokemonIdsByRarity, getPokemonName, getPokemonTypes, getSpriteUrl, PERSONALITY_LABEL, POKEMON_ELEMENT } from "@/lib/mascot-data";
import {
  eggDuplicateWeight,
  eligibleFormVariants,
  getEggCategoryWeightsForGeneration,
  getEggCandidatesForGeneration,
  type EggRollCategory,
  type EggPokemonTier,
} from "@/lib/mascot-egg-pools";
import { getActiveEggRarityBonusPct } from "@/lib/timed-game-bonuses";
import { normalizePerformanceTag } from "@/lib/mascot-performance";
import { COMBAT_ROLE_VALUES } from "@/lib/combat-roles";
import { activateTrainingJourney, cancelTrainingJourney } from "@/lib/training-journeys";
import { isTrainingStance } from "@/lib/training-journey-state";
import { publishLeagueTicker } from "@/lib/league-ticker";
import { ADMIN_LAB_RAINBOW_FEATHER_ID } from "@/lib/admin-lab-feather";
import { recordPlayerActivity } from "@/lib/player-activity";
import { bumpRecap } from "@/lib/player-recap";
import { trackGachaObjective } from "@/lib/gacha";
import { Prisma } from "@prisma/client";
import { after } from "next/server";
import { processMascotExpGrantBatch } from "@/lib/mascot-exp-grants";
import { sortMascotRoster, type MascotRosterSortMode } from "@/lib/mascot-roster-sort";

function revalidate(playerId?: string) {
  revalidatePath("/mascotes");
  revalidateTag("arena-active-teams");
  if (playerId) revalidateTag(`player-mascots-${playerId}`);
}

// Define o marcador pessoal de desempenho (FORTE/NEUTRO/RUIM/PESSIMO) de um mascote
export async function setMascotPerformanceTagAction(mascotId: string, tag: string): Promise<{ ok: boolean; error?: string; tag?: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Não autenticado." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { ok: false, error: "Perfil não encontrado." };
  const normalized = normalizePerformanceTag(tag);
  const res = await prisma.mascot.updateMany({
    where: { id: mascotId, playerId: player.id },
    data: { performanceTag: normalized },
  });
  if (res.count === 0) return { ok: false, error: "Mascote não encontrado." };
  revalidate(player.id);
  return { ok: true, tag: normalized };
}

// Postura de combate preferida do mascote (usada ao equipar em equipes).
// Passar "" (vazio) volta para "Auto" (recomendada pelo maior status).
export async function setMascotPreferredCombatRoleAction(mascotId: string, role: string): Promise<{ ok: boolean; error?: string; role?: string | null }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Não autenticado." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { ok: false, error: "Perfil não encontrado." };
  const trimmed = (role ?? "").trim().toUpperCase();
  const normalized = COMBAT_ROLE_VALUES.includes(trimmed as (typeof COMBAT_ROLE_VALUES)[number]) ? trimmed : null;
  if (normalized && isTrainingStance(normalized)) {
    const unlocked = await prisma.mascotStanceUnlock.findFirst({ where: { mascotId, stanceKey: normalized } });
    if (!unlocked) return { ok: false, error: "Esta postura ainda está bloqueada para este mascote. Conclua a Jornada de Postura." };
  }
  const res = await prisma.mascot.updateMany({
    where: { id: mascotId, playerId: player.id },
    data: { preferredCombatRole: normalized },
  });
  if (res.count === 0) return { ok: false, error: "Mascote não encontrado." };
  revalidate(player.id);
  return { ok: true, role: normalized };
}

/** Consome o Marco após confirmação explícita e inicia (ou substitui) a jornada. */
export async function activateMascotTrainingJourneyAction(mascotId: string, itemId: string, replaceActive = false) {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Não autenticado." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { ok: false, error: "Perfil não encontrado." };
  try {
    const result = await prisma.$transaction((tx) => activateTrainingJourney(tx, { playerId: player.id, mascotId, itemId, replaceActive }));
    if (result.needsReplacementConfirmation) return { ok: false, needsReplacementConfirmation: true, error: "Este mascote já possui uma jornada ativa. Ativar outro Marco consumirá o novo item e apagará o progresso atual." };
    revalidate(player.id);
    return { ok: true, journeyId: result.journey.id };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    const messages: Record<string, string> = {
      MASCOT_NOT_FOUND: "Mascote não encontrado.", ITEM_MISMATCH: "Este item não é um Marco de Postura válido.", ITEM_UNAVAILABLE: "Você não possui um Marco negociável disponível.",
    };
    return { ok: false, error: messages[code] ?? "Não foi possível ativar a jornada." };
  }
}

export async function cancelMascotTrainingJourneyAction(mascotId: string) {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Não autenticado." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { ok: false, error: "Perfil não encontrado." };
  await prisma.$transaction((tx) => cancelTrainingJourney(tx, { playerId: player.id, mascotId }));
  revalidate(player.id);
  return { ok: true };
}

// Reordena a Equipe Favorita movendo um mascote para cima/baixo. O equipado é
// sempre exibido primeiro (não entra na troca manual).
export async function moveFavoriteAction(mascotId: string, direction: "up" | "down"): Promise<{ ok: boolean; error?: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Não autenticado." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { ok: false, error: "Perfil não encontrado." };

  // Favoritos não-equipados, na ordem atual (favoriteOrder, depois nível como desempate).
  const favorites = await prisma.mascot.findMany({
    where: { playerId: player.id, isFavorite: true, isEquipped: false, ...(await playerSeasonFilter(player.id)) },
    orderBy: [{ favoriteOrder: "asc" }, { level: "desc" }, { id: "asc" }],
    select: { id: true },
  });
  const index = favorites.findIndex((m) => m.id === mascotId);
  if (index < 0) return { ok: false, error: "Mascote não está nos favoritos." };
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= favorites.length) return { ok: true }; // já está na ponta

  // Reescreve a ordem inteira de forma estável, aplicando a troca.
  const reordered = [...favorites];
  [reordered[index], reordered[swapWith]] = [reordered[swapWith], reordered[index]];
  await prisma.$transaction(
    reordered.map((m, i) =>
      prisma.mascot.update({ where: { id: m.id }, data: { favoriteOrder: i } }),
    ),
  );
  revalidate(player.id);
  return { ok: true };
}

const BANK_MASCOT_PAGE_SIZE = 9;
const POKEMON_ID_POOL = Object.keys(POKEMON_ELEMENT).map(Number);
const EGG_GENERATION_TYPES = [
  "EGG_GEN1",
  "EGG_GEN2",
  "EGG_GEN3",
  "EGG_GEN4",
  "EGG_GEN5",
  "EGG_GEN6",
  "EGG_GEN7",
  "EGG_GEN8",
  "EGG_GEN9",
  "EGG_GEN6PLUS",
] as const;

function isEggGenerationType(value?: string | null): value is (typeof EGG_GENERATION_TYPES)[number] {
  return !!value && EGG_GENERATION_TYPES.includes(value as (typeof EGG_GENERATION_TYPES)[number]);
}

function getLabEggGeneration(origin?: string | null): string | null {
  const value = origin?.startsWith("LAB_REGION:")
    ? origin.slice("LAB_REGION:".length).split("|", 1)[0]
    : null;
  return isEggGenerationType(value) ? value : null;
}

function isRandomEggGeneration(origin?: string | null) {
  return origin?.startsWith("GEN_RANDOM:") || origin?.split("|").includes("GEN_RANDOM") || false;
}

function randomEggGeneration() {
  return `EGG_GEN${Math.floor(Math.random() * 9) + 1}`;
}

function normalizeEggGeneration(generationType: string | null) {
  if (generationType === "EGG_GEN6PLUS") {
    return `EGG_GEN${Math.floor(Math.random() * 4) + 6}`;
  }
  return generationType;
}

function isLabChoiceEgg(type: string, origin?: string | null) {
  return type === "LAB" || !!getLabEggGeneration(origin);
}

type HoneySocialOutcome =
  | { type: "NEW_FRIEND"; partnerName: string; message: string }
  | { type: "BONUS_EVENT"; partnerName: string; message: string }
  | null;

const HONEY_SOCIAL_EVENT_CHANCE = 0.40;

async function maybeTriggerHoneyFriendship(mascotId: string, playerId: string): Promise<HoneySocialOutcome> {
  // A felicidade máxima é garantida; amizade/evento social mantém a chance de 40%.
  if (Math.random() >= HONEY_SOCIAL_EVENT_CHANCE) return null;

  const relations = await prisma.mascotRelation.findMany({
    where: { mascotAId: mascotId, isActive: true },
    select: {
      mascotBId: true,
      type: true,
      mascotB: {
        select: {
          nickname: true,
          pokemonId: true,
          playerId: true,
          player: { select: { displayName: true } },
        },
      },
    },
    orderBy: { interactionCount: "desc" },
  });

  const friends = relations.filter((relation) => relation.type === "FRIEND");
  if (relations.length < 10) {
    const candidates = await prisma.mascot.findMany({
      where: {
        id: { notIn: [mascotId, ...relations.map((relation) => relation.mascotBId)] },
        playerId: { not: playerId },
        player: { user: { role: "PLAYER" } },
      },
      select: {
        id: true,
        nickname: true,
        pokemonId: true,
        player: { select: { displayName: true } },
      },
      orderBy: { lastInteractedAt: "desc" },
      take: 40,
    });
    const occupied = candidates.length ? await prisma.mascotRelation.groupBy({
      by: ["mascotAId"],
      where: { mascotAId: { in: candidates.map((candidate) => candidate.id) }, isActive: true },
      _count: { _all: true },
    }) : [];
    const occupiedByMascot = new Map(occupied.map((entry) => [entry.mascotAId, entry._count._all]));
    const availableCandidates = candidates.filter((candidate) => (occupiedByMascot.get(candidate.id) ?? 0) < 10);
    const candidate = availableCandidates[Math.floor(Math.random() * availableCandidates.length)];
    if (candidate) {
      await formFriendship(mascotId, candidate.id);
      const partnerName = candidate.nickname ?? getPokemonName(candidate.pokemonId);
      return {
        type: "NEW_FRIEND",
        partnerName,
        message: `A Bala de Mel aproximou ${partnerName} (${candidate.player.displayName}) e uma nova amizade nasceu!`,
      };
    }
  }

  const friend = friends[Math.floor(Math.random() * friends.length)];
  if (!friend) return null;
  const partnerName = friend.mascotB.nickname ?? getPokemonName(friend.mascotB.pokemonId);
  const mascot = await prisma.mascot.findUnique({
    where: { id: mascotId },
    select: { nickname: true, pokemonId: true, player: { select: { displayName: true } } },
  });
  if (!mascot) return null;
  const mascotName = mascot.nickname ?? getPokemonName(mascot.pokemonId);
  const giftType = Math.random() < 0.25 ? "SWEET" : "FOOD";
  const giftLabel = giftType === "SWEET" ? "1 Doce de Mascote" : "1 Comida de Mascote";
  const description = `${mascotName} (${mascot.player.displayName}) decidiu dividir a Bala de Mel com ${partnerName} (${friend.mascotB.player.displayName}).`;
  await prisma.$transaction([
    prisma.mascotRelation.update({
      where: { mascotAId_mascotBId: { mascotAId: mascotId, mascotBId: friend.mascotBId } },
      data: { interactionCount: { increment: 1 }, lastInteractionAt: new Date() },
    }),
    prisma.mascotRelation.updateMany({
      where: { mascotAId: friend.mascotBId, mascotBId: mascotId, type: "FRIEND" },
      data: { interactionCount: { increment: 1 }, lastInteractionAt: new Date() },
    }),
    prisma.mascotEvent.create({
      data: { mascotId, emoji: "🎁", description: `${partnerName} enviou ${giftLabel} de presente após dividir a Bala de Mel!` },
    }),
    prisma.mascotEvent.create({
      data: { mascotId: friend.mascotBId, emoji: "💚", description },
    }),
    prisma.mascotSocialEvent.create({
      data: {
        ownerId: playerId,
        mascotAId: mascotId,
        mascotBId: friend.mascotBId,
        eventType: "SHARE_SNACK",
        title: "Bala de Mel entre amigos",
        description,
        optionsJson: defaultBondOptions("SHARE_SNACK") as unknown as Prisma.InputJsonValue,
        visibility: "INVOLVED_PLAYERS",
        affectedPlayerIds: [playerId, friend.mascotB.playerId] as unknown as Prisma.InputJsonValue,
        publicEligible: true,
        expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
      },
    }),
    prisma.mascotFoodItem.upsert({
      where: { playerId_type: { playerId, type: giftType } },
      update: { quantity: { increment: 1 } },
      create: { playerId, type: giftType, quantity: 1 },
    }),
  ]);
  return {
    type: "BONUS_EVENT",
    partnerName,
    message: `${partnerName} enviou ${giftLabel} para você! Um evento bônus também foi aberto na página de Laços. 🎁`,
  };
}

const LAB_CHOICES_MARKER = "LAB_CHOICES:";
const LAB_SHINY_MARKER = "LAB_SHINY:";

type LabEggChoice = { pokemonId: number; isShiny: boolean };

function getStoredLabChoices(origin?: string | null): number[] | null {
  const marker = origin?.split("|").find((part) => part.startsWith(LAB_CHOICES_MARKER));
  if (!marker) return null;

  const choices = marker
    .slice(LAB_CHOICES_MARKER.length)
    .split(",")
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0);

  return choices.length === 3 && new Set(choices).size === 3 ? choices : null;
}

function storeLabChoices(origin: string | null, choices: number[]) {
  const preservedParts = (origin ?? "")
    .split("|")
    .filter((part) => part && !part.startsWith(LAB_CHOICES_MARKER));
  return [...preservedParts, `${LAB_CHOICES_MARKER}${choices.join(",")}`].join("|");
}

function getStoredLabShinyFlags(origin?: string | null): boolean[] | null {
  const marker = origin?.split("|").find((part) => part.startsWith(LAB_SHINY_MARKER));
  if (!marker) return null;
  const flags = marker
    .slice(LAB_SHINY_MARKER.length)
    .split(",")
    .map((value) => value === "1");
  return flags.length === 3 ? flags : null;
}

function storeLabShinyFlags(origin: string | null, flags: boolean[]) {
  const preservedParts = (origin ?? "")
    .split("|")
    .filter((part) => part && !part.startsWith(LAB_SHINY_MARKER));
  return [...preservedParts, `${LAB_SHINY_MARKER}${flags.map((flag) => flag ? "1" : "0").join(",")}`].join("|");
}

function labChoiceDetails(choices: number[], flags: boolean[]): LabEggChoice[] {
  return choices.map((pokemonId, index) => ({ pokemonId, isShiny: flags[index] === true }));
}

function rollLabShinyFlags(count: number) {
  const shinyChance = EGG_SHINY_CHANCE.LAB ?? (1 / 500);
  const flags = Array.from({ length: count }, () => false);
  // O ovo de laboratório já tinha uma única rolagem de shiny ao chocar.
  // Sorteamos antes e vinculamos o resultado a uma das opções sem triplicar a chance.
  if (count > 0 && Math.random() < shinyChance) {
    flags[Math.floor(Math.random() * count)] = true;
  }
  return flags;
}

async function ensureLabChoiceDetails(params: {
  eggId: string;
  playerId: string;
  origin: string | null;
  choices: number[];
}): Promise<LabEggChoice[] | null> {
  const storedFlags = getStoredLabShinyFlags(params.origin);
  if (storedFlags) return labChoiceDetails(params.choices, storedFlags);

  const rolledFlags = rollLabShinyFlags(params.choices.length);
  const nextOrigin = storeLabShinyFlags(params.origin, rolledFlags);
  const saved = await prisma.mascotEgg.updateMany({
    where: { id: params.eggId, playerId: params.playerId, origin: params.origin },
    data: { origin: nextOrigin },
  });
  if (saved.count === 1) return labChoiceDetails(params.choices, rolledFlags);

  const currentEgg = await prisma.mascotEgg.findUnique({
    where: { id: params.eggId },
    select: { playerId: true, origin: true },
  });
  const concurrentFlags = currentEgg?.playerId === params.playerId
    ? getStoredLabShinyFlags(currentEgg.origin)
    : null;
  return concurrentFlags ? labChoiceDetails(params.choices, concurrentFlags) : null;
}

function findPokemonIdsBySearch(search: string) {
  const normalized = normalizeMascotSearch(search);
  if (!normalized) return [];
  const numeric = Number.parseInt(search.trim(), 10);
  const byNumber = Number.isFinite(numeric) && String(numeric) === search.trim() ? [numeric] : [];
  const byName = POKEMON_ID_POOL.filter((id) => normalizeMascotSearch(getPokemonName(id)).includes(normalized));
  return Array.from(new Set([...byNumber, ...byName]));
}

function normalizeMascotSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * IDs de espécie cujo tipo EFETIVO inclui `type`, respeitando as correções de
 * tipo feitas pelo admin (PokemonSpeciesDefinition tem prioridade sobre a tabela
 * estática). Usado como fallback só para mascotes sem override próprio.
 */
async function findPokemonIdsByType(type: string) {
  const normalized = type.trim().toLowerCase();
  if (!normalized) return [];
  const defs = await prisma.pokemonSpeciesDefinition.findMany({
    select: { pokemonId: true, primaryType: true, secondaryType: true },
  });
  const overridden = new Map(defs.map((d) => [d.pokemonId, [d.primaryType, d.secondaryType].filter(Boolean) as string[]]));
  const ids = new Set<number>();
  for (const id of POKEMON_ID_POOL) {
    const types = overridden.get(id) ?? getPokemonTypes(id);
    if (types.includes(normalized)) ids.add(id);
  }
  // Espécies customizadas (id >= 200000) não estão no POKEMON_ID_POOL.
  for (const [id, types] of overridden) if (types.includes(normalized)) ids.add(id);
  return [...ids];
}

/**
 * Busca digitável de mascotes do jogador para uso de itens na página de mascotes.
 * Procura por apelido, nome da espécie, número da Pokédex ou pelo código curto
 * visível (últimos 5 caracteres do id). Retorna todos os mascotes (não só os
 * favoritos), com favoritos/companheiro no topo.
 */
export async function searchOwnedMascotsForItemAction(query: string): Promise<{
  error?: string;
  mascots?: {
    id: string;
    name: string;
    pokemonId: number;
    level: number;
    isEquipped: boolean;
    isFavorite: boolean;
    arenaState: string;
    restingUntil: Date | null;
    hatchedFromEggType: string | null;
    hatchedFromEggOrigin: string | null;
    proteinDoses: number;
    activeBuffTypes: string[];
    personality: string;
    isShiny: boolean;
    statForce: number; statAgility: number; statCharisma: number; statInstinct: number; statVitality: number;
    hiddenAbilityUnlocked: boolean;
    diseasedAt: Date | null;
  }[];
}> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };

    const raw = (query ?? "").trim();
    const normalized = normalizeMascotSearch(raw);
    const and: Prisma.MascotWhereInput[] = [{ playerId: player.id }];

    if (normalized) {
      const pokemonIds = findPokemonIdsBySearch(raw);
      // Candidatos por apelido (busca tolerante a acentos) e por código curto do id.
      const nicknameCandidates = await prisma.mascot.findMany({
        where: { playerId: player.id },
        select: { id: true, nickname: true },
      });
      const matchedIds = nicknameCandidates
        .filter((m) =>
          normalizeMascotSearch(m.nickname ?? "").includes(normalized) ||
          m.id.slice(-5).toLowerCase().includes(normalized),
        )
        .map((m) => m.id);
      and.push({
        OR: [
          { nickname: { contains: raw, mode: "insensitive" } },
          ...(matchedIds.length > 0 ? [{ id: { in: matchedIds } }] : []),
          ...(pokemonIds.length > 0 ? [{ pokemonId: { in: pokemonIds } }] : []),
        ],
      });
    }

    const mascots = await prisma.mascot.findMany({
      where: { AND: and },
      select: {
        id: true, pokemonId: true, nickname: true, level: true,
        isEquipped: true, isFavorite: true, arenaState: true, restingUntil: true,
        hatchedFromEggType: true, hatchedFromEggOrigin: true, diseasedAt: true,
        personality: true, isShiny: true, hiddenAbilityUnlocked: true,
        statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true,
      },
      orderBy: [{ isEquipped: "desc" }, { isFavorite: "desc" }, { level: "desc" }, { id: "asc" }],
      take: 40,
    });

    const ids = mascots.map((m) => m.id);
    const now = new Date();
    const [proteinGroups, activeBuffs] = ids.length > 0
      ? await Promise.all([
          prisma.mascotBuff.groupBy({
            by: ["mascotId"],
            where: { type: "STAT_BOOST", mascotId: { in: ids }, expiresAt: { gt: new Date("2090-01-01") } },
            _count: { id: true },
          }),
          prisma.mascotBuff.findMany({
            where: { mascotId: { in: ids }, expiresAt: { gt: now } },
            select: { mascotId: true, type: true },
          }),
        ])
      : [[], []];
    const dosesByMascot = new Map(proteinGroups.map((g) => [g.mascotId, g._count.id]));
    const buffsByMascot = new Map<string, string[]>();
    for (const b of activeBuffs) {
      buffsByMascot.set(b.mascotId, [...(buffsByMascot.get(b.mascotId) ?? []), b.type]);
    }

    return {
      mascots: mascots.map((m) => ({
        id: m.id,
        name: m.nickname ?? getPokemonName(m.pokemonId),
        pokemonId: m.pokemonId,
        level: m.level,
        isEquipped: m.isEquipped,
        isFavorite: m.isFavorite,
        arenaState: m.arenaState,
        restingUntil: m.restingUntil,
        hatchedFromEggType: m.hatchedFromEggType,
        hatchedFromEggOrigin: m.hatchedFromEggOrigin,
        diseasedAt: m.diseasedAt,
        personality: m.personality,
        isShiny: m.isShiny,
        hiddenAbilityUnlocked: m.hiddenAbilityUnlocked,
        statForce: m.statForce, statAgility: m.statAgility, statCharisma: m.statCharisma,
        statInstinct: m.statInstinct, statVitality: m.statVitality,
        proteinDoses: dosesByMascot.get(m.id) ?? 0,
        activeBuffTypes: buffsByMascot.get(m.id) ?? [],
      })),
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao buscar mascotes." };
  }
}

export async function putEggInIncubator(eggId: string, genOverride?: string): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };

    // Bloqueia ovos que estão em escrow no Bazar
    const egg = await prisma.mascotEgg.findUnique({ where: { id: eggId }, select: { origin: true, playerId: true, type: true } });
    if (!egg || egg.playerId !== player.id) return { error: "Ovo não encontrado." };
    if (egg.origin?.startsWith("bazar:")) {
      return { error: "Este ovo está anunciado no Bazar. Cancele o anúncio antes de usá-lo." };
    }

    // A geração é definida uma única vez ao incubar. Assim, atualizar a página
    // ou abrir outra aba nunca rerrola a geração nem as opções do laboratório.
    const selectedGeneration = normalizeEggGeneration(isEggGenerationType(genOverride) ? genOverride : null);
    const generationType = selectedGeneration ?? randomEggGeneration();
    const origin = egg.type === "LAB"
      ? `LAB_REGION:${generationType}${selectedGeneration ? "" : "|GEN_RANDOM"}`
      : `${selectedGeneration ? "GEN_CHOICE" : "GEN_RANDOM"}:${egg.type}:${generationType}`;
    await prisma.mascotEgg.update({ where: { id: eggId }, data: { origin } });

    await startIncubation(player.id, eggId);
    revalidate(player.id);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export type IncubatorDropPreview = {
  eggType: string;
  generation: number;
  generationWasRandom: boolean;
  eggBonusPct: number;
  eventBonusPct: number;
  randomGenerationBonusPct: number;
  labChoices: boolean;
  categories: Array<{ id: string; label: string; chancePct: number; count: number }>;
  drops: Array<{
    pokemonId: number;
    name: string;
    category: string;
    categoryLabel: string;
    types: string[];
    spriteUrl: string;
    chancePct: number;
    ownedCopies: number;
    custom: boolean;
    // Formas alternativas ligadas: quando a base é sorteada, roda uma segunda
    // rolagem interna (peso igual) entre a base e essas formas. Presente só
    // quando há forma ligada além da base.
    forms?: Array<{ pokemonId: number; name: string; types: string[]; spriteUrl: string; internalPct: number; isBase: boolean }>;
  }>;
};

function previewCategory(rarity: string) {
  const normalized = rarity.toUpperCase();
  if (["LEGENDARY", "LENDARIO", "LENDÁRIO", "ELITE"].includes(normalized)) return { id: "LEGENDARY", label: "Lendários" };
  if (["MYTHICAL", "MITICO", "MÍTICO"].includes(normalized)) return { id: "MYTHICAL", label: "Míticos" };
  if (["ULTRA_BEAST", "ULTRA BEAST", "ULTRA_BESTA"].includes(normalized)) return { id: "ULTRA_BEAST", label: "Ultra Bestas" };
  if (["PSEUDO", "PSEUDO_LEGENDARY", "PSEUDO-LENDARIO", "PSEUDO-LENDÁRIO"].includes(normalized)) return { id: "PSEUDO_LEGENDARY", label: "Pseudo-lendários" };
  if (["PARADOX", "PARADOXAL"].includes(normalized)) return { id: "PARADOX", label: "Paradoxais" };
  return { id: "COMMON", label: "Normais" };
}

function previewCategorySingular(category: ReturnType<typeof previewCategory>) {
  return ({
    LEGENDARY: "Lendário",
    MYTHICAL: "Mítico",
    ULTRA_BEAST: "Ultra Besta",
    PSEUDO_LEGENDARY: "Pseudo-lendário",
    PARADOX: "Paradoxal",
    COMMON: "Normal",
  } as Record<string, string>)[category.id] ?? category.label;
}

function previewRegistryTier(rarity: string): EggPokemonTier {
  const category = previewCategory(rarity).id;
  if (["LEGENDARY", "MYTHICAL", "ULTRA_BEAST"].includes(category)) return "ELITE";
  if (category === "PSEUDO_LEGENDARY") return "PSEUDO_LEGENDARY";
  if (category === "PARADOX") return "PARADOX";
  return "COMMON";
}

/** Calculado sob demanda: nenhuma leitura é feita enquanto a janela está fechada. */
export async function getIncubatorDropPreviewAction(): Promise<{ error?: string; preview?: IncubatorDropPreview }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };

    const incubator = await prisma.mascotIncubator.findUnique({
      where: { playerId: player.id },
      include: { egg: { select: { type: true, origin: true, hatchRarityBonusPct: true } } },
    });
    if (!incubator) return { error: "Não há ovo na incubadora." };

    const context = getEggRollContext(incubator.egg.type, incubator.egg.origin);
    const generationMatch = /^EGG_GEN([1-9])$/.exec(context.generationType ?? "");
    if (!generationMatch) return { error: "A geração deste ovo ainda não foi definida." };
    const generation = Number(generationMatch[1]);
    const eventBonusPct = await getActiveEggRarityBonusPct();
    const ownedCounts = await getOwnedBaseCounts(player.id);
    // Espécies desligadas no admin (formas custom etc.) não entram no sorteio real,
    // então também não devem aparecer no preview de possíveis filhotes.
    const disabledIds = new Set(await getDisabledEggPokemonIds());
    const bonusPct = incubator.egg.hatchRarityBonusPct + eventBonusPct;
    const categoryWeights = getEggCategoryWeightsForGeneration(
      context.eggType,
      generation,
      bonusPct,
      context.randomGeneration,
    );

    const speciesDefinitions = await prisma.pokemonSpeciesDefinition.findMany({
      where: { generation },
      select: {
        pokemonId: true,
        name: true,
        custom: true,
        eggEligible: true,
        rarity: true,
        primaryType: true,
        secondaryType: true,
        staticSpriteUrl: true,
        animatedSpriteUrl: true,
      },
      orderBy: { name: "asc" },
    });
    const customSpecies = speciesDefinitions.filter((species) => species.custom && species.eggEligible && !disabledIds.has(species.pokemonId));
    const speciesOverrides = new Map(speciesDefinitions.map((species) => [species.pokemonId, species]));

    const drops: IncubatorDropPreview["drops"] = [];
    const rollCategories: EggRollCategory[] = ["COMMON", "PSEUDO_LEGENDARY", "LEGENDARY", "MYTHICAL", "ULTRA_BEAST", "PARADOX"];
    for (const rollCategory of rollCategories) {
      const categoryChance = categoryWeights[rollCategory] / 100;
      if (categoryChance <= 0) continue;
      const tier: EggPokemonTier = ["LEGENDARY", "MYTHICAL", "ULTRA_BEAST"].includes(rollCategory)
        ? "ELITE"
        : rollCategory as EggPokemonTier;
      const official = getEggCandidatesForGeneration(generation, tier)
        .filter((id) => !disabledIds.has(id) && previewCategory(getMascotRarity(id)).id === rollCategory);
      const custom = customSpecies.filter((species) => previewCategory(species.rarity).id === rollCategory);
      if (!official.length && !custom.length) continue;

      // É a mesma divisão usada no hatch real: primeiro divide a presença entre
      // espécies oficiais/customizadas e depois aplica a proteção de repetidos.
      const population = official.length + custom.length;
      const officialWeights = official.map((pokemonId) => ({
        pokemonId,
        copies: ownedCounts.get(pokemonId) ?? 0,
        weight: eggDuplicateWeight(ownedCounts.get(pokemonId) ?? 0),
      }));
      const officialWeightTotal = officialWeights.reduce((sum, item) => sum + item.weight, 0);
      const officialShare = official.length / population;

      for (const item of officialWeights) {
        const rarity = getMascotRarity(item.pokemonId);
        const category = previewCategory(rarity);
        const override = speciesOverrides.get(item.pokemonId);
        // Segunda rolagem interna: formas alternativas ligadas desta base.
        const variantIds = eligibleFormVariants(item.pokemonId, disabledIds);
        const forms = variantIds.length > 0
          ? [item.pokemonId, ...variantIds].map((fid) => ({
              pokemonId: fid,
              name: fid === item.pokemonId ? (override?.name ?? getPokemonName(fid)) : getPokemonName(fid),
              types: getPokemonTypes(fid),
              spriteUrl: getSpriteUrl(fid),
              internalPct: 100 / (variantIds.length + 1),
              isBase: fid === item.pokemonId,
            }))
          : undefined;
        drops.push({
          pokemonId: item.pokemonId,
          name: override?.name ?? getPokemonName(item.pokemonId),
          category: category.id,
          categoryLabel: previewCategorySingular(category),
          types: override?.primaryType
            ? [override.primaryType, override.secondaryType].filter(Boolean) as string[]
            : getPokemonTypes(item.pokemonId),
          spriteUrl: override?.animatedSpriteUrl ?? override?.staticSpriteUrl ?? getSpriteUrl(item.pokemonId),
          chancePct: categoryChance * officialShare * (item.weight / officialWeightTotal) * 100,
          ownedCopies: item.copies,
          custom: false,
          forms,
        });
      }
      for (const species of custom) {
        const category = previewCategory(species.rarity);
        drops.push({
          pokemonId: species.pokemonId,
          name: species.name,
          category: category.id,
          categoryLabel: previewCategorySingular(category),
          types: [species.primaryType, species.secondaryType].filter(Boolean) as string[],
          spriteUrl: species.animatedSpriteUrl ?? species.staticSpriteUrl ?? getSpriteUrl(species.pokemonId),
          chancePct: categoryChance * (1 / population) * 100,
          ownedCopies: ownedCounts.get(species.pokemonId) ?? 0,
          custom: true,
        });
      }
    }

    drops.sort((a, b) => b.chancePct - a.chancePct || a.name.localeCompare(b.name, "pt-BR"));
    const categoryDefinitions = [
      { id: "ALL", label: "Todos" },
      { id: "COMMON", label: "Normais" },
      { id: "PSEUDO_LEGENDARY", label: "Pseudo-lendários" },
      { id: "LEGENDARY", label: "Lendários" },
      { id: "MYTHICAL", label: "Míticos" },
      { id: "ULTRA_BEAST", label: "Ultra Bestas" },
      { id: "PARADOX", label: "Paradoxais" },
    ];
    const categories = categoryDefinitions
      .map((category) => {
        const categoryDrops = category.id === "ALL" ? drops : drops.filter((drop) => drop.category === category.id);
        return {
          ...category,
          chancePct: categoryDrops.reduce((sum, drop) => sum + drop.chancePct, 0),
          count: categoryDrops.length,
        };
      })
      .filter((category) => category.id === "ALL" || category.count > 0);

    return {
      preview: {
        eggType: context.eggType,
        generation,
        generationWasRandom: context.randomGeneration,
        eggBonusPct: incubator.egg.hatchRarityBonusPct,
        eventBonusPct,
        randomGenerationBonusPct: context.randomGeneration ? 1 : 0,
        labChoices: isLabChoiceEgg(incubator.egg.type, incubator.egg.origin),
        categories,
        drops,
      },
    };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Não foi possível calcular os drops deste ovo." };
  }
}

export async function getEggPityProgressAction(): Promise<{
  error?: string;
  progress?: Awaited<ReturnType<typeof getEggPityProgress>>;
}> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    return { progress: await getEggPityProgress(player.id) };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function hatchEggAction(): Promise<{
  error?: string;
  result?: Awaited<ReturnType<typeof hatchEgg>>;
  labChoices?: LabEggChoice[];
}> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };

    // Ovo do laboratório: apresenta 3 opções ao jogador antes de criar o mascote
    const incubator = await prisma.mascotIncubator.findUnique({
      where: { playerId: player.id },
      include: { egg: { select: { origin: true, type: true, hatchRarityBonusPct: true } } },
    });
    if (!incubator) return { error: "Sem ovo na incubadora." };
    if (isLabChoiceEgg(incubator.egg.type, incubator.egg.origin)) {
      if (new Date() < incubator.finishAt) return { error: "O ovo ainda não está pronto." };

      const storedChoices = getStoredLabChoices(incubator.egg.origin);
      if (storedChoices) {
        const details = await ensureLabChoiceDetails({
          eggId: incubator.eggId,
          playerId: player.id,
          origin: incubator.egg.origin,
          choices: storedChoices,
        });
        return details
          ? { labChoices: details }
          : { error: "Não foi possível fixar a variante das opções deste ovo. Tente novamente." };
      }

      let labGeneration = getLabEggGeneration(incubator.egg.origin);
      let choiceOrigin = incubator.egg.origin;
      if (!labGeneration) {
        labGeneration = randomEggGeneration();
        choiceOrigin = `LAB_REGION:${labGeneration}|GEN_RANDOM`;
        await prisma.mascotEgg.updateMany({
          where: { id: incubator.eggId, playerId: player.id, origin: incubator.egg.origin },
          data: { origin: choiceOrigin },
        });
      }
      const choices = await rollEggChoicesForPlayer(
        player.id,
        "LAB",
        labGeneration,
        incubator.egg.hatchRarityBonusPct,
        isRandomEggGeneration(choiceOrigin),
      );

      // A atualização condicional impede que duas abas gravem trios diferentes.
      const shinyFlags = rollLabShinyFlags(choices.length);
      const storedChoiceOrigin = storeLabShinyFlags(storeLabChoices(choiceOrigin, choices), shinyFlags);
      const saved = await prisma.mascotEgg.updateMany({
        where: { id: incubator.eggId, playerId: player.id, origin: choiceOrigin },
        data: { origin: storedChoiceOrigin },
      });
      if (saved.count === 1) return { labChoices: labChoiceDetails(choices, shinyFlags) };

      const currentEgg = await prisma.mascotEgg.findUnique({
        where: { id: incubator.eggId },
        select: { playerId: true, origin: true },
      });
      const concurrentChoices = currentEgg?.playerId === player.id
        ? getStoredLabChoices(currentEgg.origin)
        : null;
      const concurrentFlags = currentEgg?.playerId === player.id
        ? getStoredLabShinyFlags(currentEgg.origin)
        : null;
      if (concurrentChoices && concurrentFlags) {
        return { labChoices: labChoiceDetails(concurrentChoices, concurrentFlags) };
      }
      return { error: "Não foi possível fixar as opções deste ovo. Tente novamente." };
    }

    const result = await hatchEgg(player.id);
    revalidate(player.id);
    return { result };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function confirmLabChoiceAction(chosenPokemonId: number): Promise<{
  error?: string;
  result?: Awaited<ReturnType<typeof hatchEgg>>;
}> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const incubator = await prisma.mascotIncubator.findUnique({
      where: { playerId: player.id },
      include: { egg: { select: { type: true, origin: true } } },
    });
    if (!incubator || !isLabChoiceEgg(incubator.egg.type, incubator.egg.origin)) {
      return { error: "Ovo de laboratório não encontrado." };
    }
    const storedChoices = getStoredLabChoices(incubator.egg.origin);
    if (!storedChoices?.includes(chosenPokemonId)) {
      return { error: "Esta opção não pertence ao resultado deste ovo." };
    }

    const details = await ensureLabChoiceDetails({
      eggId: incubator.eggId,
      playerId: player.id,
      origin: incubator.egg.origin,
      choices: storedChoices,
    });
    if (!details) return { error: "Não foi possível confirmar a variante desta opção. Abra o ovo novamente." };
    const chosen = details.find((choice) => choice.pokemonId === chosenPokemonId);
    if (!chosen) return { error: "Esta opção não pertence ao resultado deste ovo." };

    const result = await hatchEgg(player.id, chosenPokemonId, chosen.isShiny);
    revalidate(player.id);
    return { result };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function skipIncubationAction(): Promise<{ error?: string }> {
  try {
    const user = await requireAdmin();
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nÃ£o encontrado." };

    const incubator = await prisma.mascotIncubator.findUnique({
      where: { playerId: player.id },
      select: { id: true }
    });
    if (!incubator) return { error: "Nenhum ovo na incubadora." };

    await prisma.mascotIncubator.update({
      where: { playerId: player.id },
      data: { finishAt: new Date() }
    });

    revalidate(player.id);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function equipMascotAction(mascotId: string): Promise<{ error?: string; addedToFavorites?: boolean }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const result = await equipMascot(player.id, mascotId);
    revalidate(player.id);
    return result;
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function renameMascotAction(mascotId: string, nickname: string): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const mascot = await prisma.mascot.findUnique({ where: { id: mascotId } });
    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote não encontrado." };
    await prisma.mascot.update({ where: { id: mascotId }, data: { nickname: nickname.trim().slice(0, 20) || null } });
    revalidate(player.id);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function toggleFavoriteMascotAction(mascotId: string): Promise<{ error?: string; isFavorite?: boolean }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };

    let isFavorite: boolean | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        isFavorite = await prisma.$transaction(async (tx) => {
          const mascot = await tx.mascot.findUnique({
            where: { id: mascotId },
            select: { id: true, playerId: true, isFavorite: true, isEquipped: true },
          });
          if (!mascot || mascot.playerId !== player.id) throw new Error("Mascote não encontrado.");

          if (mascot.isFavorite && mascot.isEquipped) {
            throw new Error("O mascote equipado precisa permanecer entre os favoritos. Desequipe-o antes de remover a estrela.");
          }
          if (!mascot.isFavorite) {
            const favoriteCount = await tx.mascot.count({ where: { playerId: player.id, isFavorite: true, ...(await playerSeasonFilter(player.id, null, tx)) } });
            if (favoriteCount >= 6) {
              throw new Error("Não foi possível adicionar este mascote: os 6 slots de favoritos já estão ocupados. Remova um favorito antes.");
            }
          }

          const nextFavorite = !mascot.isFavorite;
          await tx.mascot.update({ where: { id: mascotId }, data: { isFavorite: nextFavorite } });
          return nextFavorite;
        }, { isolationLevel: "Serializable" });
        break;
      } catch (error) {
        if ((error as { code?: string }).code === "P2034" && attempt < 2) continue;
        throw error;
      }
    }
    if (typeof isFavorite !== "boolean") throw new Error("Não foi possível atualizar os favoritos. Tente novamente.");
    revalidate(player.id);
    return { isFavorite };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao favoritar." };
  }
}

export async function interactAction(
  mascotId: string,
  type: InteractionType
): Promise<{ error?: string; result?: Awaited<ReturnType<typeof interactWithMascot>> }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };

    const player = await prisma.player.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });

    if (!player) return { error: "Perfil não encontrado." };

    // Não recalcula mood antes de alimentar — o decay comeria o ganho de felicidade
    if (!isFeedInteraction(type)) {
      await recalculateMood(mascotId);
    }

    const isAdminUser = user.role === "ADMIN" || user.role === "SUPER_ADMIN";
    const result = await interactWithMascot(player.id, mascotId, type, isAdminUser);
    if (result.success && isFeedInteraction(type)) {
      await clearRunawayWarningIfRecovered(player.id, mascotId, prisma, true).catch(() => false);
    }

    // Expira apenas os dados de mascotes para a próxima leitura, sem reconstruir
    // toda a página nesta resposta. O card atual já foi atualizado no cliente.
    revalidateTag(`player-mascots-${player.id}`);
    return { result };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro." };
  }
}

export async function interactAllAction(
  type: InteractionType,
  scope: "ALL" | "FAVORITES" = "FAVORITES"
): Promise<{
  error?: string;
  results: { mascotId: string; name: string; success: boolean; message: string }[];
}> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado.", results: [] };

    const player = await prisma.player.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });

    if (!player) return { error: "Perfil não encontrado.", results: [] };

    const seasonWhere = await playerSeasonFilter(player.id);
    const where =
      scope === "FAVORITES"
        ? { playerId: player.id, isFavorite: true, ...seasonWhere }
        : { playerId: player.id, ...seasonWhere };

    const mascots = await prisma.mascot.findMany({
      where,
      select: {
        id: true,
        nickname: true,
        pokemonId: true,
        isFavorite: true,
      },
      orderBy: [{ isFavorite: "desc" }, { level: "desc" }],
      take: scope === "FAVORITES" ? 6 : 100,
    });

    const results: {
      mascotId: string;
      name: string;
      success: boolean;
      message: string;
    }[] = [];

    // Pequenos lotes reduzem muito o tempo da ação sem abrir conexões demais no banco.
    // Mantemos a ordem da lista e fazemos uma única invalidação de cache ao final.
    // Alimentação continua serial para não haver disputa pelo mesmo saldo de itens.
    const concurrency = isFeedInteraction(type) ? 1 : 4;
    for (let index = 0; index < mascots.length; index += concurrency) {
      const batch = mascots.slice(index, index + concurrency);
      const batchResults = await Promise.all(batch.map(async (mascot) => {
        try {
          if (!isFeedInteraction(type)) {
            await recalculateMood(mascot.id);
          }

          const result = await interactWithMascot(player.id, mascot.id, type);
          return {
            mascotId: mascot.id,
            name: mascot.nickname ?? `#${mascot.pokemonId}`,
            success: result.success,
            message: result.message,
          };
        } catch (err) {
          return {
            mascotId: mascot.id,
            name: mascot.nickname ?? `#${mascot.pokemonId}`,
            success: false,
            message: err instanceof Error ? err.message : "Erro.",
          };
        }
      }));
      results.push(...batchResults);
    }

    revalidate(player.id);
    return { results };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Erro.",
      results: [],
    };
  }
}

export async function startExpeditionAction(mascotId: string, duration: ExpeditionDuration = "1h", mode: import("@/lib/mascot-data").ExpeditionMode = "STANDARD"): Promise<{ error?: string; result?: { agilityTimeReductionPct: number } }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const expedition = await startExpedition(player.id, mascotId, duration, mode);
    const stored = (expedition.rewardJson as Record<string, unknown> | null) ?? {};
    const agilityTimeReductionPct = typeof stored.agilityTimeReductionPct === "number"
      ? stored.agilityTimeReductionPct
      : 0;
    revalidate(player.id);
    return { result: { agilityTimeReductionPct } };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function healMascotSusAction(mascotId: string): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    await healMascotSus(player.id, mascotId);
    revalidate(player.id);
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro no Atendimento SUS." };
  }
}

/** A EXP da expedição entra numa fila (EXP_GRANT); aplica agora para o card já vir atualizado. */
async function applyExpeditionExpNow(expeditionId: string) {
  const jobs = await prisma.mascotInteractionJob.findMany({
    where: { interactionType: "EXP_GRANT", status: "PENDING", idempotencyKey: { startsWith: `expedition-exp:${expeditionId}:` } },
    select: { id: true },
  });
  await processMascotExpGrantBatch(jobs.map((j) => j.id)).catch((e) => console.warn("[expedition] EXP imediata falhou; cron retomará", e));
}

export async function claimExpeditionAction(expeditionId: string): Promise<{ error?: string; result?: Awaited<ReturnType<typeof claimExpedition>> }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const result = await claimExpedition(player.id, expeditionId);
    void trackGachaObjective(player.id, "EXPEDICAO_CONCLUIDA");
    await applyExpeditionExpNow(expeditionId);
    revalidate(player.id);
    revalidatePath("/caixa-de-presentes");
    return { result };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export type ExpeditionRoutineResult = {
  expeditionId: string;
  mascotId: string;
  mascotName: string;
  mode: ExpeditionMode;
  durationKey: ExpeditionDuration;
  reward?: Awaited<ReturnType<typeof claimExpedition>>["reward"];
  expGained?: number;
  playMessage?: string;
  petMessage?: string;
  restarted: boolean;
  /** Ficou na base de propósito (Compartilhador de XP equipado). Não é erro. */
  stayedHome?: boolean;
  error?: string;
};

/**
 * Coleta todas as expedições prontas dos três modos regulares, tenta brincar e
 * fazer carinho e reinicia o mesmo mascote no mesmo modo e duração. Cada etapa
 * é registrada no servidor antes da próxima; uma falha posterior nunca desfaz
 * uma recompensa já concedida.
 */
export async function collectCareAndRepeatExpeditionsAction(): Promise<{
  error?: string;
  results: ExpeditionRoutineResult[];
}> {
  const startedAt = Date.now();
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado.", results: [] };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado.", results: [] };

    const now = new Date();
    const active = await prisma.mascotExpedition.findMany({
      where: {
        status: "ACTIVE",
        finishAt: { lte: now },
        mascot: { playerId: player.id },
      },
      orderBy: { finishAt: "asc" },
      select: {
        id: true,
        mascotId: true,
        rewardJson: true,
        mascot: { select: { nickname: true, pokemonId: true } },
      },
    });

    const regular = active.filter((expedition) => {
      const stored = (expedition.rewardJson as Record<string, unknown> | null) ?? {};
      const mode = (stored.mode as ExpeditionMode | undefined) ?? "STANDARD";
      return mode === "STANDARD" || mode === "TRAINING" || mode === "ITEMS";
    });
    if (!regular.length) {
      return {
        error: "Nenhuma expedição de treinamento, padrão ou itens está pronta para coleta.",
        results: [],
      };
    }

    const results: ExpeditionRoutineResult[] = [];
    for (const expedition of regular) {
      const stored = (expedition.rewardJson as Record<string, unknown> | null) ?? {};
      const mode = (stored.mode as ExpeditionMode | undefined) ?? "STANDARD";
      const durationKey = (stored.durationKey as ExpeditionDuration | undefined) ?? "1h";
      const mascotName = expedition.mascot.nickname ?? getPokemonName(expedition.mascot.pokemonId);
      const entry: ExpeditionRoutineResult = {
        expeditionId: expedition.id,
        mascotId: expedition.mascotId,
        mascotName,
        mode,
        durationKey,
        restarted: false,
      };
      try {
        const claimed = await claimExpedition(player.id, expedition.id);
        void trackGachaObjective(player.id, "EXPEDICAO_CONCLUIDA");
        await applyExpeditionExpNow(expedition.id);
        entry.reward = claimed.reward;
        entry.expGained = claimed.expGained;

        await recalculateMood(expedition.mascotId).catch(() => undefined);
        const play = await interactWithMascot(player.id, expedition.mascotId, "PLAY", false, true);
        const pet = await interactWithMascot(player.id, expedition.mascotId, "PET", false, true);
        entry.playMessage = play.message;
        entry.petMessage = pet.message;

        // Mascote com Compartilhador de XP fica na base: não é erro, só não reinicia.
        if (await mascotHasXpShare(expedition.mascotId)) {
          entry.stayedHome = true;
        } else {
          await startExpedition(player.id, expedition.mascotId, durationKey, mode);
          entry.restarted = true;
        }
      } catch (error) {
        entry.error = error instanceof Error ? error.message : "Falha ao concluir a rotina.";
      }
      results.push(entry);
    }

    revalidate(player.id);
    revalidatePath("/caixa-de-presentes");
    console.info("[mascot-routine] completed", { playerId: player.id, expeditions: regular.length, restarted: results.filter((result) => result.restarted).length, durationMs: Date.now() - startedAt });
    return { results };
  } catch (error) {
    console.error("[mascot-routine] failed", { durationMs: Date.now() - startedAt, error });
    return {
      error: error instanceof Error ? error.message : "Erro ao processar as expedições.",
      results: [],
    };
  }
}

export async function unequipMascotAction(mascotId: string): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    await unequipMascot(player.id, mascotId);
    revalidate(player.id);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function cancelExpeditionAction(expeditionId: string): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    await cancelExpedition(player.id, expeditionId);
    revalidate(player.id);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function skipExpeditionAction(expeditionId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    await skipExpedition(expeditionId);
    revalidate();
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function adminStartExpeditionAction(
  mascotId: string,
  duration: ExpeditionDuration = "1h",
  mode: import("@/lib/mascot-data").ExpeditionMode = "STANDARD",
): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    const mascot = await prisma.mascot.findUnique({ where: { id: mascotId }, select: { playerId: true } });
    if (!mascot) return { error: "Mascote nao encontrado." };
    await startExpedition(mascot.playerId, mascotId, duration, mode);
    revalidate(mascot.playerId);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function adminCancelExpeditionAction(expeditionId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    const expedition = await prisma.mascotExpedition.findUnique({
      where: { id: expeditionId },
      include: { mascot: { select: { playerId: true } } },
    });
    if (!expedition) return { error: "Expedicao nao encontrada." };
    await cancelExpedition(expedition.mascot.playerId, expeditionId);
    revalidate(expedition.mascot.playerId);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function adminClaimExpeditionAction(expeditionId: string): Promise<{ error?: string; result?: Awaited<ReturnType<typeof claimExpedition>> }> {
  try {
    await requireAdmin();
    const expedition = await prisma.mascotExpedition.findUnique({
      where: { id: expeditionId },
      include: { mascot: { select: { playerId: true } } },
    });
    if (!expedition) return { error: "Expedicao nao encontrada." };
    if (new Date() < expedition.finishAt) await skipExpedition(expeditionId);
    const result = await claimExpedition(expedition.mascot.playerId, expeditionId);
    revalidate(expedition.mascot.playerId);
    revalidatePath("/caixa-de-presentes");
    return { result };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function addExpAdminAction(mascotId: string, amount: number): Promise<{ error?: string; result?: Awaited<ReturnType<typeof addExp>> }> {
  try {
    await requireAdmin();
    if (!Number.isFinite(amount) || amount <= 0) return { error: "Informe uma quantidade positiva de EXP." };
    if (amount > 100000) return { error: "Limite por ajuste: 100000 EXP." };
    const mascot = await prisma.mascot.findUnique({ where: { id: mascotId } });
    if (!mascot) return { error: "Mascote nao encontrado." };
    const cleanAmount = Math.floor(amount);
    const result = await addExp(mascotId, cleanAmount, { ignoreBenchPenalty: true });
    await prisma.mascotEvent.create({
      data: {
        mascotId,
        emoji: "ADM",
        description: `Ajuste admin: +${cleanAmount} EXP${result.leveled ? `, nivel ${result.newLevel}` : ""}${result.evolved ? " e evolucao aplicada" : ""}.`,
      },
    });
    revalidate(mascot.playerId);
    return { result };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

// Admin: batalha manual entre mascotes
export async function adminBattleMascotsAction(mascotAId: string, mascotBId: string): Promise<{ error?: string; result?: Awaited<ReturnType<typeof battleMascots>> }> {
  try {
    await requireAdmin();
    const result = await battleMascots(mascotAId, mascotBId);
    revalidate();
    return { result };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

// Admin: formar amizade entre mascotes
export async function adminFormFriendshipAction(mascotAId: string, mascotBId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    await formFriendship(mascotAId, mascotBId);
    revalidate();
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

// Card vinculado à conta chega como "<itemId>~bound". Itens vinculados são um
// subconjunto da quantidade (boundQuantity); sem isto o consumo descontava
// sempre a unidade comum (negociável) primeiro, mesmo com o card vinculado
// selecionado. O trigger clamp_bound_quantity segura boundQuantity em [0, quantity].
function parseInventoryKey(raw: string) {
  const bound = raw.endsWith("~bound");
  return { itemId: bound ? raw.slice(0, -"~bound".length) : raw, bound };
}
function consumeOne(bound: boolean) {
  return bound
    ? { quantity: { decrement: 1 }, boundQuantity: { decrement: 1 } }
    : { quantity: { decrement: 1 } };
}

// Usar buff em um mascote
export async function useMascotBuffAction(mascotId: string, inventoryKey: string): Promise<{
  error?: string;
  replacedExistingBuff?: boolean;
  honeyOutcome?: HoneySocialOutcome;
  personalityChange?: { from: string; to: string };
}> {
  try {
    const { itemId, bound } = parseInventoryKey(inventoryKey);
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };

    const [mascot, inventoryItem] = await Promise.all([
      prisma.mascot.findUnique({ where: { id: mascotId } }),
      prisma.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId } }, include: { item: true } }),
    ]);
    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote não encontrado." };
    if (!inventoryItem || inventoryItem.quantity <= 0) return { error: "Você não tem este item." };

    const BUFF_CONFIG: Record<string, { type: "EXP_BOOST"|"STAT_BOOST"|"HAPPINESS"|"LUCK_BOOST"|"MOOD_RESET"|"ANTIDOTE"|"FIRST_AID_KIT"; hours: number; label: string }> = {
      // ⚡ Vitamina Elétrica: +25% EXP por 2h (percentual e duração config via ShopItem.metadata)
      MASCOT_BUFF_EXP:   { type: "EXP_BOOST",  hours: 2, label: "Vitamina Elétrica — +25% EXP por 2h" },
      // Proteina Zika: +2 permanente em todos os 5 atributos, limitada a 3 mascotes por jogador.
      MASCOT_BUFF_STAT:  { type: "STAT_BOOST",  hours: 0, label: "Proteina Zika - +2 permanente em todos os atributos" },
      // 🍯 Bala de Mel: felicidade vai para 100 imediatamente + humor HAPPY
      MASCOT_BUFF_HAPPY: { type: "HAPPINESS",   hours: 0, label: "Bala de Mel — felicidade máxima instantânea" },
      // 🍀 Amuleto da Sorte: chance dobrada de loot raro em expedições por 6h
      MASCOT_BUFF_LUCK:  { type: "LUCK_BOOST",  hours: 6, label: "Amuleto da Sorte — loot raro dobrado por 6h" },
      // 💧 Água Fresca: sorteia uma nova personalidade, sempre diferente da atual
      MASCOT_BUFF_MOOD:  { type: "MOOD_RESET",  hours: 0, label: "Água Fresca — nova personalidade" },
      ANTIDOTE:          { type: "ANTIDOTE", hours: 0, label: "Antídoto — cura a doença imediatamente" },
      // Age na conta inteira: o mascote selecionado é só o ponto de uso.
      FIRST_AID_KIT:     { type: "FIRST_AID_KIT", hours: 0, label: "Kit de Primeiros Socorros — cura a doença de todos os mascotes" },
    };

    const config = BUFF_CONFIG[inventoryItem.item.type];
    if (!config) return { error: "Este item nao e um buff." };

    if (inventoryItem.item.type === "MASCOT_BUFF_STAT") {
      // Rastreamento confiável via MascotBuff (expiresAt permanente = 2099)
      // Cada mascote pode receber até 3 doses de Proteína Zika
      const proteinDosesOnThisMascot = await prisma.mascotBuff.count({
        where: {
          mascotId,
          type: "STAT_BOOST",
          expiresAt: { gt: new Date("2090-01-01") }, // marcador permanente
        },
      });
      if (proteinDosesOnThisMascot >= 3) {
        return { error: "Este mascote ja recebeu o limite de 3 doses de Proteina Zika." };
      }
    }

    const itemMeta = inventoryItem.item.metadata as { buffHours?: number } | null;
    const effectiveHours = itemMeta?.buffHours ?? config.hours;
    const expiresAt = new Date(Date.now() + effectiveHours * 3_600_000);

    // Verifica se há EXP_BOOST ativo para informar o cliente que será substituído
    let replacedExistingBuff = false;
    let personalityChange: { from: string; to: string } | undefined;
    if (config.type === "EXP_BOOST") {
      const existing = await prisma.mascotBuff.findFirst({ where: { mascotId, type: "EXP_BOOST", expiresAt: { gt: new Date() } } });
      if (existing) replacedExistingBuff = true;
    }

    await prisma.$transaction(async (tx) => {
      // Remove 1 do inventário
      await tx.playerInventory.update({
        where: { playerId_itemId: { playerId: player.id, itemId } },
        data: consumeOne(bound),
      });

      if (config.type === "ANTIDOTE") {
        if (!mascot.diseasedAt) throw new Error("Este mascote não está doente.");
        await tx.mascot.update({ where: { id: mascotId }, data: { diseasedAt: null, diseaseLastSpreadAt: null, mood: "NEUTRAL" } });
      } else if (config.type === "FIRST_AID_KIT") {
        const doentes = await tx.mascot.findMany({
          where: { playerId: player.id, diseasedAt: { not: null } },
          select: { id: true, isEquipped: true },
        });
        if (doentes.length === 0) throw new Error("Nenhum mascote seu está doente.");
        // Curados voltam com fome: o relógio de alimentação recua até a faixa
        // "faminto" (12h para mascote equipado, 60h para quem está no banco).
        const agora = Date.now();
        for (const curado of doentes) {
          await tx.mascot.update({
            where: { id: curado.id },
            data: {
              diseasedAt: null,
              diseaseLastSpreadAt: null,
              mood: "NEUTRAL",
              lastFedAt: new Date(agora - (curado.isEquipped ? 13 : 65) * 60 * 60_000),
            },
          });
        }
      } else if (config.type === "MOOD_RESET") {
        // Nova personalidade aleatória, nunca igual à ativa. Atributos e nível não mudam.
        if (mascot.arenaState !== "FREE") throw new Error("Mascote deve estar livre para usar a Água Fresca.");
        const options = PERSONALITIES.filter((p) => p !== mascot.personality);
        const personality = options[Math.floor(Math.random() * options.length)];
        await tx.mascot.update({ where: { id: mascotId }, data: { personality } });
        personalityChange = { from: mascot.personality, to: personality };
        await tx.mascotEvent.create({ data: { mascotId, emoji: "💧", description: `Água Fresca usada! A personalidade mudou de ${PERSONALITY_LABEL[mascot.personality as keyof typeof PERSONALITY_LABEL] ?? mascot.personality} para ${PERSONALITY_LABEL[personality]}.` } });
      } else if (config.type === "HAPPINESS") {
        await tx.mascot.update({ where: { id: mascotId }, data: { happiness: 100, mood: "HAPPY" } });
      } else if (config.type === "STAT_BOOST") {
        await tx.mascot.update({
          where: { id: mascotId },
          data: {
            statForce: { increment: 2 }, statAgility: { increment: 2 },
            statCharisma: { increment: 2 }, statInstinct: { increment: 2 }, statVitality: { increment: 2 }
          }
        });
      }

      // Salva buff com expiração (para EXP_BOOST e LUCK_BOOST)
      // EXP_BOOST substitui qualquer buff ativo do mesmo tipo (sem acúmulo)
      // STAT_BOOST também grava com expiresAt permanente (2099) como marcador confiável de limite
      if (config.hours > 0 && config.type !== "ANTIDOTE" && config.type !== "FIRST_AID_KIT") {
        if (config.type === "EXP_BOOST") {
          // Apaga buff anterior antes de criar novo (sem acúmulo de Vitaminas)
          await tx.mascotBuff.deleteMany({ where: { mascotId, type: "EXP_BOOST" } });
        }
        await tx.mascotBuff.create({ data: { mascotId, type: config.type, expiresAt } });
      } else if (config.type === "STAT_BOOST") {
        await tx.mascotBuff.create({
          data: { mascotId, type: "STAT_BOOST", expiresAt: new Date("2099-12-31T23:59:59Z") }
        });
      }

      // Log evento
      await tx.mascotEvent.create({ data: { mascotId, emoji: "✨", description: `Usou ${config.label}!` } });
    });

    if (inventoryItem.item.type === "MASCOT_BUFF_STAT") void bumpRecap(player.id, { proteinsUsed: 1 });

    const honeyOutcome = inventoryItem.item.type === "MASCOT_BUFF_HAPPY"
      ? await maybeTriggerHoneyFriendship(mascotId, player.id).catch(() => null)
      : null;

    revalidate(player.id);
    return { replacedExistingBuff, honeyOutcome, personalityChange };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function useMegaStoneAction(mascotId: string, inventoryKey: string): Promise<{ error?: string; megaName?: string }> {
  try {
    const { itemId, bound } = parseInventoryKey(inventoryKey);
    const user = await getSessionUser();
    if (!user) return { error: "NÃ£o autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nÃ£o encontrado." };

    const [mascot, inventoryItem] = await Promise.all([
      prisma.mascot.findUnique({
        where: { id: mascotId },
        select: {
          id: true, playerId: true, pokemonId: true, nickname: true, level: true,
          arenaState: true, megaEvolvedAt: true,
          expeditions: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
        },
      }),
      prisma.playerInventory.findUnique({
        where: { playerId_itemId: { playerId: player.id, itemId } },
        include: { item: true },
      }),
    ]);

    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote nÃ£o encontrado." };
    if (!inventoryItem || inventoryItem.quantity <= 0) return { error: "VocÃª nÃ£o tem esta pedra." };
    if (!isMegaStoneType(inventoryItem.item.type)) return { error: "Este item nÃ£o Ã© uma Pedra de Mega EvoluÃ§Ã£o." };
    if (mascot.megaEvolvedAt) return { error: "Este mascote jÃ¡ despertou uma Mega EvoluÃ§Ã£o." };
    if (mascot.arenaState !== "FREE" || mascot.expeditions.length > 0) {
      return { error: "O mascote precisa estar livre para Mega Evoluir." };
    }

    const stone = getMegaStoneByType(inventoryItem.item.type);
    if (!stone) return { error: "Pedra de Mega EvoluÃ§Ã£o nÃ£o configurada." };
    if (mascot.pokemonId !== stone.compatiblePokemonId) {
      return { error: `${inventoryItem.item.name} sÃ³ pode ser usada em ${stone.compatiblePokemonName}.` };
    }
    if (mascot.level < stone.minLevel) {
      return { error: `${stone.compatiblePokemonName} precisa estar no Nv.${stone.minLevel} ou maior.` };
    }

    const statBonus = stone.statBonus ?? MEGA_STAT_BONUS;

    await prisma.$transaction(async (tx) => {
      await tx.playerInventory.update({
        where: { playerId_itemId: { playerId: player.id, itemId } },
        data: consumeOne(bound),
      });
      await tx.mascot.update({
        where: { id: mascot.id },
        data: {
          pokemonId: stone.megaPokemonId,
          megaEvolvedFromPokemonId: stone.compatiblePokemonId,
          megaStoneItemId: itemId,
          megaEvolvedAt: new Date(),
          statForce: { increment: statBonus },
          statAgility: { increment: statBonus },
          statCharisma: { increment: statBonus },
          statInstinct: { increment: statBonus },
          statVitality: { increment: statBonus },
        },
      });
      await tx.mascotEvent.create({
        data: {
          mascotId: mascot.id,
          emoji: "🔮",
          description: `${mascot.nickname ?? stone.compatiblePokemonName} usou ${stone.stoneName} e despertou ${stone.megaPokemonName}: +${statBonus} em todos os atributos.`,
        },
      });
    });

    await publishLeagueTicker({
      type: "MEGA_EVOLUTION",
      message: `${player.displayName} mega evoluiu ${mascot.nickname ?? stone.compatiblePokemonName} para ${stone.megaPokemonName}!`,
      href: `/jogadores/${player.id}`,
      eventKey: `mega-evolution:${mascot.id}`,
      priority: 7,
      ttlHours: 18,
    });
    revalidate(player.id);
    return { megaName: stone.megaPokemonName };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao usar Pedra de Mega EvoluÃ§Ã£o." };
  }
}

// Reversor de Mega: desfaz a Mega Evolução (a pedra já foi gasta ao evoluir; aqui o vínculo com ela é apagado)
// e devolve o mascote à forma anterior, removendo o bônus de atributos concedido pela Mega.
export async function useMegaReverterAction(mascotId: string, inventoryKey: string): Promise<{ error?: string; baseName?: string }> {
  try {
    const { itemId, bound } = parseInventoryKey(inventoryKey);
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };

    const baseName = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`mega-reverter:${mascotId}`}))`;
      const [mascot, inv] = await Promise.all([
        tx.mascot.findUnique({
          where: { id: mascotId },
          select: {
            id: true, playerId: true, pokemonId: true, nickname: true, arenaState: true, bazarListed: true,
            megaEvolvedAt: true, megaEvolvedFromPokemonId: true, abilityChoice: true, hiddenAbilityUnlocked: true,
            statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true,
            expeditions: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
          },
        }),
        tx.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId } }, include: { item: true } }),
      ]);
      if (!mascot || mascot.playerId !== player.id) throw new Error("Mascote não encontrado.");
      if (!inv || inv.quantity <= 0 || inv.item.type !== "MEGA_REVERTER") throw new Error("Você não tem o Reversor de Mega.");
      if (!mascot.megaEvolvedAt || !mascot.megaEvolvedFromPokemonId) throw new Error("Este mascote não está Mega Evoluído.");
      if (mascot.arenaState !== "FREE" || mascot.expeditions.length > 0) throw new Error("O mascote precisa estar livre para ser revertido.");
      if (mascot.bazarListed) throw new Error("Retire o mascote do Bazar antes de reverter a Mega.");

      const bonus = getMegaStoneForMegaPokemon(mascot.pokemonId)?.statBonus ?? MEGA_STAT_BONUS;
      const back = mascot.megaEvolvedFromPokemonId;
      const abilityOk = mascot.abilityChoice === null || availableAbilities(back, mascot.hiddenAbilityUnlocked, "REAL").includes(mascot.abilityChoice);
      await tx.playerInventory.update({ where: { playerId_itemId: { playerId: player.id, itemId } }, data: consumeOne(bound) });
      await tx.mascot.update({
        where: { id: mascot.id },
        data: {
          pokemonId: back,
          megaEvolvedFromPokemonId: null,
          megaStoneItemId: null,
          megaEvolvedAt: null,
          ...(abilityOk ? {} : { abilityChoice: null }),
          statForce: Math.max(1, mascot.statForce - bonus),
          statAgility: Math.max(1, mascot.statAgility - bonus),
          statCharisma: Math.max(1, mascot.statCharisma - bonus),
          statInstinct: Math.max(1, mascot.statInstinct - bonus),
          statVitality: Math.max(1, mascot.statVitality - bonus),
        },
      });
      await tx.mascotEvent.create({
        data: { mascotId: mascot.id, emoji: "↩️", description: `Reversor de Mega usado: a Mega Evolução foi desfeita e o mascote voltou a ser ${getPokemonName(back)} (-${bonus} em todos os atributos).` },
      });
      return getPokemonName(back);
    });
    revalidate(player.id);
    return { baseName };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao usar o Reversor de Mega." };
  }
}

// Escolhe o tipo do mascote com uma habilidade de tipo à escolha (Multitype/RKS System). null volta ao tipo original.
export async function setMascotAbilityTypeAction(mascotId: string, type: string | null): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const mascot = await prisma.mascot.findUnique({ where: { id: mascotId }, select: { id: true, playerId: true, pokemonId: true, hiddenAbilityUnlocked: true, abilityChoice: true } });
    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote não encontrado." };
    const { TYPE_LABELS_PT } = await import("@/lib/mascot-data");
    if (type !== null) {
      if (!Object.keys(TYPE_LABELS_PT).includes(type)) return { error: "Tipo inválido." };
      const slug = resolveAbilitySlug({ pokemonId: mascot.pokemonId, choice: mascot.abilityChoice, hiddenUnlocked: mascot.hiddenAbilityUnlocked, mode: "REAL" });
      if (getAbilityInfo(slug)?.effectCode !== "TIPO_ESCOLHIDO") return { error: "A habilidade equipada não permite escolher o tipo." };
    }
    await prisma.mascot.update({ where: { id: mascot.id }, data: { abilityTypeChoice: type } });
    revalidate(player.id);
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao escolher o tipo." };
  }
}

// Escolhe a habilidade em uso (a oculta só com o TM). null volta ao padrão da espécie.
export async function setMascotAbilityAction(mascotId: string, abilitySlug: string | null): Promise<{ error?: string; ability?: string | null }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const mascot = await prisma.mascot.findUnique({
      where: { id: mascotId },
      select: { id: true, playerId: true, pokemonId: true, hiddenAbilityUnlocked: true },
    });
    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote não encontrado." };
    if (abilitySlug !== null && !availableAbilities(mascot.pokemonId, mascot.hiddenAbilityUnlocked, "REAL").includes(abilitySlug)) {
      return { error: "Esta habilidade não está disponível para o mascote (a oculta exige o TM)." };
    }
    // Trocar de habilidade remove o tipo escolhido (Multitype/RKS System).
    await prisma.mascot.update({ where: { id: mascot.id }, data: { abilityChoice: abilitySlug, abilityTypeChoice: null } });
    revalidate(player.id);
    return { ability: abilitySlug };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao trocar a habilidade." };
  }
}

// TM de habilidade oculta: libera a oculta da espécie para este mascote (uma vez).
export async function useAbilityTmAction(mascotId: string, inventoryKey: string): Promise<{ error?: string; abilityName?: string }> {
  try {
    const { itemId, bound } = parseInventoryKey(inventoryKey);
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };

    const [mascot, inventoryItem] = await Promise.all([
      prisma.mascot.findUnique({
        where: { id: mascotId },
        select: { id: true, playerId: true, pokemonId: true, nickname: true, hiddenAbilityUnlocked: true },
      }),
      prisma.playerInventory.findUnique({
        where: { playerId_itemId: { playerId: player.id, itemId } },
        include: { item: true },
      }),
    ]);
    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote não encontrado." };
    if (!inventoryItem || inventoryItem.quantity <= 0) return { error: "Você não tem este TM." };
    const abilityKey = inventoryItem.item.type === "ABILITY_TM" ? readAbilityTmKey(inventoryItem.item.metadata) : null;
    if (!abilityKey) return { error: "Este item não é um TM de habilidade." };
    const info = getAbilityInfo(abilityKey);
    if (!info) return { error: "Habilidade do TM não configurada." };
    if (mascot.hiddenAbilityUnlocked) return { error: "Este mascote já desbloqueou a habilidade oculta." };
    if (!canLearnAbilityTm({ pokemonId: mascot.pokemonId, abilityKey, hiddenUnlocked: false })) {
      return { error: `${inventoryItem.item.name} só funciona em mascotes que têm ${info.name} como habilidade oculta.` };
    }

    await prisma.$transaction(async (tx) => {
      // Atômico: só consome se o mascote ainda não tinha desbloqueado e o TM ainda existe.
      const unlocked = await tx.mascot.updateMany({
        where: { id: mascot.id, playerId: player.id, hiddenAbilityUnlocked: false },
        data: { hiddenAbilityUnlocked: true },
      });
      if (unlocked.count !== 1) throw new Error("A habilidade oculta deste mascote já foi desbloqueada.");
      const consumed = await tx.playerInventory.updateMany({
        where: { playerId: player.id, itemId, quantity: { gt: 0 } },
        data: consumeOne(bound),
      });
      if (consumed.count !== 1) throw new Error("Este TM já foi consumido em outra ação.");
      await tx.mascotEvent.create({
        data: {
          mascotId: mascot.id,
          emoji: "💿",
          description: `${mascot.nickname ?? getPokemonName(mascot.pokemonId)} aprendeu a habilidade oculta ${info.name} com o ${inventoryItem.item.name}.`,
        },
      });
    });
    revalidate(player.id);
    return { abilityName: info.name };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao usar o TM." };
  }
}

// ── Novos itens especiais ─────────────────────────────────────────────────────

export async function useLuckyEggAction(mascotId: string, bound = false): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    // Consome 1 do inventário
    const shopItem = await prisma.shopItem.findFirst({ where: { type: "LUCKY_EGG", active: true }, select: { id: true } });
    if (!shopItem) return { error: "Item nao encontrado na loja." };
    const inv = await prisma.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } } });
    if (!inv || inv.quantity < 1) return { error: "Você não tem Ovo da Sorte no inventário." };
    await applyLuckyEgg(player.id, mascotId);
    await prisma.playerInventory.update({ where: { id: inv.id }, data: consumeOne(bound) });
    revalidate(player.id); return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function useWeaknessPolicyAction(mascotId: string, bound = false): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const shopItem = await prisma.shopItem.findFirst({ where: { type: "WEAKNESS_POLICY", active: true }, select: { id: true, name: true } });
    if (!shopItem) return { error: "Item nao encontrado na loja." };
    const [inv, mascot] = await Promise.all([
      prisma.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } } }),
      prisma.mascot.findFirst({
        where: { id: mascotId, playerId: player.id },
        select: { id: true, pokemonId: true, nickname: true, arenaState: true, restingUntil: true },
      }),
    ]);
    if (!inv || inv.quantity < 1) return { error: "Você não tem Política de Fraqueza no inventário." };
    if (!mascot) return { error: "Mascote não encontrado." };
    const mascotName = mascot.nickname ?? getPokemonName(mascot.pokemonId);
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.playerInventory.updateMany({
        where: { id: inv.id, quantity: { gt: 0 } },
        data: consumeOne(bound),
      });
      if (consumed.count !== 1) throw new Error("A Política de Fraqueza já foi consumida em outra ação.");
      await applyWeaknessPolicy(player.id, mascotId, tx);
      await recordPlayerActivity(tx, {
        playerId: player.id,
        actorUserId: user.id,
        category: "ARENA",
        action: "ARENA_ITEM_USED",
        summary: `${shopItem.name} usada em ${mascotName}: recuperação imediata da Arena Z`,
        source: "ARENA_Z_WEAKNESS_POLICY",
        entityType: "mascot",
        entityId: mascot.id,
        amount: -1,
        unit: "ITEM",
        before: {
          inventoryQuantity: inv.quantity,
          arenaState: mascot.arenaState,
          restingUntil: mascot.restingUntil?.toISOString() ?? null,
        },
        after: { inventoryQuantity: inv.quantity - 1, arenaState: "FREE", restingUntil: null },
        metadata: { itemId: shopItem.id, itemName: shopItem.name, itemType: "WEAKNESS_POLICY" },
      });
    });
    revalidate(player.id); return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function usePicnicBasketAction(bound = false): Promise<{ error?: string; mascotCount?: number }> {
  try {
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const shopItem = await prisma.shopItem.findFirst({ where: { type: "PICNIC_BASKET", active: true }, select: { id: true } });
    if (!shopItem) return { error: "Item nao encontrado na loja." };
    const inv = await prisma.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } } });
    if (!inv || inv.quantity < 1) return { error: "Você não tem Cesta de Piquenique no inventário." };
    const count = await applyPicnicBasket(player.id);
    await prisma.playerInventory.update({ where: { id: inv.id }, data: consumeOne(bound) });
    revalidate(player.id); return { mascotCount: count };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function useNeutralizationZoneAction(bound = false): Promise<{ error?: string; until?: string }> {
  try {
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const shopItem = await prisma.shopItem.findFirst({ where: { type: NEUTRALIZATION_ZONE_TYPE as never, active: true }, select: { id: true } });
    if (!shopItem) return { error: "Item nao encontrado na loja." };
    const inv = await prisma.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } } });
    if (!inv || inv.quantity < 1) return { error: "Você não tem Zona de Neutralização no inventário." };
    const now = new Date();
    const today = brtDayKey(now);
    const until = new Date(now.getTime() + NEUTRALIZATION_ZONE_HOURS * 3_600_000);
    const boundUsed = bound && inv.boundQuantity > 0;
    await prisma.$transaction(async (tx) => {
      // Guarda atômica: só ativa se não houve uso hoje (BRT) e não há proteção em curso. Duas abas = um uso.
      const activated = await tx.player.updateMany({
        where: {
          id: player.id,
          AND: [
            { OR: [{ arenaNeutralizationDay: null }, { arenaNeutralizationDay: { not: today } }] },
            { OR: [{ arenaNeutralizedUntil: null }, { arenaNeutralizedUntil: { lte: now } }] },
          ],
        },
        data: { arenaNeutralizedUntil: until, arenaNeutralizationDay: today },
      });
      if (activated.count !== 1) {
        const cur = await tx.player.findUnique({ where: { id: player.id }, select: { arenaNeutralizedUntil: true } });
        if (isNeutralized(cur?.arenaNeutralizedUntil, now.getTime()))
          throw new Error(`Você já está protegido! A Zona de Neutralização está ativa e termina em ${formatProtectionLeft(cur!.arenaNeutralizedUntil!, now.getTime())}. Nenhum item foi gasto.`);
        throw new Error("Você já usou a Zona de Neutralização hoje (1 uso por dia). Ela volta a ficar disponível à meia-noite, horário de Brasília. Nenhum item foi gasto.");
      }
      const consumed = await tx.playerInventory.updateMany({ where: { id: inv.id, quantity: { gt: 0 } }, data: consumeOne(boundUsed) });
      if (consumed.count !== 1) throw new Error("Você não tem Zona de Neutralização no inventário.");
    });
    revalidateTag("arena-active-teams");
    revalidatePath("/arena-z");
    revalidate(player.id);
    return { until: until.toISOString() };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function useVacationTicketAction(mascotId: string, bound = false): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const shopItem = await prisma.shopItem.findFirst({ where: { type: "VACATION_TICKET", active: true }, select: { id: true } });
    if (!shopItem) return { error: "Item nao encontrado na loja." };
    const inv = await prisma.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } } });
    if (!inv || inv.quantity < 1) return { error: "Você não tem Ticket de Férias no inventário." };
    // Consome o ticket ANTES, com guarda de saldo: dois usos simultâneos (mascotes diferentes) não passam com 1 ticket só,
    // e o estoque nunca fica negativo. Se as férias não puderem começar, devolve o ticket.
    // Se o vinculado foi escolhido, guarda se ele de fato existia para devolver do mesmo tipo.
    const boundUsed = bound && inv.boundQuantity > 0;
    const consumed = await prisma.playerInventory.updateMany({ where: { id: inv.id, quantity: { gt: 0 } }, data: consumeOne(boundUsed) });
    if (consumed.count !== 1) return { error: "Você não tem Ticket de Férias no inventário." };
    try {
      await applyVacationTicket(player.id, mascotId);
    } catch (err) {
      await prisma.playerInventory.update({
        where: { id: inv.id },
        data: boundUsed ? { quantity: { increment: 1 }, boundQuantity: { increment: 1 } } : { quantity: { increment: 1 } },
      });
      throw err;
    }
    revalidate(player.id); return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function claimVacationAction(expeditionId: string): Promise<{ error?: string; reward?: { expBonus: number; gotEgg: boolean; eggType?: "RARE" | "COMMON" | null } }> {
  try {
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const reward = await claimVacation(player.id, expeditionId);
    revalidate(player.id); return { reward };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function useXpShareAction(mascotId: string, inventoryKey: string): Promise<{ error?: string }> {
  try {
    const { itemId, bound } = parseInventoryKey(inventoryKey);
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const shopItem = await prisma.shopItem.findFirst({
      where: { id: itemId, type: { in: ["XP_SHARE", "XP_SHARE_TEAM"] }, active: true },
      select: { id: true, type: true },
    });
    if (!shopItem) return { error: "Item nao encontrado na loja." };
    const inv = await prisma.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } } });
    if (!inv || inv.quantity < 1) return { error: "Você não tem Compartilhador de XP no inventário." };
    const previous = await prisma.mascotBuff.findFirst({
      where: {
        type: { in: ["XP_SHARE", "XP_SHARE_TEAM"] },
        mascot: { playerId: player.id },
        expiresAt: { gt: new Date("2090-01-01") },
      },
      select: { type: true, accountBound: true },
    });
    await applyXpShare(player.id, mascotId, shopItem.type as "XP_SHARE" | "XP_SHARE_TEAM", bound && inv.boundQuantity > 0);
    await prisma.$transaction(async (tx) => {
      await tx.playerInventory.update({ where: { id: inv.id }, data: consumeOne(bound) });
      if (previous) {
        const previousItem = await tx.shopItem.findFirst({
          where: { type: previous.type as "XP_SHARE" | "XP_SHARE_TEAM", active: true },
          select: { id: true },
        });
        if (previousItem) {
          await tx.playerInventory.upsert({
            where: { playerId_itemId: { playerId: player.id, itemId: previousItem.id } },
            update: previous.accountBound ? { quantity: { increment: 1 }, boundQuantity: { increment: 1 } } : { quantity: { increment: 1 } },
            create: { playerId: player.id, itemId: previousItem.id, quantity: 1, boundQuantity: previous.accountBound ? 1 : 0 },
          });
        }
      }
    });
    revalidate(player.id); return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function removeXpShareAction(mascotId: string): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const { type: removedType, accountBound } = await removeXpShare(player.id, mascotId);
    // Devolve o item ao inventário do jogador
    const shopItem = await prisma.shopItem.findFirst({
      where: { type: removedType as "XP_SHARE" | "XP_SHARE_TEAM", active: true },
      select: { id: true },
    });
    if (shopItem) {
      await prisma.playerInventory.upsert({
        where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } },
        update: accountBound ? { quantity: { increment: 1 }, boundQuantity: { increment: 1 } } : { quantity: { increment: 1 } },
        create: { playerId: player.id, itemId: shopItem.id, quantity: 1, boundQuantity: accountBound ? 1 : 0 },
      });
    }
    revalidate(player.id); return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

type RainbowFeatherComparisonSnapshot = {
  name: string;
  pokemonName: string;
  level: number;
  personality: string;
  statForce: number;
  statAgility: number;
  statCharisma: number;
  statInstinct: number;
  statVitality: number;
};

export async function useRainbowFeatherAction(mascotId: string, inventoryKey: string): Promise<{
  error?: string;
  statRange?: string;
  comparison?: { before: RainbowFeatherComparisonSnapshot; after: RainbowFeatherComparisonSnapshot };
}> {
  try {
    const { itemId, bound } = parseInventoryKey(inventoryKey);
    const user = await getSessionUser(); if (!user) return { error: "Nao autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil nao encontrado." };
    const shopItem = await prisma.shopItem.findFirst({
      where: { id: itemId, type: "RAINBOW_FEATHER" },
      select: { id: true, metadata: true, rarity: true },
    });
    if (!shopItem) return { error: "Item nao encontrado na loja." };
    const isAdminLabFeather = shopItem.id === ADMIN_LAB_RAINBOW_FEATHER_ID;
    const inv = await prisma.playerInventory.findUnique({ where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } } });
    if (!inv || inv.quantity < 1) return { error: "Você não tem Pena Arco-Íris no inventário." };
    const featherMeta = shopItem.metadata as { eggTier?: "COMMON" | "RARE" | "EVENT" | "SPECIAL" | "LAB"; commonSpeciesOnly?: boolean } | null;
    const metadataTier = featherMeta?.eggTier;
    const eggTier = metadataTier ?? (
      shopItem.rarity === "LEGENDARY" || shopItem.rarity === "MYTHIC" || shopItem.rarity === "RELIC" ? "LAB"
      : shopItem.rarity === "EPIC" ? "SPECIAL"
      : shopItem.rarity === "RARE" ? "RARE"
      : "COMMON"
    );
    const result = await prisma.$transaction(async (tx) => {
      // Serializa o uso por mascote entre cliques, abas e instâncias da Vercel.
      // Sem isto, duas transações podem ler o mesmo saldo antes de qualquer uma concluir.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`rainbow-feather:${mascotId}`}))`;
      // Janela curta apenas para absorver duplo-envio acidental (duplo-clique /
      // retry de rede) do MESMO uso. Usos sequenciais intencionais de outra Pena
      // no mesmo mascote são permitidos — a UI já exige duas confirmações e
      // desabilita o botão durante o processamento.
      const duplicateWindow = new Date(Date.now() - 5 * 1000);
      const recentUse = await tx.mascotEvent.findFirst({
        where: {
          mascotId,
          createdAt: { gte: duplicateWindow },
          description: { startsWith: "Pena Arco-Íris usada!" },
        },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      });
      if (recentUse) throw new Error("Este uso da Pena Arco-Íris acabou de ser processado. Tente novamente em alguns segundos.");
      const currentInventory = await tx.playerInventory.findUnique({ where: { id: inv.id } });
      if (!currentInventory || currentInventory.quantity < 1) throw new Error("Você não tem Pena Arco-Íris no inventário.");
      if (isAdminLabFeather) {
        const marked = await tx.player.updateMany({
          where: { id: player.id, adminLabFeatherUsedAt: null },
          data: { adminLabFeatherUsedAt: new Date() },
        });
        if (marked.count !== 1) throw new Error("Esta Pena especial só pode ser usada uma vez por conta.");
      }
      if (featherMeta?.commonSpeciesOnly) {
        // Penas não-Potentes só servem para espécies de crescimento padrão (x1.0).
        const target = await tx.mascot.findUnique({ where: { id: mascotId }, select: { pokemonId: true } });
        if (!target || getMascotStatusGrowthMultiplier(target.pokemonId) !== 1) {
          throw new Error("Esta pena só pode ser usada em mascotes de raridade comum. Para lendários, pseudo-lendários e paradoxos, use uma Pena Potente.");
        }
      }
      const reset = await applyRainbowFeather(player.id, mascotId, eggTier, tx, isAdminLabFeather);
      await tx.playerInventory.update({
        where: { id: inv.id },
        data: consumeOne(bound),
      });
      await tx.mascotEvent.create({
        data: {
          mascotId,
          emoji: "🌈",
          description: `Pena Arco-Íris usada! O mascote voltou para ${getPokemonName(reset.basePokemonId)} no nível 1, com personalidade e atributos sorteados novamente no intervalo ${reset.statMin}–${reset.statMax}.`,
        },
      });
      return reset;
    });
    const featherTier = { COMMON: "feathersCommon", RARE: "feathersRare", SPECIAL: "feathersSpecial", LAB: "feathersLab", EVENT: "feathersEvent" } as const;
    void bumpRecap(player.id, { feathersUsed: 1, [featherTier[eggTier as keyof typeof featherTier] ?? "feathersCommon"]: 1 });
    revalidate(player.id);
    return {
      statRange: `${result.statMin}–${result.statMax}`,
      comparison: result.comparison,
    };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

// Admin: limpa todas as expedições ativas de um jogador (para corrigir bugs)
export async function adminClearExpeditionsAction(playerId: string): Promise<{ error?: string; cleared: number }> {
  try {
    await requireAdmin();
    const result = await prisma.mascotExpedition.updateMany({
      where: { mascot: { playerId }, status: "ACTIVE" },
      data: { status: "CLAIMED", rewardJson: { type: "NOTHING" } }
    });
    revalidate(playerId);
    return { cleared: result.count };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro.", cleared: 0 }; }
}

// Admin: disparar eventos sociais entre mascotes
export async function adminTriggerSocialEventsAction(): Promise<{ error?: string; summary?: { battles: number; friendships: number; events: string[] } }> {
  try {
    await requireAdmin();
    const summary = await triggerSocialEvents();
    revalidate();
    return { summary };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

// Admin: dar ovo a um jogador
export async function grantEggToPlayer(playerId: string, eggType: string, bonusPct = 0): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user || (user.role !== "ADMIN" && user.role !== "SUPER_ADMIN")) return { error: "Sem permissão." };
    const mappedType = eggType === "EGG_LAB" ? "LAB" : eggType;
    await prisma.mascotEgg.create({
      data: {
        playerId,
        type: mappedType as import("@prisma/client").EggType,
        origin: "Admin",
        hatchRarityBonusPct: Math.max(0, Math.min(100, Number(bonusPct) || 0)),
      },
    });
    revalidate(playerId);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

// ── Carregamento sob demanda de um mascote do banco ─────────────────────────
// Chamado pelo cliente apenas ao clicar no mascote, evitando carregar todos.
export async function getBankMascotsPageAction(input?: {
  page?: number;
  search?: string;
  type?: string;
  ocup?: string;
  rank?: string;
  perf?: string;
  rarity?: string;
  personality?: string;
  origin?: string;
  season?: string;
  sort?: string;
  focusMascotId?: string;
}): Promise<{
  error?: string;
  data?: {
    /** Tipos de ovo de origem presentes no banco (para o filtro), + se há sem origem. */
    originTypes?: string[];
    hasUnknownOrigin?: boolean;
    mascots: {
      id: string;
      pokemonId: number;
      speciesNameOverride: string | null;
      primaryTypeOverride: string | null;
      secondaryTypeOverride: string | null;
      staticSpriteUrlOverride: string | null;
      animatedSpriteUrlOverride: string | null;
      nickname: string | null;
      level: number;
      mood: string;
      isShiny: boolean;
      arenaState: string;
      bazarListed: boolean;
      injuredAt: Date | null;
      restingUntil: Date | null;
      hatchedFromEggType: string | null;
      hatchedFromEggOrigin: string | null;
      labStars: number;
      lastFedAt: Date | null;
      lastInteractedAt: Date | null;
      lastPlayedAt: Date | null;
      lastPettedAt: Date | null;
      socialCooldownUntil: Date | null;
      ivRating: string | null;
      ivScore: number | null;
      performanceTag: string;
      expeditions: { id: string; finishAt: Date; status: string }[];
      buffs: { id: string }[];
      statForce: number;
      statAgility: number;
      statCharisma: number;
      statInstinct: number;
      statVitality: number;
    }[];
    total: number;
    page: number;
    pageSize: number;
  };
}> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    await cleanupExpiredArenaResting(player.id).catch(() => null);

    const page = Math.max(1, Math.min(999, Math.floor(input?.page ?? 1)));
    const search = (input?.search ?? "").trim();
    const type = (input?.type ?? "").trim().toLowerCase();
    const ocup = (input?.ocup ?? "all").trim().toLowerCase();
    const rank = (input?.rank ?? "").trim();
    const perf = (input?.perf ?? "").trim();
    const rarity = (input?.rarity ?? "").trim();
    const personality = (input?.personality ?? "").trim().toUpperCase();
    const origin = (input?.origin ?? "").trim();
    const sort = (input?.sort ?? "").trim();
    const focusMascotId = (input?.focusMascotId ?? "").trim();
    const now = new Date();

    const seasonWhere = await playerSeasonFilter(player.id);
    const and: Prisma.MascotWhereInput[] = [
      { playerId: player.id },
      { isFavorite: false },
      { isEquipped: false },
      seasonWhere,
    ];
    const season = Number(input?.season);
    if (Number.isInteger(season) && season > 0) and.push({ season });
    if (focusMascotId) and.push({ id: focusMascotId });

    // Filtro de análise/ranking do Laboratório
    if (rank === "analyzed") and.push({ analyzedAt: { not: null } });
    else if (rank === "unanalyzed") and.push({ analyzedAt: null });
    else if (["SSS", "SS", "S", "A", "B", "C", "D", "E"].includes(rank)) and.push({ ivRating: rank });

    // Filtro de marcador de desempenho (Forte/Neutro/Ruim/Péssimo)
    if (["FORTE", "NEUTRO", "RUIM", "PESSIMO"].includes(perf)) and.push({ performanceTag: perf });

    // Filtro por raridade da espécie (Lendário, Mítico, Paradoxal, etc.).
    if (["MEGA", "LEGENDARY", "MYTHICAL", "ULTRA_BEAST", "PSEUDO_LEGENDARY", "PARADOX"].includes(rarity)) {
      const rarityIds = getPokemonIdsByRarity(rarity as Parameters<typeof getPokemonIdsByRarity>[0]);
      and.push(rarityIds.length > 0 ? { pokemonId: { in: rarityIds } } : { id: "__no_match__" });
    }

    if (rarity === "SHINY") and.push({ isShiny: true });

    // Filtro por personalidade do mascote (usa a lista canônica — inclui as novas).
    if (Object.prototype.hasOwnProperty.call(PERSONALITY_LABEL, personality)) {
      and.push({ personality: personality as never });
    }

    // Filtro por origem de ovo (tipo do ovo de onde o mascote nasceu).
    if (origin === "__none__") and.push({ hatchedFromEggType: null });
    else if (origin) and.push({ hatchedFromEggType: origin as never });

    if (search) {
      const pokemonIds = findPokemonIdsBySearch(search);
      // O banco faz busca case-insensitive, mas nao remove acentos/pontuacao.
      // Normalizamos os apelidos em memoria para que a mesma busca tolerante
      // usada nos nomes das especies tambem funcione nos apelidos.
      const normalizedSearch = normalizeMascotSearch(search);
      const nicknameCandidates = await prisma.mascot.findMany({
        where: { playerId: player.id, isFavorite: false, isEquipped: false, nickname: { not: null } },
        select: { id: true, nickname: true },
      });
      const nicknameIds = nicknameCandidates
        .filter((mascot) => normalizeMascotSearch(mascot.nickname ?? "").includes(normalizedSearch))
        .map((mascot) => mascot.id);
      and.push({
        OR: [
          { nickname: { contains: search, mode: "insensitive" } },
          ...(nicknameIds.length > 0 ? [{ id: { in: nicknameIds } }] : []),
          ...(pokemonIds.length > 0 ? [{ pokemonId: { in: pokemonIds } }] : []),
        ],
      });
    }

    if (type) {
      // Respeita a correção de tipo por mascote (override) e a da espécie.
      // Mascote com override próprio casa pelo override; sem override, cai no
      // tipo efetivo da espécie (def do admin > tabela estática).
      const pokemonIds = await findPokemonIdsByType(type);
      and.push({
        OR: [
          { primaryTypeOverride: type },
          { secondaryTypeOverride: type },
          { AND: [{ primaryTypeOverride: null }, { pokemonId: { in: pokemonIds.length > 0 ? pokemonIds : [-1] } }] },
        ],
      });
    }

    switch (ocup) {
      case "free":
        and.push({
          arenaState: "FREE",
          bazarListed: false,
          expeditions: { none: { status: "ACTIVE" } },
          buffs: { none: { expiresAt: { gt: now } } },
          AND: [
            { OR: [{ routine: null }, { routine: { status: { not: "ACTIVE" } } }] },
            { OR: [{ restingUntil: null }, { restingUntil: { lte: now } }] },
            { diseasedAt: null },
          ],
        });
        break;
      case "busy":
        and.push({
          OR: [
            { expeditions: { some: { status: "ACTIVE" } } },
            { routine: { status: "ACTIVE" } },
            { bazarListed: true },
            { arenaState: { not: "FREE" } },
            { restingUntil: { gt: now } },
            { buffs: { some: { expiresAt: { gt: now } } } },
            { diseasedAt: { not: null } },
          ],
        });
        break;
      case "expedition":
        and.push({ expeditions: { some: { status: "ACTIVE" } } });
        break;
      case "refuge":
        and.push({ routine: { status: "ACTIVE" } });
        break;
      case "bazar":
        and.push({ bazarListed: true });
        break;
      case "arena":
        and.push({ arenaState: "ARENA" });
        break;
      case "resting":
        and.push({ OR: [{ arenaState: "RESTING" }, { arenaState: "FREE", restingUntil: { gt: now } }] });
        break;
      case "injured":
        and.push({ arenaState: "INJURED" });
        break;
      case "buff":
        and.push({ buffs: { some: { expiresAt: { gt: now } } } });
        break;
      case "diseased":
        and.push({ diseasedAt: { not: null } });
        break;
    }

    const where: Prisma.MascotWhereInput = { AND: and };
    const bankSelect = {
      id: true, pokemonId: true, nickname: true, level: true, mood: true, isShiny: true,
      speciesNameOverride: true, primaryTypeOverride: true, secondaryTypeOverride: true,
      staticSpriteUrlOverride: true, animatedSpriteUrlOverride: true,
      arenaState: true, bazarListed: true, injuredAt: true, restingUntil: true,
      hatchedFromEggType: true, hatchedFromEggOrigin: true, labStars: true, lastFedAt: true, diseasedAt: true,
      lastInteractedAt: true, lastPlayedAt: true, lastPettedAt: true, socialCooldownUntil: true,
      ivRating: true, ivScore: true, performanceTag: true, hiddenAbilityUnlocked: true, abilityChoice: true, abilityTypeChoice: true,
      eventBonusStat: true, eventBonusValue: true,
      statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true,
      expeditions: { where: { status: "ACTIVE" }, take: 1, select: { id: true, finishAt: true, status: true } },
      routine: { select: { status: true, locationType: true } },
      buffs: { where: { expiresAt: { gt: now } }, select: { id: true }, take: 1 },
    } satisfies Prisma.MascotSelect;

    // Origens de ovo presentes no banco do jogador (para popular o filtro),
    // independente dos outros filtros ativos.
    const originGroups = await prisma.mascot.groupBy({
      by: ["hatchedFromEggType"],
      where: { playerId: player.id, isFavorite: false, isEquipped: false, ...seasonWhere },
    });
    const originTypes = originGroups
      .map((g) => g.hatchedFromEggType)
      .filter((t): t is NonNullable<typeof t> => t != null)
      .map((t) => String(t))
      .sort();
    const hasUnknownOrigin = originGroups.some((g) => !g.hatchedFromEggType);

    // Modo "Agrupar repetidos": junta mascotes da MESMA espécie (pokemonId),
    // mesmo com apelidos diferentes, e traz as espécies mais repetidas primeiro.
    // Precisa ver o conjunto inteiro para contar, então pagina em memória.
    if (sort === "duplicates") {
      const all = await prisma.mascot.findMany({
        where, select: bankSelect,
        orderBy: [{ pokemonId: "asc" }, { level: "desc" }, { id: "asc" }],
        take: 5000,
      });
      const counts = new Map<number, number>();
      for (const m of all) counts.set(m.pokemonId, (counts.get(m.pokemonId) ?? 0) + 1);
      all.sort((a, b) =>
        (counts.get(b.pokemonId)! - counts.get(a.pokemonId)!)
        || (a.pokemonId - b.pokemonId)
        || (b.level - a.level)
        || a.id.localeCompare(b.id));
      const total = all.length;
      const pageItems = all.slice((page - 1) * BANK_MASCOT_PAGE_SIZE, page * BANK_MASCOT_PAGE_SIZE);
      return { data: { mascots: pageItems, total, page, pageSize: BANK_MASCOT_PAGE_SIZE, originTypes, hasUnknownOrigin } };
    }

    const rosterMode = sort === "default" ? "level" : sort;
    const rosterSortModes: MascotRosterSortMode[] = ["level", "total", "force", "agility", "charisma", "instinct", "vitality"];
    if (rosterSortModes.includes(rosterMode as MascotRosterSortMode)) {
      const all = await prisma.mascot.findMany({
        where, select: bankSelect,
        take: 5000,
      });
      const ordered = sortMascotRoster(all, rosterMode as MascotRosterSortMode);
      const total = ordered.length;
      const pageItems = ordered.slice((page - 1) * BANK_MASCOT_PAGE_SIZE, page * BANK_MASCOT_PAGE_SIZE);
      return { data: { mascots: pageItems, total, page, pageSize: BANK_MASCOT_PAGE_SIZE, originTypes, hasUnknownOrigin } };
    }

    const [total, mascots] = await Promise.all([
      prisma.mascot.count({ where }),
      prisma.mascot.findMany({
        where, select: bankSelect,
        orderBy: [{ level: "desc" }, { statForce: "desc" }, { statAgility: "desc" }, { statCharisma: "desc" }, { statInstinct: "desc" }, { statVitality: "desc" }, { id: "asc" }],
        skip: (page - 1) * BANK_MASCOT_PAGE_SIZE,
        take: BANK_MASCOT_PAGE_SIZE,
      }),
    ]);

    return { data: { mascots, total, page, pageSize: BANK_MASCOT_PAGE_SIZE, originTypes, hasUnknownOrigin } };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro." };
  }
}

export async function getMascotDetailAction(mascotId: string): Promise<{
  error?: string;
  data?: {
    id: string; pokemonId: number; nickname: string | null;
    speciesNameOverride: string | null; primaryTypeOverride: string | null; secondaryTypeOverride: string | null;
    staticSpriteUrlOverride: string | null; animatedSpriteUrlOverride: string | null;
    level: number; exp: number; happiness: number; mood: string; personality: string;
    isEquipped: boolean; isFavorite: boolean;
    statForce: number; statAgility: number; statCharisma: number; statInstinct: number; statVitality: number;
    battleWins: number; battleLosses: number;
    arenaState: string; bazarListed: boolean;
    injuredAt: Date | null; restingUntil: Date | null; hatchedAt: Date;
    hatchedFromEggType: string | null; hatchedFromEggOrigin: string | null; labStars: number; megaStoneName: string | null;
    hiddenAbilityUnlocked: boolean; abilityChoice: string | null; abilityTypeChoice?: string | null; pokedexLink: { url: string | null; note: string | null };
    lastInteractedAt: Date | null; lastPlayedAt: Date | null; lastPettedAt: Date | null; lastFedAt: Date | null; socialCooldownUntil: Date | null;
    evolutionLocked: boolean; expLocked: boolean; operationsLocked: boolean; primordialBoundPlayerId: string | null; isShiny: boolean; season: number;
    ivRating: string | null; ivScore: number | null; performanceTag: string; preferredCombatRole: string | null;
    eventBonusStat: string | null; eventBonusValue: number | null;
    unlockedStances: string[];
    trainingJourney: { id: string; stanceKey: string; startedAt: Date; milestones: { milestoneKey: string; target: number; value: number; details: unknown }[] } | null;
    activeBuffs: { type: string; expiresAt: Date }[];
    relations: { type: string; interactionCount: number; relationshipScore: number; specialBondType: string | null; mascotB: { id: string; pokemonId: number; isShiny: boolean; nickname: string | null; ownerName: string; ownerId: string } }[];
    expeditions: { id: string; finishAt: Date; status: string; mode: string }[];
    refugeRoutine: { locationType: string } | null;
    events: { id: string; emoji: string; description: string; createdAt: Date }[];
  };
}> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    await cleanupExpiredArenaResting(player.id).catch(() => null);

    const m = await prisma.mascot.findUnique({
      where: { id: mascotId },
      include: {
        expeditions: { where: { status: "ACTIVE" }, take: 1, select: { id: true, finishAt: true, status: true, rewardJson: true } },
        routine: { select: { status: true, locationType: true } },
        relationsAsA: {
          take: 10,
          include: { mascotB: { select: { id: true, pokemonId: true, isShiny: true, nickname: true, player: { select: { id: true, displayName: true } } } } },
        },
        trainingJourneys: {
          where: { status: "ACTIVE" },
          take: 1,
          select: { id: true, stanceKey: true, startedAt: true, milestones: { select: { milestoneKey: true, target: true, value: true, detailsJson: true } } },
        },
        stanceUnlocks: { select: { stanceKey: true } },
      },
    });
    if (!m || m.playerId !== player.id) return { error: "Mascote não encontrado." };

    const activeBuffs = await prisma.mascotBuff.findMany({
      where: { mascotId, expiresAt: { gt: new Date() } },
      select: { type: true, expiresAt: true },
    });

    return {
      data: {
        id: m.id, pokemonId: m.pokemonId, nickname: m.nickname,
        speciesNameOverride: m.speciesNameOverride, primaryTypeOverride: m.primaryTypeOverride,
        secondaryTypeOverride: m.secondaryTypeOverride, staticSpriteUrlOverride: m.staticSpriteUrlOverride,
        animatedSpriteUrlOverride: m.animatedSpriteUrlOverride,
        level: m.level, exp: m.exp, happiness: m.happiness,
        mood: m.mood, personality: m.personality, isEquipped: m.isEquipped, isFavorite: m.isFavorite,
        statForce: m.statForce, statAgility: m.statAgility, statCharisma: m.statCharisma,
        statInstinct: m.statInstinct, statVitality: m.statVitality,
        battleWins: m.battleWins, battleLosses: m.battleLosses,
        arenaState: m.arenaState, bazarListed: m.bazarListed,
        injuredAt: m.injuredAt, restingUntil: m.restingUntil, hatchedAt: m.hatchedAt,
        hatchedFromEggType: m.hatchedFromEggType,
        hatchedFromEggOrigin: m.hatchedFromEggOrigin,
        labStars: m.labStars,
        megaStoneName: getMegaStoneForMegaPokemon(m.pokemonId)?.stoneName ?? null,
        hiddenAbilityUnlocked: m.hiddenAbilityUnlocked, abilityChoice: m.abilityChoice, abilityTypeChoice: m.abilityTypeChoice, pokedexLink: getPokedexLink(m.pokemonId),
        lastInteractedAt: m.lastInteractedAt,
        lastPlayedAt: m.lastPlayedAt,
        lastPettedAt: m.lastPettedAt,
        lastFedAt: m.lastFedAt, socialCooldownUntil: m.socialCooldownUntil,
        evolutionLocked: m.evolutionLocked, expLocked: m.expLocked, operationsLocked: m.operationsLocked,
        primordialBoundPlayerId: m.primordialBoundPlayerId, isShiny: m.isShiny, season: m.season,
        ivRating: m.ivRating, ivScore: m.ivScore, performanceTag: m.performanceTag,
        preferredCombatRole: m.preferredCombatRole,
        eventBonusStat: m.eventBonusStat, eventBonusValue: m.eventBonusValue,
        unlockedStances: m.stanceUnlocks.map((unlock) => unlock.stanceKey),
        trainingJourney: m.trainingJourneys[0] ? {
          id: m.trainingJourneys[0].id,
          stanceKey: m.trainingJourneys[0].stanceKey,
          startedAt: m.trainingJourneys[0].startedAt,
          milestones: m.trainingJourneys[0].milestones.map((milestone) => ({
            milestoneKey: milestone.milestoneKey,
            target: milestone.target,
            value: milestone.value,
            details: milestone.detailsJson,
          })),
        } : null,
        activeBuffs,
        relations: m.relationsAsA.map(r => ({
          type: r.type, interactionCount: r.interactionCount,
          relationshipScore: r.relationshipScore, specialBondType: r.specialBondType,
          mascotB: { id: r.mascotB.id, pokemonId: r.mascotB.pokemonId, isShiny: r.mascotB.isShiny, nickname: r.mascotB.nickname, ownerName: r.mascotB.player.displayName, ownerId: r.mascotB.player.id },
        })),
        expeditions: m.expeditions.map(e => ({
          id: e.id, finishAt: e.finishAt, status: e.status,
          mode: (e.rewardJson as Record<string, unknown> | null)?.mode as string ?? "STANDARD",
        })),
        refugeRoutine: m.routine?.status === "ACTIVE" ? { locationType: m.routine.locationType } : null,
        events: [],
      },
    };
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function toggleExpLockAction(mascotId: string, lock: boolean): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const mascot = await prisma.mascot.findUnique({ where: { id: mascotId } });
    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote não encontrado." };
    await prisma.mascot.update({ where: { id: mascotId }, data: { expLocked: lock } });
    revalidate(player.id);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

export async function toggleMascotOperationsLockAction(mascotId: string, lock: boolean): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const mascot = await prisma.mascot.findUnique({
      where: { id: mascotId },
      select: { playerId: true, primordialBoundPlayerId: true },
    });
    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote não encontrado." };
    if (!lock && mascot.primordialBoundPlayerId) {
      return { error: "Este mascote foi vinculado permanentemente à sua conta pela Pena Arco-Íris Primordial e não pode ser desbloqueado." };
    }
    await prisma.mascot.update({
      where: { id: mascotId },
      data: { operationsLocked: lock },
    });
    revalidate(player.id);
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao alterar a proteção." };
  }
}

export async function toggleEvolutionLockAction(mascotId: string, lock: boolean): Promise<{ error?: string }> {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado." };
    const mascot = await prisma.mascot.findUnique({ where: { id: mascotId } });
    if (!mascot || mascot.playerId !== player.id) return { error: "Mascote não encontrado." };
    await prisma.mascot.update({ where: { id: mascotId }, data: { evolutionLocked: lock } });
    revalidate(player.id);
    return {};
  } catch (err) { return { error: err instanceof Error ? err.message : "Erro." }; }
}

// Retorna o nível mínimo de horas desde a última refeição para um dado status de fome,
// considerando o multiplicador de banco (isEquipped=false → 5x mais lento)
function hungerMinHours(status: "STARVING" | "HUNGRY" | "NEUTRAL" | "SATISFIED", isEquipped: boolean): number {
  const m = isEquipped ? 1 : 5;
  if (status === "STARVING")  return 24 * m;
  if (status === "HUNGRY")    return 12 * m;
  if (status === "NEUTRAL")   return 6 * m;
  return 2 * m; // SATISFIED
}

// Mantem a escrita SQL, a criacao dos jobs de EXP e a revalidacao pequenas mesmo
// para contas que acumularam centenas de mascotes.
const FEED_ALL_BATCH_SIZE = 100;

export async function feedAllAction(
  minHunger: "STARVING" | "HUNGRY" | "NEUTRAL" | "SATISFIED" = "NEUTRAL",
  foodType: "FOOD" | "SWEET" | "RARE_SWEET" = "FOOD",
  scope: "ALL" | "FAVORITES" = "ALL",
): Promise<{
  error?: string; fed: number; skipped: number; noFood: boolean; noEligible?: boolean; expPending?: number; fedIds?: string[]; remainingEligible?: number; fedAt?: string; inventoryRemaining?: number; fedMascots?: { id: string; happiness: number }[];
}> {
  const startedAt = Date.now();
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Não autenticado.", fed: 0, skipped: 0, noFood: false };
    const player = await getSessionPlayer(user.id);
    if (!player) return { error: "Perfil não encontrado.", fed: 0, skipped: 0, noFood: false };
    if (!["STARVING", "HUNGRY", "NEUTRAL", "SATISFIED"].includes(minHunger) || !["FOOD", "SWEET", "RARE_SWEET"].includes(foodType) || !["ALL", "FAVORITES"].includes(scope)) {
      return { error: "Opções de alimentação inválidas.", fed: 0, skipped: 0, noFood: false };
    }

    // Verifica estoque de comida/doce
    const food = await prisma.mascotFoodItem.findUnique({
      where: { playerId_type: { playerId: player.id, type: foodType } },
    });
    if (!food || food.quantity <= 0) {
      return { fed: 0, skipped: 0, noFood: true };
    }

    const eligibility: Prisma.MascotWhereInput = {
      playerId: player.id,
      ...(await playerSeasonFilter(player.id)),
      ...(scope === "FAVORITES" ? { isFavorite: true } : {}),
      arenaState: { notIn: ["INJURED", "ARENA"] },
      OR: [
        { lastFedAt: null },
        { isEquipped: true, lastFedAt: { lte: new Date(Date.now() - hungerMinHours(minHunger, true) * 3_600_000) } },
        { isEquipped: false, lastFedAt: { lte: new Date(Date.now() - hungerMinHours(minHunger, false) * 3_600_000) } },
      ],
    };
    const [eligibleCount, toFeed] = await Promise.all([
      prisma.mascot.count({ where: eligibility }),
      prisma.mascot.findMany({
        where: eligibility,
        take: Math.min(food.quantity, FEED_ALL_BATCH_SIZE),
        select: { id: true, lastFedAt: true, personality: true },
        orderBy: [{ isEquipped: "desc" }, { isFavorite: "desc" }, { level: "desc" }],
      }),
    ]);
    if (toFeed.length === 0) {
      return { fed: 0, skipped: 0, noFood: false, noEligible: true };
    }

    // Alimenta em batch
    const now = new Date();
    const batchId = crypto.randomUUID();
    const expJobIds = toFeed.map(() => crypto.randomUUID());
    const transactionStartedAt = Date.now();
    let inventoryRemaining = 0;
    let fedMascots: { id: string; happiness: number }[] = [];
    await prisma.$transaction(async (tx) => {
      const reserved = await tx.mascotFoodItem.updateMany({
        where: { playerId: player.id, type: foodType, quantity: { gte: toFeed.length } },
        data: { quantity: { decrement: toFeed.length } },
      });
      if (reserved.count !== 1) throw new Error("O estoque mudou durante a alimentação. Atualize a página e tente novamente.");
      inventoryRemaining = (await tx.mascotFoodItem.findUniqueOrThrow({
        where: { playerId_type: { playerId: player.id, type: foodType } }, select: { quantity: true },
      })).quantity;
      const rows = Prisma.join(toFeed.map((m) => Prisma.sql`(${m.id}, ${m.lastFedAt}::timestamp(3))`));
      fedMascots = await tx.$queryRaw<{ id: string; happiness: number }[]>`
        UPDATE "mascots" AS mascot
        SET "happiness" = LEAST(100, mascot."happiness" + ${foodType === "FOOD" ? 20 : 35}),
            "mood" = 'HAPPY'::"MascotMood",
            "lastFedAt" = ${now}
        FROM (VALUES ${rows}) AS batch("id", "lastFedAt")
        WHERE mascot."id" = batch."id"
          AND mascot."playerId" = ${player.id}
          AND mascot."arenaState" NOT IN ('INJURED', 'ARENA')
          AND mascot."lastFedAt" IS NOT DISTINCT FROM batch."lastFedAt"
        RETURNING mascot."id", mascot."happiness"
      `;
      if (fedMascots.length !== toFeed.length) throw new Error("Um mascote foi alimentado em outra ação. Atualize a página e tente novamente.");
      await tx.mascotInteractionJob.createMany({
        data: toFeed.map((m, index) => ({
          id: expJobIds[index], playerId: player.id,
          idempotencyKey: `feed-exp:${batchId}:${m.id}`,
          interactionType: "EXP_GRANT", scope: "SELECTION",
          targetMascotIds: [m.id],
          resultJson: { mascotId: m.id, amount: Math.round(feedBaseExp(foodType, m.personality)), source: `FEED_${foodType}_BULK` },
        })),
      });
    });
    const transactionMs = Date.now() - transactionStartedAt;
    try {
      after(async () => {
        await processMascotExpGrantBatch(expJobIds);
        for (const m of toFeed) await clearRunawayWarningIfRecovered(player.id, m.id).catch(() => {});
      });
    } catch (error) {
      // O cron de EXP retoma os jobs gravados na mesma transação da alimentação.
      console.warn("[feed-all] processamento imediato indisponível; cron retomará", { playerId: player.id, error });
    }

    revalidateTag(`player-mascots-${player.id}`);
    console.info("[feed-all] accepted", { playerId: player.id, mascots: toFeed.length, transactionMs, durationMs: Date.now() - startedAt });
    // Os ids permitem que a interface reflita a alimentacao imediatamente,
    // inclusive quando o refresh do RSC ainda estiver servindo um snapshot em cache.
    return {
      fed: toFeed.length,
      skipped: eligibleCount - toFeed.length,
      noFood: false,
      expPending: toFeed.length,
      fedIds: toFeed.map((mascot) => mascot.id),
      remainingEligible: eligibleCount - toFeed.length,
      fedAt: now.toISOString(),
      inventoryRemaining,
      fedMascots,
    };
  } catch (err) {
    console.error("[feed-all] failed", { durationMs: Date.now() - startedAt, error: err });
    return { error: err instanceof Error ? err.message : "Erro.", fed: 0, skipped: 0, noFood: false };
  }
}

// Leve: id + espécie de TODOS os mascotes do jogador (inclui o banco), para detectar evoluções e tocar a animação.
export async function claimEvolutionsAction(): Promise<SeenEvolution[]> {
  const user = await getSessionUser();
  if (!user) return [];
  const player = await getSessionPlayer(user.id);
  if (!player) return [];
  return prisma.$transaction((tx) => claimEvolutions(tx, player.id));
}
