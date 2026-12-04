import type {
  ClinicStatus,
  InfraType,
  InvoiceStatus,
  InvoiceType,
  PaymentMethod,
  PlanTier,
} from "@prisma/client";
import { getDaysDiffFromToday } from "@/lib/format";

export type OfficialPlanCode =
  | "SOLO"
  | "ESSENCIAL"
  | "PRO"
  | "PRIME"
  | "ENTERPRISE";

export interface OfficialPlanOption {
  code: OfficialPlanCode;
  dbTier: PlanTier;
  label: string;
  range: string;
  minDoctors: number;
  maxDoctors: number | null;
  setupFeeCents: number;
  monthlyFeeCents: number;
  annualFeeCents: number;
  isCustomPricing: boolean;
}

/**
 * Tabela Oficial de Planos FRdoc:
 * - Solo (1 médico ativo): Setup R$ 490 | Mensalidade R$ 490/mês | Anual (Setup isento) R$ 5.880/ano
 * - Essencial (2 a 3 médicos ativos): Setup R$ 790 | Mensalidade R$ 890/mês | Anual (Setup isento) R$ 10.680/ano
 * - Pro (4 a 7 médicos ativos): Setup R$ 1.190 | Mensalidade R$ 1.490/mês | Anual (Setup isento) R$ 17.880/ano
 * - Prime (8 a 15 médicos ativos): Setup R$ 1.890 | Mensalidade R$ 2.690/mês | Anual (Setup isento) R$ 32.280/ano
 * - Enterprise (Acima de 15 médicos ativos): Sob consulta (customizável)
 */
export const OFFICIAL_PLAN_OPTIONS: readonly OfficialPlanOption[] = [
  {
    code: "SOLO",
    dbTier: "SMALL",
    label: "Solo",
    range: "1 médico ativo",
    minDoctors: 1,
    maxDoctors: 1,
    setupFeeCents: 49_000,
    monthlyFeeCents: 49_000,
    annualFeeCents: 588_000,
    isCustomPricing: false,
  },
  {
    code: "ESSENCIAL",
    dbTier: "SMALL",
    label: "Essencial",
    range: "2 a 3 médicos ativos",
    minDoctors: 2,
    maxDoctors: 3,
    setupFeeCents: 79_000,
    monthlyFeeCents: 89_000,
    annualFeeCents: 1_068_000,
    isCustomPricing: false,
  },
  {
    code: "PRO",
    dbTier: "MEDIUM",
    label: "Pro",
    range: "4 a 7 médicos ativos",
    minDoctors: 4,
    maxDoctors: 7,
    setupFeeCents: 119_000,
    monthlyFeeCents: 149_000,
    annualFeeCents: 1_788_000,
    isCustomPricing: false,
  },
  {
    code: "PRIME",
    dbTier: "LARGE",
    label: "Prime",
    range: "8 a 15 médicos ativos",
    minDoctors: 8,
    maxDoctors: 15,
    setupFeeCents: 189_000,
    monthlyFeeCents: 269_000,
    annualFeeCents: 3_228_000,
    isCustomPricing: false,
  },
  {
    code: "ENTERPRISE",
    dbTier: "ENTERPRISE",
    label: "Enterprise",
    range: "Acima de 15 médicos ativos",
    minDoctors: 16,
    maxDoctors: null,
    setupFeeCents: 0,
    monthlyFeeCents: 0,
    annualFeeCents: 0,
    isCustomPricing: true,
  },
] as const;

export const OFFICIAL_PLAN_BY_CODE: Record<OfficialPlanCode, OfficialPlanOption> =
  {
    SOLO: OFFICIAL_PLAN_OPTIONS[0],
    ESSENCIAL: OFFICIAL_PLAN_OPTIONS[1],
    PRO: OFFICIAL_PLAN_OPTIONS[2],
    PRIME: OFFICIAL_PLAN_OPTIONS[3],
    ENTERPRISE: OFFICIAL_PLAN_OPTIONS[4],
  };

export interface PricingSuggestion {
  planCode: OfficialPlanCode;
  tier: PlanTier;
  tierLabel: string;
  tierRangeLabel: string;
  setupFeeCents: number;
  monthlyFeeCents: number;
  annualFeeCents: number;
  isCustomPricing: boolean;
  maxDoctorsInTier: number | null;
  isAtTierCeiling: boolean;
  nextTierLabel: string | null;
  formulaSummary: string;
}

export function calculateOfficialPricing(
  activeDoctorsInput: number
): PricingSuggestion {
  const doctors = Math.max(
    1,
    Math.trunc(Number.isFinite(activeDoctorsInput) ? activeDoctorsInput : 1)
  );

  if (doctors === 1) {
    return {
      planCode: "SOLO",
      tier: "SMALL",
      tierLabel: "Solo",
      tierRangeLabel: "1 médico ativo",
      setupFeeCents: 49_000,
      monthlyFeeCents: 49_000,
      annualFeeCents: 588_000,
      isCustomPricing: false,
      maxDoctorsInTier: 1,
      isAtTierCeiling: false,
      nextTierLabel: "Essencial",
      formulaSummary: "Plano Solo: R$ 490,00/mês (1 médico ativo)",
    };
  }

  if (doctors <= 3) {
    return {
      planCode: "ESSENCIAL",
      tier: "SMALL",
      tierLabel: "Essencial",
      tierRangeLabel: "2 a 3 médicos ativos",
      setupFeeCents: 79_000,
      monthlyFeeCents: 89_000,
      annualFeeCents: 1_068_000,
      isCustomPricing: false,
      maxDoctorsInTier: 3,
      isAtTierCeiling: doctors === 3,
      nextTierLabel: "Pro",
      formulaSummary: "Plano Essencial: R$ 890,00/mês (2 a 3 médicos ativos)",
    };
  }

  if (doctors <= 7) {
    return {
      planCode: "PRO",
      tier: "MEDIUM",
      tierLabel: "Pro",
      tierRangeLabel: "4 a 7 médicos ativos",
      setupFeeCents: 119_000,
      monthlyFeeCents: 149_000,
      annualFeeCents: 1_788_000,
      isCustomPricing: false,
      maxDoctorsInTier: 7,
      isAtTierCeiling: doctors === 7,
      nextTierLabel: "Prime",
      formulaSummary: "Plano Pro: R$ 1.490,00/mês (4 a 7 médicos ativos)",
    };
  }

  if (doctors <= 15) {
    return {
      planCode: "PRIME",
      tier: "LARGE",
      tierLabel: "Prime",
      tierRangeLabel: "8 a 15 médicos ativos",
      setupFeeCents: 189_000,
      monthlyFeeCents: 269_000,
      annualFeeCents: 3_228_000,
      isCustomPricing: false,
      maxDoctorsInTier: 15,
      isAtTierCeiling: doctors === 15,
      nextTierLabel: "Enterprise",
      formulaSummary: "Plano Prime: R$ 2.690,00/mês (8 a 15 médicos ativos)",
    };
  }

  return {
    planCode: "ENTERPRISE",
    tier: "ENTERPRISE",
    tierLabel: "Enterprise",
    tierRangeLabel: "Acima de 15 médicos ativos",
    setupFeeCents: 0,
    monthlyFeeCents: 0,
    annualFeeCents: 0,
    isCustomPricing: true,
    maxDoctorsInTier: null,
    isAtTierCeiling: false,
    nextTierLabel: null,
    formulaSummary: "Plano Enterprise: Sob consulta (acima de 15 médicos ativos)",
  };
}

/**
 * Resolve o plano oficial (Solo, Essencial, Pro, Prime, Enterprise) a partir do enum
 * salvo no banco (SMALL/MEDIUM/LARGE/ENTERPRISE ou nomes legados Pequena/Média/Grande)
 * combinado com a quantidade de médicos ativos — garantindo 100% de retrocompatibilidade.
 */
export function resolveClinicPlanCode(
  planTier: PlanTier | string | null | undefined,
  activeDoctors?: number | null
): OfficialPlanCode {
  const normalized = String(planTier ?? "")
    .trim()
    .toUpperCase();
  const docs =
    typeof activeDoctors === "number" && Number.isFinite(activeDoctors)
      ? Math.max(1, Math.trunc(activeDoctors))
      : null;

  if (normalized === "SOLO") return "SOLO";
  if (normalized === "ESSENCIAL") return "ESSENCIAL";
  if (normalized === "PRO") return "PRO";
  if (normalized === "PRIME") return "PRIME";
  if (normalized === "ENTERPRISE") return "ENTERPRISE";

  if (normalized === "SMALL" || normalized === "PEQUENA") {
    if (docs !== null && docs >= 2) return "ESSENCIAL";
    return "SOLO";
  }
  if (
    normalized === "MEDIUM" ||
    normalized === "MEDIA" ||
    normalized === "MÉDIA"
  ) {
    return "PRO";
  }
  if (normalized === "LARGE" || normalized === "GRANDE") {
    return "PRIME";
  }

  if (docs !== null) {
    return calculateOfficialPricing(docs).planCode;
  }
  return "SOLO";
}

export function getClinicPlanMeta(
  planTier: PlanTier | string | null | undefined,
  activeDoctors?: number | null
): OfficialPlanOption {
  const code = resolveClinicPlanCode(planTier, activeDoctors);
  return OFFICIAL_PLAN_BY_CODE[code];
}

export interface TierCeilingAlert {
  show: boolean;
  ratioLabel: string;
  message: string;
  nextTierLabel: string | null;
}

export function getTierCeilingAlert(
  planTier: PlanTier | string | null | undefined,
  activeDoctors: number
): TierCeilingAlert {
  const code = resolveClinicPlanCode(planTier, activeDoctors);

  if (code === "SOLO") {
    if (activeDoctors > 1) {
      return {
        show: true,
        ratioLabel: `${activeDoctors}/1`,
        message: `Acima do teto do plano Solo (${activeDoctors}/1) — revisar upgrade para Essencial`,
        nextTierLabel: "Essencial",
      };
    }
    return {
      show: false,
      ratioLabel: "",
      message: "",
      nextTierLabel: null,
    };
  }

  if (code === "ESSENCIAL" && activeDoctors >= 3) {
    return {
      show: true,
      ratioLabel: `${activeDoctors}/3`,
      message:
        activeDoctors === 3
          ? "Teto do plano Essencial (3/3) — potencial upgrade para Pro"
          : `Acima do teto do plano Essencial (${activeDoctors}/3) — revisar upgrade para Pro`,
      nextTierLabel: "Pro",
    };
  }

  if (code === "PRO" && activeDoctors >= 7) {
    return {
      show: true,
      ratioLabel: `${activeDoctors}/7`,
      message:
        activeDoctors === 7
          ? "Teto do plano Pro (7/7) — potencial upgrade para Prime"
          : `Acima do teto do plano Pro (${activeDoctors}/7) — revisar upgrade para Prime`,
      nextTierLabel: "Prime",
    };
  }

  if (code === "PRIME" && activeDoctors >= 15) {
    return {
      show: true,
      ratioLabel: `${activeDoctors}/15`,
      message:
        activeDoctors === 15
          ? "Teto do plano Prime (15/15) — potencial upgrade para Enterprise"
          : `Acima do teto do plano Prime (${activeDoctors}/15) — revisar upgrade para Enterprise`,
      nextTierLabel: "Enterprise",
    };
  }

  return {
    show: false,
    ratioLabel: "",
    message: "",
    nextTierLabel: null,
  };
}

/**
 * Fallback de labels por enum PlanTier do banco (mantido por compatibilidade).
 * Prefira getClinicPlanMeta(planTier, activeDoctors) para distinguir Solo vs Essencial.
 */
export const PLAN_TIER_LABELS: Record<
  PlanTier,
  { label: string; range: string }
> = {
  SMALL: { label: "Solo / Essencial", range: "1–3 médicos" },
  MEDIUM: { label: "Pro", range: "4–7 médicos" },
  LARGE: { label: "Prime", range: "8–15 médicos" },
  ENTERPRISE: { label: "Enterprise", range: "16+ médicos" },
};

export const CLINIC_STATUS_META: Record<
  ClinicStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  PRE_CADASTRO: {
    label: "Pré-cadastro",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dotClass: "bg-indigo-500",
  },
  ACTIVE: {
    label: "Ativa",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  ONBOARDING: {
    label: "Implantação",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    dotClass: "bg-sky-500",
  },
  DELINQUENT: {
    label: "Inadimplente",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
  PAUSED: {
    label: "Pausada",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  CANCELED: {
    label: "Cancelada",
    badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
    dotClass: "bg-slate-400",
  },
};

export const DEFAULT_INFRA_TYPE: InfraType = "ORACLE_ALWAYS_FREE";

/**
 * Rótulos oficiais da arquitetura atual (VPS Docker com banco isolado por clínica),
 * preservando compatibilidade total com os valores legados do enum InfraType no PostgreSQL
 * sem necessidade de migração destrutiva.
 */
export const INFRA_TYPE_LABELS: Record<InfraType, string> = {
  ORACLE_ALWAYS_FREE: "VPS Docker (Banco Isolado)",
  ORACLE_DEDICATED_VM: "VPS Dedicada",
  PAID_DEDICATED_DB: "Banco Pago Dedicado",
};

const INFRA_LABEL_LOOKUP: Record<string, string> = {
  oracle_always_free: INFRA_TYPE_LABELS.ORACLE_ALWAYS_FREE,
  oracle_dedicated_vm: INFRA_TYPE_LABELS.ORACLE_DEDICATED_VM,
  paid_dedicated_db: INFRA_TYPE_LABELS.PAID_DEDICATED_DB,
  "oracle always free": INFRA_TYPE_LABELS.ORACLE_ALWAYS_FREE,
  "vm oracle dedicada": INFRA_TYPE_LABELS.ORACLE_DEDICATED_VM,
  "vps docker (banco isolado)": INFRA_TYPE_LABELS.ORACLE_ALWAYS_FREE,
  "vps dedicada": INFRA_TYPE_LABELS.ORACLE_DEDICATED_VM,
  "banco pago dedicado": INFRA_TYPE_LABELS.PAID_DEDICATED_DB,
};

export function getInfraTypeLabel(
  infraType: InfraType | string | null | undefined
): string {
  if (!infraType) return INFRA_TYPE_LABELS[DEFAULT_INFRA_TYPE];
  if (infraType in INFRA_TYPE_LABELS) {
    return INFRA_TYPE_LABELS[infraType as InfraType];
  }
  const normalized = infraType.trim().toLowerCase();
  if (normalized in INFRA_LABEL_LOOKUP) {
    return INFRA_LABEL_LOOKUP[normalized];
  }
  if (normalized.includes("oracle")) {
    return normalized.includes("dedicad") || normalized.includes("dedicated")
      ? INFRA_TYPE_LABELS.ORACLE_DEDICATED_VM
      : INFRA_TYPE_LABELS.ORACLE_ALWAYS_FREE;
  }
  return INFRA_TYPE_LABELS[DEFAULT_INFRA_TYPE];
}

export const INVOICE_TYPE_LABELS: Record<InvoiceType, string> = {
  MONTHLY: "Mensalidade",
  SETUP: "Setup Inicial",
  MIGRATION: "Migração de Base",
  EXTRA_TRAINING: "Treinamento Extra",
  PDF_CUSTOMIZATION: "Personalização de PDF",
  OTHER_SERVICE: "Serviço Opcional",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  PIX: "PIX",
  BOLETO: "Boleto",
  CARD: "Cartão",
  TRANSFER: "Transferência",
};

export type InvoiceDisplayStatus =
  | "PAID"
  | "OPEN"
  | "DUE_SOON"
  | "OVERDUE"
  | "CANCELED";

export function computeInvoiceDisplayStatus(
  status: InvoiceStatus,
  dueDate: Date | string
): {
  displayStatus: InvoiceDisplayStatus;
  daysDiff: number;
  label: string;
  badgeClass: string;
  dotClass: string;
} {
  const daysDiff = getDaysDiffFromToday(dueDate);

  if (status === "PAID") {
    return {
      displayStatus: "PAID",
      daysDiff,
      label: "Pago",
      badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dotClass: "bg-emerald-500",
    };
  }

  if (status === "CANCELED") {
    return {
      displayStatus: "CANCELED",
      daysDiff,
      label: "Cancelado",
      badgeClass: "bg-slate-100 text-slate-600 border-slate-200",
      dotClass: "bg-slate-400",
    };
  }

  if (daysDiff < 0) {
    const overdueDays = Math.abs(daysDiff);
    return {
      displayStatus: "OVERDUE",
      daysDiff,
      label:
        overdueDays === 1
          ? "Atrasado (1 dia)"
          : `Atrasado (${overdueDays} dias)`,
      badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
      dotClass: "bg-rose-500",
    };
  }

  if (daysDiff <= 3) {
    return {
      displayStatus: "DUE_SOON",
      daysDiff,
      label:
        daysDiff === 0
          ? "Vence hoje"
          : daysDiff === 1
            ? "Vence amanhã"
            : `Vence em ${daysDiff} dias`,
      badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
      dotClass: "bg-amber-500",
    };
  }

  return {
    displayStatus: "OPEN",
    daysDiff,
    label: "Em Aberto",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    dotClass: "bg-sky-500",
  };
}
