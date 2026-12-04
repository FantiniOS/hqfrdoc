-- Migração NÃO destrutiva e idempotente — Vínculo Proposta Comercial -> Contrato e trava anti-duplicidade
-- Seguro para rodar em produção (PostgreSQL / Supabase SQL Editor ou psql) sem sobrescrever nem perder dados existentes.

ALTER TABLE "Contract" ADD COLUMN IF NOT EXISTS "proposalId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Contract_proposalId_fkey'
  ) THEN
    ALTER TABLE "Contract"
      ADD CONSTRAINT "Contract_proposalId_fkey"
      FOREIGN KEY ("proposalId")
      REFERENCES "PropostaComercial"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Contract_proposalId_idx" ON "Contract"("proposalId");

-- Impede duplicidade de contratos ativos (não cancelados) para a mesma proposta comercial
CREATE UNIQUE INDEX IF NOT EXISTS "Contract_proposalId_active_key"
  ON "Contract"("proposalId")
  WHERE "proposalId" IS NOT NULL AND "status" <> 'CANCELED';
