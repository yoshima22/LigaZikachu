"use server";

import { playerSeasonFilter } from "@/lib/season-mode-server";
import { isUpdate1209Live } from "@/lib/update-2026-12-09";
import { LAB_KEEP_STATS_COST, LAB_KEEP_STATS_COST_SUPPORTER, supporterPerks } from "@/lib/supporter-benefits";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth/permissions";
import { redirect } from "next/navigation";
import { EggType, FoodType, Prisma, ShopItemType, ZikaCoinTxType } from "@prisma/client";
import { revalidateTag } from "next/cache";
import { getPokemonName, rollEventBonus } from "@/lib/mascot-data";
import { creditCoins, getOrCreateWallet } from "@/lib/zikacoins";
import { computeMascotAnalysis, MASCOT_ANALYSIS_VERSION } from "@/lib/mascot-analysis";
import type { MascotAnalysis } from "@/lib/mascot-analysis";
import { discardWarnings, getMascotRarity } from "./rarity";
import { calculateLabDust, UNDO_DISCARD_COST } from "./dust";
import { mascotThumb } from "@/lib/pve-challenge/sprite";
import { restoreDiscarded, saveDiscarded } from "@/lib/lab-discard";
import { nextMidnightBR } from "@/lib/date-br";
import { getHatchedEggLabel } from "@/lib/egg-origin";
import { getActiveRaidSabotages, getOrderStepUnlockState } from "@/lib/raid-event";
import { MEGA_STONES } from "@/lib/mega-evolution";
import { recordPlayerActivity } from "@/lib/player-activity";
import { bumpRecap } from "@/lib/player-recap";
import { getWeeklyLeagueLockedMascotIds } from "@/lib/weekly-league-locks";
import { isAdmin } from "@/lib/auth/permissions";
import { applyRainbowFeather } from "@/lib/mascot";
import { getOriginFusionRecipe, validateLabStarFusion, type GeneticMutationType } from "@/lib/lab-rarity-machine";

// A primeira análise desbloqueia simulações gratuitas permanentes para o mascote.
const ANALYSIS_COST = 100;

// weekKey = "YYYY-Www" using ISO week number
function getWeekKey(): string {
  const now = new Date();
  const jan4 = new Date(now.getFullYear(), 0, 4);
  const startOfWeek1 = new Date(jan4);
  startOfWeek1.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7));
  const weekNum = Math.floor((now.getTime() - startOfWeek1.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1;
  return `${now.getFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

function getMonthKey(): string {
  return new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).slice(0, 7);
}

function getWeeklyEvolutionStone() {
  const key = getWeekKey();
  const hash = [...key].reduce((total, char) => total + char.charCodeAt(0), 0);
  return MEGA_STONES[hash % MEGA_STONES.length];
}

// ── Limits & costs ────────────────────────────────────────────────────────────
const WEEKLY_LIMITS = { coinsTraded: 5, commonEggs: 10, rareEggs: 4, specialEggs: 1 } as const;
const SHOP_COSTS = { coins: 10, commonEgg: 15, rareEgg: 25, specialEgg: 40 } as const;
const MONTHLY_SHOP_COSTS = { labEgg: 250, evolutionStone: 300 } as const;
const SHOP_REWARDS = { coins: 400 } as const;
const FOOD_TRADE_COSTS = { SWEET: 10, RARE_SWEET: 20, HONEY_CANDY: 150, FRESH_WATER: 350 } as const;
// Moeda de cada troca. Todas gastam Comida, menos o Doce Raro, que e comprado
// com Doces comuns — por isso o tipo consumido nao pode ser fixo em FOOD.
const FOOD_TRADE_CURRENCY = {
  SWEET: FoodType.FOOD,
  RARE_SWEET: FoodType.SWEET,
  HONEY_CANDY: FoodType.FOOD,
  FRESH_WATER: FoodType.FOOD,
} as const;
const FOOD_TRADE_CURRENCY_LABEL = { [FoodType.FOOD]: "comidas", [FoodType.SWEET]: "doces", [FoodType.RARE_SWEET]: "doces raros" } as const;
const FOOD_TRADE_LIMITS = { honeyCandies: 3, freshWaters: 3 } as const;

// ── Auth helper ───────────────────────────────────────────────────────────────
async function requirePlayer() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const player = await prisma.player.findUnique({
    where: { userId: user.id },
    select: { id: true, displayName: true },
  });
  if (!player) redirect("/dashboard");
  return player;
}

async function getLabLockReason() {
  const [sabotages, stepState] = await Promise.all([
    getActiveRaidSabotages("LABORATORY"),
    getOrderStepUnlockState("LAB_SMOKE_TO_MACHINE"),
  ]);
  const activeSabotage = sabotages.find(
    (s) => s.sabotageType === "DISABLE_LAB_ANALYSIS" || s.sabotageType === "DISABLE_DUST_CONVERSION",
  );
  if (activeSabotage || (stepState.active && stepState.unlocked && !stepState.resolved)) {
    return "Laboratorio travado pela Ordem da Trapaca. Resolva a etapa da fumaca para usar esta acao.";
  }
  return null;
}

async function getOrCreateWeeklyUsage(playerId: string) {
  const weekKey = getWeekKey();
  return prisma.labWeeklyUsage.upsert({
    where: { playerId_weekKey: { playerId, weekKey } },
    create: { playerId, weekKey },
    update: {},
  });
}

async function getOrCreateMonthlyUsage(playerId: string) {
  const monthKey = getMonthKey();
  return prisma.labMonthlyUsage.upsert({
    where: { playerId_monthKey: { playerId, monthKey } },
    create: { playerId, monthKey },
    update: {},
  });
}

const LAB_MASCOT_SELECT = {
  id: true, season: true, pokemonId: true, nickname: true, level: true, isShiny: true,
  staticSpriteUrlOverride: true, animatedSpriteUrlOverride: true, megaEvolvedFromPokemonId: true,
  isFavorite: true, arenaState: true, bazarListed: true,
  operationsLocked: true, primordialBoundPlayerId: true,
  analyzedAt: true, ivRating: true, ivScore: true, performanceTag: true,
  statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true,
  personality: true, hatchedFromEggType: true, hatchedFromEggOrigin: true, labStars: true, battleWins: true, battleLosses: true, happiness: true,
} satisfies Prisma.MascotSelect;

function toLabMascot(m: Prisma.MascotGetPayload<{ select: typeof LAB_MASCOT_SELECT }>, inWeeklyLeague: boolean) {
  const rarity = getMascotRarity(m.pokemonId);
  return {
    id: m.id,
    season: m.season,
    pokemonId: m.pokemonId,
    name: getPokemonName(m.pokemonId),
    nickname: m.nickname,
    level: m.level,
    isShiny: m.isShiny ?? false,
    spriteUrl: mascotThumb(m),
    warnings: discardWarnings(m),
    rarity,
    // A lista começa pelo valor individual. O cliente projeta o bônus conforme
    // cópias da mesma espécie entram nos slots de reciclagem.
    dust: calculateLabDust(rarity, 1),
    recyclable: !m.operationsLocked && !m.primordialBoundPlayerId && !m.isFavorite && !m.bazarListed && !inWeeklyLeague && (!m.arenaState || m.arenaState === "FREE"),
    inWeeklyLeague,
    isFavorite: m.isFavorite ?? false,
    bazarListed: m.bazarListed ?? false,
    operationsLocked: m.operationsLocked ?? false,
    analyzed: !!m.analyzedAt,
    // O selo permanente continua visível mesmo quando a análise foi criada
    // numa versão anterior da fórmula. A versão só controla se o snapshot
    // detalhado pode ser reutilizado, não se o ranking salvo deve desaparecer.
    ivRating: m.ivRating,
    ivScore: m.ivScore,
    performanceTag: m.performanceTag,
    stats: {
      force: m.statForce, agility: m.statAgility, charisma: m.statCharisma,
      instinct: m.statInstinct, vitality: m.statVitality,
    },
    personality: m.personality as string,
    eggOrigin: getHatchedEggLabel(m.hatchedFromEggType, m.hatchedFromEggOrigin),
    eggType: m.hatchedFromEggType,
    labStars: m.labStars,
    battleWins: m.battleWins,
    battleLosses: m.battleLosses,
    happiness: m.happiness,
  };
}

// ── Page data ─────────────────────────────────────────────────────────────────
export async function getLabDataAction() {
  const me = await requirePlayer();
  const sessionUser = await getSessionUser();

  const [player, mascots, weeklyUsage, monthlyUsage, foodItems] = await Promise.all([
    prisma.player.findUnique({
      where: { id: me.id },
      select: { creationDust: true },
    }),
    prisma.mascot.findMany({
      where: { playerId: me.id, ...(await playerSeasonFilter(me.id)) },
      select: LAB_MASCOT_SELECT,
      orderBy: [{ isFavorite: "desc" }, { level: "desc" }],
    }),
    getOrCreateWeeklyUsage(me.id),
    getOrCreateMonthlyUsage(me.id),
    prisma.mascotFoodItem.findMany({
      where: { playerId: me.id, type: { in: [FoodType.FOOD, FoodType.SWEET] } },
      select: { type: true, quantity: true },
    }),
  ]);

  const [wallet, weeklyLeagueLockedIds] = await Promise.all([
    getOrCreateWallet(me.id),
    getWeeklyLeagueLockedMascotIds(prisma, me.id),
  ]);

  const mascotList = mascots.map((m) => toLabMascot(m, weeklyLeagueLockedIds.has(m.id)));

  return {
    ok: true as const,
    creationDust: player?.creationDust ?? 0,
    coinBalance: wallet.balance,
    keepStatsCost: (await supporterPerks(me.id)).supporter ? LAB_KEEP_STATS_COST_SUPPORTER : LAB_KEEP_STATS_COST,
    keepStatsEnabled: isUpdate1209Live(),
    analysisCost: Math.round(ANALYSIS_COST * (1 - (await supporterPerks(me.id)).labAnalysisDiscount)),
    canUseRarityMachine: Boolean(sessionUser && isAdmin(sessionUser.role)),
    mascots: mascotList,
    weeklyUsage: {
      coinsTraded: weeklyUsage.coinsTraded,
      commonEggs: weeklyUsage.commonEggs,
      rareEggs: weeklyUsage.rareEggs,
      specialEggs: weeklyUsage.specialEggs,
      honeyCandies: weeklyUsage.honeyCandies,
      freshWaters: weeklyUsage.freshWaters,
    },
    monthlyUsage: {
      labEggs: monthlyUsage.labEggs,
      evolutionStones: monthlyUsage.evolutionStones,
    },
    weeklyEvolutionStone: {
      type: getWeeklyEvolutionStone().type,
      name: getWeeklyEvolutionStone().stoneName,
    },
    limits: WEEKLY_LIMITS,
    costs: SHOP_COSTS,
    monthlyCosts: MONTHLY_SHOP_COSTS,
    foodTrades: {
      food: foodItems.find((item) => item.type === FoodType.FOOD)?.quantity ?? 0,
      sweets: foodItems.find((item) => item.type === FoodType.SWEET)?.quantity ?? 0,
      rareSweets: foodItems.find((item) => item.type === FoodType.RARE_SWEET)?.quantity ?? 0,
      costs: FOOD_TRADE_COSTS,
      limits: FOOD_TRADE_LIMITS,
    },
  };
}

const MUTATION_ITEMS: Record<GeneticMutationType, { name: string; description: string; cost: number }> = {
  GENETIC_MUTATION_RARE: { name: "Mutação Genética Rara", description: "Necessária para fundir mascotes Comuns em Raros.", cost: 50 },
  GENETIC_MUTATION_EVENT: { name: "Mutação Genética de Evento", description: "Necessária para fundir mascotes Raros em de Evento.", cost: 100 },
  GENETIC_MUTATION_SPECIAL: { name: "Mutação Genética Especial", description: "Necessária para fundir mascotes de Evento em Especiais.", cost: 150 },
  GENETIC_MUTATION_LAB: { name: "Mutação Genética de Laboratório", description: "Necessária para fundir mascotes Especiais em de Laboratório.", cost: 200 },
};

async function requireLabAdmin() {
  const user = await getSessionUser();
  if (!user || !isAdmin(user.role)) throw new Error("A Máquina de Raridade está disponível apenas para administradores.");
  return requirePlayer();
}

export async function searchLabPlayersAction(query: string) {
  await requireLabAdmin();
  const q = query.trim();
  if (q.length < 2) return [];
  return prisma.player.findMany({ where: { displayName: { contains: q, mode: "insensitive" } }, select: { id: true, displayName: true, creationDust: true }, orderBy: { displayName: "asc" }, take: 8 });
}

// Admin: adiciona Pó de Criação a si mesmo ou a outro jogador (incremento atômico).
export async function grantCreationDustAction(targetPlayerId: string, amount: number) {
  const me = await requireLabAdmin();
  const qty = Math.trunc(Number(amount));
  if (!Number.isFinite(qty) || qty < 1 || qty > 100000) return { ok: false as const, error: "Informe uma quantidade entre 1 e 100000." };
  try {
    const id = targetPlayerId || me.id;
    const target = await prisma.player.update({ where: { id }, data: { creationDust: { increment: qty } }, select: { displayName: true, creationDust: true } });
    return { ok: true as const, isSelf: id === me.id, name: target.displayName, balance: target.creationDust, added: qty };
  } catch { return { ok: false as const, error: "Jogador não encontrado." }; }
}

export async function buyLabMutationAction(type: GeneticMutationType) {
  const me = await requireLabAdmin();
  const config = MUTATION_ITEMS[type];
  if (!config) return { ok: false as const, error: "Mutação inválida." };
  try {
    await prisma.$transaction(async (tx) => {
      const item = await tx.shopItem.upsert({ where: { id: `lab-${type.toLowerCase()}` }, create: { id: `lab-${type.toLowerCase()}`, type, name: config.name, description: config.description, imageUrl: "/mascot/egg-common.webp", price: 0, active: false }, update: {} });
      const debited = await tx.player.updateMany({ where: { id: me.id, creationDust: { gte: config.cost } }, data: { creationDust: { decrement: config.cost } } });
      if (!debited.count) throw new Error("Pó de Criação insuficiente.");
      await tx.playerInventory.upsert({ where: { playerId_itemId: { playerId: me.id, itemId: item.id } }, create: { playerId: me.id, itemId: item.id, quantity: 1, source: "LAB_MUTATION" }, update: { quantity: { increment: 1 } } });
    });
    return { ok: true as const, cost: config.cost };
  } catch (e) { return { ok: false as const, error: e instanceof Error ? e.message : "Não foi possível comprar a mutação." }; }
}

export async function fuseMascotsInLabAction(input: { mode: "ORIGIN" | "STAR"; survivorId: string; consumedIds: string[]; keepProgress?: boolean }) {
  const me = await requirePlayer();
  const lockReason = await getLabLockReason();
  if (lockReason) return { ok: false as const, error: lockReason };
  if (new Set([input.survivorId, ...input.consumedIds]).size !== input.consumedIds.length + 1) return { ok: false as const, error: "Selecione mascotes diferentes." };
  const perks = await supporterPerks(me.id);
  // Manter nível/atributos ao subir de raridade: opção paga que só existe a partir de 09/12.
  const keepProgress = Boolean(input.keepProgress) && input.mode === "ORIGIN" && isUpdate1209Live();
  const keepCost = perks.supporter ? LAB_KEEP_STATS_COST_SUPPORTER : LAB_KEEP_STATS_COST;
  try {
    let cost = 0;
    const result = await prisma.$transaction(async (tx) => {
      const all = await tx.mascot.findMany({ where: { playerId: me.id, id: { in: [input.survivorId, ...input.consumedIds] } } });
      const survivor = all.find((m) => m.id === input.survivorId);
      const consumed = all.filter((m) => m.id !== input.survivorId);
      if (!survivor || consumed.length !== input.consumedIds.length || [...all].some((m) => m.operationsLocked || m.bazarListed || m.arenaState !== "FREE" || m.primordialBoundPlayerId)) throw new Error("Um dos mascotes não está disponível para a máquina.");
      if (consumed.some((m) => m.pokemonId !== survivor.pokemonId)) throw new Error("Todos os mascotes precisam ser o mesmo Pokémon.");
      if (input.mode === "STAR") {
        if (consumed.length !== 2) throw new Error("A fusão de estrelas usa um mantido e 2 consumidos.");
        let stars = 0;
        for (const c of consumed) stars = validateLabStarFusion({ survivorOrigin: survivor.hatchedFromEggType, survivorLevel: survivor.level, survivorStars: survivor.labStars, consumedOrigin: c.hatchedFromEggType, consumedLevel: c.level, consumedStars: c.labStars });
        await tx.mascot.update({ where: { id: survivor.id }, data: { labStars: stars, statForce: { increment: 5 }, statAgility: { increment: 5 }, statCharisma: { increment: 5 }, statInstinct: { increment: 5 }, statVitality: { increment: 5 } } });
      } else {
        if (consumed.length !== 2) throw new Error("A fusão de origem usa três mascotes.");
        const recipe = getOriginFusionRecipe(survivor.hatchedFromEggType);
        if (!recipe || consumed.some((m) => m.hatchedFromEggType !== recipe.sourceOrigin)) throw new Error("Os três mascotes precisam ter a mesma origem compatível.");
        const totalCost = recipe.mutationCost + (keepProgress ? keepCost : 0);
        const debited = await tx.player.updateMany({ where: { id: me.id, creationDust: { gte: totalCost } }, data: { creationDust: { decrement: totalCost } } });
        if (!debited.count) throw new Error(`Pó de Criação insuficiente: a fusão custa ${totalCost}.`);
        cost = totalCost;
        if (keepProgress) {
          if (survivor.arenaState !== "FREE") throw new Error("O mascote precisa estar livre.");
        } else {
          await applyRainbowFeather(me.id, survivor.id, recipe.resultOrigin, tx, false, recipe.resultOrigin);
        }
        // Ao virar origem de Evento, o mascote rola o mesmo bônus dos ovos de Evento (+3 a +6 em um atributo).
        if (recipe.resultOrigin === "EVENT") {
          const cur = await tx.mascot.findUniqueOrThrow({ where: { id: survivor.id }, select: { eventBonusStat: true } });
          if (!cur.eventBonusStat) {
            const bonus = rollEventBonus();
            await tx.mascot.update({ where: { id: survivor.id }, data: { eventBonusRolledAt: new Date(), ...(bonus ? { eventBonusStat: bonus.stat, eventBonusValue: bonus.value, [bonus.stat]: { increment: bonus.value } } : {}) } });
          }
        }
        await tx.mascot.update({ where: { id: survivor.id }, data: { hatchedFromEggType: recipe.resultOrigin, hatchedFromEggOrigin: `Fusão de origem ${recipe.resultOrigin}`, labStars: 0 } });
      }
      await tx.mascot.deleteMany({ where: { id: { in: consumed.map((m) => m.id) } } });
      const f = await tx.mascot.findUniqueOrThrow({ where: { id: survivor.id } });
      return {
        survivorId: survivor.id,
        cost,
        survivor: {
          pokemonId: f.pokemonId, name: getPokemonName(f.pokemonId),
          spriteUrl: mascotThumb(f),
          level: f.level, eggType: f.hatchedFromEggType, eggOrigin: getHatchedEggLabel(f.hatchedFromEggType, f.hatchedFromEggOrigin),
          labStars: f.labStars, personality: f.personality as string, nickname: f.nickname,
          stats: { force: f.statForce, agility: f.statAgility, charisma: f.statCharisma, instinct: f.statInstinct, vitality: f.statVitality },
          eventBonusStat: f.eventBonusStat, eventBonusValue: f.eventBonusValue,
        },
      };
    }, { isolationLevel: "Serializable" });
    return { ok: true as const, ...result };
  } catch (e) { return { ok: false as const, error: e instanceof Error ? e.message : "Não foi possível concluir a fusão." }; }
}

// ── Trocas de comida ────────────────────────────────────────────────────────
export async function tradeFoodInLabAction(kind: "SWEET" | "RARE_SWEET" | "HONEY_CANDY" | "FRESH_WATER", quantity = 1) {
  const me = await requirePlayer();
  const lockReason = await getLabLockReason();
  if (lockReason) return { ok: false as const, error: lockReason };

  const qty = Math.max(1, Math.min(999, Math.trunc(Number(quantity) || 1)));
  const unitCost = FOOD_TRADE_COSTS[kind];
  const totalCost = unitCost * qty;
  const weekKey = getWeekKey();
  const usageField = kind === "HONEY_CANDY"
    ? "honeyCandies" as const
    : kind === "FRESH_WATER"
      ? "freshWaters" as const
      : null;
  const itemType = kind === "HONEY_CANDY"
    ? ShopItemType.MASCOT_BUFF_HAPPY
    : ShopItemType.MASCOT_BUFF_MOOD;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const usage = await tx.labWeeklyUsage.upsert({
        where: { playerId_weekKey: { playerId: me.id, weekKey } },
        create: { playerId: me.id, weekKey },
        update: {},
      });

      if (usageField) {
        const remaining = FOOD_TRADE_LIMITS[usageField] - usage[usageField];
        if (remaining <= 0) throw new Error(`Limite semanal atingido (${FOOD_TRADE_LIMITS[usageField]}x/semana).`);
        if (qty > remaining) throw new Error(`Você só pode fazer mais ${remaining} desta troca nesta semana.`);
      }

      const currency = FOOD_TRADE_CURRENCY[kind];
      const currencyLabel = FOOD_TRADE_CURRENCY_LABEL[currency];
      const consumed = await tx.mascotFoodItem.updateMany({
        where: { playerId: me.id, type: currency, quantity: { gte: totalCost } },
        data: { quantity: { decrement: totalCost } },
      });
      if (consumed.count !== 1) throw new Error(`Estoque insuficiente. Necessário: ${totalCost} ${currencyLabel}.`);

      if (kind === "SWEET" || kind === "RARE_SWEET") {
        const rewardType = kind === "SWEET" ? FoodType.SWEET : FoodType.RARE_SWEET;
        await tx.mascotFoodItem.upsert({
          where: { playerId_type: { playerId: me.id, type: rewardType } },
          create: { playerId: me.id, type: rewardType, quantity: qty },
          update: { quantity: { increment: qty } },
        });
      } else {
        const shopItem = await tx.shopItem.findFirst({
          where: { type: itemType },
          orderBy: [{ active: "desc" }, { createdAt: "asc" }],
          select: { id: true, name: true },
        });
        if (!shopItem) throw new Error("O item desta troca ainda não está cadastrado na ZikaShop.");
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId: me.id, itemId: shopItem.id } },
          create: { playerId: me.id, itemId: shopItem.id, quantity: qty, source: "LAB_FOOD_TRADE" },
          update: { quantity: { increment: qty } },
        });
      }

      if (usageField) {
        await tx.labWeeklyUsage.update({
          where: { id: usage.id },
          data: { [usageField]: { increment: qty } },
        });
      }

      const rewardName = kind === "SWEET" ? "Doce" : kind === "RARE_SWEET" ? "Doce Raro" : kind === "HONEY_CANDY" ? "Bala de Mel" : "Água Fresca";
      const rewardLabel = `${qty} ${rewardName}${qty > 1 ? "s" : ""}`;
      await recordPlayerActivity(tx, {
        playerId: me.id,
        category: "ITEM",
        action: "LAB_FOOD_TRADE",
        summary: `Laboratório: ${totalCost} ${currencyLabel} trocadas por ${rewardLabel}`,
        source: "LABORATORY",
        entityType: "labFoodTrade",
        entityId: kind,
        amount: totalCost,
        unit: currency,
        after: { kind, foodSpent: totalCost, rewardLabel, rewardQuantity: qty },
      });

      return {
        foodSpent: totalCost,
        rewardLabel,
      };
    }, { isolationLevel: "Serializable" });

    return { ok: true as const, ...result };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Não foi possível concluir a troca." };
  }
}

// ── Recycle mascot ────────────────────────────────────────────────────────────
export async function recycleMascotAction(mascotId: string) {
  return recycleMascotsAction([mascotId]);
}

// ── Batch recycle mascot ──────────────────────────────────────────────────────
export async function recycleMascotsAction(mascotIds: string[]) {
  const me = await requirePlayer();
  const lockReason = await getLabLockReason();
  if (lockReason) return { ok: false as const, error: lockReason };
  const uniqueIds = [...new Set(mascotIds.filter(Boolean))].slice(0, 6);

  if (uniqueIds.length === 0) {
    return { ok: false as const, error: "Selecione ao menos um mascote." };
  }

  const mascots = await prisma.mascot.findMany({
    where: { id: { in: uniqueIds }, playerId: me.id },
    select: { id: true, pokemonId: true, isFavorite: true, arenaState: true, bazarListed: true, operationsLocked: true, primordialBoundPlayerId: true },
  });

  if (mascots.length !== uniqueIds.length) {
    return { ok: false as const, error: "Algum mascote selecionado nao foi encontrado." };
  }
  if (mascots.some((mascot) => mascot.primordialBoundPlayerId)) {
    return { ok: false as const, error: "Um dos mascotes está vinculado permanentemente à conta pela Pena Arco-Íris Primordial e não pode ser reciclado." };
  }
  if (mascots.some((mascot) => mascot.operationsLocked)) {
    return { ok: false as const, error: "Um dos mascotes está protegido. Desbloqueie-o na página de Mascotes." };
  }

  const blocked = mascots.find((m) =>
    m.isFavorite ||
    m.bazarListed ||
    (m.arenaState && m.arenaState !== "FREE")
  );
  if (blocked?.isFavorite) return { ok: false as const, error: "Nao e possivel reciclar mascotes favoritos." };
  if (blocked?.bazarListed) return { ok: false as const, error: "Retire mascotes do Bazar antes de reciclar." };
  if (blocked) return { ok: false as const, error: "Mascote esta em batalha ou descansando." };

  const weeklyLeagueLockedIds = await getWeeklyLeagueLockedMascotIds(prisma, me.id);
  if (mascots.some((mascot) => weeklyLeagueLockedIds.has(mascot.id))) {
    return { ok: false as const, error: "Um dos mascotes esta escalado na Liga Semanal. Remova ou altere o time antes de reciclar." };
  }

  const selectedCountMap = new Map<number, number>();
  for (const mascot of mascots) {
    selectedCountMap.set(mascot.pokemonId, (selectedCountMap.get(mascot.pokemonId) ?? 0) + 1);
  }

  const breakdown = mascots.map((mascot) => {
    const copies = selectedCountMap.get(mascot.pokemonId) ?? 1;
    return {
      mascotId: mascot.id,
      pokemonId: mascot.pokemonId,
      dust: calculateLabDust(getMascotRarity(mascot.pokemonId), copies),
    };
  });

  const dust = breakdown.reduce((sum, item) => sum + item.dust, 0);

  const discarded = await prisma.$transaction(async (tx) => {
    await lockDiscards(tx, me.id);
    await saveDiscarded(tx, me.id, uniqueIds, nextMidnightBR());
    const { count } = await tx.mascot.deleteMany({
      where: { id: { in: uniqueIds }, playerId: me.id, isFavorite: false, bazarListed: false, operationsLocked: false, arenaState: "FREE" },
    });
    // Clique duplo ou mascote que mudou de estado: desfaz tudo, sem gerar pó.
    if (count !== uniqueIds.length) throw new Error("DISCARD_CHANGED");
    await tx.player.update({ where: { id: me.id }, data: { creationDust: { increment: dust } } });
    return true;
  }, { timeout: 15_000 }).catch((e) => {
    if (e instanceof Error && e.message === "DISCARD_CHANGED") return false;
    throw e;
  });
  if (!discarded) return { ok: false as const, error: "Algum mascote mudou de estado. Atualize a página e tente de novo." };

  void bumpRecap(me.id, { mascotsRecycled: mascots.length });
  return { ok: true as const, dust, recycledIds: uniqueIds, breakdown };
}

// ── Desfazer descarte ─────────────────────────────────────────────────────────
const DISCARDED_PAGE_SIZE = 9;

const lockDiscards = (tx: Prisma.TransactionClient, playerId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"lab-discard:" + playerId}))`;

export async function getDiscardedMascotsAction(requestedPage: number) {
  const me = await requirePlayer();
  const where = { playerId: me.id, expiresAt: { gt: new Date() } };
  const total = await prisma.discardedMascot.count({ where });
  const totalPages = Math.max(1, Math.ceil(total / DISCARDED_PAGE_SIZE));
  const page = Math.min(Math.max(0, Math.trunc(Number(requestedPage)) || 0), totalPages - 1);
  const ids = await prisma.discardedMascot.findMany({
    where, select: { id: true }, orderBy: [{ discardedAt: "desc" }, { id: "asc" }], skip: page * DISCARDED_PAGE_SIZE, take: DISCARDED_PAGE_SIZE,
  });
  // Só a linha do mascote: o histórico dentro do snapshot é pesado e não aparece na lista.
  const rows = ids.length
    ? await prisma.$queryRaw<{ id: string; mascot: Parameters<typeof toLabMascot>[0] }[]>`
        SELECT "id", ("snapshot"->'mascot') - 'analysisJson' AS mascot FROM "discarded_mascots" WHERE "id" IN (${Prisma.join(ids.map((row) => row.id))})`
    : [];
  const byId = new Map(rows.map((row) => [row.id, row.mascot]));
  const mascots = ids.flatMap(({ id }) => { const m = byId.get(id); return m ? [toLabMascot(m, false)] : []; });
  return { page, total, totalPages, mascots };
}

export async function undoDiscardAction(mascotId: string) {
  const me = await requirePlayer();
  if (typeof mascotId !== "string" || !mascotId) return { ok: false as const, error: "Mascote inválido." };
  const result = await prisma.$transaction(async (tx) => {
    await lockDiscards(tx, me.id);
    const row = await tx.discardedMascot.findFirst({ where: { id: mascotId, playerId: me.id, expiresAt: { gt: new Date() } }, select: { id: true } });
    if (!row) return { ok: false as const, error: "Este mascote não está mais disponível para desfazer." };
    const debited = await tx.player.updateMany({ where: { id: me.id, creationDust: { gte: UNDO_DISCARD_COST } }, data: { creationDust: { decrement: UNDO_DISCARD_COST } } });
    if (!debited.count) return { ok: false as const, error: `Pó insuficiente. Necessário: ${UNDO_DISCARD_COST} pó.` };
    await restoreDiscarded(tx, row.id);
    return { ok: true as const, mascot: toLabMascot(await tx.mascot.findUniqueOrThrow({ where: { id: row.id }, select: LAB_MASCOT_SELECT }), false) };
  }, { timeout: 15_000 });
  if (result.ok) void bumpRecap(me.id, { mascotsRecycled: -1 });
  return result;
}

// ── Trade for ZikaCoins ───────────────────────────────────────────────────────
export async function tradeDustForCoinsAction() {
  const me = await requirePlayer();
  const lockReason = await getLabLockReason();
  if (lockReason) return { ok: false as const, error: lockReason };
  const weeklyUsage = await getOrCreateWeeklyUsage(me.id);

  if (weeklyUsage.coinsTraded >= WEEKLY_LIMITS.coinsTraded) {
    return { ok: false as const, error: `Limite semanal atingido (${WEEKLY_LIMITS.coinsTraded}x/semana).` };
  }

  const player = await prisma.player.findUnique({
    where: { id: me.id },
    select: { creationDust: true },
  });
  if (!player) return { ok: false as const, error: "Jogador não encontrado." };
  if (player.creationDust < SHOP_COSTS.coins) {
    return { ok: false as const, error: `Pó insuficiente. Necessário: ${SHOP_COSTS.coins} pó.` };
  }

  const weekKey = getWeekKey();
  await prisma.$transaction(async (tx) => {
    await tx.player.update({
      where: { id: me.id },
      data: { creationDust: { decrement: SHOP_COSTS.coins } },
    });
    await creditCoins(tx, {
      playerId: me.id,
      type: "LAB_TRADE",
      amount: SHOP_REWARDS.coins,
      description: "Laboratório: troca de Pó de Criação por ZikaCoins",
    });
    await tx.labWeeklyUsage.upsert({
      where: { playerId_weekKey: { playerId: me.id, weekKey } },
      create: { playerId: me.id, weekKey, coinsTraded: 1 },
      update: { coinsTraded: { increment: 1 } },
    });
  });

  return { ok: true as const };
}

// ── Trade for Egg ─────────────────────────────────────────────────────────────
export async function tradeDustForEggAction(eggTier: "COMMON" | "RARE" | "SPECIAL") {
  const me = await requirePlayer();
  const lockReason = await getLabLockReason();
  if (lockReason) return { ok: false as const, error: lockReason };
  const weeklyUsage = await getOrCreateWeeklyUsage(me.id);

  const costMap = { COMMON: SHOP_COSTS.commonEgg, RARE: SHOP_COSTS.rareEgg, SPECIAL: SHOP_COSTS.specialEgg };
  const limitFieldMap = {
    COMMON: "commonEggs" as const,
    RARE: "rareEggs" as const,
    SPECIAL: "specialEggs" as const,
  };
  const eggTypeMap: Record<string, EggType> = { COMMON: "COMMON", RARE: "RARE", SPECIAL: "SPECIAL" };
  const labelMap = { COMMON: "Ovo Comum", RARE: "Ovo Raro", SPECIAL: "Ovo Especial" };

  const cost = costMap[eggTier];
  const limitField = limitFieldMap[eggTier];
  const limit = WEEKLY_LIMITS[limitField];

  if (weeklyUsage[limitField] >= limit) {
    return { ok: false as const, error: `Limite semanal atingido para ${labelMap[eggTier]} (${limit}x/semana).` };
  }

  const player = await prisma.player.findUnique({
    where: { id: me.id },
    select: { creationDust: true },
  });
  if (!player) return { ok: false as const, error: "Jogador não encontrado." };
  if (player.creationDust < cost) {
    return { ok: false as const, error: `Pó insuficiente. Necessário: ${cost} pó.` };
  }

  const weekKey = getWeekKey();
  await prisma.$transaction([
    prisma.player.update({
      where: { id: me.id },
      data: { creationDust: { decrement: cost } },
    }),
    prisma.mascotEgg.create({
      data: { playerId: me.id, type: eggTypeMap[eggTier], origin: "LAB" },
    }),
    prisma.labWeeklyUsage.upsert({
      where: { playerId_weekKey: { playerId: me.id, weekKey } },
      create: { playerId: me.id, weekKey, [limitField]: 1 },
      update: { [limitField]: { increment: 1 } },
    }),
  ]);

  return { ok: true as const };
}

export async function tradeDustForMonthlyItemAction(kind: "LAB_EGG" | "EVOLUTION_STONE") {
  const me = await requirePlayer();
  const lockReason = await getLabLockReason();
  if (lockReason) return { ok: false as const, error: lockReason };
  const monthKey = getMonthKey();
  const field = kind === "LAB_EGG" ? "labEggs" as const : "evolutionStones" as const;
  const cost = kind === "LAB_EGG" ? MONTHLY_SHOP_COSTS.labEgg : MONTHLY_SHOP_COSTS.evolutionStone;
  const stone = getWeeklyEvolutionStone();

  try {
    const rewardLabel = await prisma.$transaction(async (tx) => {
      const usage = await tx.labMonthlyUsage.upsert({
        where: { playerId_monthKey: { playerId: me.id, monthKey } },
        create: { playerId: me.id, monthKey },
        update: {},
      });
      if (usage[field] >= 1) throw new Error("Limite mensal atingido. Uma nova compra será liberada no dia 01.");
      const player = await tx.player.findUniqueOrThrow({
        where: { id: me.id },
        select: { creationDust: true },
      });
      if (player.creationDust < cost) throw new Error(`Pó insuficiente. Necessário: ${cost} pó.`);
      await tx.player.update({
        where: { id: me.id },
        data: { creationDust: { decrement: cost } },
      });
      if (kind === "LAB_EGG") {
        await tx.mascotEgg.create({ data: { playerId: me.id, type: EggType.LAB, origin: "LAB" } });
      } else {
        const shopItem = await tx.shopItem.findFirst({ where: { type: stone.type }, select: { id: true } });
        if (!shopItem) throw new Error("A pedra desta semana não está cadastrada na ZikaShop.");
        await tx.playerInventory.upsert({
          where: { playerId_itemId: { playerId: me.id, itemId: shopItem.id } },
          update: { quantity: { increment: 1 } },
          create: { playerId: me.id, itemId: shopItem.id, quantity: 1, source: "LAB_MONTHLY" },
        });
      }
      await tx.labMonthlyUsage.update({
        where: { id: usage.id },
        data: { [field]: { increment: 1 } },
      });
      return kind === "LAB_EGG" ? "Ovo de Laboratório" : stone.stoneName;
    }, { isolationLevel: "Serializable" });
    return { ok: true as const, rewardLabel };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Não foi possível concluir a troca." };
  }
}

// ── Análise de mascote (IV / potencial) ─────────────────────────────────────────
export async function analyzeMascotAction(
  mascotId: string,
  targetLevel?: number,
): Promise<{ ok: false; error: string } | { ok: true; analysis: MascotAnalysis; coinBalance: number }> {
  const me = await requirePlayer();
  const lockReason = await getLabLockReason();
  if (lockReason) return { ok: false as const, error: lockReason };

  const mascot = await prisma.mascot.findUnique({
    where: { id: mascotId, playerId: me.id },
    select: {
      id: true, pokemonId: true, level: true, personality: true, evolutionLocked: true,
      statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true,
      analyzedAt: true, ivScore: true, ivRating: true, analysisJson: true,
    },
  });
  if (!mascot) return { ok: false as const, error: "Mascote não encontrado." };
  const wallet = await getOrCreateWallet(me.id);
  const firstAnalysis = !mascot.analyzedAt;
  const perks = await supporterPerks(me.id);
  const analysisCost = Math.round(ANALYSIS_COST * (1 - perks.labAnalysisDiscount));
  if (firstAnalysis && wallet.balance < analysisCost) {
    return { ok: false as const, error: `Saldo insuficiente. A análise custa ${analysisCost} ZC.` };
  }

  const clampedTarget = targetLevel ? Math.max(mascot.level, Math.min(100, Math.round(targetLevel))) : undefined;
  const computedAnalysis = computeMascotAnalysis(mascot, clampedTarget);
  const previousAnalysis = mascot.analysisJson as unknown as Partial<MascotAnalysis> | null;
  // O ranking representa o potencial intrínseco desbloqueado na primeira análise.
  // Simulações posteriores atualizam projeções, mas nunca reclassificam o mascote.
  const hasStableAnalysis = previousAnalysis?.analysisVersion === MASCOT_ANALYSIS_VERSION;
  const analysis: MascotAnalysis = !firstAnalysis && hasStableAnalysis && mascot.ivScore != null && mascot.ivRating
    ? {
        ...computedAnalysis,
        ivScore: mascot.ivScore,
        ivRating: mascot.ivRating as MascotAnalysis["ivRating"],
        verdict: previousAnalysis?.verdict ?? computedAnalysis.verdict,
        rollQualityPct: previousAnalysis?.rollQualityPct ?? computedAnalysis.rollQualityPct,
        speciesPotentialPct: previousAnalysis?.speciesPotentialPct ?? computedAnalysis.speciesPotentialPct,
        evoPotentialPct: previousAnalysis?.evoPotentialPct ?? computedAnalysis.evoPotentialPct,
      }
    : computedAnalysis;

  await prisma.$transaction(async (tx) => {
    if (firstAnalysis) {
      await creditCoins(tx, {
        playerId: me.id,
        type: ZikaCoinTxType.LAB_TRADE,
        amount: -analysisCost,
        description: `Laboratório: desbloqueio da análise de ${getPokemonName(mascot.pokemonId)}`,
      });
    }
    await tx.mascot.update({
      where: { id: mascot.id },
      data: {
        analyzedAt: new Date(),
        ivScore: analysis.ivScore,
        ivRating: analysis.ivRating,
        analysisJson: analysis as unknown as import("@prisma/client").Prisma.InputJsonValue,
      },
    });
  });

  // Atualiza o saldo mostrado no nav e o cache da página de mascotes
  // (os favoritos são cacheados por player-mascots-<id>; sem isso, a tag de
  // IV só apareceria neles após o TTL de 60s do cache).
  const user = await getSessionUser();
  if (user) revalidateTag(`nav-${user.id}`);
  revalidateTag(`player-mascots-${me.id}`);
  const fresh = await getOrCreateWallet(me.id);
  return { ok: true as const, analysis, coinBalance: fresh.balance };
}

// ── Revisitar análise já feita (grátis) ─────────────────────────────────────────
export async function getStoredAnalysisAction(
  mascotId: string,
): Promise<{ ok: false; error: string } | { ok: true; analysis: MascotAnalysis }> {
  const me = await requirePlayer();
  const lockReason = await getLabLockReason();
  if (lockReason) return { ok: false as const, error: lockReason };
  const mascot = await prisma.mascot.findUnique({
    where: { id: mascotId, playerId: me.id },
    select: {
      id: true, pokemonId: true, level: true, personality: true, evolutionLocked: true,
      statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true,
      analysisJson: true, analyzedAt: true,
    },
  });
  if (!mascot) return { ok: false as const, error: "Mascote não encontrado." };
  if (!mascot.analyzedAt || !mascot.analysisJson) {
    return { ok: false as const, error: "Este mascote ainda não foi analisado." };
  }
  const saved = mascot.analysisJson as unknown as MascotAnalysis;
  if (saved.analysisVersion === MASCOT_ANALYSIS_VERSION) {
    return { ok: true as const, analysis: saved };
  }

  const analysis = computeMascotAnalysis(mascot, saved.targetLevel);
  await prisma.mascot.update({
    where: { id: mascot.id },
    data: {
      analyzedAt: new Date(),
      ivScore: analysis.ivScore,
      ivRating: analysis.ivRating,
      analysisJson: analysis as unknown as import("@prisma/client").Prisma.InputJsonValue,
    },
  });
  revalidateTag(`player-mascots-${me.id}`);
  return { ok: true as const, analysis };
}

export type MascotGrowthHistory = {
  mascot: {
    id: string;
    pokemonId: number;
    name: string;
    level: number;
    personality: string;
    current: { force: number; agility: number; charisma: number; instinct: number; vitality: number };
  };
  trackedFrom: string | null;
  entries: Array<{
    id: string;
    fromLevel: number;
    toLevel: number;
    gained: { force: number; agility: number; charisma: number; instinct: number; vitality: number };
    after: { force: number; agility: number; charisma: number; instinct: number; vitality: number };
    pokemonIdBefore: number;
    pokemonIdAfter: number;
    source: string;
    recordedAt: string;
  }>;
};

/**
 * Histórico real carregado somente quando o jogador abre o painel. Aceita no
 * máximo dois mascotes para manter o comparativo pequeno mesmo em uso intenso.
 */
export async function getMascotGrowthHistoryAction(
  mascotIds: string[],
): Promise<{ ok: false; error: string } | { ok: true; histories: MascotGrowthHistory[] }> {
  const me = await requirePlayer();
  const ids = [...new Set(mascotIds.filter(Boolean))].slice(0, 2);
  if (!ids.length) return { ok: false as const, error: "Selecione ao menos um mascote." };

  const mascots = await prisma.mascot.findMany({
    where: { id: { in: ids }, playerId: me.id },
    select: {
      id: true, pokemonId: true, nickname: true, level: true, personality: true,
      statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true,
      statGrowthHistory: {
        orderBy: [{ recordedAt: "asc" }, { id: "asc" }],
        take: 110,
        select: {
          id: true, fromLevel: true, toLevel: true,
          forceGained: true, agilityGained: true, charismaGained: true, instinctGained: true, vitalityGained: true,
          forceAfter: true, agilityAfter: true, charismaAfter: true, instinctAfter: true, vitalityAfter: true,
          pokemonIdBefore: true, pokemonIdAfter: true, source: true, recordedAt: true,
        },
      },
    },
  });
  if (mascots.length !== ids.length) return { ok: false as const, error: "Mascote não encontrado na sua conta." };

  const byId = new Map(mascots.map((mascot) => [mascot.id, mascot]));
  const histories: MascotGrowthHistory[] = ids.map((id) => {
    const mascot = byId.get(id)!;
    const entries = mascot.statGrowthHistory.map((entry) => ({
      id: entry.id,
      fromLevel: entry.fromLevel,
      toLevel: entry.toLevel,
      gained: { force: entry.forceGained, agility: entry.agilityGained, charisma: entry.charismaGained, instinct: entry.instinctGained, vitality: entry.vitalityGained },
      after: { force: entry.forceAfter, agility: entry.agilityAfter, charisma: entry.charismaAfter, instinct: entry.instinctAfter, vitality: entry.vitalityAfter },
      pokemonIdBefore: entry.pokemonIdBefore,
      pokemonIdAfter: entry.pokemonIdAfter,
      source: entry.source,
      recordedAt: entry.recordedAt.toISOString(),
    }));
    return {
      mascot: {
        id: mascot.id,
        pokemonId: mascot.pokemonId,
        name: mascot.nickname ?? getPokemonName(mascot.pokemonId),
        level: mascot.level,
        personality: mascot.personality,
        current: { force: mascot.statForce, agility: mascot.statAgility, charisma: mascot.statCharisma, instinct: mascot.statInstinct, vitality: mascot.statVitality },
      },
      trackedFrom: entries[0]?.recordedAt ?? null,
      entries,
    };
  });
  return { ok: true as const, histories };
}

// ── Re-roll caótico de status (Laboratório, disponível até 26/08/2026) ─────────
// Só mascotes CAÓTICOS que nunca usaram. Redistribui o TOTAL atual de status pela
// regra de crescimento caótico nível a nível (sem inflar), preservando o total.
const CHAOTIC_REROLL_CUTOFF = new Date("2026-08-27T00:00:00-03:00"); // fim de 26/08 BRT
// Só mascotes "antigos" (nascidos antes desta data) podem usar. Mascotes nascidos
// a partir de agora ficam de fora — sem afetar quem já usou (chaoticRerollUsedAt).
const CHAOTIC_REROLL_BORN_BEFORE = new Date("2026-08-19T00:00:00-03:00");

export async function getChaoticRerollStateAction() {
  const me = await requirePlayer();
  const open = Date.now() < CHAOTIC_REROLL_CUTOFF.getTime();
  const candidates = open ? await prisma.mascot.findMany({
    where: { playerId: me.id, ...(await playerSeasonFilter(me.id)), personality: "CHAOTIC", chaoticRerollUsedAt: null, arenaState: "FREE", bazarListed: false, hatchedAt: { lt: CHAOTIC_REROLL_BORN_BEFORE } },
    orderBy: [{ level: "desc" }, { nickname: "asc" }],
    select: { id: true, pokemonId: true, isShiny: true, nickname: true, level: true, statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true },
  }) : [];
  return {
    open,
    closesAt: CHAOTIC_REROLL_CUTOFF.toISOString(),
    candidates: candidates.map((m) => ({
      id: m.id, pokemonId: m.pokemonId, isShiny: m.isShiny, name: m.nickname ?? getPokemonName(m.pokemonId), level: m.level,
      total: m.statForce + m.statAgility + m.statCharisma + m.statInstinct + m.statVitality,
      statForce: m.statForce, statAgility: m.statAgility, statCharisma: m.statCharisma, statInstinct: m.statInstinct, statVitality: m.statVitality,
    })),
  };
}

export async function chaoticStatRerollAction(mascotId: string) {
  const me = await requirePlayer();
  if (Date.now() >= CHAOTIC_REROLL_CUTOFF.getTime()) return { ok: false as const, error: "O re-roll caótico foi encerrado (disponível até 26/08/2026)." };

  const mascot = await prisma.mascot.findUnique({
    where: { id: mascotId, playerId: me.id },
    select: { id: true, pokemonId: true, personality: true, level: true, chaoticRerollUsedAt: true, hatchedAt: true, arenaState: true, bazarListed: true, operationsLocked: true, statForce: true, statAgility: true, statCharisma: true, statInstinct: true, statVitality: true },
  });
  if (!mascot) return { ok: false as const, error: "Mascote não encontrado." };
  if (mascot.personality !== "CHAOTIC") return { ok: false as const, error: "Só mascotes de personalidade Caótica podem fazer o re-roll." };
  if (mascot.hatchedAt >= CHAOTIC_REROLL_BORN_BEFORE) return { ok: false as const, error: "Só mascotes antigos (anteriores a esta atualização) podem usar o re-roll caótico." };
  if (mascot.chaoticRerollUsedAt) return { ok: false as const, error: "Este mascote já usou o re-roll caótico (uso único)." };
  if (mascot.arenaState && mascot.arenaState !== "FREE") return { ok: false as const, error: "O mascote está em batalha ou descansando." };
  if (mascot.bazarListed) return { ok: false as const, error: "Retire o mascote do Bazar antes do re-roll." };

  const before = { statForce: mascot.statForce, statAgility: mascot.statAgility, statCharisma: mascot.statCharisma, statInstinct: mascot.statInstinct, statVitality: mascot.statVitality };
  const currentTotal = before.statForce + before.statAgility + before.statCharisma + before.statInstinct + before.statVitality;

  const { computeChaoticRerollProgression } = await import("@/lib/mascot");
  const { progression, final } = computeChaoticRerollProgression(mascot.pokemonId, mascot.level, currentTotal);

  await prisma.mascot.update({
    where: { id: mascot.id },
    data: { ...final, chaoticRerollUsedAt: new Date() },
  });
  revalidateTag(`player-mascots-${me.id}`);
  return { ok: true as const, before, final, progression };
}
