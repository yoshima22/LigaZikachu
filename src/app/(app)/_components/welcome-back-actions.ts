"use server";

import { getActiveSchedule } from "@/app/(app)/passe-apoiador/actions";
import type { DayReward } from "@/app/(app)/passe-apoiador/schedule";
import { getSessionUser } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { WELCOME_BACK_LABEL } from "@/lib/welcome-back-pass";
import { ensureWelcomeBackPass } from "@/lib/welcome-back-service";

/** Inicia o passe do próprio jogador; elegibilidade é conferida no servidor. */
export async function startWelcomeBackAction(): Promise<{ passId: string; schedule: DayReward[] } | null> {
  const user = await getSessionUser();
  const player = user && (await getSessionPlayer(user.id));
  if (!player) return null;
  const schedule = await getActiveSchedule(WELCOME_BACK_LABEL);
  const passId = await ensureWelcomeBackPass(player.id, schedule.length);
  return passId ? { passId, schedule } : null;
}
