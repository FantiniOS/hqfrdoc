-- Migração NÃO destrutiva e idempotente — Módulo Hub de Apresentação Automático com QR Code
-- Adiciona suporte a slug público único, logo da clínica e configuração de apresentação em Clinic,
-- além dos padrões globais do Hub em HqSettings.
-- Seguro para rodar em produção (PostgreSQL / Supabase SQL Editor, psql ou prisma db execute):
--   - Não altera nem remove dados existentes.
--   - Preserva integralmente o Row Level Security (RLS) das tabelas do esquema public.
--   - Gera automaticamente `presentation_slug` único (sem acentos e sem colisões) para clínicas já cadastradas.

-- 1. Novas colunas na tabela Clinic
ALTER TABLE public."Clinic"
  ADD COLUMN IF NOT EXISTS "presentation_slug" TEXT,
  ADD COLUMN IF NOT EXISTS "logo_url" TEXT,
  ADD COLUMN IF NOT EXISTS "presentation_config" JSONB;

-- 2. Índice único para presentation_slug (ignora NULLs no PostgreSQL)
CREATE UNIQUE INDEX IF NOT EXISTS "Clinic_presentation_slug_key"
  ON public."Clinic" ("presentation_slug");

-- 3. Padrões globais do Hub de Apresentação em HqSettings
ALTER TABLE public."HqSettings"
  ADD COLUMN IF NOT EXISTS "presentation_defaults" JSONB;

-- 4. Backfill idempotente de `presentation_slug` para clínicas já existentes sem slug
DO $$
DECLARE
  rec RECORD;
  raw_base TEXT;
  base_slug TEXT;
  candidate TEXT;
  suffix INTEGER;
BEGIN
  FOR rec IN
    SELECT "id", "name"
    FROM public."Clinic"
    WHERE "presentation_slug" IS NULL
       OR trim("presentation_slug") = ''
    ORDER BY "createdAt" ASC, "id" ASC
  LOOP
    raw_base := translate(
      lower(coalesce(trim(rec."name"), '')),
      'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ',
      'aaaaaaeeeeiiiiooooouuuucnyy'
    );
    base_slug := regexp_replace(raw_base, '[^a-z0-9]+', '-', 'g');
    base_slug := trim(both '-' from base_slug);
    base_slug := rtrim(left(base_slug, 60), '-');

    IF base_slug = '' THEN
      base_slug := 'clinica';
    END IF;

    IF base_slug IN ('telao', 'api', 'admin', 'hq', 'login', 'novo', 'nova', 'config', 'configuracoes', 'public', 'static') THEN
      base_slug := left(base_slug || '-clinica', 60);
    END IF;

    candidate := base_slug;
    suffix := 2;

    WHILE EXISTS (
      SELECT 1
      FROM public."Clinic"
      WHERE "presentation_slug" = candidate
        AND "id" <> rec."id"
    ) LOOP
      candidate := rtrim(left(base_slug, 54), '-') || '-' || suffix::TEXT;
      suffix := suffix + 1;
    END LOOP;

    UPDATE public."Clinic"
    SET "presentation_slug" = candidate
    WHERE "id" = rec."id";
  END LOOP;
END
$$;
