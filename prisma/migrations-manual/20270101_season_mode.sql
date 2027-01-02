-- Modo temporada atual. NULL = desligado; a data permite saber se já valia quando uma liga/evento começou.
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "seasonModeSince" TIMESTAMP(3);

-- Itens: quantas unidades da pilha vieram de temporadas anteriores (T1). O resto é da temporada atual.
-- A marcação só roda junto com a criação da coluna, então repetir este arquivo não remarca nada.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'player_inventory' AND column_name = 'legacyQuantity') THEN
    ALTER TABLE player_inventory ADD COLUMN "legacyQuantity" INTEGER NOT NULL DEFAULT 0;
    UPDATE player_inventory SET "legacyQuantity" = quantity WHERE "purchasedAt" < TIMESTAMP '2027-01-01 03:00:00' AND quantity > 0;
  END IF;
  -- Comida e doce não guardam data: o que existe agora conta como T1.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'mascot_food_items' AND column_name = 'legacyQuantity') THEN
    ALTER TABLE mascot_food_items ADD COLUMN "legacyQuantity" INTEGER NOT NULL DEFAULT 0;
    UPDATE mascot_food_items SET "legacyQuantity" = quantity WHERE quantity > 0;
  END IF;
END $$;

-- Consumo gasta primeiro o antigo; com o modo temporada ligado, gasta primeiro o novo.
CREATE OR REPLACE FUNCTION track_legacy_quantity() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.quantity < OLD.quantity AND OLD."legacyQuantity" > 0 AND NEW."legacyQuantity" = OLD."legacyQuantity"
     AND NOT EXISTS (SELECT 1 FROM players WHERE id = NEW."playerId" AND "seasonModeSince" IS NOT NULL) THEN
    NEW."legacyQuantity" := OLD."legacyQuantity" - (OLD.quantity - NEW.quantity);
  END IF;
  NEW."legacyQuantity" := GREATEST(0, LEAST(NEW."legacyQuantity", NEW.quantity));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS player_inventory_legacy ON player_inventory;
CREATE TRIGGER player_inventory_legacy BEFORE INSERT OR UPDATE ON player_inventory
  FOR EACH ROW EXECUTE FUNCTION track_legacy_quantity();
DROP TRIGGER IF EXISTS mascot_food_items_legacy ON mascot_food_items;
CREATE TRIGGER mascot_food_items_legacy BEFORE INSERT OR UPDATE ON mascot_food_items
  FOR EACH ROW EXECUTE FUNCTION track_legacy_quantity();
