/**
 * Cron de retenção de dados — executa diariamente às 04:30 UTC.
 * Apaga registros antigos que acumulam e aumentam o egress de queries Prisma.
 *
 * Política de retenção:
 *  - MascotEvent      : 7 dias  (só os últimos 2 são mostrados em lista, 5 no card)
 *  - Session          : expiradas há mais de 1 dia
 *  - ShellGameSession : 14 dias
 *  - ArenaBattle      : 90 dias
 *  - AuditLog         : 60 dias (era acumulado para sempre)
 *  - PlayerGift       : gifts claimed há mais de 60 dias
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { deactivateExpiredSupporterPasses } from "@/lib/supporter-pass";

export const runtime = "nodejs";
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const results: Record<string, number> = {};

  // O registro e os resgates permanecem para auditoria; apenas sai do estado ativo.
  // Salas rápidas paradas há mais de 1 dia (as ociosas já são recusadas na entrada).
  results.quickRooms = (await prisma.quickRoom.deleteMany({ where: { lastActiveAt: { lt: daysAgo(1) } } }).catch(() => ({ count: 0 }))).count;

  results.expiredSupporterPasses = await deactivateExpiredSupporterPasses().catch(() => 0);

  // Lixeira do Laboratório: some para sempre à meia-noite de Brasília.
  results.discardedMascots = (await prisma.discardedMascot.deleteMany({ where: { expiresAt: { lte: new Date() } } }).catch(() => ({ count: 0 }))).count;

  // 1. MascotEvent — mantém apenas os 4 mais recentes por mascote
  // Usa SQL direto pois Prisma não suporta DELETE com window functions nativamente
  const mascotEventsResult = await prisma.$executeRaw`
    DELETE FROM mascot_events
    WHERE id NOT IN (
      SELECT id FROM (
        SELECT id,
          ROW_NUMBER() OVER (PARTITION BY "mascotId" ORDER BY "createdAt" DESC) AS rn
        FROM mascot_events
      ) ranked
      WHERE rn <= 4
    )
  `.then(count => ({ count })).catch(() => ({ count: 0 }));
  results.mascotEvents = mascotEventsResult.count;

  // 2. Sessions expiradas (NextAuth sessions)
  const sessionsResult = await prisma.session.deleteMany({
    where: { expires: { lt: daysAgo(1) } },
  }).catch(() => ({ count: 0 }));
  results.sessions = sessionsResult.count;

  // 3. ShellGameSession — apaga sessões com mais de 14 dias
  const shellResult = await prisma.shellGameSession.deleteMany({
    where: { createdAt: { lt: daysAgo(14) } },
  }).catch(() => ({ count: 0 }));
  results.shellGameSessions = shellResult.count;

  // 4. ArenaBattle — apaga batalhas com mais de 90 dias
  const arenaResult = await prisma.arenaBattle.deleteMany({
    where: { createdAt: { lt: daysAgo(90) } },
  }).catch(() => ({ count: 0 }));
  results.arenaBattles = arenaResult.count;

  // 5. AuditLog — apaga logs com mais de 60 dias
  const auditResult = await prisma.auditLog.deleteMany({
    where: { createdAt: { lt: daysAgo(60) } },
  }).catch(() => ({ count: 0 }));
  results.auditLogs = auditResult.count;

  // 6. PlayerGift claimed ou expirado há mais de 60 dias
  const giftsResult = await prisma.playerGift.deleteMany({
    where: {
      status: { in: ["CLAIMED", "EXPIRED"] },
      claimedAt: { lt: daysAgo(60) },
    },
  }).catch(() => ({ count: 0 }));
  results.claimedGifts = giftsResult.count;

  // 7. Jobs concluidos sao apenas recibos temporarios para feedback da UI.
  // Mantem uma semana para diagnostico e evita crescimento indefinido da fila.
  const interactionJobsResult = await prisma.mascotInteractionJob.deleteMany({
    where: {
      status: { in: ["COMPLETED", "FAILED"] },
      completedAt: { lt: daysAgo(7) },
    },
  }).catch(() => ({ count: 0 }));
  results.mascotInteractionJobs = interactionJobsResult.count;

  console.log("[data-retention] Deleted:", results);
  return NextResponse.json({ ok: true, deleted: results });
}
