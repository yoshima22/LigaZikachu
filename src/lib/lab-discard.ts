import { Prisma } from "@prisma/client";

type Tx = Pick<Prisma.TransactionClient, "$executeRaw">;

// Progresso do mascote que o banco apaga em cascata. Ficam de fora, de propósito, times da Arena,
// escalações do Desafio Sincronizado, salas de rastro e eventos sociais: a vaga pode já ser de outro.
export const DISCARD_CHILD_TABLES: [table: string, columns: string[]][] = [
  ["mascot_relations", ["mascotAId", "mascotBId"]],
  ["mascot_bond_memories", ["mascotAId", "mascotBId"]],
  ["mascot_routines", ["mascotId"]],
  ["mascot_events", ["mascotId"]],
  ["mascot_progress_milestones", ["mascotId"]],
  ["mascot_stat_growth_entries", ["mascotId"]],
  ["mascot_expeditions", ["mascotId"]],
  ["mascot_buffs", ["mascotId"]],
  ["mascot_occurrences", ["mascotId"]],
  ["mascot_training_journeys", ["mascotId"]],
  ["mascot_stance_unlocks", ["mascotId"]],
];

const sqlId = (name: string) => Prisma.raw(`"${name}"`);

/** Expressão SQL com o mascote `m` e tudo que some junto com ele. */
export const discardSnapshotSql = Prisma.sql`jsonb_build_object('mascot', to_jsonb(m), ${Prisma.join(DISCARD_CHILD_TABLES.map(([table, columns]) => Prisma.sql`${Prisma.raw(`'${table}'`)}, (
  SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::jsonb) FROM ${sqlId(table)} c WHERE ${Prisma.join(columns.map((column) => Prisma.sql`c.${sqlId(column)} = m."id"`), " OR ")})`))})`;

/** Guarda os mascotes na lixeira. Chamar antes do delete, na mesma transação. */
export function saveDiscarded(tx: Tx, playerId: string, mascotIds: string[], expiresAt: Date) {
  return tx.$executeRaw`
    INSERT INTO "discarded_mascots" ("id", "playerId", "snapshot", "expiresAt")
    SELECT m."id", m."playerId", ${discardSnapshotSql}, ${expiresAt}
    FROM "mascots" m WHERE m."playerId" = ${playerId} AND m."id" IN (${Prisma.join(mascotIds)})`;
}

/** Recria o mascote e seu progresso a partir da lixeira e a esvazia. */
export async function restoreDiscarded(tx: Tx, mascotId: string) {
  // ponytail: coluna NOT NULL criada entre o descarte e o desfazer faria o insert falhar (nada é cobrado); a janela é de 1 dia.
  await tx.$executeRaw`
    INSERT INTO "mascots" SELECT r.* FROM "discarded_mascots" d, jsonb_populate_record(NULL::"mascots", d."snapshot"->'mascot') r
    WHERE d."id" = ${mascotId}`;
  for (const [table, columns] of DISCARD_CHILD_TABLES) {
    // Laço com mascote que também não existe mais é ignorado.
    await tx.$executeRaw`
      INSERT INTO ${sqlId(table)} SELECT r.* FROM "discarded_mascots" d, jsonb_populate_recordset(NULL::${sqlId(table)}, d."snapshot"->${Prisma.raw(`'${table}'`)}) r
      WHERE d."id" = ${mascotId} AND ${Prisma.join(columns.map((column) => Prisma.sql`(r.${sqlId(column)} IS NULL OR EXISTS (SELECT 1 FROM "mascots" x WHERE x."id" = r.${sqlId(column)}))`), " AND ")}
      ON CONFLICT DO NOTHING`;
  }
  await tx.$executeRaw`DELETE FROM "discarded_mascots" WHERE "id" = ${mascotId}`;
}
