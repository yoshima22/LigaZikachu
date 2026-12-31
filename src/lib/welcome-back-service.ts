import { prisma } from "@/lib/prisma";
import { memoTtl } from "@/lib/memo-ttl";
import { WELCOME_BACK_ELIGIBLE_KEY, WELCOME_BACK_LABEL, WELCOME_BACK_SEEN_KEY, welcomeBackExpiresAt } from "./welcome-back-pass";

const readEligible = async () => {
  const row = await prisma.appSetting.findUnique({ where: { key: WELCOME_BACK_ELIGIBLE_KEY }, select: { value: true } });
  return Array.isArray(row?.value) ? row.value.filter((id): id is string => typeof id === "string") : [];
};
const eligibleCached = memoTtl(readEligible, 60_000); // lido no layout, em toda navegação

/** Jogador com direito ao passe que ainda não viu o banner até o fim. */
export async function isWelcomeBackPending(userId: string, playerId: string): Promise<boolean> {
  if (!(await eligibleCached()).includes(playerId)) return false;
  const seen = await prisma.$queryRaw<{ v: unknown }[]>`SELECT value -> ${WELCOME_BACK_SEEN_KEY} AS v FROM app_settings WHERE key = ${`ui-seen:${userId}`}`;
  return seen[0]?.v == null;
}

/** Cria o passe no primeiro acesso (o dia 1 é hoje). Idempotente: um por jogador, para sempre. */
export async function ensureWelcomeBackPass(playerId: string, days: number, now = new Date()): Promise<string | null> {
  if (!(await readEligible()).includes(playerId)) return null;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`welcome-back:${playerId}`}))`;
    const existing = await tx.supporterPass.findFirst({ where: { playerId, passLabel: WELCOME_BACK_LABEL }, select: { id: true } });
    if (existing) return existing.id;
    const pass = await tx.supporterPass.create({
      data: { playerId, passLabel: WELCOME_BACK_LABEL, startsAt: now, expiresAt: welcomeBackExpiresAt(now, days), allowRetroactiveClaims: false },
      select: { id: true },
    });
    return pass.id;
  });
}
