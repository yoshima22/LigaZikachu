"use server";

import { isUpdate1209Live } from "@/lib/update-2026-12-09";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { ZikaCoinTxType } from "@prisma/client";
import { creditCoins, getOrCreateWallet } from "@/lib/zikacoins";
import { onStickerPackOpened, onGiftSent } from "@/lib/achievement-events";
import { sendNotificationToUser } from "@/lib/notifications";
import { pickRarity, pickCardFromPool, DUPLICATE_COINS, DUPLICATE_COIN_REFUND_LIMIT, GENERATION_RANGES } from "@/lib/sticker-pack";
import { trackGachaObjective } from "@/lib/gacha";

export type PackOpenResult = {
  cards: {
    nationalId: number;
    displayName: string;
    imageUrl: string | null;
    rarity: string;
    isDuplicate: boolean;
    coinsEarned: number;
  }[];
  totalCoinsEarned: number;
  error?: string;
};

export async function openStickerPack(packId: string): Promise<PackOpenResult> {
  const EMPTY: PackOpenResult = { cards: [], totalCoinsEarned: 0 };

  try {
    const actor = await getSessionUser();
    if (!actor) return { ...EMPTY, error: "Não autenticado." };

    const player = await getSessionPlayer(actor.id);
    if (!player) return { ...EMPTY, error: "Jogador não encontrado." };

    const pack = await prisma.stickerPack.findUnique({ where: { id: packId } });
    if (!pack || !pack.active) return { ...EMPTY, error: "Pacote não encontrado." };

    const wallet = await getOrCreateWallet(player.id);
    if (wallet.balance < pack.price)
      return { ...EMPTY, error: `Saldo insuficiente. Você tem ${wallet.balance} ZC, o pacote custa ${pack.price} ZC.` };

    // Buscar pool de Pokémon disponíveis
    const genFilter = pack.generation ? GENERATION_RANGES[pack.generation] : null;
    const allCards = await prisma.pokemonCard.findMany({
      where: {
        active: true,
        ...(genFilter ? { nationalId: { gte: genFilter[0], lte: genFilter[1] } } : {})
      },
      select: { id: true, nationalId: true, displayName: true, imageUrl: true, rarity: true, generation: true }
    });

    if (allCards.length === 0)
      return { ...EMPTY, error: "Nenhuma figurinha disponível neste pacote. Peça ao admin para importar Pokémon." };

    // Agrupar pool por raridade
    const byRarity = new Map<string, typeof allCards>();
    for (const card of allCards) {
      const list = byRarity.get(card.rarity) ?? [];
      list.push(card);
      byRarity.set(card.rarity, list);
    }

    // Já possui o jogador
    const owned = await prisma.playerSticker.findMany({
      where: { playerId: player.id },
      select: { cardId: true, quantity: true }
    });
    const ownedMap = new Map(owned.map((o) => [o.cardId, o.quantity]));
    const ownedBefore = new Set(ownedMap.keys());

    const drawn: typeof allCards[number][] = [];
    const drawnIds = new Set<string>();
    for (let i = 0; i < pack.cardCount; i++) {
      const rarity = pickRarity(pack.rarityBoost);
      const pool = byRarity.get(rarity) ?? byRarity.get("COMMON") ?? allCards;
      // Anti-repetição: evita a mesma figurinha duas vezes no mesmo pacote
      const card = pickCardFromPool(pool, drawnIds);
      if (card) { drawn.push(card); drawnIds.add(card.id); }
    }

    let totalCoinsEarned = 0;
    const resultCards: PackOpenResult["cards"] = [];

    await prisma.$transaction(async (tx) => {
      // Debitar coins pelo pacote
      await creditCoins(tx, {
        playerId: player.id,
        type: ZikaCoinTxType.STICKER_PACK_PURCHASE,
        amount: -pack.price,
        description: `Pacote: ${pack.name}`
      });

      for (const card of drawn) {
        const alreadyHas = ownedMap.has(card.id);
        const isDuplicate = alreadyHas;
        const currentQuantity = ownedMap.get(card.id) ?? 0;
        const paidDuplicateCount = Math.max(0, currentQuantity - 1);
        const canConvertDuplicate = isDuplicate && paidDuplicateCount < DUPLICATE_COIN_REFUND_LIMIT;
        const coinsEarned = canConvertDuplicate ? DUPLICATE_COINS[card.rarity as keyof typeof DUPLICATE_COINS] ?? 5 : 0;

        if (alreadyHas) {
          await tx.playerSticker.update({
            where: { playerId_cardId: { playerId: player.id, cardId: card.id } },
            data: { quantity: { increment: 1 } }
          });
          if (coinsEarned > 0) {
            await creditCoins(tx, {
              playerId: player.id,
              type: ZikaCoinTxType.DUPLICATE_STICKER_CONVERSION,
              amount: coinsEarned,
              description: `Duplicata: ${card.displayName}`
            });
            totalCoinsEarned += coinsEarned;
          }
          ownedMap.set(card.id, currentQuantity + 1);
        } else {
          await tx.playerSticker.create({
            data: { playerId: player.id, cardId: card.id, quantity: 1 }
          });
          ownedMap.set(card.id, 1);
        }

        resultCards.push({
          nationalId: card.nationalId,
          displayName: card.displayName,
          imageUrl: card.imageUrl,
          rarity: card.rarity,
          isDuplicate,
          coinsEarned
        });
      }
    });

    revalidatePath("/album");
    revalidatePath("/carteira");
    void trackGachaObjective(player.id, "ALBUM_PACOTES_COMPRADOS", 1, { albumGeneration: pack.generation ?? null });
    // Só dispara no pacote que preenche a última figurinha de uma geração.
    const completedGenerations = new Set(drawn.map((card) => card.generation).filter((generation) => {
      const generationCards = allCards.filter((card) => card.generation === generation);
      return generationCards.length > 0
        && generationCards.every((card) => ownedMap.has(card.id))
        && drawn.some((card) => card.generation === generation && !ownedBefore.has(card.id));
    }));
    for (const generation of completedGenerations) void trackGachaObjective(player.id, "ALBUM_COMPLETO", 1, { albumGeneration: generation });
    void onStickerPackOpened(player.id).catch(() => {});
    return { cards: resultCards, totalCoinsEarned };
  } catch (err) {
    return { ...EMPTY, error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

const MAX_FAVORITES = 6;

export async function toggleFavoriteSticker(cardId: string): Promise<{ error?: string }> {
  try {
    const actor = await getSessionUser();
    if (!actor) return { error: "Não autenticado." };
    const player = await getSessionPlayer(actor.id);
    if (!player) return { error: "Jogador não encontrado." };

    const sticker = await prisma.playerSticker.findUnique({
      where: { playerId_cardId: { playerId: player.id, cardId } }
    });
    if (!sticker) return { error: "Você não possui esta figurinha." };

    if (!sticker.isFavorite) {
      const favCount = await prisma.playerSticker.count({
        where: { playerId: player.id, isFavorite: true }
      });
      if (favCount >= MAX_FAVORITES)
        return { error: `Você já tem ${MAX_FAVORITES} favoritos. Remova um antes de adicionar outro.` };
    }

    await prisma.playerSticker.update({
      where: { playerId_cardId: { playerId: player.id, cardId } },
      data: { isFavorite: !sticker.isFavorite }
    });

    revalidatePath("/album");
    revalidatePath("/perfil");
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

// ── Enviar figurinha duplicada para outro jogador ──────────────────────────────

/** Máximo de figurinhas que um jogador pode enviar a outros por mês (a partir de 09/12/2026). */
const STICKER_GIFT_MONTHLY_LIMIT = 10;

export async function sendStickerGift(cardId: string, targetPlayerId: string): Promise<{ error?: string }> {
  try {
    const actor = await getSessionUser();
    if (!actor) return { error: "Não autenticado." };
    const player = await getSessionPlayer(actor.id);
    if (!player) return { error: "Jogador não encontrado." };
    if (player.id === targetPlayerId) return { error: "Você não pode enviar para si mesmo." };

    const sticker = await prisma.playerSticker.findUnique({
      where: { playerId_cardId: { playerId: player.id, cardId } },
      include: { card: { select: { displayName: true, rarity: true } } }
    });
    if (!sticker) return { error: "Você não possui esta figurinha." };
    if (sticker.quantity < 2) return { error: "Você precisa ter pelo menos 2 cópias para enviar uma." };

    const targetPlayer = await prisma.player.findUnique({
      where: { id: targetPlayerId },
      select: { id: true, displayName: true }
    });
    if (!targetPlayer) return { error: "Jogador destino não encontrado." };

    const limited = isUpdate1209Live();
    const brtNow = new Date(Date.now() - 3 * 3_600_000);
    const monthStart = new Date(Date.UTC(brtNow.getUTCFullYear(), brtNow.getUTCMonth(), 1, 3)); // 00:00 BRT do dia 1
    const blocked = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"sticker-gift:" + player.id}))`;
      if (limited) {
        const sent = await tx.playerGift.count({ where: { type: "STICKER", createdAt: { gte: monthStart }, payload: { path: ["senderId"], equals: player.id } } });
        if (sent >= STICKER_GIFT_MONTHLY_LIMIT) return true;
      }
      // Decrementar quantidade do remetente (só se ainda sobrar uma cópia)
      const dec = await tx.playerSticker.updateMany({ where: { playerId: player.id, cardId, quantity: { gte: 2 } }, data: { quantity: { decrement: 1 } } });
      if (dec.count === 0) throw new Error("Você precisa ter pelo menos 2 cópias para enviar uma.");
      // Criar presente na caixa do destinatário
      await tx.playerGift.create({
        data: {
          playerId: targetPlayerId,
          type: "STICKER",
          title: `Figurinha: ${sticker.card.displayName}`,
          description: `${player.displayName} te enviou uma figurinha duplicada!`,
          payload: { cardId, cardName: sticker.card.displayName, rarity: sticker.card.rarity, senderId: player.id, senderName: player.displayName }
        }
      });
      return false;
    });
    if (blocked) return { error: `Limite de ${STICKER_GIFT_MONTHLY_LIMIT} figurinhas enviadas por mês atingido. Ele zera no dia 1.` };

    // Notificar destinatário
    // Em segundo plano (after): a resposta não espera a consulta nem o envio do push.
    const senderName = player.displayName;
    const cardName = sticker.card.displayName;
    after(async () => {
      const targetUser = await prisma.player.findUnique({ where: { id: targetPlayerId }, select: { userId: true } });
      if (!targetUser) return;
      await sendNotificationToUser(targetUser.userId, {
        title: "🎴 Figurinha recebida!",
        body: `${senderName} te enviou ${cardName}. Verifique sua Caixa de Presentes!`,
        url: "/caixa-de-presentes",
        category: "OUTROS"
      });
    });

    revalidatePath("/album");
    void onGiftSent(player.id).catch(() => {});
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}
