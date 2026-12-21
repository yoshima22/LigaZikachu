CREATE TABLE IF NOT EXISTS "zl27_draws" (
  "slot" INTEGER PRIMARY KEY,
  "numbers" INTEGER[] NOT NULL,
  "jackpot" BOOLEAN NOT NULL DEFAULT false,
  "drawnAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS "zl27_bets" (
  "id" TEXT PRIMARY KEY,
  "playerId" TEXT NOT NULL,
  "slot" INTEGER NOT NULL,
  "numbers" INTEGER[] NOT NULL,
  "hits" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "zl27_bets_playerId_slot_key" ON "zl27_bets"("playerId", "slot");
CREATE INDEX IF NOT EXISTS "zl27_bets_slot_idx" ON "zl27_bets"("slot");
CREATE TABLE IF NOT EXISTS "zl27_ticket_grants" (
  "playerId" TEXT NOT NULL,
  "dayKey" TEXT NOT NULL,
  "objective" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("playerId", "dayKey", "objective")
);
CREATE TABLE IF NOT EXISTS "zl27_consolation" (
  "id" INTEGER PRIMARY KEY DEFAULT 1,
  "playerId" TEXT,
  "eligibleCount" INTEGER NOT NULL,
  "drawnAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
