// Liquidação de apostas. Sem "use server": quem chama já validou o acesso.
// Cada aposta só paga se ainda estava pendente no UPDATE, então liquidações simultâneas não pagam em dobro.
import "server-only";
import { revalidatePath } from "next/cache";
import { ZikaBetStatus, ZikaCoinTxType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { creditCoins } from "@/lib/zikacoins";
import { trackGachaObjective } from "@/lib/gacha";

const PENDING = { in: [ZikaBetStatus.OPEN, ZikaBetStatus.CLOSED] };

export async function settleWeeklyLeagueBets(weeklyMatchId: string): Promise<void> {
  const match = await prisma.weeklyMascotLeagueMatch.findUnique({ where: { id: weeklyMatchId }, select: { status: true, winnerId: true, isDraw: true } });
  if (!match || match.status === "SCHEDULED") return;

  const bets = await prisma.weeklyMascotLeagueBet.findMany({ where: { weeklyMatchId, status: PENDING } });
  if (bets.length === 0) return;

  const refund = match.isDraw || !match.winnerId;
  const won = await prisma.$transaction(async (tx) => {
    const winners: typeof bets = [];
    for (const bet of bets) {
      const status = refund ? ZikaBetStatus.REFUNDED : bet.betOnPlayerId === match.winnerId ? ZikaBetStatus.WON : ZikaBetStatus.LOST;
      const claimed = await tx.weeklyMascotLeagueBet.updateMany({ where: { id: bet.id, status: PENDING }, data: { status, settledAt: new Date() } });
      if (claimed.count !== 1) continue;
      if (status === ZikaBetStatus.REFUNDED) {
        await creditCoins(tx, { playerId: bet.playerId, type: ZikaCoinTxType.BET_REFUNDED, amount: bet.amount, description: "Reembolso de aposta na Liga Semanal (empate)" });
      } else if (status === ZikaBetStatus.WON) {
        await creditCoins(tx, { playerId: bet.playerId, type: ZikaCoinTxType.BET_WON, amount: bet.potentialReturn, description: `Aposta vencida na Liga Semanal (${Number(bet.odds)}x)` });
        winners.push(bet);
      }
    }
    return winners;
  });

  for (const bet of won) void trackGachaObjective(bet.playerId, "ZIKABET_ACERTO", 1, { amount: bet.amount, won: true });

  revalidatePath("/zikabet");
  revalidatePath("/zikabet/minhas-apostas");
  revalidatePath("/carteira");
}

export async function settleDayBets(weekId: string, adminId: string): Promise<void> {
  const bets = await prisma.zikaBet.findMany({
    where: { match: { tournamentWeekId: weekId }, status: PENDING },
    include: { match: true },
  });

  for (const bet of bets) {
    const { match } = bet;
    // Partida cancelada ou sem resultado → reembolso
    const status = match.status === "CANCELED" || !match.winnerPlayerId
      ? ZikaBetStatus.REFUNDED
      : bet.betOnPlayerId === match.winnerPlayerId ? ZikaBetStatus.WON : ZikaBetStatus.LOST;

    const settled = await prisma.$transaction(async (tx) => {
      const claimed = await tx.zikaBet.updateMany({ where: { id: bet.id, status: PENDING }, data: { status, settledAt: new Date() } });
      if (claimed.count !== 1) return false;
      if (status !== ZikaBetStatus.LOST) {
        const won = status === ZikaBetStatus.WON;
        await creditCoins(tx, {
          playerId: bet.playerId,
          type: won ? ZikaCoinTxType.BET_WON : ZikaCoinTxType.BET_REFUNDED,
          amount: won ? bet.potentialReturn : bet.amount,
          description: won ? `Aposta vencida (${Number(bet.odds)}x)` : "Reembolso — partida sem resultado",
          matchId: bet.matchId,
          adminId,
        });
      }
      return true;
    });
    if (settled && status === ZikaBetStatus.WON) {
      void trackGachaObjective(bet.playerId, "ZIKABET_ACERTO", 1, { amount: bet.amount, won: true });
    }
  }
}
