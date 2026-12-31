"use server";

import { requirePlatformAdmin } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { Refused } from "@/lib/world-map/game";
import { isVariant, type Move } from "@/lib/world-map/play";
import { loadGame, playMove, replaceGame } from "@/lib/world-map/store";

// Enquanto o modo é só para admin, o relógio de teste (`offset`) e `replaceAction` valem para quem entra.
// Ao abrir ao público: passar 0 no lugar de `offset` e manter `replaceAction` só para admin.
async function enter(variant: unknown, offset: unknown = 0) {
  const user = await requirePlatformAdmin(), player = await prisma.player.findUnique({ where: { userId: user.id }, select: { id: true } });
  if (!player) throw new Refused("Sua conta ainda não tem um jogador.");
  if (!isVariant(variant) || typeof offset !== "number" || !Number.isFinite(offset)) throw new Refused("Pedido inválido.");
  return { playerId: player.id, variant, offset };
}
async function answer<T extends object>(run: () => Promise<T>): Promise<(T & { ok: true }) | { ok: false; error: string }> {
  try { return { ...(await run()), ok: true }; } catch (error) {
    if (error instanceof Refused) return { ok: false, error: error.message };
    if (error instanceof Error && "digest" in error) throw error; // redirecionamento do Next
    console.error("mundo", error);
    return { ok: false, error: "Não deu certo. Tente de novo." };
  }
}

export async function loadAction(variant: unknown) { return answer(async () => { const at = await enter(variant); return loadGame(at.playerId, at.variant); }); }
export async function playAction(variant: unknown, move: Move, offset: unknown) { return answer(async () => { const at = await enter(variant, offset); if (!move || typeof move !== "object") throw new Refused("Pedido inválido."); return playMove(at.playerId, at.variant, move, at.offset); }); }
export async function replaceAction(variant: unknown, save: unknown, offset: unknown, onlyIfNew: unknown = false) { return answer(async () => { const at = await enter(variant, offset); return replaceGame(at.playerId, at.variant, save, at.offset, onlyIfNew === true); }); }
