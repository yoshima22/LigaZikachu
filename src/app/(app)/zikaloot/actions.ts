"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser, requireAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { ZikaLootStatus, ShopItemType, Prisma } from "@prisma/client";
import type { PrizeConfig } from "@/lib/zikaloot-types";
import { executeZikaLootDraw } from "@/lib/zikaloot-draw";
import { trackGachaObjective } from "@/lib/gacha";

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
  prize: z.string().trim().min(1).max(500),
  drawAt: z.string().datetime(),
  prizeConfig: z.record(z.unknown()).optional()
});

export async function createZikaLoot(raw: z.infer<typeof createSchema>): Promise<{ error?: string }> {
  try {
    const actor = await requireAdmin();
    const data = createSchema.parse(raw);
    const { prizeConfig: rawPrize, ...rest } = data;
    await prisma.zikaLoot.create({
      data: {
        ...rest,
        description: rest.description ?? null,
        prizeConfig: rawPrize ? (rawPrize as Prisma.InputJsonValue) : Prisma.JsonNull,
        createdById: actor.id
      }
    });
    revalidatePath("/zikaloot");
    return {};
  } catch (err) {
    if (err instanceof z.ZodError) return { error: err.issues[0].message };
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Escolher número ────────────────────────────────────────────────────────────

export async function pickLootNumber(
  lootId: string,
  number: number,
  useSpecialTicket = false,
): Promise<{ error?: string }> {
  try {
    const actor = await getSessionUser();
    if (!actor) return { error: "Não autenticado." };
    const lootForValidation = await prisma.zikaLoot.findUnique({ where: { id: lootId }, select: { prizeConfig: true } });
    const maxPicksForValidation = (lootForValidation?.prizeConfig as PrizeConfig | null)?.maxPicks ?? 200;
    const maxPerPlayer = (lootForValidation?.prizeConfig as PrizeConfig | null)?.maxPicksPerPlayer ?? 0;
    if (number < 1 || number > maxPicksForValidation) return { error: `Número deve ser entre 1 e ${maxPicksForValidation}.` };

    const player = await getSessionPlayer(actor.id);
    if (!player) return { error: "Jogador não encontrado." };

    const loot = await prisma.zikaLoot.findUnique({ where: { id: lootId } });
    if (!loot) return { error: "Loteria não encontrada." };
    if (loot.status !== ZikaLootStatus.SCHEDULED)
      return { error: "Esta loteria não está mais aceitando escolhas." };
    if (new Date() >= loot.drawAt) return { error: "O prazo para escolher números expirou." };

    // Verificar se tem ticket disponível
    const ticketType = useSpecialTicket ? "ZIKALOOT_TICKET_SPECIAL" : "ZIKALOOT_TICKET";
    const ticket = await prisma.playerInventory.findFirst({
      where: { playerId: player.id, item: { type: ticketType as ShopItemType } },
      select: { id: true, quantity: true }
    });
    if (!ticket || ticket.quantity < 1) {
      return { error: useSpecialTicket
        ? "Você não possui um Ticket ZikaLoot Especial."
        : "Você não possui um Ticket ZikaLoot. Compre um na ZikaShop ou ganhe pela Caixa de Presentes." };
    }

    // Verificar quantos números o jogador já escolheu nesta loteria
    const existingPicks = await prisma.zikaLootPick.findMany({
      where: { lootId, playerId: player.id },
      select: { number: true }
    });
    if (existingPicks.some(p => p.number === number)) {
      return { error: `Você já escolheu o número ${number} nesta loteria.` };
    }
    if (maxPerPlayer > 0 && existingPicks.length >= maxPerPlayer) {
      return { error: `Limite desta loteria: no máximo ${maxPerPlayer} número${maxPerPlayer > 1 ? "s" : ""} por jogador.` };
    }

    // Verificar se número já foi pego
    const taken = await prisma.zikaLootPick.findUnique({
      where: { lootId_number: { lootId, number } }
    });
    if (taken) return { error: "Este número já foi escolhido por outro jogador." };

    await prisma.$transaction(async (tx) => {
      if (maxPerPlayer > 0) {
        await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`zikaloot-pick:${lootId}:${player.id}`}))`);
        if (await tx.zikaLootPick.count({ where: { lootId, playerId: player.id } }) >= maxPerPlayer) throw new Error(`Limite desta loteria: no máximo ${maxPerPlayer} número${maxPerPlayer > 1 ? "s" : ""} por jogador.`);
      }
      // Decrementar ticket
      if (ticket.quantity > 1) {
        await tx.playerInventory.update({ where: { id: ticket.id }, data: { quantity: { decrement: 1 } } });
      } else {
        await tx.playerInventory.delete({ where: { id: ticket.id } });
      }
      await tx.zikaLootPick.create({ data: { lootId, playerId: player.id, number } });

      // Se ticket especial: conceder 5 tickets comuns de volta
      if (useSpecialTicket) {
        const commonTicket = await tx.shopItem.findFirst({ where: { type: "ZIKALOOT_TICKET" } });
        if (commonTicket) {
          await tx.playerInventory.upsert({
            where: { playerId_itemId: { playerId: player.id, itemId: commonTicket.id } },
            create: { playerId: player.id, itemId: commonTicket.id, quantity: 5, source: "SPECIAL_TICKET" },
            update: { quantity: { increment: 5 } },
          });
        }
      }
    });

    revalidatePath("/zikaloot");
    void trackGachaObjective(player.id, "ZIKALOOT_NUMERO", 1, {
      pickedNumber: number,
      specialTicket: useSpecialTicket,
    });
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Executar sorteio (admin ou cron) ──────────────────────────────────────────

export async function runDraw(lootId: string): Promise<{ drawnNumber: number; winner: string | null; error?: string }> {
  try {
    await requireAdmin();
  } catch {
    return { drawnNumber: 0, winner: null, error: "Acesso restrito." };
  }
  return executeZikaLootDraw(lootId);
}

// ── Editar loteria (apenas SCHEDULED) ────────────────────────────────────────

export async function updateZikaLoot(
  lootId: string,
  raw: { name: string; description?: string; prize: string; drawAt: string; prizeConfig?: Record<string, unknown> }
): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    const loot = await prisma.zikaLoot.findUnique({ where: { id: lootId }, select: { status: true } });
    if (!loot) return { error: "Loteria não encontrada." };
    if (loot.status !== "SCHEDULED") return { error: "Só é possível editar loterias aguardando sorteio." };

    await prisma.zikaLoot.update({
      where: { id: lootId },
      data: {
        name: raw.name.trim(),
        description: raw.description?.trim() || null,
        prize: raw.prize.trim(),
        drawAt: new Date(raw.drawAt),
        prizeConfig: raw.prizeConfig ? (raw.prizeConfig as Prisma.InputJsonValue) : undefined,
      }
    });
    revalidatePath("/zikaloot");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Cancelar loteria ──────────────────────────────────────────────────────────

export async function deleteZikaLoot(lootId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    await prisma.zikaLoot.delete({ where: { id: lootId } });
    revalidatePath("/zikaloot");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function adminRevokePickAction(pickId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    const pick = await prisma.zikaLootPick.findUnique({
      where: { id: pickId },
      include: { loot: { select: { status: true } } }
    });
    if (!pick) return { error: "Pick não encontrado." };
    if (pick.loot.status !== ZikaLootStatus.SCHEDULED)
      return { error: "Não é possível revogar picks de uma loteria já sorteada ou cancelada." };
    const ticketItem = await prisma.shopItem.findFirst({ where: { type: ShopItemType.ZIKALOOT_TICKET, active: true } });
    await prisma.$transaction(async (tx) => {
      await tx.zikaLootPick.delete({ where: { id: pickId } });
      if (ticketItem) {
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId: pick.playerId, itemId: ticketItem.id } },
          update: { quantity: { increment: 1 } },
          create: { playerId: pick.playerId, itemId: ticketItem.id, quantity: 1 },
        });
      }
    });
    revalidatePath("/zikaloot");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function cancelZikaLoot(lootId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin();
    const loot = await prisma.zikaLoot.findUnique({
      where: { id: lootId },
      include: { picks: true }
    });
    if (!loot) return { error: "Loteria não encontrada." };
    if (loot.status === ZikaLootStatus.DRAWN) return { error: "Não é possível cancelar uma loteria já sorteada." };

    await prisma.$transaction(async (tx) => {
      // Devolver tickets aos jogadores que escolheram
      for (const pick of loot.picks) {
        const ticketItem = await tx.shopItem.findFirst({ where: { type: ShopItemType.ZIKALOOT_TICKET, active: true } });
        if (ticketItem) {
          await tx.playerInventory.create({
            data: { playerId: pick.playerId, itemId: ticketItem.id }
          });
        }
      }
      await tx.zikaLoot.update({ where: { id: lootId }, data: { status: ZikaLootStatus.CANCELLED } });
    });

    revalidatePath("/zikaloot");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}


export async function seedSpecialTicketAndRetroGrant(): Promise<{ error?: string; seeded?: boolean; granted?: number }> {
  try {
    await requireAdmin();

    // 1. Ensure ShopItem exists
    let shopItem = await prisma.shopItem.findFirst({ where: { type: "ZIKALOOT_TICKET_SPECIAL" as ShopItemType } });
    const seeded = !shopItem;
    if (!shopItem) {
      shopItem = await prisma.shopItem.create({
        data: {
          name: "Ticket ZikaLoot Especial",
          type: "ZIKALOOT_TICKET_SPECIAL" as ShopItemType,
          description: "Ao usar na ZikaLoot, receba 5 tickets comuns de volta após o sorteio.",
          price: 0,
          active: false,
          updatedAt: new Date(),
        },
      });
    }

    // 2. Find players who claimed day 21 gift (special ticket) but don't have inventory
    const claimedGifts = await prisma.playerGift.findMany({
      where: {
        status: "CLAIMED",
        title: { contains: "Especial" },
        payload: { path: ["rewardKind"], equals: "ZIKALOOT_TICKET" },
      },
      select: { playerId: true },
    });

    const uniquePlayerIds = [...new Set(claimedGifts.map(g => g.playerId))];
    let granted = 0;

    for (const playerId of uniquePlayerIds) {
      const existing = await prisma.playerInventory.findUnique({
        where: { playerId_itemId: { playerId, itemId: shopItem.id } },
      });
      if (!existing || existing.quantity <= 0) {
        await prisma.playerInventory.upsert({
          where: { playerId_itemId: { playerId, itemId: shopItem.id } },
          create: { playerId, itemId: shopItem.id, quantity: 1, source: "RETROACTIVE_VIP_PASS" },
          update: { quantity: { increment: 1 } },
        });
        granted++;
      }
    }

    revalidatePath("/zikaloot");
    return { seeded, granted };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro" };
  }
}
