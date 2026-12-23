import "server-only";
import { UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { verifyPassword } from "@/lib/auth/password";

const WINDOW_MS = 10 * 60_000;
const MAX_FAILURES = 10;
const LOGIN_AUDIT_TYPE = "auth_login";
// Hash bcrypt de um valor descartável: conta inexistente gasta o mesmo tempo que senha errada.
const DUMMY_HASH = "$2b$10$/JjMXq6vtd74B50heuzUhuhoFt1s1M7pJoujnBTE/bcafsHqYoq2S";

const userSelect = { id: true, email: true, name: true, image: true, role: true, status: true, passwordHash: true } as const;

/**
 * Validação única de e-mail/nick + senha, usada pelo login manual e pelo NextAuth.
 * O limite por conta é global (falhas em audit_logs); o por IP/identificador é por instância.
 * ponytail: limite por IP em memória; para um limite global por IP, usar Redis ou o firewall da Vercel.
 */
export async function checkCredentials(rawIdentifier: string, password: string, ip: string) {
  const identifier = rawIdentifier.trim();
  if (
    !rateLimit(`login:ip:${ip}`, 30, WINDOW_MS) ||
    (identifier && !rateLimit(`login:id:${identifier.toLowerCase()}`, MAX_FAILURES, WINDOW_MS))
  ) return { code: "RATE_LIMITED" as const };
  if (!identifier || password.length < 8) return { code: "INVALID_CREDENTIALS" as const };

  const user =
    (await prisma.user.findFirst({ where: { email: identifier.toLowerCase() }, select: userSelect })) ??
    (await prisma.player.findFirst({
      where: { ptcglNick: { equals: identifier, mode: "insensitive" } },
      select: { user: { select: userSelect } },
    }))?.user;

  if (!user?.passwordHash) {
    await verifyPassword(password, DUMMY_HASH);
    return { code: "INVALID_CREDENTIALS" as const };
  }

  const failures = await prisma.auditLog.count({
    where: { entityType: LOGIN_AUDIT_TYPE, entityId: user.id, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
  });
  if (failures >= MAX_FAILURES) return { code: "RATE_LIMITED" as const };

  if (!(await verifyPassword(password, user.passwordHash))) {
    await prisma.auditLog.create({
      data: { entityType: LOGIN_AUDIT_TYPE, entityId: user.id, action: "user.login_failed", ipAddress: ip },
    });
    return { code: "INVALID_CREDENTIALS" as const };
  }
  if (user.status === UserStatus.SUSPENDED || user.status === UserStatus.REJECTED) return { code: "BLOCKED_STATUS" as const };

  const { passwordHash: _hash, ...safeUser } = user;
  return { user: safeUser };
}
