-- EXP 1x/dia por item (sem item pendente), ranking por pontuação da run.
ALTER TABLE "pve_challenge_accounts" ADD COLUMN IF NOT EXISTS "expBoughtDay" TEXT;
ALTER TABLE "pve_challenge_accounts" ADD COLUMN IF NOT EXISTS "expBoughtMask" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "pve_challenge_runs" ADD COLUMN IF NOT EXISTS "score" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "pve_challenge_runs_score_idx" ON "pve_challenge_runs" ("score" DESC);
-- Itens de EXP pendentes (modelo antigo) viram moedas pelo preço de loja.
UPDATE "pve_challenge_accounts"
SET "coins" = "coins" + "expItem1" * 40 + "expItem2" * 90 + "expItem3" * 200 + "expItem4" * 420,
    "expItem1" = 0, "expItem2" = 0, "expItem3" = 0, "expItem4" = 0
WHERE "expItem1" + "expItem2" + "expItem3" + "expItem4" > 0;
ALTER TABLE "pve_challenge_runs" ADD COLUMN IF NOT EXISTS "abilities" JSONB;
-- (run) abilities: {picks:{mascotId:slug}, order:[mascotId]} escolhidas na montagem.
