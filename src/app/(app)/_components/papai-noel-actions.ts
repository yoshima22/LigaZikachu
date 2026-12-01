"use server";

import { FoodType, type EggType } from "@prisma/client";
import { getSessionUser } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { creditCoins } from "@/lib/zikacoins";
import { recordPlayerActivity } from "@/lib/player-activity";
import { applySantaOverrides, getSantaSetting, isSantaActive, nextSantaAt, rollSantaPrize, santaSlotExpiresAt, santaSlotPhase, SANTA_LATE_AFTER_MIN, ALL_SANTA_PRIZES, type SantaRarity } from "@/lib/papai-noel";
import { readConfig } from "@/lib/amigo-oculto/core";
import type { Prisma } from "@prisma/client";
import { ZikaCoinTxType } from "@prisma/client";

async function sessionPlayerId() {
  const user = await getSessionUser();
  if (!user) return null;
  const p = await prisma.player.findUnique({ where: { userId: user.id }, select: { id: true } });
  return p?.id ?? null;
}

type Tx = Prisma.TransactionClient | typeof prisma;

/**
 * Passagem do jogador: `nextAvailableAt` = início. Sem registro, a primeira começa agora. Passou da janela
 * (15 min normal + 10 atrasado) sem resgate = ele foi embora: reagenda a partir do fim da janela (nunca acumula).
 */
async function resolveSlot(db: Tx, playerId: string, now: Date) {
  const row = await db.santaClaim.findUnique({ where: { playerId }, select: { nextAvailableAt: true } });
  if (!row) {
    await db.santaClaim.upsert({ where: { playerId }, create: { playerId, lastClaimAt: now, nextAvailableAt: now, totalClaims: 0 }, update: {} });
    return { slotAt: now, phase: santaSlotPhase(now, now) };
  }
  let slotAt = row.nextAvailableAt;
  if (santaSlotPhase(slotAt, now) === "expired") {
    for (let i = 0; i < 300 && santaSlotPhase(slotAt, now) === "expired"; i++) slotAt = nextSantaAt(santaSlotExpiresAt(slotAt));
    if (santaSlotPhase(slotAt, now) === "expired") slotAt = nextSantaAt(now);
    await db.santaClaim.updateMany({ where: { playerId, nextAvailableAt: row.nextAvailableAt }, data: { nextAvailableAt: slotAt } });
  }
  return { slotAt, phase: santaSlotPhase(slotAt, now) };
}

export type SantaStatus = { available: boolean; nextAt: string | null; expiresAt: string | null; /** a partir daqui a passagem está "atrasada" */ lateAt: string | null };

/** O cliente só chama quando seu cache local diz que pode haver passagem. */
export async function getSantaStatusAction(): Promise<SantaStatus> {
  const none = { available: false, nextAt: null, expiresAt: null, lateAt: null };
  if (!(await isSantaActive())) return none;
  const playerId = await sessionPlayerId();
  if (!playerId) return none;
  const { slotAt, phase } = await resolveSlot(prisma, playerId, new Date());
  if (phase === "normal" || phase === "late") return { available: true, nextAt: null, expiresAt: santaSlotExpiresAt(slotAt).toISOString(), lateAt: new Date(slotAt.getTime() + SANTA_LATE_AFTER_MIN * 60_000).toISOString() };
  return { available: false, nextAt: slotAt.toISOString(), expiresAt: null, lateAt: null };
}

export type SantaClaimResult =
  | { ok: true; label: string; emoji: string; rarity: SantaRarity; /** perdeu o horário */ missed: boolean; /** veio da tabela de presentes especiais */ bonus: boolean; nextAt: string }
  | { ok: false; error: string; nextAt?: string };

/** Resgate: servidor decide disponibilidade e prêmio; lock por jogador torna cliques duplos/abas idempotentes. */
export async function claimSantaGiftAction(): Promise<SantaClaimResult> {
  try {
    if (!(await isSantaActive())) return { ok: false, error: "O Papai Noel não está passando agora." };
    const playerId = await sessionPlayerId();
    if (!playerId) return { ok: false, error: "Faça login para receber o presente." };

    return await prisma.$transaction(async (tx): Promise<SantaClaimResult> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"santa:" + playerId}))`;
      const now = new Date();
      const { slotAt, phase } = await resolveSlot(tx, playerId, now);
      if (phase === "waiting") return { ok: false, error: "Este presente já foi resgatado (talvez em outro dispositivo ou aba).", nextAt: slotAt.toISOString() };
      if (phase === "expired") return { ok: false, error: "O Papai Noel já foi embora.", nextAt: slotAt.toISOString() };
      // Tira da roleta o que não dá para entregar (item sem cadastro na loja).
      const missed = phase === "late";
      const exclude = new Set<string>();
      {
        const names = [...new Set(ALL_SANTA_PRIZES.flatMap((p) => (p.kind === "ITEM" ? [p.item] : [])))];
        const have = new Set((await tx.shopItem.findMany({ where: { name: { in: names } }, select: { name: true } })).map((i) => i.name));
        for (const p of ALL_SANTA_PRIZES) if (p.kind === "ITEM" && !have.has(p.item)) exclude.add(p.id);
      }
      // Bengala soma no total da edição publicada que está contando bengalas; sem ela, sai da roleta.
      const edition = (await tx.secretSantaEdition.findMany({ where: { phase: "COLLECTING" }, select: { id: true, configJson: true }, orderBy: { createdAt: "desc" }, take: 10 }))
        .find((e) => readConfig(e.configJson).published);
      if (!edition) { exclude.add("bengala"); exclude.add("bengala-base"); }
      const cfg = await getSantaSetting(); // cache de 30 s: edições do admin valem em até 30 s
      const prize = rollSantaPrize({ late: missed, exclude, prizes: applySantaOverrides(cfg.prizes) });
      const nextAt = nextSantaAt(now);
      await tx.santaClaim.upsert({
        where: { playerId },
        create: { playerId, lastClaimAt: now, nextAvailableAt: nextAt, lastPrize: prize.id },
        update: { lastClaimAt: now, nextAvailableAt: nextAt, totalClaims: { increment: 1 }, lastPrize: prize.id },
      });
      const log = (category: "ITEM" | "EGG", unit: "ITEM" | "EGG", amount: number) => recordPlayerActivity(tx, {
        playerId, category, action: "SANTA_GIFT", summary: `Presente do Papai Noel: ${prize.label}`,
        source: "SANTA_EVENT", entityType: "santaClaim", entityId: playerId, amount, unit,
      });
      if (prize.kind === "ZC") {
        await creditCoins(tx, { playerId, type: ZikaCoinTxType.ADMIN_ADJUSTMENT, amount: prize.amount, description: "Presente do Papai Noel 🎅" });
      } else if (prize.kind === "FOOD") {
        await tx.mascotFoodItem.upsert({
          where: { playerId_type: { playerId, type: FoodType[prize.food] } },
          update: { quantity: { increment: prize.amount } },
          create: { playerId, type: FoodType[prize.food], quantity: prize.amount },
        });
        await log("ITEM", "ITEM", prize.amount);
      } else if (prize.kind === "ITEM") {
        const item = await tx.shopItem.findFirst({ where: { name: prize.item }, select: { id: true } });
        if (!item) throw new Error("Item do presente não encontrado: " + prize.item);
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId, itemId: item.id } },
          create: { playerId, itemId: item.id, quantity: prize.amount, source: "SANTA_EVENT" },
          update: { quantity: { increment: prize.amount } },
        });
        await log("ITEM", "ITEM", prize.amount);
      } else if (prize.kind === "EGG") {
        await tx.mascotEgg.createMany({ data: Array.from({ length: prize.amount }, () => ({ playerId, type: prize.egg as EggType, origin: "Presente do Papai Noel 🎅" })) });
        await log("EGG", "EGG", prize.amount);
      } else {
        const n = await tx.$executeRaw`UPDATE ss_editions SET "configJson" = jsonb_set("configJson", '{bonusCanes}', to_jsonb(COALESCE(("configJson"->>'bonusCanes')::int, 0) + 1)) WHERE id = ${edition!.id} AND phase = 'COLLECTING'`;
        if (n !== 1) throw new Error("Bengala indisponível");
        await log("ITEM", "ITEM", 1);
      }
      return { ok: true, label: prize.label, emoji: prize.emoji, rarity: prize.rarity, missed, bonus: !!prize.bonus, nextAt: nextAt.toISOString() };
    }, { timeout: 15000 });
  } catch (e) {
    console.error("[Santa] claim failed", e);
    return { ok: false, error: "Não foi possível pegar o presente agora. Tente de novo." };
  }
}
