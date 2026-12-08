-- Migração NÃO destrutiva e idempotente — Ativação de Row Level Security (RLS) em TODAS as tabelas do esquema public
-- Modo default-deny para a Supabase Data API (PostgREST / roles anon e authenticated):
--   - Ativa ENABLE ROW LEVEL SECURITY sem criar políticas para anon nem authenticated.
--   - NÃO usa FORCE ROW LEVEL SECURITY, preservando acesso total server-side via Prisma (role postgres com BYPASSRLS).
--   - Seguro para executar em produção (PostgreSQL / Supabase SQL Editor, psql ou `npx prisma db execute`) sem perda de dados.

-- 1. Ativação explícita nas 7 tabelas anteriormente expostas sem RLS
ALTER TABLE IF EXISTS public."Clinic" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."Contract" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."FixedCost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."HqSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."Invoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."PropostaComercial" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."User" ENABLE ROW LEVEL SECURITY;

-- 2. Garantia idempotente nas 6 tabelas do módulo de Investidores
ALTER TABLE IF EXISTS public."Investor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."InvestorContribution" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."InvestorDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."InvestorExpense" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."InvestorPayout" ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public."OperationalMilestone" ENABLE ROW LEVEL SECURITY;

-- 3. Garantia dinâmica para qualquer outra tabela presente no esquema public (incluindo _prisma_migrations, se existir)
DO $$
DECLARE
  tbl RECORD;
BEGIN
  FOR tbl IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
      AND rowsecurity = false
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl.tablename);
  END LOOP;
END
$$;
