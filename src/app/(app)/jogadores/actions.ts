"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAppSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { isAdmin, isStaff } from "@/lib/auth/permissions";
import { hashPassword } from "@/lib/auth/password";
import { revokeUserSessions } from "@/lib/manual-session";
import { Role, UserStatus } from "@prisma/client";
import { ensureBeginnerOnboarding } from "@/lib/beginner-onboarding";

const editSchema = z.object({
  playerId: z.string().min(1),
  displayName: z.string().min(2, "Nome deve ter ao menos 2 caracteres").max(50),
  ptcglNick: z.string().max(50).nullish(),
  whatsapp: z.string().max(20).nullish(),
  notes: z.string().max(500).nullish(),
  newPassword: z.string().min(8, "A nova senha precisa ter ao menos 8 caracteres").max(72).nullish()
});

async function getAdminActor() {
  const session = await getAppSession();
  if (!session?.user) throw new Error("Nao autenticado");
  if (!isStaff(session.user.role)) throw new Error("Sem permissao");
  return session.user;
}

export async function approvePlayerAction(userId: string) {
  const actor = await getAdminActor();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, status: true }
  });
  if (!user) throw new Error("Usuario nao encontrado");
  if (user.status === UserStatus.ACTIVE) return;

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { status: UserStatus.ACTIVE, approvedById: actor.id }
    }),
    prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        entityType: "user",
        entityId: userId,
        action: "user.approved",
        before: { status: user.status },
        after: { status: UserStatus.ACTIVE }
      }
    })
  ]);

  const player = await prisma.player.findUnique({ where: { userId }, select: { id: true } });
  if (player) await ensureBeginnerOnboarding(player.id);

  revalidatePath("/jogadores");
}

export async function toggleSuspendPlayerAction(userId: string) {
  const actor = await getAdminActor();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, status: true, role: true }
  });
  if (!user) throw new Error("Usuario nao encontrado");
  if (!isAdmin(actor.role) && user.role !== Role.PLAYER) throw new Error("Gamemasters não podem alterar contas da equipe administrativa.");

  const newStatus =
    user.status === UserStatus.SUSPENDED ? UserStatus.ACTIVE : UserStatus.SUSPENDED;

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { status: newStatus } }),
    prisma.auditLog.create({
      data: {
        actorUserId: actor.id,
        entityType: "user",
        entityId: userId,
        action: newStatus === UserStatus.SUSPENDED ? "user.suspended" : "user.reactivated",
        before: { status: user.status },
        after: { status: newStatus }
      }
    })
  ]);
  if (newStatus === UserStatus.SUSPENDED) await revokeUserSessions(userId);

  revalidatePath("/jogadores");
}

export async function editPlayerAction(
  data: z.infer<typeof editSchema>
): Promise<{ error?: string }> {
  try {
    const actor = await getAdminActor();
    const parsed = editSchema.safeParse(data);
    if (!parsed.success) {
      return { error: parsed.error.issues.map((issue) => issue.message).join(", ") };
    }

    const { playerId, displayName, ptcglNick, whatsapp, notes, newPassword } = parsed.data;
    const player = await prisma.player.findUnique({
      where: { id: playerId },
      select: { id: true, userId: true, displayName: true, ptcglNick: true, whatsapp: true, notes: true, user: { select: { role: true } } }
    });

    if (!player) return { error: "Jogador nao encontrado" };
    if (!isAdmin(actor.role) && player.user.role !== Role.PLAYER) return { error: "Gamemasters não podem editar contas da equipe administrativa." };

    const passwordHash = newPassword ? await hashPassword(newPassword) : null;

    await prisma.$transaction(async (tx) => {
      await tx.player.update({
        where: { id: playerId },
        data: {
          displayName,
          ptcglNick: ptcglNick ?? null,
          whatsapp: whatsapp ?? null,
          notes: notes ?? null
        }
      });

      await tx.user.update({
        where: { id: player.userId },
        data: {
          name: displayName,
          ...(passwordHash ? { passwordHash } : {})
        }
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          entityType: "player",
          entityId: playerId,
          action: "player.edited",
          before: {
            displayName: player.displayName,
            ptcglNick: player.ptcglNick,
            whatsapp: player.whatsapp,
            notes: player.notes
          },
          after: { displayName, ptcglNick, whatsapp, notes, passwordChanged: Boolean(passwordHash) }
        }
      });

      if (passwordHash) {
        await tx.auditLog.create({
          data: {
            actorUserId: actor.id,
            entityType: "user",
            entityId: player.userId,
            action: "user.password_reset_by_admin"
          }
        });
      }
    });
    if (passwordHash) await revokeUserSessions(player.userId);

    revalidatePath("/jogadores");
    revalidatePath(`/jogadores/${playerId}`);
    revalidatePath("/perfil");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function setCasualModeAdminAction(
  playerId: string,
  enabled: boolean
): Promise<{ error?: string }> {
  try {
    const actor = await getAdminActor();

    await prisma.$transaction([
      prisma.player.update({ where: { id: playerId }, data: { casualMode: enabled } }),
      prisma.auditLog.create({
        data: {
          actorUserId: actor.id,
          entityType: "player",
          entityId: playerId,
          action: "player.casual_mode_changed",
          after: { casualMode: enabled }
        }
      })
    ]);

    revalidatePath("/jogadores");
    revalidatePath(`/jogadores/${playerId}`);
    revalidatePath("/perfil");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function updateUserEmailAction(
  userId: string,
  newEmail: string
): Promise<{ error?: string }> {
  try {
    const actor = await getAdminActor();
    const email = newEmail.toLowerCase().trim();
    if (!email.includes("@")) return { error: "Email inválido." };

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing && existing.id !== userId) return { error: "Este email já está em uso por outra conta." };

    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { email } }),
      prisma.auditLog.create({
        data: { actorUserId: actor.id, entityType: "user", entityId: userId, action: "user.email_changed", after: { email } }
      })
    ]);

    revalidatePath("/jogadores");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function deletePlayerAction(userId: string): Promise<{ error?: string }> {
  try {
    const actor = await getAdminActor();
    if (!isAdmin(actor.role)) return { error: "Gamemasters não podem excluir contas." };

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { player: { select: { id: true, displayName: true } } }
    });
    if (!user) return { error: "Usuário não encontrado." };
    if (!user.player) return { error: "Jogador não encontrado." };

    const isSuperAdmin = actor.role === Role.SUPER_ADMIN;
    const canDelete =
      isSuperAdmin ||
      user.status === "PENDING_APPROVAL" ||
      user.status === "REJECTED";

    if (!canDelete) {
      return { error: "Apenas SUPER_ADMIN pode excluir contas ativas. Use suspender para desativar." };
    }

    const playerId = user.player.id;

    const matchCount = await prisma.match.count({ where: { playerAId: playerId } });
    if (matchCount > 0) {
      return { error: "Jogador com partidas registradas não pode ser excluído. Use suspender para desativar a conta." };
    }

    await prisma.$transaction(async (tx) => {
      await tx.playerBadge.deleteMany({ where: { playerId } });
      await tx.deckSubmission.deleteMany({ where: { playerId } });
      await tx.tournamentRegistration.deleteMany({ where: { playerId } });
      await tx.seasonPlayer.deleteMany({ where: { playerId } });
      await tx.auditLog.create({
        data: {
          actorUserId: actor.id,
          entityType: "user",
          entityId: userId,
          action: "user.deleted",
          before: { displayName: user.player!.displayName, status: user.status },
          after: {}
        }
      });
      await tx.player.delete({ where: { id: playerId } });
      await tx.user.delete({ where: { id: userId } });
    });

    revalidatePath("/jogadores");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function removeFromSeasonAction(
  playerId: string,
  seasonId: string
): Promise<{ error?: string }> {
  try {
    const actor = await getAdminActor();
    if (actor.role !== Role.SUPER_ADMIN) {
      return { error: "Apenas SUPER_ADMIN pode remover jogadores da temporada" };
    }

    if (!seasonId) return { error: "Nenhuma temporada ativa selecionada." };

    const sp = await prisma.seasonPlayer.findUnique({
      where: { seasonId_playerId: { seasonId, playerId } },
      select: { id: true, isActive: true }
    });
    if (!sp) return { error: "Jogador nao esta nesta temporada" };

    await prisma.$transaction([
      prisma.seasonPlayer.update({
        where: { seasonId_playerId: { seasonId, playerId } },
        data: { isActive: false, leftAt: new Date() }
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: actor.id,
          entityType: "seasonPlayer",
          entityId: sp.id,
          action: "seasonPlayer.removed",
          before: { isActive: true },
          after: { isActive: false },
          metadata: { seasonId, playerId }
        }
      })
    ]);

    revalidatePath("/jogadores");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function resetPlayerAlbum(playerId: string): Promise<{ error?: string }> {
  try {
    await getAdminActor();
    await prisma.playerSticker.deleteMany({ where: { playerId } });
    revalidatePath(`/jogadores/${playerId}`);
    return {};
  } catch (err) { return { error: String(err) }; }
}

export async function resetPlayerDecks(playerId: string): Promise<{ error?: string }> {
  try {
    await getAdminActor();
    await prisma.savedDeck.deleteMany({ where: { playerId } });
    revalidatePath(`/jogadores/${playerId}`);
    return {};
  } catch (err) { return { error: String(err) }; }
}

export async function resetPlayerAchievements(playerId: string): Promise<{ error?: string }> {
  try {
    await getAdminActor();
    await prisma.playerAchievement.deleteMany({ where: { playerId } });
    revalidatePath(`/jogadores/${playerId}`);
    return {};
  } catch (err) { return { error: String(err) }; }
}

export async function resetPlayerBadges(playerId: string): Promise<{ error?: string }> {
  try {
    await getAdminActor();
    await prisma.playerBadge.deleteMany({ where: { playerId } });
    revalidatePath(`/jogadores/${playerId}`);
    return {};
  } catch (err) { return { error: String(err) }; }
}

export async function resetPlayerTutorials(userId: string): Promise<{ error?: string }> {
  try {
    await getAdminActor();
    await prisma.userTutorialProgress.deleteMany({ where: { userId } });
    return {};
  } catch (err) { return { error: String(err) }; }
}

// ── Salvar deck na lista pessoal (sem duplicatas exatas) ──────────────────────

export async function saveDeckToMyList(raw: {
  name: string;
  archetype?: string;
  deckList: string;
}): Promise<{ error?: string; alreadyExists?: boolean; id?: string }> {
  const session = await getAppSession();
  if (!session?.user) return { error: "Não autenticado." };

  const player = await prisma.player.findUnique({
    where: { userId: session.user.id },
    select: { id: true }
  });
  if (!player) return { error: "Perfil não encontrado." };

  const deckList = raw.deckList.trim();
  if (!deckList) return { error: "Lista do deck vazia." };

  // Verifica duplicata exata (mesmo deckList normalizado)
  const existing = await prisma.savedDeck.findFirst({
    where: {
      playerId: player.id,
      deckList: { equals: deckList }
    },
    select: { id: true, name: true }
  });

  if (existing) {
    return { alreadyExists: true, id: existing.id };
  }

  const saved = await prisma.savedDeck.create({
    data: {
      playerId: player.id,
      name: raw.name.trim() || "Deck sem nome",
      archetype: raw.archetype?.trim() || null,
      deckList,
      isPublic: false,
    }
  });

  revalidatePath("/perfil/meus-decks");
  return { id: saved.id };
}
