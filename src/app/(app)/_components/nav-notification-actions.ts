"use server";

import { revalidateTag } from "next/cache";
import { getSessionUser } from "@/lib/auth/permissions";
import { getSessionPlayer, peekSessionPlayer } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { getNavNotificationSnapshot, type NavNotificationSnapshot } from "@/lib/nav-notifications";

async function currentPlayer(find = getSessionPlayer) {
  const user = await getSessionUser();
  if (!user) return null;
  const player = await find(user.id);
  return player ? { playerId: player.id, userId: user.id } : null;
}

export async function refreshNavNotificationsAction(): Promise<NavNotificationSnapshot | null> {
  const current = await currentPlayer(peekSessionPlayer); // consulta automática
  return current ? getNavNotificationSnapshot(current.playerId) : null;
}

/** Marca como lidas TODAS as notificações de uma categoria (botão "limpar"). */
export async function clearNavCategoryAction(category: "MESSAGE" | "BAZAR" | "BONDS" | "MASCOT") {
  const current = await currentPlayer();
  if (!current) return;

  if (category === "MESSAGE") {
    await prisma.directMessage.updateMany({
      where: { receiverId: current.playerId, readAt: null },
      data: { readAt: new Date() },
    });
  } else {
    await prisma.playerNotification.updateMany({
      where: { playerId: current.playerId, category, readAt: null },
      data: { readAt: new Date() },
    });
  }
  revalidateTag(`nav-${current.userId}`);
}

export async function markNavAlertViewedAction(input: {
  category: "MESSAGE" | "BAZAR" | "BONDS" | "MASCOT";
  id: string;
  entityId: string;
}) {
  const current = await currentPlayer();
  if (!current) return;

  if (input.category === "MESSAGE") {
    await prisma.directMessage.updateMany({
      where: { receiverId: current.playerId, senderId: input.entityId, readAt: null },
      data: { readAt: new Date() },
    });
  } else {
    await prisma.playerNotification.updateMany({
      where: { id: input.id, playerId: current.playerId, readAt: null },
      data: { readAt: new Date() },
    });
  }
  revalidateTag(`nav-${current.userId}`);
}
