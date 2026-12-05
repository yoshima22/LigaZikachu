/**
 * Desafios PvE — serviço (banco). Sem "use server": as actions chamam daqui.
 * Uma luta por chamada, em transação com lock por jogador. Nada é gravado em
 * arena_battles (gargalo conhecido); o estado da run vive em pve_challenge_runs.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { brtDayKey } from "@/lib/arena-neutralization";
import { normalizeCombatRole } from "@/lib/combat-roles";
import {
  buildPveChallengeOpponent,
  runArenaCombat,
  toArenaMascot,
  validateArenaMascots,
  type ArenaMascot,
} from "@/lib/arena-z";
import { buildTrainingAbilityPlan } from "@/lib/arena-z-training-abilities";
import { addExp } from "@/lib/mascot";
import { expToNextLevel, getPokemonName } from "@/lib/mascot-data";
import { rollJohtoBox, type JohtoReward } from "@/lib/johto-reward-boxes";
import { grantJohtoRewards } from "@/lib/johto-reward-grant";
import type { AbilityLineup } from "@/lib/abilities/combat";
import {
  applyDailyCap,
  coinsForWin,
  debuffPct,
  enemyExtraLevels,
  EXP_ITEMS,
  expItem,
  expItemAmount,
  guaranteedExpTier,
  isDoppelBattle,
  pickDoppel,
  pveBox,
  PVE_CONFIG,
  settleBank,
  teamPower,
  type PveKind,
} from "./config";

type Tx = Prisma.TransactionClient;
const lock = (tx: Tx, playerId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"pve:" + playerId}))`;

export type FightFrame = { t: number; a: string; actor: string; target: string; dmg: number; mine: boolean; adv: boolean };
export type FightView = {
  won: boolean;
  number: number;
  doppel: boolean;
  botName: string;
  coins: number;
  frames: FightFrame[];
  mine: { pokemonId: number; name: string; hp: number }[];
  theirs: { pokemonId: number; name: string; hp: number }[];
  /** Só em run de debug: números por trás da luta. */
  debug?: { debuffPct: number; enemyExtraLevels: number; source: string; enemyLevels: number[]; myLevels: number[] };
  ended: null | { outcome: string; kept: number; lost: number; granted: number; capped: boolean; expTier: number | null };
};

const FIELDS = ["expItem1", "expItem2", "expItem3", "expItem4"] as const;

async function ensureAccount(tx: Tx | typeof prisma, playerId: string) {
  return tx.pveChallengeAccount.upsert({ where: { playerId }, update: {}, create: { playerId } });
}

export async function getPveState(playerId: string) {
  const today = brtDayKey();
  const since = brtDayKey(new Date(Date.now() - PVE_CONFIG.doppelWindowDays * 86_400_000));
  const [account, active, todayRuns, pool, mascots] = await Promise.all([
    ensureAccount(prisma, playerId),
    prisma.pveChallengeRun.findFirst({ where: { playerId, status: "ACTIVE" } }),
    prisma.pveChallengeRun.count({ where: { playerId, dayKey: today, countsDaily: true } }),
    prisma.weeklyMascotLeagueDailyTeam.count({ where: { battleDate: { gte: since }, playerId: { not: playerId } } }),
    prisma.mascot.findMany({
      where: { playerId, arenaState: "FREE", bazarListed: false },
      orderBy: [{ level: "desc" }],
      take: 120,
      select: { id: true, pokemonId: true, nickname: true, level: true, restingUntil: true },
    }),
  ]);
  const earnedToday = account.earnedDay === today ? account.earnedToday : 0;
  const run = active
    ? { id: active.id, debug: active.debug, kind: active.kind as PveKind, battles: active.battles, bank: active.bank, doppelWins: active.doppelWins, mascotIds: active.mascotIds as string[] }
    : null;
  return {
    coins: account.coins,
    earnedToday,
    dailyCap: PVE_CONFIG.dailyCoinCap,
    expItems: EXP_ITEMS.map((i, idx) => ({ tier: i.tier, name: i.name, cost: i.cost, pct: i.pct, qty: account[FIELDS[idx]] })),
    runsToday: todayRuns,
    dailyRuns: PVE_CONFIG.dailyRuns,
    replicaPool: pool,
    run,
    nextDebuffPct: run ? debuffPct(run.battles) : 0,
    nextIsDoppel: run ? isDoppelBattle(run.kind, run.battles + 1) : false,
    maxBattles: PVE_CONFIG.maxBattles,
    mascots: mascots
      .filter((m) => !m.restingUntil || m.restingUntil <= new Date())
      .map((m) => ({ id: m.id, pokemonId: m.pokemonId, name: m.nickname ?? getPokemonName(m.pokemonId), level: m.level })),
  };
}

export async function startRun(playerId: string, kind: PveKind, mascotIds: string[], opts: { debug?: boolean; startAt?: number } = {}) {
  const ids = [...new Set(mascotIds)];
  const debug = !!opts.debug;
  // Debug (admin): só confere a posse, sem exigir mascotes livres/descansados.
  if (debug) {
    if (ids.length < 1 || ids.length > 6) throw new Error("Selecione de 1 a 6 mascotes.");
    const owned = await prisma.mascot.count({ where: { id: { in: ids }, playerId } });
    if (owned !== ids.length) throw new Error("Um ou mais mascotes não pertencem ao jogador.");
  } else {
    await validateArenaMascots(playerId, ids);
  }
  const today = brtDayKey();
  const startAt = debug ? Math.min(PVE_CONFIG.maxBattles - 1, Math.max(0, Math.floor(opts.startAt ?? 0))) : 0;

  await prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    if (await tx.pveChallengeRun.findFirst({ where: { playerId, status: "ACTIVE" }, select: { id: true } })) throw new Error("Você já tem um desafio em andamento.");
    if (!debug) {
      const used = await tx.pveChallengeRun.count({ where: { playerId, dayKey: today, countsDaily: true } });
      if (used >= PVE_CONFIG.dailyRuns) throw new Error("Você já usou a participação de hoje.");
    }
    await ensureAccount(tx, playerId);
    await tx.pveChallengeRun.create({ data: { playerId, kind, dayKey: today, mascotIds: ids, debug, countsDaily: !debug, battles: startAt } });
  });
}

async function settle(tx: Tx, run: { id: string; playerId: string; bank: number; debug: boolean }, outcome: "QUIT" | "DEFEAT" | "MAX") {
  if (run.debug) {
    // Debug não paga nada: só fecha a run.
    await tx.pveChallengeRun.update({ where: { id: run.id }, data: { status: "ENDED", outcome, endedAt: new Date() } });
    return { outcome, kept: 0, lost: 0, granted: 0, capped: false, expTier: null };
  }
  const { kept, lost } = outcome === "MAX" ? { kept: run.bank, lost: 0 } : settleBank(run.bank, outcome);
  const today = brtDayKey();
  const acc = await ensureAccount(tx, run.playerId);
  const earned = acc.earnedDay === today ? acc.earnedToday : 0;
  const { granted, capped } = applyDailyCap(earned, kept);
  const tier = guaranteedExpTier(kept);
  await tx.pveChallengeAccount.update({
    where: { playerId: run.playerId },
    data: {
      coins: { increment: granted },
      earnedDay: today,
      earnedToday: earned + granted,
      ...(tier ? { [FIELDS[tier - 1]]: { increment: 1 } } : {}),
    },
  });
  await tx.pveChallengeRun.update({ where: { id: run.id }, data: { status: "ENDED", outcome, endedAt: new Date(), settledCoins: granted } });
  return { outcome, kept, lost, granted, capped, expTier: tier };
}

export async function quitRun(playerId: string, runId: string) {
  return prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    const run = await tx.pveChallengeRun.findUnique({ where: { id: runId } });
    if (!run || run.playerId !== playerId || run.status !== "ACTIVE") throw new Error("Desafio não encontrado.");
    return settle(tx, run, "QUIT");
  });
}

/** Equipe real escalada na Liga Semanal (últimos dias), de outro jogador, na faixa de poder do jogador. */
async function pickLeagueReplica(playerId: string, playerPower: number) {
  const since = brtDayKey(new Date(Date.now() - PVE_CONFIG.doppelWindowDays * 86_400_000));
  const teams = await prisma.weeklyMascotLeagueDailyTeam.findMany({
    where: { battleDate: { gte: since }, playerId: { not: playerId } },
    orderBy: { battleDate: "desc" },
    take: 400,
    select: { playerId: true, mascotIdsJson: true, rolesJson: true },
  });
  const allIds = [...new Set(teams.flatMap((t) => (Array.isArray(t.mascotIdsJson) ? (t.mascotIdsJson as string[]) : [])))];
  if (!allIds.length) return null;
  const rows = await prisma.mascot.findMany({ where: { id: { in: allIds } } });
  const byId = new Map(rows.map((m) => [m.id, m]));
  const candidates = teams.flatMap((t) => {
    const mascots = (Array.isArray(t.mascotIdsJson) ? (t.mascotIdsJson as string[]) : []).map((id) => byId.get(id)).filter((m): m is NonNullable<typeof m> => !!m);
    if (mascots.length === 0) return [];
    const roles = Object.fromEntries(Object.entries((t.rolesJson as Record<string, string> | null) ?? {}).map(([k, v]) => [k, normalizeCombatRole(v)]));
    const power = teamPower(mascots.map((m) => ({ level: m.level, force: m.statForce, agility: m.statAgility, instinct: m.statInstinct, vitality: m.statVitality })));
    return [{ power, playerId: t.playerId, mascots, roles }];
  });
  const pick = pickDoppel(candidates, playerId, playerPower);
  if (!pick) return null;
  const owner = await prisma.player.findUnique({ where: { id: pick.playerId }, select: { displayName: true } });
  return { ...pick, ownerName: owner?.displayName ?? "?" };
}

export async function fightNext(playerId: string, runId: string): Promise<FightView> {
  // Leitura inicial só para montar o combate; tudo é conferido de novo dentro do lock.
  const run0 = await prisma.pveChallengeRun.findUnique({ where: { id: runId } });
  if (!run0 || run0.playerId !== playerId || run0.status !== "ACTIVE") throw new Error("Desafio não encontrado.");
  const ids = run0.mascotIds as string[];
  const mascots = await prisma.mascot.findMany({ where: { id: { in: ids }, playerId } });
  if (mascots.length !== ids.length) throw new Error("Algum mascote da equipe não está mais disponível.");

  const kind = run0.kind as PveKind;
  const number = run0.battles + 1;
  const doppel = isDoppelBattle(kind, number);
  const deb = debuffPct(run0.battles);
  const attackers = mascots.map((m) => toArenaMascot({ ...m, combatRole: m.preferredCombatRole }, deb));
  const plan = buildTrainingAbilityPlan(mascots);
  let lineup: AbilityLineup = { ...plan.lineup };

  let defenders: ArenaMascot[];
  let botName: string;
  let replica = false;
  let source = "bot";
  if (doppel) {
    const pick = await pickLeagueReplica(playerId, teamPower(attackers));
    if (pick) {
      replica = true;
      source = `Liga Semanal — ${pick.ownerName}`;
      const plan2 = buildTrainingAbilityPlan(pick.mascots);
      defenders = pick.mascots.map((m, i) => {
        const base = toArenaMascot({ ...m, combatRole: pick.roles[m.id] ?? m.preferredCombatRole });
        const id = `dop-${i}`;
        if (plan2.lineup[m.id]) lineup = { ...lineup, [id]: plan2.lineup[m.id] };
        return { ...base, id, ownerId: null, name: `Réplica de ${base.name}` };
      });
      botName = "Doppelgänger";
    } else {
      // Sem equipe da liga na faixa de poder: bot reforçado em vez de travar o desafio.
      const bot = buildPveChallengeOpponent(attackers, enemyExtraLevels(run0.battles), true);
      defenders = bot.defenders;
      botName = "Doppelgänger (reserva)";
      source = "bot reforçado (sem equipe da liga na faixa)";
    }
  } else {
    const bot = buildPveChallengeOpponent(attackers, enemyExtraLevels(run0.battles));
    defenders = bot.defenders;
    botName = bot.botName;
  }

  const combat = runArenaCombat(attackers, defenders, { abilities: lineup });
  const won = combat.result === "ATTACKER_WIN";
  const coins = won ? coinsForWin(number, doppel) : 0;
  const frames: FightFrame[] = combat.log
    .filter((t) => t.action === "ATTACK" || t.action === "DEFEND" || t.action === "HEAL")
    .map((t) => ({ t: t.turn, a: t.action, actor: t.actorName, target: t.targetName ?? "", dmg: t.damage ?? 0, mine: t.actorOwnerId !== null && t.actorOwnerId !== undefined, adv: !!t.advantageApplied }));

  return prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    // Anti duplo-clique: só vale se a run continua ativa e no mesmo ponto em que a luta foi calculada.
    const run = await tx.pveChallengeRun.findUnique({ where: { id: runId } });
    if (!run || run.status !== "ACTIVE" || run.battles !== run0.battles) throw new Error("O desafio mudou — recarregue a página.");

    let ended: FightView["ended"] = null;
    if (won) {
      const updated = await tx.pveChallengeRun.update({
        where: { id: runId },
        data: { battles: { increment: 1 }, bank: { increment: coins }, ...(doppel ? { doppelWins: { increment: 1 } } : {}) },
      });
      if (updated.battles >= PVE_CONFIG.maxBattles) ended = await settle(tx, updated, "MAX");
    } else {
      ended = await settle(tx, run, "DEFEAT");
      if (!run.debug) {
        await tx.mascot.updateMany({
          where: { id: { in: ids }, playerId },
          data: { arenaState: "INJURED", injuredAt: new Date(), restingUntil: null, isEquipped: false },
        });
      }
    }
    const view: FightView = {
      won, number, doppel: replica || doppel, botName, coins, frames, ended,
      ...(run.debug ? { debug: { debuffPct: deb, enemyExtraLevels: enemyExtraLevels(run0.battles), source, enemyLevels: defenders.map((d) => d.level), myLevels: attackers.map((a) => a.level) } } : {}),
      mine: attackers.map((m) => ({ pokemonId: m.pokemonId, name: m.name, hp: m.hp })),
      theirs: defenders.map((m) => ({ pokemonId: m.pokemonId, name: m.name, hp: m.hp })),
    };
    await tx.pveChallengeRun.update({ where: { id: runId }, data: { lastFight: { won, number, botName } } });
    return view;
  });
}

// ── Loja ─────────────────────────────────────────────────────────────────────

async function spend(tx: Tx, playerId: string, cost: number) {
  await ensureAccount(tx, playerId);
  const r = await tx.pveChallengeAccount.updateMany({ where: { playerId, coins: { gte: cost } }, data: { coins: { decrement: cost } } });
  if (r.count !== 1) throw new Error("Moedas PvE insuficientes.");
}

export async function buyExpItem(playerId: string, tier: number) {
  const item = expItem(tier);
  if (!item) throw new Error("Item inválido.");
  await prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    await spend(tx, playerId, item.cost);
    await tx.pveChallengeAccount.update({ where: { playerId }, data: { [FIELDS[tier - 1]]: { increment: 1 } } });
  });
}

export async function buyBox(playerId: string, boxId: string): Promise<JohtoReward[]> {
  const box = pveBox(boxId);
  if (!box) throw new Error("Caixa inválida.");
  const rewards = rollJohtoBox(box.tier);
  await prisma.$transaction(async (tx) => {
    await lock(tx, playerId);
    await spend(tx, playerId, box.cost);
    // Se algum item não existir na loja, a transação inteira volta e a moeda não é gasta.
    await grantJohtoRewards(tx, playerId, rewards, `Caixa Desafios PvE (${box.name})`);
  });
  return rewards;
}

export async function useExpItem(playerId: string, tier: number, mascotId: string) {
  if (!expItem(tier)) throw new Error("Item inválido.");
  const mascot = await prisma.mascot.findUnique({ where: { id: mascotId }, select: { playerId: true, level: true } });
  if (!mascot || mascot.playerId !== playerId) throw new Error("Mascote não encontrado.");
  const field = FIELDS[tier - 1];
  // Consome antes, com guarda de saldo; se o EXP falhar, devolve.
  const taken = await prisma.pveChallengeAccount.updateMany({ where: { playerId, [field]: { gt: 0 } }, data: { [field]: { decrement: 1 } } });
  if (taken.count !== 1) throw new Error("Você não tem esse item.");
  const amount = expItemAmount(tier, expToNextLevel(mascot.level));
  try {
    await addExp(mascotId, amount);
  } catch (err) {
    await prisma.pveChallengeAccount.update({ where: { playerId }, data: { [field]: { increment: 1 } } });
    throw err;
  }
  return amount;
}

/** Admin: devolve a participação de hoje para poder testar de novo. */
export async function adminResetToday(playerId: string) {
  await prisma.pveChallengeRun.updateMany({ where: { playerId, dayKey: brtDayKey() }, data: { countsDaily: false } });
}
