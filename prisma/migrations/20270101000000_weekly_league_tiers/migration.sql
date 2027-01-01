-- Weekly league tier of each participant: 'A' (Mewtwo), 'B' (Dragonite), 'C' (Pikachu).
-- NULL = week without tiers (old leagues and the qualifier week).
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "weekly_mascot_league_participants" ADD COLUMN IF NOT EXISTS "tier" TEXT;
COMMIT;
