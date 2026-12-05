-- Relatório da run (luta a luta + fechamento) e prévia do próximo clone.
ALTER TABLE "pve_challenge_runs" ADD COLUMN IF NOT EXISTS "fightLog" JSONB;
ALTER TABLE "pve_challenge_runs" ADD COLUMN IF NOT EXISTS "endSummary" JSONB;
ALTER TABLE "pve_challenge_runs" ADD COLUMN IF NOT EXISTS "cloneNext" JSONB;
