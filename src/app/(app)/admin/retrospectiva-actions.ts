"use server";

import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { getRetrospectiva } from "@/lib/retrospectiva";

/** Só leitura: monta a retrospectiva de qualquer jogador para o preview do admin. */
export async function previewRetrospectiva(playerId: string) {
  await requirePlatformAdmin();
  return getRetrospectiva(playerId);
}
