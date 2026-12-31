"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth/permissions";
import type { Value } from "@/lib/world-map/edit";
import { Refused } from "@/lib/world-map/game";
import { isVariant } from "@/lib/world-map/play";
import { editContent, editGame, type Patch } from "@/lib/world-map/store";

async function answer(run: () => Promise<unknown>): Promise<{ ok: true } | { ok: false; error: string }> {
  try { await run(); } catch (error) {
    if (error instanceof Refused) return { ok: false, error: error.message };
    console.error("admin/mundo", error);
    return { ok: false, error: "Não foi possível salvar. Tente de novo." };
  }
  revalidatePath("/admin/mundo");
  return { ok: true };
}
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

export async function editGameAction(playerId: unknown, variant: unknown, before: unknown, patch: unknown) {
  const admin = await requirePlatformAdmin();
  return answer(async () => {
    if (typeof playerId !== "string" || !isVariant(variant) || !isObject(before) || !isObject(patch)) throw new Refused("Pedido inválido.");
    await editGame(admin.id, playerId, variant, before as Patch, patch as Patch);
  });
}
export async function editContentAction(changes: unknown) {
  const admin = await requirePlatformAdmin();
  return answer(async () => {
    if (!isObject(changes)) throw new Refused("Pedido inválido.");
    await editContent(admin.id, changes as Record<string, Value | null>);
  });
}
