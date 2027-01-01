"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { EggType, FoodType, GiftStatus, Prisma, ShopItemType, ZikaCoinTxType } from "@prisma/client";
import { getSessionUser } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { creditCoins } from "@/lib/zikacoins";
import { changeLigaCash } from "@/lib/liga-cash-wallet";
import { UNIQUE_ITEM_TYPES } from "@/lib/shop-config";
import { openStickerPackByName } from "@/app/(app)/passe-apoiador/pack-opener";
import { grantSyncTicketShopItem } from "@/lib/sync-challenge";
import { recordPlayerActivity } from "@/lib/player-activity";
import { PAID_PASS_GRACE_DAYS } from "@/lib/pass-store-activation";
import { getJohtoPrize, isJohtoBoxTier, isJohtoPlacement, rollJohtoBox, type JohtoReward } from "@/lib/johto-reward-boxes";
import { grantJohtoRewards } from "@/lib/johto-reward-grant";
import { WEEKLY_BOX_KIND } from "@/lib/weekly-league-prizes";

// Caixas de Johto e da Liga Semanal abrem uma a uma com animação: ficam fora do "Receber todos".
const NOT_ANIMATED_GIFT = Prisma.sql`COALESCE(payload->>'rewardKind', '') NOT LIKE 'JOHTO%' AND COALESCE(payload->>'rewardKind', '') <> ${WEEKLY_BOX_KIND}`;

const claimGiftSchema = z.object({
  giftId: z.string().min(1),
});

const claimAllGiftsSchema = z.object({
  playerId: z.string().min(1),
  deferRefresh: z.boolean().optional(),
});

// Uma requisicao nunca deve ficar presa processando uma caixa ilimitada. Cada
// presente continua atomicamente protegido; a interface pode pedir o proximo lote.
const GIFT_CLAIM_BATCH_SIZE = 25;

type ClaimableGift = {
  id: string;
  type: string;
  title: string;
  payload: Prisma.JsonValue | null;
};

function getPayloadRecord(payload: Prisma.JsonValue | null): Record<string, unknown> | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  return payload as Record<string, unknown>;
}

function isEggType(value: unknown): value is EggType {
  return typeof value === "string" && Object.values(EggType).includes(value as EggType);
}

function isFoodType(value: unknown): value is FoodType {
  return typeof value === "string" && Object.values(FoodType).includes(value as FoodType);
}

async function applyGiftReward(
  tx: Prisma.TransactionClient,
  playerId: string,
  gift: ClaimableGift
): Promise<{ autoSold?: { itemName: string; coins: number }; rewards?: JohtoReward[] }> {
  const payload = getPayloadRecord(gift.payload);

  if (gift.type === "STICKER") {
    const cardId = typeof payload?.cardId === "string" ? payload.cardId : null;
    if (!cardId) throw new Error("A figurinha deste presente não está configurada. O presente foi mantido na caixa.");
    if (cardId) {
      const card = await tx.pokemonCard.findUnique({ where: { id: cardId }, select: { id: true } });
      if (!card) {
        throw new Error("A figurinha deste presente está indisponível. O presente foi mantido na caixa.");
      }
      await tx.playerSticker.upsert({
        where: { playerId_cardId: { playerId, cardId } },
        update: { quantity: { increment: 1 } },
        create: { playerId, cardId, quantity: 1, isFavorite: false }
      });
    }
    return {};
  }

  if (gift.type !== "CUSTOM" || !payload) return {};

  const rewardKind = typeof payload.rewardKind === "string" ? payload.rewardKind : null;

  if (rewardKind === "JOHTO_BOX" || rewardKind === "JOHTO_PRIZE") {
    // Nada vem do cliente: a caixa é sorteada aqui e os prêmios fixos são
    // recalculados pela colocação gravada na distribuição.
    let rewards: JohtoReward[];
    if (rewardKind === "JOHTO_BOX") {
      if (!isJohtoBoxTier(payload.tier)) throw new Error("Caixa de Johto inválida. O presente foi mantido na caixa.");
      rewards = rollJohtoBox(payload.tier);
    } else {
      if (!isJohtoPlacement(payload.placement)) throw new Error("Premiação de Johto inválida. O presente foi mantido na caixa.");
      rewards = getJohtoPrize(payload.placement).items;
    }
    await grantJohtoRewards(tx, playerId, rewards, gift.title);
    // Guarda o resultado sorteado no próprio presente (histórico/auditoria).
    await tx.playerGift.update({ where: { id: gift.id }, data: { payload: { ...payload, granted: rewards } as Prisma.InputJsonValue } });
    return { rewards };
  }

  if (rewardKind === WEEKLY_BOX_KIND) {
    // Conteúdo sorteado e gravado no encerramento da liga; nada vem do cliente.
    const rewards = payload.rewards as JohtoReward[] | undefined;
    if (!Array.isArray(rewards) || !rewards.length) throw new Error("Caixa da Liga Semanal inválida. O presente foi mantido na caixa.");
    await grantJohtoRewards(tx, playerId, rewards, gift.title);
    return { rewards };
  }

  if (rewardKind === "STICKER_PACK") {
    const packName = typeof payload.packName === "string" ? payload.packName : null;
    if (!packName) throw new Error("O pacote deste presente não está configurado. O presente foi mantido na caixa.");
    if (packName) {
      const opened = await openStickerPackByName(playerId, packName, tx);
      if (opened.error) throw new Error(opened.error);
    }
    return {};
  }

  if (rewardKind === "MASCOT_EGG" && isEggType(payload.eggType)) {
    await tx.mascotEgg.create({
      data: {
        playerId,
        type: payload.eggType,
        origin: typeof payload.origin === "string" ? payload.origin : gift.title,
        hatchRarityBonusPct: typeof payload.hatchRarityBonusPct === "number" ? payload.hatchRarityBonusPct : 0,
      }
    });
    return {};
  }

  if (rewardKind === "MASCOT_FOOD" && isFoodType(payload.foodType)) {
    const quantity = typeof payload.quantity === "number" && payload.quantity > 0
      ? Math.floor(payload.quantity)
      : 1;
    await tx.mascotFoodItem.upsert({
      where: { playerId_type: { playerId, type: payload.foodType } },
      update: { quantity: { increment: quantity } },
      create: { playerId, type: payload.foodType, quantity }
    });
    return {};
  }

  if (rewardKind === "ZIKALOOT_TICKET") {
    const isSpecial = payload.special === true;
    const itemType = isSpecial ? "ZIKALOOT_TICKET_SPECIAL" : "ZIKALOOT_TICKET";
    const shopItem = await tx.shopItem.findFirst({ where: { type: itemType } });
    if (shopItem) {
      await tx.playerInventory.upsert({
        where: { playerId_itemId: { playerId, itemId: shopItem.id } },
        create: { playerId, itemId: shopItem.id, quantity: 1, source: "VIP_PASS" },
        update: { quantity: { increment: 1 } },
      });
    }
    return {};
  }

  if (rewardKind === "ENGUICA_BOX") {
    // Conteúdo oficial fixo, inclusive para caixas antigas ainda não abertas.
    const coins = 250;
    const food = 30;
    const sweet = 15;
    const creationDust = 0;
    const zikalootTickets = 2;

    if (coins > 0) {
      await creditCoins(tx, {
        playerId,
        type: ZikaCoinTxType.ACHIEVEMENT_REWARD,
        amount: coins,
        description: `Caixa Enguiça: ${gift.title}`,
      });
    }
    if (food > 0) {
      await tx.mascotFoodItem.upsert({
        where: { playerId_type: { playerId, type: FoodType.FOOD } },
        update: { quantity: { increment: food } },
        create: { playerId, type: FoodType.FOOD, quantity: food },
      });
    }
    if (sweet > 0) {
      await tx.mascotFoodItem.upsert({
        where: { playerId_type: { playerId, type: FoodType.SWEET } },
        update: { quantity: { increment: sweet } },
        create: { playerId, type: FoodType.SWEET, quantity: sweet },
      });
    }
    if (creationDust > 0) {
      await tx.player.update({ where: { id: playerId }, data: { creationDust: { increment: creationDust } } });
    }
    const ticketQuantity = zikalootTickets;
    if (ticketQuantity > 0) {
      const ticket = await tx.shopItem.findFirst({ where: { type: "ZIKALOOT_TICKET" }, select: { id: true } });
      if (ticket) {
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId, itemId: ticket.id } },
          create: { playerId, itemId: ticket.id, quantity: ticketQuantity, source: "EVENT_REWARD" },
          update: { quantity: { increment: ticketQuantity } },
        });
      }
    }
    return {};
  }

  if (rewardKind === "TOURNAMENT_BOX") {
    const coins = typeof payload.coins === "number" ? Math.max(0, Math.floor(payload.coins)) : 0;
    const food = typeof payload.food === "number" ? Math.max(0, Math.floor(payload.food)) : 0;
    const sweet = typeof payload.sweet === "number" ? Math.max(0, Math.floor(payload.sweet)) : 0;
    const creationDust = typeof payload.creationDust === "number" ? Math.max(0, Math.floor(payload.creationDust)) : 0;
    const eggs = Array.isArray(payload.eggs) ? payload.eggs : [];
    const shopItems = Array.isArray(payload.shopItems) ? payload.shopItems : [];

    if (coins > 0) {
      await creditCoins(tx, {
        playerId,
        type: ZikaCoinTxType.ACHIEVEMENT_REWARD,
        amount: coins,
        description: `Recompensa de torneio: ${gift.title}`,
      });
    }
    const rareSweet = typeof payload.rareSweet === "number" ? Math.max(0, Math.floor(payload.rareSweet)) : 0;
    for (const [type, quantity] of [[FoodType.FOOD, food], [FoodType.SWEET, sweet], [FoodType.RARE_SWEET, rareSweet]] as const) {
      if (quantity <= 0) continue;
      await tx.mascotFoodItem.upsert({
        where: { playerId_type: { playerId, type } },
        update: { quantity: { increment: quantity } },
        create: { playerId, type, quantity },
      });
    }
    if (creationDust > 0) {
      await tx.player.update({ where: { id: playerId }, data: { creationDust: { increment: creationDust } } });
    }
    for (const rawEgg of eggs) {
      if (!rawEgg || typeof rawEgg !== "object" || Array.isArray(rawEgg)) continue;
      const egg = rawEgg as Record<string, unknown>;
      if (!isEggType(egg.type)) continue;
      const quantity = typeof egg.quantity === "number" ? Math.max(1, Math.floor(egg.quantity)) : 1;
      for (let index = 0; index < quantity; index++) {
        await tx.mascotEgg.create({
          data: {
            playerId,
            type: egg.type,
            origin: typeof payload.origin === "string" ? payload.origin : gift.title,
          },
        });
      }
    }
    // Pedra de mega evolução aleatória (Amigo Oculto): sorteada na hora de receber, entre as pedras ativas (sem o meteorito de Rayquaza).
    const randomMegaStones = typeof payload.randomMegaStones === "number" ? Math.min(5, Math.max(0, Math.floor(payload.randomMegaStones))) : 0;
    if (randomMegaStones > 0) {
      const stoneTypes = Object.values(ShopItemType).filter((t) => t.startsWith("MEGA_STONE_") && t !== "MEGA_STONE_RAYQUAZITE");
      const stones = await tx.shopItem.findMany({ where: { type: { in: stoneTypes }, active: true }, select: { id: true } });
      for (let n = 0; n < randomMegaStones && stones.length > 0; n++) {
        const stone = stones[Math.floor(Math.random() * stones.length)];
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId, itemId: stone.id } },
          update: { quantity: { increment: 1 } },
          create: { playerId, itemId: stone.id, quantity: 1, equipped: false, source: "EVENT_REWARD" },
        });
      }
    }
    for (const rawItem of shopItems) {
      if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) continue;
      const item = rawItem as Record<string, unknown>;
      const type = typeof item.type === "string" ? item.type : null;
      if (!type) continue;
      const itemName = typeof item.itemName === "string" ? item.itemName.trim() : "";
      const quantity = typeof item.quantity === "number" ? Math.max(1, Math.floor(item.quantity)) : 1;
      const shopItem = await tx.shopItem.findFirst({
        where: itemName
          ? { name: { equals: itemName, mode: "insensitive" } }
          : { type: type as import("@prisma/client").ShopItemType },
        select: { id: true },
      });
      if (!shopItem) continue;
      await tx.playerInventory.upsert({
        where: { playerId_itemId: { playerId, itemId: shopItem.id } },
        update: { quantity: { increment: quantity } },
        create: { playerId, itemId: shopItem.id, quantity, equipped: false, source: "EVENT_REWARD" },
      });
    }
    return {};
  }

  if (rewardKind === "MASCOT_BUFF") {
    const buffType = typeof payload.buffType === "string" ? payload.buffType : null;
    const quantity = typeof payload.quantity === "number" && payload.quantity > 0
      ? Math.floor(payload.quantity)
      : 1;
    if (buffType) {
      const shopItem = await tx.shopItem.findFirst({
        where: { type: buffType as import("@prisma/client").ShopItemType },
        select: { id: true, name: true, price: true }
      });
      if (shopItem) {
        // Itens únicos: se o jogador já possui, vende automaticamente pela metade
        if (UNIQUE_ITEM_TYPES.has(buffType)) {
          const existing = await tx.playerInventory.findUnique({
            where: { playerId_itemId: { playerId, itemId: shopItem.id } }
          });
          if (existing) {
            const halfPrice = Math.floor(shopItem.price / 2);
            await creditCoins(tx, {
              playerId,
              type: ZikaCoinTxType.ACHIEVEMENT_REWARD,
              amount: halfPrice,
              description: `Reembolso automático: ${shopItem.name} (item único já possuído)`
            });
            return { autoSold: { itemName: shopItem.name, coins: halfPrice } };
          }
        }
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId, itemId: shopItem.id } },
          update: { quantity: { increment: quantity } },
          create: { playerId, itemId: shopItem.id, quantity, equipped: false }
        });
      }
    }
    return {};
  }

  const shopItemId = typeof payload.shopItemId === "string" ? payload.shopItemId.trim() : null;
  if (shopItemId) {
    const quantity = typeof payload.quantity === "number" && payload.quantity > 0
      ? Math.floor(payload.quantity)
      : 1;
    const shopItem = await tx.shopItem.findUnique({ where: { id: shopItemId }, select: { id: true, type: true } });
    if (shopItem) {
      if (await grantSyncTicketShopItem(tx, playerId, shopItem.type, quantity, "gift-claim")) return {};
      await tx.playerInventory.upsert({
        where: { playerId_itemId: { playerId, itemId: shopItem.id } },
        update: { quantity: { increment: quantity } },
        create: { playerId, itemId: shopItem.id, quantity, equipped: false, source: "EVENT_REWARD" },
      });
    }
    return {};
  }

  const itemName = typeof payload.item === "string" ? payload.item.trim() : null;
  if (itemName) {
    const quantity = typeof payload.quantity === "number" && payload.quantity > 0
      ? Math.floor(payload.quantity)
      : 1;
    const shopItem = await tx.shopItem.findFirst({
      where: { name: { equals: itemName, mode: "insensitive" }, active: true },
      select: { id: true, name: true, type: true },
    });
    if (shopItem) {
      if (await grantSyncTicketShopItem(tx, playerId, shopItem.type, quantity, "gift-claim")) return {};
      await tx.playerInventory.upsert({
        where: { playerId_itemId: { playerId, itemId: shopItem.id } },
        update: { quantity: { increment: quantity } },
        create: { playerId, itemId: shopItem.id, quantity, equipped: false },
      });
    }
    return {};
  }

  if (rewardKind === "ZIKA_COINS") {
    const amount = typeof payload.amount === "number" && payload.amount > 0
      ? Math.floor(payload.amount)
      : 0;
    if (amount > 0) {
      await creditCoins(tx, {
        playerId,
        type: ZikaCoinTxType.ACHIEVEMENT_REWARD,
        amount,
        description: `Presente: ${gift.title}`
      });
    }
  }

  if (rewardKind === "SUPPORTER_PASS") {
    const key = typeof payload.passScheduleKey === "string" ? payload.passScheduleKey : "";
    const cfg = key ? await tx.passScheduleConfig.findUnique({ where: { id: key } }) : null;
    if (!cfg || !Array.isArray(cfg.schedule)) throw new Error("O calendário deste passe está indisponível. O presente foi mantido na caixa.");
    const label = key === "singleton" ? "Passe Apoiador" : key;
    const now = new Date();
    const owned = await tx.supporterPass.findFirst({ where: { playerId, passLabel: label, active: true, revokedAt: null, expiresAt: { gt: now } }, select: { id: true } });
    if (owned) throw new Error("Você já possui este passe. O presente foi mantido na caixa.");
    if (payload.passSlot === "NEXT" && cfg.isNextStorePass) {
      // Passe do mês seguinte ainda não ativado: entra na lista de distribuição (reserva paga).
      const reserved = await tx.ligaCashOrder.findFirst({ where: { playerId, giftRecipientPlayerId: null, productType: "SUPPORTER_PASS", passOfferSlot: "NEXT", passScheduleKey: key, status: { in: ["PAID", "PENDING"] } }, select: { id: true } });
      if (reserved) throw new Error("Você já garantiu este passe. O presente foi mantido na caixa.");
      await tx.ligaCashOrder.create({ data: { id: `gift-res-${gift.id}`, playerId, productType: "SUPPORTER_PASS", productCode: "PASS_NEXT", productLabel: typeof payload.rewardLabel === "string" ? payload.rewardLabel : label, amountCents: 0, status: "PAID", paidAt: now, provider: "GIFT", passOfferSlot: "NEXT", passScheduleKey: key } });
    } else {
      const title = await tx.shopItem.findFirst({ where: { name: "Pilar da Comunidade", type: "TITLE" }, select: { id: true } });
      if (title) await tx.playerInventory.upsert({ where: { playerId_itemId: { playerId, itemId: title.id } }, create: { playerId, itemId: title.id, quantity: 1, source: "VIP_PASS" }, update: {} });
      await tx.supporterPass.create({ data: { playerId, passLabel: label, startsAt: now, expiresAt: new Date(now.getTime() + (cfg.schedule.length + PAID_PASS_GRACE_DAYS) * 86_400_000), allowRetroactiveClaims: true, titleItemId: title?.id } });
    }
  }

  if (rewardKind === "LIGA_CASH") {
    const amount = typeof payload.amount === "number" && payload.amount > 0 ? Math.floor(payload.amount) : 0;
    if (amount > 0) {
      // A razão do ledger pode vir do payload (PASS_REWARD, EVENT_REWARD,
      // WALLET_REWARD, COMPENSATION, ADMIN_GRANT); default seguro = WALLET_REWARD.
      const reason = typeof payload.ligaCashReason === "string" ? payload.ligaCashReason : "WALLET_REWARD";
      await changeLigaCash(tx, {
        playerId,
        amount,
        reason,
        referenceType: "PlayerGift",
        referenceId: gift.id,
        purchasedDelta: payload.purchasedLigaCash === true ? amount : 0,
        metadata: { title: gift.title },
      });
    }
  }
  return {};
}

function revalidateGiftTargets(userId?: string, playerId?: string) {
  revalidatePath("/caixa-de-presentes");
  revalidatePath("/dashboard");
  revalidatePath("/codigos");
  revalidatePath("/mascotes");
  revalidatePath("/carteira");
  if (userId) revalidateTag(`nav-${userId}`);
  if (playerId) revalidateTag(`player-mascots-${playerId}`);
}

async function countBulkClaimableGifts(playerId: string) {
  const [row] = await prisma.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM public.player_gifts
    WHERE "playerId" = ${playerId} AND status = 'UNCLAIMED' AND ${NOT_ANIMATED_GIFT}
  `;
  return row?.n ?? 0;
}

export async function claimGift(input: z.infer<typeof claimGiftSchema>) {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Nao autenticado" };

    const player = await prisma.player.findUnique({
      where: { userId: user.id },
      select: { id: true }
    });
    if (!player) return { error: "Jogador nao encontrado" };

    const { giftId } = claimGiftSchema.parse(input);

    const gift = await prisma.playerGift.findUnique({
      where: { id: giftId },
    });

    if (!gift || gift.playerId !== player.id) {
      return { error: "Presente nao encontrado" };
    }

    if (gift.status !== "UNCLAIMED") {
      return { error: "Presente ja foi resgatado ou expirou" };
    }

    const now = new Date();

    let autoSold: { itemName: string; coins: number } | undefined;
    let rewards: JohtoReward[] | undefined;
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.playerGift.updateMany({
        where: { id: giftId, playerId: player.id, status: GiftStatus.UNCLAIMED },
        data: { status: GiftStatus.CLAIMED, claimedAt: now },
      });
      if (claimed.count !== 1) throw new Error("Presente já resgatado ou indisponível.");
      const result = await applyGiftReward(tx, player.id, gift);
      if (result.autoSold) autoSold = result.autoSold;
      rewards = result.rewards;
      await tx.auditLog.create({
        data: {
          actorUserId: user.id,
          entityType: "playerGift",
          entityId: giftId,
          action: "player_gift.claimed",
          before: { status: gift.status },
          after: { status: GiftStatus.CLAIMED }
        }
      });
      await recordPlayerActivity(tx, {
        playerId: player.id,
        actorUserId: user.id,
        category: "GIFT",
        action: "GIFT_CLAIMED",
        summary: `Presente resgatado: ${gift.title}`,
        source: gift.type,
        entityType: "playerGift",
        entityId: giftId,
        amount: 1,
        unit: "GIFT",
        before: { status: gift.status },
        after: { status: GiftStatus.CLAIMED, claimedAt: now.toISOString() },
        metadata: gift.payload === null ? undefined : gift.payload as Prisma.InputJsonValue,
      });
    });

    revalidateGiftTargets(user.id, player.id);
    return { success: true, autoSold, rewards };
  } catch (err) {
    console.error("[claimGift] Erro ao resgatar presente:", err);
    return { error: err instanceof Error ? err.message : "Erro ao resgatar presente. Tente novamente." };
  }
}

export async function claimAllGifts(input: z.infer<typeof claimAllGiftsSchema>) {
  try {
    const user = await getSessionUser();
    if (!user) return { error: "Nao autenticado" };

    const player = await prisma.player.findUnique({
      where: { userId: user.id },
      select: { id: true }
    });
    if (!player) return { error: "Jogador nao encontrado" };

    const { playerId, deferRefresh } = claimAllGiftsSchema.parse(input);
    if (playerId !== player.id) return { error: "Sem permissao" };

    const gifts = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM public.player_gifts
      WHERE "playerId" = ${player.id} AND status = 'UNCLAIMED' AND ${NOT_ANIMATED_GIFT}
      ORDER BY "createdAt" ASC
      LIMIT ${GIFT_CLAIM_BATCH_SIZE}
    `;

    if (gifts.length === 0) {
      return { success: true, claimed: 0, remaining: 0, failed: 0 };
    }

    const now = new Date();
    const claimedIds: string[] = [];
    const autoSolds: { itemName: string; coins: number }[] = [];
    let failed = 0;
    const startedAt = Date.now();

    // Processa cada presente individualmente para que um erro não bloqueie todos os outros
    for (const gift of gifts) {
      if (Date.now() - startedAt > 8000) break;
      try {
        let autoSold: { itemName: string; coins: number } | undefined;
        const wasClaimed = await prisma.$transaction(async (tx) => {
          // Claim and read the authoritative reward in one round trip. Concurrent
          // attempts return no row; reward failures roll this update back too.
          const [current] = await tx.$queryRaw<ClaimableGift[]>`
            UPDATE public.player_gifts
            SET status = 'CLAIMED', "claimedAt" = ${now}
            WHERE id = ${gift.id} AND "playerId" = ${player.id} AND status = 'UNCLAIMED' AND ${NOT_ANIMATED_GIFT}
            RETURNING id, type::text AS type, title, payload
          `;
          if (!current) return false;
          const result = await applyGiftReward(tx, player.id, current);
          autoSold = result.autoSold;
          await tx.auditLog.create({
            data: {
              actorUserId: user.id,
              entityType: "playerGift",
              entityId: current.id,
              action: "player_gift.claimed",
              before: { status: GiftStatus.UNCLAIMED },
              after: { status: GiftStatus.CLAIMED },
            }
          });
          await recordPlayerActivity(tx, {
            playerId: player.id,
            actorUserId: user.id,
            category: "GIFT",
            action: "GIFT_CLAIMED",
            summary: `Presente resgatado: ${current.title}`,
            source: current.type,
            entityType: "playerGift",
            entityId: current.id,
            amount: 1,
            unit: "GIFT",
            before: { status: GiftStatus.UNCLAIMED },
            after: { status: GiftStatus.CLAIMED, claimedAt: now.toISOString() },
            metadata: current.payload === null ? undefined : current.payload as Prisma.InputJsonValue,
          });
          return true;
        });
        if (wasClaimed) {
          claimedIds.push(gift.id);
          if (autoSold) autoSolds.push(autoSold);
        }
      } catch (err) {
        // Loga o erro mas continua com os demais presentes
        console.error(`[claimAllGifts] Erro ao resgatar presente ${gift.id}:`, err);
        failed += 1;
      }
    }

    const remaining = await countBulkClaimableGifts(player.id);
    if (!deferRefresh || remaining === 0) revalidateGiftTargets(user.id, player.id);
    else {
      revalidateTag(`nav-${user.id}`);
      revalidateTag(`player-mascots-${player.id}`);
    }
    console.info("[gift-claim-batch]", { durationMs: Date.now() - startedAt, claimed: claimedIds.length, failed, remaining });
    return {
      success: true,
      claimed: claimedIds.length,
      remaining,
      failed,
      autoSolds: autoSolds.length > 0 ? autoSolds : undefined,
    };
  } catch (err) {
    console.error("[claimAllGifts] Erro geral:", err);
    return { error: err instanceof Error ? err.message : "Erro ao resgatar presentes." };
  }
}
