"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getAppSession } from "@/lib/session";
import { saveTrainer } from "@/lib/trainer-creator/store";

export async function saveTrainerAction(value: unknown) {
  const session = await getAppSession();
  if (!session?.user) return { ok: false as const, error: "Entre na sua conta para salvar." };
  const player = await prisma.player.findUnique({ where: { userId: session.user.id }, select: { id: true } });
  if (!player) return { ok: false as const, error: "Sua conta não tem jogador vinculado." };
  try {
    const trainer = await saveTrainer(player.id, value);
    if (!trainer) return { ok: false as const, error: "Uma das peças está bloqueada para você. Recarregue a página e escolha outra." };
    revalidatePath("/personagem");
    return { ok: true as const, trainer };
  } catch (error) {
    console.error("saveTrainerAction", error);
    return { ok: false as const, error: "Não foi possível salvar o personagem. Tente de novo." };
  }
}
