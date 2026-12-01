"use server";

import { getSessionUser } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getRetrospectiva } from "@/lib/retrospectiva";

/** Retrospectiva do PRÓPRIO jogador logado (nunca recebe id do cliente). Só leitura. */
export async function getMyRetrospectiva() {
  const user = await getSessionUser();
  if (!user) return null;
  const player = await prisma.player.findUnique({ where: { userId: user.id }, select: { id: true } });
  return player ? getRetrospectiva(player.id) : null;
}
