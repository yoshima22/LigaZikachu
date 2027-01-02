"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/permissions";
import { isAdmin } from "@/lib/auth/permissions";
import { isBirthdayGiftEligible } from "@/lib/birthday";
import { BIRTHDAY_CHOICES, BIRTHDAY_KITS, getBirthdayKit, type BirthdayChoice, type BirthdayKit } from "@/lib/birthday-roulette";
import { creditCoins } from "@/lib/zikacoins";
import { MEGA_STONES } from "@/lib/mega-evolution";
import { filterAvailableTmItems } from "@/lib/ability-tm-shop";
import { ABILITY_TM_TYPE, readAbilityTmKey } from "@/lib/abilities/tm";
import { getAbilityInfo } from "@/lib/abilities";
import { TRAINING_MILESTONE_ITEMS } from "@/lib/training-catalog";
import type { Prisma, ShopItemType } from "@prisma/client";

function currentYearBRT() {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date()));
}

const CHOICE_TYPES: Record<BirthdayChoice, string[]> = {
  MEGA: MEGA_STONES.map((stone) => stone.type),
  TM: [ABILITY_TM_TYPE],
  MILESTONE: TRAINING_MILESTONE_ITEMS.map((item) => item.type),
};

export type BirthdayChoiceOption = { id: string; name: string; detail: string };

/** Itens ativos na loja que podem ser escolhidos em um kit com escolha. */
export async function getBirthdayChoiceOptionsAction(choice: BirthdayChoice): Promise<BirthdayChoiceOption[]> {
  if (!(await getSessionUser()) || !Object.hasOwn(CHOICE_TYPES, choice)) return [];
  const items = await filterAvailableTmItems(await prisma.shopItem.findMany({
    where: { type: { in: CHOICE_TYPES[choice] as ShopItemType[] }, active: true },
    select: { id: true, name: true, type: true, metadata: true },
    orderBy: { name: "asc" },
  }));
  return items.map((item) => {
    const abilityKey = choice === "TM" ? readAbilityTmKey(item.metadata) : null;
    const detail = abilityKey
      ? getAbilityInfo(abilityKey)?.effectName
      : MEGA_STONES.find((stone) => stone.type === item.type)?.compatiblePokemonName;
    return { id: item.id, name: item.name, detail: detail ?? "" };
  });
}

async function addItem(tx: Prisma.TransactionClient, playerId: string, itemId: string, qty: number) {
  await tx.playerInventory.upsert({
    where: { playerId_itemId: { playerId, itemId } },
    create: { playerId, itemId, quantity: qty, source: "BIRTHDAY" },
    update: { quantity: { increment: qty } },
  });
}

/** Entrega o kit inteiro. Item ausente na loja aborta a transação: o presente não se perde. */
async function grantKitContents(tx: Prisma.TransactionClient, playerId: string, kit: BirthdayKit, chosenItemId?: string) {
  for (const [type, qty] of kit.eggs ?? []) {
    await tx.mascotEgg.createMany({
      data: Array.from({ length: qty }, () => ({ playerId, type, origin: "Presente de Aniversário" })),
    });
  }
  for (const [name, qty] of kit.shop ?? []) {
    const item = await tx.shopItem.findFirst({ where: { name, active: true }, select: { id: true } });
    if (!item) throw new Error(`O item "${name}" não está disponível. Seu presente continua guardado; avise um admin.`);
    await addItem(tx, playerId, item.id, qty);
  }
  if (chosenItemId) await addItem(tx, playerId, chosenItemId, 1);
  if (kit.coins) {
    await creditCoins(tx, { playerId, type: "ADMIN_ADJUSTMENT", amount: kit.coins, description: "Presente de Aniversário 🎂" });
  }
  for (const [type, quantity] of [["FOOD", kit.food], ["SWEET", kit.sweet]] as const) {
    if (!quantity) continue;
    await tx.mascotFoodItem.upsert({
      where: { playerId_type: { playerId, type } },
      create: { playerId, type, quantity },
      update: { quantity: { increment: quantity } },
    });
  }
}

/**
 * Gira a roleta de aniversário: bloqueia o giro anual de forma atômica, sorteia
 * um kit no servidor (anti-trapaça) e concede. Se o kit tiver um item à escolha,
 * fica pendente até o jogador escolher.
 */
export async function spinBirthdayRouletteAction(): Promise<
  { ok: true; kitId: string; needsChoice: boolean } | { ok: false; error: string }
> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Não autenticado." };
  const player = await prisma.player.findUnique({
    where: { userId: user.id },
    select: {
      id: true,
      birthDate: true,
      birthdayGiftYear: true,
      birthdayGiftPendingKit: true,
      birthdayGiftReplayKit: true,
    },
  });
  if (!player) return { ok: false, error: "Jogador não encontrado." };

  // O premio ja foi concedido, mas a animacao ainda nao terminou. Reproduz o
  // mesmo resultado sem sortear ou entregar nada novamente.
  if (player.birthdayGiftReplayKit) {
    return {
      ok: true,
      kitId: player.birthdayGiftReplayKit,
      needsChoice: player.birthdayGiftPendingKit === player.birthdayGiftReplayKit,
    };
  }

  // Se já tem uma escolha pendente, re-mostra o passo da escolha.
  if (player.birthdayGiftPendingKit) {
    return { ok: true, kitId: player.birthdayGiftPendingKit, needsChoice: true };
  }
  if (!isBirthdayGiftEligible(player.birthDate, player.birthdayGiftYear)) {
    return { ok: false, error: "A roleta de aniversário não está disponível para você agora." };
  }

  const year = currentYearBRT();
  const kit = BIRTHDAY_KITS[Math.floor(Math.random() * BIRTHDAY_KITS.length)];
  const needsChoice = Boolean(kit.choice);

  try {
    // Claim + concessão numa única transação serializável (anti-corrida e
    // sem risco de marcar o ano sem entregar o presente).
    await prisma.$transaction(async (tx) => {
      const fresh = await tx.player.findUnique({
        where: { id: player.id },
        select: {
          birthDate: true,
          birthdayGiftYear: true,
          birthdayGiftPendingKit: true,
          birthdayGiftReplayKit: true,
        },
      });
      if (!fresh) throw new Error("Jogador não encontrado.");
      if (fresh.birthdayGiftPendingKit) throw new Error("PENDING");
      if ((fresh.birthdayGiftYear ?? 0) >= year || !isBirthdayGiftEligible(fresh.birthDate, fresh.birthdayGiftYear)) {
        throw new Error("Você já girou a roleta de aniversário deste ano.");
      }
      await tx.player.update({
        where: { id: player.id },
        data: {
          birthdayGiftYear: year,
          birthdayGiftPendingKit: needsChoice ? kit.id : null,
          birthdayGiftLastKit: kit.id,
          birthdayGiftReplayKit: kit.id,
        },
      });
      if (!needsChoice) await grantKitContents(tx, player.id, kit);
    }, { isolationLevel: "Serializable" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Não foi possível girar.";
    if (msg === "PENDING") return { ok: true, kitId: player.birthdayGiftPendingKit ?? kit.id, needsChoice: true };
    return { ok: false, error: msg };
  }

  revalidatePath("/");
  return { ok: true, kitId: kit.id, needsChoice };
}

/** Marca apenas a animacao como assistida. Nunca altera ou concede o premio. */
export async function acknowledgeBirthdayRouletteReplayAction(): Promise<{ ok: boolean }> {
  const user = await getSessionUser();
  if (!user) return { ok: false };
  await prisma.player.updateMany({
    where: { userId: user.id, birthdayGiftReplayKit: { not: null } },
    data: { birthdayGiftReplayKit: null },
  });
  revalidatePath("/");
  return { ok: true };
}

/** Finaliza um kit com item à escolha: entrega o item escolhido e o resto do kit. */
export async function chooseBirthdayItemAction(itemId: string): Promise<{ ok: boolean; error?: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Não autenticado." };
  const player = await prisma.player.findUnique({
    where: { userId: user.id },
    select: { id: true, birthdayGiftPendingKit: true },
  });
  if (!player) return { ok: false, error: "Jogador não encontrado." };
  const kit = player.birthdayGiftPendingKit ? getBirthdayKit(player.birthdayGiftPendingKit) : null;
  if (!kit?.choice) return { ok: false, error: "Nenhuma escolha de presente pendente." };
  const options = await getBirthdayChoiceOptionsAction(kit.choice);
  if (!options.some((option) => option.id === itemId)) return { ok: false, error: `${BIRTHDAY_CHOICES[kit.choice].item}: opção inválida.` };

  try {
    await prisma.$transaction(async (tx) => {
      // Só quem limpa o pendente entrega: dois cliques não duplicam o prêmio.
      const claimed = await tx.player.updateMany({
        where: { id: player.id, birthdayGiftPendingKit: kit.id },
        data: { birthdayGiftPendingKit: null },
      });
      if (claimed.count === 1) await grantKitContents(tx, player.id, kit, itemId);
    });
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Não foi possível entregar o presente." };
  }

  revalidatePath("/");
  return { ok: true };
}

/** DEBUG (admin): sorteia um kit apenas para ver a roleta, SEM conceder nada. */
export async function adminSimulateBirthdayRouletteAction(requestedKitId?: string): Promise<{ ok: boolean; kitId?: string; error?: string }> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: "Não autenticado." };
  if (!isAdmin(user.role)) return { ok: false, error: "Acesso restrito." };
  const kit = (requestedKitId ? getBirthdayKit(requestedKitId) : null)
    ?? BIRTHDAY_KITS[Math.floor(Math.random() * BIRTHDAY_KITS.length)];
  return { ok: true, kitId: kit.id };
}
