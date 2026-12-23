// Execução dos sorteios da ZikaLoot. Sem "use server": quem chama (cron, página, action de admin) já validou o acesso.
import "server-only";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { ZikaLootStatus, ZikaCoinTxType, EggType, FoodType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { creditCoins } from "@/lib/zikacoins";
import { onLootWon } from "@/lib/achievement-events";
import { sendNotificationToUser } from "@/lib/notifications";
import type { PrizeConfig } from "@/lib/zikaloot-types";
import { nextMidnightBR } from "@/lib/date-br";

export async function executeZikaLootDraw(lootId: string): Promise<{ drawnNumber: number; winner: string | null; error?: string }> {
  try {
    const loot = await prisma.zikaLoot.findUnique({
      where: { id: lootId },
      include: { picks: { include: { player: { select: { id: true, displayName: true, userId: true } } } } }
    });
    if (!loot) return { drawnNumber: 0, winner: null, error: "Loteria não encontrada." };
    if (loot.status !== ZikaLootStatus.SCHEDULED)
      return { drawnNumber: 0, winner: null, error: "Loteria já foi executada." };

    const maxPicks = (loot.prizeConfig as PrizeConfig | null)?.maxPicks ?? 200;
    const drawnNumber = Math.floor(Math.random() * maxPicks) + 1;
    const winningPick = loot.picks.find((p) => p.number === drawnNumber);

    if (winningPick) {
      const rawConfig = loot.prizeConfig as PrizeConfig | null;
      // Suporta tanto { prizes: [] } (novo) quanto item único (legado)
      const prizes: import("@/lib/zikaloot-types").PrizeItem[] =
        rawConfig?.prizes?.length ? rawConfig.prizes
        : rawConfig ? [rawConfig as unknown as import("@/lib/zikaloot-types").PrizeItem]
        : [];

      await prisma.$transaction(async (tx) => {
        // Reserva atômica: de várias chamadas simultâneas, só uma paga os prêmios.
        const claimed = await tx.zikaLoot.updateMany({
          where: { id: lootId, status: ZikaLootStatus.SCHEDULED, drawAt: loot.drawAt },
          data: { status: ZikaLootStatus.DRAWN, drawnNumber, winnerId: winningPick.playerId }
        });
        if (claimed.count !== 1) throw new Error("Loteria já foi executada.");

        // Processar cada prêmio da lista
        for (const prize of prizes) {
          if (prize.type === "COINS") {
            await creditCoins(tx, {
              playerId: winningPick.playerId,
              type: ZikaCoinTxType.ACHIEVEMENT_REWARD,
              amount: prize.amount,
              description: `Prêmio ZikaLoot: ${loot.name}`
            });
            await tx.playerGift.create({ data: {
              playerId: winningPick.playerId, type: "CUSTOM",
              title: `🎉 ZikaLoot: ${loot.name}`,
              description: `Parabéns! Você recebeu ${prize.amount} ZikaCoins!`,
              payload: { lootId, drawnNumber }
            }});
          } else if (prize.type === "STICKER") {
            await tx.playerGift.create({ data: {
              playerId: winningPick.playerId, type: "STICKER",
              title: `🎉 ZikaLoot: ${loot.name}`,
              description: `Você ganhou a figurinha ${prize.cardName}!`,
              payload: { lootId, drawnNumber, cardId: prize.cardId, cardName: prize.cardName }
            }});
          } else if (prize.type === "TICKET" || prize.type === "COSMETIC") {
            const item = await tx.shopItem.findUnique({ where: { id: prize.itemId } });
            if (item) {
              await tx.playerInventory.upsert({
                where: { playerId_itemId: { playerId: winningPick.playerId, itemId: item.id } },
                update: { quantity: { increment: 1 } },
                create: { playerId: winningPick.playerId, itemId: item.id, quantity: 1 }
              });
              await tx.playerGift.create({ data: {
                playerId: winningPick.playerId, type: "CUSTOM",
                title: `🎉 ZikaLoot: ${loot.name}`,
                description: `Você ganhou: ${item.name}! Verifique seu inventário.`,
                payload: { lootId, drawnNumber, itemId: item.id }
              }});
            }
          } else if (prize.type === "CUSTOM") {
            await tx.playerGift.create({ data: {
              playerId: winningPick.playerId, type: "CUSTOM",
              title: `🎉 ZikaLoot: ${loot.name}`,
              description: prize.description || `Você ganhou! Prêmio: ${loot.prize}`,
              payload: { lootId, drawnNumber }
            }});
          } else if (prize.type === "EGG") {
            const eggEnumMap: Record<string, EggType> = {
              COMMON: EggType.COMMON, RARE: EggType.RARE, SPECIAL: EggType.SPECIAL,
              LAB: EggType.LAB, EVENT: EggType.EVENT,
              EGG_GEN1: EggType.EGG_GEN1, EGG_GEN2: EggType.EGG_GEN2,
              EGG_GEN3: EggType.EGG_GEN3, EGG_GEN4: EggType.EGG_GEN4,
              EGG_GEN5: EggType.EGG_GEN5, EGG_GEN6: EggType.EGG_GEN6,
              EGG_GEN7: EggType.EGG_GEN7, EGG_GEN8: EggType.EGG_GEN8,
              EGG_GEN9: EggType.EGG_GEN9, EGG_GEN6PLUS: EggType.EGG_GEN6PLUS,
            };
            const qty = prize.qty ?? 1;
            for (let q = 0; q < qty; q++) {
              await tx.playerGift.create({ data: {
                playerId: winningPick.playerId, type: "CUSTOM",
                title: `🎉 ZikaLoot: ${loot.name}`,
                description: `Você ganhou um Ovo ${prize.eggType}! Verifique a Caixa de Presentes.`,
                payload: { lootId, drawnNumber, rewardKind: "MASCOT_EGG", eggType: eggEnumMap[prize.eggType]?.toString() ?? prize.eggType, rewardLabel: `Ovo ${prize.eggType}`, hatchRarityBonusPct: Math.max(0, Math.min(100, Number(prize.bonusPct) || 0)) }
              }});
            }
          } else if (prize.type === "FOOD" || prize.type === "SWEET") {
            await tx.playerGift.create({ data: {
              playerId: winningPick.playerId, type: "CUSTOM",
              title: `🎉 ZikaLoot: ${loot.name}`,
              description: `Você ganhou ${prize.qty}x ${prize.type === "FOOD" ? "Comida" : "Doce"} de Mascote!`,
              payload: { lootId, drawnNumber, rewardKind: "MASCOT_FOOD", foodType: prize.type === "FOOD" ? FoodType.FOOD.toString() : FoodType.SWEET.toString(), quantity: prize.qty, rewardLabel: prize.type === "FOOD" ? "Comida de Mascote" : "Doce de Mascote" }
            }});
          } else if (prize.type === "SHOP_ITEM") {
            const shopItem = await tx.shopItem.findFirst({ where: { name: { contains: prize.shopItemName, mode: "insensitive" }, active: true } });
            if (shopItem) {
              await tx.playerInventory.upsert({
                where: { playerId_itemId: { playerId: winningPick.playerId, itemId: shopItem.id } },
                update: { quantity: { increment: prize.qty ?? 1 } },
                create: { playerId: winningPick.playerId, itemId: shopItem.id, quantity: prize.qty ?? 1 }
              });
            }
            await tx.playerGift.create({ data: {
              playerId: winningPick.playerId, type: "CUSTOM",
              title: `🎉 ZikaLoot: ${loot.name}`,
              description: `Você ganhou: ${prize.shopItemName}! Verifique seu inventário.`,
              payload: { lootId, drawnNumber, shopItemName: prize.shopItemName }
            }});
          } else if (prize.type === "STICKER_PACK") {
            await tx.playerGift.create({ data: {
              playerId: winningPick.playerId, type: "CUSTOM",
              title: `🎉 ZikaLoot: ${loot.name}`,
              description: `Você ganhou o Pacote de Figurinhas: ${prize.packName}!`,
              payload: { lootId, drawnNumber, rewardKind: "STICKER_PACK", packName: prize.packName, rewardLabel: prize.packName }
            }});
          }
        }

        // Fallback se não há prizeConfig: notificação simples
        if (prizes.length === 0) {
          await tx.playerGift.create({ data: {
            playerId: winningPick.playerId, type: "CUSTOM",
            title: `🎉 ZikaLoot: ${loot.name}`,
            description: `Você ganhou! Número ${drawnNumber} sorteado. Prêmio: ${loot.prize}`,
            payload: { lootId, drawnNumber, prize: loot.prize }
          }
          });
        }
      });
      // Emitir evento de conquista
      void onLootWon(winningPick.player.id).catch(() => {});

      // Push notification para o vencedor
      after(() => sendNotificationToUser(winningPick.player.userId, {
        title: "🏆 Você ganhou na ZikaLoot!",
        body: `Número ${drawnNumber} sorteado em "${loot.name}". Verifique sua Caixa de Presentes!`,
        url: "/caixa-de-presentes",
        category: "OUTROS"
      }).catch(() => null));

      revalidatePath("/zikaloot");
      return { drawnNumber, winner: winningPick.player.displayName };
    } else {
      // Ninguém escolheu — bloquear número e preservar o horário oficial:
      // próxima meia-noite civil de Brasília, nunca "hora atual + 24h".
      const nextDraw = nextMidnightBR();
      const claimed = await prisma.zikaLoot.updateMany({
        where: { id: lootId, status: ZikaLootStatus.SCHEDULED, drawAt: loot.drawAt },
        data: {
          drawnNumber,
          drawnNumbers: { push: drawnNumber },
          // Manter SCHEDULED e atualizar drawAt para 24h depois
          drawAt: nextDraw
        }
      });
      if (claimed.count !== 1) return { drawnNumber: 0, winner: null, error: "Loteria já foi executada." };
      revalidatePath("/zikaloot");
      return { drawnNumber, winner: null };
    }
  } catch (err) {
    return { drawnNumber: 0, winner: null, error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Executar sorteios pendentes (chamado ao carregar a página) ─────────────────

export async function checkAndRunPendingDraws(): Promise<void> {
  try {
    const now = new Date();
    const due = await prisma.zikaLoot.findMany({
      where: { status: ZikaLootStatus.SCHEDULED, drawAt: { lte: now } },
      select: { id: true }
    });
    for (const loot of due) {
      await executeZikaLootDraw(loot.id);
    }
  } catch { /* silently ignore */ }
}
