"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Palette,
  Power,
  ShieldAlert,
  X,
} from "lucide-react";
import { PLATFORM_PLAN_OPTIONS } from "@/components/ProvisionClinicModal";
import type {
  PlatformTenant,
  PlatformTenantStatus,
  UpdateTenantPayload,
  UpdateTenantResponse,
} from "@/lib/platform-api";

const DEFAULT_PRIMARY_COLOR = "#0F766E";
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

interface ModalApiError {
  status: number;
  code: string;
  message: string;
}

function PlatformModalErrorBanner({ error }: { error: ModalApiError | null }) {
  if (!error) return null;

  if (error.code === "PLATFORM_AUTH_FAILED") {
    return (
      <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
        <div>
          <p className="font-semibold">
            Falha de autenticação interna (PLATFORM_AUTH_FAILED)
          </p>
          <p className="mt-0.5 text-rose-700">
            {error.message} Sua sessão no HQ continua ativa.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <div>
        <p className="font-semibold">
          {error.status === 503
            ? "Plataforma offline ou inacessível no momento"
            : "Falha ao atualizar ambiente"}
        </p>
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

    try {
      const res = await fetch(
        `/api/plataforma/tenants/${encodeURIComponent(tenant.slug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: targetStatus } satisfies UpdateTenantPayload),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.sucesso) {
        const parsed = data as UpdateTenantResponse;
        onUpdated(parsed.tenant);
        onClose();
        return;
      }

      setApiError({
        status: res.status,
        code: typeof data?.code === "string" ? data.code : "PLATFORM_ERROR",
        message:
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : "Não foi possível alterar o status deste ambiente.",
      });
    } catch {
      setApiError({
        status: 503,
        code: "PLATFORM_OFFLINE",
        message:
          "Plataforma offline ou inacessível no momento. Tente novamente em instantes.",
      });
    } finally {
      setSaving(false);
    }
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
  const [plano, setPlano] = useState("profissional");
  const [corPrimaria, setCorPrimaria] = useState(DEFAULT_PRIMARY_COLOR);
  const [whatsapp, setWhatsapp] = useState("");
  const [logoUrl, setLogoUrl] = useState("");

  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ModalApiError | null>(null);

  useEffect(() => {
    if (!open || !tenant) return;
    setNome(tenant.nome ?? "");
    setPlano(tenant.plano || "profissional");
    setCorPrimaria(tenant.cor_primaria || DEFAULT_PRIMARY_COLOR);
    setWhatsapp(tenant.whatsapp ?? "");
    setLogoUrl(tenant.logo_url ?? "");
    setSaving(false);
    setValidationError(null);
    setApiError(null);
  }, [open, tenant]);

  if (!open || !tenant) return null;

  const safeColorPicker = HEX_COLOR_REGEX.test(corPrimaria.trim())
    ? corPrimaria.trim()
    : DEFAULT_PRIMARY_COLOR;

  const hasCustomPlan = !PLATFORM_PLAN_OPTIONS.some(
    (opt) => opt.value === plano
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tenant) return;

    setValidationError(null);
    setApiError(null);

    if (nome.trim().length < 2) {
      setValidationError("Informe o nome da clínica (mínimo de 2 caracteres).");
      return;
    }

    const trimmedColor = corPrimaria.trim();
    if (trimmedColor && !HEX_COLOR_REGEX.test(trimmedColor)) {
      setValidationError("A cor primária deve estar no formato hexadecimal #RRGGBB.");
      return;
    }

    const payload: UpdateTenantPayload = {
      nome: nome.trim(),
      plano,
      cor_primaria: trimmedColor ? trimmedColor.toUpperCase() : undefined,
      whatsapp: whatsapp.trim() || undefined,
      logo_url: logoUrl.trim() || undefined,
    };

    setSaving(true);
    try {
      const res = await fetch(
        `/api/plataforma/tenants/${encodeURIComponent(tenant.slug)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.sucesso) {
        const parsed = data as UpdateTenantResponse;
        onUpdated(parsed.tenant);
        onClose();
        return;
      }

      setApiError({
        status: res.status,
        code: typeof data?.code === "string" ? data.code : "PLATFORM_ERROR",
        message:
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : "Não foi possível salvar as alterações deste ambiente.",
      });
    } catch {
      setApiError({
        status: 503,
        code: "PLATFORM_OFFLINE",
        message:
          "Plataforma offline ou inacessível no momento. Tente novamente em instantes.",
      });
    } finally {
      setSaving(false);
    }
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
                Editar Identidade do Ambiente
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
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Plano
              </label>
              <select
                value={plano}
                onChange={(e) => setPlano(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              >
                {hasCustomPlan && (
                  <option value={plano}>{plano}</option>
                )}
                {PLATFORM_PLAN_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.value})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Cor Primária (#RRGGBB)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Seletor de cor primária"
                  value={safeColorPicker}
                  onChange={(e) => setCorPrimaria(e.target.value.toUpperCase())}
                  className="h-9.5 w-11 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                />
                <input
                  type="text"
                  value={corPrimaria}
                  onChange={(e) => setCorPrimaria(e.target.value)}
                  placeholder="#0F766E"
                  maxLength={7}
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono font-mono-num text-sm text-slate-900 uppercase outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                WhatsApp
              </label>
              <input
                type="text"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(31) 99999-9999"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono font-mono-num text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                URL do Logo
              </label>
              <input
                type="url"
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://cdn.clinica.com.br/logo.png"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>
          </div>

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
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Salvar Identidade
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
