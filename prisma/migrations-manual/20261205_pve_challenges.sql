-- Desafios PvE (protótipo admin-only). Idempotente.
CREATE TABLE IF NOT EXISTS "pve_challenge_accounts" (
  "playerId" TEXT PRIMARY KEY REFERENCES "players"("id") ON DELETE CASCADE,
  "coins" INTEGER NOT NULL DEFAULT 0,
  "earnedDay" TEXT,
  "earnedToday" INTEGER NOT NULL DEFAULT 0,
  "expItem1" INTEGER NOT NULL DEFAULT 0,
  "expItem2" INTEGER NOT NULL DEFAULT 0,
  "expItem3" INTEGER NOT NULL DEFAULT 0,
  "expItem4" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "pve_challenge_runs" (
  "id" TEXT PRIMARY KEY,
  "playerId" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "outcome" TEXT,
  "dayKey" TEXT NOT NULL,
  "countsDaily" BOOLEAN NOT NULL DEFAULT true,
  "mascotIds" JSONB NOT NULL,
  "battles" INTEGER NOT NULL DEFAULT 0,
  "doppelWins" INTEGER NOT NULL DEFAULT 0,
  "bank" INTEGER NOT NULL DEFAULT 0,
  "settledCoins" INTEGER NOT NULL DEFAULT 0,
  "lastFight" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3)
);
CREATE INDEX IF NOT EXISTS "pve_challenge_runs_playerId_status_idx" ON "pve_challenge_runs"("playerId","status");
CREATE INDEX IF NOT EXISTS "pve_challenge_runs_playerId_dayKey_idx" ON "pve_challenge_runs"("playerId","dayKey");
