import { EggType, FoodType, Prisma, ZikaCoinTxType, type ShopItemType } from "@prisma/client";
import { creditCoins } from "@/lib/zikacoins";
import { getJohtoPrize, JOHTO_BOXES, JOHTO_PLACEMENTS, type JohtoPlacement, type JohtoReward } from "@/lib/johto-reward-boxes";

/** Jogadores deste torneio que JÁ receberam a premiação de Johto (fonte da verdade da entrega). */
export async function playersWithJohtoPrize(db: Prisma.TransactionClient, tournamentId: string): Promise<Set<string>> {
  const rows = await db.$queryRaw<{ playerId: string }[]>`
    SELECT DISTINCT "playerId" FROM public.player_gifts
    WHERE payload->>'rewardKind' = 'JOHTO_PRIZE' AND payload->>'tournamentId' = ${tournamentId}`;
  return new Set(rows.map((r) => r.playerId));
}

/** Cria os presentes de Johto de um jogador: prêmios fixos (1 clique) + 1 caixa por item da lista. */
export async function createJohtoPrizeGifts(tx: Prisma.TransactionClient, input: { tournamentId: string; playerId: string; stage: string; resultLabel: string | null; placement: JohtoPlacement }) {
  const scenario = JOHTO_PLACEMENTS.find((p) => p.id === input.placement)!;
  const prize = getJohtoPrize(input.placement);
  const base = { tournamentId: input.tournamentId, stage: input.stage, resultLabel: input.resultLabel, placement: input.placement };
  await tx.playerGift.create({
    data: {
      playerId: input.playerId, type: "CUSTOM", title: `Premiação Johto — ${scenario.label}`, description: scenario.message,
      payload: { ...base, rewardKind: "JOHTO_PRIZE" } as Prisma.InputJsonValue,
    },
  });
  await tx.playerGift.createMany({
    data: prize.boxes.map((tier, index) => ({
      playerId: input.playerId, type: "CUSTOM" as const, title: JOHTO_BOXES[tier].name,
      description: index === 0 ? "Presente para todos os jogadores de Johto." : scenario.message,
      payload: { ...base, rewardKind: "JOHTO_BOX", tier, boxIndex: index } as Prisma.InputJsonValue,
    })),
  });
}

const EGG_BY_ID: Record<string, EggType> = { "rare-egg": EggType.RARE, "event-egg": EggType.EVENT, "special-egg": EggType.SPECIAL, "lab-egg": EggType.LAB };
const FEATHER_TIER_BY_ID: Record<string, string> = { "rare-feather": "RARE", "special-feather": "SPECIAL", "lab-feather": "LAB" };
const ITEM_TYPE_BY_ID: Record<string, ShopItemType> = { loot: "ZIKALOOT_TICKET", vacation: "VACATION_TICKET", protein: "MASCOT_BUFF_STAT", luck: "MASCOT_BUFF_LUCK", exp: "MASCOT_BUFF_EXP" };

async function addShopItem(tx: Prisma.TransactionClient, playerId: string, where: Prisma.ShopItemWhereInput, quantity: number, label: string) {
  // active: true exclui variantes só de admin (ex.: Ticket da Torre, Pena Primordial).
  const item = await tx.shopItem.findFirst({ where: { ...where, active: true }, select: { id: true }, orderBy: { createdAt: "asc" } });
  if (!item) throw new Error(`Item "${label}" não encontrado na loja. O prêmio foi mantido na caixa.`);
  await tx.playerInventory.upsert({
    where: { playerId_itemId: { playerId, itemId: item.id } },
    update: { quantity: { increment: quantity } },
    create: { playerId, itemId: item.id, quantity, equipped: false, source: "EVENT_REWARD" },
  });
}

/**
 * Credita prêmios de Johto na conta. Qualquer item desconhecido ou ausente
 * aborta a transação inteira — o presente continua na caixa, nada é perdido.
 */
export async function grantJohtoRewards(tx: Prisma.TransactionClient, playerId: string, rewards: JohtoReward[], origin: string) {
  for (const r of rewards) {
    const quantity = Math.floor(r.quantity);
    if (!(quantity > 0)) continue;
    if (r.id === "coins") {
      await creditCoins(tx, { playerId, type: ZikaCoinTxType.ACHIEVEMENT_REWARD, amount: quantity, description: origin });
    } else if (r.id === "food" || r.id === "sweet") {
      const type = r.id === "food" ? FoodType.FOOD : FoodType.SWEET;
      await tx.mascotFoodItem.upsert({
        where: { playerId_type: { playerId, type } },
        update: { quantity: { increment: quantity } },
        create: { playerId, type, quantity },
      });
    } else if (EGG_BY_ID[r.id]) {
      await tx.mascotEgg.createMany({
        data: Array.from({ length: quantity }, () => ({ playerId, type: EGG_BY_ID[r.id], origin, hatchRarityBonusPct: r.boostPercent ?? 0 })),
      });
    } else if (FEATHER_TIER_BY_ID[r.id]) {
      await addShopItem(tx, playerId, { type: "RAINBOW_FEATHER", metadata: { path: ["eggTier"], equals: FEATHER_TIER_BY_ID[r.id] } }, quantity, r.label);
    } else if (ITEM_TYPE_BY_ID[r.id]) {
      await addShopItem(tx, playerId, { type: ITEM_TYPE_BY_ID[r.id] }, quantity, r.label);
    } else {
      throw new Error(`Prêmio desconhecido (${r.id}). O prêmio foi mantido na caixa.`);
    }
  }
}
