-- Eggs carry their own season; the hatched mascot inherits it.
-- Existing eggs become season 1. Eggs created from 2027-01-01 00:00 BRT on are season 2 (same rule as mascots.season).
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "mascot_eggs" ADD COLUMN IF NOT EXISTS "season" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "mascot_eggs" ALTER COLUMN "season" SET DEFAULT (CASE WHEN now() >= '2027-01-01T03:00:00Z'::timestamptz THEN 2 ELSE 1 END);
COMMIT;
