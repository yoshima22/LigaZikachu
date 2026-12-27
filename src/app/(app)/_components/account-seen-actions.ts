"use server";

import { getSessionUser } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";

// "Já visto" por conta: um mapa JSON por usuário em app_settings (chave `ui-seen:<userId>`).
const rowKey = (userId: string) => `ui-seen:${userId}`;
const validKey = (key: string) => typeof key === "string" && key.length > 0 && key.length <= 120;

export async function getAccountSeenAction(key: string): Promise<unknown> {
  const user = await getSessionUser();
  if (!user?.id || !validKey(key)) return null;
  const rows = await prisma.$queryRaw<{ v: unknown }[]>`SELECT value -> ${key} AS v FROM app_settings WHERE key = ${rowKey(user.id)}`;
  return rows[0]?.v ?? null;
}

export async function setAccountSeenAction(key: string, value: unknown): Promise<void> {
  const user = await getSessionUser();
  if (!user?.id || !validKey(key)) return;
  const json = JSON.stringify(value ?? 1);
  if (json.length > 20_000) return;
  // Merge atômico (||): duas janelas marcando ao mesmo tempo não se sobrescrevem.
  await prisma.$executeRaw`
    INSERT INTO app_settings (key, value, "updatedAt")
    VALUES (${rowKey(user.id)}, jsonb_build_object(${key}::text, ${json}::jsonb), now())
    ON CONFLICT (key) DO UPDATE SET value = app_settings.value || EXCLUDED.value, "updatedAt" = now()`;
}
