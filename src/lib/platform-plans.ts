// ============================================================================
// TABELA OFICIAL DE PLANOS E LIMITE DE MÉDICOS ATIVOS NA PLATAFORMA — FRdoc HQ
// ----------------------------------------------------------------------------
// Constante compartilhada entre rotas BFF (/api/plataforma/*), cliente VPS
// (platform-api.ts) e interface de Ambientes na Plataforma (/clinicas).
// ============================================================================

export type OfficialPlatformPlanValue =
  | "solo"
  | "essencial"
  | "pro"
  | "prime"
  | "enterprise"
  | "demo";

export interface PlatformPlanOption {
  value: OfficialPlatformPlanValue;
  label: "Solo" | "Essencial" | "Pro" | "Prime" | "Enterprise" | "Demo";
  /** Teto padrão de médicos ativos (`null` = personalizado / ilimitado / livre). */
  defaultMaxActiveDoctors: number | null;
  /** Rótulo curto exibido no seletor e no resumo de teto padrão dos modais. */
  defaultLimitLabel: string;
  /** Descrição compacta exibida ao lado do nome do plano no `<select>`. */
  optionHint: string;
  /** Rótulo compacto usado na tabela quando não há teto numérico definido. */
  unlimitedTableLabel: string;
}

export const PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND = 10_000;

export const CUSTOM_MAX_DOCTORS_HELPER_TEXT =
  "Deixe vazio para usar o teto padrão do plano (ou defina um número específico para Enterprise / médicos extras).";

export const PLATFORM_PLAN_OPTIONS: readonly PlatformPlanOption[] = [
  {
    value: "solo",
    label: "Solo",
    defaultMaxActiveDoctors: 1,
    defaultLimitLabel: "1 médico ativo",
    optionHint: "1 médico ativo",
    unlimitedTableLabel: "Livre",
  },
  {
    value: "essencial",
    label: "Essencial",
    defaultMaxActiveDoctors: 3,
    defaultLimitLabel: "3 médicos ativos",
    optionHint: "até 3 médicos",
    unlimitedTableLabel: "Livre",
  },
  {
    value: "pro",
    label: "Pro",
    defaultMaxActiveDoctors: 7,
    defaultLimitLabel: "7 médicos ativos",
    optionHint: "até 7 médicos",
    unlimitedTableLabel: "Livre",
  },
  {
    value: "prime",
    label: "Prime",
    defaultMaxActiveDoctors: 15,
    defaultLimitLabel: "15 médicos ativos",
    optionHint: "até 15 médicos",
    unlimitedTableLabel: "Livre",
  },
  {
    value: "enterprise",
    label: "Enterprise",
    defaultMaxActiveDoctors: null,
    defaultLimitLabel: "Livre / Sob consulta",
    optionHint: "Personalizado / Ilimitado",
    unlimitedTableLabel: "Livre / Sob consulta",
  },
  {
    value: "demo",
    label: "Demo",
    defaultMaxActiveDoctors: null,
    defaultLimitLabel: "Livre",
    optionHint: "Livre",
    unlimitedTableLabel: "Livre",
  },
] as const;

export const DEFAULT_PLATFORM_PLAN: OfficialPlatformPlanValue = "essencial";

const PLATFORM_PLAN_BY_VALUE: Record<
  OfficialPlatformPlanValue,
  PlatformPlanOption
> = {
  solo: PLATFORM_PLAN_OPTIONS[0],
  essencial: PLATFORM_PLAN_OPTIONS[1],
  pro: PLATFORM_PLAN_OPTIONS[2],
  prime: PLATFORM_PLAN_OPTIONS[3],
  enterprise: PLATFORM_PLAN_OPTIONS[4],
  demo: PLATFORM_PLAN_OPTIONS[5],
};

/**
 * Normaliza uma string de plano para um dos 6 identificadores oficiais
 * (`solo`, `essencial`, `pro`, `prime`, `enterprise`, `demo`), ou retorna `null`
 * caso seja um valor legado/desconhecido (ex.: `profissional`, `starter`).
 */
export function normalizeOfficialPlatformPlan(
  raw: string | null | undefined
): OfficialPlatformPlanValue | null {
  if (!raw) return null;
  const key = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (key in PLATFORM_PLAN_BY_VALUE) {
    return key as OfficialPlatformPlanValue;
  }
  return null;
}

/** Retorna a definição oficial do plano, ou `null` para valores legados. */
export function getPlatformPlanOption(
  raw: string | null | undefined
): PlatformPlanOption | null {
  const official = normalizeOfficialPlatformPlan(raw);
  return official ? PLATFORM_PLAN_BY_VALUE[official] : null;
}

/**
 * Normaliza o valor selecionado no `<select>` de plano:
 * mapeia qualquer variação de maiúsculas/minúsculas de um plano oficial para o
 * valor canônico, preservando valores legados como estão.
 */
export function resolvePlatformPlanSelectValue(
  raw: string | null | undefined,
  fallback: OfficialPlatformPlanValue = DEFAULT_PLATFORM_PLAN
): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return fallback;
  return normalizeOfficialPlatformPlan(trimmed) ?? trimmed;
}

/** Retorna o teto padrão de médicos ativos de um plano (`number | null`). */
export function getPlatformPlanDefaultLimit(
  raw: string | null | undefined
): number | null {
  return getPlatformPlanOption(raw)?.defaultMaxActiveDoctors ?? null;
}

/**
 * Extrai um inteiro positivo válido de `maxActiveDoctors`, ou retorna `null`.
 * Aceita número inteiro positivo ou string numérica inteira positiva.
 */
export function normalizeMaxActiveDoctorsValue(value: unknown): number | null {
  if (typeof value === "number") {
    if (
      Number.isInteger(value) &&
      value >= 1 &&
      value <= PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND
    ) {
      return value;
    }
    return null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number.parseInt(trimmed, 10);
      if (
        Number.isSafeInteger(parsed) &&
        parsed >= 1 &&
        parsed <= PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND
      ) {
        return parsed;
      }
    }
  }
  return null;
}

/** Formata o rótulo legível do nome do plano (oficial ou legado). */
export function formatPlatformPlanLabel(
  raw: string | null | undefined
): string {
  const official = getPlatformPlanOption(raw);
  if (official) return official.label;
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "—";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/** Formata contagem de médicos no singular/plural compacto. */
export function formatDoctorsLimitLabel(
  limit: number,
  options?: { withPrefix?: boolean }
): string {
  const withPrefix = options?.withPrefix ?? true;
  const unit = limit === 1 ? "médico" : "médicos";
  return withPrefix ? `Até ${limit} ${unit}` : `${limit} ${unit}`;
}

export interface PlatformPlanDisplayInfo {
  /** Valor normalizado (oficial em minúsculas ou legado preservado). */
  planValue: string;
  /** Nome de exibição (ex.: "Essencial", "Enterprise", "Demo"). */
  label: string;
  /** Teto efetivo em vigor (`number` ou `null` quando livre/ilimitado). */
  effectiveLimit: number | null;
  /** Teto padrão da tabela oficial (`number` ou `null`). */
  defaultLimit: number | null;
  /** Indica se existe limite personalizado diferente do padrão do plano. */
  isCustomLimit: boolean;
  /** Subtítulo compacto para a coluna Plano (ex.: "Até 3 médicos", "25 médicos", "Livre"). */
  limitSubtitle: string;
  /** Tooltip completo explicando plano e teto efetivo. */
  tooltip: string;
}

/**
 * Resolve como um ambiente deve ser exibido na coluna "Plano" da tabela
 * "Ambientes na Plataforma" e em filtros de busca.
 */
export function getPlatformPlanDisplay(
  rawPlan: string | null | undefined,
  rawMaxActiveDoctors: unknown
): PlatformPlanDisplayInfo {
  const option = getPlatformPlanOption(rawPlan);
  const planValue = option?.value ?? (rawPlan ?? "").trim();
  const label = formatPlatformPlanLabel(rawPlan);
  const defaultLimit = option?.defaultMaxActiveDoctors ?? null;
  const explicitLimit = normalizeMaxActiveDoctorsValue(rawMaxActiveDoctors);
  const effectiveLimit = explicitLimit ?? defaultLimit;
  const isCustomLimit =
    explicitLimit !== null && explicitLimit !== defaultLimit;

  let limitSubtitle: string;
  if (effectiveLimit !== null) {
    // Em Enterprise/Demo ou quando há limite customizado, "25 médicos" ou "Até 3 médicos" mantém a célula enxuta
    limitSubtitle =
      option?.value === "enterprise" || option?.value === "demo"
        ? formatDoctorsLimitLabel(effectiveLimit, { withPrefix: false })
        : formatDoctorsLimitLabel(effectiveLimit, { withPrefix: true });
  } else if (option?.value === "enterprise") {
    limitSubtitle = "Ilimitado";
  } else {
    limitSubtitle = "Livre";
  }

  let tooltip: string;
  if (effectiveLimit !== null) {
    const baseText = `Plano ${label} — teto efetivo de ${effectiveLimit} ${
      effectiveLimit === 1 ? "médico ativo" : "médicos ativos"
    }`;
    if (isCustomLimit) {
      tooltip =
        defaultLimit !== null
          ? `${baseText} (limite personalizado; padrão do plano: ${defaultLimit})`
          : `${baseText} (limite personalizado)`;
    } else {
      tooltip = `${baseText} (padrão do plano)`;
    }
  } else if (option?.value === "enterprise") {
    tooltip = `Plano ${label} — Personalizado / Ilimitado (sem limite fixo de médicos ativos)`;
  } else if (option?.value === "demo") {
    tooltip = `Plano ${label} — Livre (sem limite de médicos ativos)`;
  } else {
    tooltip = `Plano ${label} — sem limite numérico definido`;
  }

  return {
    planValue,
    label,
    effectiveLimit,
    defaultLimit,
    isCustomLimit,
    limitSubtitle,
    tooltip,
  };
}

/**
 * Calcula o valor inicial do input "Limite personalizado de médicos ativos"
 * ao abrir o modal de edição para um ambiente existente:
 * retorna string vazia quando o ambiente já usa o padrão do plano, ou o número
 * customizado como string quando diverge do padrão.
 */
export function getInitialCustomMaxDoctorsInput(
  rawPlan: string | null | undefined,
  rawMaxActiveDoctors: unknown
): string {
  const defaultLimit = getPlatformPlanDefaultLimit(rawPlan);
  const explicitLimit = normalizeMaxActiveDoctorsValue(rawMaxActiveDoctors);
  if (explicitLimit !== null && explicitLimit !== defaultLimit) {
    return String(explicitLimit);
  }
  return "";
}

/**
 * Valida o campo opcional "Limite personalizado de médicos ativos" no formulário
 * e resolve o valor efetivo `number | null` a ser enviado à VPS.
 */
export function resolveMaxActiveDoctorsForSubmit(
  rawPlan: string | null | undefined,
  customInput: string
): { ok: true; value: number | null } | { ok: false; error: string } {
  const trimmed = customInput.trim();
  if (!trimmed) {
    return { ok: true, value: getPlatformPlanDefaultLimit(rawPlan) };
  }

  if (!/^\d+$/.test(trimmed)) {
    return {
      ok: false,
      error:
        "O limite personalizado de médicos ativos deve ser um número inteiro positivo.",
    };
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < 1 ||
    parsed > PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND
  ) {
    return {
      ok: false,
      error: `O limite personalizado de médicos ativos deve estar entre 1 e ${PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND.toLocaleString("pt-BR")}.`,
    };
  }

  return { ok: true, value: parsed };
}
