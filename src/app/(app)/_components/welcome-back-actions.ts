"use server";

import { getActiveSchedule } from "@/app/(app)/passe-apoiador/actions";
import type { DayReward } from "@/app/(app)/passe-apoiador/schedule";
import { getSessionUser } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getSessionPlayer } from "@/lib/session";
import { WELCOME_BACK_LABEL } from "@/lib/welcome-back-pass";
import { ensureWelcomeBackPass } from "@/lib/welcome-back-service";

/** Inicia o passe do próprio jogador; o direito é conferido no servidor. */
export async function startWelcomeBackAction(): Promise<{ passId: string; schedule: DayReward[] } | null> {
  const user = await getSessionUser();
  const player = user && (await getSessionPlayer(user.id));
  if (!player) return null;
  const schedule = await getActiveSchedule(WELCOME_BACK_LABEL);
  const passId = await ensureWelcomeBackPass(player.id, schedule.length);
  return passId ? { passId, schedule } : null;
}

/** O jogador viu o banner e o passe: não mostrar de novo. */
export async function finishWelcomeBackAction(): Promise<void> {
  const user = await getSessionUser();
  if (user) await prisma.player.updateMany({ where: { userId: user.id, welcomeBackAt: { not: null } }, data: { welcomeBackAt: null } });
}
