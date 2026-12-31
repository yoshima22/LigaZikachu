import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { daysSinceActive } from "./last-active";
import { WELCOME_BACK_LABEL, WELCOME_BACK_MIN_DAYS, welcomeBackExpiresAt } from "./welcome-back-pass";

// Um comando só: grava a atividade de hoje e, se a anterior tem 35+ dias (BRT), marca o retorno.
// O CASE enxerga a linha já travada, então acessos simultâneos não perdem nem repetem o retorno.
const writeActivity = cache(async (playerId: string): Promise<Date | null> => {
  const rows = await prisma.$queryRaw<{ welcomeBackAt: Date | null }[]>`
    UPDATE "players" SET
      "welcomeBackAt" = CASE WHEN (now() AT TIME ZONE 'America/Sao_Paulo')::date
        - ("lastActiveAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')::date >= ${WELCOME_BACK_MIN_DAYS}::int
        THEN now() AT TIME ZONE 'UTC' ELSE "welcomeBackAt" END,
      "lastActiveAt" = now() AT TIME ZONE 'UTC'
    WHERE "id" = ${playerId} RETURNING "welcomeBackAt"`;
  return rows[0]?.welcomeBackAt ?? null;
});

/**
 * Registra a atividade do próprio jogador a partir da linha já lida. Se já houve atividade hoje, não vai ao banco.
 * Devolve quando ele voltou, se ainda não viu o banner de retorno.
 */
export async function touchPlayerActivity(p: { id: string; lastActiveAt: Date | null; welcomeBackAt: Date | null }): Promise<Date | null> {
  if (p.lastActiveAt && daysSinceActive(p.lastActiveAt) === 0) return p.welcomeBackAt;
  return writeActivity(p.id).catch((error) => {
    console.error("[LastActive] update failed", { playerId: p.id, error });
    return p.welcomeBackAt;
  });
}

/** Cria o passe do retorno pendente (o dia 1 é hoje). Idempotente: um por ausência. */
export async function ensureWelcomeBackPass(playerId: string, days: number, now = new Date()): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`welcome-back:${playerId}`}))`;
    const player = await tx.player.findUnique({ where: { id: playerId }, select: { welcomeBackAt: true } });
    if (!player?.welcomeBackAt) return null;
    // Outra ausência leva 35+ dias, então um passe dos últimos 30 é o deste mesmo retorno.
    const since = new Date(player.welcomeBackAt.getTime() - 30 * 86_400_000);
    const existing = await tx.supporterPass.findFirst({ where: { playerId, passLabel: WELCOME_BACK_LABEL, startsAt: { gte: since } }, select: { id: true } });
    if (existing) return existing.id;
    const pass = await tx.supporterPass.create({
      data: { playerId, passLabel: WELCOME_BACK_LABEL, startsAt: now, expiresAt: welcomeBackExpiresAt(now, days), allowRetroactiveClaims: false },
      select: { id: true },
    });
    return pass.id;
  });
}
