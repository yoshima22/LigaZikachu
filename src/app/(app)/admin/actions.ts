"use server";

import { requireAdmin, requirePlatformAdmin } from "@/lib/auth/permissions";
import { refreshManualSessions, revokeUserSessions } from "@/lib/manual-session";
import { prisma } from "@/lib/prisma";
import { sendDeckReminderEmail } from "@/lib/email";
import { creditCoins } from "@/lib/zikacoins";
import {
  GLOBAL_NOTICE_KEY,
  SERVER_COST_GOAL_KEY,
  revalidateGlobalNotice,
  revalidateServerCostGoal,
} from "@/lib/app-settings";
import { registerPokemonDiscovery } from "@/lib/pokemon-dex";
import { revalidatePath, revalidateTag } from "next/cache";
import { EggType, FoodType, Prisma } from "@prisma/client";
import {
  grantSyncTicketHalf,
  grantValidSyncTicketForPlayer,
  SYNC_TICKET_TYPES,
} from "@/lib/sync-challenge";
import { publishLeagueTicker } from "@/lib/league-ticker";
import { sendNotificationToUsers } from "@/lib/notifications";

const APP_URL = process.env.NEXTAUTH_URL ?? "https://liga-zikachu.vercel.app";

// ── Reversão de fugas por fome ───────────────────────────────────────────────

const RUNAWAY_RESCUE_TYPE = "RUNAWAY_RESCUE";

export async function listHungerRunaways(since?: string): Promise<{
  error?: string;
  items?: Array<{
    eventId: string;
    mascotId: string;
    mascotName: string;
    pokemonId: number;
    originalOwnerId: string;
    originalOwnerName: string;
    currentOwnerId: string;
    currentOwnerName: string;
    transferred: boolean;
    eventStatus: string;
    createdAt: string;
  }>;
}> {
  try {
    await requireAdmin();
    const sinceDate = since ? new Date(since) : new Date("2026-06-28T00:00:00Z");
    const events = await prisma.mascotSocialEvent.findMany({
      where: { eventType: RUNAWAY_RESCUE_TYPE, createdAt: { gte: sinceDate } },
      select: {
        id: true, status: true, createdAt: true,
        mascotAId: true, affectedPlayerIds: true,
        mascotA: { select: { id: true, pokemonId: true, nickname: true, playerId: true, player: { select: { id: true, displayName: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const playerIds = new Set<string>();
    for (const ev of events) {
      const ids = ev.affectedPlayerIds as string[];
      if (ids[0]) playerIds.add(ids[0]);
    }
    const players = await prisma.player.findMany({ where: { id: { in: [...playerIds] } }, select: { id: true, displayName: true } });
    const playerMap = new Map(players.map(p => [p.id, p.displayName]));

    return {
      items: events.map(ev => {
        const affectedIds = ev.affectedPlayerIds as string[];
        const originalOwnerId = affectedIds[0] ?? "";
        const currentOwnerId = ev.mascotA?.playerId ?? "";
        return {
          eventId: ev.id,
          mascotId: ev.mascotAId,
          mascotName: ev.mascotA?.nickname ?? `#${ev.mascotA?.pokemonId}`,
          pokemonId: ev.mascotA?.pokemonId ?? 0,
          originalOwnerId,
          originalOwnerName: playerMap.get(originalOwnerId) ?? originalOwnerId,
          currentOwnerId,
          currentOwnerName: ev.mascotA?.player?.displayName ?? currentOwnerId,
          transferred: currentOwnerId !== originalOwnerId,
          eventStatus: ev.status,
          createdAt: ev.createdAt.toISOString(),
        };
      }),
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function revertHungerRunaway(eventId: string): Promise<{ error?: string; success?: boolean; mascotName?: string; ownerName?: string }> {
  try {
    await requireAdmin();
    const event = await prisma.mascotSocialEvent.findUnique({
      where: { id: eventId },
      select: {
        id: true, status: true, eventType: true, affectedPlayerIds: true,
        mascotAId: true,
        mascotA: { select: { id: true, pokemonId: true, nickname: true, playerId: true } },
      },
    });

    if (!event || event.eventType !== RUNAWAY_RESCUE_TYPE) return { error: "Evento não encontrado ou tipo inválido." };

    const affectedIds = event.affectedPlayerIds as string[];
    const originalOwnerId = affectedIds[0];
    if (!originalOwnerId) return { error: "Dono original não identificado no evento." };

    const originalOwner = await prisma.player.findUnique({ where: { id: originalOwnerId }, select: { id: true, displayName: true } });
    if (!originalOwner) return { error: "Jogador original não encontrado." };

    const mascotName = event.mascotA?.nickname ?? `#${event.mascotA?.pokemonId}`;

    await prisma.$transaction(async (tx) => {
      // Fechar evento pendente se ainda aberto
      if (event.status === "PENDING") {
        await tx.mascotSocialEvent.update({
          where: { id: eventId },
          data: { status: "RESOLVED", resultJson: { resolvedBy: "ADMIN_REVERT", reason: "hunger_bug_weekend" } as Prisma.InputJsonValue },
        });
      }

      // Devolver mascote ao dono original e restaurar stats
      await tx.mascot.update({
        where: { id: event.mascotAId },
        data: {
          playerId: originalOwnerId,
          isEquipped: false,
          isFavorite: false,
          bazarListed: false,
          arenaState: "FREE",
          happiness: 80,
          mood: "HAPPY",
          lastFedAt: new Date(),
          lastInteractedAt: new Date(),
          socialCooldownUntil: null,
          restingUntil: null,
        },
      });

      // Cancelar outros eventos de resgate pendentes deste mascote
      await tx.mascotSocialEvent.updateMany({
        where: { mascotAId: event.mascotAId, eventType: RUNAWAY_RESCUE_TYPE, status: "PENDING", id: { not: eventId } },
        data: { status: "RESOLVED", resultJson: { resolvedBy: "ADMIN_REVERT", reason: "hunger_bug_weekend" } as Prisma.InputJsonValue },
      });
    });

    return { success: true, mascotName, ownerName: originalOwner.displayName };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function revertAllHungerRunaways(since?: string): Promise<{ error?: string; reverted?: number; skipped?: number }> {
  try {
    await requireAdmin();
    const list = await listHungerRunaways(since);
    if (list.error) return { error: list.error };
    let reverted = 0, skipped = 0;
    for (const item of list.items ?? []) {
      const res = await revertHungerRunaway(item.eventId);
      if (res.error) skipped++;
      else reverted++;
    }
    return { reverted, skipped };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function updateGlobalNotice(message: string): Promise<{ error?: string; message?: string }> {
  try {
    await requireAdmin();
    const clean = message.trim().slice(0, 1000);
    await prisma.appSetting.upsert({
      where: { key: GLOBAL_NOTICE_KEY },
      update: { value: { message: clean, updatedAt: new Date().toISOString() } as Prisma.InputJsonValue },
      create: { key: GLOBAL_NOTICE_KEY, value: { message: clean, updatedAt: new Date().toISOString() } as Prisma.InputJsonValue },
    });
    revalidateGlobalNotice();
    return { message: clean };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao atualizar aviso." };
  }
}

export async function updateServerCostGoal(input: {
  title: string;
  percentage: number;
  active: boolean;
  auto?: boolean;
}): Promise<{ error?: string; goal?: { title: string; percentage: number; active: boolean; auto: boolean } }> {
  try {
    await requireAdmin();
    const title = input.title.trim().replace(/\s+/g, " ").slice(0, 80);
    const percentage = Math.min(100, Math.max(0, Math.round(Number(input.percentage))));
    if (!title) return { error: "Informe o texto da meta." };
    if (!Number.isFinite(percentage)) return { error: "Informe uma porcentagem válida." };

    const goal = { title, percentage, active: Boolean(input.active), auto: Boolean(input.auto) };
    await prisma.appSetting.upsert({
      where: { key: SERVER_COST_GOAL_KEY },
      update: { value: { ...goal, updatedAt: new Date().toISOString() } as Prisma.InputJsonValue },
      create: { key: SERVER_COST_GOAL_KEY, value: { ...goal, updatedAt: new Date().toISOString() } as Prisma.InputJsonValue },
    });
    revalidateServerCostGoal();
    revalidatePath("/", "layout");
    return { goal };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao atualizar a meta." };
  }
}

export async function publishProfessorAnnouncement(message: string): Promise<{ error?: string; message?: string }> {
  try {
    await requireAdmin();
    const clean = message.trim().replace(/\s+/g, " ").slice(0, 320);
    if (clean.length < 3) return { error: "Escreva uma mensagem com pelo menos 3 caracteres." };
    const published = await publishLeagueTicker({
      type: "ADMIN_PROFESSOR_ANNOUNCEMENT",
      message: clean,
      priority: 20,
      ttlHours: 48,
    });
    if (!published) return { error: "Não foi possível publicar a mensagem." };
    return { message: clean };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao publicar mensagem do Professor Enguiça." };
  }
}

export async function sendAdminPushNotification(input: { title: string; message: string; url?: string }) {
  try {
    await requireAdmin();
    const title = input.title.trim().replace(/\s+/g, " ").slice(0, 80);
    const body = input.message.trim().replace(/\s+/g, " ").slice(0, 240);
    const url = input.url?.trim().startsWith("/") ? input.url.trim().slice(0, 180) : "/dashboard";
    if (title.length < 2 || body.length < 3) return { error: "Preencha o título e a mensagem." };
    const result = await sendNotificationToUsers(null, { title, body, url, data: { source: "admin" }, category: "ANUNCIOS" });
    if (!result.configured) return { error: "O Firebase não está configurado no servidor." };
    return result;
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Falha ao enviar notificação." };
  }
}

export async function sendZikaCoinsToAllPlayers(amount: number, description: string): Promise<{ sent: number; total: number; error?: string }> {
  try {
    const admin = await requireAdmin();
    const value = Math.floor(amount);
    if (!Number.isFinite(value) || value <= 0) return { sent: 0, total: 0, error: "Informe um valor positivo de ZikaCoins." };
    if (value > 100000) return { sent: 0, total: 0, error: "Valor alto demais para envio em massa." };

    const players = await prisma.player.findMany({
      where: { user: { status: "ACTIVE" } },
      select: { id: true, userId: true },
    });

    await prisma.$transaction(async (tx) => {
      for (const player of players) {
        await creditCoins(tx, {
          playerId: player.id,
          type: "ADMIN_ADJUSTMENT",
          amount: value,
          description: description.trim() || `Envio em massa do admin: ${value} ZC`,
          adminId: admin.id,
        });
      }
    });

    for (const player of players) revalidateTag(`nav-${player.userId}`);
    return { sent: players.length, total: players.length * value };
  } catch (err) {
    return { sent: 0, total: 0, error: err instanceof Error ? err.message : "Erro ao enviar ZikaCoins." };
  }
}

export async function triggerDeckReminder(dryRun = false): Promise<
  | { weeksChecked: number; emailsSent: number; simulated: number; errors: number; details: Array<{ email: string; week: string; status: string }>; dryRun: boolean }
  | { error: string }
> {
  try {
    await requireAdmin();

    const now   = new Date();
    const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const weeks = await prisma.tournamentWeek.findMany({
      where: {
        deckLockAt: { gt: now, lte: in24h },
        tournament: { status: "IN_PROGRESS", requiresDeckSubmission: true },
      },
      select: {
        id: true,
        weekNumber: true,
        label: true,
        deckLockAt: true,
        tournament: { select: { name: true, slug: true } },
        matches: {
          where: {
            status: { notIn: ["CONFIRMED", "CANCELED"] },
            isBye: false,
            playerBId: { not: null },
          },
          select: {
            id: true,
            scheduledAt: true,
            playerA: { select: { id: true, displayName: true, user: { select: { email: true } } } },
            playerB: { select: { id: true, displayName: true, user: { select: { email: true } } } },
          },
        },
        deckSubmissions: { select: { playerId: true } },
      },
    });

    const details: Array<{ email: string; week: string; status: string }> = [];

    for (const week of weeks) {
      const submittedIds = new Set(week.deckSubmissions.map((d) => d.playerId));
      const weekLabel    = week.label ?? `Semana ${week.weekNumber}`;
      const deckLink     = `${APP_URL}/torneios/${week.tournament.slug}/semanas/${week.weekNumber}`;
      const matchDate    = week.deckLockAt!;

      for (const match of week.matches) {
        const pairs = [
          { player: match.playerA, opponent: match.playerB },
          { player: match.playerB, opponent: match.playerA },
        ] as const;

        for (const { player, opponent } of pairs) {
          if (!player || !opponent) continue;
          if (submittedIds.has(player.id)) continue;
          if (!player.user.email) continue;

          if (dryRun) {
            details.push({ email: player.user.email, week: weekLabel, status: "simulado" });
            continue;
          }

          const { error } = await sendDeckReminderEmail({
            to:             player.user.email,
            playerName:     player.displayName,
            opponentName:   opponent.displayName,
            matchDate:      match.scheduledAt ?? matchDate,
            tournamentName: week.tournament.name,
            weekLabel,
            deckLink,
          });

          details.push({
            email:  player.user.email,
            week:   weekLabel,
            status: error ? `erro: ${error}` : "enviado",
          });
        }
      }
    }

    return {
      weeksChecked: weeks.length,
      emailsSent:   dryRun ? 0 : details.filter((d) => d.status === "enviado").length,
      simulated:    dryRun ? details.length : 0,
      errors:       details.filter((d) => d.status.startsWith("erro")).length,
      details,
      dryRun,
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Envio de teste para um jogador específico ─────────────────────────────────

export async function sendTestDeckReminder(
  playerId: string
): Promise<{ ok: boolean; to: string; usedRealMatch: boolean; error?: string }> {
  try {
    await requireAdmin();

    const player = await prisma.player.findUnique({
      where: { id: playerId },
      select: {
        id: true,
        displayName: true,
        user: { select: { email: true } },
      },
    });
    if (!player)            return { ok: false, to: "", usedRealMatch: false, error: "Jogador não encontrado." };
    if (!player.user.email) return { ok: false, to: "", usedRealMatch: false, error: "Este jogador não tem e-mail cadastrado." };

    const now   = new Date();
    const in48h = new Date(now.getTime() + 48 * 60 * 60 * 1000);

    // Tenta encontrar uma partida real pendente do jogador nas próximas 48h
    const realMatch = await prisma.match.findFirst({
      where: {
        OR: [{ playerAId: playerId }, { playerBId: playerId }],
        status: { notIn: ["CONFIRMED", "CANCELED"] },
        isBye: false,
        playerBId: { not: null },
        tournamentWeekId: { not: null },
      },
      include: {
        playerA:        { select: { id: true, displayName: true } },
        playerB:        { select: { id: true, displayName: true } },
        tournamentWeek: {
          select: {
            weekNumber: true, label: true, deckLockAt: true,
            tournament: { select: { name: true, slug: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    let emailParams: Parameters<typeof sendDeckReminderEmail>[0];
    let usedRealMatch = false;

    if (realMatch?.tournamentWeek) {
      const week     = realMatch.tournamentWeek;
      const opponent = realMatch.playerAId === playerId ? realMatch.playerB : realMatch.playerA;
      usedRealMatch  = true;
      emailParams    = {
        to:             player.user.email,
        playerName:     player.displayName,
        opponentName:   opponent?.displayName ?? "Adversário",
        matchDate:      realMatch.scheduledAt ?? week.deckLockAt ?? in48h,
        tournamentName: week.tournament.name,
        weekLabel:      week.label ?? `Semana ${week.weekNumber}`,
        deckLink:       `${APP_URL}/torneios/${week.tournament.slug}/semanas/${week.weekNumber}`,
      };
    } else {
      // Sem partida real — usa dados de exemplo para testar o template
      const anyTournament = await prisma.tournament.findFirst({
        where: { status: "IN_PROGRESS" },
        select: { name: true, slug: true },
      });
      emailParams = {
        to:             player.user.email,
        playerName:     player.displayName,
        opponentName:   "Adversário de Teste",
        matchDate:      new Date(now.getTime() + 6 * 60 * 60 * 1000),
        tournamentName: anyTournament?.name ?? "Liga Zikachu",
        weekLabel:      "Semana de Teste",
        deckLink:       anyTournament
          ? `${APP_URL}/torneios/${anyTournament.slug}`
          : `${APP_URL}/torneios`,
      };
    }

    const { error } = await sendDeckReminderEmail(emailParams);
    if (error) return { ok: false, to: player.user.email, usedRealMatch, error };

    return { ok: true, to: player.user.email, usedRealMatch };
  } catch (err) {
    return { ok: false, to: "", usedRealMatch: false, error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Envio de item para TODOS os jogadores ─────────────────────────────────────
export async function sendItemToAllPlayers(
  itemId: string,
  quantity = 1,
): Promise<{ sent: number; skipped: number; error?: string }> {
  try {
    await requireAdmin();

    const qty = Math.max(1, Math.floor(quantity));
    const item = await prisma.shopItem.findUnique({ where: { id: itemId } });
    if (!item) return { sent: 0, skipped: 0, error: "Item nao encontrado." };

    const players = await prisma.player.findMany({
      where: { user: { status: "ACTIVE" } },
      select: { id: true }
    });

    const EGG_MAP: Record<string, EggType> = {
      EGG_COMMON: EggType.COMMON,
      EGG_RARE: EggType.RARE,
      EGG_SPECIAL: EggType.SPECIAL,
      EGG_LAB: EggType.LAB,
      EGG_EVENT: EggType.EVENT,
      EGG_GEN1: EggType.EGG_GEN1,
      EGG_GEN2: EggType.EGG_GEN2,
      EGG_GEN3: EggType.EGG_GEN3,
      EGG_GEN4: EggType.EGG_GEN4,
      EGG_GEN5: EggType.EGG_GEN5,
      EGG_GEN6: EggType.EGG_GEN6,
      EGG_GEN7: EggType.EGG_GEN7,
      EGG_GEN8: EggType.EGG_GEN8,
      EGG_GEN9: EggType.EGG_GEN9,
      EGG_GEN6PLUS: EggType.EGG_GEN6PLUS,
    };
    const FOOD_MAP: Record<string, FoodType> = {
      MASCOT_FOOD: FoodType.FOOD,
      MASCOT_SWEET: FoodType.SWEET,
      MASCOT_RARE_SWEET: FoodType.RARE_SWEET,
    };

    let sent = 0, skipped = 0;

    for (const player of players) {
      try {
        const eggType = EGG_MAP[item.type];
        const foodType = FOOD_MAP[item.type];
        if (eggType) {
          await prisma.playerInventory.deleteMany({ where: { playerId: player.id, itemId } });
          for (let i = 0; i < qty; i++) {
            await prisma.mascotEgg.create({
              data: { playerId: player.id, type: eggType, origin: `Enviado pelo Admin: ${item.name}` }
            });
          }
        } else if (
          item.type === SYNC_TICKET_TYPES.fireLeft ||
          item.type === SYNC_TICKET_TYPES.waterRight ||
          item.type === SYNC_TICKET_TYPES.complete
        ) {
          await prisma.$transaction(async (tx) => {
            for (let i = 0; i < qty; i++) {
              if (item.type === SYNC_TICKET_TYPES.complete) {
                await grantValidSyncTicketForPlayer(tx, player.id);
              } else {
                await grantSyncTicketHalf(
                  tx,
                  player.id,
                  "admin-bulk-grant",
                  item.type === SYNC_TICKET_TYPES.fireLeft ? "LEFT" : "RIGHT",
                  player.id,
                );
              }
            }
          });
        } else if (foodType) {
          await prisma.mascotFoodItem.upsert({
            where: { playerId_type: { playerId: player.id, type: foodType } },
            update: { quantity: { increment: qty } },
            create: { playerId: player.id, type: foodType, quantity: qty },
          });
        } else {
          await prisma.playerInventory.upsert({
            where: { playerId_itemId: { playerId: player.id, itemId } },
            update: { quantity: { increment: qty } },
            create: { playerId: player.id, itemId, quantity: qty, source: "ADMIN_GRANT" },
          });
        }
        sent++;
      } catch { skipped++; }
    }

    return { sent, skipped };
  } catch (err) {
    return { sent: 0, skipped: 0, error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Trigger manual: eventos sociais de mascotes ───────────────────────────────
export async function triggerMascotSocialEvents(): Promise<{ battles: number; friendships: number; pairs: number; error?: string }> {
  try {
    await requireAdmin();
    const secret = process.env.CRON_SECRET ?? "";
    const baseUrl = process.env.NEXTAUTH_URL ?? "https://liga-zikachu.vercel.app";
    const res = await fetch(`${baseUrl}/api/cron/mascot-social`, {
      headers: { Authorization: `Bearer ${secret}` }
    });
    const data = await res.json() as { battles?: number; friendships?: number; pairs?: number; error?: string };
    if (!res.ok) return { battles: 0, friendships: 0, pairs: 0, error: data.error ?? "Erro" };
    return { battles: data.battles ?? 0, friendships: data.friendships ?? 0, pairs: data.pairs ?? 0 };
  } catch (err) {
    return { battles: 0, friendships: 0, pairs: 0, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Limpar expedições bugadas de um jogador ────────────────────────────────────
export async function clearPlayerExpeditions(playerId: string): Promise<{ cleared: number; error?: string }> {
  try {
    await requireAdmin();
    const result = await prisma.mascotExpedition.updateMany({
      where: { mascot: { playerId }, status: "ACTIVE" },
      data: { status: "CLAIMED", rewardJson: { type: "NOTHING" } }
    });
    return { cleared: result.count };
  } catch (err) {
    return { cleared: 0, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Reset de senha de usuário (admin) ─────────────────────────────────────────
export async function adminResetUserPassword(
  userId: string,
  newPassword: string
): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    if (newPassword.length < 8) return { error: "Senha deve ter ao menos 8 caracteres." };

    const { hashPassword } = await import("@/lib/auth/password");
    const passwordHash = await hashPassword(newPassword);

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash, status: "ACTIVE" } // reativa conta junto se necessário
    });
    await revokeUserSessions(userId);

    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Reativar conta de usuário bloqueado (admin) ───────────────────────────────
export async function adminReactivateUser(userId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    await prisma.user.update({ where: { id: userId }, data: { status: "ACTIVE" } });
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function setGamemasterRoleAction(playerId: string, enabled: boolean): Promise<{ ok?: boolean; error?: string }> {
  try {
    const actor = await requirePlatformAdmin();
    const player = await prisma.player.findUnique({
      where: { id: playerId },
      select: { id: true, displayName: true, user: { select: { id: true, role: true } } },
    });
    if (!player) return { error: "Jogador não encontrado." };
    if (player.user.id === actor.id) return { error: "Você não pode alterar sua própria função por esta ferramenta." };
    if (player.user.role === "ADMIN" || player.user.role === "SUPER_ADMIN") {
      return { error: "Contas administrativas não podem ser alteradas por esta ferramenta." };
    }
    if (!enabled && player.user.role !== "GAMEMASTER") return { error: "Esta conta não é Gamemaster." };
    if (enabled && player.user.role !== "PLAYER") return { error: "Somente contas de jogador podem receber a função Gamemaster." };

    const nextRole = enabled ? "GAMEMASTER" : "PLAYER";
    await prisma.$transaction([
      prisma.user.update({ where: { id: player.user.id }, data: { role: nextRole } }),
      prisma.auditLog.create({
        data: {
          actorUserId: actor.id,
          entityType: "user",
          entityId: player.user.id,
          action: enabled ? "user.gamemaster_granted" : "user.gamemaster_revoked",
          before: { role: player.user.role, player: player.displayName },
          after: { role: nextRole, player: player.displayName },
        },
      }),
    ]);
    refreshManualSessions();
    revalidatePath("/admin");
    revalidatePath("/jogadores");
    return { ok: true };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Não foi possível alterar a função." };
  }
}

// ── Listar mascotes de um jogador (admin) ─────────────────────────────────────
export async function getPlayerMascotsAdmin(playerId: string): Promise<{
  mascots: { id: string; pokemonId: number; nickname: string | null; level: number; isFavorite: boolean; isEquipped: boolean; arenaState: string; bazarListed: boolean; activeExpedition: boolean }[];
  error?: string;
}> {
  try {
    await requireAdmin();
    const mascots = await prisma.mascot.findMany({
      where: { playerId },
      select: {
        id: true, pokemonId: true, nickname: true, level: true,
        isFavorite: true, isEquipped: true, arenaState: true, bazarListed: true,
        expeditions: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
      },
      orderBy: [{ isFavorite: "desc" }, { isEquipped: "desc" }, { level: "desc" }],
    });
    return {
      mascots: mascots.map(m => ({
        id: m.id, pokemonId: m.pokemonId, nickname: m.nickname, level: m.level,
        isFavorite: m.isFavorite, isEquipped: m.isEquipped,
        arenaState: m.arenaState, bazarListed: m.bazarListed,
        activeExpedition: m.expeditions.length > 0,
      })),
    };
  } catch (err) {
    return { mascots: [], error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Completar expedição de um mascote (admin) — skip + claim com recompensa ───
export async function completeAdminExpeditionAction(
  playerId: string,
  mascotId: string,
): Promise<{ ok: boolean; reward?: unknown; error?: string }> {
  try {
    await requireAdmin();
    const { skipExpedition, claimExpedition } = await import("@/lib/mascot");

    const expedition = await prisma.mascotExpedition.findFirst({
      where: { mascotId, status: "ACTIVE" },
      select: { id: true, finishAt: true },
    });
    if (!expedition) return { ok: false, error: "Nenhuma expedição ativa encontrada para este mascote." };

    if (expedition.finishAt > new Date()) {
      await skipExpedition(expedition.id);
    }
    const { reward } = await claimExpedition(playerId, expedition.id);
    return { ok: true, reward };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Iniciar expedição em nome de um jogador (admin) ───────────────────────────
export async function startAdminExpeditionAction(
  playerId: string,
  mascotId: string,
  duration: import("@/lib/mascot-data").ExpeditionDuration,
  mode: import("@/lib/mascot-data").ExpeditionMode,
): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    const { startExpedition } = await import("@/lib/mascot");
    await startExpedition(playerId, mascotId, duration, mode);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Diagnóstico + reset completo de um mascote travado ────────────────────────
export async function resetStuckMascotAction(mascotId: string): Promise<{
  ok: boolean;
  before?: Record<string, unknown>;
  fixed?: string[];
  error?: string;
}> {
  try {
    await requireAdmin();

    const mascot = await prisma.mascot.findUnique({
      where: { id: mascotId },
      select: {
        id: true, pokemonId: true, nickname: true, playerId: true,
        arenaState: true, injuredAt: true, restingUntil: true,
        bazarListed: true, isEquipped: true,
        expeditions: { select: { id: true, finishAt: true, status: true } },
      },
    });
    if (!mascot) return { ok: false, error: "Mascote não encontrado." };

    const activeExps = mascot.expeditions.filter(e => e.status === "ACTIVE");

    const before = {
      arenaState:        mascot.arenaState,
      isEquipped:        mascot.isEquipped,
      injuredAt:         mascot.injuredAt,
      restingUntil:      mascot.restingUntil,
      bazarListed:       mascot.bazarListed,
      activeExpeditions: activeExps.length,
      totalExpeditions:  mascot.expeditions.length,
    };

    const fixed: string[] = [];

    // 1. Encerra TODAS as expedições ACTIVE — direto no DB, sem validações
    if (activeExps.length > 0) {
      await prisma.mascotExpedition.updateMany({
        where: { id: { in: activeExps.map(e => e.id) } },
        data: { status: "CLAIMED", rewardJson: { type: "NOTHING", adminReset: true } },
      });
      fixed.push(`${activeExps.length} expedição(ões) ACTIVE encerrada(s) à força`);
    }

    // 2. Reset completo do mascote — um único update com tudo
    await prisma.mascot.update({
      where: { id: mascotId },
      data: {
        arenaState:   "FREE",
        isEquipped:   false,   // remove do slot de companheiro
        injuredAt:    null,
        restingUntil: null,
        bazarListed:  false,   // limpa flag (o anúncio em si continua no Bazar se existir)
      },
    });

    if (mascot.arenaState !== "FREE") fixed.push(`arenaState: ${mascot.arenaState} → FREE`);
    if (mascot.isEquipped)            fixed.push("isEquipped: true → false (removido do slot de companheiro)");
    if (mascot.injuredAt)             fixed.push("injuredAt limpo");
    if (mascot.restingUntil)          fixed.push("restingUntil limpo");
    if (mascot.bazarListed)           fixed.push("bazarListed: true → false");

    if (fixed.length === 0) fixed.push("Nenhum campo problemático encontrado — mas reset foi aplicado mesmo assim.");

    return { ok: true, before, fixed };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Clonar mascote: copia atributos → cria novo → deleta original ─────────────
export async function cloneMascotAction(mascotId: string): Promise<{
  ok: boolean; newMascotId?: string; summary?: string; error?: string;
}> {
  try {
    await requireAdmin();

    const src = await prisma.mascot.findUnique({
      where: { id: mascotId },
      select: {
        playerId: true, pokemonId: true, season: true, nickname: true, personality: true,
        level: true, exp: true, happiness: true, mood: true, isShiny: true,
        isFavorite: true, isEquipped: true,
        statForce: true, statAgility: true, statCharisma: true,
        statInstinct: true, statVitality: true,
        battleWins: true, battleLosses: true,
        // Relações para transferir ao clone
        relationsAsA: {
          select: { mascotBId: true, type: true, relationshipScore: true, specialBondType: true, wins: true, losses: true, interactionCount: true },
        },
        relationsAsB: {
          select: { mascotAId: true, type: true, relationshipScore: true, specialBondType: true, wins: true, losses: true, interactionCount: true },
        },
      },
    });
    if (!src) return { ok: false, error: "Mascote original não encontrado." };

    const created = await prisma.$transaction(async tx => {
      // 1. Fecha expedições ACTIVE para evitar cascade problems
      await tx.mascotExpedition.updateMany({
        where: { mascotId, status: "ACTIVE" },
        data: { status: "CLAIMED", rewardJson: { type: "NOTHING", adminClone: true } },
      });

      // 2. Cria o clone com todos os atributos copiados
      const clone = await tx.mascot.create({
        data: {
          playerId:     src.playerId,
          pokemonId:    src.pokemonId,
          season:       src.season,
          nickname:     src.nickname,
          personality:  src.personality,
          level:        src.level,
          exp:          src.exp,
          happiness:    src.happiness,
          mood:         src.mood,
          isShiny:      src.isShiny,
          isFavorite:   src.isFavorite,
          isEquipped:   src.isEquipped,
          statForce:    src.statForce,
          statAgility:  src.statAgility,
          statCharisma: src.statCharisma,
          statInstinct: src.statInstinct,
          statVitality: src.statVitality,
          battleWins:   src.battleWins,
          battleLosses: src.battleLosses,
        },
      });

      // 3. Transfere relações (amigos/rivais) para o novo ID
      // relationsAsA: o mascote original era o "A" — recria com o clone como "A"
      for (const rel of src.relationsAsA) {
        await tx.mascotRelation.upsert({
          where:  { mascotAId_mascotBId: { mascotAId: clone.id, mascotBId: rel.mascotBId } },
          create: { mascotAId: clone.id, mascotBId: rel.mascotBId, type: rel.type, relationshipScore: rel.relationshipScore, specialBondType: rel.specialBondType, wins: rel.wins, losses: rel.losses, interactionCount: rel.interactionCount },
          update: { type: rel.type, relationshipScore: rel.relationshipScore, specialBondType: rel.specialBondType, wins: rel.wins, losses: rel.losses, interactionCount: rel.interactionCount },
        }).catch(() => null); // ignora se mascotB não existir mais
      }
      // relationsAsB: o mascote original era o "B" — recria com o clone como "B"
      for (const rel of src.relationsAsB) {
        await tx.mascotRelation.upsert({
          where:  { mascotAId_mascotBId: { mascotAId: rel.mascotAId, mascotBId: clone.id } },
          create: { mascotAId: rel.mascotAId, mascotBId: clone.id, type: rel.type, relationshipScore: rel.relationshipScore, specialBondType: rel.specialBondType, wins: rel.wins, losses: rel.losses, interactionCount: rel.interactionCount },
          update: { type: rel.type, relationshipScore: rel.relationshipScore, specialBondType: rel.specialBondType, wins: rel.wins, losses: rel.losses, interactionCount: rel.interactionCount },
        }).catch(() => null); // ignora se mascotA não existir mais
      }

      // 4. Log de criação
      await tx.mascotEvent.create({
        data: { mascotId: clone.id, emoji: "🔧", description: "Mascote recriado pelo admin (clone). Amigos e rivais preservados." }
      }).catch(() => null);

      // 5. Deleta o original (cascade: expeditions, events, relations antigas, buffs)
      await tx.mascot.delete({ where: { id: mascotId } });

      return { clone, relationsA: src.relationsAsA.length, relationsB: src.relationsAsB.length };
    });

    const { getPokemonName } = await import("@/lib/mascot-data");
    const name = src.nickname ?? getPokemonName(src.pokemonId);
    const totalRels = created.relationsA + created.relationsB;
    return {
      ok: true,
      newMascotId: created.clone.id,
      summary: `${name} clonado com sucesso. ${totalRels} relação(ões) transferida(s). Novo ID: ${created.clone.id}`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Remover mascote de uma conta ──────────────────────────────────────────────
export async function deleteMascotAction(mascotId: string): Promise<{
  ok: boolean; summary?: string; error?: string;
}> {
  try {
    await requireAdmin();
    const mascot = await prisma.mascot.findUnique({
      where: { id: mascotId },
      select: { pokemonId: true, nickname: true, level: true, playerId: true },
    });
    if (!mascot) return { ok: false, error: "Mascote não encontrado." };
    await prisma.mascot.delete({ where: { id: mascotId } });
    const { getPokemonName } = await import("@/lib/mascot-data");
    const name = mascot.nickname ?? getPokemonName(mascot.pokemonId);
    return { ok: true, summary: `${name} (Nv.${mascot.level}) removido da conta.` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Transferir mascote entre contas ──────────────────────────────────────────
export async function transferMascotAction(
  mascotId: string,
  targetPlayerId: string,
): Promise<{ ok: boolean; summary?: string; error?: string }> {
  try {
    await requireAdmin();

    const mascot = await prisma.mascot.findUnique({
      where: { id: mascotId },
      select: {
        id: true, pokemonId: true, nickname: true, level: true, isShiny: true,
        playerId: true, arenaState: true, bazarListed: true,
        expeditions: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
        arenaTeamMembers: { select: { id: true }, take: 1 },
      },
    });
    if (!mascot) return { ok: false, error: "Mascote não encontrado." };
    if (mascot.playerId === targetPlayerId) return { ok: false, error: "Origem e destino são a mesma conta." };
    if (mascot.arenaState === "ARENA") return { ok: false, error: "Mascote está em batalha na Arena. Aguarde terminar." };
    if (mascot.bazarListed) return { ok: false, error: "Mascote está no Bazar. Remova a listagem antes de transferir." };

    const target = await prisma.player.findUnique({ where: { id: targetPlayerId }, select: { displayName: true } });
    if (!target) return { ok: false, error: "Jogador de destino não encontrado." };

    const { getPokemonName } = await import("@/lib/mascot-data");
    const name = mascot.nickname ?? getPokemonName(mascot.pokemonId);

    await prisma.$transaction(async tx => {
      // Remove do time de arena se estiver em algum, libera estado
      if (mascot.arenaTeamMembers.length > 0) {
        await tx.arenaTeamMember.deleteMany({ where: { mascotId } });
      }

      // Deleta expedições ativas (sem recompensa)
      if (mascot.expeditions.length > 0) {
        await tx.mascotExpedition.deleteMany({ where: { mascotId, status: "ACTIVE" } });
      }

      // Transfere: nova conta, limpa flags de equip/favorito/arena
      await tx.mascot.update({
        where: { id: mascotId },
        data: {
          playerId: targetPlayerId,
          isEquipped: false,
          isFavorite: false,
          arenaState: "FREE",
          restingUntil: null,
        },
      });
      await registerPokemonDiscovery({ playerId: targetPlayerId, pokemonId: mascot.pokemonId, source: "admin-transfer" }, tx);

      await tx.mascotEvent.create({
        data: { mascotId, emoji: "🔀", description: `Transferido para ${target.displayName} pelo admin.` },
      });
    });

    return { ok: true, summary: `${name}${mascot.isShiny ? " ✦" : ""} (Nv.${mascot.level}) transferido para ${target.displayName}.` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Criar mascote manualmente para um jogador ─────────────────────────────────
/** Calcula stats procedurais para o painel admin (botão "Calcular") */
export async function computeProceduralStatsAction(opts: {
  pokemonId: number;
  level: number;
  personality: import("@prisma/client").MascotPersonality;
}): Promise<{ ok: boolean; stats?: { statForce: number; statAgility: number; statCharisma: number; statInstinct: number; statVitality: number }; error?: string }> {
  try {
    await requireAdmin();
    const SPECIAL_FORM_IDS = new Set([10004, 10005, 10006, 10007, 10008, 10009, 10010, 10011, 10012]);
    const { ensureTowerExclusiveSpecies } = await import("@/lib/tower/exclusive-mascots");
    const { getTowerExclusiveMascot } = await import("@/lib/tower/exclusive-catalog");
    const towerMascot = getTowerExclusiveMascot(opts.pokemonId);
    if (towerMascot) await ensureTowerExclusiveSpecies();
    const customSpecies = opts.pokemonId >= 200000 ? await prisma.pokemonSpeciesDefinition.findUnique({ where: { pokemonId: opts.pokemonId }, select: { id: true } }) : null;
    const validPokemonId = (id: number) => (id >= 1 && id <= 1025) || SPECIAL_FORM_IDS.has(id) || Boolean(customSpecies);
    if (!validPokemonId(opts.pokemonId)) return { ok: false, error: "pokemonId inválido." };
    if (opts.level < 1 || opts.level > 100) return { ok: false, error: "Nível inválido." };
    const { computeProceduralStats } = await import("@/lib/mascot");
    const stats = computeProceduralStats(towerMascot?.basePokemonId ?? opts.pokemonId, opts.level, opts.personality, towerMascot ? [17, 26] : undefined);
    return { ok: true, stats };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

export async function createMascotForPlayerAction(opts: {
  playerId: string;
  pokemonId: number;
  personality: import("@prisma/client").MascotPersonality;
  isShiny: boolean;
  level: number;
  nickname?: string;
  statForce: number;
  statAgility: number;
  statCharisma: number;
  statInstinct: number;
  statVitality: number;
  isFavorite: boolean;
  /** Pontos extras a serem distribuídos aleatoriamente entre os stats */
  extraRandomPoints?: number;
  /** Quantidade de cópias idênticas (1–50). */
  quantity?: number;
  /** Raridade/origem registrada no mascote (omitido = padrão do sistema). */
  originType?: "COMMON" | "RARE" | "EVENT" | "SPECIAL" | "LAB" | "CELESTIAL";
  /** Estrelas, só para origem LAB (1–5). */
  labStars?: number;
}): Promise<{ ok: boolean; mascotId?: string; summary?: string; error?: string }> {
  try {
    await requireAdmin();

    const player = await prisma.player.findUnique({ where: { id: opts.playerId }, select: { id: true } });
    if (!player) return { ok: false, error: "Jogador não encontrado." };

    const SPECIAL_FORM_IDS2 = new Set([10004, 10005, 10006, 10007, 10008, 10009, 10010, 10011, 10012]);
    const { getTowerExclusiveMascot } = await import("@/lib/tower/exclusive-catalog");
    if (getTowerExclusiveMascot(opts.pokemonId)) await (await import("@/lib/tower/exclusive-mascots")).ensureTowerExclusiveSpecies();
    const customSpecies = opts.pokemonId >= 200000 ? await prisma.pokemonSpeciesDefinition.findUnique({ where: { pokemonId: opts.pokemonId }, select: { id: true } }) : null;
    if (!((opts.pokemonId >= 1 && opts.pokemonId <= 1025) || SPECIAL_FORM_IDS2.has(opts.pokemonId) || customSpecies))
      return { ok: false, error: "pokemonId inválido." };
    if (opts.level < 1 || opts.level > 100)
      return { ok: false, error: "Nível inválido (1–100)." };

    const qty = Math.max(1, Math.min(50, Math.trunc(opts.quantity ?? 1)));
    const origins = ["COMMON", "RARE", "EVENT", "SPECIAL", "LAB", "CELESTIAL"];
    if (opts.originType && !origins.includes(opts.originType)) return { ok: false, error: "Origem inválida." };
    const labStars = opts.originType === "LAB" ? Math.max(0, Math.min(5, Math.trunc(opts.labStars ?? 0))) : 0;
    const extraPts = Math.max(0, Math.floor(opts.extraRandomPoints ?? 0));
    const snapshot = await (await import("@/lib/species-registry")).getSpeciesSnapshot(opts.pokemonId);

    const createdIds: string[] = [];
    for (let n = 0; n < qty; n++) {
      // Distribui pontos extras aleatoriamente (sorteio independente por cópia)
      const extra = [0, 0, 0, 0, 0];
      for (let i = 0; i < extraPts; i++) extra[Math.floor(Math.random() * 5)]++;
      const created = await prisma.mascot.create({
        data: {
          playerId:    opts.playerId,
          pokemonId:   opts.pokemonId,
          ...snapshot,
          personality: opts.personality,
          isShiny:     opts.isShiny,
          isFavorite:  opts.isFavorite,
          nickname:    opts.nickname?.trim() || null,
          level:       opts.level,
          statForce:   opts.statForce    + extra[0],
          statAgility: opts.statAgility  + extra[1],
          statCharisma:opts.statCharisma + extra[2],
          statInstinct:opts.statInstinct + extra[3],
          statVitality:opts.statVitality + extra[4],
          ...(opts.originType ? { hatchedFromEggType: opts.originType, hatchedFromEggOrigin: "Adicionado pelo admin", labStars } : {}),
        },
      });
      createdIds.push(created.id);
    }
    const mascot = { id: createdIds[0] };
    await registerPokemonDiscovery({ playerId: opts.playerId, pokemonId: opts.pokemonId, source: "admin-create" });

    await prisma.mascotEvent.createMany({
      data: createdIds.map((mascotId) => ({ mascotId, emoji: "🎁", description: "Mascote adicionado pelo admin." })),
    }).catch(() => null);

    const { getPokemonName } = await import("@/lib/mascot-data");
    const name = opts.nickname?.trim() || getPokemonName(opts.pokemonId);
    return { ok: true, mascotId: mascot.id, summary: qty > 1 ? `${qty}x ${name} (Nv.${opts.level}) criados para o jogador.` : `${name} (Nv.${opts.level}) criado para o jogador.` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Migração de imagens base64 → Supabase Storage ────────────────────────────

export type MigrateImageResult = {
  table: string; id: string; name: string; size: string; url?: string; error?: string;
};

function slugifyName(name: string) {
  return name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function parseBase64(dataUrl: string): { buffer: Buffer; mimeType: string; ext: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) throw new Error("Formato data URL inválido");
  const mimeType = match[1];
  const ext = mimeType.split("/")[1].replace("jpeg", "jpg").replace("svg+xml", "svg");
  return { buffer: Buffer.from(match[2], "base64"), mimeType, ext };
}

export async function migrateImagesToStorageAction(dry: boolean): Promise<{
  dry: boolean; ok: number; errors: number; results: MigrateImageResult[]; error?: string;
}> {
  try {
    await requireAdmin();

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      const missing = [!supabaseUrl && "NEXT_PUBLIC_SUPABASE_URL", !serviceKey && "SUPABASE_SERVICE_ROLE_KEY"].filter(Boolean).join(", ");
      return { dry, ok: 0, errors: 0, results: [], error: `Variáveis ausentes no Vercel: ${missing}` };
    }

    const { createClient } = await import("@supabase/supabase-js");
    const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const BUCKET = "assets";
    const results: MigrateImageResult[] = [];

    // shop_items
    const shopItems = await prisma.shopItem.findMany({
      where: { imageUrl: { startsWith: "data:" } },
      select: { id: true, name: true, type: true, imageUrl: true },
    });

    for (const item of shopItems) {
      try {
        const { buffer, mimeType, ext } = parseBase64(item.imageUrl!);
        const storagePath = `shop/${item.type.toLowerCase()}/${slugifyName(item.name)}-${item.id.slice(-6)}.${ext}`;
        const sizeKb = `${(buffer.length / 1024).toFixed(0)} kB`;

        if (!dry) {
          const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, buffer, { contentType: mimeType, upsert: true, cacheControl: "31536000" });
          if (uploadError) throw new Error(uploadError.message);
          const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
          await prisma.shopItem.update({ where: { id: item.id }, data: { imageUrl: data.publicUrl } });
          results.push({ table: "shop_items", id: item.id, name: item.name, size: sizeKb, url: data.publicUrl });
        } else {
          results.push({ table: "shop_items", id: item.id, name: item.name, size: sizeKb, url: `[DRY] ${storagePath}` });
        }
      } catch (err) {
        results.push({ table: "shop_items", id: item.id, name: item.name, size: "?", error: err instanceof Error ? err.message : String(err) });
      }
    }

    // sticker_packs
    const packs = await prisma.stickerPack.findMany({
      where: { imageUrl: { startsWith: "data:" } },
      select: { id: true, name: true, imageUrl: true },
    });

    for (const pack of packs) {
      try {
        const { buffer, mimeType, ext } = parseBase64(pack.imageUrl!);
        const storagePath = `stickers/packs/${slugifyName(pack.name)}-${pack.id.slice(-6)}.${ext}`;
        const sizeKb = `${(buffer.length / 1024).toFixed(0)} kB`;

        if (!dry) {
          const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, buffer, { contentType: mimeType, upsert: true, cacheControl: "31536000" });
          if (uploadError) throw new Error(uploadError.message);
          const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
          await prisma.stickerPack.update({ where: { id: pack.id }, data: { imageUrl: data.publicUrl } });
          results.push({ table: "sticker_packs", id: pack.id, name: pack.name, size: sizeKb, url: data.publicUrl });
        } else {
          results.push({ table: "sticker_packs", id: pack.id, name: pack.name, size: sizeKb, url: `[DRY] ${storagePath}` });
        }
      } catch (err) {
        results.push({ table: "sticker_packs", id: pack.id, name: pack.name, size: "?", error: err instanceof Error ? err.message : String(err) });
      }
    }

    // player avatars — base64 na coluna avatarUrl multiplicava o egress em todo select
    const avatarPlayers = await prisma.player.findMany({
      where: { avatarUrl: { startsWith: "data:" } },
      select: { id: true, displayName: true, avatarUrl: true, userId: true },
    });

    for (const p of avatarPlayers) {
      try {
        const { buffer, mimeType, ext } = parseBase64(p.avatarUrl!);
        const storagePath = `avatars/${p.id}-${Date.now()}.${ext}`;
        const sizeKb = `${(buffer.length / 1024).toFixed(0)} kB`;

        if (!dry) {
          const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, buffer, { contentType: mimeType, upsert: true, cacheControl: "31536000" });
          if (uploadError) throw new Error(uploadError.message);
          const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
          await prisma.$transaction([
            prisma.player.update({ where: { id: p.id }, data: { avatarUrl: data.publicUrl } }),
            prisma.user.update({ where: { id: p.userId }, data: { image: data.publicUrl } }),
          ]);
          results.push({ table: "players", id: p.id, name: p.displayName, size: sizeKb, url: data.publicUrl });
        } else {
          results.push({ table: "players", id: p.id, name: p.displayName, size: sizeKb, url: `[DRY] ${storagePath}` });
        }
      } catch (err) {
        results.push({ table: "players", id: p.id, name: p.displayName, size: "?", error: err instanceof Error ? err.message : String(err) });
      }
    }

    return { dry, ok: results.filter(r => !r.error).length, errors: results.filter(r => r.error).length, results };
  } catch (err) {
    return { dry, ok: 0, errors: 0, results: [], error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Limpeza de eventos de mascotes de admins ──────────────────────────────────

export async function cleanAdminMascotEvents(): Promise<{ deleted: number; error?: string }> {
  try {
    await requireAdmin();

    const adminRoles = ["ADMIN", "SUPER_ADMIN"] as import("@prisma/client").Role[];

    // Find all mascot IDs belonging to admin users
    const adminMascots = await prisma.mascot.findMany({
      where: {
        player: {
          user: { role: { in: adminRoles } }
        }
      },
      select: { id: true }
    });

    const adminMascotIds = adminMascots.map(m => m.id);
    if (adminMascotIds.length === 0) return { deleted: 0 };

    // Delete MascotEvent records for admin mascots
    const deletedEvents = await prisma.mascotEvent.deleteMany({
      where: { mascotId: { in: adminMascotIds } }
    });

    // Delete MascotRelation records where either mascot belongs to an admin
    const deletedRelations = await prisma.mascotRelation.deleteMany({
      where: {
        OR: [
          { mascotAId: { in: adminMascotIds } },
          { mascotBId: { in: adminMascotIds } },
        ]
      }
    });

    return { deleted: deletedEvents.count + deletedRelations.count };
  } catch (err) {
    return { deleted: 0, error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Aviso com confirmação (modal único) ───────────────────────────────────────
export async function updatePatchNotes(input: { notes: { title: string; content: string }[] }): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    const { PATCH_NOTES_KEY, revalidatePatchNotes } = await import("@/lib/app-settings");
    const notes = (input.notes ?? [])
      .slice(0, 3)
      .map((n) => ({ title: (n.title ?? "").trim().slice(0, 120), content: (n.content ?? "").trim().slice(0, 12000) }))
      .filter((n) => n.content.length > 0);
    const value = { notes, updatedAt: new Date().toISOString() };
    await prisma.appSetting.upsert({
      where: { key: PATCH_NOTES_KEY },
      update: { value },
      create: { key: PATCH_NOTES_KEY, value },
    });
    revalidatePatchNotes();
    revalidatePath("/admin");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro ao salvar patch notes." };
  }
}

export async function updateAckNotice(input: { title: string; content: string; buttonText: string; active: boolean }): Promise<{ error?: string; version?: number }> {
  try {
    await requireAdmin();
    const { ACK_NOTICE_KEY, getAckNotice, revalidateAckNotice } = await import("@/lib/app-settings");
    const title = input.title.trim();
    const content = input.content.trim();
    const buttonText = input.buttonText.trim() || "Entendi";
    if (input.active && (!title || !content)) return { error: "Informe título e conteúdo para publicar o aviso." };
    const current = await getAckNotice();
    // Publicar/atualizar um aviso ATIVO incrementa a versão → reaparece para todos.
    const version = input.active ? current.version + 1 : current.version;
    const value = { version, title, content, buttonText, active: input.active, updatedAt: new Date().toISOString() };
    await prisma.appSetting.upsert({
      where: { key: ACK_NOTICE_KEY },
      update: { value },
      create: { key: ACK_NOTICE_KEY, value },
    });
    revalidateAckNotice();
    revalidatePath("/admin");
    return { version };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function adminResetPlayerNameChange(playerId: string): Promise<{ error?: string; ok?: boolean }> {
  try {
    await requirePlatformAdmin();
    if (!playerId) return { error: "Jogador inválido." };
    await prisma.player.update({ where: { id: playerId }, data: { nameChangeCount: 0 } });
    revalidatePath("/admin");
    return { ok: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Formas alternativas: liga/desliga nas pools de ovo ────────────────────────
export type ManagedForm = {
  id: number; name: string; types: string[]; generation: number | null; spriteUrl: string; enabled: boolean;
  // Espécie base (Pokédex) para agrupar as formas. baseId === id quando é a
  // própria espécie/forma sem base conhecida.
  baseId: number; baseName: string; baseSpriteUrl: string;
};

export async function listManagedForms(): Promise<ManagedForm[]> {
  await requirePlatformAdmin();
  const { EXTRA_FORM_IDS, EXTRA_FORM_GENERATION } = await import("@/lib/extra-forms-data");
  const { EXTRA_FORM_BASE_ALL } = await import("@/lib/form-variants-data");
  const { getPokemonName, getPokemonTypes, getStaticSpriteUrl, getTypeLabelPt } = await import("@/lib/mascot-data");
  const disabledRows = await prisma.eggPokemonToggle.findMany({ where: { disabled: true }, select: { pokemonId: true } });
  const disabled = new Set(disabledRows.map((r) => r.pokemonId));
  // Espécies custom criadas no admin (megas custom, exclusivos etc.).
  const definitions = await prisma.pokemonSpeciesDefinition.findMany({
    select: { pokemonId: true, name: true, generation: true, primaryType: true, secondaryType: true, staticSpriteUrl: true },
  });
  const defById = new Map(definitions.map((d) => [d.pokemonId, d]));

  const genFor = (id: number): number | null => {
    const d = defById.get(id);
    if (d) return d.generation ?? null;
    if (EXTRA_FORM_GENERATION[id]) return EXTRA_FORM_GENERATION[id];
    if (id <= 151) return 1; if (id <= 251) return 2; if (id <= 386) return 3;
    if (id <= 493) return 4; if (id <= 649) return 5; if (id <= 721) return 6;
    if (id <= 809) return 7; if (id <= 905) return 8; if (id <= 1025) return 9;
    return null;
  };
  const nameFor = (id: number) => defById.get(id)?.name ?? getPokemonName(id);
  const typesFor = (id: number): string[] => {
    const d = defById.get(id);
    if (d) return [d.primaryType, d.secondaryType].filter(Boolean).map((t) => getTypeLabelPt(t as string));
    return getPokemonTypes(id).map(getTypeLabelPt);
  };
  const spriteFor = (id: number) => defById.get(id)?.staticSpriteUrl || getStaticSpriteUrl(id);

  // Universo completo: toda a Pokédex nacional (1–1025) + formas/megas + custom.
  const ids = new Set<number>();
  for (let i = 1; i <= 1025; i++) ids.add(i);
  for (const id of EXTRA_FORM_IDS) ids.add(id);
  for (const d of definitions) ids.add(d.pokemonId);

  return [...ids].sort((a, b) => a - b).map((id) => {
    const baseId = EXTRA_FORM_BASE_ALL[id] ?? id;
    return {
      id,
      name: nameFor(id),
      types: typesFor(id),
      generation: genFor(id),
      spriteUrl: spriteFor(id),
      enabled: !disabled.has(id),
      baseId,
      baseName: nameFor(baseId),
      baseSpriteUrl: spriteFor(baseId),
    };
  });
}

export type MascotSpriteHit = { id: number; name: string; types: string[]; spriteUrl: string };

export async function searchMascotSprites(query: string): Promise<MascotSpriteHit[]> {
  await requirePlatformAdmin();
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const { POKEMON_PT_NAMES, getPokemonName, getPokemonTypes, getStaticSpriteUrl, getTypeLabelPt } = await import("@/lib/mascot-data");
  const { EXTRA_FORM_IDS } = await import("@/lib/extra-forms-data");
  const hit = (id: number): MascotSpriteHit => ({ id, name: getPokemonName(id), types: getPokemonTypes(id).map(getTypeLabelPt), spriteUrl: getStaticSpriteUrl(id) });
  if (/^\d+$/.test(q)) return [hit(Number(q))];
  // Universo completo de IDs: toda a Pokédex nacional (1–1025, cujos nomes ficam
  // espalhados em vários mapas de geração), + formas/megas/Unown + IDs de evento.
  const universe = new Set<number>();
  for (let i = 1; i <= 1025; i++) universe.add(i);
  for (const k of Object.keys(POKEMON_PT_NAMES)) universe.add(Number(k));
  for (const id of EXTRA_FORM_IDS) universe.add(id);
  for (let e = 210001; e <= 210008; e++) universe.add(e);
  const ids = [...universe]
    .filter((id) => getPokemonName(id).toLowerCase().includes(q))
    .sort((a, b) => a - b)
    .slice(0, 120);
  return ids.map(hit);
}

export async function setEggPokemonEnabled(pokemonId: number, enabled: boolean): Promise<{ error?: string; enabled?: boolean }> {
  try {
    const admin = await requirePlatformAdmin();
    if (!Number.isInteger(pokemonId)) return { error: "ID inválido." };
    await prisma.eggPokemonToggle.upsert({
      where: { pokemonId },
      update: { disabled: !enabled, updatedById: admin.id },
      create: { pokemonId, disabled: !enabled, updatedById: admin.id },
    });
    // Se for uma forma mega (oficial ou custom), reflete a visibilidade da Pedra
    // de Mega correspondente no Zikashop e no pool do bazar.
    const { MEGA_FORM_IDS } = await import("@/lib/mega-evolution");
    if (MEGA_FORM_IDS.has(pokemonId)) {
      const { syncCustomMegaStoneShopItem } = await import("@/lib/mega-shop");
      await syncCustomMegaStoneShopItem(pokemonId, enabled);
    }
    revalidatePath("/admin");
    revalidatePath("/shop");
    return { enabled };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}
