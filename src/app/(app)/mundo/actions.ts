"use server";

import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";

/** Mascote derrotado numa tentativa de captura do modo Mapa fica ferido na conta. Só vale para mascote livre de quem chama. */
export async function injureLostMascot(mascotId: string): Promise<boolean> {
  const user = await requirePlatformAdmin();
  if (typeof mascotId !== "string") return false;
  const { count } = await prisma.mascot.updateMany({
    where: { id: mascotId, player: { userId: user.id }, arenaState: "FREE", bazarListed: false },
    data: { arenaState: "INJURED", injuredAt: new Date(), restingUntil: null, isEquipped: false },
  });
  return count > 0;
}
