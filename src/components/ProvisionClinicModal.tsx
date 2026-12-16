"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  MapPin,
  PenLine,
  RefreshCw,
  Rocket,
  Search,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { ClinicRecord } from "@/components/ClinicModal";
import { ClinicLogoUpload } from "@/components/ClinicLogoUpload";
import {
  buildTenantLookupMaps,
  digitsOnly,
  mapPlanTierToPlatformPlan,
  normalizeSearchText,
  PLATFORM_PLAN_OPTIONS,
  RESERVED_PLATFORM_SLUGS,
  resolveClinicProvisioningState,
  sanitizeSlugInput,
  sanitizeSubdomainToSlug,
  suggestSlugFromClinic,
  suggestSlugFromClinicName,
  validatePlatformSlug,
} from "@/lib/clinic-provisioning";
import {
  DEFAULT_PRIMARY_COLOR,
  formatHexColorInput,
  normalizeHexColor,
  toColorPickerValue,
} from "@/lib/color";
import { validateLogoValue } from "@/lib/logo";
import type {
  HqProvisionClinicPayload,
  HqProvisionClinicResponse,
  PlatformTenant,
} from "@/lib/platform-api";
import {
  CUSTOM_MAX_DOCTORS_HELPER_TEXT,
  DEFAULT_PLATFORM_PLAN,
  formatDoctorsLimitLabel,
  getPlatformPlanOption,
  PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND,
  resolveMaxActiveDoctorsForSubmit,
} from "@/lib/platform-plans";
import { CLINIC_STATUS_META, getClinicPlanMeta } from "@/lib/pricing";

export {
  PLATFORM_PLAN_OPTIONS,
  RESERVED_PLATFORM_SLUGS,
  sanitizeSubdomainToSlug,
  validatePlatformSlug,
};

type ProvisionMode = "import" | "manual";

interface ApiErrorState {
  code: string;
  message: string;
  status: number;
  upstreamStatus?: number | null;
}

function getPendingClinicPriority(status: ClinicRecord["status"]): number {
  switch (status) {
    case "PRE_CADASTRO":
      return 0;
    case "ONBOARDING":
      return 1;
    case "ACTIVE":
      return 2;
    case "DELINQUENT":
      return 3;
    case "PAUSED":
      return 4;
    case "CANCELED":
      return 5;
    default:
      return 6;
  }
}

export function ProvisionClinicModal({
  open,
  clinic,
  clinics,
  tenants = [],
  onClose,
  onProvisioned,
}: {
  open: boolean;
  clinic?: ClinicRecord | null;
  clinics?: ClinicRecord[];
  tenants?: PlatformTenant[];
  onClose: () => void;
  onProvisioned: (
    tenant: PlatformTenant,
    response?: HqProvisionClinicResponse
  ) => void;
}) {
  const wasOpenRef = useRef(false);

  const [mode, setMode] = useState<ProvisionMode>("import");
  const [selectedClinic, setSelectedClinic] = useState<ClinicRecord | null>(
    null
  );
  const [showClinicPicker, setShowClinicPicker] = useState(true);
  const [clinicSearch, setClinicSearch] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);

  const [fetchedClinics, setFetchedClinics] = useState<ClinicRecord[]>([]);
  const [loadingClinics, setLoadingClinics] = useState(false);

  const [nome, setNome] = useState("");
  const [slug, setSlug] = useState("");
  const [plano, setPlano] = useState<string>(DEFAULT_PLATFORM_PLAN);
  const [customMaxDoctors, setCustomMaxDoctors] = useState("");
  const [corPrimaria, setCorPrimaria] = useState(DEFAULT_PRIMARY_COLOR);
  const [pickerColor, setPickerColor] = useState(() =>
    toColorPickerValue(DEFAULT_PRIMARY_COLOR)
  );
  const [whatsapp, setWhatsapp] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoProcessing, setLogoProcessing] = useState(false);
  const [logoResetKey, setLogoResetKey] = useState(0);

  const [diretoriaNome, setDiretoriaNome] = useState("");
  const [diretoriaEmail, setDiretoriaEmail] = useState("");
  const [diretoriaSenha, setDiretoriaSenha] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiErrorState | null>(null);
  const [result, setResult] = useState<HqProvisionClinicResponse | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const resetFormFields = useCallback((resetLogo = true) => {
    setNome("");
    setSlug("");
    setPlano(DEFAULT_PLATFORM_PLAN);
    setCustomMaxDoctors("");
    setCorPrimaria(DEFAULT_PRIMARY_COLOR);
    setPickerColor(toColorPickerValue(DEFAULT_PRIMARY_COLOR));
    setWhatsapp("");
    setDiretoriaNome("");
    setDiretoriaEmail("");
    setDiretoriaSenha("");
    if (resetLogo) {
      setLogoUrl("");
      setLogoResetKey((prev) => prev + 1);
    }
  }, []);

  const applyClinicToForm = useCallback((target: ClinicRecord) => {
    const displayName =
      target.name?.trim() || target.legalName?.trim() || "";
    setNome(displayName);
    setSlug(suggestSlugFromClinic(target));
    setPlano(mapPlanTierToPlatformPlan(target.planTier, target.activeDoctors));
    setCustomMaxDoctors("");
    setCorPrimaria(DEFAULT_PRIMARY_COLOR);
    setPickerColor(toColorPickerValue(DEFAULT_PRIMARY_COLOR));
    setWhatsapp(target.whatsapp?.trim() ?? "");
    setLogoUrl(target.logoUrl?.trim() ?? "");
    setLogoResetKey((prev) => prev + 1);
    setDiretoriaNome(
      target.responsibleName?.trim() || target.legalRepName?.trim() || ""
    );
    setDiretoriaEmail(target.email?.trim() ?? "");
    setDiretoriaSenha("");
  }, []);

  // Inicializa o estado apenas na transição fechado -> aberto (evita apagar a tela de senha única quando a lista de clínicas recarrega no fundo)
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }

    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    setSubmitting(false);
    setLogoProcessing(false);
    setValidationError(null);
    setApiError(null);
    setResult(null);
    setCopiedField(null);
    setClinicSearch("");
    setOnlyPending(false);

    if (clinic) {
      setMode("import");
      setSelectedClinic(clinic);
      setShowClinicPicker(false);
      applyClinicToForm(clinic);
    } else {
      setMode("import");
      setSelectedClinic(null);
      setShowClinicPicker(true);
      resetFormFields(true);
    }
  }, [open, clinic, applyClinicToForm, resetFormFields]);

  // Fallback para carregar clínicas do HQ caso o modal seja usado sem prop `clinics`
  useEffect(() => {
    if (!open || clinics !== undefined) return;
    let active = true;
    setLoadingClinics(true);
    fetch("/api/clinics", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.clinics)) {
          setFetchedClinics(data.clinics as ClinicRecord[]);
        }
      })
      .catch(() => {
        // Silencioso: modo manual permanece 100% disponível
      })
      .finally(() => {
        if (active) setLoadingClinics(false);
      });

    return () => {
      active = false;
    };
  }, [open, clinics]);

  const availableClinics = useMemo(() => {
    const base = clinics ?? fetchedClinics;
    if (clinic && !base.some((c) => c.id === clinic.id)) {
      return [clinic, ...base];
    }
    return base;
  }, [clinics, fetchedClinics, clinic]);

  const tenantLookups = useMemo(
    () => buildTenantLookupMaps(tenants),
    [tenants]
  );

  const annotatedClinics = useMemo(() => {
    const items = availableClinics.map((item) => ({
      clinic: item,
      provisioning: resolveClinicProvisioningState(item, tenantLookups),
    }));

    return items.sort((a, b) => {
      if (a.provisioning.isProvisioned !== b.provisioning.isProvisioned) {
        return a.provisioning.isProvisioned ? 1 : -1;
      }
      if (!a.provisioning.isProvisioned) {
        const prioDiff =
          getPendingClinicPriority(a.clinic.status) -
          getPendingClinicPriority(b.clinic.status);
        if (prioDiff !== 0) return prioDiff;
      }
      return a.clinic.name.localeCompare(b.clinic.name, "pt-BR");
    });
  }, [availableClinics, tenantLookups]);

  const clinicCounts = useMemo(() => {
    let pending = 0;
    let provisioned = 0;
    for (const item of annotatedClinics) {
      if (item.provisioning.isProvisioned) {
        provisioned += 1;
      } else {
        pending += 1;
      }
    }
    return { total: annotatedClinics.length, pending, provisioned };
  }, [annotatedClinics]);

  const filteredClinicItems = useMemo(() => {
    const qText = normalizeSearchText(clinicSearch);
    const qDigits = digitsOnly(clinicSearch);

    return annotatedClinics.filter(({ clinic: c, provisioning }) => {
      if (onlyPending && provisioning.isProvisioned) return false;
      if (!qText && !qDigits) return true;

      const textHit =
        normalizeSearchText(c.name).includes(qText) ||
        normalizeSearchText(c.legalName).includes(qText) ||
        normalizeSearchText(c.responsibleName).includes(qText) ||
        normalizeSearchText(c.email).includes(qText) ||
        normalizeSearchText(c.subdomain).includes(qText) ||
        normalizeSearchText(c.platformSlug).includes(qText);

      if (textHit) return true;
      if (qDigits && digitsOnly(c.cnpj).includes(qDigits)) return true;

      return false;
    });
  }, [annotatedClinics, clinicSearch, onlyPending]);

  const selectedClinicProvisioning = useMemo(() => {
    if (!selectedClinic) return null;
    return resolveClinicProvisioningState(selectedClinic, tenantLookups);
  }, [selectedClinic, tenantLookups]);

  const isSelectedClinicAlreadyProvisioned = Boolean(
    !result && selectedClinic && selectedClinicProvisioning?.isProvisioned
  );

  const normalizedSlug = useMemo(
    () => slug.trim().toLowerCase().replace(/-+$/g, ""),
    [slug]
  );

  const liveSlugWarning = useMemo(() => {
    if (!slug.trim()) return null;
    return validatePlatformSlug(normalizedSlug);
  }, [slug, normalizedSlug]);

  const suggestedSlugFromCurrentName = useMemo(
    () => suggestSlugFromClinicName(nome),
    [nome]
  );

  const hasAnyManualContent = Boolean(
    nome.trim() ||
      slug.trim() ||
      customMaxDoctors.trim() ||
      whatsapp.trim() ||
      diretoriaNome.trim() ||
      diretoriaEmail.trim() ||
      diretoriaSenha.trim() ||
      logoUrl.trim()
  );

  const selectedPlanOption = useMemo(
    () => getPlatformPlanOption(plano),
    [plano]
  );

  const resolvedLimitPreview = useMemo(
    () => resolveMaxActiveDoctorsForSubmit(plano, customMaxDoctors),
    [plano, customMaxDoctors]
  );

  function handleSelectClinic(picked: ClinicRecord) {
    const state = resolveClinicProvisioningState(picked, tenantLookups);
    if (state.isProvisioned) return;

    setMode("import");
    setSelectedClinic(picked);
    setShowClinicPicker(false);
    setClinicSearch("");
    setValidationError(null);
    setApiError(null);
    applyClinicToForm(picked);
  }

  function handleClearSelection() {
    setSelectedClinic(null);
    setShowClinicPicker(true);
    setValidationError(null);
    setApiError(null);
    resetFormFields(true);
  }

  function handleSwitchMode(nextMode: ProvisionMode) {
    if (nextMode === mode) return;
    setValidationError(null);
    setApiError(null);

    if (nextMode === "manual") {
      setMode("manual");
      setSelectedClinic(null);
      setShowClinicPicker(false);
    } else {
      setMode("import");
      setShowClinicPicker(!selectedClinic);
    }
  }

  function handleColorPickerChange(rawValue: string) {
    const normalized = normalizeHexColor(rawValue);
    if (!normalized) return;
    setCorPrimaria(normalized);
    setPickerColor(normalized.toLowerCase());
    setValidationError(null);
  }

  function handleColorTextChange(rawValue: string) {
    const formatted = formatHexColorInput(rawValue);
    setCorPrimaria(formatted);
    const valid = normalizeHexColor(formatted);
    if (valid) {
      setPickerColor(valid.toLowerCase());
    }
    setValidationError(null);
  }

  function handleColorTextBlur() {
    const valid = normalizeHexColor(corPrimaria);
    if (valid) {
      setCorPrimaria(valid);
      setPickerColor(valid.toLowerCase());
    }
  }

  if (!open) return null;

  const previewSlug = normalizedSlug || "<slug>";
  const painelPreviewUrl = `https://${previewSlug}.frdoc.com.br`;
  const pwaPreviewUrl = `https://app-${previewSlug}.frdoc.com.br`;

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => {
        setCopiedField((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // Ignora caso área de transferência esteja bloqueada pelo navegador
    }
  }

  function buildWhatsAppSummary(res: HqProvisionClinicResponse): string {
    const senhaLinha = res.diretoria.senha_temporaria
      ? `🔑 *Senha Temporária:* ${res.diretoria.senha_temporaria} _(exibição única — troca obrigatória no 1º acesso)_`
      : `🔑 *Senha Inicial:* Definida no provisionamento _(troca obrigatória no 1º acesso)_`;

    return [
      `✅ *Ambiente FRdoc Provisionado — ${res.tenant.nome}*`,
      ``,
      `🌐 *Painel Clínico (Web):*`,
      `${res.urls.painel}`,
      ``,
      `📱 *App PWA do Paciente (Web Instalável):*`,
      `${res.urls.app_paciente}`,
      ``,
      `👤 *Acesso Inicial da Diretoria:*`,
      `• *Responsável:* ${res.diretoria.nome}`,
      `• *E-mail:* ${res.diretoria.email}`,
      `• ${senhaLinha}`,
      ``,
      `Ambiente 100% Web + PWA instalável direto pelo navegador, com banco de dados isolado (${res.tenant.db_name}).`,
    ].join("\n");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (logoProcessing) return;
    setValidationError(null);
    setApiError(null);

    if (isSelectedClinicAlreadyProvisioned) {
      setValidationError(
        "A clínica selecionada já possui ambiente provisionado. Escolha uma clínica pendente ou mude para preenchimento manual."
      );
      return;
    }

    const finalSlug = normalizedSlug;
    const slugErr = validatePlatformSlug(finalSlug);
    if (slugErr) {
      setValidationError(slugErr);
      return;
    }

    if (nome.trim().length < 2) {
      setValidationError("Informe o nome da clínica (mínimo de 2 caracteres).");
      return;
    }

    const normalizedColor = corPrimaria.trim()
      ? normalizeHexColor(corPrimaria)
      : DEFAULT_PRIMARY_COLOR;
    if (!normalizedColor) {
      setValidationError(
        "A cor primária deve estar no formato hexadecimal #RRGGBB."
      );
      return;
    }

    if (diretoriaNome.trim().length < 2) {
      setValidationError("Informe o nome do responsável da Diretoria.");
      return;
    }

    if (!diretoriaEmail.trim() || !diretoriaEmail.includes("@")) {
      setValidationError("Informe um e-mail válido para o acesso da Diretoria.");
      return;
    }

    if (diretoriaSenha.trim() && diretoriaSenha.trim().length < 8) {
      setValidationError("A senha personalizada deve ter pelo menos 8 caracteres.");
      return;
    }

    const maxDoctorsResolution = resolveMaxActiveDoctorsForSubmit(
      plano,
      customMaxDoctors
    );
    if (!maxDoctorsResolution.ok) {
      setValidationError(maxDoctorsResolution.error);
      return;
    }

    const cleanLogoUrl = logoUrl.trim();
    if (cleanLogoUrl) {
      const logoErr = validateLogoValue(cleanLogoUrl);
      if (logoErr) {
        setValidationError(logoErr);
        return;
      }
    }

    const payload: HqProvisionClinicPayload = {
      ...(mode === "import" && selectedClinic
        ? { clinicId: selectedClinic.id }
        : {}),
      slug: finalSlug,
      nome: nome.trim(),
      plan: plano,
      plano,
      maxActiveDoctors: maxDoctorsResolution.value,
      cor_primaria: normalizedColor,
      whatsapp: whatsapp.trim() || undefined,
      logo_url: cleanLogoUrl || undefined,
      diretoria: {
        nome: diretoriaNome.trim(),
        email: diretoriaEmail.trim().toLowerCase(),
        senha: diretoriaSenha.trim() || undefined,
      },
    };

    setSubmitting(true);
    try {
      const res = await fetch("/api/plataforma/provisionar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 201 && data?.sucesso) {
        const created = data as HqProvisionClinicResponse;
        setSlug(finalSlug);
        setResult(created);
        onProvisioned(created.tenant, created);
        return;
      }

      // NUNCA redireciona para /login nem encerra a sessão do HQ em 401 da plataforma
      setApiError({
        status: res.status,
        upstreamStatus:
          typeof data?.upstreamStatus === "number" ? data.upstreamStatus : null,
        code: typeof data?.code === "string" ? data.code : "PLATFORM_ERROR",
        message:
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : `Não foi possível concluir o provisionamento na plataforma (HTTP ${res.status}).`,
      });
    } catch {
      setApiError({
        status: 503,
        code: "PLATFORM_OFFLINE",
        message:
          "Plataforma offline ou inacessível no momento. Verifique a conexão e tente novamente.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  const tabelasCriadas =
    result?.metricas?.tabelas ??
    result?.metricas?.total_tabelas ??
    result?.metricas?.tables ??
    41;
  const alimentosCriados =
    result?.metricas?.alimentos ??
    result?.metricas?.alimentos_taco ??
    result?.metricas?.taco ??
    1437;
  const examesCriados =
    result?.metricas?.exames ??
    result?.metricas?.catalogo_exames ??
    125;
  const pacientesCriados = result?.metricas?.pacientes ?? 0;

  const activeClinicLabel = selectedClinic?.name ?? clinic?.name ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-xs sm:items-center">
      <div className="my-6 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              {result ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <Rocket className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {result
                  ? "Credenciais de Entrega — Ambiente Provisionado"
                  : activeClinicLabel
                    ? `Provisionar Ambiente — ${activeClinicLabel}`
                    : "Provisionar Novo Ambiente na Plataforma"}
              </h2>
              <p className="text-xs text-slate-500">
                {result
                  ? "Exibição única das credenciais iniciais e confirmação do banco isolado."
                  : "Criação automatizada de banco PostgreSQL dedicado, catálogo clínico e acesso da Diretoria."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {result ? (
          /* ================= TELA DE CREDENCIAIS DE ENTREGA (201) ================= */
          <div className="space-y-5 p-6">
            {/* Confirmação ou aviso do vínculo automático no HQ */}
            {result.hqSync?.synced === true && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-semibold">
                    Clínica vinculada automaticamente no FRdoc HQ (sem duplicidade)
                  </p>
                  <p className="mt-0.5 text-emerald-800">
                    O registro{" "}
                    <strong>{result.linkedClinic?.name ?? result.tenant.nome}</strong>{" "}
                    foi atualizado com subdomínio{" "}
                    <span className="font-mono font-semibold">
                      {result.linkedClinic?.subdomain ??
                        `${result.tenant.slug}.frdoc.com.br`}
                    </span>
                    , referência do ambiente e data de provisionamento.
                  </p>
                </div>
              </div>
            )}

            {result.hqSync?.synced === false && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">
                    Ambiente criado na VPS, mas vínculo no HQ requer atenção
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    {result.hqSync.warning}
                  </p>
                </div>
              </div>
            )}

            {/* Alerta amarelo de exibição única */}
            <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Atenção: Exibição única da Senha Temporária
                </p>
                <p className="text-amber-800">
                  Copie e envie as credenciais abaixo antes de fechar esta janela. Por segurança, a senha inicial não é armazenada em texto puro e exigirá{" "}
                  <strong>troca obrigatória no 1º acesso</strong>.
                </p>
              </div>
            </div>

            {/* Itens individuais com botão Copiar */}
            <div className="space-y-2.5">
              {/* Painel Web */}
              <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    Painel Clínico (Web)
                  </p>
                  <a
                    href={result.urls.painel}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1.5 truncate font-mono font-mono-num text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    <span>{result.urls.painel}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("painel", result.urls.painel)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {copiedField === "painel" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      Copiar
                    </>
                  )}
                </button>
              </div>

              {/* App PWA do Paciente */}
              <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    App PWA do Paciente (Instalável via Navegador)
                  </p>
                  <a
                    href={result.urls.app_paciente}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1.5 truncate font-mono font-mono-num text-xs font-semibold text-sky-700 hover:underline"
                  >
                    <span>{result.urls.app_paciente}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("pwa", result.urls.app_paciente)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {copiedField === "pwa" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      Copiar
                    </>
                  )}
                </button>
              </div>

              {/* E-mail da Diretoria */}
              <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    E-mail da Diretoria ({result.diretoria.nome})
                  </p>
                  <p className="mt-0.5 truncate font-mono font-mono-num text-xs font-semibold text-slate-900">
                    {result.diretoria.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("email", result.diretoria.email)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {copiedField === "email" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      Copiar
                    </>
                  )}
                </button>
              </div>

              {/* Senha Temporária */}
              <div className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-amber-700" />
                    <p className="text-[11px] font-semibold tracking-wider text-amber-900 uppercase">
                      Senha Temporária (Exibição Única)
                    </p>
                    <span className="rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                      Troca obrigatória no 1º acesso
                    </span>
                  </div>
                  <p className="mt-1 font-mono font-mono-num text-sm font-bold text-slate-900">
                    {result.diretoria.senha_temporaria ??
                      "(Senha definida manualmente no formulário)"}
                  </p>
                </div>
                {result.diretoria.senha_temporaria && (
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        "senha",
                        result.diretoria.senha_temporaria ?? ""
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                  >
                    {copiedField === "senha" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-amber-700" />
                        Copiar
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Métricas do Banco Criado */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Database className="h-3.5 w-3.5 text-emerald-600" />
                  Infraestrutura & Seed Inicial Concluídos
                </span>
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono font-mono-num text-xs font-semibold text-slate-800">
                  {result.tenant.db_name}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-mono font-mono-num text-sm font-semibold text-slate-900">
                    {tabelasCriadas}
                  </p>
                  <p className="text-[11px] text-slate-500">tabelas criadas</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-mono font-mono-num text-sm font-semibold text-slate-900">
                    {alimentosCriados.toLocaleString("pt-BR")}
                  </p>
                  <p className="text-[11px] text-slate-500">alimentos TACO</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-mono font-mono-num text-sm font-semibold text-slate-900">
                    {examesCriados.toLocaleString("pt-BR")}
                  </p>
                  <p className="text-[11px] text-slate-500">exames padrão</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-mono font-mono-num text-sm font-semibold text-emerald-600">
                    {pacientesCriados}
                  </p>
                  <p className="text-[11px] text-slate-500">pacientes (limpo)</p>
                </div>
              </div>
            </div>

            {/* Footer de Entrega */}
            <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Concluir e Fechar
              </button>

              <button
                type="button"
                onClick={() =>
                  void copyText("whatsapp_summary", buildWhatsAppSummary(result))
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
              >
                {copiedField === "whatsapp_summary" ? (
                  <>
                    <Check className="h-4 w-4" />
                    Resumo Copiado para o WhatsApp!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copiar Resumo Completo para WhatsApp
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          /* ================= FORMULÁRIO DE PROVISIONAMENTO ================= */
          <form onSubmit={handleSubmit} className="space-y-5 p-6">
            {/* Bloco Superior: Origem dos Dados (Importar do HQ vs Preencher manualmente) */}
            <div className="space-y-3 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-xs font-semibold tracking-wider text-slate-700 uppercase">
                    Origem do Cadastro
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Importe uma clínica do HQ para preenchimento automático e vínculo sem duplicidade.
                  </p>
                </div>

                <div className="inline-flex self-start rounded-lg border border-slate-200 bg-white p-0.5 sm:self-auto">
                  <button
                    type="button"
                    onClick={() => handleSwitchMode("import")}
                    disabled={submitting}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                      mode === "import"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    <span>Importar do HQ</span>
                    {clinicCounts.pending > 0 && (
                      <span
                        className={`rounded px-1.5 py-0.2 font-mono font-mono-num text-[10px] ${
                          mode === "import"
                            ? "bg-emerald-700/80 text-white"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {clinicCounts.pending}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSwitchMode("manual")}
                    disabled={submitting}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                      mode === "manual"
                        ? "bg-slate-900 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                    }`}
                  >
                    <PenLine className="h-3.5 w-3.5" />
                    <span>Preencher manualmente</span>
                  </button>
                </div>
              </div>

              {mode === "import" ? (
                <div className="space-y-3">
                  {/* Cartão da clínica selecionada */}
                  {selectedClinic && (
                    <div
                      className={`rounded-xl border bg-white p-3.5 shadow-2xs ${
                        isSelectedClinicAlreadyProvisioned
                          ? "border-amber-300"
                          : "border-emerald-200"
                      }`}
                    >
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                isSelectedClinicAlreadyProvisioned
                                  ? "border-amber-200 bg-amber-50 text-amber-800"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700"
                              }`}
                            >
                              {isSelectedClinicAlreadyProvisioned ? (
                                <Lock className="h-3 w-3" />
                              ) : (
                                <Link2 className="h-3 w-3" />
                              )}
                              {isSelectedClinicAlreadyProvisioned
                                ? "Clínica já possui ambiente vinculado"
                                : "Importada do HQ · Vínculo automático"}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                CLINIC_STATUS_META[selectedClinic.status]
                                  .badgeClass
                              }`}
                            >
                              {CLINIC_STATUS_META[selectedClinic.status].label}
                            </span>
                          </div>

                          <p className="truncate text-sm font-semibold text-slate-900">
                            {selectedClinic.name}
                          </p>
                          {selectedClinic.legalName &&
                            selectedClinic.legalName.trim() !==
                              selectedClinic.name.trim() && (
                              <p className="truncate text-[11px] text-slate-500">
                                Razão Social: {selectedClinic.legalName}
                              </p>
                            )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setShowClinicPicker((prev) => !prev)
                            }
                            disabled={submitting}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                          >
                            <RefreshCw className="h-3 w-3 text-slate-500" />
                            {showClinicPicker ? "Fechar lista" : "Trocar clínica"}
                          </button>
                          <button
                            type="button"
                            onClick={handleClearSelection}
                            disabled={submitting}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                          >
                            <X className="h-3 w-3" />
                            Limpar
                          </button>
                        </div>
                      </div>

                      {/* Resumo cadastral da clínica importada */}
                      <div className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 border-t border-slate-100 pt-2.5 text-[11px] text-slate-600 sm:grid-cols-2">
                        <div className="truncate">
                          <span className="font-medium text-slate-400">
                            CNPJ:{" "}
                          </span>
                          <span className="font-mono font-mono-num text-slate-700">
                            {selectedClinic.cnpj || "Não informado"}
                          </span>
                        </div>
                        <div className="truncate">
                          <span className="font-medium text-slate-400">
                            Plano HQ:{" "}
                          </span>
                          <span className="font-medium text-slate-700">
                            {
                              getClinicPlanMeta(
                                selectedClinic.planTier,
                                selectedClinic.activeDoctors
                              ).label
                            }{" "}
                            ({selectedClinic.activeDoctors} méd.)
                          </span>
                        </div>
                        <div className="truncate">
                          <span className="font-medium text-slate-400">
                            Responsável:{" "}
                          </span>
                          <span className="text-slate-700">
                            {selectedClinic.responsibleName}
                          </span>
                        </div>
                        <div className="truncate">
                          <span className="font-medium text-slate-400">
                            E-mail HQ:{" "}
                          </span>
                          {selectedClinic.email ? (
                            <span className="font-mono text-slate-700">
                              {selectedClinic.email}
                            </span>
                          ) : (
                            <span className="font-medium text-amber-700">
                              Não cadastrado (preencha abaixo)
                            </span>
                          )}
                        </div>
                        {selectedClinic.address && (
                          <div className="flex items-start gap-1 sm:col-span-2">
                            <MapPin className="mt-0.5 h-3 w-3 shrink-0 text-slate-400" />
                            <span className="text-slate-600">
                              {selectedClinic.address}
                            </span>
                          </div>
                        )}
                      </div>

                      {isSelectedClinicAlreadyProvisioned ? (
                        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                          <span>
                            Esta clínica já está vinculada ao ambiente{" "}
                            <strong className="font-mono">
                              {selectedClinicProvisioning?.displaySlug
                                ? `${selectedClinicProvisioning.displaySlug}.frdoc.com.br`
                                : selectedClinic.subdomain ?? "ativo"}
                            </strong>
                            . Troque para uma clínica pendente ou alterne para{" "}
                            <strong>Preencher manualmente</strong>.
                          </span>
                        </div>
                      ) : (
                        <p className="mt-2.5 rounded-lg bg-emerald-50/70 px-2.5 py-1.5 text-[11px] text-emerald-800">
                          Ao confirmar, o ambiente na VPS será vinculado diretamente a este registro no HQ (sem duplicar a clínica).
                          {selectedClinic.status === "PRE_CADASTRO" && (
                            <>
                              {" "}
                              <strong>
                                O status Pré-cadastro será aprovado para Ativa.
                              </strong>
                            </>
                          )}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Lista pesquisável de clínicas cadastradas no HQ */}
                  {(!selectedClinic || showClinicPicker) && (
                    <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div className="relative flex-1">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={clinicSearch}
                            onChange={(e) => setClinicSearch(e.target.value)}
                            placeholder="Buscar clínica cadastrada no HQ por nome, razão social ou CNPJ..."
                            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-8 pl-8 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                          />
                          {clinicSearch && (
                            <button
                              type="button"
                              onClick={() => setClinicSearch("")}
                              aria-label="Limpar busca"
                              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          )}
                        </div>

                        <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-600 select-none">
                          <input
                            type="checkbox"
                            checked={onlyPending}
                            onChange={(e) => setOnlyPending(e.target.checked)}
                            className="h-3.5 w-3.5 rounded accent-emerald-600"
                          />
                          Somente pendentes
                        </label>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          <strong className="font-semibold text-emerald-700">
                            {clinicCounts.pending}
                          </strong>{" "}
                          {clinicCounts.pending === 1
                            ? "pendente de ambiente"
                            : "pendentes de ambiente"}{" "}
                          ·{" "}
                          <strong className="font-semibold text-slate-700">
                            {clinicCounts.provisioned}
                          </strong>{" "}
                          {clinicCounts.provisioned === 1
                            ? "já provisionada"
                            : "já provisionadas"}
                        </span>
                        {loadingClinics && (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Carregando...
                          </span>
                        )}
                      </div>

                      <div className="max-h-52 space-y-1.5 overflow-y-auto pr-0.5">
                        {loadingClinics && availableClinics.length === 0 ? (
                          <div className="py-6 text-center text-xs text-slate-500">
                            <Loader2 className="mr-1.5 inline h-3.5 w-3.5 animate-spin text-emerald-600" />
                            Carregando clínicas cadastradas no HQ...
                          </div>
                        ) : filteredClinicItems.length === 0 ? (
                          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center">
                            <p className="text-xs font-medium text-slate-700">
                              {clinicCounts.total === 0
                                ? "Nenhuma clínica cadastrada no HQ ainda."
                                : "Nenhuma clínica encontrada para o filtro informado."}
                            </p>
                            <button
                              type="button"
                              onClick={() => handleSwitchMode("manual")}
                              className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                              <PenLine className="h-3 w-3" />
                              Preencher manualmente
                            </button>
                          </div>
                        ) : (
                          filteredClinicItems.map(({ clinic: item, provisioning }) => {
                            const isCurrent = selectedClinic?.id === item.id;
                            const statusMeta = CLINIC_STATUS_META[item.status];

                            if (provisioning.isProvisioned) {
                              return (
                                <div
                                  key={item.id}
                                  aria-disabled="true"
                                  title="Esta clínica já possui ambiente provisionado na VPS — bloqueada para evitar duplicidade."
                                  className="flex cursor-not-allowed flex-col gap-1.5 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 opacity-75 sm:flex-row sm:items-center sm:justify-between"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <Lock className="h-3 w-3 shrink-0 text-slate-400" />
                                      <span className="truncate text-xs font-medium text-slate-600">
                                        {item.name}
                                      </span>
                                      {provisioning.displaySlug && (
                                        <span className="font-mono text-[10px] text-slate-500">
                                          ({provisioning.displaySlug}.frdoc.com.br)
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-0.5 truncate text-[11px] text-slate-400">
                                      {item.cnpj || "Sem CNPJ"} · {item.responsibleName}
                                    </p>
                                  </div>

                                  <span
                                    className={`inline-flex shrink-0 items-center gap-1 self-start rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:self-auto ${
                                      provisioning.matchedTenant?.status ===
                                      "suspenso"
                                        ? "border-rose-200 bg-rose-50 text-rose-700"
                                        : "border-slate-200 bg-white text-slate-600"
                                    }`}
                                  >
                                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                    {provisioning.matchedTenant?.status ===
                                    "suspenso"
                                      ? "Já provisionada (Suspenso)"
                                      : "Já provisionada"}
                                  </span>
                                </div>
                              );
                            }

                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => handleSelectClinic(item)}
                                className={`flex w-full flex-col gap-1.5 rounded-lg border px-3 py-2 text-left transition sm:flex-row sm:items-center sm:justify-between ${
                                  isCurrent
                                    ? "border-emerald-400 bg-emerald-50/60 ring-1 ring-emerald-400/30"
                                    : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/35"
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="truncate text-xs font-semibold text-slate-900">
                                      {item.name}
                                    </span>
                                    <span
                                      className={`inline-flex items-center rounded-full border px-1.5 py-0.2 text-[10px] font-medium ${statusMeta.badgeClass}`}
                                    >
                                      {statusMeta.label}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                    <span className="font-mono font-mono-num">
                                      {item.cnpj || "Sem CNPJ"}
                                    </span>{" "}
                                    · {item.responsibleName}
                                    {item.email ? ` · ${item.email}` : ""}
                                  </p>
                                </div>

                                <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 sm:self-auto">
                                  {isCurrent ? (
                                    <>
                                      <Check className="h-3 w-3" />
                                      Selecionada
                                    </>
                                  ) : (
                                    <>
                                      <Rocket className="h-3 w-3" />
                                      Importar
                                    </>
                                  )}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-[11px] text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    Modo manual ativo: preencha os campos abaixo livremente para provisionar um ambiente sem vínculo com um cadastro existente do HQ.
                  </span>
                  {hasAnyManualContent && (
                    <button
                      type="button"
                      onClick={() => resetFormFields(true)}
                      disabled={submitting}
                      className="inline-flex shrink-0 items-center gap-1 self-start rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:self-auto"
                    >
                      <X className="h-3 w-3" />
                      Limpar campos
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Identidade do Tenant */}
            <div className="space-y-3.5">
              <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Identidade & Domínio do Ambiente
              </h3>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nome da Clínica *
                  </label>
                  <input
                    type="text"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Clínica Endocardio"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-slate-700">
                      Subdomínio (slug) *
                    </label>
                    {suggestedSlugFromCurrentName &&
                      suggestedSlugFromCurrentName !== normalizedSlug && (
                        <button
                          type="button"
                          onClick={() => {
                            setSlug(suggestedSlugFromCurrentName);
                            setValidationError(null);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 transition hover:text-emerald-800 hover:underline"
                        >
                          <Sparkles className="h-3 w-3" />
                          Sugerir do nome
                        </button>
                      )}
                  </div>
                  <input
                    type="text"
                    required
                    value={slug}
                    onChange={(e) => {
                      setSlug(sanitizeSlugInput(e.target.value));
                      setValidationError(null);
                    }}
                    placeholder="endocardio"
                    className={`w-full rounded-xl border bg-white px-3 py-2 font-mono font-mono-num text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 ${
                      liveSlugWarning
                        ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20"
                        : "border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/20"
                    }`}
                  />
                  {liveSlugWarning && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600">
                      {liveSlugWarning}
                    </p>
                  )}
                </div>

                {/* Bloco Plano & Limite de Médicos Ativos */}
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <Users className="h-3.5 w-3.5 text-emerald-600" />
                      Plano &amp; Limite de Médicos Ativos
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        customMaxDoctors.trim()
                          ? resolvedLimitPreview.ok
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-slate-200 bg-white text-slate-600"
                      }`}
                    >
                      {customMaxDoctors.trim()
                        ? resolvedLimitPreview.ok &&
                          resolvedLimitPreview.value !== null
                          ? `Teto personalizado: ${formatDoctorsLimitLabel(resolvedLimitPreview.value, { withPrefix: false })}`
                          : "Limite inválido (mín. 1)"
                        : `Teto padrão: ${selectedPlanOption?.defaultLimitLabel ?? "Livre / Sob consulta"}`}
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div className="min-w-0">
                      <label
                        htmlFor="provision-tenant-plan"
                        className="mb-1 block text-xs font-medium text-slate-700"
                      >
                        Plano na Plataforma
                      </label>
                      <select
                        id="provision-tenant-plan"
                        value={plano}
                        onChange={(e) => {
                          setPlano(e.target.value);
                          setValidationError(null);
                        }}
                        className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                      >
                        {PLATFORM_PLAN_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label} — {opt.optionHint}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="provision-tenant-max-doctors"
                          className="text-xs font-medium text-slate-700"
                        >
                          Limite personalizado de médicos ativos{" "}
                          <span className="font-normal text-slate-400">
                            (opcional)
                          </span>
                        </label>
                        {customMaxDoctors.trim() !== "" && (
                          <button
                            type="button"
                            onClick={() => {
                              setCustomMaxDoctors("");
                              setValidationError(null);
                            }}
                            className="shrink-0 text-[11px] font-medium text-emerald-700 transition hover:text-emerald-800 hover:underline"
                          >
                            Usar padrão do plano
                          </button>
                        )}
                      </div>
                      <input
                        id="provision-tenant-max-doctors"
                        type="number"
                        min={1}
                        max={PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND}
                        step={1}
                        inputMode="numeric"
                        value={customMaxDoctors}
                        onChange={(e) => {
                          setCustomMaxDoctors(
                            e.target.value.replace(/[^\d]/g, "")
                          );
                          setValidationError(null);
                        }}
                        placeholder={
                          selectedPlanOption?.defaultMaxActiveDoctors !== null &&
                          selectedPlanOption?.defaultMaxActiveDoctors !== undefined
                            ? `Padrão do plano: ${selectedPlanOption.defaultMaxActiveDoctors}`
                            : selectedPlanOption?.defaultLimitLabel ??
                              "Livre / Sob consulta"
                        }
                        className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono font-mono-num text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                      />
                      <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
                        {CUSTOM_MAX_DOCTORS_HELPER_TEXT}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="provision-tenant-primary-color"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Cor Primária (#RRGGBB)
                  </label>
                  <div className="flex w-full min-w-0 items-center gap-2">
                    <input
                      type="color"
                      aria-label="Seletor de cor primária"
                      value={pickerColor}
                      onChange={(e) =>
                        handleColorPickerChange(e.target.value)
                      }
                      className="h-10 w-10 shrink-0 cursor-pointer rounded-xl border border-slate-300 bg-white p-1 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 [&::-moz-color-swatch]:rounded-lg [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-lg [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
                    />
                    <input
                      id="provision-tenant-primary-color"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={corPrimaria}
                      onChange={(e) => handleColorTextChange(e.target.value)}
                      onBlur={handleColorTextBlur}
                      placeholder="#0F766E"
                      className="h-10 min-w-0 w-full flex-1 rounded-xl border border-slate-300 bg-white px-3 font-mono font-mono-num text-sm text-slate-900 uppercase outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    WhatsApp (opcional)
                  </label>
                  <input
                    type="text"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(31) 99999-9999"
                    className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono font-mono-num text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="sm:col-span-2">
                  <ClinicLogoUpload
                    key={logoResetKey}
                    value={logoUrl}
                    onChange={(nextValue) => {
                      setLogoUrl(nextValue);
                      setValidationError(null);
                    }}
                    clinicName={nome}
                    primaryColor={corPrimaria}
                    label="Logo da Clínica"
                    optional
                    disabled={submitting}
                    onProcessingChange={setLogoProcessing}
                  />
                </div>
              </div>

              {/* Preview em tempo real */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  Preview de Endereços (100% Web + PWA Instalável)
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <span className="block text-[10px] font-semibold text-slate-400 uppercase">
                      Painel da Equipe
                    </span>
                    <span className="font-mono font-mono-num text-xs font-medium text-emerald-700">
                      {painelPreviewUrl}
                    </span>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 uppercase">
                      <Smartphone className="h-3 w-3 text-sky-600" />
                      App PWA do Paciente
                    </span>
                    <span className="block font-mono font-mono-num text-xs font-medium text-sky-700">
                      {pwaPreviewUrl}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bloco Acesso Inicial da Diretoria */}
            <div className="space-y-3.5 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Acesso Inicial da Diretoria
              </h3>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nome do Responsável / Diretoria *
                  </label>
                  <input
                    type="text"
                    required
                    value={diretoriaNome}
                    onChange={(e) => setDiretoriaNome(e.target.value)}
                    placeholder="Dr. Rafael Mendes"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    E-mail de Login *
                  </label>
                  <input
                    type="email"
                    required
                    value={diretoriaEmail}
                    onChange={(e) => setDiretoriaEmail(e.target.value)}
                    placeholder="diretoria@clinica.com.br"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Senha Inicial (opcional)
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={diretoriaSenha}
                    onChange={(e) => setDiretoriaSenha(e.target.value)}
                    placeholder="Deixe em branco para gerar senha temporária forte automaticamente"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>
            </div>

            {/* Alertas de erro sem limpar o formulário */}
            {validationError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {validationError}
              </div>
            )}

            {apiError && apiError.code === "PLATFORM_AUTH_FAILED" && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="font-semibold">
                    Falha de autenticação interna HQ ↔ Plataforma · HTTP{" "}
                    {apiError.upstreamStatus ?? apiError.status} (PLATFORM_AUTH_FAILED)
                  </p>
                  <p className="mt-0.5 text-rose-700">
                    {apiError.message} Sua sessão no FRdoc HQ permanece ativa.
                  </p>
                </div>
              </div>
            )}

            {apiError && apiError.code !== "PLATFORM_AUTH_FAILED" && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">
                    {apiError.status === 503
                      ? "Plataforma offline ou não configurada"
                      : apiError.status === 409
                        ? "Conflito de subdomínio ou registro já existente"
                        : "Não foi possível provisionar o ambiente"}{" "}
                    · HTTP {apiError.upstreamStatus ?? apiError.status} ({apiError.code})
                  </p>
                  <p className="mt-0.5 text-amber-800">{apiError.message}</p>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  submitting ||
                  logoProcessing ||
                  Boolean(liveSlugWarning) ||
                  isSelectedClinicAlreadyProvisioned
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Provisionando Banco & Catálogo...
                  </>
                ) : (
                  <>
                    <Rocket className="h-3.5 w-3.5" />
                    {mode === "import" && selectedClinic
                      ? "Provisionar e Vincular Ambiente"
                      : "Provisionar Ambiente"}
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
