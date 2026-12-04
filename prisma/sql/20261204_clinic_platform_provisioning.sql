-- Migração NÃO destrutiva e idempotente — Vínculo de Provisionamento Multi-Tenant na tabela Clinic
-- Seguro para rodar em produção (PostgreSQL / Supabase SQL Editor ou psql) sem sobrescrever nem perder dados existentes.

ALTER TABLE "Clinic" ADD COLUMN IF NOT EXISTS "platformTenantId" TEXT;
ALTER TABLE "Clinic" ADD COLUMN IF NOT EXISTS "platformSlug" TEXT;
ALTER TABLE "Clinic" ADD COLUMN IF NOT EXISTS "platformDbName" TEXT;
ALTER TABLE "Clinic" ADD COLUMN IF NOT EXISTS "platformUrl" TEXT;
ALTER TABLE "Clinic" ADD COLUMN IF NOT EXISTS "provisionedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "Clinic_platformTenantId_key" ON "Clinic"("platformTenantId");
CREATE UNIQUE INDEX IF NOT EXISTS "Clinic_platformSlug_key" ON "Clinic"("platformSlug");
CREATE INDEX IF NOT EXISTS "Clinic_provisionedAt_idx" ON "Clinic"("provisionedAt");
