// "Última forma vista" de cada mascote, por conta (app_settings, chave `evo-seen:<playerId>`).
import type { Prisma } from "@prisma/client";

export type SeenEvolution = { id: string; nickname: string | null; from: number; to: number };

/**
 * Devolve quem mudou de forma desde a última visita e já grava a forma atual, na mesma transação:
 * cada mudança é entregue uma única vez, no primeiro aparelho que abrir a página.
 * A comparação roda no banco para não trafegar a lista inteira. Primeira visita: só grava a base.
 */
export async function claimEvolutions(tx: Prisma.TransactionClient, playerId: string): Promise<SeenEvolution[]> {
  const key = `evo-seen:${playerId}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
  const changed = await tx.$queryRaw<SeenEvolution[]>`
    SELECT m.id, m.nickname, e.value::int AS "from", m."pokemonId" AS "to"
    FROM app_settings s
    CROSS JOIN LATERAL jsonb_each_text(s.value) e
    JOIN mascots m ON m.id = e.key AND m."playerId" = ${playerId}
    WHERE s.key = ${key} AND e.value::int <> m."pokemonId"`;
  await tx.$executeRaw`
    INSERT INTO app_settings (key, value, "updatedAt")
    SELECT ${key}, COALESCE(jsonb_object_agg(id, "pokemonId"), '{}'::jsonb), now() FROM mascots WHERE "playerId" = ${playerId}
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, "updatedAt" = now()
    WHERE app_settings.value IS DISTINCT FROM EXCLUDED.value`;
  return changed;
}
