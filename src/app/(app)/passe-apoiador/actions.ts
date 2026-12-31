"use server";

import { getEconomySettings } from "@/lib/economy-settings";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSessionUser, requireAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import { creditCoins } from "@/lib/zikacoins";
import { changeLigaCash } from "@/lib/liga-cash-wallet";
import { ZikaCoinTxType } from "@prisma/client";
import { deactivateExpiredSupporterPasses } from "@/lib/supporter-pass";
import { expandDayReward, type DayReward } from "./schedule";
import { findActiveMegaStone, listActiveMegaStones } from "@/lib/redeem-codes";
import { PASS_SCHEDULE, PASS_SCHEDULE_DEFAULTS } from "./schedule";
import { selectRandomStone } from "@/lib/pass-random-stone";

const DEFAULT_PASS_DISPLAY = {
  title: "Pilar da Comunidade",
  description: "Passe Apoiador da Liga",
  flavorText: "Sem você, as luzes se apagariam.",
};

async function getPassDisplayConfig(passLabel?: string) {
  const label = passLabel?.trim() || "Passe Apoiador";
  try {
    const cfg = await prisma.passScheduleConfig.findUnique({
      where: { id: label === "Passe Apoiador" ? "singleton" : label },
      select: { displayTitle: true, description: true, flavorText: true },
    });
    return {
      title: cfg?.displayTitle?.trim() || (label === "Passe Apoiador" ? DEFAULT_PASS_DISPLAY.title : label),
      description: cfg?.description?.trim() || (label === "Passe Apoiador" ? DEFAULT_PASS_DISPLAY.description : label),
      flavorText: cfg?.flavorText?.trim() || (label === "Passe Apoiador" ? DEFAULT_PASS_DISPLAY.flavorText : "Uma recompensa especial da Liga Zikachu."),
    };
  } catch {
    return {
      title: label === "Passe Apoiador" ? DEFAULT_PASS_DISPLAY.title : label,
      description: label === "Passe Apoiador" ? DEFAULT_PASS_DISPLAY.description : label,
      flavorText: label === "Passe Apoiador" ? DEFAULT_PASS_DISPLAY.flavorText : "Uma recompensa especial da Liga Zikachu.",
    };
  }
}

// ── Calendário: leitura com fallback para o hardcoded ─────────────────────────
// scheduleKey = passLabel do passe (ex: "Passe Apoiador", "Passe Gold").
// Fallback chain: DB[key] → DB["singleton"] → hardcoded default → PASS_SCHEDULE

export async function getActiveSchedule(scheduleKey?: string): Promise<DayReward[]> {
  try {
    // Tenta buscar pelo key específico primeiro
    const ids = scheduleKey && scheduleKey !== "Passe Apoiador"
      ? [scheduleKey, "singleton"]
      : ["singleton"];
    for (const id of ids) {
      const cfg = await prisma.passScheduleConfig.findUnique({ where: { id } });
      if (cfg && Array.isArray(cfg.schedule) && (cfg.schedule as DayReward[]).length > 0)
        return cfg.schedule as DayReward[];
    }
  } catch { /* tabela ainda não existe — usa fallback */ }
  // Fallback para hardcoded por label, depois PASS_SCHEDULE
  if (scheduleKey && PASS_SCHEDULE_DEFAULTS[scheduleKey])
    return PASS_SCHEDULE_DEFAULTS[scheduleKey];
  return PASS_SCHEDULE;
}

export async function adminGetSchedule(
  scheduleKey?: string
): Promise<{ schedule: DayReward[]; isCustom: boolean; label: string; allowRetroactiveClaims: boolean; displayTitle: string; description: string; flavorText: string; isCurrentStorePass: boolean; isNextStorePass: boolean }> {
  await requireAdmin();
  const label = scheduleKey ?? "Passe Apoiador";
  const display = await getPassDisplayConfig(label);
  try {
    const cfg = await prisma.passScheduleConfig.findUnique({ where: { id: label === "Passe Apoiador" ? "singleton" : label } });
    if (cfg && Array.isArray(cfg.schedule) && (cfg.schedule as DayReward[]).length > 0)
      return {
        schedule: cfg.schedule as DayReward[],
        isCustom: true,
        label,
        allowRetroactiveClaims: cfg.allowRetroactiveClaims,
        displayTitle: cfg.displayTitle?.trim() || display.title,
        description: cfg.description?.trim() || display.description,
        flavorText: cfg.flavorText?.trim() || display.flavorText,
        isCurrentStorePass: cfg.isCurrentStorePass,
        isNextStorePass: cfg.isNextStorePass,
      };
  } catch { /* fallback */ }
  const fallback = PASS_SCHEDULE_DEFAULTS[label] ?? PASS_SCHEDULE;
  return { schedule: fallback, isCustom: false, label, allowRetroactiveClaims: false, displayTitle: display.title, description: display.description, flavorText: display.flavorText, isCurrentStorePass: false, isNextStorePass: false };
}

export async function adminSetPassStoreSlot(scheduleKey:string,slot:"CURRENT"|"NEXT",enabled:boolean){
  await requireAdmin();const id=scheduleKey==="Passe Apoiador"?"singleton":scheduleKey;
  const config=await prisma.passScheduleConfig.findUnique({where:{id},select:{id:true}});if(!config)return{error:"Salve este calendário antes de anunciá-lo na loja."};
  await prisma.$transaction(async tx=>{if(enabled)await tx.passScheduleConfig.updateMany({where:slot==="CURRENT"?{isCurrentStorePass:true}:{isNextStorePass:true},data:slot==="CURRENT"?{isCurrentStorePass:false}:{isNextStorePass:false}});await tx.passScheduleConfig.update({where:{id},data:slot==="CURRENT"?{isCurrentStorePass:enabled}:{isNextStorePass:enabled,storeActivatedAt:null,storeActivationAt:null}})});
  revalidatePath("/admin");revalidatePath("/mercado/ligacoins");return{ok:true};
}

export async function adminListScheduleLabels(): Promise<string[]> {
  await requireAdmin();
  try {
    const configs = await prisma.passScheduleConfig.findMany({ select: { id: true } });
    const dbLabels = configs.map(c => c.id === "singleton" ? "Passe Apoiador" : c.id);
    const allLabels = new Set([...Object.keys(PASS_SCHEDULE_DEFAULTS), ...dbLabels]);
    return [...allLabels];
  } catch { return Object.keys(PASS_SCHEDULE_DEFAULTS); }
}

export async function adminSaveSchedule(
  schedule: DayReward[],
  scheduleKey?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    const user = await getSessionUser();
    if (schedule.length < 1 || schedule.length > 365) {
      return { ok: false, error: "O calendário precisa ter entre 1 e 365 dias." };
    }
    if (schedule.some((reward, index) => reward.day !== index + 1)) {
      return { ok: false, error: "Os dias do calendário precisam ser sequenciais, começando no dia 1." };
    }
    // "Passe Apoiador" usa id="singleton" para compatibilidade com passes antigos
    const id = (!scheduleKey || scheduleKey === "Passe Apoiador") ? "singleton" : scheduleKey;
    const current = await prisma.passScheduleConfig.findUnique({
      where: { id },
      select: { allowRetroactiveClaims: true },
    });
    await prisma.passScheduleConfig.upsert({
      where: { id },
      create: { id, schedule: schedule as object[], allowRetroactiveClaims: current?.allowRetroactiveClaims ?? false, updatedBy: user?.id },
      update: { schedule: schedule as object[], updatedBy: user?.id },
    });
    revalidatePath("/passe-apoiador");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro ao salvar." };
  }
}

export async function adminCreatePassSchedule(
  label: string,
  baseLabel = "Passe Apoiador"
): Promise<{ ok: boolean; label?: string; schedule?: DayReward[]; allowRetroactiveClaims?: boolean; error?: string }> {
  try {
    await requireAdmin();
    const user = await getSessionUser();
    const cleanLabel = label.trim().replace(/\s+/g, " ");
    if (cleanLabel.length < 3) return { ok: false, error: "Nome do passe muito curto." };
    if (cleanLabel.length > 40) return { ok: false, error: "Nome do passe muito longo." };
    if (cleanLabel.toLowerCase() === "custom") return { ok: false, error: "Escolha outro nome para o passe." };

    const id = cleanLabel === "Passe Apoiador" ? "singleton" : cleanLabel;
    const existing = await prisma.passScheduleConfig.findUnique({ where: { id }, select: { id: true } });
    if (existing || PASS_SCHEDULE_DEFAULTS[cleanLabel]) {
      return { ok: false, error: "Esse tipo de passe ja existe." };
    }

    const base = await adminGetSchedule(baseLabel);
    await prisma.passScheduleConfig.create({
      data: {
        id,
        schedule: base.schedule as object[],
        allowRetroactiveClaims: base.allowRetroactiveClaims,
        updatedBy: user?.id,
      },
    });

    revalidatePath("/admin");
    return {
      ok: true,
      label: cleanLabel,
      schedule: base.schedule,
      allowRetroactiveClaims: base.allowRetroactiveClaims,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro ao criar passe." };
  }
}

export async function adminResetSchedule(scheduleKey?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    const id = (!scheduleKey || scheduleKey === "Passe Apoiador") ? "singleton" : scheduleKey;
    await prisma.passScheduleConfig.deleteMany({ where: { id } });
    revalidatePath("/admin");
    revalidatePath("/passe-apoiador");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro ao resetar." };
  }
}

export async function adminDeletePassSchedule(
  scheduleKey: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    const label = scheduleKey.trim();
    if (!label || label === "Passe Apoiador") {
      return { ok: false, error: "O Passe Apoiador padrão não pode ser excluído." };
    }

    const activePasses = await prisma.supporterPass.count({
      where: { passLabel: label, active: true, expiresAt: { gt: new Date() } },
    });
    if (activePasses > 0) {
      return {
        ok: false,
        error: `Este passe ainda está ativo para ${activePasses} jogador(es). Revogue ou aguarde o encerramento antes de excluí-lo.`,
      };
    }

    const deleted = await prisma.passScheduleConfig.deleteMany({ where: { id: label } });
    if (deleted.count === 0) return { ok: false, error: "Tipo de passe não encontrado ou não removível." };

    revalidatePath("/admin");
    revalidatePath("/passe-apoiador");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro ao excluir passe." };
  }
}

// ── Utilitário: dias de calendário decorridos em BRT ─────────────────────────
// Conta quantos dias do calendário (meia-noite BRT) separaram duas datas.
// Assim, "dia 2" libera na meia-noite seguinte à criação — não após 24h corridas.
function calendarDaysBRT(from: Date, to: Date): number {
  const TZ = "America/Sao_Paulo";
  // Formata como "YYYY-MM-DD" no fuso BRT e compara datas, sem depender de hora
  const toYMD = (d: Date) =>
    d.toLocaleDateString("sv-SE", { timeZone: TZ }); // sv-SE dá "YYYY-MM-DD"
  const fromStr = toYMD(from);
  const toStr   = toYMD(to);
  const msFrom  = new Date(fromStr).getTime();
  const msTo    = new Date(toStr).getTime();
  return Math.floor((msTo - msFrom) / 86400000);
}

// ── Status do passe do jogador logado ─────────────────────────────────────────

export type ActivePassSummary = {
  id: string;
  startsAt: Date;
  expiresAt: Date;
  passLabel: string;
  totalDays: number;
  daysRemaining: number;
  claimsCount: number;
};

export type PassStatus = {
  pass: {
    id: string;
    active: boolean;
    startsAt: Date;
    expiresAt: Date;
    daysElapsed: number;
    daysRemaining: number;
    totalDays: number;
    isExpired: boolean;
    allowRetroactiveClaims: boolean;
    passLabel: string;
    displayTitle: string;
    description: string;
    flavorText: string;
  } | null;
  claims: { dayNumber: number; claimedAt: Date }[];
  todayDay: number | null; // null = não tem passe ativo
  canClaimToday: boolean;
  isNewVip: boolean; // nunca teve passe antes (para celebração)
  /** Todos os passes ativos — para o seletor quando houver mais de um */
  allActivePasses: ActivePassSummary[];
  error?: string;
};

export async function getMyPassStatus(passId?: string): Promise<PassStatus> {
  const empty: PassStatus = { pass: null, claims: [], todayDay: null, canClaimToday: false, isNewVip: false, allActivePasses: [] };
  try {
    const user = await getSessionUser();
    if (!user) return empty;
    const player = await getSessionPlayer(user.id);
    if (!player) return empty;

    const now = new Date();
    await deactivateExpiredSupporterPasses(now);

    // Lista de todos os passes ativos para o seletor
    const allActiveRaw = await prisma.supporterPass.findMany({
      where: { playerId: player.id, active: true, expiresAt: { gt: now } },
      select: {
        id: true,
        startsAt: true,
        expiresAt: true,
        passLabel: true,
        claims: { select: { rewardType: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    const allActivePasses: ActivePassSummary[] = await Promise.all(allActiveRaw.map(async p => ({
      id: p.id,
      startsAt: p.startsAt,
      expiresAt: p.expiresAt,
      passLabel: p.passLabel ?? "Passe Apoiador",
      totalDays: (await getActiveSchedule(p.passLabel ?? undefined)).length,
      daysRemaining: Math.max(0, Math.ceil((p.expiresAt.getTime() - now.getTime()) / 86400000)),
      claimsCount: p.claims.filter((claim) => claim.rewardType !== "DEBUG_SKIP").length,
    })));

    // Seleciona o passe: pelo ID se fornecido, senão o mais recente ativo
    const pass = passId
      ? await prisma.supporterPass.findFirst({
          where: { id: passId, playerId: player.id, active: true, expiresAt: { gt: now } },
          include: { claims: { select: { dayNumber: true, claimedAt: true }, orderBy: { dayNumber: "asc" } } },
        })
      : await prisma.supporterPass.findFirst({
          where: { playerId: player.id, active: true, expiresAt: { gt: now } },
          include: { claims: { select: { dayNumber: true, claimedAt: true }, orderBy: { dayNumber: "asc" } } },
          orderBy: { createdAt: "desc" },
        });

    if (!pass) {
      const hadPass = await prisma.supporterPass.count({ where: { playerId: player.id } });
      return { ...empty, allActivePasses, isNewVip: hadPass === 0 };
    }

    const isExpired = now > pass.expiresAt || !pass.active;
    // Usa dias de calendário em BRT para que o dia 2 libere na meia-noite seguinte,
    // independente do horário em que o passe foi criado.
    const daysElapsed = calendarDaysBRT(pass.startsAt, now);
    const daysRemaining = Math.max(0, Math.ceil((pass.expiresAt.getTime() - now.getTime()) / 86400000));
    const totalDays = (await getActiveSchedule(pass.passLabel ?? undefined)).length;
    const todayDay = Math.min(totalDays, daysElapsed + 1);
    const alreadyClaimed = pass.claims.some(c => c.dayNumber === todayDay);
    const canClaimToday = !isExpired && !alreadyClaimed && todayDay >= 1 && todayDay <= totalDays;
    const display = await getPassDisplayConfig(pass.passLabel);

    return {
      pass: {
        id: pass.id,
        active: pass.active,
        startsAt: pass.startsAt,
        expiresAt: pass.expiresAt,
        daysElapsed,
        daysRemaining,
        totalDays,
        isExpired,
        allowRetroactiveClaims: pass.allowRetroactiveClaims,
        passLabel: pass.passLabel,
        displayTitle: display.title,
        description: display.description,
        flavorText: display.flavorText,
      },
      claims: pass.claims,
      todayDay: isExpired ? null : todayDay,
      canClaimToday,
      isNewVip: false,
      allActivePasses,
    };
  } catch (err) {
    return { ...empty, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Resgatar recompensa do dia ────────────────────────────────────────────────

export type ClaimResult = {
  ok: boolean;
  reward?: DayReward;
  stickerResult?: {
    cards: { nationalId: number; displayName: string; imageUrl: string | null; rarity: string; isDuplicate: boolean; coinsEarned: number }[];
    totalCoinsEarned: number;
  };
  error?: string;
  /** O dia tem "pedra à escolha": o cliente deve reenviar o resgate com stoneItemId. */
  needsStoneChoice?: boolean;
  stoneOptions?: { id: string; name: string; imageUrl: string | null }[];
  randomStone?: { id: string; name: string; imageUrl: string | null };
};

export async function claimPassDay(passId: string, dayNumber: number, stoneItemId?: string): Promise<ClaimResult> {
  try {
    const user = await getSessionUser();
    if (!user) return { ok: false, error: "Não autenticado." };
    const player = await getSessionPlayer(user.id);
    if (!player) return { ok: false, error: "Jogador não encontrado." };

    // Validações de segurança
    const pass = await prisma.supporterPass.findUnique({
      where: { id: passId },
      include: { claims: { where: { dayNumber }, select: { id: true } } },
    });
    if (!pass || pass.playerId !== player.id) return { ok: false, error: "Passe não encontrado." };
    if (!pass.active || new Date() > pass.expiresAt) return { ok: false, error: "Passe expirado." };
    if (pass.claims.length > 0) return { ok: false, error: "Dia já resgatado." };

    // Verificar que o dia já chegou (calendário BRT, não 24h corridas)
    const activeSchedule = await getActiveSchedule(pass.passLabel ?? undefined);
    const passTotalDays = activeSchedule.length;
    const currentDay = Math.min(passTotalDays, calendarDaysBRT(pass.startsAt, new Date()) + 1);
    if (dayNumber > currentDay) return { ok: false, error: "Esse dia ainda não chegou." };
    if (dayNumber < currentDay && !pass.allowRetroactiveClaims) return { ok: false, error: "Esse dia já passou e este passe não permite resgate retroativo." };
    if (dayNumber < 1 || dayNumber > passTotalDays) return { ok: false, error: "Dia inválido para este passe." };

    const reward = activeSchedule.find(r => r.day === dayNumber);
    if (!reward) return { ok: false, error: "Recompensa não configurada." };
    const rewardItems = expandDayReward(reward);
    if (rewardItems.length === 0) return { ok: false, error: "Este dia não possui recompensas configuradas." };

    // Pedra à escolha: só vale entre as pedras ligadas (ativas) na ZikaShop.
    const stoneQty = rewardItems
      .filter((item) => item.type === "STONE_CHOICE")
      .reduce((total, item) => total + Math.max(1, Math.min(10, Math.floor(item.quantity ?? 1))), 0);
    let chosenStoneId: string | null = null;
    if (stoneQty > 0) {
      chosenStoneId = stoneItemId ? (await findActiveMegaStone(prisma, stoneItemId))?.id ?? null : null;
      if (!chosenStoneId) {
        const options = await listActiveMegaStones(prisma);
        if (options.length === 0) return { ok: false, error: "Nenhuma pedra de evolução está disponível no momento." };
        return {
          ok: false,
          error: "Escolha a pedra de evolução que deseja receber.",
          needsStoneChoice: true,
          stoneOptions: options.map(({ id, name, imageUrl }) => ({ id, name, imageUrl })),
        };
      }
    }

    let stickerResult: ClaimResult["stickerResult"] | undefined;
    let randomStone: ClaimResult["randomStone"];

    await prisma.$transaction(async (tx) => {
      // 1. Registrar claim
      await tx.supporterPassClaim.create({
        data: { passId, playerId: player.id, dayNumber, rewardType: reward.type, rewardPayload: reward as object },
      });

      if (rewardItems.some(item => item.type === "STONE_RANDOM")) {
        const stones = await listActiveMegaStones(tx);
        randomStone = selectRandomStone(stones);
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId: player.id, itemId: randomStone.id } },
          update: { quantity: { increment: 1 } },
          create: { playerId: player.id, itemId: randomStone.id, quantity: 1, source: "VIP_PASS" },
        });
      }

      // 2. ZikaCoins (soma entradas repetidas)
      const coins = rewardItems
        .filter((item) => item.type === "COINS")
        .reduce((total, item) => total + Math.max(0, Math.floor(item.coins ?? 0)), 0);
      if (coins > 0) {
        await creditCoins(tx, {
          playerId: player.id,
          type: ZikaCoinTxType.VIP_PASS_REWARD,
          amount: coins,
          description: `Passe Apoiador — Dia ${dayNumber}`,
        });
      }

      // 2b. LigaCash do Passe (soma slots LIGA_CASH). Respeita allowLcPassRewards.
      const passLigaCash = rewardItems
        .filter((item) => item.type === "LIGA_CASH")
        .reduce((total, item) => total + Math.max(0, Math.floor(item.ligaCash ?? item.coins ?? 0)), 0);
      if (passLigaCash > 0) {
        const economy = await getEconomySettings(tx);
        if (economy.allowLcPassRewards) {
          await changeLigaCash(tx, {
            playerId: player.id,
            amount: passLigaCash,
            reason: "PASS_REWARD",
            referenceType: "SupporterPass",
            referenceId: passId,
            metadata: { day: dayNumber },
          });
        }
      }

      // 3. Ovos — cada slot mantem tipo e quantidade independentes.
      const eggs = rewardItems.flatMap((item) => item.type === "EGG"
        ? Array.from({ length: Math.max(1, Math.min(10, Math.floor(item.quantity ?? 1))) }, () => ({
            playerId: player.id,
            type: (item.eggType ?? "COMMON") as import("@prisma/client").EggType,
            origin: "VIP_PASS",
            hatchRarityBonusPct: Math.max(0, Math.min(100, Number(item.rarityBonusPct) || 0)),
          }))
        : []);
      if (eggs.length > 0) {
        await tx.mascotEgg.createMany({ data: eggs });
      }

      // 4. Comidas
      const foodQty = rewardItems
        .filter((item) => item.type === "FOOD")
        .reduce((total, item) => total + Math.max(1, Math.floor(item.quantity ?? 1)), 0);
      if (foodQty > 0) {
        await tx.mascotFoodItem.upsert({
          where: { playerId_type: { playerId: player.id, type: "FOOD" } },
          create: { playerId: player.id, type: "FOOD", quantity: foodQty },
          update: { quantity: { increment: foodQty } },
        });
      }

      // 5. Doces
      const sweetQty = rewardItems
        .filter((item) => item.type === "SWEET")
        .reduce((total, item) => total + Math.max(1, Math.floor(item.quantity ?? 1)), 0);
      if (sweetQty > 0) {
        await tx.mascotFoodItem.upsert({
          where: { playerId_type: { playerId: player.id, type: "SWEET" } },
          create: { playerId: player.id, type: "SWEET", quantity: sweetQty },
          update: { quantity: { increment: sweetQty } },
        });
      }

      // 5b. Doces raros
      const rareSweetQty = rewardItems
        .filter((item) => item.type === "RARE_SWEET")
        .reduce((total, item) => total + Math.max(1, Math.floor(item.quantity ?? 1)), 0);
      if (rareSweetQty > 0) {
        await tx.mascotFoodItem.upsert({
          where: { playerId_type: { playerId: player.id, type: "RARE_SWEET" } },
          create: { playerId: player.id, type: "RARE_SWEET", quantity: rareSweetQty },
          update: { quantity: { increment: rareSweetQty } },
        });
      }

      // 6. Itens da ZikaShop — permite repetir inclusive o mesmo item.
      for (const itemReward of rewardItems.filter((item) => item.type === "SHOP_ITEM" && item.shopItemName)) {
        const exactShopItem = await tx.shopItem.findFirst({ where: { name: { equals: itemReward.shopItemName!, mode: "insensitive" }, inventoryEnabled: true }, orderBy: [{ active: "desc" }, { updatedAt: "desc" }] });
        const shopItem = exactShopItem ?? await tx.shopItem.findFirst({
          where: {
            name: { contains: itemReward.shopItemName!, mode: "insensitive" },
            inventoryEnabled: true,
          },
          orderBy: [
            { active: "desc" },
            { updatedAt: "desc" },
          ],
        });
        if (shopItem) {
          const existing = await tx.playerInventory.findUnique({
            where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } },
          });
          if (existing) {
            await tx.playerInventory.update({
              where: { playerId_itemId: { playerId: player.id, itemId: shopItem.id } },
              data: { quantity: { increment: 1 } },
            });
          } else {
            await tx.playerInventory.create({
              data: { playerId: player.id, itemId: shopItem.id, quantity: 1, source: "VIP_PASS" },
            });
          }
        }
      }

      // 6b. Pedra de evolução escolhida pelo jogador.
      if (chosenStoneId) {
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId: player.id, itemId: chosenStoneId } },
          update: { quantity: { increment: stoneQty } },
          create: { playerId: player.id, itemId: chosenStoneId, quantity: stoneQty, source: "VIP_PASS" },
        });
      }

      // 7. ZikaLoot — uma entrega para cada slot configurado.
      for (const loot of rewardItems.filter((item) => item.type === "ZIKALOOT")) {
        await tx.playerGift.create({
          data: {
            playerId: player.id,
            type: "CUSTOM",
            title: loot.zikalootSpecial ? "🎟️ Ticket ZikaLoot Especial" : "🎟️ Ticket ZikaLoot",
            description: `Recompensa do Passe Apoiador — Dia ${dayNumber}`,
            payload: {
              rewardKind: "ZIKALOOT_TICKET",
              special: loot.zikalootSpecial ?? false,
              origin: "VIP_PASS",
            },
          },
        });
      }
    });

    // 8. Pacotes repetidos abrem em sequencia e aparecem juntos no feedback.
    const stickerPacks = rewardItems.filter((item) => item.type === "STICKER_PACK" && item.packName);
    for (const pack of stickerPacks) {
      const { openStickerPackByName } = await import("./pack-opener");
      const opened = await openStickerPackByName(player.id, pack.packName!);
      stickerResult = stickerResult
        ? {
            cards: [...stickerResult.cards, ...opened.cards],
            totalCoinsEarned: stickerResult.totalCoinsEarned + opened.totalCoinsEarned,
          }
        : opened;
    }

    revalidatePath("/passe-apoiador");
    return { ok: true, reward, stickerResult, randomStone };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro ao resgatar." };
  }
}

// ── Admin: conceder VIP ───────────────────────────────────────────────────────

export async function adminGrantVip(opts: {
  playerId: string;
  days: number;
  /**
   * Iniciar o passe a partir deste dia. Se o passe for retroativo, os dias anteriores ficam disponíveis para resgate;
   * se não for, são marcados como resgatados sem entregar recompensas (pulados).
   */
  startDay?: number;
  /** Força o passe retroativo (ou não). Sem valor, usa a opção do calendário do passe. */
  allowRetroactiveClaims?: boolean;
  /** Rótulo/tier do passe (ex: "Passe Gold"). Default: "Passe Apoiador". */
  passLabel?: string;
}): Promise<{ ok: boolean; passId?: string; error?: string }> {
  try {
    const admin = await getSessionUser();
    await requireAdmin();

    const player = await prisma.player.findUnique({ where: { id: opts.playerId }, select: { id: true, displayName: true } });
    if (!player) return { ok: false, error: "Jogador não encontrado." };

    const passLabel = opts.passLabel?.trim() || "Passe Apoiador";
    const activeSchedule = await getActiveSchedule(passLabel);
    // Permite estender a duração além do calendário: os dias extras não têm
    // prêmios, apenas mantêm o passe disponível para resgate (grace até +30).
    const days = Math.max(1, Math.min(activeSchedule.length + 30, Math.floor(opts.days)));
    const startDay = Math.max(1, Math.min(activeSchedule.length, opts.startDay ?? 1));

    // Se startDay > 1, rewind startsAt para que "hoje" seja o dia startDay.
    // Usamos meia-noite BRT do dia de criação menos (startDay-1) dias, para que
    // o cálculo de calendário BRT dê o dia correto.
    const now = new Date();
    const TZ = "America/Sao_Paulo";
    // Meia-noite BRT de hoje
    const todayBRTStr = now.toLocaleDateString("sv-SE", { timeZone: TZ }); // "YYYY-MM-DD"
    const todayBRTMidnight = new Date(`${todayBRTStr}T00:00:00-03:00`);
    const startsAt = startDay > 1
      ? new Date(todayBRTMidnight.getTime() - (startDay - 1) * 86400000)
      : now;
    const expiresAt = new Date(startsAt.getTime() + days * 86400000);

    // Encontrar ou criar o título "Pilar da Comunidade"
    let titleItem = await prisma.shopItem.findFirst({
      where: { name: "Pilar da Comunidade", type: "TITLE" },
    });

    if (!titleItem) {
      titleItem = await prisma.shopItem.create({
        data: {
          type: "TITLE",
          name: "Pilar da Comunidade",
          description: "Concedido a quem ajuda a manter a Liga Zikachu online.",
          rarity: "MYTHIC",
          price: 0,
          active: false, // não aparece na loja — só via VIP
          theme: "ELECTRIC",
          flavorText: "Sem você, as luzes se apagariam.",
          entranceEffect: "PILAR_DA_COMUNIDADE",
          sortOrder: 999,
          createdById: admin!.id,
        },
      });
    }

    // Conceder título ao jogador
    const existingTitle = await prisma.playerInventory.findUnique({
      where: { playerId_itemId: { playerId: opts.playerId, itemId: titleItem.id } },
    });
    if (!existingTitle) {
      await prisma.playerInventory.create({
        data: { playerId: opts.playerId, itemId: titleItem.id, quantity: 1, source: "VIP_PASS" },
      });
    }

    const passSchedule = await prisma.passScheduleConfig.findUnique({
      where: { id: passLabel === "Passe Apoiador" ? "singleton" : passLabel },
      select: { allowRetroactiveClaims: true },
    }).catch(() => null);

    const allowRetroactiveClaims = opts.allowRetroactiveClaims ?? passSchedule?.allowRetroactiveClaims ?? false;

    const pass = await prisma.supporterPass.create({
      data: {
        playerId: opts.playerId,
        passLabel,
        startsAt,
        expiresAt,
        allowRetroactiveClaims,
        titleItemId: titleItem.id,
        createdByAdminId: admin?.id,
      },
    });

    // Passe NÃO retroativo iniciado depois do dia 1: os dias anteriores são pulados (sem recompensa).
    // Passe retroativo: nada é pulado, os dias anteriores continuam disponíveis para resgate.
    if (startDay > 1 && !allowRetroactiveClaims) {
      await prisma.supporterPassClaim.createMany({
        data: Array.from({ length: startDay - 1 }, (_, i) => {
          const day = i + 1;
          const reward = activeSchedule.find(r => r.day === day);
          return {
            passId: pass.id,
            playerId: opts.playerId,
            dayNumber: day,
            rewardType: "DEBUG_SKIP",
            rewardPayload: {
              skipped: true,
              originalReward: reward ?? null,
              reason: `Passe iniciado no dia ${startDay} pelo admin`,
            },
          };
        }),
      });
    }

    await prisma.auditLog.create({
      data: {
        actorUserId: admin!.id,
        action: "VIP_GRANTED",
        entityType: "SupporterPass",
        entityId: pass.id,
        metadata: { playerId: opts.playerId, playerName: player.displayName, days, startDay, expiresAt, allowRetroactiveClaims },
      },
    });

    revalidatePath("/admin");
    revalidatePath("/passe-apoiador");
    return { ok: true, passId: pass.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Admin: revogar VIP ────────────────────────────────────────────────────────

export async function adminGrantVipToAll(opts: {
  days: number;
  startDay?: number;
  passLabel?: string;
  skipExisting?: boolean;
}): Promise<{ ok: boolean; granted: number; skipped: number; total: number; error?: string }> {
  try {
    await requireAdmin();
    const passLabel = opts.passLabel?.trim() || "Passe Apoiador";
    const activeSchedule = await getActiveSchedule(passLabel);
    // Permite estender a duração além do calendário: os dias extras não têm
    // prêmios, apenas mantêm o passe disponível para resgate (grace até +30).
    const days = Math.max(1, Math.min(activeSchedule.length + 30, Math.floor(opts.days)));
    const startDay = Math.max(1, Math.min(activeSchedule.length, opts.startDay ?? 1));
    const skipExisting = opts.skipExisting ?? true;

    const players = await prisma.player.findMany({
      where: { user: { status: "ACTIVE" } },
      select: { id: true },
      orderBy: { displayName: "asc" },
    });

    const existingPlayerIds = skipExisting
      ? new Set((await prisma.supporterPass.findMany({
          where: {
            active: true,
            passLabel,
            expiresAt: { gt: new Date() },
            playerId: { in: players.map((p) => p.id) },
          },
          select: { playerId: true },
        })).map((pass) => pass.playerId))
      : new Set<string>();

    let granted = 0;
    let skipped = 0;
    for (const player of players) {
      if (existingPlayerIds.has(player.id)) {
        skipped++;
        continue;
      }
      const result = await adminGrantVip({ playerId: player.id, days, startDay, passLabel });
      if (result.ok) granted++;
      else skipped++;
    }

    revalidatePath("/admin");
    revalidatePath("/passe-apoiador");
    return { ok: true, granted, skipped, total: players.length };
  } catch (err) {
    return { ok: false, granted: 0, skipped: 0, total: 0, error: err instanceof Error ? err.message : "Erro" };
  }
}

export async function adminRevokeVip(passId: string, reason?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await getSessionUser();
    await requireAdmin();

    const pass = await prisma.supporterPass.findUnique({
      where: { id: passId },
      include: { player: { select: { id: true, displayName: true, inventory: { where: { source: "VIP_PASS" }, select: { id: true, itemId: true, equipped: true } } } } },
    });
    if (!pass) return { ok: false, error: "Passe não encontrado." };

    // O jogador mantém o título (com intro no perfil) enquanto tiver QUALQUER
    // outro passe ativo e não expirado — o título é um brinde compartilhado
    // por todos os passes, não exclusivo deste.
    const otherActivePass = await prisma.supporterPass.findFirst({
      where: { playerId: pass.playerId, active: true, id: { not: passId }, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    const titleItemId = pass.titleItemId
      ?? (await prisma.shopItem.findFirst({ where: { name: "Pilar da Comunidade", type: "TITLE" }, select: { id: true } }))?.id
      ?? null;

    await prisma.$transaction(async (tx) => {
      // Desativa passe
      await tx.supporterPass.update({
        where: { id: passId },
        data: { active: false, revokedAt: new Date(), revokedByAdminId: admin?.id, revokeReason: reason ?? null },
      });

      // Remove itens VIP do inventário (e desequipa se equipado).
      // Preserva o título se houver outro passe ativo.
      for (const inv of pass.player.inventory) {
        if (inv.itemId === titleItemId && otherActivePass) continue; // mantém o título
        if (inv.equipped) {
          await tx.playerInventory.update({ where: { id: inv.id }, data: { equipped: false } });
        }
        await tx.playerInventory.delete({ where: { id: inv.id } });
      }
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: admin!.id,
        action: "VIP_REVOKED",
        entityType: "SupporterPass",
        entityId: passId,
        metadata: { playerId: pass.playerId, playerName: pass.player.displayName, reason },
      },
    });

    revalidatePath("/admin");
    revalidatePath("/passe-apoiador");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

// ── Admin: listar VIPs ativos ─────────────────────────────────────────────────

export async function adminListActiveVips(): Promise<{
  passes: { id: string; player: { id: string; displayName: string }; passLabel: string; startsAt: Date; expiresAt: Date; claimsCount: number; allowRetroactiveClaims: boolean }[];
  error?: string;
}> {
  try {
    await requireAdmin();
    const now = new Date();
    await deactivateExpiredSupporterPasses(now);
    const passes = await prisma.supporterPass.findMany({
      where: { active: true, expiresAt: { gt: now } },
      include: {
        player: { select: { id: true, displayName: true } },
        _count: { select: { claims: true } },
      },
      orderBy: { expiresAt: "asc" },
    });
    return {
      passes: passes.map(p => ({
        id: p.id,
        player: p.player,
        passLabel: p.passLabel ?? "Passe Apoiador",
        startsAt: p.startsAt,
        expiresAt: p.expiresAt,
        claimsCount: p._count.claims,
        allowRetroactiveClaims: p.allowRetroactiveClaims,
      })),
    };
  } catch (err) {
    return { passes: [], error: err instanceof Error ? err.message : "Erro" };
  }
}

export async function adminSetRetroactiveClaims(passId: string, allow: boolean): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdmin();
    await prisma.$transaction([
      prisma.supporterPass.update({ where: { id: passId }, data: { allowRetroactiveClaims: allow } }),
      // Passe retroativo não pula dias: libera os dias que um "iniciar no dia #" tinha pulado.
      ...(allow ? [prisma.supporterPassClaim.deleteMany({ where: { passId, rewardType: "DEBUG_SKIP" } })] : []),
    ]);
    revalidatePath("/passe-apoiador");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

export async function adminSetRetroactiveClaimsByLabel(label: string, allow: boolean): Promise<{ ok: boolean; updated: number; error?: string }> {
  try {
    const admin = await getSessionUser();
    await requireAdmin();
    const id = label === "Passe Apoiador" ? "singleton" : label;
    const fallback = PASS_SCHEDULE_DEFAULTS[label] ?? PASS_SCHEDULE;
    const [result] = await prisma.$transaction([
      prisma.supporterPass.updateMany({
        where: { active: true, expiresAt: { gt: new Date() }, passLabel: label },
        data: { allowRetroactiveClaims: allow },
      }),
      ...(allow ? [prisma.supporterPassClaim.deleteMany({ where: { rewardType: "DEBUG_SKIP", pass: { active: true, expiresAt: { gt: new Date() }, passLabel: label } } })] : []),
      prisma.passScheduleConfig.upsert({
        where: { id },
        create: {
          id,
          schedule: fallback as object[],
          allowRetroactiveClaims: allow,
          updatedBy: admin?.id,
        },
        update: {
          allowRetroactiveClaims: allow,
          updatedBy: admin?.id,
        },
      }),
    ]);
    revalidatePath("/admin");
    revalidatePath("/passe-apoiador");
    return { ok: true, updated: result.count };
  } catch (err) {
    return { ok: false, updated: 0, error: err instanceof Error ? err.message : "Erro" };
  }
}

export async function adminSetPassScheduleRetroactive(label: string, allow: boolean): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await getSessionUser();
    await requireAdmin();
    const id = label === "Passe Apoiador" ? "singleton" : label;
    const fallback = PASS_SCHEDULE_DEFAULTS[label] ?? PASS_SCHEDULE;
    await prisma.passScheduleConfig.upsert({
      where: { id },
      create: {
        id,
        schedule: fallback as object[],
        allowRetroactiveClaims: allow,
        updatedBy: admin?.id,
      },
      update: {
        allowRetroactiveClaims: allow,
        updatedBy: admin?.id,
      },
    });
    revalidatePath("/admin");
    revalidatePath("/passe-apoiador");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro" };
  }
}

export async function adminSavePassDisplayConfig(
  label: string,
  data: { displayTitle: string; description: string; flavorText: string }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await getSessionUser();
    await requireAdmin();
    const cleanLabel = label.trim() || "Passe Apoiador";
    const id = cleanLabel === "Passe Apoiador" ? "singleton" : cleanLabel;
    const fallback = PASS_SCHEDULE_DEFAULTS[cleanLabel] ?? PASS_SCHEDULE;
    await prisma.passScheduleConfig.upsert({
      where: { id },
      create: {
        id,
        schedule: fallback as object[],
        displayTitle: data.displayTitle.trim().slice(0, 80) || null,
        description: data.description.trim().slice(0, 160) || null,
        flavorText: data.flavorText.trim().slice(0, 220) || null,
        updatedBy: admin?.id,
      },
      update: {
        displayTitle: data.displayTitle.trim().slice(0, 80) || null,
        description: data.description.trim().slice(0, 160) || null,
        flavorText: data.flavorText.trim().slice(0, 220) || null,
        updatedBy: admin?.id,
      },
    });
    revalidatePath("/admin");
    revalidatePath("/passe-apoiador");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro ao salvar descrição." };
  }
}

export async function adminSetRetroactiveClaimsAll(allow: boolean): Promise<{ ok: boolean; updated: number; error?: string }> {
  try {
    await requireAdmin();
    const [result] = await prisma.$transaction([
      prisma.supporterPass.updateMany({
        where: { active: true, expiresAt: { gt: new Date() } },
        data: { allowRetroactiveClaims: allow },
      }),
      ...(allow ? [prisma.supporterPassClaim.deleteMany({ where: { rewardType: "DEBUG_SKIP", pass: { active: true, expiresAt: { gt: new Date() } } } })] : []),
    ]);
    revalidatePath("/passe-apoiador");
    return { ok: true, updated: result.count };
  } catch (err) {
    return { ok: false, updated: 0, error: err instanceof Error ? err.message : "Erro" };
  }
}
