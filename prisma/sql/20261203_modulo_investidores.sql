-- Migração NÃO destrutiva e idempotente — Módulo de Investidores e Portal do Investidor (frdoc_master)
-- Seguro para rodar em produção (PostgreSQL / Supabase SQL Editor ou psql) sem sobrescrever nem perder dados existentes.

-- 1. Enums do Módulo de Investidores
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'InvestorAgreementType') THEN
    CREATE TYPE "InvestorAgreementType" AS ENUM (
      'MUTUO_CONVERSIVEL',
      'REVENUE_SHARE',
      'EMPRESTIMO_RETORNO_FIXO',
      'PARTICIPACAO'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ContributionStatus') THEN
    CREATE TYPE "ContributionStatus" AS ENUM ('CONFIRMADO', 'PREVISTO');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ExpenseCategory') THEN
    CREATE TYPE "ExpenseCategory" AS ENUM (
      'INFRAESTRUTURA',
      'DESENVOLVIMENTO',
      'JURIDICO_INPI',
      'MARKETING_COMERCIAL',
      'OPERACIONAL',
      'OUTROS'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DocumentCategory') THEN
    CREATE TYPE "DocumentCategory" AS ENUM (
      'CONTRATO',
      'TERMO_ADITIVO',
      'RELATORIO',
      'BALANCETE',
      'OUTROS'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MilestoneCategory') THEN
    CREATE TYPE "MilestoneCategory" AS ENUM (
      'PRODUTO',
      'COMERCIAL',
      'INFRAESTRUTURA',
      'JURIDICO',
      'FINANCEIRO'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MilestoneStatus') THEN
    CREATE TYPE "MilestoneStatus" AS ENUM ('CONCLUIDO', 'EM_ANDAMENTO');
  END IF;
END
$$;

-- 2. Tabela Investor
CREATE TABLE IF NOT EXISTS "Investor" (
  "id" TEXT NOT NULL,
  "nome" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "documento" TEXT,
  "telefone" TEXT,
  "passwordHash" TEXT NOT NULL,
  "ativo" BOOLEAN NOT NULL DEFAULT true,
  "exibirMetricasNegocio" BOOLEAN NOT NULL DEFAULT false,
  "ultimoAcessoEm" TIMESTAMP(3),
  "modalidadeAcordo" "InvestorAgreementType" NOT NULL DEFAULT 'MUTUO_CONVERSIVEL',
  "percentualParticipacao" DECIMAL(6,2),
  "percentualRevenueShare" DECIMAL(6,2),
  "taxaRetornoFixo" DECIMAL(6,2),
  "metaPaybackValor" DECIMAL(14,2),
  "dataInicioAcordo" TIMESTAMP(3),
  "resumoCondicoes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Investor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Investor_email_key" ON "Investor"("email");
CREATE INDEX IF NOT EXISTS "Investor_ativo_idx" ON "Investor"("ativo");
CREATE INDEX IF NOT EXISTS "Investor_modalidadeAcordo_idx" ON "Investor"("modalidadeAcordo");
CREATE INDEX IF NOT EXISTS "Investor_createdAt_idx" ON "Investor"("createdAt");

-- 3. Tabela InvestorContribution (Histórico de Aportes)
CREATE TABLE IF NOT EXISTS "InvestorContribution" (
  "id" TEXT NOT NULL,
  "investorId" TEXT NOT NULL,
  "dataAporte" TIMESTAMP(3) NOT NULL,
  "valor" DECIMAL(14,2) NOT NULL,
  "descricao" TEXT NOT NULL,
  "status" "ContributionStatus" NOT NULL DEFAULT 'CONFIRMADO',
  "comprovanteNome" TEXT,
  "comprovanteMime" TEXT,
  "comprovanteDados" BYTEA,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InvestorContribution_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InvestorContribution_investorId_idx" ON "InvestorContribution"("investorId");
CREATE INDEX IF NOT EXISTS "InvestorContribution_dataAporte_idx" ON "InvestorContribution"("dataAporte");
CREATE INDEX IF NOT EXISTS "InvestorContribution_status_idx" ON "InvestorContribution"("status");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InvestorContribution_investorId_fkey'
  ) THEN
    ALTER TABLE "InvestorContribution"
      ADD CONSTRAINT "InvestorContribution_investorId_fkey"
      FOREIGN KEY ("investorId") REFERENCES "Investor"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- 4. Tabela InvestorExpense (Extrato de Aplicações / Uso do Capital)
CREATE TABLE IF NOT EXISTS "InvestorExpense" (
  "id" TEXT NOT NULL,
  "investorId" TEXT,
  "visivelNoPortal" BOOLEAN NOT NULL DEFAULT true,
  "dataAplicacao" TIMESTAMP(3) NOT NULL,
  "categoria" "ExpenseCategory" NOT NULL DEFAULT 'OPERACIONAL',
  "descricao" TEXT NOT NULL,
  "fornecedor" TEXT,
  "valor" DECIMAL(14,2) NOT NULL,
  "comprovanteNome" TEXT,
  "comprovanteMime" TEXT,
  "comprovanteDados" BYTEA,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InvestorExpense_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InvestorExpense_investorId_idx" ON "InvestorExpense"("investorId");
CREATE INDEX IF NOT EXISTS "InvestorExpense_visivelNoPortal_idx" ON "InvestorExpense"("visivelNoPortal");
CREATE INDEX IF NOT EXISTS "InvestorExpense_dataAplicacao_idx" ON "InvestorExpense"("dataAplicacao");
CREATE INDEX IF NOT EXISTS "InvestorExpense_categoria_idx" ON "InvestorExpense"("categoria");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InvestorExpense_investorId_fkey'
  ) THEN
    ALTER TABLE "InvestorExpense"
      ADD CONSTRAINT "InvestorExpense_investorId_fkey"
      FOREIGN KEY ("investorId") REFERENCES "Investor"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

-- 5. Tabela InvestorPayout (Repasses / Payback)
CREATE TABLE IF NOT EXISTS "InvestorPayout" (
  "id" TEXT NOT NULL,
  "investorId" TEXT NOT NULL,
  "dataRepasse" TIMESTAMP(3) NOT NULL,
  "valor" DECIMAL(14,2) NOT NULL,
  "referencia" TEXT NOT NULL,
  "comprovanteNome" TEXT,
  "comprovanteMime" TEXT,
  "comprovanteDados" BYTEA,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InvestorPayout_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InvestorPayout_investorId_idx" ON "InvestorPayout"("investorId");
CREATE INDEX IF NOT EXISTS "InvestorPayout_dataRepasse_idx" ON "InvestorPayout"("dataRepasse");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InvestorPayout_investorId_fkey'
  ) THEN
    ALTER TABLE "InvestorPayout"
      ADD CONSTRAINT "InvestorPayout_investorId_fkey"
      FOREIGN KEY ("investorId") REFERENCES "Investor"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;

-- 6. Tabela InvestorDocument (Cofre de Documentos)
CREATE TABLE IF NOT EXISTS "InvestorDocument" (
  "id" TEXT NOT NULL,
  "investorId" TEXT,
  "titulo" TEXT NOT NULL,
  "categoria" "DocumentCategory" NOT NULL DEFAULT 'RELATORIO',
  "dataDocumento" TIMESTAMP(3) NOT NULL,
  "arquivoNome" TEXT NOT NULL,
  "arquivoMime" TEXT NOT NULL,
  "arquivoDados" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InvestorDocument_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InvestorDocument_investorId_idx" ON "InvestorDocument"("investorId");
CREATE INDEX IF NOT EXISTS "InvestorDocument_categoria_idx" ON "InvestorDocument"("categoria");
CREATE INDEX IF NOT EXISTS "InvestorDocument_dataDocumento_idx" ON "InvestorDocument"("dataDocumento");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InvestorDocument_investorId_fkey'
  ) THEN
    ALTER TABLE "InvestorDocument"
      ADD CONSTRAINT "InvestorDocument_investorId_fkey"
      FOREIGN KEY ("investorId") REFERENCES "Investor"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

-- 7. Tabela OperationalMilestone (Diário de Marcos Operacionais)
CREATE TABLE IF NOT EXISTS "OperationalMilestone" (
  "id" TEXT NOT NULL,
  "dataMarco" TIMESTAMP(3) NOT NULL,
  "titulo" TEXT NOT NULL,
  "descricao" TEXT NOT NULL,
  "categoria" "MilestoneCategory" NOT NULL DEFAULT 'PRODUTO',
  "status" "MilestoneStatus" NOT NULL DEFAULT 'CONCLUIDO',
  "visivelNoPortal" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OperationalMilestone_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "OperationalMilestone_dataMarco_idx" ON "OperationalMilestone"("dataMarco");
CREATE INDEX IF NOT EXISTS "OperationalMilestone_visivelNoPortal_idx" ON "OperationalMilestone"("visivelNoPortal");
CREATE INDEX IF NOT EXISTS "OperationalMilestone_status_idx" ON "OperationalMilestone"("status");
