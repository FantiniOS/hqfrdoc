"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Loader2,
  Palette,
  Power,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { ClinicLogoUpload } from "@/components/ClinicLogoUpload";
import {
  DEFAULT_PRIMARY_COLOR,
  formatHexColorInput,
  normalizeHexColor,
  toColorPickerValue,
} from "@/lib/color";
import { validateLogoValue } from "@/lib/logo";
import type {
  DeleteTenantPayload,
  HqUnlinkClinicStatus,
  PlatformTenant,
  PlatformTenantStatus,
  UpdateTenantPayload,
  UpdateTenantResponse,
} from "@/lib/platform-api";
import {
  CUSTOM_MAX_DOCTORS_HELPER_TEXT,
  DEFAULT_PLATFORM_PLAN,
  formatDoctorsLimitLabel,
  formatPlatformPlanLabel,
  getInitialCustomMaxDoctorsInput,
  getPlatformPlanOption,
  PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND,
  PLATFORM_PLAN_OPTIONS,
  resolveMaxActiveDoctorsForSubmit,
  resolvePlatformPlanSelectValue,
} from "@/lib/platform-plans";

interface ModalApiError {
  status: number;
  upstreamStatus?: number | null;
  code: string;
  message: string;
}

function PlatformModalErrorBanner({
  error,
  fallbackTitle = "Falha ao atualizar ambiente na VPS",
}: {
  error: ModalApiError | null;
  fallbackTitle?: string;
}) {
  if (!error) return null;

  const displayStatus = error.upstreamStatus ?? error.status;
  const statusTag = displayStatus ? `HTTP ${displayStatus}` : null;

  if (error.code === "PLATFORM_AUTH_FAILED" || error.status === 403) {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="font-semibold">
              {error.status === 403
                ? "Acesso negado"
                : "Falha de autenticação interna"}
            </p>
            {statusTag && (
              <span className="rounded bg-rose-100 px-1.5 py-0.5 font-mono font-mono-num text-[10px] font-semibold text-rose-800">
                {statusTag}
              </span>
            )}
            <span className="font-mono text-[10px] text-rose-700">
              ({error.code})
            </span>
          </div>
          <p className="mt-0.5 text-rose-700">
            {error.message}
            {error.code === "PLATFORM_AUTH_FAILED"
              ? " Sua sessão no HQ continua ativa."
              : ""}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="font-semibold">
            {error.status === 503
              ? "Plataforma offline ou não configurada"
              : fallbackTitle}
          </p>
          {statusTag && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono font-mono-num text-[10px] font-semibold text-amber-900">
              {statusTag}
            </span>
          )}
          <span className="font-mono text-[10px] text-amber-800">
            ({error.code})
          </span>
        </div>
        <p className="mt-0.5 text-amber-800">{error.message}</p>
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. MODAL DE CONFIRMAÇÃO DE STATUS (ATIVO <-> SUSPENSO)
 * ========================================================================== */
export function TenantStatusModal({
  open,
  tenant,
  onClose,
  onUpdated,
}: {
  open: boolean;
  tenant: PlatformTenant | null;
  onClose: () => void;
  onUpdated: (updated: PlatformTenant) => void;
}) {
  const [confirmSlugInput, setConfirmSlugInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState<ModalApiError | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmSlugInput("");
    setSaving(false);
    setApiError(null);
  }, [open, tenant]);

  if (!open || !tenant) return null;

  const isSuspending = tenant.status === "ativo";
  const targetStatus: PlatformTenantStatus = isSuspending ? "suspenso" : "ativo";
  const isDemoSuspend = isSuspending && tenant.slug === "demo";
  const confirmBlocked = isDemoSuspend && confirmSlugInput.trim() !== "demo";

  async function handleConfirm() {
    if (!tenant || confirmBlocked) return;
    setSaving(true);
    setApiError(null);

    let res: Response;
    let data: Record<string, unknown> = {};
    try {
      res = await fetch(
        `/api/plataforma/tenants/${encodeURIComponent(tenant.slug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ status: targetStatus } satisfies UpdateTenantPayload),
        }
      );
      const parsedJson = await res.json().catch(() => null);
      if (parsedJson && typeof parsedJson === "object") {
        data = parsedJson as Record<string, unknown>;
      }
    } catch {
      setApiError({
        status: 503,
        upstreamStatus: null,
        code: "PLATFORM_OFFLINE",
        message:
          "Não foi possível conectar ao servidor do HQ/plataforma. Tente novamente em instantes.",
      });
      setSaving(false);
      return;
    }

    setSaving(false);

    const returnedTenant =
      data.tenant && typeof data.tenant === "object"
        ? (data.tenant as PlatformTenant)
        : null;
    const upstreamStatus =
      typeof data.upstreamStatus === "number" ? data.upstreamStatus : null;

    if (
      res.ok &&
      data.sucesso === true &&
      returnedTenant &&
      returnedTenant.slug &&
      returnedTenant.status === targetStatus
    ) {
      onUpdated(returnedTenant);
      onClose();
      return;
    }

    // Se a VPS devolveu um tenant sem aplicar o status esperado, sincroniza o estado real mas mantém o modal aberto com erro
    if (returnedTenant && returnedTenant.slug) {
      onUpdated(returnedTenant);
    }

    setApiError({
      status: res.status,
      upstreamStatus,
      code:
        typeof data.code === "string"
          ? data.code
          : res.ok
            ? "STATUS_NOT_PERSISTED"
            : "PLATFORM_ERROR",
      message:
        typeof data.error === "string" && data.error.trim()
          ? data.error
          : res.ok
            ? `A plataforma respondeu HTTP ${upstreamStatus ?? res.status}, mas não confirmou o novo status "${targetStatus}".`
            : `Não foi possível alterar o status deste ambiente (HTTP ${upstreamStatus ?? res.status}).`,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="my-6 w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl ring-1 ${
                isSuspending
                  ? "bg-rose-50 text-rose-600 ring-rose-200"
                  : "bg-emerald-50 text-emerald-600 ring-emerald-200"
              }`}
            >
              {isSuspending ? (
                <Power className="h-4 w-4" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {isSuspending ? "Suspender Ambiente" : "Reativar Ambiente"}
              </h2>
              <p className="font-mono font-mono-num text-xs text-slate-500">
                {tenant.slug}.frdoc.com.br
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

        <div className="space-y-4 p-6">
          {isSuspending ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900">
              <p className="font-semibold">
                Bloqueio imediato e sem perda de dados
              </p>
              <p className="mt-1 text-rose-800">
                Ao suspender <strong>{tenant.nome}</strong>, o acesso ao Painel Clínico Web e ao App PWA dos pacientes será bloqueado imediatamente (invalidação de cache e encerramento de pool). Todos os dados clínicos permanecem intactos em{" "}
                <span className="font-mono font-mono-num font-semibold">
                  {tenant.db_name}
                </span>
                .
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900">
              <p className="font-semibold">Restabelecimento imediato</p>
              <p className="mt-1 text-emerald-800">
                Ao reativar <strong>{tenant.nome}</strong>, o Painel Clínico Web e o App PWA dos pacientes voltam a operar imediatamente sobre o banco{" "}
                <span className="font-mono font-mono-num font-semibold">
                  {tenant.db_name}
                </span>
                .
              </p>
            </div>
          )}

          {isDemoSuspend && (
            <div className="space-y-1.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5">
              <label className="block text-xs font-semibold text-amber-900">
                Proteção da Clínica 0 — Digite{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                  demo
                </code>{" "}
                para confirmar a suspensão:
              </label>
              <input
                type="text"
                value={confirmSlugInput}
                onChange={(e) => setConfirmSlugInput(e.target.value)}
                placeholder="demo"
                className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-mono font-mono-num text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
            </div>
          )}

          <PlatformModalErrorBanner error={apiError} />

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={saving || confirmBlocked}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-xs transition disabled:opacity-50 ${
                isSuspending
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-emerald-600 hover:bg-emerald-700"
              }`}
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isSuspending ? "Confirmar Suspensão" : "Reativar Ambiente"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. MODAL DE EDIÇÃO RÁPIDA DE IDENTIDADE DO TENANT
 * ========================================================================== */
export function EditTenantModal({
  open,
  tenant,
  onClose,
  onUpdated,
}: {
  open: boolean;
  tenant: PlatformTenant | null;
  onClose: () => void;
  onUpdated: (updated: PlatformTenant) => void;
}) {
  const [nome, setNome] = useState("");
  const [plano, setPlano] = useState<string>(DEFAULT_PLATFORM_PLAN);
  const [customMaxDoctors, setCustomMaxDoctors] = useState("");
  const [corPrimaria, setCorPrimaria] = useState(DEFAULT_PRIMARY_COLOR);
  const [pickerColor, setPickerColor] = useState(() =>
    toColorPickerValue(DEFAULT_PRIMARY_COLOR)
  );
  const [whatsapp, setWhatsapp] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoProcessing, setLogoProcessing] = useState(false);

  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ModalApiError | null>(null);

  useEffect(() => {
    if (!open || !tenant) return;
    const initialColor =
      normalizeHexColor(tenant.cor_primaria) ?? DEFAULT_PRIMARY_COLOR;
    const initialPlan = resolvePlatformPlanSelectValue(
      tenant.plan ?? tenant.plano,
      DEFAULT_PLATFORM_PLAN
    );
    setNome(tenant.nome ?? "");
    setPlano(initialPlan);
    setCustomMaxDoctors(
      getInitialCustomMaxDoctorsInput(
        initialPlan,
        tenant.maxActiveDoctors ?? tenant.max_active_doctors
      )
    );
    setCorPrimaria(initialColor);
    setPickerColor(toColorPickerValue(initialColor));
    setWhatsapp(tenant.whatsapp ?? "");
    setLogoUrl(tenant.logo_url ?? "");
    setLogoProcessing(false);
    setSaving(false);
    setValidationError(null);
    setApiError(null);
  }, [open, tenant]);

  if (!open || !tenant) return null;

  const selectedPlanOption = getPlatformPlanOption(plano);
  const hasCustomPlan = !PLATFORM_PLAN_OPTIONS.some(
    (opt) => opt.value === plano
  );
  const resolvedLimitPreview = resolveMaxActiveDoctorsForSubmit(
    plano,
    customMaxDoctors
  );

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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant || logoProcessing) return;

    setValidationError(null);
    setApiError(null);

    const cleanName = nome.trim();
    if (cleanName.length < 2) {
      setValidationError("Informe o nome da clínica (mínimo de 2 caracteres).");
      return;
    }

    const normalizedColor = normalizeHexColor(corPrimaria);
    if (!normalizedColor) {
      setValidationError(
        "Informe a cor primária no formato hexadecimal #RRGGBB (ex.: #0F766E)."
      );
      return;
    }

    setCorPrimaria(normalizedColor);
    setPickerColor(normalizedColor.toLowerCase());

    const maxDoctorsResolution = resolveMaxActiveDoctorsForSubmit(
      plano,
      customMaxDoctors
    );
    if (!maxDoctorsResolution.ok) {
      setValidationError(maxDoctorsResolution.error);
      return;
    }

    const cleanLogoUrl = logoUrl.trim();
    const initialLogoUrl = (tenant.logo_url ?? "").trim();
    const logoChanged = cleanLogoUrl !== initialLogoUrl;

    if (logoChanged && cleanLogoUrl) {
      const logoErr = validateLogoValue(cleanLogoUrl);
      if (logoErr) {
        setValidationError(logoErr);
        return;
      }
    }

    const cleanWhatsapp = whatsapp.trim();

    const payload: UpdateTenantPayload = {
      nome: cleanName,
      plan: plano,
      plano,
      maxActiveDoctors: maxDoctorsResolution.value,
      cor_primaria: normalizedColor,
    };

    if (cleanWhatsapp) {
      payload.whatsapp = cleanWhatsapp;
    } else if (tenant.whatsapp) {
      payload.whatsapp = null;
    }

    if (logoChanged) {
      payload.logo_url = cleanLogoUrl || null;
    }

    setSaving(true);
    let res: Response;
    let data: Record<string, unknown> = {};
    try {
      res = await fetch(
        `/api/plataforma/tenants/${encodeURIComponent(tenant.slug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify(payload),
        }
      );
      const parsedJson = await res.json().catch(() => null);
      if (parsedJson && typeof parsedJson === "object") {
        data = parsedJson as Record<string, unknown>;
      }
    } catch {
      setApiError({
        status: 503,
        upstreamStatus: null,
        code: "PLATFORM_OFFLINE",
        message:
          "Não foi possível conectar ao servidor do HQ/plataforma. Tente novamente em instantes.",
      });
      setSaving(false);
      return;
    }

    setSaving(false);

    const returnedTenant =
      data.tenant && typeof data.tenant === "object"
        ? (data.tenant as PlatformTenant)
        : null;
    const upstreamStatus =
      typeof data.upstreamStatus === "number" ? data.upstreamStatus : null;

    if (res.ok && data.sucesso === true && returnedTenant && returnedTenant.slug) {
      const parsed = data as unknown as UpdateTenantResponse;
      const returnedColor = normalizeHexColor(returnedTenant.cor_primaria);

      onUpdated(returnedTenant);

      if (
        parsed.cor_primaria_sincronizada === false ||
        returnedColor !== normalizedColor
      ) {
        setApiError({
          status: 502,
          upstreamStatus: upstreamStatus ?? 200,
          code: "COLOR_NOT_PERSISTED",
          message: `A VPS respondeu HTTP ${upstreamStatus ?? 200}, mas não persistiu a cor primária ${normalizedColor} (valor retornado: ${returnedTenant.cor_primaria ?? "vazio"}).`,
        });
        return;
      }

      onClose();
      return;
    }

    if (returnedTenant && returnedTenant.slug) {
      onUpdated(returnedTenant);
    }

    setApiError({
      status: res.status,
      upstreamStatus,
      code:
        typeof data.code === "string"
          ? data.code
          : res.ok
            ? "PLATFORM_INVALID_RESPONSE"
            : "PLATFORM_ERROR",
      message:
        typeof data.error === "string" && data.error.trim()
          ? data.error
          : `Não foi possível salvar as alterações deste ambiente (HTTP ${upstreamStatus ?? res.status}).`,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="my-6 w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              <Palette className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Editar Identidade e Plano do Ambiente
              </h2>
              <p className="font-mono font-mono-num text-xs text-slate-500">
                {tenant.slug}.frdoc.com.br · {tenant.db_name}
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

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Nome de Exibição da Clínica *
            </label>
            <input
              type="text"
              required
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {/* Bloco Plano & Limite de Médicos Ativos */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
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
                  htmlFor="edit-tenant-plan"
                  className="mb-1 block text-xs font-medium text-slate-700"
                >
                  Plano
                </label>
                <select
                  id="edit-tenant-plan"
                  value={plano}
                  onChange={(e) => {
                    setPlano(e.target.value);
                    setValidationError(null);
                  }}
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                >
                  {hasCustomPlan && (
                    <option value={plano}>
                      {formatPlatformPlanLabel(plano)} (legado)
                    </option>
                  )}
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
                    htmlFor="edit-tenant-max-doctors"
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
                  id="edit-tenant-max-doctors"
                  type="number"
                  min={1}
                  max={PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND}
                  step={1}
                  inputMode="numeric"
                  value={customMaxDoctors}
                  onChange={(e) => {
                    setCustomMaxDoctors(e.target.value.replace(/[^\d]/g, ""));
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

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="min-w-0">
              <label
                htmlFor="edit-tenant-primary-color"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Cor Primária (#RRGGBB)
              </label>
              <div className="flex w-full min-w-0 items-center gap-2">
                <input
                  type="color"
                  aria-label="Seletor de cor primária"
                  value={pickerColor}
                  onChange={(e) => handleColorPickerChange(e.target.value)}
                  className="h-10 w-10 shrink-0 cursor-pointer rounded-xl border border-slate-300 bg-white p-1 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 [&::-moz-color-swatch]:rounded-lg [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-lg [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
                />
                <input
                  id="edit-tenant-primary-color"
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
                WhatsApp
              </label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(31) 99999-9999"
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono font-mono-num text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

          <ClinicLogoUpload
            key={tenant.slug}
            value={logoUrl}
            onChange={(nextValue) => {
              setLogoUrl(nextValue);
              setValidationError(null);
            }}
            clinicName={nome || tenant.nome}
            primaryColor={corPrimaria}
            label="Logo da Clínica"
            hadInitialLogo={Boolean((tenant.logo_url ?? "").trim())}
            disabled={saving}
            onProcessingChange={setLogoProcessing}
          />

          {validationError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {validationError}
            </div>
          )}

          <PlatformModalErrorBanner error={apiError} />

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || logoProcessing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Salvar Alterações
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. MODAL DE EXCLUSÃO DEFINITIVA COM BACKUP FINAL OPCIONAL
 * ========================================================================== */
export interface DeleteTenantResult {
  tenant: PlatformTenant;
  dbName: string;
  hqUnlink?: HqUnlinkClinicStatus;
}

function extractBackupFilename(
  contentDisposition: string | null,
  slug: string
): string {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fallback = `backup-${slug}-${dateStamp}.json.gz`;
  if (!contentDisposition) return fallback;

  const utf8Match = contentDisposition.match(
    /filename\*\s*=\s*UTF-8''([^;\s]+)/i
  );
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1])
        .replace(/[/\\]/g, "_")
        .trim();
      if (decoded) return decoded;
    } catch {
      // Fallback para atributo filename simples
    }
  }

  const quotedMatch = contentDisposition.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch?.[1]) {
    const clean = quotedMatch[1].replace(/[/\\]/g, "_").trim();
    if (clean) return clean;
  }

  const plainMatch = contentDisposition.match(/filename\s*=\s*([^;\s]+)/i);
  if (plainMatch?.[1]) {
    const clean = plainMatch[1].replace(/["/\\]/g, "").trim();
    if (clean) return clean;
  }

  return fallback;
}

export function DeleteTenantModal({
  open,
  tenant,
  onClose,
  onDeleted,
}: {
  open: boolean;
  tenant: PlatformTenant | null;
  onClose: () => void;
  onDeleted: (result: DeleteTenantResult) => void;
}) {
  const [confirmSlugInput, setConfirmSlugInput] = useState("");
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [backupFilename, setBackupFilename] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<ModalApiError | null>(null);

  const isBusy = downloadingBackup || deleting;

  useEffect(() => {
    if (!open) return;
    setConfirmSlugInput("");
    setDownloadingBackup(false);
    setBackupDownloaded(false);
    setBackupFilename(null);
    setBackupError(null);
    setDeleting(false);
    setDeleteError(null);
  }, [open, tenant]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !isBusy) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, isBusy, onClose]);

  if (
    !open ||
    !tenant ||
    tenant.slug === "demo" ||
    tenant.status !== "suspenso"
  ) {
    return null;
  }

  const slugMatches = confirmSlugInput === tenant.slug;

  async function handleDownloadBackup() {
    if (!tenant || isBusy) return;
    setDownloadingBackup(true);
    setBackupError(null);

    try {
      const res = await fetch(
        `/api/plataforma/tenants/${encodeURIComponent(tenant.slug)}/backup`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      if (!res.ok) {
        const errData = (await res.json().catch(() => null)) as Record<
          string,
          unknown
        > | null;
        const msg =
          errData && typeof errData.error === "string" && errData.error.trim()
            ? errData.error
            : `Não foi possível gerar o backup final (HTTP ${res.status}).`;
        setBackupError(msg);
        return;
      }

      const blob = await res.blob();
      const filename = extractBackupFilename(
        res.headers.get("content-disposition"),
        tenant.slug
      );

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1_000);

      setBackupDownloaded(true);
      setBackupFilename(filename);
    } catch {
      setBackupError(
        "Falha de comunicação ao baixar o backup final. Verifique a conexão com a VPS e tente novamente."
      );
    } finally {
      setDownloadingBackup(false);
    }
  }

  async function handleDelete(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant || !slugMatches || isBusy) return;

    setDeleting(true);
    setDeleteError(null);

    let res: Response;
    let data: Record<string, unknown> = {};
    try {
      res = await fetch(
        `/api/plataforma/tenants/${encodeURIComponent(tenant.slug)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            confirmSlug: confirmSlugInput,
          } satisfies DeleteTenantPayload),
        }
      );
      const parsedJson = await res.json().catch(() => null);
      if (parsedJson && typeof parsedJson === "object") {
        data = parsedJson as Record<string, unknown>;
      }
    } catch {
      setDeleteError({
        status: 503,
        upstreamStatus: null,
        code: "PLATFORM_OFFLINE",
        message:
          "Não foi possível conectar ao servidor do HQ/plataforma. Tente novamente em instantes.",
      });
      setDeleting(false);
      return;
    }

    setDeleting(false);

    const upstreamStatus =
      typeof data.upstreamStatus === "number" ? data.upstreamStatus : null;

    if (res.ok && data.sucesso === true) {
      const returnedDbName =
        (typeof data.db_name === "string" && data.db_name.trim()) ||
        (typeof data.banco_removido === "string" &&
          data.banco_removido.trim()) ||
        tenant.db_name;
      const hqUnlink =
        data.hqUnlink && typeof data.hqUnlink === "object"
          ? (data.hqUnlink as HqUnlinkClinicStatus)
          : undefined;

      onDeleted({
        tenant,
        dbName: returnedDbName,
        hqUnlink,
      });
      onClose();
      return;
    }

    setDeleteError({
      status: res.status,
      upstreamStatus,
      code:
        typeof data.code === "string"
          ? data.code
          : res.ok
            ? "PLATFORM_INVALID_RESPONSE"
            : "PLATFORM_ERROR",
      message:
        typeof data.error === "string" && data.error.trim()
          ? data.error
          : `Não foi possível excluir este ambiente na VPS (HTTP ${upstreamStatus ?? res.status}).`,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-tenant-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/45 p-4 backdrop-blur-xs"
    >
      <div className="my-6 w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Cabeçalho de Alerta */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-200">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="delete-tenant-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Excluir Ambiente da Plataforma
              </h2>
              <p className="text-xs text-rose-600">
                Operação irreversível na VPS
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Fechar modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleDelete} className="space-y-4 p-6">
          {/* Card Resumo do Ambiente */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <p className="text-[11px] font-medium text-slate-500">
                  Clínica
                </p>
                <p className="mt-0.5 text-sm font-semibold text-slate-900">
                  {tenant.nome}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500">
                  Subdomínio
                </p>
                <p className="mt-0.5 truncate font-mono font-mono-num text-xs font-medium text-slate-800">
                  {tenant.slug}.frdoc.com.br
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500">
                  Banco Isolado
                </p>
                <p className="mt-0.5 inline-flex max-w-full items-center gap-1 font-mono font-mono-num text-xs font-semibold text-slate-900">
                  <Database className="h-3 w-3 shrink-0 text-slate-500" />
                  <span className="truncate">{tenant.db_name}</span>
                </p>
              </div>
            </div>
          </div>

          {/* Aviso Objetivo */}
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs leading-relaxed text-rose-900">
            <p className="font-semibold">
              Exclusão permanente do banco isolado na VPS
            </p>
            <p className="mt-1 text-rose-800">
              Esta ação apaga permanentemente o banco isolado{" "}
              <code className="rounded bg-rose-100 px-1 py-0.5 font-mono font-semibold text-rose-900">
                {tenant.db_name}
              </code>{" "}
              e remove o ambiente da VPS para liberar espaço. A operação é{" "}
              <strong>irreversível</strong>. O{" "}
              <strong>Cadastro Comercial e os contratos no HQ permanecem preservados</strong>.
            </p>
          </div>

          {/* Bloco de Backup Final (ANTES do campo de confirmação) */}
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-xs">
            <p className="leading-relaxed text-amber-950">
              Recomendado para clínicas reais: baixe uma cópia compactada
              completa do banco antes de excluir (opcional para ambientes de
              teste).
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleDownloadBackup()}
                disabled={isBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-900 shadow-2xs transition hover:border-amber-400 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {downloadingBackup ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700" />
                    <span>Gerando backup...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5 text-amber-700" />
                    <span>Baixar Backup Final</span>
                  </>
                )}
              </button>

              {backupDownloaded && !downloadingBackup && (
                <span
                  title={backupFilename ?? undefined}
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  Backup final baixado
                </span>
              )}
            </div>

            {backupError && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                <p className="min-w-0">{backupError}</p>
              </div>
            )}
          </div>

          {/* Confirmação Final Obrigatória */}
          <div className="space-y-1.5">
            <label
              htmlFor="delete-tenant-confirm-slug"
              className="block text-xs font-medium text-slate-700"
            >
              Digite{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-semibold text-slate-900">
                {tenant.slug}
              </code>{" "}
              para confirmar a exclusão permanente
            </label>
            <input
              id="delete-tenant-confirm-slug"
              type="text"
              autoComplete="off"
              spellCheck={false}
              disabled={isBusy}
              value={confirmSlugInput}
              onChange={(e) => setConfirmSlugInput(e.target.value)}
              placeholder={tenant.slug}
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono font-mono-num text-sm text-slate-900 placeholder-slate-400 outline-none transition focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 disabled:bg-slate-50 disabled:opacity-60"
            />
          </div>

          <PlatformModalErrorBanner
            error={deleteError}
            fallbackTitle="Falha ao excluir ambiente na VPS"
          />

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!slugMatches || isBusy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {deleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              {deleting ? "Excluindo..." : "Excluir Permanentemente"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
