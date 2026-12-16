-- Migração NÃO destrutiva e idempotente — Acesso de Demonstração do PWA do Paciente (CPF e Data de Nascimento)
-- Adiciona as colunas `pwa_cpf_teste` e `pwa_data_nascimento_teste` em `EnvironmentPresentationHub`,
-- mantendo integral retrocompatibilidade com colunas anteriores e preservando o RLS ativo.
-- Seguro para rodar no Supabase SQL Editor, psql ou `npx prisma db execute`.

ALTER TABLE public."EnvironmentPresentationHub"
  ADD COLUMN IF NOT EXISTS "pwa_cpf_teste" TEXT,
  ADD COLUMN IF NOT EXISTS "pwa_data_nascimento_teste" TEXT;
