import { cookies } from "next/headers";
import { revalidateTag, unstable_cache } from "next/cache";
import { UserStatus } from "@prisma/client";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const MANUAL_SESSION_COOKIE = "lz_session";
export const ADMIN_MAINTENANCE_BYPASS_COOKIE = "lz_admin_maintenance";
export const MANUAL_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const MANUAL_SESSIONS_TAG = "manual-sessions";

export type ManualSessionUser = {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
  role: Role;
  status: UserStatus;
};

const getCachedManualSessionByToken = (sessionToken: string) =>
  unstable_cache(
    async () => {
      const session = await prisma.session.findUnique({
        where: { sessionToken },
        include: {
          user: {
            select: { id: true, email: true, name: true, image: true, role: true, status: true }
          }
        }
      });

      if (!session || session.expires <= new Date()) return null;
      if (session.user.status === UserStatus.SUSPENDED || session.user.status === UserStatus.REJECTED) return null;

      return session.user;
    },
    ["manual-session", sessionToken],
    { revalidate: 10, tags: [MANUAL_SESSIONS_TAG] },
  )();

/** Descarta o cache de sessões (o unstable_cache pode servir uma leitura velha após os 10 s). */
export function refreshManualSessions() {
  revalidateTag(MANUAL_SESSIONS_TAG);
}

/** Encerra as sessões do usuário (troca de senha, suspensão), menos `exceptToken`. */
export async function revokeUserSessions(userId: string, exceptToken?: string) {
  await prisma.session.deleteMany({
    where: { userId, ...(exceptToken ? { sessionToken: { not: exceptToken } } : {}) },
  });
  refreshManualSessions();
}

export async function getManualSessionUser(): Promise<ManualSessionUser | null> {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(MANUAL_SESSION_COOKIE)?.value;
  if (!sessionToken) return null;

  return getCachedManualSessionByToken(sessionToken);
}

export function manualSessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: MANUAL_SESSION_MAX_AGE_SECONDS
  };
}
