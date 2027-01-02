-- Mascots recycled in the Lab, kept until the next midnight (BRT) so the player can undo it.
CREATE TABLE IF NOT EXISTS "discarded_mascots" (
  "id" TEXT NOT NULL,
  "playerId" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "snapshot" JSONB NOT NULL,
  "discardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "discarded_mascots_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "discarded_mascots_playerId_expiresAt_idx" ON "discarded_mascots"("playerId", "expiresAt");
CREATE INDEX IF NOT EXISTS "discarded_mascots_expiresAt_idx" ON "discarded_mascots"("expiresAt");
ALTER TABLE "discarded_mascots" ENABLE ROW LEVEL SECURITY;
