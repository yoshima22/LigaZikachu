-- Modo temporada atual: unidades de temporadas anteriores ficam aqui enquanto o modo está ligado e voltam ao desligar.
-- itemKey = shop_items.id, ou o FoodType (FOOD, SWEET, RARE_SWEET).
CREATE TABLE IF NOT EXISTS season_item_stash (
  "playerId" TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "itemKey" TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  "boundQuantity" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT season_item_stash_pkey PRIMARY KEY ("playerId", "itemKey")
);
ALTER TABLE season_item_stash ENABLE ROW LEVEL SECURITY;
