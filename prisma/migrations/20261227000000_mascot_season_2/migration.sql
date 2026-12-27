-- Mascots born from 2027-01-01 00:00 BRT on belong to season 2. Existing rows are not touched.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "mascots" ALTER COLUMN "season" SET DEFAULT (CASE WHEN now() >= '2027-01-01T03:00:00Z'::timestamptz THEN 2 ELSE 1 END);
COMMIT;
