"use server";

import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { validKeys } from "@/lib/trainer-creator/access";
import { setAccess, setOwned } from "@/lib/trainer-creator/store";

const PATH = "/admin/criador-personagem/pecas";

export async function setAccessAction(pieces: unknown, access: unknown) {
  await requirePlatformAdmin();
  const keys = validKeys(pieces);
  if (!keys.length || (access !== "free" && access !== "locked" && access !== "hidden")) return { ok: false as const, error: "Escolha pelo menos uma peça." };
  try {
    const rules = await setAccess(keys, access);
    revalidatePath(PATH);
    return { ok: true as const, rules };
  } catch (error) {
    console.error("setAccessAction", error);
    return { ok: false as const, error: "Não foi possível mudar as peças. Tente de novo." };
  }
}

export async function setOwnedAction(playerId: unknown, pieces: unknown, owns: unknown) {
  await requirePlatformAdmin();
  const keys = validKeys(pieces);
  if (typeof playerId !== "string" || typeof owns !== "boolean" || !keys.length) return { ok: false as const, error: "Escolha pelo menos uma peça." };
  try {
    if (!(await prisma.player.findUnique({ where: { id: playerId }, select: { id: true } }))) return { ok: false as const, error: "Jogador não encontrado." };
    const owned = await setOwned(playerId, keys, owns);
    revalidatePath(PATH);
    return { ok: true as const, owned };
  } catch (error) {
    console.error("setOwnedAction", error);
    return { ok: false as const, error: "Não foi possível mudar as peças do jogador. Tente de novo." };
  }
}
