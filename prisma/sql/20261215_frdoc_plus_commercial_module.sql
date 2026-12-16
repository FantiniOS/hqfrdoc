-- Migração NÃO destrutiva e idempotente — Módulo Comercial Opcional FRdoc Plus (Recepção & Triagem WhatsApp Oficial)
-- Adiciona colunas com DEFAULT seguro em PropostaComercial, Clinic e Contract.
-- Seguro para rodar em produção (PostgreSQL / Supabase SQL Editor ou psql):
--   - Não altera nem remove dados existentes.
--   - Não altera contratos já assinados ou snapshots congelados (contentSnapshot / documentHash).
--   - Preserva integralmente o Row Level Security (RLS) existente nas tabelas do esquema public.

-- 1. PropostaComercial
ALTER TABLE public."PropostaComercial"
  ADD COLUMN IF NOT EXISTS "frdocPlusEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "frdocPlusMonthlyCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "frdocPlusSetupCents" INTEGER NOT NULL DEFAULT 0;

-- 2. Clinic
ALTER TABLE public."Clinic"
  ADD COLUMN IF NOT EXISTS "frdocPlusEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "frdocPlusMonthlyCents" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "frdocPlusSetupCents" INTEGER NOT NULL DEFAULT 0;

-- 3. Contract (snapshots comerciais imutáveis)
ALTER TABLE public."Contract"
  ADD COLUMN IF NOT EXISTS "frdocPlusEnabledSnapshot" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "frdocPlusMonthlySnapshot" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "frdocPlusSetupSnapshot" INTEGER NOT NULL DEFAULT 0;
