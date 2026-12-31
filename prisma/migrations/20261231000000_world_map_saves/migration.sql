-- World Mode progress, one row per player and game variant ("padrao" or "estendido").
CREATE TABLE IF NOT EXISTS "world_map_saves" (
  "playerId" TEXT NOT NULL REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "variant" TEXT NOT NULL,
  "save" JSONB NOT NULL,
  "clockOffset" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "world_map_saves_pkey" PRIMARY KEY ("playerId", "variant")
);
ALTER TABLE "world_map_saves" ENABLE ROW LEVEL SECURITY;
