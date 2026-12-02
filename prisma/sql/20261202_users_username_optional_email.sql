-- Migração NÃO destrutiva e idempotente — Login por username e email opcional em User
-- Seguro para rodar no banco de produção sem apagar registros existentes.

-- 1. Adicionar coluna username (inicialmente nula para backfill seguro de registros existentes)
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;

-- 2. Backfill seguro para eventuais usuários já existentes sem username
UPDATE "User"
SET "username" = LOWER(
  REGEXP_REPLACE(
    COALESCE(NULLIF(SPLIT_PART(COALESCE("email", ''), '@', 1), ''), 'user_' || LEFT("id", 8)),
    '[^a-zA-Z0-9._-]+',
    '.',
    'g'
  )
) || '_' || LEFT("id", 4)
WHERE "username" IS NULL OR BTRIM("username") = '';

-- 3. Tornar username obrigatório e único
ALTER TABLE "User" ALTER COLUMN "username" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");

-- 4. Tornar email opcional (mantendo índice único existente para valores não nulos)
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;
