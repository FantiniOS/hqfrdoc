import type {
  ContributionStatus,
  DocumentCategory,
  ExpenseCategory,
  InvestorAgreementType,
  MilestoneCategory,
  MilestoneStatus,
  Prisma,
} from "@prisma/client";

export const AGREEMENT_TYPE_META: Record<
  InvestorAgreementType,
  { label: string; shortLabel: string; description: string }
> = {
  MUTUO_CONVERSIVEL: {
    label: "Mútuo Conversível",
    shortLabel: "Mútuo Conversível",
    description:
      "Aporte estruturado como contrato de mútuo com opção de conversão futura em participação societária.",
  },
  REVENUE_SHARE: {
    label: "Revenue Share",
    shortLabel: "Revenue Share",
    description:
      "Participação percentual sobre a receita recorrente até atingir a meta contratual de retorno.",
  },
  EMPRESTIMO_RETORNO_FIXO: {
    label: "Empréstimo com Retorno Fixo",
    shortLabel: "Retorno Fixo",
    description:
      "Capital alocado com remuneração pré-acordada e amortização conforme cronograma contratual.",
  },
  PARTICIPACAO: {
    label: "Participação Societária",
    shortLabel: "Participação",
    description:
      "Participação societária direta vinculada aos resultados e evolução do FRdoc.",
  },
};

export const CONTRIBUTION_STATUS_META: Record<
  ContributionStatus,
  { label: string; badgeClass: string }
> = {
  CONFIRMADO: {
    label: "Confirmado",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  PREVISTO: {
    label: "Previsto",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-700",
  },
};

export const EXPENSE_CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; color: string; badgeClass: string }
> = {
  INFRAESTRUTURA: {
    label: "Infraestrutura",
    color: "#0F172A",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
  },
  DESENVOLVIMENTO: {
    label: "Desenvolvimento",
    color: "#059669",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  JURIDICO_INPI: {
    label: "Jurídico / INPI",
    color: "#2563EB",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-800",
  },
  MARKETING_COMERCIAL: {
    label: "Marketing & Comercial",
    color: "#D97706",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  OPERACIONAL: {
    label: "Operacional",
    color: "#475569",
    badgeClass: "border-slate-200 bg-slate-50 text-slate-700",
  },
  OUTROS: {
    label: "Outros",
    color: "#94A3B8",
    badgeClass: "border-slate-200 bg-white text-slate-600",
  },
};

export const DOCUMENT_CATEGORY_META: Record<
  DocumentCategory,
  { label: string; badgeClass: string }
> = {
  CONTRATO: {
    label: "Contrato",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
  },
  TERMO_ADITIVO: {
    label: "Termo Aditivo",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-800",
  },
  RELATORIO: {
    label: "Relatório",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  BALANCETE: {
    label: "Balancete",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  OUTROS: {
    label: "Outros",
    badgeClass: "border-slate-200 bg-slate-50 text-slate-700",
  },
};

export const MILESTONE_CATEGORY_META: Record<
  MilestoneCategory,
  { label: string; badgeClass: string }
> = {
  PRODUTO: {
    label: "Produto",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  COMERCIAL: {
    label: "Comercial",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  INFRAESTRUTURA: {
    label: "Infraestrutura",
    badgeClass: "border-slate-300 bg-slate-100 text-slate-800",
  },
  JURIDICO: {
    label: "Jurídico",
    badgeClass: "border-blue-200 bg-blue-50 text-blue-800",
  },
  FINANCEIRO: {
    label: "Financeiro",
    badgeClass: "border-teal-200 bg-teal-50 text-teal-800",
  },
};

export const MILESTONE_STATUS_META: Record<
  MilestoneStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  CONCLUIDO: {
    label: "Concluído",
    badgeClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
    dotClass: "bg-emerald-500",
  },
  EM_ANDAMENTO: {
    label: "Em Andamento",
    badgeClass: "border-amber-200 bg-amber-50 text-amber-700",
    dotClass: "bg-amber-500",
  },
};

export const AGREEMENT_TYPE_OPTIONS: InvestorAgreementType[] = [
  "MUTUO_CONVERSIVEL",
  "REVENUE_SHARE",
  "EMPRESTIMO_RETORNO_FIXO",
  "PARTICIPACAO",
];

export const CONTRIBUTION_STATUS_OPTIONS: ContributionStatus[] = [
  "CONFIRMADO",
  "PREVISTO",
];

export const EXPENSE_CATEGORY_OPTIONS: ExpenseCategory[] = [
  "INFRAESTRUTURA",
  "DESENVOLVIMENTO",
  "JURIDICO_INPI",
  "MARKETING_COMERCIAL",
  "OPERACIONAL",
  "OUTROS",
];

export const DOCUMENT_CATEGORY_OPTIONS: DocumentCategory[] = [
  "CONTRATO",
  "TERMO_ADITIVO",
  "RELATORIO",
  "BALANCETE",
  "OUTROS",
];

export const MILESTONE_CATEGORY_OPTIONS: MilestoneCategory[] = [
  "PRODUTO",
  "COMERCIAL",
  "INFRAESTRUTURA",
  "JURIDICO",
  "FINANCEIRO",
];

export const MILESTONE_STATUS_OPTIONS: MilestoneStatus[] = [
  "CONCLUIDO",
  "EM_ANDAMENTO",
];

const BRL_VALUE_FORMATTER = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatBRLDecimal(value: number | null | undefined): string {
  return BRL_VALUE_FORMATTER.format(Number.isFinite(value) ? Number(value) : 0);
}

export function decimalToNumber(
  value: Prisma.Decimal | string | number | null | undefined
): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(value.toString());
  return Number.isFinite(parsed) ? parsed : 0;
}

export function decimalToNullableNumber(
  value: Prisma.Decimal | string | number | null | undefined
): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value.toString());
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Converte string monetária/numérica BR ("15.000,50", "15000.50", "12,5") em string decimal canônica ("15000.50").
 * Retorna null quando vazio ou inválido.
 */
export function parseDecimalInput(
  raw: string | number | null | undefined,
  options?: { allowZero?: boolean; max?: number }
): string | null {
  if (raw === null || raw === undefined) return null;

  let num: number;
  if (typeof raw === "number") {
    num = raw;
  } else {
    const cleaned = raw.replace(/[R$%\s]/g, "").trim();
    if (!cleaned) return null;

    let normalized = cleaned;
    if (cleaned.includes(",") && cleaned.includes(".")) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else if (cleaned.includes(",")) {
      normalized = cleaned.replace(",", ".");
    }
    num = Number.parseFloat(normalized);
  }

  if (!Number.isFinite(num)) return null;
  if (options?.allowZero ? num < 0 : num <= 0) return null;
  if (options?.max !== undefined && num > options.max) return null;

  return num.toFixed(2);
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatPercentValue(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}%`;
}

export function formatDateTimeBR(
  date: Date | string | null | undefined
): string {
  if (!date) return "Nunca acessou";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}
