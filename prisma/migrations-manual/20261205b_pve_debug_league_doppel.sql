-- Debug de run + Doppelgänger passa a usar equipes da Liga Semanal (snapshots não são mais usados).
ALTER TABLE "pve_challenge_runs" ADD COLUMN IF NOT EXISTS "debug" BOOLEAN NOT NULL DEFAULT false;
DROP TABLE IF EXISTS "pve_challenge_snapshots";
