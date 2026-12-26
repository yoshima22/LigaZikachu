import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionUser, isAdmin } from "@/lib/auth/permissions";
import { getSessionPlayer } from "@/lib/session";
import {
  DRAW_COUNT, EVENT_DAYS, EVENT_END, EVENT_START, MAX_NUMBER, MIN_NUMBER, OBJECTIVES, PICK_COUNT, WELCOME_TICKETS,
  currentOpenSlot, dayKeyBR, scratchItemsView, loadRewardCatalog, rewardDisplay, getZl27Config, isTestMode, objectiveProgress, oddsFor, settleDueDraws, slotDrawAt, ticketBalance,
} from "@/lib/zikaloot-2027";
import { Zl27Client, type Zl27View } from "./_components/zl27-client";

export const dynamic = "force-dynamic";
// Ações (sorteio/aposta) fazem várias consultas; folga além dos 10–15 s padrão.
export const maxDuration = 60;
export const metadata = { title: "ZikaLoot 2027 · Início da Temporada 2" };

export default async function ZikaLoot2027Page() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const player = await getSessionPlayer(user.id);
  if (!player) redirect("/dashboard");

  const now = new Date();
  const admin = isAdmin(user.role);
  const testMode = isTestMode(now);
  await settleDueDraws(now).catch((e) => console.error("[zl27] settle", e));

  const [cfg, slot, wallet, myBets, draws, jackpotDraw, consolation, todayGrants, progress] = await Promise.all([
    getZl27Config(),
    currentOpenSlot(now),
    ticketBalance(player.id),
    prisma.zl27Bet.findMany({ where: { playerId: player.id }, orderBy: { slot: "desc" } }),
    prisma.zl27Draw.findMany({ orderBy: { slot: "desc" } }), // no máximo 191: paginação é no cliente
    prisma.zl27Draw.findFirst({ where: { jackpot: true } }),
    prisma.zl27Consolation.findUnique({ where: { id: 1 } }),
    prisma.zl27TicketGrant.findMany({ where: { playerId: player.id, dayKey: dayKeyBR(now) }, select: { objective: true } }),
    objectiveProgress(player.id, now),
  ]);

  // Ranking: só apostas já sorteadas (hits preenchido). Poucos jogadores, cabe tudo no cliente.
  const [rankAll, rankPrized, rankScratch, betsPerSlot] = await Promise.all([
    prisma.zl27Bet.groupBy({ by: ["playerId"], where: { hits: { not: null } }, _max: { hits: true }, _sum: { hits: true }, _count: { _all: true } }),
    prisma.zl27Bet.groupBy({ by: ["playerId"], where: { hits: { gte: 1 } }, _count: { _all: true } }),
    prisma.zl27Bet.groupBy({ by: ["playerId"], where: { scratchWin: { not: null } }, _count: { _all: true } }),
    prisma.zl27Bet.groupBy({ by: ["slot"], _count: { _all: true } }),
  ]);
  const rankBest = rankAll.length
    ? await prisma.zl27Bet.groupBy({ by: ["playerId", "hits"], where: { hits: { gte: 3 } }, _count: { _all: true } })
    : [];
  const rankNames = new Map(
    (await prisma.player.findMany({ where: { id: { in: rankAll.map((r) => r.playerId) } }, select: { id: true, displayName: true } })).map((p) => [p.id, p.displayName]),
  );
  const ranking = rankAll.map((r) => ({
    playerId: r.playerId,
    name: rankNames.get(r.playerId) ?? "Jogador",
    best: r._max.hits ?? 0,
    bestCount: rankBest.find((b) => b.playerId === r.playerId && b.hits === r._max.hits)?._count._all ?? 0,
    prized: rankPrized.find((x) => x.playerId === r.playerId)?._count._all ?? 0,
    totalHits: r._sum.hits ?? 0,
    bets: r._count._all,
    scratchWins: rankScratch.find((x) => x.playerId === r.playerId)?._count._all ?? 0,
    me: r.playerId === player.id,
  }));

  const nameOf = async (ids: string[]) =>
    (await prisma.player.findMany({ where: { id: { in: ids } }, select: { displayName: true } })).map((p) => p.displayName);
  const jackpotWinners = jackpotDraw
    ? await nameOf((await prisma.zl27Bet.findMany({ where: { slot: jackpotDraw.slot, hits: DRAW_COUNT }, select: { playerId: true } })).map((b) => b.playerId))
    : [];
  const consolationWinner = consolation?.playerId ? (await nameOf([consolation.playerId]))[0] ?? null : null;

  const claimed = new Set(todayGrants.map((g) => g.objective));
  const betCount = new Map(betsPerSlot.map((b) => [b.slot, b._count._all]));
  const betBySlot = new Map(myBets.map((b) => [b.slot, b]));
  const ended = Boolean(jackpotDraw) || Boolean(consolation) || slot === null;
  // Admin joga no modo teste antes do início; jogadores veem só a vitrine.
  const phase: Zl27View["phase"] = ended ? "ENDED" : testMode ? (admin ? "TEST" : "BEFORE") : "LIVE";
  const current = slot !== null ? betBySlot.get(slot) : undefined;
  const [scratchItems, prizeCatalog] = await Promise.all([
    scratchItemsView(cfg),
    loadRewardCatalog([...cfg.tiers.flatMap((t) => t.rewards), ...cfg.consolation.rewards]),
  ]);
  const show = (rs: typeof cfg.consolation.rewards) => rs.map((r) => rewardDisplay(r, prizeCatalog));

  const view: Zl27View = {
    phase,
    nowMs: now.getTime(),
    startMs: EVENT_START.getTime(),
    endMs: EVENT_END.getTime(),
    openSlot: phase === "LIVE" || phase === "TEST" ? slot : null,
    nextDrawMs: phase === "LIVE" && slot !== null ? slotDrawAt(slot).getTime() : null,
    tickets: wallet.balance,
    usedTickets: wallet.used,
    welcomeTickets: WELCOME_TICKETS,
    eventDays: EVENT_DAYS,
    pickCount: PICK_COUNT,
    drawCount: DRAW_COUNT,
    minNumber: MIN_NUMBER,
    maxNumber: MAX_NUMBER,
    ticket: { name: cfg.ticketName, plural: cfg.ticketNamePlural, icon: cfg.ticketIcon },
    eventName: cfg.eventName,
    currentBet: current ? { id: current.id, numbers: current.numbers, scratch: current.scratch, scratchWin: current.scratchWin } : null,
    objectives: OBJECTIVES.map((o) => ({
      key: o.key, label: o.label, icon: o.icon,
      status: claimed.has(o.key) ? "CLAIMED" : progress[o.key] ? "READY" : "PENDING",
    })),
    draws: draws.map((d) => {
      const bet = betBySlot.get(d.slot);
      return { slot: d.slot, numbers: d.numbers, jackpot: d.jackpot, drawAtMs: slotDrawAt(d.slot).getTime(), myNumbers: bet?.numbers ?? null, myHits: bet?.hits ?? null, bets: betCount.get(d.slot) ?? 0 };
    }),
    prizes: cfg.tiers.map((t, i) => ({ hits: i + 1, name: t.name, rewards: show(t.rewards), odds: oddsFor(i + 1) })).reverse(),
    consolationPrize: { name: cfg.consolation.name, rewards: show(cfg.consolation.rewards) },
    scratch: {
      winChancePct: cfg.scratch.winChancePct,
      items: scratchItems,
      pool: cfg.scratch.items.filter((i) => i.weight > 0).map((i) => ({ id: i.id, chancePct: (cfg.scratch.winChancePct * i.weight) / Math.max(1, cfg.scratch.items.reduce((s, x) => s + x.weight, 0)) })),
    },
    jackpotWinners,
    consolation: consolation ? { winner: consolationWinner, eligibleCount: consolation.eligibleCount } : null,
    isAdmin: admin,
    ranking,
  };

  return <Zl27Client view={view} />;
}
