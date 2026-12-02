-- Migração NÃO destrutiva e idempotente — Gestão de Usuários (ADMIN / PARCEIRO) com username, email opcional e Pré-cadastro
-- Pode ser executada diretamente no Supabase SQL Editor ou via `npx prisma db push`.

-- 1. Enum UserRole
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'UserRole') THEN
    CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'PARCEIRO');
  END IF;
END
$$;

-- 2. Adicionar valor PRE_CADASTRO ao enum ClinicStatus sem afetar registros existentes
ALTER TYPE "ClinicStatus" ADD VALUE IF NOT EXISTS 'PRE_CADASTRO';

-- 3. Criar tabela User (se ainda não existir) já com username único e email opcional
CREATE TABLE IF NOT EXISTS "User" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "username" TEXT NOT NULL,
  "email" TEXT,
  "passwordHash" TEXT NOT NULL,
  "role" "UserRole" NOT NULL DEFAULT 'PARCEIRO',
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- Garantias incrementais caso a tabela User já existisse antes da coluna username
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "username" TEXT;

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

ALTER TABLE "User" ALTER COLUMN "username" SET NOT NULL;
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");
CREATE INDEX IF NOT EXISTS "User_role_idx" ON "User"("role");
CREATE INDEX IF NOT EXISTS "User_ativo_idx" ON "User"("ativo");

-- 4. Adicionar coluna opcional parceiroId em Clinic
ALTER TABLE "Clinic" ADD COLUMN IF NOT EXISTS "parceiroId" TEXT;
CREATE INDEX IF NOT EXISTS "Clinic_parceiroId_idx" ON "Clinic"("parceiroId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Clinic_parceiroId_fkey'
  ) THEN
    ALTER TABLE "Clinic"
      ADD CONSTRAINT "Clinic_parceiroId_fkey"
      FOREIGN KEY ("parceiroId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

-- 5. Adicionar coluna opcional parceiroId em PropostaComercial
ALTER TABLE "PropostaComercial" ADD COLUMN IF NOT EXISTS "parceiroId" TEXT;
CREATE INDEX IF NOT EXISTS "PropostaComercial_parceiroId_idx" ON "PropostaComercial"("parceiroId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PropostaComercial_parceiroId_fkey'
  ) THEN
    ALTER TABLE "PropostaComercial"
      ADD CONSTRAINT "PropostaComercial_parceiroId_fkey"
      FOREIGN KEY ("parceiroId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;
