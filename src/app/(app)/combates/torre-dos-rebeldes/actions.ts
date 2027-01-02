"use server";

// Teste fechado da Torre: ações de jogo exigem admin ou conta liberada no servidor.
// As ações administrativas continuam exigindo ADMIN/SUPER_ADMIN.

import { playerSeasonFilter } from "@/lib/season-mode-server";
import { randomBytes } from "crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getPokemonName } from "@/lib/mascot-data";
import {
  getTowerConfig,
  TOWER_EXPEDITION_ROLES,
  TOWER_ROLE_BY_KEY,
  initialStanceFor,
  resolveTowerClassEffects,
  towerMaxHp,
  TOWER_SETTINGS_KEY,
  type TowerConfig,
} from "@/lib/tower/config";
import {
  resolveTowerTalents,
  TOWER_TALENTS,
  TOWER_TALENT_KEYS,
} from "@/lib/tower/talents";
import {
  MascotPersonality,
  Prisma,
  type TowerExpeditionRole,
  type TowerPaceMode,
} from "@prisma/client";
import {
  windowMsFor,
  resolveTowerTurnLocked,
  runLockKey,
  type TowerVolatile,
} from "@/lib/tower/turn";
import {
  generateEncounter,
  generateBossEncounter,
  visibleTiles,
  objectsView,
  type MemberMascotInput,
} from "@/lib/tower/encounter";
import { tileKey, manhattan } from "@/lib/tower/engine/grid";
import { normalizeCombatRole } from "@/lib/combat-roles";
import { uploadDataUrlAsset } from "@/lib/asset-storage";
import {
  getTowerNarrativeScenes,
  groupTowerScenes,
  nextTowerSceneFor,
  nextFreshTowerSceneFor,
  sceneTriggersForTowerEvent,
  recordTowerSceneUnlock,
  unlockedTowerScenes,
  TOWER_NARRATIVE_KEY,
  type TowerNarrativeScene,
  type TowerSceneTrigger,
} from "@/lib/tower/narrative";
import { TOWER_OBJECTS } from "@/lib/tower/objects";
import { currentTowerRoom, generateTowerRoomGraph, towerPressureModifiers } from "@/lib/tower/rooms";
import { isExpeditionV2, newExpeditionState } from "@/lib/tower/expedition-state";
import { projectExpeditionForMember } from "@/lib/tower/expedition-projection";
import { getTowerRouteIntel } from "@/lib/tower/route-intel";
import { moveMember, TowerRouteError } from "@/lib/tower/route-rules";
import { validateV2Submission } from "@/lib/tower/turn-v2-rules";
import { recoverSoloMascots, reviveMember, TowerRecoveryError, TOWER_REVIVE_ITEM_ID } from "@/lib/tower/recovery-rules";
import { buildTowerEventDisclosure } from "@/lib/tower/event-disclosure";
import { switchSoloFormation, validateTowerFormation, type TowerPartyProfile } from "@/lib/tower/formation";
import { canJoinTowerLobby, canEditTowerFormation } from "@/lib/tower/lobby-rules";
import { canAccessTower } from "@/lib/tower/access-rules";
import { computeProceduralStats } from "@/lib/mascot";
import {
  ensureTowerExclusiveSpecies,
  TOWER_EXCLUSIVE_MASCOTS,
} from "@/lib/tower/exclusive-mascots";
import {
  isTowerStudyKey,
  TOWER_COMMUNITY_STUDIES,
  TOWER_STUDY_TARGET,
  type TowerStudyKey,
} from "@/lib/tower/studies";

const PATH = "/combates/torre-dos-rebeldes";
const TOWER_TICKET_ID = "tower-entry-ticket";
const TOWER_TESTER_ACCESS_KEY = "tower_rebels_tester_user_ids";

async function towerSupplyCounts(userIds: string[]) {
  const rows = await prisma.playerInventory.findMany({
    where: { player: { userId: { in: userIds } }, itemId: { in: [TOWER_TICKET_ID, TOWER_REVIVE_ITEM_ID] } },
    select: { itemId: true, quantity: true, player: { select: { userId: true } } },
  });
  return new Map(userIds.map((userId) => [userId, {
    ticketCount: rows.find((row) => row.player.userId === userId && row.itemId === TOWER_TICKET_ID)?.quantity ?? 0,
    reviveKitCount: rows.find((row) => row.player.userId === userId && row.itemId === TOWER_REVIVE_ITEM_ID)?.quantity ?? 0,
  }]));
}

async function towerTesterIds() {
  const row = await prisma.appSetting.findUnique({ where: { key: TOWER_TESTER_ACCESS_KEY }, select: { value: true } });
  return Array.isArray(row?.value) ? row.value.filter((id): id is string => typeof id === "string") : [];
}

async function ensureTowerTicket() {
  return prisma.shopItem.upsert({
    where: { id: TOWER_TICKET_ID },
    create: {
      id: TOWER_TICKET_ID,
      type: "VACATION_TICKET",
      name: "Ticket da Torre",
      description: "Consumido somente quando a expedição realmente começa.",
      price: 0,
      active: false,
      inventoryEnabled: true,
      metadata: { towerOnly: true, adminGrantOnly: true },
    },
    update: {
      name: "Ticket da Torre",
      description: "Consumido somente quando a expedição realmente começa.",
      inventoryEnabled: true,
    },
  });
}

async function ensureTowerReviveItem() {
  return prisma.shopItem.upsert({
    where: { id: TOWER_REVIVE_ITEM_ID },
    create: {
      id: TOWER_REVIVE_ITEM_ID,
      type: "FIRST_AID_KIT",
      name: "Kit de Reanimação da Torre",
      description: "Um aliado vivo usa este kit na mesma sala do treinador caído; ambos os mascotes voltam com 50% do HP e agem no próximo turno.",
      price: 0,
      active: false,
      inventoryEnabled: true,
      metadata: { towerOnly: true, adminGrantOnly: true },
    },
    update: { inventoryEnabled: true },
  });
}

/** Membro de uma run ainda ativa (LOBBY/ACTIVE) do usuário, se houver. */
async function findActiveRunForUser(userId: string) {
  return prisma.towerRunMember.findFirst({
    where: {
      userId,
      afkRemoved: false,
      run: { status: { in: ["LOBBY", "ACTIVE"] } },
    },
    select: {
      run: {
        select: { id: true, status: true, pace: true, currentFloor: true },
      },
    },
  });
}

async function lastEntryAt(userId: string): Promise<number | null> {
  const [last, bypass] = await Promise.all([
    prisma.towerRunMember.findFirst({
      where: { userId },
      orderBy: { joinedAt: "desc" },
      select: { run: { select: { createdAt: true } } },
    }),
    prisma.towerFeat.findFirst({
      where: { userId, featKey: "ADMIN_COOLDOWN_BYPASS" },
      orderBy: { achievedAt: "desc" },
      select: { achievedAt: true },
    }),
  ]);
  const entryAt = last?.run.createdAt.getTime() ?? null;
  if (entryAt !== null && bypass && bypass.achievedAt.getTime() > entryAt)
    return null;
  return entryAt;
}

/** Retorna o usuário só se for ADMIN de plataforma; senão null (GM/USER negados). */
export async function requireTowerAdmin() {
  const user = await getSessionUser();
  if (!user || !isAdmin(user.role)) return null;
  return user;
}

/** Participante autorizado para o teste: admin ou conta incluída pelo admin. */
export async function requireTowerAccess() {
  const user = await getSessionUser();
  if (!user) return null;
  if (isAdmin(user.role)) return user;
  return canAccessTower(user.role, user.id, await towerTesterIds()) ? user : null;
}

export async function adminAddTowerTesterAction(query: string) {
  const admin = await requireTowerAdmin();
  if (!admin) return { error: "Acesso restrito." };
  const term = query.trim();
  if (term.length < 2) return { error: "Digite ao menos 2 caracteres do nome ou e-mail." };
  const player = await prisma.player.findFirst({
    where: { OR: [{ displayName: { contains: term, mode: "insensitive" } }, { user: { email: { contains: term, mode: "insensitive" } } }] },
    orderBy: { displayName: "asc" },
    select: { userId: true, displayName: true, user: { select: { email: true } } },
  });
  if (!player) return { error: "Jogador não encontrado." };
  const ids = await towerTesterIds();
  if (!ids.includes(player.userId)) ids.push(player.userId);
  await prisma.appSetting.upsert({ where: { key: TOWER_TESTER_ACCESS_KEY }, create: { key: TOWER_TESTER_ACCESS_KEY, value: ids }, update: { value: ids } });
  revalidateTag("tower-testers-nav");
  revalidatePath(PATH);
  return { ok: true as const, player: { userId: player.userId, name: player.displayName, email: player.user.email } };
}

export async function adminRemoveTowerTesterAction(userId: string) {
  const admin = await requireTowerAdmin();
  if (!admin) return { error: "Acesso restrito." };
  const ids = (await towerTesterIds()).filter((id) => id !== userId);
  await prisma.appSetting.upsert({ where: { key: TOWER_TESTER_ACCESS_KEY }, create: { key: TOWER_TESTER_ACCESS_KEY, value: ids }, update: { value: ids } });
  revalidateTag("tower-testers-nav");
  revalidatePath(PATH);
  return { ok: true as const };
}

type TowerOverview =
  | { error: string }
  | { ok: true; status: "in_development"; message: string };

/** Visão geral da Torre (placeholder da Fase 1). Guardada por ADMIN. */
export async function getTowerOverviewAction(): Promise<TowerOverview> {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  return {
    ok: true,
    status: "in_development",
    message:
      "Torre dos Rebeldes em desenvolvimento (Fase 1: shell admin-only).",
  };
}

export async function saveTowerConfigAction(input: TowerConfig) {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  const entryCooldownMinutes = Math.max(
    0,
    Math.min(10080, Math.trunc(Number(input.entryCooldownMinutes) || 0)),
  );
  const value: TowerConfig = {
    entryCooldownMinutes,
    requireTicket: input.requireTicket === true,
  };
  await prisma.appSetting.upsert({
    where: { key: TOWER_SETTINGS_KEY },
    create: { key: TOWER_SETTINGS_KEY, value },
    update: { value },
  });
  revalidatePath(PATH);
  return { ok: true as const, config: value };
}

export async function clearMyTowerCooldownAction() {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  await prisma.towerFeat.create({
    data: {
      userId: user.id,
      featKey: "ADMIN_COOLDOWN_BYPASS",
      data: { reason: "Liberação manual pelo painel da Torre" },
    },
  });
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function adminReviveTowerMascotAction(mascotId: string) {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito." };
  const lost = await prisma.towerLostMascot.findUnique({ where: { mascotId } });
  if (!lost || lost.recoveredAt)
    return { error: "Mascote não está sob controle da Torre." };
  const sourceRun = await prisma.towerRun.findUnique({
    where: { id: lost.lostRunId },
    select: { status: true },
  });
  const restoredState =
    sourceRun?.status === "ACTIVE" ? "IN_TOWER" : "RECOVERED";
  await prisma.$transaction([
    prisma.towerLostMascot.update({
      where: { mascotId },
      data: { recoveredAt: new Date(), recoveredById: user.id },
    }),
    prisma.towerRunMascot.updateMany({
      where: { mascotId },
      data: { state: restoredState, currentHp: 1 },
    }),
  ]);
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function adminResetTowerEventAction(confirmation: string) {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito." };
  if (confirmation !== "RESETAR TORRE")
    return { error: "Confirmação inválida." };
  await prisma.$transaction([
    prisma.towerLostMascot.deleteMany(),
    prisma.towerRun.deleteMany(),
    prisma.towerCodexEntry.deleteMany(),
    prisma.towerFeat.deleteMany({
      where: { featKey: { startsWith: "TOWER_" } },
    }),
    prisma.towerCommunityProgress.deleteMany(),
  ]);
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function adminControlTowerRunAction(runId: string, operation: "PRESSURE_ADD" | "PRESSURE_REMOVE" | "PRESSURE_RESET" | "BUFFS_RESET" | "SHIELD_ADD") {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito." };
  const run = await prisma.towerRun.findUnique({ where: { id: runId }, select: { volatileState: true } });
  if (!run) return { error: "Run não encontrada." };
  const state = (run.volatileState ?? {}) as TowerVolatile;
  if (!state.exploration) return { error: "A run ainda não possui exploração ativa." };
  const exploration = { ...state.exploration };
  if (operation === "PRESSURE_ADD") exploration.pressure += 1;
  if (operation === "PRESSURE_REMOVE") exploration.pressure = Math.max(0, exploration.pressure - 1);
  if (operation === "PRESSURE_RESET") exploration.pressure = 0;
  if (operation === "SHIELD_ADD") exploration.pressureShield = (exploration.pressureShield ?? 0) + 1;
  if (operation === "BUFFS_RESET") {
    exploration.countermeasures = [];
    exploration.pressureShield = 0;
  }
  exploration.activeModifiers = towerPressureModifiers(exploration.pressure);
  await prisma.towerRun.update({ where: { id: runId }, data: { volatileState: { ...state, exploration } as unknown as Prisma.InputJsonValue } });
  revalidatePath(PATH);
  return { ok: true as const, pressure: exploration.pressure, pressureShield: exploration.pressureShield ?? 0 };
}

export async function adminControlTowerStudyAction(metricKey: TowerStudyKey | "ALL", operation: "INCREMENT" | "COMPLETE" | "RESET") {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito." };
  if (metricKey !== "ALL" && !isTowerStudyKey(metricKey)) return { error: "Reforço inválido." };
  if (metricKey === "ALL") {
    if (operation !== "RESET") return { error: "Use um reforço específico para incrementar." };
    await prisma.towerCommunityProgress.deleteMany({ where: { floorId: 1, metricKey: { in: TOWER_COMMUNITY_STUDIES.map((study) => study.key) } } });
  } else if (operation === "RESET") {
    await prisma.towerCommunityProgress.deleteMany({ where: { floorId: 1, metricKey } });
  } else {
    const amount = operation === "COMPLETE" ? TOWER_STUDY_TARGET : 1;
    await prisma.towerCommunityProgress.upsert({
      where: { floorId_metricKey: { floorId: 1, metricKey } },
      create: { floorId: 1, metricKey, value: amount },
      update: operation === "COMPLETE" ? { value: TOWER_STUDY_TARGET } : { value: { increment: 1 } },
    });
  }
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function adminControlTowerNarrativeAction(operation: "UNLOCK_SCENE" | "UNLOCK_GROUP" | "UNLOCK_FLOOR" | "UNLOCK_ALL" | "RESET", value?: string) {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito." };
  if (operation === "RESET") {
    await prisma.$transaction([
      prisma.towerCodexEntry.deleteMany({ where: { userId: user.id, subjectType: "NARRATIVE_SCENE" } }),
      prisma.towerFeat.deleteMany({ where: { userId: user.id, featKey: "TOWER_SCENE_UNLOCK" } }),
    ]);
    await prisma.towerCommunityProgress.deleteMany({ where: { floorId: 1, metricKey: "ADMIN_UNLOCKED_FLOOR" } });
    revalidatePath(PATH);
    return { ok: true as const, count: 0 };
  }
  const scenes = await getTowerNarrativeScenes();
  let selected = scenes;
  if (operation === "UNLOCK_SCENE") selected = scenes.filter((scene) => scene.id === value);
  if (operation === "UNLOCK_GROUP") selected = scenes.filter((scene) => scene.groupId === value);
  if (operation === "UNLOCK_FLOOR") {
    const floor = Math.max(1, Math.min(7, Number(value) || 1));
    selected = scenes.filter((scene) => scene.floor === floor);
    await prisma.towerCommunityProgress.upsert({ where: { floorId_metricKey: { floorId: 1, metricKey: "ADMIN_UNLOCKED_FLOOR" } }, create: { floorId: 1, metricKey: "ADMIN_UNLOCKED_FLOOR", value: floor }, update: { value: floor } });
  }
  if (selected.length === 0) return { error: "Nenhum diálogo corresponde à seleção." };
  for (const scene of selected) await recordTowerSceneUnlock(scene, user.id);
  revalidatePath(PATH);
  return { ok: true as const, count: selected.length };
}

/** Interações de metaprogressão feitas fora das runs. Cada estudo vale uma vez por dia. */
export async function contributeTowerPreparationAction(
  metricKey: TowerStudyKey,
) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  if (!isTowerStudyKey(metricKey)) return { error: "Preparação inválida." };
  const day = new Date().toISOString().slice(0, 10);
  const featKey = `TOWER_PREP:${day}`;
  const [used, progress] = await Promise.all([
    prisma.towerFeat.findFirst({
      where: { userId: user.id, featKey },
      select: { id: true },
    }),
    prisma.towerCommunityProgress.findUnique({
      where: { floorId_metricKey: { floorId: 1, metricKey } },
      select: { value: true },
    }),
  ]);
  if ((progress?.value ?? 0) >= TOWER_STUDY_TARGET)
    return { error: "Este reforço comunitário já está ativo." };
  if (used)
    return { error: "Você já gastou sua contribuição comunitária de hoje." };
  await prisma.$transaction([
    prisma.towerFeat.create({
      data: { userId: user.id, featKey, data: { metricKey, day } },
    }),
    prisma.towerCommunityProgress.upsert({
      where: { floorId_metricKey: { floorId: 1, metricKey } },
      create: { floorId: 1, metricKey, value: 1 },
      update: { value: { increment: 1 } },
    }),
  ]);
  revalidatePath(PATH);
  return { ok: true as const };
}

// ── Fase 4 · Lobby & entrada ──────────────────────────────────────────────────

/** Dados para montar o lobby: run ativa, cooldown, mascotes elegíveis, Funções. */
export async function getTowerLobbyDataAction() {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  const adminView = isAdmin(user.role);
  const [player, config, allowedIds, scenes, failures, narrativeUnlockRows, narrativeFeatRows] = await Promise.all([
    getSessionPlayer(user.id),
    getTowerConfig(),
    adminView ? towerTesterIds() : Promise.resolve([] as string[]),
    getTowerNarrativeScenes(),
    prisma.towerRunMember.count({ where: { userId: user.id, run: { status: { in: ["FAILED", "ABANDONED"] } } } }),
    prisma.towerCodexEntry.findMany({ where: { userId: user.id, subjectType: "NARRATIVE_SCENE" }, select: { subjectKey: true } }),
    prisma.towerFeat.findMany({ where: { userId: user.id, featKey: "TOWER_SCENE_UNLOCK" }, select: { data: true } }),
  ]);
  if (!player) return { error: "Jogador não encontrado." };
  const allowedPlayers = adminView && allowedIds.length > 0 ? await prisma.player.findMany({ where: { userId: { in: allowedIds } }, orderBy: { displayName: "asc" }, select: { userId: true, displayName: true, user: { select: { email: true } } } }) : [];
  const narrativeUnlockedIds = new Set([
    ...narrativeUnlockRows.map((row) => row.subjectKey),
    ...narrativeFeatRows.map((row) => String((row.data as { sceneId?: string } | null)?.sceneId ?? "")).filter(Boolean),
  ]);
  const lobbyScene = nextTowerSceneFor(
    scenes,
    narrativeUnlockedIds.size === 0 ? ["EVENT_FIRST_OPEN", "LOBBY"] : ["LOBBY", "EVENT_FIRST_OPEN"],
    1,
    failures,
    narrativeUnlockedIds,
  );
  if (lobbyScene && !narrativeUnlockedIds.has(lobbyScene.id))
    await recordTowerSceneUnlock(lobbyScene, user.id);
  if (lobbyScene) narrativeUnlockedIds.add(lobbyScene.id);
  const today = new Date().toISOString().slice(0, 10);
  const [communityProgress, communityCodex, controlledEntries, dailyStudyContribution, reachedFloorAggregate] =
    await Promise.all([
      prisma.towerCommunityProgress.findMany({
        where: { floorId: 1 },
        orderBy: { metricKey: "asc" },
      }),
      prisma.towerCodexEntry.findMany({
        where: { userId: null, subjectType: { not: "NARRATIVE_SCENE" } },
        orderBy: { updatedAt: "desc" },
        take: 30,
      }),
      prisma.towerLostMascot.findMany({
        where: { recoveredAt: null },
        orderBy: { createdAt: "desc" },
        take: 60,
      }),
      prisma.towerFeat.findFirst({
        where: { userId: user.id, featKey: `TOWER_PREP:${today}` },
        select: { data: true },
      }),
      prisma.towerRun.aggregate({ _max: { currentFloor: true } }),
    ]);
  const progressValue = (key: string) =>
    communityProgress.find((entry) => entry.metricKey === key)?.value ?? 0;
  const highestReachedFloor = Math.max(1, reachedFloorAggregate._max.currentFloor ?? 1, Math.floor(progressValue("ADMIN_UNLOCKED_FLOOR")));
  const talentRanks = Object.fromEntries(
    [
      ...["PRESSURE", "COMBAT", "BOSS", "LUCK", "RESCUE"],
      ...TOWER_TALENT_KEYS,
    ].map((key) => [key, progressValue(`TALENT:${key}`)]),
  );
  const talentSpent = Object.values(talentRanks).reduce(
    (sum, value) => sum + Number(value),
    0,
  );
  const controlledMascotRows = await prisma.mascot.findMany({
    where: { id: { in: controlledEntries.map((entry) => entry.mascotId) } },
    select: { id: true, pokemonId: true, isShiny: true, nickname: true, level: true },
  });
  const controlledMascotsById = new Map(
    controlledMascotRows.map((mascot) => [mascot.id, mascot]),
  );
  const controlledOwners = new Map(
    (
      await prisma.user.findMany({
        where: {
          id: { in: controlledEntries.map((entry) => entry.ownerUserId) },
        },
        select: { id: true, name: true },
      })
    ).map((owner) => [owner.id, owner.name ?? "Jogador"]),
  );
  const [entryGroups, rescueGroups, talentGroups] = await Promise.all([
    prisma.towerRunMember.groupBy({
      by: ["userId"],
      where: { run: { startedAt: { not: null } } },
      _count: { _all: true },
      orderBy: { _count: { userId: "desc" } },
      take: 50,
    }),
    prisma.towerLostMascot.groupBy({
      by: ["recoveredById"],
      where: { recoveredById: { not: null } },
      _count: { _all: true },
    }),
    prisma.towerFeat.groupBy({
      by: ["userId"],
      where: { featKey: "TOWER_TALENT_CONTRIBUTION" },
      _count: { _all: true },
    }),
  ]);
  const rankingUserIds = [
    ...new Set([
      ...entryGroups.map((row) => row.userId),
      ...rescueGroups.flatMap((row) =>
        row.recoveredById ? [row.recoveredById] : [],
      ),
      ...talentGroups.map((row) => row.userId),
    ]),
  ];
  const rankingNames = new Map(
    (
      await prisma.user.findMany({
        where: { id: { in: rankingUserIds } },
        select: { id: true, name: true },
      })
    ).map((row) => [row.id, row.name ?? "Jogador"]),
  );
  const active = await findActiveRunForUser(user.id);
  const supplyCounts = (await towerSupplyCounts([user.id])).get(user.id) ?? { ticketCount: 0, reviveKitCount: 0 };
  const pendingMascotRewards = await prisma.towerFeat.findMany({
    where: {
      userId: user.id,
      featKey: "TOWER_MASCOT_PENDING",
      data: { path: ["pokemonId"], equals: 210008 },
    },
    orderBy: { achievedAt: "asc" },
  });
  const bossChoicePending = await prisma.towerFeat.findFirst({
    where: { userId: user.id, featKey: "TOWER_BOSS_CHOICE_PENDING" },
    orderBy: { achievedAt: "asc" },
  });
  const openRuns = await prisma.towerRun.findMany({
    where: { status: "LOBBY" },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      members: {
        select: {
          userId: true,
          expeditionRole: true,
          mascots: { select: { mascotId: true, currentStance: true, formationSlot: true } },
        },
      },
    },
  });
  const roomUserIds = [
    ...new Set(
      openRuns.flatMap((run) => run.members.map((member) => member.userId)),
    ),
  ];
  const roomUsers = new Map(
    (
      await prisma.user.findMany({
        where: { id: { in: roomUserIds } },
        select: { id: true, name: true },
      })
    ).map((u) => [u.id, u.name ?? "Jogador"]),
  );
  // Detalhes dos mascotes de cada membro das salas abertas (para mostrar quem
  // leva o quê antes de entrar).
  const roomMascotIds = [
    ...new Set(
      openRuns.flatMap((run) =>
        run.members.flatMap((member) =>
          member.mascots.map((mascot) => mascot.mascotId),
        ),
      ),
    ),
  ];
  const roomMascotById = new Map(
    (
      await prisma.mascot.findMany({
        where: { id: { in: roomMascotIds } },
        select: { id: true, pokemonId: true, isShiny: true, nickname: true, level: true },
      })
    ).map((m) => [m.id, m]),
  );
  const lastAt = await lastEntryAt(user.id);
  const nextEntryMs =
    lastAt !== null ? lastAt + config.entryCooldownMinutes * 60_000 : 0;

  const lostMascotIds = (
    await prisma.towerLostMascot.findMany({
      where: { ownerUserId: user.id, recoveredAt: null },
      select: { mascotId: true },
    })
  ).map((entry) => entry.mascotId);
  const mascots = await prisma.mascot.findMany({
    where: {
      playerId: player.id,
      ...(await playerSeasonFilter(player.id)),
      id: { notIn: lostMascotIds },
      arenaState: "FREE",
      bazarListed: false,
      expeditions: { none: { status: "ACTIVE" } },
    },
    orderBy: [{ level: "desc" }, { nickname: "asc" }],
    take: 300,
    select: {
      id: true,
      season: true,
      pokemonId: true,
      isShiny: true,
      nickname: true,
      level: true,
      preferredCombatRole: true,
      statForce: true,
      statAgility: true,
      statInstinct: true,
      statVitality: true,
      statCharisma: true,
    },
  });

  return {
    ok: true as const,
    adminView,
    allowedPlayers: allowedPlayers.map((entry) => ({ userId: entry.userId, name: entry.displayName, email: entry.user.email })),
    config,
    scenes,
    lobbyScene,
    narrativeGroups: groupTowerScenes(scenes, narrativeUnlockedIds, highestReachedFloor),
    highestReachedFloor,
    failures,
    communityProgress,
    communityCodex,
    studyContributionToday: dailyStudyContribution
      ? { used: true as const, metricKey: String((dailyStudyContribution.data as { metricKey?: string } | null)?.metricKey ?? "") }
      : { used: false as const, metricKey: "" },
    talents: {
      points: Math.max(0, progressValue("TALENT_POINTS") - talentSpent),
      ranks: talentRanks,
      catalog: TOWER_TALENTS,
    },
    controlledMascots: controlledEntries
      .map((entry) => {
        const mascot = controlledMascotsById.get(entry.mascotId);
        return mascot
          ? {
              id: mascot.id,
              pokemonId: mascot.pokemonId,
              isShiny: mascot.isShiny,
              name: mascot.nickname ?? getPokemonName(mascot.pokemonId),
              level: mascot.level,
              owner: controlledOwners.get(entry.ownerUserId) ?? "Jogador",
              floor: entry.floor,
            }
          : null;
      })
      .filter(Boolean),
    ranking: rankingUserIds.map((userId) => ({
      userId,
      name: rankingNames.get(userId) ?? "Jogador",
      entries:
        entryGroups.find((row) => row.userId === userId)?._count._all ?? 0,
      rescues:
        rescueGroups.find((row) => row.recoveredById === userId)?._count._all ??
        0,
      talentPoints:
        talentGroups.find((row) => row.userId === userId)?._count._all ?? 0,
    })),
    pendingMascotRewards: pendingMascotRewards.map((feat) => {
      const reward = feat.data as {
        pokemonId: number;
        basePokemonId: number;
        name: string;
        floor?: number;
        reason?: string;
      };
      return {
        id: feat.id,
        ...reward,
        sprite:
          TOWER_EXCLUSIVE_MASCOTS.find(
            (entry) => entry.pokemonId === reward.pokemonId,
          )?.sprite ?? "",
      };
    }),
    bossChoice: bossChoicePending
      ? {
          id: bossChoicePending.id,
          options: TOWER_EXCLUSIVE_MASCOTS.slice(0, 7),
        }
      : null,
    exclusiveMascotCodes: TOWER_EXCLUSIVE_MASCOTS.map(
      ({ code, pokemonId, name }) => ({ code, pokemonId, name }),
    ),
    towerTicketQuantity: supplyCounts.ticketCount,
    eventDisclosure: buildTowerEventDisclosure(config, supplyCounts),
    knowledge: unlockedTowerScenes(scenes, failures)
      .filter((scene) => narrativeUnlockedIds.has(scene.id) && scene.knowledgeTitle?.trim())
      .map((scene) => ({
        id: scene.id,
        title: scene.knowledgeTitle!,
        text: scene.knowledgeText || scene.text,
        floor: scene.floor,
      })),
    activeRun: active?.run ?? null,
    nextEntryAt:
      nextEntryMs > Date.now() ? new Date(nextEntryMs).toISOString() : null,
    roles: TOWER_EXPEDITION_ROLES.map((r) => ({
      key: r.key,
      label: r.label,
      exploration: r.exploration,
      benefit: r.benefit,
      gameplayTip: r.gameplayTip,
      stances: r.stances,
    })),
    mascots: mascots.map((m) => ({
      ...m,
      name: m.nickname ?? getPokemonName(m.pokemonId),
    })),
    rooms: openRuns
      .filter((run) => canJoinTowerLobby(run.partyProfile, run.members.length))
      .map((run) => {
        const lobby = (
          (run.volatileState ?? {}) as {
            lobby?: {
              code?: string;
              hostId?: string;
              ready?: Record<string, boolean>;
            };
          }
        ).lobby;
        const host =
          run.members.find((member) => member.userId === lobby?.hostId) ??
          run.members[0];
        return {
          id: run.id,
          code: lobby?.code ?? run.id.slice(-6).toUpperCase(),
          pace: run.pace,
          partyProfile: run.partyProfile,
          hostId: host?.userId ?? null,
          host: roomUsers.get(host?.userId ?? "") ?? "Jogador",
          hostSetup: host
            ? {
                expeditionRole: host.expeditionRole,
                stances: host.mascots.map((mascot) => mascot.currentStance),
              }
            : null,
          members: run.members.map((m) => ({
            userId: m.userId,
            name: roomUsers.get(m.userId) ?? "Jogador",
            ready: Boolean(lobby?.ready?.[m.userId]),
            expeditionRole: m.expeditionRole,
            roleLabel:
              TOWER_ROLE_BY_KEY[m.expeditionRole]?.label ?? m.expeditionRole,
            mascots: [...m.mascots].sort((a, b) => (a.formationSlot ?? 0) - (b.formationSlot ?? 0)).map((mascot) => {
              const detail = roomMascotById.get(mascot.mascotId);
              return {
                pokemonId: detail?.pokemonId ?? 0,
                isShiny: detail?.isShiny ?? false,
                name:
                  detail?.nickname ??
                  (detail ? getPokemonName(detail.pokemonId) : "Mascote"),
                level: detail?.level ?? 0,
                stance: mascot.currentStance,
                formationSlot: mascot.formationSlot,
              };
            }),
          })),
        };
      }),
  };
}

export async function claimTowerMascotRewardAction(
  featId: string,
  personality: MascotPersonality,
) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  if (!Object.values(MascotPersonality).includes(personality))
    return { error: "Personalidade inválida." };
  await ensureTowerExclusiveSpecies();
  const player = await getSessionPlayer(user.id);
  if (!player) return { error: "Jogador não encontrado." };
  const feat = await prisma.towerFeat.findFirst({
    where: { id: featId, userId: user.id, featKey: "TOWER_MASCOT_PENDING" },
  });
  if (!feat) return { error: "Esta recompensa já foi recebida ou não existe." };
  const data = feat.data as {
    pokemonId: number;
    basePokemonId: number;
    name: string;
  };
  const species = TOWER_EXCLUSIVE_MASCOTS.find(
    (entry) => entry.pokemonId === data.pokemonId,
  );
  if (!species) return { error: "Mascote exclusivo não reconhecido." };
  const stats = computeProceduralStats(
    species.basePokemonId,
    55,
    personality,
    [17, 26],
  );
  await prisma.$transaction(async (tx) => {
    const recheck = await tx.towerFeat.findFirst({
      where: { id: featId, userId: user.id, featKey: "TOWER_MASCOT_PENDING" },
    });
    if (!recheck) throw new Error("Recompensa já resgatada.");
    const mascot = await tx.mascot.create({
      data: {
        playerId: player.id,
        pokemonId: species.pokemonId,
        nickname: species.name,
        speciesNameOverride: species.name,
        primaryTypeOverride: species.primaryType,
        secondaryTypeOverride:
          "secondaryType" in species ? species.secondaryType : null,
        staticSpriteUrlOverride: species.sprite,
        animatedSpriteUrlOverride: species.sprite,
        generationOverride: 0,
        level: 55,
        personality,
        ...stats,
        hatchedFromEggType: "LAB",
        hatchedFromEggOrigin: "TOWER_REBEL_LAB",
        hatchedPokemonId: species.pokemonId,
        happiness: 70,
      },
    });
    await tx.playerPokemonDex.upsert({
      where: {
        playerId_pokemonId: {
          playerId: player.id,
          pokemonId: species.pokemonId,
        },
      },
      create: {
        playerId: player.id,
        pokemonId: species.pokemonId,
        source: "TOWER_REWARD",
      },
      update: {},
    });
    await tx.towerFeat.update({
      where: { id: featId },
      data: {
        featKey: "TOWER_MASCOT_CLAIMED",
        data: { ...data, personality, mascotId: mascot.id },
      },
    });
  });
  revalidatePath(PATH);
  revalidatePath("/mascotes");
  return {
    ok: true as const,
    mascot: {
      name: species.name,
      pokemonId: species.pokemonId,
      sprite: species.sprite,
      level: 55,
      personality,
      stats,
      origin: "Ovo de Laboratório · Torre dos Rebeldes",
    },
  };
}

/** Escolha única entre os sete regentes, liberada ao concluir o último andar. */
export async function claimTowerBossChoiceAction(
  featId: string,
  pokemonId: number,
  personality: MascotPersonality,
) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  if (!Object.values(MascotPersonality).includes(personality)) return { error: "Personalidade inválida." };
  const species = TOWER_EXCLUSIVE_MASCOTS.slice(0, 7).find((entry) => entry.pokemonId === pokemonId);
  if (!species) return { error: "Escolha um dos sete regentes da Torre." };
  await ensureTowerExclusiveSpecies();
  const player = await getSessionPlayer(user.id);
  if (!player) return { error: "Jogador não encontrado." };
  const stats = computeProceduralStats(species.basePokemonId, 55, personality, [17, 26]);
  const simulated = await prisma.$transaction(async (tx) => {
    const pending = await tx.towerFeat.findFirst({ where: { id: featId, userId: user.id, featKey: "TOWER_BOSS_CHOICE_PENDING" } });
    if (!pending) throw new Error("Esta escolha já foi utilizada ou não existe.");
    if ((pending.data as { debug?: boolean } | null)?.debug) {
      await tx.towerFeat.delete({ where: { id: pending.id } });
      return true;
    }
    const mascot = await tx.mascot.create({
      data: {
        playerId: player.id, pokemonId: species.pokemonId, nickname: species.name,
        speciesNameOverride: species.name, primaryTypeOverride: species.primaryType,
        secondaryTypeOverride: "secondaryType" in species ? species.secondaryType : null,
        staticSpriteUrlOverride: species.sprite, animatedSpriteUrlOverride: species.sprite,
        generationOverride: 0, level: 55, personality, ...stats,
        hatchedFromEggType: "LAB", hatchedFromEggOrigin: "TOWER_REBEL_LAB",
        hatchedPokemonId: species.pokemonId, happiness: 70,
      },
    });
    await tx.playerPokemonDex.upsert({
      where: { playerId_pokemonId: { playerId: player.id, pokemonId: species.pokemonId } },
      create: { playerId: player.id, pokemonId: species.pokemonId, source: "TOWER_FINAL_CHOICE" }, update: {},
    });
    await tx.towerFeat.update({
      where: { id: featId },
      data: { featKey: "TOWER_BOSS_CHOICE_CLAIMED", data: { pokemonId, name: species.name, personality, mascotId: mascot.id } },
    });
    return false;
  });
  revalidatePath(PATH); revalidatePath("/mascotes");
  return { ok: true as const, mascot: { name: species.name, pokemonId, sprite: species.sprite, level: 55, personality, stats, origin: simulated ? "Simulação administrativa · nada foi entregue" : "Ovo de Laboratório · Escolha do último andar" } };
}

/** Debug: abre a escolha final real para a própria conta admin, sem concluir uma run. */
export async function debugGrantTowerBossChoiceAction() {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito." };
  const existing = await prisma.towerFeat.findFirst({ where: { userId: user.id, featKey: "TOWER_BOSS_CHOICE_PENDING" } });
  if (!existing)
    await prisma.towerFeat.create({ data: { userId: user.id, featKey: "TOWER_BOSS_CHOICE_PENDING", data: { debug: true, unlockedAtFloor: 7 } } });
  revalidatePath(PATH);
  return { ok: true as const };
}

/** Simula o nascimento exclusivo sem criar mascote nem registrar progresso. */
export async function debugTowerMascotRewardPreviewAction(
  pokemonId: number,
  personality: MascotPersonality,
) {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito." };
  if (!Object.values(MascotPersonality).includes(personality))
    return { error: "Personalidade inválida." };
  const species = TOWER_EXCLUSIVE_MASCOTS.find(
    (entry) => entry.pokemonId === pokemonId,
  );
  if (!species) return { error: "Mascote exclusivo não reconhecido." };
  await ensureTowerExclusiveSpecies();
  const stats = computeProceduralStats(
    species.basePokemonId,
    55,
    personality,
    [17, 26],
  );
  const records = await prisma.towerFeat.findMany({
    where: {
      userId: user.id,
      featKey: { in: ["TOWER_MASCOT_PENDING", "TOWER_MASCOT_CLAIMED"] },
      data: { path: ["pokemonId"], equals: species.pokemonId },
    },
    select: { featKey: true },
  });
  return {
    ok: true as const,
    mascot: {
      pokemonId: species.pokemonId,
      basePokemonId: species.basePokemonId,
      name: species.name,
      code: species.code,
      sprite: species.sprite,
      level: 55,
      personality,
      stats,
      origin: "Ovo de Laboratório · Torre dos Rebeldes",
      alreadyClaimed: records.some(
        (record) => record.featKey === "TOWER_MASCOT_CLAIMED",
      ),
      pending: records.some(
        (record) => record.featKey === "TOWER_MASCOT_PENDING",
      ),
    },
  };
}

const LEGACY_TALENT_KEYS = [
  "PRESSURE",
  "COMBAT",
  "BOSS",
  "LUCK",
  "RESCUE",
] as const;
export async function spendTowerTalentAction(key: string, requested = 1) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  const isLegacy = (LEGACY_TALENT_KEYS as readonly string[]).includes(key);
  const catalog = TOWER_TALENTS.find((talent) => talent.key === key);
  if (!isLegacy && !catalog) return { error: "Talento inválido." };
  const maxRank = catalog?.maxRank ?? 5;
  const rows = await prisma.towerCommunityProgress.findMany({
    where: { floorId: 1, metricKey: { startsWith: "TALENT" } },
  });
  const value = (metric: string) =>
    rows.find((row) => row.metricKey === metric)?.value ?? 0;
  const earned = value("TALENT_POINTS");
  const spent = rows
    .filter((row) => row.metricKey.startsWith("TALENT:"))
    .reduce((sum, row) => sum + row.value, 0);
  const rank = value(`TALENT:${key}`);
  const available = Math.max(0, Math.floor(earned - spent));
  if (available <= 0)
    return { error: "Você não possui pontos de talento disponíveis." };
  if (rank >= maxRank)
    return { error: "Este talento já atingiu o nível máximo." };
  const amount = Math.max(
    1,
    Math.min(available, maxRank - Math.floor(rank), Math.floor(requested || 1)),
  );
  await prisma.towerCommunityProgress.upsert({
    where: { floorId_metricKey: { floorId: 1, metricKey: `TALENT:${key}` } },
    create: { floorId: 1, metricKey: `TALENT:${key}`, value: amount },
    update: { value: { increment: amount } },
  });
  revalidatePath(PATH);
  return { ok: true as const, amount };
}

/** Editor narrativo data-driven. Imagens enviadas são persistidas no Storage. */
export async function saveTowerNarrativeScenesAction(
  input: TowerNarrativeScene[],
) {
  const user = await requireTowerAdmin();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  if (!Array.isArray(input) || input.length > 250)
    return { error: "Lista de cenas inválida." };
  const scenes: TowerNarrativeScene[] = [];
  for (let index = 0; index < input.length; index++) {
    const raw = input[index];
    if (
      !raw ||
      !raw.trigger ||
      !raw.speaker?.trim() ||
      !raw.text?.trim()
    ) {
      return {
        error: `A cena ${index + 1} possui campos obrigatórios inválidos.`,
      };
    }
    const id = raw.id?.trim() || `tower-scene-${Date.now()}-${index}`;
    const backgroundUrl = raw.backgroundUrl?.startsWith("data:image/")
      ? await uploadDataUrlAsset(
          raw.backgroundUrl,
          "events/tower/scenes",
          `${id}-background`,
        )
      : raw.backgroundUrl?.trim() ||
        "/events/torre-dos-rebeldes/background.webp";
    const characterUrl = raw.characterUrl?.startsWith("data:image/")
      ? await uploadDataUrlAsset(
          raw.characterUrl,
          "events/tower/scenes",
          `${id}-character`,
        )
      : raw.characterUrl?.trim() ||
        "/events/torre-dos-rebeldes/leaders/06_meowth_rebelde.webp";
    scenes.push({
      id,
      groupId: raw.groupId?.trim() || "PERSONALIZADO",
      groupTitle: raw.groupTitle?.trim() || "Cenas personalizadas",
      trigger: raw.trigger,
      floor: Math.max(0, Math.min(7, Math.trunc(raw.floor || 0))),
      title: raw.title?.trim() || "Cena da Torre",
      speaker: raw.speaker.trim(),
      secondarySpeaker: raw.secondarySpeaker?.trim() || null,
      text: raw.text.trim(),
      followup: raw.followup?.trim() || null,
      backgroundUrl,
      characterUrl,
      characterSide: raw.characterSide === "LEFT" ? "LEFT" : "RIGHT",
      tone: raw.tone?.trim() || "misterioso",
      oncePerPlayer: raw.oncePerPlayer !== false,
      conditionNotes: raw.conditionNotes?.trim() || "",
      enabled: raw.enabled !== false,
      order: Number.isFinite(raw.order) ? Math.trunc(raw.order) : index * 10,
      minFailures: Math.max(0, Math.trunc(raw.minFailures ?? 0)),
      knowledgeTitle: raw.knowledgeTitle?.trim() || undefined,
      knowledgeText: raw.knowledgeText?.trim() || undefined,
    });
  }
  await prisma.appSetting.upsert({
    where: { key: TOWER_NARRATIVE_KEY },
    create: {
      key: TOWER_NARRATIVE_KEY,
      value: scenes as unknown as Prisma.InputJsonValue,
    },
    update: { value: scenes as unknown as Prisma.InputJsonValue },
  });
  revalidatePath(PATH);
  return { ok: true as const, scenes };
}

/** Cria a expedição. A formação é ordenada: slots 1–2 ativos, 3–4 reservas solo. */
export async function createTowerRunAction(input: {
  pace: TowerPaceMode;
  expeditionRole: TowerExpeditionRole;
  partyProfile?: TowerPartyProfile;
  mascotIds: string[];
  stanceByMascot?: Record<string, string>;
}): Promise<{ error: string } | { ok: true; runId: string }> {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { error: "Jogador não encontrado." };
  const config = await getTowerConfig();

  if (input.pace !== "ONLINE" && input.pace !== "SLOW")
    return { error: "Ritmo inválido." };
  if (!TOWER_ROLE_BY_KEY[input.expeditionRole])
    return { error: "Função de Expedição inválida." };
  // Compatibilidade com o cliente anterior até a interface oferecer a escolha explícita.
  const profile = input.partyProfile ?? "GROUP";
  if (profile !== "SOLO" && profile !== "GROUP")
    return { error: "Perfil de expedição inválido." };
  const formation = validateTowerFormation(profile, input.mascotIds ?? []);
  if (!formation.ok) return { error: formation.reason };
  const ids = formation.slots.map((slot) => slot.mascotId);

  if (await findActiveRunForUser(user.id))
    return { error: "Você já possui uma expedição ativa na Torre." };

  const lastAt = await lastEntryAt(user.id);
  if (lastAt !== null) {
    const nextAt = lastAt + config.entryCooldownMinutes * 60_000;
    if (Date.now() < nextAt) {
      return {
        error: `Cooldown de entrada ativo — disponível às ${new Date(nextAt).toLocaleTimeString("pt-BR")}.`,
      };
    }
  }

  const mascots = await prisma.mascot.findMany({
    where: {
      id: { in: ids },
      playerId: player.id,
      ...(await playerSeasonFilter(player.id)),
      arenaState: "FREE",
      bazarListed: false,
      expeditions: { none: { status: "ACTIVE" } },
    },
    select: {
      id: true,
      level: true,
      statVitality: true,
      preferredCombatRole: true,
    },
  });
  if (mascots.length !== ids.length)
    return { error: "Um ou mais mascotes não estão disponíveis." };
  const mascotById = new Map(mascots.map((mascot) => [mascot.id, mascot]));

  // Ticket da Torre: exigência configurável — desligada em desenvolvimento.
  // if (config.requireTicket) { /* consumir Ticket da Torre do inventário */ }

  const seed = randomBytes(12).toString("base64url");
  const allowedStances = TOWER_ROLE_BY_KEY[input.expeditionRole].stances;
  const run = await prisma.$transaction(async (tx) => {
    // Serializa criações/entradas da mesma conta; a verificação fora da transação
    // é apenas feedback rápido e não protege contra duas requisições simultâneas.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tower-user:${user.id}`}))`;
    const existing = await tx.towerRunMember.findFirst({
      where: { userId: user.id, afkRemoved: false, run: { status: { in: ["LOBBY", "ACTIVE"] } } },
      select: { id: true },
    });
    if (existing) return null;
    const stillAvailable = await tx.mascot.count({
      where: { id: { in: ids }, playerId: player.id, arenaState: "FREE", bazarListed: false,
        expeditions: { none: { status: "ACTIVE" } } },
    });
    if (stillAvailable !== ids.length) return null;
    const created = await tx.towerRun.create({
      data: {
        pace: input.pace,
        partyProfile: profile,
        balanceVersion: 2,
        seed,
        status: "LOBBY",
        resolutionOrder: [user.id],
        volatileState: {
          lobby: {
            code: randomBytes(3).toString("hex").toUpperCase(),
            hostId: user.id,
            ready: { [user.id]: false },
          },
        },
      },
    });
    const member = await tx.towerRunMember.create({
      data: {
        runId: created.id,
        userId: user.id,
        expeditionRole: input.expeditionRole,
        resolutionIndex: 0,
      },
    });
    for (const slot of formation.slots) {
      const m = mascotById.get(slot.mascotId)!;
      const maxHp = towerMaxHp(m.level, m.statVitality);
      await tx.towerRunMascot.create({
        data: {
          memberId: member.id,
          mascotId: m.id,
          formationSlot: slot.formationSlot,
          ownerUserId: user.id,
          currentHp: maxHp,
          maxHp,
          currentStance: allowedStances.includes(
            normalizeCombatRole(input.stanceByMascot?.[m.id]),
          )
            ? normalizeCombatRole(input.stanceByMascot?.[m.id])
            : initialStanceFor(input.expeditionRole, m.preferredCombatRole),
          allowedStances,
          state: "IN_TOWER",
        },
      });
    }
    return created;
  });
  if (!run) return { error: "Você já está em uma expedição ou um mascote deixou de estar disponível." };
  revalidatePath(PATH);
  return { ok: true as const, runId: run.id };
}

/** Entra em uma sala aberta. Cada integrante leva sua própria classe, posturas e dois mascotes. */
export async function joinTowerRoomAction(input: {
  runId: string;
  expeditionRole: TowerExpeditionRole;
  mascotIds: string[];
  stanceByMascot?: Record<string, string>;
}) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { error: "Jogador não encontrado." };
  if (await findActiveRunForUser(user.id))
    return { error: "Você já participa de uma expedição ativa." };
  const role = TOWER_ROLE_BY_KEY[input.expeditionRole];
  if (!role) return { error: "Classe inválida." };
  const formation = validateTowerFormation("GROUP", input.mascotIds ?? []);
  if (!formation.ok) return { error: formation.reason };
  const ids = formation.slots.map((slot) => slot.mascotId);
  const mascots = await prisma.mascot.findMany({
    where: {
      id: { in: ids },
      playerId: player.id,
      ...(await playerSeasonFilter(player.id)),
      arenaState: "FREE",
      bazarListed: false,
      expeditions: { none: { status: "ACTIVE" } },
    },
    select: {
      id: true,
      level: true,
      statVitality: true,
      preferredCombatRole: true,
    },
  });
  if (mascots.length !== 2)
    return { error: "Um dos mascotes não está disponível." };
  const mascotById = new Map(mascots.map((mascot) => [mascot.id, mascot]));
  const joined = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tower-user:${user.id}`}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${runLockKey(input.runId)})`;
    const existing = await tx.towerRunMember.findFirst({
      where: { userId: user.id, afkRemoved: false, run: { status: { in: ["LOBBY", "ACTIVE"] } } },
      select: { id: true },
    });
    if (existing) return false;
    const stillAvailable = await tx.mascot.count({
      where: { id: { in: ids }, playerId: player.id, arenaState: "FREE", bazarListed: false,
        expeditions: { none: { status: "ACTIVE" } } },
    });
    if (stillAvailable !== ids.length) return false;
    const run = await tx.towerRun.findUnique({
      where: { id: input.runId },
      include: { members: true },
    });
    if (!run || run.status !== "LOBBY" || !canJoinTowerLobby(run.partyProfile, run.members.length))
      throw new Error("Sala indisponível ou cheia.");
    const member = await tx.towerRunMember.create({
      data: {
        runId: run.id,
        userId: user.id,
        expeditionRole: input.expeditionRole,
        resolutionIndex: run.members.length,
      },
    });
    for (const slot of formation.slots) {
      const m = mascotById.get(slot.mascotId)!;
      const maxHp = towerMaxHp(m.level, m.statVitality);
      const requested = normalizeCombatRole(input.stanceByMascot?.[m.id]);
      await tx.towerRunMascot.create({
        data: {
          memberId: member.id,
          mascotId: m.id,
          formationSlot: run.partyProfile === null ? null : slot.formationSlot,
          ownerUserId: user.id,
          currentHp: maxHp,
          maxHp,
          currentStance: role.stances.includes(requested)
            ? requested
            : initialStanceFor(input.expeditionRole, m.preferredCombatRole),
          allowedStances: role.stances,
          state: "IN_TOWER",
        },
      });
    }
    const vol = (run.volatileState ?? {}) as {
      lobby?: {
        code?: string;
        hostId?: string;
        ready?: Record<string, boolean>;
      };
    };
    await tx.towerRun.update({
      where: { id: run.id },
      data: {
        resolutionOrder: [...run.members.map((m) => m.userId), user.id],
        volatileState: {
          ...vol,
          lobby: {
            ...vol.lobby,
            hostId: vol.lobby?.hostId ?? run.members[0]?.userId,
            ready: { ...(vol.lobby?.ready ?? {}), [user.id]: false },
          },
        } as Prisma.InputJsonValue,
      },
    });
    return true;
  });
  if (!joined) return { error: "Você já está em uma expedição ou um mascote deixou de estar disponível." };
  revalidatePath(PATH);
  return { ok: true as const, runId: input.runId };
}

/** Confirma ou reabre a preparação. Iniciar só é permitido ao host com todos prontos. */
export async function setTowerReadyAction(runId: string, ready: boolean) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${runLockKey(runId)})`;
    const run = await tx.towerRun.findUnique({
      where: { id: runId }, include: { members: true },
    });
    if (!run || run.status !== "LOBBY" || !run.members.some((m) => m.userId === user.id))
      return false;
    const vol = (run.volatileState ?? {}) as {
      lobby?: { code?: string; hostId?: string; ready?: Record<string, boolean> };
    };
    await tx.towerRun.update({
      where: { id: runId },
      data: { volatileState: {
        ...vol,
        lobby: {
          ...vol.lobby,
          hostId: vol.lobby?.hostId ?? run.members[0]?.userId,
          ready: { ...(vol.lobby?.ready ?? {}), [user.id]: ready },
        },
      } as Prisma.InputJsonValue },
    });
    return true;
  });
  if (!updated) return { error: "Sala não encontrada." };
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function removeTowerLobbyMemberAction(
  runId: string,
  targetUserId: string,
) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  const run = await prisma.towerRun.findUnique({
    where: { id: runId },
    include: { members: true },
  });
  if (!run || run.status !== "LOBBY") return { error: "Sala indisponível." };
  const vol = (run.volatileState ?? {}) as {
    lobby?: { hostId?: string; ready?: Record<string, boolean> };
  };
  const hostId = vol.lobby?.hostId ?? run.members[0]?.userId;
  if (hostId !== user.id)
    return { error: "Somente o dono pode remover jogadores." };
  if (targetUserId === hostId)
    return { error: "O dono deve cancelar a sala para sair." };
  const target = run.members.find((member) => member.userId === targetUserId);
  if (!target) return { error: "Jogador não está na sala." };
  const ready = { ...(vol.lobby?.ready ?? {}) };
  delete ready[targetUserId];
  await prisma.$transaction([
    prisma.towerRunMember.delete({ where: { id: target.id } }),
    prisma.towerRun.update({
      where: { id: runId },
      data: {
        resolutionOrder: run.members
          .filter((member) => member.userId !== targetUserId)
          .map((member) => member.userId),
        volatileState: {
          ...vol,
          lobby: { ...vol.lobby, hostId, ready },
        } as Prisma.InputJsonValue,
      },
    }),
  ]);
  revalidatePath(PATH);
  return { ok: true as const };
}

/** Um membro (não-dono) sai da sala por conta própria, sem encerrar a run. */
export async function leaveTowerRoomAction(runId: string) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  const run = await prisma.towerRun.findUnique({
    where: { id: runId },
    include: { members: true },
  });
  if (!run || run.status !== "LOBBY") return { error: "Sala indisponível." };
  const vol = (run.volatileState ?? {}) as {
    lobby?: { hostId?: string; ready?: Record<string, boolean> };
  };
  const hostId = vol.lobby?.hostId ?? run.members[0]?.userId;
  const me = run.members.find((member) => member.userId === user.id);
  if (!me) return { error: "Você não está nesta sala." };
  if (hostId === user.id)
    return { error: "O dono deve cancelar a sala para sair." };
  const ready = { ...(vol.lobby?.ready ?? {}) };
  delete ready[user.id];
  await prisma.$transaction([
    prisma.towerRunMember.delete({ where: { id: me.id } }),
    prisma.towerRun.update({
      where: { id: runId },
      data: {
        resolutionOrder: run.members
          .filter((member) => member.userId !== user.id)
          .map((member) => member.userId),
        volatileState: {
          ...vol,
          lobby: { ...vol.lobby, hostId, ready },
        } as Prisma.InputJsonValue,
      },
    }),
  ]);
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function updateTowerLobbyClassAction(
  runId: string,
  expeditionRole: TowerExpeditionRole,
) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  const role = TOWER_ROLE_BY_KEY[expeditionRole];
  if (!role) return { error: "Classe inválida." };
  const run = await prisma.towerRun.findUnique({
    where: { id: runId },
    include: { members: { include: { mascots: true } } },
  });
  const member = run?.members.find((entry) => entry.userId === user.id);
  if (!run || run.status !== "LOBBY" || !member)
    return { error: "A classe só pode ser alterada no lobby." };
  const lobby = (
    (run.volatileState ?? {}) as { lobby?: { ready?: Record<string, boolean> } }
  ).lobby;
  if (lobby?.ready?.[user.id])
    return { error: "Cancele o Pronto antes de trocar de classe." };
  await prisma.$transaction([
    prisma.towerRunMember.update({
      where: { id: member.id },
      data: { expeditionRole },
    }),
    ...member.mascots.map((mascot) =>
      prisma.towerRunMascot.update({
        where: { id: mascot.id },
        data: {
          allowedStances: role.stances,
          currentStance: role.stances.includes(
            normalizeCombatRole(mascot.currentStance),
          )
            ? mascot.currentStance
            : role.stances[0],
        },
      }),
    ),
  ]);
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function updateTowerLobbyMascotsAction(
  runId: string,
  mascotIds: string[],
  stanceByMascot: Record<string, string> = {},
) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  const player = await getSessionPlayer(user.id);
  if (!player) return { error: "Jogador não encontrado." };
  const run = await prisma.towerRun.findUnique({
    where: { id: runId },
    include: { members: { include: { mascots: true } } },
  });
  const member = run?.members.find((entry) => entry.userId === user.id);
  if (!run || run.status !== "LOBBY" || !member)
    return { error: "Equipe só pode ser alterada no lobby." };
  const profile = run.partyProfile ?? "GROUP";
  const formation = validateTowerFormation(profile, mascotIds);
  if (!formation.ok) return { error: formation.reason };
  const ids = formation.slots.map((slot) => slot.mascotId);
  const lobby = (
    (run.volatileState ?? {}) as { lobby?: { ready?: Record<string, boolean> } }
  ).lobby;
  if (!canEditTowerFormation(run.status, Boolean(lobby?.ready?.[user.id])))
    return { error: "Cancele o Pronto antes de atualizar os mascotes." };
  const mascots = await prisma.mascot.findMany({
    where: {
      id: { in: ids },
      playerId: player.id,
      ...(await playerSeasonFilter(player.id)),
      arenaState: "FREE",
      bazarListed: false,
      expeditions: { none: { status: "ACTIVE" } },
    },
    select: {
      id: true,
      level: true,
      statVitality: true,
      preferredCombatRole: true,
    },
  });
  if (mascots.length !== ids.length)
    return { error: "Um dos mascotes não está disponível." };
  const role = TOWER_ROLE_BY_KEY[member.expeditionRole];
  const mascotById = new Map(mascots.map((mascot) => [mascot.id, mascot]));
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${runLockKey(runId)})`;
    const latest = await tx.towerRun.findUnique({
      where: { id: runId },
      select: { status: true, partyProfile: true, volatileState: true, members: { select: { id: true, userId: true } } },
    });
    const latestReady = ((latest?.volatileState ?? {}) as { lobby?: { ready?: Record<string, boolean> } }).lobby?.ready?.[user.id] ?? false;
    if (!latest || latest.partyProfile !== run.partyProfile ||
        !latest.members.some((entry) => entry.id === member.id && entry.userId === user.id) ||
        !canEditTowerFormation(latest.status, latestReady))
      throw new Error("Cancele o Pronto antes de atualizar os mascotes.");
    await tx.towerRunMascot.deleteMany({ where: { memberId: member.id } });
    for (const slot of formation.slots) {
      const mascot = mascotById.get(slot.mascotId)!;
      const maxHp = towerMaxHp(mascot.level, mascot.statVitality);
      const requested = normalizeCombatRole(stanceByMascot[mascot.id]);
      await tx.towerRunMascot.create({
        data: {
          memberId: member.id,
          mascotId: mascot.id,
          formationSlot: run.partyProfile === null ? null : slot.formationSlot,
          ownerUserId: user.id,
          currentHp: maxHp,
          maxHp,
          currentStance: role.stances.includes(requested)
            ? requested
            : initialStanceFor(
                member.expeditionRole,
                mascot.preferredCombatRole,
              ),
          allowedStances: role.stances,
          state: "IN_TOWER",
        },
      });
    }
  });
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function updateTowerLobbyStanceAction(
  runId: string,
  mascotId: string,
  stance: string,
) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  const snapshot = await prisma.towerRunMascot.findFirst({
    where: { mascotId, member: { runId, userId: user.id } },
    include: { member: { include: { run: true } } },
  });
  if (!snapshot || snapshot.member.run.status !== "LOBBY")
    return { error: "Postura só pode ser alterada no lobby." };
  const lobby = (
    (snapshot.member.run.volatileState ?? {}) as {
      lobby?: { ready?: Record<string, boolean> };
    }
  ).lobby;
  if (lobby?.ready?.[user.id])
    return { error: "Cancele o Pronto antes de alterar posturas." };
  const normalized = normalizeCombatRole(stance);
  const allowed = Array.isArray(snapshot.allowedStances)
    ? snapshot.allowedStances.map(String)
    : [];
  if (!allowed.includes(normalized))
    return { error: "Postura incompatível com sua classe." };
  await prisma.towerRunMascot.update({
    where: { id: snapshot.id },
    data: { currentStance: normalized },
  });
  revalidatePath(PATH);
  return { ok: true as const };
}

/** Encerra/abandona a expedição do usuário (uso em dev enquanto não há gameplay). */
export async function abandonTowerRunAction(
  runId: string,
): Promise<{ error: string } | { ok: true }> {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  const member = await prisma.towerRunMember.findFirst({
    where: { runId, userId: user.id },
    select: { id: true },
  });
  if (!member) return { error: "Você não participa desta expedição." };
  await prisma.towerRun.update({
    where: { id: runId },
    data: { status: "ABANDONED", endedAt: new Date() },
  });
  revalidatePath(PATH);
  return { ok: true as const };
}

// ── Turn Engine (janela global; Online 5min / Lento 4h) ──────────────────────
// Núcleo em @/lib/tower/turn (compartilhado com o cron; não exposto como action).

/** Inicia a expedição no grafo de salas, LOBBY → ACTIVE e abre a 1ª janela. */
export async function startTowerExpeditionAction(
  runId: string,
): Promise<{ error: string } | { ok: true }> {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  const run = await prisma.towerRun.findUnique({
    where: { id: runId },
    select: {
      id: true,
      status: true,
      pace: true,
      seed: true,
      partyProfile: true,
      volatileState: true,
      members: {
        select: {
          userId: true,
          resolutionIndex: true,
          expeditionRole: true,
          mascots: { select: { mascotId: true, currentStance: true, formationSlot: true } },
        },
      },
    },
  });
  if (!run) return { error: "Expedição não encontrada." };
  if (!run.members.some((m) => m.userId === user.id))
    return { error: "Você não participa desta expedição." };
  if (run.status !== "LOBBY")
    return { error: "Esta expedição já foi iniciada." };
  const lobby = (
    (run.volatileState ?? {}) as {
      lobby?: { hostId?: string; ready?: Record<string, boolean> };
    }
  ).lobby;
  if ((lobby?.hostId ?? run.members[0]?.userId) !== user.id)
    return { error: "Somente o criador da sala pode iniciar." };
  if (!run.members.every((m) => lobby?.ready?.[m.userId]))
    return { error: "Todos os jogadores precisam marcar Pronto." };
  if (run.partyProfile === "SOLO" && run.members.length !== 1)
    return { error: "A expedição Solo exige um único treinador." };
  if (run.partyProfile === "GROUP" && (run.members.length < 2 || run.members.length > 3))
    return { error: "A expedição em Grupo exige dois ou três treinadores." };
  if (run.partyProfile) {
    for (const member of run.members) {
      const ordered = [...member.mascots].sort((a, b) => (a.formationSlot ?? 0) - (b.formationSlot ?? 0));
      const formation = validateTowerFormation(run.partyProfile, ordered.map((mascot) => mascot.mascotId));
      if (!formation.ok || ordered.some((mascot, index) => mascot.formationSlot !== index + 1))
        return { error: "Formação incompleta ou inválida no lobby." };
    }
  }
  const config = await getTowerConfig();
  await ensureTowerTicket();
  await ensureTowerReviveItem();
  const memberPlayers = await prisma.player.findMany({
    where: { userId: { in: run.members.map((member) => member.userId) } },
    select: { id: true, userId: true },
  });
  if (config.requireTicket) {
    const inventories = await prisma.playerInventory.findMany({
      where: {
        playerId: { in: memberPlayers.map((player) => player.id) },
        itemId: TOWER_TICKET_ID,
      },
      select: { playerId: true, quantity: true },
    });
    const missing = memberPlayers.filter(
      (player) =>
        (inventories.find((inventory) => inventory.playerId === player.id)
          ?.quantity ?? 0) < 1,
    );
    if (missing.length)
      return {
        error: `${missing.length} jogador(es) não possuem Ticket da Torre. Nada foi consumido.`,
      };
  }

  const progress = await prisma.towerCommunityProgress.findMany({
    where: { floorId: 1 },
  });
  const unlocked = progress
    .filter((entry) => entry.value >= TOWER_STUDY_TARGET)
    .map((entry) => entry.metricKey);
  const roleCounters = [
    ...new Set(run.members.map((member) => `ROLE:${member.expeditionRole}`)),
  ];
  const pressureTalent =
    progress.find((row) => row.metricKey === "TALENT:PRESSURE")?.value ?? 0;
  const talentFx = resolveTowerTalents(
    (key) =>
      progress.find((row) => row.metricKey === `TALENT:${key}`)?.value ?? 0,
  );
  const order = [...run.members]
    .sort((a, b) => a.resolutionIndex - b.resolutionIndex)
    .map((m) => m.userId);
  const exploration = newExpeditionState({
    ...generateTowerRoomGraph(run.seed),
    countermeasures: [...unlocked, ...roleCounters],
    pressureShield:
      (unlocked.includes("WARD") ? 2 : 0) +
      (unlocked.includes("BULWARK") ? 1 : 0) +
      pressureTalent +
      talentFx.pressureShieldStart,
  }, order);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${runLockKey(runId)})`;
    const latest = await tx.towerRun.findUnique({
      where: { id: runId },
      select: { status: true, partyProfile: true, volatileState: true, members: { select: { userId: true, mascots: { select: { mascotId: true, formationSlot: true } } } } },
    });
    const latestReady = ((latest?.volatileState ?? {}) as { lobby?: { ready?: Record<string, boolean> } }).lobby?.ready ?? {};
    if (!latest || latest.status !== "LOBBY" || latest.partyProfile !== run.partyProfile ||
      latest.members.length !== run.members.length ||
      !latest.members.every((member) => latestReady[member.userId] &&
        run.members.some((earlier) => earlier.userId === member.userId &&
          earlier.mascots.length === member.mascots.length &&
          earlier.mascots.every((mascot) => member.mascots.some((current) =>
            current.mascotId === mascot.mascotId && current.formationSlot === mascot.formationSlot)))))
      throw new Error("O lobby mudou durante o início da expedição. Tente novamente.");
    if (latest.partyProfile === "SOLO" && latest.members.length !== 1)
      throw new Error("Lobby Solo não pode ter convidados.");
    if (latest.partyProfile === "GROUP" && (latest.members.length < 2 || latest.members.length > 3))
      throw new Error("O grupo exige dois ou três treinadores.");
    if (latest.partyProfile) for (const member of latest.members) {
      const ordered = [...member.mascots].sort((a, b) => (a.formationSlot ?? 0) - (b.formationSlot ?? 0));
      const valid = validateTowerFormation(latest.partyProfile, ordered.map((mascot) => mascot.mascotId));
      if (!valid.ok || ordered.some((mascot, index) => mascot.formationSlot !== index + 1))
        throw new Error("Formação alterada durante o início. Tente novamente.");
    }
    if (config.requireTicket)
      for (const player of memberPlayers) {
        const inventory = await tx.playerInventory.findUnique({
          where: {
            playerId_itemId: { playerId: player.id, itemId: TOWER_TICKET_ID },
          },
        });
        if (!inventory || inventory.quantity < 1)
          throw new Error("Ticket indisponível no momento do início.");
        if (inventory.quantity === 1)
          await tx.playerInventory.delete({ where: { id: inventory.id } });
        else
          await tx.playerInventory.update({
            where: { id: inventory.id },
            data: { quantity: { decrement: 1 } },
          });
      }
    await tx.towerRun.update({
      where: { id: runId },
      data: {
        status: "ACTIVE",
        ticketConsumed: config.requireTicket,
        startedAt: new Date(),
        globalTurn: 1,
        resolutionOrder: order,
        nextDeadline: new Date(Date.now() + windowMsFor(run.pace)),
        volatileState: {
          ...((run.volatileState as object) ?? {}),
          submissions: {},
          roomIndex: 1,
          log: ["A porta se fechou. O mapa da Torre começou a se desenhar."],
          exploration,
          narrativeEvents: [{ kind: "RUN_STARTED", floor: 1, turn: 1 }, { kind: "FLOOR_ENTERED", floor: 1, turn: 1 }],
        } as unknown as Prisma.InputJsonValue,
      },
    });
  });
  revalidatePath(PATH);
  return { ok: true as const };
}

/** Avança para o Boss após vencer o encounter. Objetivos ignorados o reforçam. */
export async function advanceToBossAction(
  runId: string,
): Promise<{ error: string } | { ok: true }> {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };
  const run = await prisma.towerRun.findUnique({
    where: { id: runId },
    select: {
      id: true,
      status: true,
      pace: true,
      seed: true,
      volatileState: true,
      members: {
        select: {
          userId: true,
          mascots: {
            select: {
              mascotId: true,
              currentHp: true,
              currentStance: true,
              state: true,
            },
          },
        },
      },
    },
  });
  if (!run) return { error: "Expedição não encontrada." };
  if (!run.members.some((m) => m.userId === user.id))
    return { error: "Você não participa desta expedição." };
  if (run.status !== "ACTIVE") return { error: "A expedição não está ativa." };
  const vol = (run.volatileState ?? {}) as TowerVolatile;
  const b = vol.battle;
  if (!b || !b.encounterOver || b.outcome !== "WIN")
    return { error: "Vença o encounter atual antes de enfrentar o boss." };
  if (b.isBoss) return { error: "Você já está enfrentando o boss." };

  const unresolved = b.objects.filter(
    (o) => o.suppression && !o.resolved,
  ).length;
  const nextRoom = (vol.roomIndex ?? 1) + 1;

  const mascotIds = run.members.flatMap((m) =>
    m.mascots.map((x) => x.mascotId),
  );
  const rows = await prisma.mascot.findMany({
    where: { id: { in: mascotIds } },
    select: {
      id: true,
      pokemonId: true,
      nickname: true,
      level: true,
      statForce: true,
      statAgility: true,
      statInstinct: true,
      statVitality: true,
      statCharisma: true,
    },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const members = run.members.map((m) => ({
    userId: m.userId,
    mascots: m.mascots.flatMap((mm): MemberMascotInput[] => {
      const r = byId.get(mm.mascotId);
      if (!r) return [];
      return [
        {
          id: r.id,
          pokemonId: r.pokemonId,
          name: r.nickname ?? getPokemonName(r.pokemonId),
          level: r.level,
          force: r.statForce,
          agility: r.statAgility,
          instinct: r.statInstinct,
          vitality: r.statVitality,
          charisma: r.statCharisma,
          stance: normalizeCombatRole(mm.currentStance),
          currentHp: mm.currentHp,
        },
      ];
    }),
  }));
  const survivors = members.reduce(
    (s, m) => s + m.mascots.filter((mm) => (mm.currentHp ?? 1) > 0).length,
    0,
  );
  if (survivors === 0)
    return { error: "Nenhum mascote sobreviveu para enfrentar o boss." };

  const isBossRoom = nextRoom > 3;
  const battle = isBossRoom
    ? generateBossEncounter(run.seed, members, unresolved)
    : generateEncounter(`${run.seed}:room:${nextRoom}`, members);
  const log = [
    ...(vol.log ?? []),
    isBossRoom
      ? `Câmara do boss! ${unresolved} mecanismo(s) ignorado(s) reforçam o líder.`
      : `Sala ${nextRoom} revelada. A arquitetura da Torre mudou.`,
  ].slice(-50);
  await prisma.towerRun.update({
    where: { id: runId },
    data: {
      globalTurn: run.status === "ACTIVE" ? { increment: 1 } : undefined,
      nextDeadline: new Date(Date.now() + windowMsFor(run.pace)),
      volatileState: {
        ...vol,
        submissions: {},
        roomIndex: nextRoom,
        log,
        battle,
      } as unknown as Prisma.InputJsonValue,
    },
  });
  revalidatePath(PATH);
  return { ok: true as const };
}

/** Estado atual da run (para polling). Resolve o turno se o deadline já passou. */
export async function getTowerRunStateAction(
  runId: string,
  knownRevision?: string,
) {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };

  // O cliente consulta com frequência para manter a sala sincronizada. Antes de
  // montar o snapshot completo (mapa, replay, mascotes e narrativa), confira uma
  // revisão pequena. Quando nada mudou, a resposta tem apenas alguns bytes.
  let revisionProbe = await prisma.towerRun.findUnique({
    where: { id: runId },
    select: {
      status: true,
      nextDeadline: true,
      updatedAt: true,
      members: {
        select: {
          userId: true,
          expeditionRole: true,
          confirmed: true,
          consecutiveMisses: true,
          afkRemoved: true,
          mascots: {
            select: {
              mascotId: true,
              currentHp: true,
              currentStance: true,
              formationSlot: true,
              state: true,
            },
          },
        },
      },
    },
  });
  if (!revisionProbe) return { error: "Expedição não encontrada." };
  if (!revisionProbe.members.some((member) => member.userId === user.id))
    return { error: "Você não participa desta expedição." };

  if (
    revisionProbe.status === "ACTIVE" &&
    revisionProbe.nextDeadline &&
    revisionProbe.nextDeadline.getTime() <= Date.now()
  ) {
    await resolveTowerTurnLocked(runId).catch(() => null);
    revisionProbe = await prisma.towerRun.findUnique({
      where: { id: runId },
      select: {
        status: true,
        nextDeadline: true,
        updatedAt: true,
        members: {
          select: {
            userId: true,
            expeditionRole: true,
            confirmed: true,
            consecutiveMisses: true,
            afkRemoved: true,
            mascots: {
              select: {
                mascotId: true,
                currentHp: true,
                currentStance: true,
                formationSlot: true,
                state: true,
              },
            },
          },
        },
      },
    });
    if (!revisionProbe) return { error: "Expedição não encontrada." };
  }

  const lobbyConfig = revisionProbe.status === "LOBBY" ? await getTowerConfig() : null;
  const lobbySupplyCounts = lobbyConfig
    ? await towerSupplyCounts(revisionProbe.members.map((member) => member.userId))
    : null;
  const narrativeRevision = revisionProbe.status !== "LOBBY"
    ? await prisma.towerFeat.count({ where: { userId: user.id, runId, featKey: "TOWER_SCENE_UNLOCK" } })
    : 0;
  const revision = [
    revisionProbe.updatedAt.toISOString(),
    narrativeRevision,
    lobbyConfig ? Number(lobbyConfig.requireTicket) : "",
    ...revisionProbe.members.flatMap((member) => [
      lobbySupplyCounts?.get(member.userId)?.ticketCount ?? 0,
      member.userId === user.id ? lobbySupplyCounts?.get(member.userId)?.reviveKitCount ?? 0 : "",
    ]),
    ...revisionProbe.members.flatMap((member) => [
      member.userId,
      member.expeditionRole,
      Number(member.confirmed),
      member.consecutiveMisses,
      Number(member.afkRemoved),
      ...member.mascots.flatMap((mascot) => [
        mascot.mascotId,
        mascot.currentHp,
        mascot.currentStance,
        mascot.formationSlot ?? "",
        mascot.state,
      ]),
    ]),
  ].join(":");
  if (knownRevision === revision)
    return { ok: true as const, unchanged: true as const, revision };

  let run = await prisma.towerRun.findUnique({
    where: { id: runId },
    include: { members: { include: { mascots: true } } },
  });
  if (!run) return { error: "Expedição não encontrada." };

  const vol = (run.volatileState ?? {}) as TowerVolatile;
  const lobby = (
    run.volatileState as {
      lobby?: {
        code?: string;
        hostId?: string;
        ready?: Record<string, boolean>;
      };
    } | null
  )?.lobby;
  const submissions = vol.submissions ?? {};
  const scenes = await getTowerNarrativeScenes();
  const priorFailures = await prisma.towerRunMember.count({
    where: {
      userId: user.id,
      run: { status: { in: ["FAILED", "ABANDONED"] }, id: { not: run.id } },
    },
  });
  const narrativeFailures = priorFailures + (run.status === "FAILED" || run.status === "ABANDONED" ? 1 : 0);
  const unlockedNarrative = new Set(
    (
      await prisma.towerFeat.findMany({
        where: { userId: user.id, featKey: "TOWER_SCENE_UNLOCK" },
        select: { data: true },
      })
    ).map((entry) => String((entry.data as { sceneId?: string } | null)?.sceneId ?? "")).filter(Boolean),
  );
  const sceneTriggers: TowerSceneTrigger[] =
    run.status === "FINISHED"
      ? ["FINAL_VICTORY", "VICTORY", "POSTGAME"]
      : vol.battle?.isBoss
        ? ["BOSS_INTRO", "BOSS"]
        : vol.battle
          ? ["ENCOUNTER_PREVIEW", "ENCOUNTER"]
          : run.globalTurn <= 1
            ? ["RUN_START", "FLOOR_ENTER"]
            : ["ROOM_ENTER", "ENCOUNTER"];
  const deliveredNarrativeEvents = isExpeditionV2(vol.exploration)
    ? new Set((await prisma.towerFeat.findMany({
        where: { userId: user.id, runId, featKey: "TOWER_SCENE_EVENT" }, select: { data: true },
      })).map((entry) => String((entry.data as { eventKey?: string } | null)?.eventKey ?? "")))
    : new Set<string>();
  const selectedNarrativeEvent = isExpeditionV2(vol.exploration)
    ? (vol.narrativeEvents ?? []).map((event, index) => ({
        key: `${event.turn}:${event.floor}:${index}:${event.kind}`,
        scene: nextFreshTowerSceneFor(scenes, sceneTriggersForTowerEvent(event.kind), event.floor, narrativeFailures, unlockedNarrative),
      })).find((entry) => entry.scene && !deliveredNarrativeEvents.has(entry.key))
    : null;
  const currentScene = isExpeditionV2(vol.exploration)
    ? selectedNarrativeEvent?.scene ?? null
    : nextTowerSceneFor(scenes, sceneTriggers, run.currentFloor, priorFailures, unlockedNarrative);
  if (currentScene && !unlockedNarrative.has(currentScene.id))
    await recordTowerSceneUnlock(currentScene, user.id, run.id);
  if (selectedNarrativeEvent?.scene) await prisma.towerFeat.create({
    data: { userId: user.id, runId: run.id, featKey: "TOWER_SCENE_EVENT", data: { eventKey: selectedNarrativeEvent.key, sceneId: selectedNarrativeEvent.scene.id } },
  });
  const userNames = new Map(
    (
      await prisma.user.findMany({
        where: { id: { in: run.members.map((member) => member.userId) } },
        select: { id: true, name: true },
      })
    ).map((member) => [member.id, member.name ?? "Jogador"]),
  );
  const setupMascotIds = run.members.flatMap((member) =>
    member.mascots.map((mascot) => mascot.mascotId),
  );
  const setupMascots = new Map(
    (
      await prisma.mascot.findMany({
        where: { id: { in: setupMascotIds } },
        select: { id: true, pokemonId: true, nickname: true, level: true },
      })
    ).map((mascot) => [mascot.id, mascot]),
  );
  const sessionPlayer =
    run.status === "LOBBY" ? await getSessionPlayer(user.id) : null;
  const lobbyMascots = sessionPlayer
    ? await prisma.mascot.findMany({
        where: {
          playerId: sessionPlayer.id,
          arenaState: "FREE",
          bazarListed: false,
          expeditions: { none: { status: "ACTIVE" } },
        },
        orderBy: [{ level: "desc" }, { nickname: "asc" }],
        take: 300,
        select: { id: true, pokemonId: true, nickname: true, level: true },
      })
    : [];

  // View do combate com fog de time: aliados sempre; inimigos só se visíveis.
  type ObjView = {
    id: string;
    key: string;
    name: string;
    x: number;
    y: number;
    radius: number;
    progress: number;
    required: number;
    resolved: boolean;
    suppression: boolean;
    interactable: boolean;
    spriteUrl: string;
    effect: string;
  };
  let battle: null | {
    room: {
      width: number;
      height: number;
      blocked: string[];
      wallTiles?: string[];
      doorTiles?: string[];
      trapTiles?: string[];
    };
    discovered: string[];
    visible: string[];
    units: {
      id: string;
      team: string;
      ownerId: string | null;
      name: string;
      pokemonId: number;
      level: number;
      types: string[];
      x: number;
      y: number;
      hp: number;
      maxHp: number;
      role: string;
      shield: number;
      agility: number;
      effects: {
        id: string;
        label: string;
        kind: string;
        value: number;
        duration: number;
      }[];
    }[];
    objects: ObjView[];
    suppression: { resolved: number; total: number };
    isBoss: boolean;
    over: boolean;
    outcome: "WIN" | "LOSS" | null;
  } = null;
  let myMascots: {
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    role: string;
  }[] = [];
  if (vol.battle) {
    const b = vol.battle;
    const vis = visibleTiles(b);
    const myAllies = b.units.filter(
      (u) => u.team === "ALLY" && u.ownerId === user.id && u.hp > 0,
    );
    const objects: ObjView[] = objectsView(b, vis).map((o) => ({
      ...o,
      spriteUrl:
        TOWER_OBJECTS[o.key]?.spriteUrl ??
        "/events/torre-dos-rebeldes/objects/19_pedra_runica.png",
      effect: TOWER_OBJECTS[o.key]?.effect ?? "Mecanismo desconhecido.",
      interactable:
        !o.resolved && myAllies.some((u) => manhattan(u, o) <= o.radius),
    }));
    const suppTotal = b.objects.filter((o) => o.suppression).length;
    const suppResolved = b.objects.filter(
      (o) => o.suppression && o.resolved,
    ).length;
    battle = {
      room: b.room,
      discovered: b.discovered,
      visible: [...vis],
      units: b.units
        .filter((u) => u.team === "ALLY" || vis.has(tileKey(u.x, u.y)))
        .map((u) => ({
          id: u.id,
          team: u.team,
          ownerId: u.ownerId,
          name: u.name,
          pokemonId: u.pokemonId,
          level: u.level,
          types: u.types,
          x: u.x,
          y: u.y,
          hp: u.hp,
          maxHp: u.maxHp,
          role: u.role,
          shield: u.shield,
          agility: u.agility,
          effects: u.effects,
        })),
      objects,
      suppression: { resolved: suppResolved, total: suppTotal },
      isBoss: b.isBoss ?? false,
      over: b.encounterOver,
      outcome: b.outcome ?? null,
    };
    myMascots = b.units
      .filter((u) => u.team === "ALLY" && u.ownerId === user.id)
      .map((u) => ({
        id: u.id,
        name: u.name,
        hp: u.hp,
        maxHp: u.maxHp,
        role: u.role,
      }));
  }

  const exploration = vol.exploration;
  const expeditionV2 = isExpeditionV2(exploration) ? exploration : null;
  const expedition = expeditionV2
    ? projectExpeditionForMember(expeditionV2, user.id, Object.fromEntries(userNames), run.currentFloor)
    : null;
  const myRole = run.members.find((member) => member.userId === user.id)?.expeditionRole;
  const myRoleInfo = myRole ? TOWER_ROLE_BY_KEY[myRole] : null;
  const talentRowsForRun = expeditionV2 ? await prisma.towerCommunityProgress.findMany({
    where: { floorId: 1, metricKey: { startsWith: "TALENT:" } }, select: { metricKey: true, value: true },
  }) : [];
  const room = expeditionV2
    ? expeditionV2.graph.find((node) => node.id === expedition?.mine.roomId) ?? null
    : exploration ? currentTowerRoom(exploration) : null;
  const communityDiscoveries = exploration
    ? await prisma.towerCodexEntry.findMany({
        where: { userId: null, subjectType: "PUZZLE" },
        select: { subjectKey: true, discoveryLevel: true, data: true },
        orderBy: { updatedAt: "desc" },
        take: 20,
      })
    : [];
  if (exploration) {
    const snapshots = await prisma.towerRunMascot.findMany({
      where: { member: { runId, userId: user.id } },
    });
    const names = new Map(
      (
        await prisma.mascot.findMany({
          where: { id: { in: snapshots.map((m) => m.mascotId) } },
          select: { id: true, nickname: true, pokemonId: true },
        })
      ).map((m) => [m.id, m.nickname ?? getPokemonName(m.pokemonId)]),
    );
    myMascots = snapshots.map((m) => ({
      id: m.mascotId,
      name: names.get(m.mascotId) ?? "Mascote",
      hp: m.currentHp,
      maxHp: m.maxHp,
      role: m.currentStance,
    }));
  }

  const captiveRows = ["FINISHED", "FAILED", "ABANDONED"].includes(run.status)
    ? await prisma.towerLostMascot.findMany({ where: { lostRunId: runId, recoveredAt: null }, select: { mascotId: true, ownerUserId: true, floor: true } })
    : [];
  const captiveNames = new Map((captiveRows.length ? await prisma.mascot.findMany({
    where: { id: { in: captiveRows.map((row) => row.mascotId) } },
    select: { id: true, pokemonId: true, nickname: true },
  }) : []).map((mascot) => [mascot.id, { pokemonId: mascot.pokemonId, name: mascot.nickname ?? getPokemonName(mascot.pokemonId) }]));

  return {
    ok: true as const,
    unchanged: false as const,
    revision,
    eventDisclosure: lobbyConfig
      ? buildTowerEventDisclosure(lobbyConfig, lobbySupplyCounts?.get(user.id) ?? { ticketCount: 0, reviveKitCount: 0 })
      : null,
    lobbyTicketCounts: lobbyConfig
      ? run.members.map((member) => ({ userId: member.userId, count: lobbySupplyCounts?.get(member.userId)?.ticketCount ?? 0 }))
      : [],
    captiveMascots: captiveRows.map((row) => ({
      id: row.mascotId, owner: userNames.get(row.ownerUserId) ?? "Jogador", floor: row.floor,
      pokemonId: captiveNames.get(row.mascotId)?.pokemonId ?? 0,
      name: captiveNames.get(row.mascotId)?.name ?? "Mascote",
    })),
    run: {
      id: run.id,
      status: run.status,
      pace: run.pace,
      currentFloor: run.currentFloor,
      globalTurn: run.globalTurn,
      nextDeadline: run.nextDeadline?.toISOString() ?? null,
      roomIndex: vol.roomIndex ?? 1,
    },
    expedition,
    classGuide: myRoleInfo ? {
      label: myRoleInfo.label, benefit: myRoleInfo.benefit, gameplayTip: myRoleInfo.gameplayTip,
      combatReasons: resolveTowerClassEffects(myRole ?? "", { kind: "COMBAT" }).reasons,
      activeTalents: TOWER_TALENTS.flatMap((talent) => {
        const rank = talentRowsForRun.find((entry) => entry.metricKey === `TALENT:${talent.key}`)?.value ?? 0;
        return rank > 0 ? [{ key: talent.key, name: talent.name, rank, description: talent.description }] : [];
      }),
    } : null,
    rewards: expeditionV2 ? {
      entries: (expeditionV2.rewardLedger ?? []).map((entry) => ({
        id: entry.id, floor: entry.floor, label: entry.label, kind: entry.kind,
        quantity: entry.quantity, status: entry.status,
      })),
      settlement: expeditionV2.rewardSettlement ?? null,
      eligible: expeditionV2.members[user.id]?.status !== "AFK_ABANDONED",
    } : null,
    order: Array.isArray(run.resolutionOrder)
      ? (run.resolutionOrder as string[])
      : [],
    partyProfile: run.partyProfile,
    balanceVersion: run.balanceVersion,
    members: run.members.map((m) => ({
      userId: m.userId,
      name: userNames.get(m.userId) ?? "Jogador",
      expeditionRole: m.expeditionRole,
      afkRemoved: m.afkRemoved,
      consecutiveMisses: m.consecutiveMisses,
      confirmed: Boolean(submissions[m.userId]),
      spectator: !m.mascots.some(
        (mascot) => mascot.currentHp > 0 && mascot.state === "IN_TOWER",
      ),
      mascots: [...m.mascots].sort((a, b) => (a.formationSlot ?? 0) - (b.formationSlot ?? 0)).map((snapshot) => {
        const mascot = setupMascots.get(snapshot.mascotId);
        return {
          id: snapshot.mascotId,
          pokemonId: mascot?.pokemonId ?? 0,
          name:
            mascot?.nickname ??
            (mascot ? getPokemonName(mascot.pokemonId) : "Mascote"),
          level: mascot?.level ?? 1,
          stance: snapshot.currentStance,
          formationSlot: snapshot.formationSlot,
          allowedStances: Array.isArray(snapshot.allowedStances)
            ? snapshot.allowedStances.map(String)
            : [],
        };
      }),
    })),
    mine: {
      userId: user.id,
      confirmed: Boolean(submissions[user.id]),
      spectator: !(
        run.members
          .find((member) => member.userId === user.id)
          ?.mascots.some(
            (mascot) => mascot.currentHp > 0 && mascot.state === "IN_TOWER",
          ) ?? false
      ),
    },
    lobby: {
      code: lobby?.code ?? run.id.slice(-6).toUpperCase(),
      hostId: lobby?.hostId ?? run.members[0]?.userId ?? "",
      ready: lobby?.ready ?? {},
    },
    roles: TOWER_EXPEDITION_ROLES.map((role) => ({
      key: role.key,
      label: role.label,
    })),
    lobbyMascots: lobbyMascots.map((mascot) => ({
      id: mascot.id,
      pokemonId: mascot.pokemonId,
      name: mascot.nickname ?? getPokemonName(mascot.pokemonId),
      level: mascot.level,
    })),
    battle,
    exploration:
      exploration && room
        ? {
            currentRoom: {
              ...room,
              cleared: expedition?.currentRoom.cleared ?? room.cleared,
              puzzle: room.puzzle
                ? {
                    id: room.puzzle.id,
                    prompt: room.puzzle.prompt,
                    options: room.puzzle.options,
                    hint:
                      exploration.countermeasures?.includes("INSIGHT") ||
                      (expeditionV2
                        ? run.members.some((member) => member.expeditionRole === "INVESTIGADOR" &&
                            expeditionV2.members[member.userId]?.roomId === room.id &&
                            expeditionV2.members[member.userId]?.status === "ACTIVE" &&
                            resolveTowerClassEffects(member.expeditionRole, { kind: "PUZZLE_HINT" }).revealsHint)
                        : exploration.countermeasures?.includes("ROLE:INVESTIGADOR"))
                        ? "O Investigador e o Arquivo recomendam observar a sequência, não a intensidade."
                        : null,
                  }
                : undefined,
            },
            rooms: exploration.graph.map((node) => {
              const projectedNode = expedition?.rooms.find((entry) => entry.id === node.id);
              const known = projectedNode
                ? projectedNode.kind !== "UNKNOWN"
                : exploration.visited.includes(node.id) || exploration.countermeasures?.includes("MAP");
              return {
                id: node.id,
                title: known ? node.title : "Sala desconhecida",
                kind: known ? node.kind : "UNKNOWN",
                visited: projectedNode?.visited ?? exploration.visited.includes(node.id),
                current: node.id === room.id,
                cleared: projectedNode?.cleared ?? node.cleared,
                x: node.x,
                y: node.y,
                connections: projectedNode?.connections ?? (known ? node.connections : []),
                roomHint: known
                  ? node.kind === "COMBAT" || node.kind === "BOSS"
                    ? "Pode haver uma patrulha ou confronto."
                    : node.kind === "PUZZLE"
                      ? "Um mecanismo pode controlar passagens."
                      : node.kind === "REST"
                        ? "Pode oferecer recuperação, com algum custo."
                        : node.kind === "RESCUE"
                          ? "Há sinais de contenção e possíveis resgates."
                          : node.kind === "EVENT" || node.kind === "LUCK"
                            ? "Uma descoberta instável pode exigir uma escolha."
                            : "A função desta sala será revelada ao entrar."
                  : "Pode esconder um encontro, mecanismo, descanso, resgate ou descoberta.",
              };
            }),
            routes: (expedition?.routes.map((entry) => entry.id) ?? room.connections)
              .map((id) => {
                const projectedRoute = expedition?.routes.find((entry) => entry.id === id);
                const node = exploration.graph.find(
                  (candidate) => candidate.id === id,
                );
                const blockedReason = projectedRoute ? projectedRoute.blockedReason : exploration.encounter
                  ? "Inimigos bloqueiam a passagem. Lute ou espere reforços."
                  : !room.cleared && room.kind === "PUZZLE"
                    ? "Uma porta trancada depende do enigma desta sala."
                    : !room.cleared
                      ? "Resolva ou ignore o acontecimento desta sala antes de avançar."
                      : null;
                return node
                  ? {
                      id: node.id,
                      title: projectedRoute ? projectedRoute.title : exploration.countermeasures?.includes("MAP")
                        ? node.title
                        : "Rota desconhecida",
                      kind: projectedRoute ? projectedRoute.kind : exploration.countermeasures?.includes("MAP") ||
                        exploration.countermeasures?.includes("SCOUT")
                        ? node.kind
                        : "UNKNOWN",
                      visited: projectedRoute?.visited ?? exploration.visited.includes(node.id),
                      cleared: projectedRoute?.cleared ?? node.cleared,
                      available: !blockedReason,
                      blockedReason,
                      intel: projectedRoute?.intel ?? getTowerRouteIntel(node),
                    }
                  : null;
              })
              .filter(Boolean),
            pressure: exploration.pressure,
            modifiers: exploration.activeModifiers,
            countermeasures: exploration.countermeasures ?? [],
            pressureShield: exploration.pressureShield ?? 0,
            encounter: expedition?.currentRoom.encounter ?? exploration.encounter ?? null,
            relics: exploration.relics ?? [],
            lastOutcome: expedition?.currentRoom.lastOutcome ?? exploration.lastOutcome ?? null,
            replay: (expedition?.currentRoom.replay as typeof exploration.pendingReplay) ?? exploration.pendingReplay ?? null,
            runReport: exploration.runReport ?? null,
            communityDiscoveries,
            votes: run.members.map((member) => {
              const choice = (submissions[member.userId]?.actions ?? {}) as {
                routeId?: string;
                puzzleChoice?: string;
                action?: string;
              };
              return {
                userId: member.userId,
                name: userNames.get(member.userId) ?? "Jogador",
                confirmed: Boolean(submissions[member.userId]),
                routeId: choice.routeId ?? null,
                puzzleChoice: choice.puzzleChoice ?? null,
                action: choice.action ?? null,
              };
            }),
          }
        : null,
    myMascots,
    log: (vol.log ?? []).slice(-12),
    lastEvents: vol.lastEvents ?? [],
    lastResolvedTurn: vol.lastResolvedTurn ?? null,
    scene: currentScene,
  };
}

/** Reordena os quatro mascotes solo antes da confirmação, sem gastar turno nem curar. */
export async function switchTowerSoloFormationAction(
  runId: string,
  expectedTurn: number,
  orderedIds: string[],
): Promise<{ error: string } | { ok: true }> {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito." };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${runLockKey(runId)})`;
      const run = await tx.towerRun.findUnique({
        where: { id: runId },
        include: { members: { include: { mascots: true } } },
      });
      if (!run || run.status !== "ACTIVE" || run.partyProfile !== "SOLO" || run.balanceVersion !== 2 ||
          run.globalTurn !== expectedTurn)
        throw new Error("A formação solo só pode ser alterada na janela atual da Torre.");
      const member = run.members.find((entry) => entry.userId === user.id);
      const vol = (run.volatileState ?? {}) as TowerVolatile;
      if (!member || !isExpeditionV2(vol.exploration) ||
          vol.exploration.members[user.id]?.status !== "ACTIVE" ||
          vol.exploration.members[user.id]?.availableFromTurn > run.globalTurn ||
          vol.exploration.members[user.id]?.confirmedTurn === run.globalTurn ||
          vol.submissions?.[user.id])
        throw new Error("A troca deve ser feita antes de confirmar a ação desta janela.");
      const slots = switchSoloFormation(member.mascots.map((mascot) => ({
        mascotId: mascot.mascotId, currentHp: mascot.currentHp,
        formationSlot: mascot.formationSlot,
      })), orderedIds);
      for (const slot of slots)
        await tx.towerRunMascot.updateMany({
          where: { memberId: member.id, mascotId: slot.mascotId },
          data: { formationSlot: slot.formationSlot },
        });
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Não foi possível alterar a formação." };
  }
  revalidatePath(PATH);
  return { ok: true };
}

/** Submete/confirma a ação do turno. Resolve na hora se todos os ativos confirmarem. */
export async function submitTowerActionAction(
  runId: string,
  actions: unknown,
): Promise<{ error: string } | { ok: true; resolved: boolean }> {
  const user = await requireTowerAccess();
  if (!user) return { error: "Acesso restrito à equipe ADMIN." };

  let resolution: { resolved: boolean; turn: number };
  try {
    resolution = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${runLockKey(runId)})`;
      const run = await tx.towerRun.findUnique({
        where: { id: runId },
        include: { members: { include: { mascots: true } } },
      });
      if (!run) throw new Error("Expedição não encontrada.");
      if (run.status !== "ACTIVE")
        throw new Error("A expedição não está aceitando ações.");
      const me = run.members.find((m) => m.userId === user.id);
      if (!me || me.afkRemoved)
        throw new Error("Você não está ativo nesta expedição.");
      if (
        !me.mascots.some(
          (mascot) => mascot.currentHp > 0 && mascot.state === "IN_TOWER",
        )
      )
        throw new Error(
          "Seus mascotes estão nocauteados. Você continua acompanhando como espectador até ser revivido.",
        );

      const vol = (run.volatileState ?? {}) as TowerVolatile;
      const submissions = { ...(vol.submissions ?? {}) };
      if (submissions[user.id])
        throw new Error(
          "Sua ação nesta sala já foi confirmada e não pode ser substituída.",
        );
      const v2 = isExpeditionV2(vol.exploration) ? vol.exploration : null;
      if (v2) {
        const payload = actions && typeof actions === "object" ? actions as Record<string, unknown> : {};
        const validation = validateV2Submission(v2, {
          memberId: user.id,
          globalTurn: typeof payload.globalTurn === "number" ? payload.globalTurn : NaN,
          roomId: typeof payload.roomId === "string" ? payload.roomId : "",
          actions: payload,
        });
        if (!validation.ok) throw new Error(`Ação recusada (${validation.code}). Atualize a expedição e tente novamente.`);
        if (run.partyProfile === "SOLO" && run.balanceVersion === 2 && payload.action === "FIGHT" &&
            !me.mascots.some((mascot) => (mascot.formationSlot === 1 || mascot.formationSlot === 2) && mascot.currentHp > 0))
          throw new Error("Os dois ativos estão caídos. Reorganize ao menos um mascote vivo ou recupere a equipe antes de lutar.");
        if (typeof payload.routeId === "string" && payload.routeId) {
          if (payload.action === "REVIVE_ITEM" || payload.action === "REVIVE_ROOM")
            throw new Error("Mover-se e reanimar exigem janelas diferentes.");
          try { moveMember(v2, user.id, payload.routeId); }
          catch (error) {
            if (error instanceof TowerRouteError) throw new Error(error.message);
            throw error;
          }
        }
        if (payload.action === "REVIVE_ITEM" || payload.action === "REVIVE_ROOM") {
          const solo = run.partyProfile === "SOLO" && run.balanceVersion === 2;
          const targetId = solo ? user.id : typeof payload.targetMemberId === "string" ? payload.targetMemberId : "";
          const target = run.members.find((member) => member.userId === targetId);
          const vitals = target?.mascots.map((mascot) => ({
            mascotId: mascot.mascotId,
            ownerUserId: targetId,
            currentHp: mascot.currentHp,
            maxHp: mascot.maxHp,
          })) ?? [];
          try {
            const kind = payload.action === "REVIVE_ITEM" ? "ITEM" : "ROOM";
            if (solo) recoverSoloMascots(v2, user.id, kind, run.currentFloor, vitals);
            else reviveMember(v2, targetId, { kind, actorId: user.id }, run.currentFloor, vitals);
          } catch (error) {
            if (error instanceof TowerRecoveryError) throw new Error(error.message);
            throw error;
          }
          if (payload.action === "REVIVE_ITEM") {
            const player = await tx.player.findUnique({ where: { userId: user.id }, select: { id: true } });
            const inventory = player ? await tx.playerInventory.findUnique({
              where: { playerId_itemId: { playerId: player.id, itemId: TOWER_REVIVE_ITEM_ID } },
              select: { quantity: true },
            }) : null;
            if (!inventory || inventory.quantity < 1) throw new Error("Você não tem um Kit de Reanimação da Torre.");
          }
        }
      }
      const scopedActions =
        actions && typeof actions === "object"
          ? {
              ...(actions as Record<string, unknown>),
              _roomId: v2?.members[user.id]?.roomId ?? vol.exploration?.currentRoomId ?? null,
            }
          : actions;
      submissions[user.id] = {
        confirmedAt: new Date().toISOString(),
        actions: scopedActions ?? null,
      };
      await tx.towerRun.update({
        where: { id: runId },
        data: {
          volatileState: {
            ...vol,
            exploration: v2 ? {
              ...v2,
              members: { ...v2.members, [user.id]: { ...v2.members[user.id], confirmedTurn: run.globalTurn } },
            } : vol.exploration,
            submissions,
          } as unknown as Prisma.InputJsonValue,
        },
      });

      if (v2) {
        const activeIds = Object.entries(v2.members)
          .filter(([, member]) => member.status === "ACTIVE" && member.availableFromTurn <= run.globalTurn)
          .map(([id]) => id);
        return { resolved: activeIds.length > 0 && activeIds.every((id) => Boolean(submissions[id])), turn: run.globalTurn };
      }
      const active = run.members.filter(
        (m) =>
          !m.afkRemoved &&
          m.mascots.some(
            (mascot) => mascot.currentHp > 0 && mascot.state === "IN_TOWER",
          ),
      );
      return { resolved: active.every((m) => Boolean(submissions[m.userId])), turn: run.globalTurn };
    },
    { timeout: 15000 },
    );
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Não foi possível confirmar a ação." };
  }

  if (resolution.resolved) await resolveTowerTurnLocked(runId, resolution.turn).catch(() => null);
  revalidatePath(PATH);
  return { ok: true as const, resolved: resolution.resolved };
}
