-- Migração NÃO destrutiva e idempotente — Hub de Apresentação (QR Code) por Ambiente Provisionado
-- Cria a tabela EnvironmentPresentationHub (indexada por env_slug único, suportando tanto ambientes
-- ligados ao HQ quanto a Clínica 0 — Demo `demo.frdoc.com.br` e futuros ambientes) e adiciona
-- `presentation_defaults` (JSONB) em HqSettings para padrões globais (WhatsApp comercial e mensagem inicial).
-- Seguro para rodar em produção (PostgreSQL / Supabase SQL Editor, psql ou prisma db execute):
--   - Não altera nem remove dados existentes.
--   - Ativa Row Level Security (RLS) em modo default-deny para PostgREST (roles anon/authenticated),
--     mantendo acesso server-side integral via Prisma.

-- 1. Tabela dedicada por ambiente da plataforma (`env_slug`)
CREATE TABLE IF NOT EXISTS public."EnvironmentPresentationHub" (
  "id" TEXT NOT NULL,
  "env_slug" TEXT NOT NULL,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "whatsapp_numero" TEXT,
  "whatsapp_mensagem" TEXT,
  "cpf_teste" TEXT,
  "pwa_url_override" TEXT,
  "exibir_acesso_pwa_teste" BOOLEAN NOT NULL DEFAULT false,
  "pwa_teste_label" TEXT,
  "pwa_teste_valor" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EnvironmentPresentationHub_pkey" PRIMARY KEY ("id")
);

-- 2. Índices idempotentes
CREATE UNIQUE INDEX IF NOT EXISTS "EnvironmentPresentationHub_env_slug_key"
  ON public."EnvironmentPresentationHub" ("env_slug");

CREATE INDEX IF NOT EXISTS "EnvironmentPresentationHub_ativo_idx"
  ON public."EnvironmentPresentationHub" ("ativo");

-- 3. Row Level Security (default-deny para Supabase Data API / PostgREST)
ALTER TABLE IF EXISTS public."EnvironmentPresentationHub" ENABLE ROW LEVEL SECURITY;

-- 4. Padrões globais do Hub em HqSettings (WhatsApp comercial global e mensagem padrão)
ALTER TABLE public."HqSettings"
  ADD COLUMN IF NOT EXISTS "presentation_defaults" JSONB;
