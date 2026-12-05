-- Treino: run depois da participação diária (sem recompensas; derrota fere os mascotes).
ALTER TABLE "pve_challenge_runs" ADD COLUMN IF NOT EXISTS "practice" BOOLEAN NOT NULL DEFAULT false;
