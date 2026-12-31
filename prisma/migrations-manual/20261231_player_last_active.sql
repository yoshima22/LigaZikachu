-- Última atividade (pública no perfil) e retorno pendente do passe de boas-vindas. Idempotente: só avança a data.
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "lastActiveAt" TIMESTAMP(3);
ALTER TABLE "players" ADD COLUMN IF NOT EXISTS "welcomeBackAt" TIMESTAMP(3);
-- Estimativa inicial pelas ações do próprio jogador; sem nenhuma, vale a criação da conta.
UPDATE "players" p SET "lastActiveAt" = GREATEST(p."lastActiveAt", p."createdAt",
  (SELECT max(l."createdAt") FROM "player_activity_logs" l WHERE l."actorUserId" = p."userId" AND l."playerId" = p."id"),
  (SELECT max(c."claimedAt") FROM "supporter_pass_claims" c WHERE c."playerId" = p."id"),
  (SELECT max(s."startsAt") FROM "supporter_passes" s WHERE s."playerId" = p."id" AND s."passLabel" = 'Passe Bem-vindo de Volta'),
  (SELECT max(d."createdAt") FROM "direct_messages" d WHERE d."senderId" = p."id"),
  (SELECT max(g."claimedAt") FROM "player_gifts" g WHERE g."playerId" = p."id"),
  (SELECT max(f."updatedAt") FROM "user_fcm_tokens" f WHERE f."userId" = p."userId"),
  (SELECT max(a."updatedAt") FROM "app_settings" a WHERE a."key" = 'ui-seen:' || p."userId"));
