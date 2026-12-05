-- Posturas escolhidas por mascote na run dos Desafios PvE.
ALTER TABLE "pve_challenge_runs" ADD COLUMN IF NOT EXISTS "roles" JSONB;
