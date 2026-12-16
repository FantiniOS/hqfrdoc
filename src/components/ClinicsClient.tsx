"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ClinicStatus } from "@prisma/client";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSignature,
  FileText,
  Layers,
  Link2,
  Loader2,
  Lock,
  Palette,
  Pencil,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Rocket,
  Search,
  ShieldAlert,
  Smartphone,
  Trash2,
  WifiOff,
  X,
} from "lucide-react";
import {
  ClinicModal,
  type ClinicRecord,
  type ClinicSaveResult,
  type PartnerOption,
} from "@/components/ClinicModal";
import { ProvisionClinicModal } from "@/components/ProvisionClinicModal";
import {
  DeleteTenantModal,
  EditTenantModal,
  TenantStatusModal,
  type DeleteTenantResult,
} from "@/components/TenantActionsModals";
import {
  buildTenantLookupMaps,
  resolveClinicProvisioningState,
} from "@/lib/clinic-provisioning";
import { DEFAULT_PRIMARY_COLOR, normalizeHexColor } from "@/lib/color";
import {
  CONTRACT_STATUS_META,
  getFidelityEndDate,
  normalizeContractStatus,
  type ContractGenerationSummary,
} from "@/lib/contract";
import { formatBRL, formatDateBR, getSubdomainUrl } from "@/lib/format";
import {
  getConfiguredPublicAppOrigin,
  getPresentationHubPath,
  getPresentationTelaoPath,
  normalizeGlobalPresentationDefaults,
  parseClinicPresentationConfig,
  SYSTEM_PRESENTATION_DEFAULTS,
  type PresentationGlobalDefaults,
} from "@/lib/presentation";
import type {
  HqProvisionClinicResponse,
  PlatformListTenantsResponse,
  PlatformTenant,
} from "@/lib/platform-api";
import { getPlatformPlanDisplay } from "@/lib/platform-plans";
import {
  CLINIC_STATUS_META,
  getClinicPlanMeta,
  getInfraTypeLabel,
  getTierCeilingAlert,
} from "@/lib/pricing";

type ClinicsSubTab = "comercial" | "plataforma";

const STATUS_FILTERS: Array<{ value: "ALL" | ClinicStatus; label: string }> = [
  { value: "ALL", label: "Todas" },
  { value: "PRE_CADASTRO", label: "Pré-cadastro" },
  { value: "ACTIVE", label: "Ativas" },
  { value: "ONBOARDING", label: "Implantação" },
  { value: "DELINQUENT", label: "Inadimplentes" },
  { value: "PAUSED", label: "Pausadas" },
  { value: "CANCELED", label: "Canceladas" },
];

interface PlatformBannerState {
  kind: "offline" | "auth" | "error";
  message: string;
}

export function ClinicsClient() {
  const router = useRouter();
  const [subTab, setSubTab] = useState<ClinicsSubTab>("comercial");

  // Estado do Cadastro Comercial (Supabase HQ)
  const [clinics, setClinics] = useState<ClinicRecord[]>([]);
  const [partners, setPartners] = useState<PartnerOption[]>([]);
  const [defaultFidelityMonths, setDefaultFidelityMonths] = useState(12);
  const [presentationDefaults, setPresentationDefaults] =
    useState<PresentationGlobalDefaults>(SYSTEM_PRESENTATION_DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ClinicStatus>("ALL");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingClinic, setEditingClinic] = useState<ClinicRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [copiedContractId, setCopiedContractId] = useState<string | null>(null);
  const [copiedHubKey, setCopiedHubKey] = useState<string | null>(null);
  const [togglingHubId, setTogglingHubId] = useState<string | null>(null);
  const [contractFeedback, setContractFeedback] =
    useState<ContractGenerationSummary | null>(null);
  const [presentationFeedback, setPresentationFeedback] = useState<{
    clinicName: string;
    slug: string;
  } | null>(null);

  // Estado dos Ambientes na Plataforma (frdoc_master via BFF)
  const [tenants, setTenants] = useState<PlatformTenant[]>([]);
  const [tenantsLoading, setTenantsLoading] = useState(true);
  const [platformBanner, setPlatformBanner] =
    useState<PlatformBannerState | null>(null);
  const [tenantSearch, setTenantSearch] = useState("");

  // Modais de Provisionamento e Gestão Multi-Tenant
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [provisionSeedClinic, setProvisionSeedClinic] =
    useState<ClinicRecord | null>(null);
  const [statusModalTenant, setStatusModalTenant] =
    useState<PlatformTenant | null>(null);
  const [editModalTenant, setEditModalTenant] =
    useState<PlatformTenant | null>(null);
  const [deleteModalTenant, setDeleteModalTenant] =
    useState<PlatformTenant | null>(null);
  const [tenantDeleteFeedback, setTenantDeleteFeedback] =
    useState<DeleteTenantResult | null>(null);

  const loadClinics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/clinics", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Erro ao listar clínicas.");
      }
      const json = await res.json();
      setClinics(json.clinics ?? []);
      if (Array.isArray(json.partners)) {
        setPartners(json.partners);
      }
      if (typeof json.defaultFidelityMonths === "number") {
        setDefaultFidelityMonths(json.defaultFidelityMonths);
      }
      if (json.presentationDefaults) {
        setPresentationDefaults(
          normalizeGlobalPresentationDefaults(json.presentationDefaults)
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar clínicas.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTenants = useCallback(async () => {
    setTenantsLoading(true);
    setPlatformBanner(null);
    try {
      const res = await fetch("/api/plataforma/tenants", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data?.sucesso) {
        const parsed = data as PlatformListTenantsResponse;
        setTenants(parsed.tenants ?? []);
        return;
      }

      // 401 da plataforma NUNCA redireciona para /login nem derruba sessão do HQ
      if (res.status === 401 && data?.code === "PLATFORM_AUTH_FAILED") {
        setPlatformBanner({
          kind: "auth",
          message:
            typeof data?.error === "string" && data.error.trim()
              ? data.error
              : "Falha de autenticação interna entre o HQ e a plataforma (PLATFORM_AUTH_FAILED). Verifique a chave interna configurada no servidor.",
        });
        return;
      }

      if (
        res.status === 503 ||
        data?.code === "PLATFORM_OFFLINE" ||
        data?.code === "PLATFORM_UNAVAILABLE" ||
        data?.code === "PLATFORM_NOT_CONFIGURED"
      ) {
        setPlatformBanner({
          kind: data?.code === "PLATFORM_NOT_CONFIGURED" ? "error" : "offline",
          message:
            typeof data?.error === "string" && data.error.trim()
              ? data.error
              : "Plataforma offline ou inacessível no momento",
        });
        return;
      }

      const upstreamStatus =
        typeof data?.upstreamStatus === "number"
          ? data.upstreamStatus
          : res.status;
      setPlatformBanner({
        kind: "error",
        message:
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : `Não foi possível consultar os ambientes da plataforma no momento (HTTP ${upstreamStatus}).`,
      });
    } catch {
      setPlatformBanner({
        kind: "offline",
        message: "Plataforma offline ou inacessível no momento",
      });
    } finally {
      setTenantsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClinics();
    void loadTenants();
  }, [loadClinics, loadTenants]);

  const tenantLookups = useMemo(
    () => buildTenantLookupMaps(tenants),
    [tenants]
  );

  const clinicsByTenantSlug = useMemo(() => {
    const map = new Map<string, ClinicRecord>();
    for (const c of clinics) {
      const state = resolveClinicProvisioningState(c, tenantLookups);
      if (state.displaySlug) {
        map.set(state.displaySlug, c);
      }
    }
    return map;
  }, [clinics, tenantLookups]);

  const filteredClinics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clinics.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.legalName ?? "").toLowerCase().includes(q) ||
        c.responsibleName.toLowerCase().includes(q) ||
        (c.subdomain ?? "").toLowerCase().includes(q) ||
        (c.platformSlug ?? "").toLowerCase().includes(q) ||
        (c.cnpj ?? "").toLowerCase().includes(q) ||
        (c.parceiro?.name ?? "venda direta").toLowerCase().includes(q) ||
        (c.parceiro?.username ?? "").toLowerCase().includes(q)
      );
    });
  }, [clinics, search, statusFilter]);

  const filteredTenants = useMemo(() => {
    const q = tenantSearch.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter((t) => {
      const planDisplay = getPlatformPlanDisplay(
        t.plan ?? t.plano,
        t.maxActiveDoctors ?? t.max_active_doctors
      );
      return (
        t.nome.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.db_name.toLowerCase().includes(q) ||
        t.plano.toLowerCase().includes(q) ||
        planDisplay.label.toLowerCase().includes(q) ||
        planDisplay.limitSubtitle.toLowerCase().includes(q)
      );
    });
  }, [tenants, tenantSearch]);

  const metrics = useMemo(() => {
    const active = clinics.filter((c) => c.status === "ACTIVE");
    const mrrCents = active.reduce((s, c) => s + c.monthlyFeeCents, 0);
    const infraCents = clinics
      .filter((c) => c.status !== "CANCELED" && c.status !== "PRE_CADASTRO")
      .reduce((s, c) => s + c.infraCostCents, 0);
    return {
      total: clinics.length,
      activeCount: active.length,
      mrrCents,
      infraCents,
    };
  }, [clinics]);

  function handleTenantUpsert(updated: PlatformTenant) {
    if (!updated || typeof updated.slug !== "string") return;
    setTenants((prev) => {
      const idx = prev.findIndex(
        (item) => item.slug.toLowerCase() === updated.slug.toLowerCase()
      );
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
    void loadTenants();
  }

  function handleTenantDeleted(result: DeleteTenantResult) {
    const removedSlug = result.tenant.slug.trim().toLowerCase();
    setTenants((prev) =>
      prev.filter((item) => item.slug.trim().toLowerCase() !== removedSlug)
    );
    setTenantDeleteFeedback(result);
    void loadTenants();
    void loadClinics();
  }

  async function handleClinicProvisioned(
    updated: PlatformTenant,
    response?: HqProvisionClinicResponse
  ) {
    handleTenantUpsert(updated);

    // Se a rota POST /api/plataforma/provisionar já vinculou no Prisma, apenas recarrega a carteira do HQ
    if (response?.hqSync?.synced) {
      await loadClinics();
      return;
    }

    // Fallback defensivo caso a sincronização server-side não tenha ocorrido
    const targetClinicId =
      response?.hqSync?.clinicId ?? provisionSeedClinic?.id ?? null;
    if (!targetClinicId) return;

    const targetClinic =
      clinics.find((c) => c.id === targetClinicId) ?? provisionSeedClinic;
    if (!targetClinic) return;

    const slug = updated.slug.trim().toLowerCase();
    try {
      const res = await fetch(`/api/clinics/${targetClinic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quickAction: "APPROVE_PROVISIONED",
          subdomain: slug,
          platformTenantId: updated.id || null,
          platformSlug: slug,
          platformDbName: updated.db_name || null,
          platformUrl:
            response?.urls?.painel || `https://${slug}.frdoc.com.br`,
        }),
      });
      if (res.ok) {
        await loadClinics();
      }
    } catch {
      // Ambiente já foi provisionado; o Admin ainda pode ajustar o cadastro comercial manualmente.
    }
  }

  async function handleGenerateOrOpenContract(clinic: ClinicRecord) {
    const latest = clinic.contracts?.[0];
    if (latest) {
      router.push(`/clinics/${clinic.id}/contract`);
      return;
    }

    setGeneratingId(clinic.id);
    setError(null);
    try {
      const res = await fetch("/api/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clinicId: clinic.id,
          reuseExisting: true,
          statusMode: "auto",
        }),
      });
      if (res.ok) {
        router.push(`/clinics/${clinic.id}/contract`);
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao gerar contrato.");
      }
    } finally {
      setGeneratingId(null);
    }
  }

  async function handleCopySignUrl(token: string, contractId: string) {
    const url = `${window.location.origin}/assinar/${token}`;
    await navigator.clipboard.writeText(url);
    setCopiedContractId(contractId);
    setTimeout(() => setCopiedContractId(null), 2000);
  }

  async function handleCopyPresentationUrl(
    slug: string | null | undefined,
    key: string
  ) {
    const origin =
      getConfiguredPublicAppOrigin() ||
      (typeof window !== "undefined" ? window.location.origin : "");
    const url = `${origin}${getPresentationHubPath(slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedHubKey(key);
      window.setTimeout(() => {
        setCopiedHubKey((current) => (current === key ? null : current));
      }, 2200);
    } catch {
      // ignore clipboard failures
    }
  }

  async function handleToggleClinicHubActive(clinic: ClinicRecord) {
    const current = parseClinicPresentationConfig(clinic.presentationConfig);
    const nextAtivo = current.ativo === false;
    setTogglingHubId(clinic.id);
    setError(null);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quickAction: "UPDATE_PRESENTATION",
          ativo: nextAtivo,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao atualizar status do Hub de Apresentação.");
        return;
      }
      await loadClinics();
    } finally {
      setTogglingHubId(null);
    }
  }

  async function handleDelete(clinic: ClinicRecord) {
    if (
      !window.confirm(
        `Remover "${clinic.name}" e todos os registros vinculados?`
      )
    ) {
      return;
    }
    setDeletingId(clinic.id);
    try {
      const res = await fetch(`/api/clinics/${clinic.id}`, { method: "DELETE" });
      if (res.ok) {
        await loadClinics();
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao remover clínica.");
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {/* Topo */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            Clínicas
          </h1>
          <p className="text-xs text-[#64748B]">
            Carteira ativa, consulta Receita Federal, infraestrutura dedicada, provisionamento multi-tenant e contratos eletrônicos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
          <button
            type="button"
            onClick={() => void loadTenants()}
            disabled={tenantsLoading}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold whitespace-nowrap text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 shrink-0 text-[#64748B] ${
                tenantsLoading ? "animate-spin" : ""
              }`}
            />
            Atualizar Ambientes
          </button>

          {subTab === "comercial" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setProvisionSeedClinic(null);
                  setProvisionOpen(true);
                }}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold whitespace-nowrap text-[#059669] transition hover:bg-emerald-100"
              >
                <Rocket className="h-3.5 w-3.5 shrink-0" />
                Provisionar Ambiente
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingClinic(null);
                  setDrawerOpen(true);
                }}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white transition hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                Nova Clínica
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setProvisionSeedClinic(null);
                setProvisionOpen(true);
              }}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white transition hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              Provisionar Novo Ambiente
            </button>
          )}
        </div>
      </div>

      {/* Seletor de Sub-Abas (/clinicas) */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
        <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1">
          <button
            type="button"
            onClick={() => setSubTab("comercial")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "comercial"
                ? "bg-[#059669] text-white"
                : "text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>Cadastro Comercial</span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono font-mono-num text-[11px] ${
                subTab === "comercial"
                  ? "bg-emerald-700/80 text-white"
                  : "bg-slate-100 text-[#64748B]"
              }`}
            >
              {clinics.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab("plataforma")}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              subTab === "plataforma"
                ? "bg-[#059669] text-white"
                : "text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Ambientes na Plataforma</span>
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono font-mono-num text-[11px] ${
                subTab === "plataforma"
                  ? "bg-emerald-700/80 text-white"
                  : "bg-slate-100 text-[#64748B]"
              }`}
            >
              {tenantsLoading && tenants.length === 0 ? "…" : tenants.length}
            </span>
          </button>
        </div>

        {/* Atalhos discretos do Hub Institucional Genérico (/apresentacao) */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px]">
          <span className="inline-flex items-center gap-1 pr-1 font-semibold text-[#64748B]">
            <QrCode className="h-3.5 w-3.5 text-[#059669]" />
            Hub Institucional:
          </span>
          <a
            href={getPresentationTelaoPath(null)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md bg-[#0F172A] px-2.5 py-1 font-semibold text-white transition hover:bg-slate-800"
          >
            Abrir Telão
            <ExternalLink className="h-2.5 w-2.5 opacity-80" />
          </a>
          <a
            href={getPresentationHubPath(null)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 font-medium text-[#0F172A] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
          >
            Ver Hub
          </a>
          <button
            type="button"
            onClick={() => void handleCopyPresentationUrl(null, "institutional")}
            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 font-medium text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A]"
          >
            {copiedHubKey === "institutional" ? (
              <>
                <Check className="h-3 w-3 text-[#059669]" />
                <span className="text-[#059669]">Copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copiar Link</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Banners de Status da Plataforma (Offline 503 / Auth 401 / Erro) */}
      {platformBanner?.kind === "offline" && (
        <div className="flex flex-col gap-2 rounded-xl border border-[#E2E8F0] bg-slate-100/80 px-4 py-2.5 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0 text-slate-500" />
            <span>
              <strong className="font-semibold text-[#0F172A]">
                Plataforma offline ou inacessível no momento.
              </strong>{" "}
              O Cadastro Comercial permanece 100% disponível.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadTenants()}
            disabled={tenantsLoading}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-50 sm:self-auto"
          >
            {tenantsLoading && <Loader2 className="h-3 w-3 animate-spin" />}
            Tentar novamente
          </button>
        </div>
      )}

      {platformBanner?.kind === "auth" && (
        <div className="flex flex-col gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">
                Falha de autenticação interna HQ ↔ Plataforma (PLATFORM_AUTH_FAILED)
              </p>
              <p className="mt-0.5 text-rose-700">
                {platformBanner.message} Sua sessão no FRdoc HQ permanece ativa.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadTenants()}
            disabled={tenantsLoading}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-800 transition hover:bg-rose-100 disabled:opacity-50 sm:self-auto"
          >
            {tenantsLoading && <Loader2 className="h-3 w-3 animate-spin" />}
            Tentar novamente
          </button>
        </div>
      )}

      {platformBanner?.kind === "error" && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{platformBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadTenants()}
            disabled={tenantsLoading}
            className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 disabled:opacity-50 sm:self-auto"
          >
            {tenantsLoading && <Loader2 className="h-3 w-3 animate-spin" />}
            Tentar novamente
          </button>
        </div>
      )}

      {subTab === "comercial" ? (
        /* ======================================================================
         * SUB-ABA 1: CADASTRO COMERCIAL (Intacta + Cruzamento com Plataforma)
         * ==================================================================== */
        <>
          {/* Resumo Minimalista */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
              <p className="text-xs text-[#64748B]">Total na Carteira</p>
              <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
                {metrics.total}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
              <p className="text-xs text-[#64748B]">Clínicas Ativas</p>
              <p className="mt-1 font-mono-num text-lg font-semibold text-[#059669]">
                {metrics.activeCount}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
              <p className="text-xs text-[#64748B]">MRR Contratado</p>
              <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
                {formatBRL(metrics.mrrCents)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
              <p className="text-xs text-[#64748B]">Custo Infra Mensal</p>
              <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
                {formatBRL(metrics.infraCents)}
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {contractFeedback && (
            <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/75 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#0F172A]">
                    Clínica cadastrada e contrato gerado automaticamente (
                    {contractFeedback.clinicName})
                  </p>
                  <p className="text-[#334155]">
                    Status:{" "}
                    <strong className="text-[#0F172A]">
                      {
                        CONTRACT_STATUS_META[
                          normalizeContractStatus(contractFeedback.status)
                        ].label
                      }
                    </strong>{" "}
                    · {contractFeedback.planSnapshot} ·{" "}
                    <span className="font-mono-num">
                      {formatBRL(contractFeedback.monthlyFeeSnapshot)}/mês
                    </span>
                  </p>
                  {contractFeedback.missingFields.length > 0 && (
                    <p className="text-[11px] text-amber-800">
                      Campos pendentes para revisão antes do envio:{" "}
                      {contractFeedback.missingFields
                        .map((f) => f.label)
                        .join(", ")}
                      .
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                <Link
                  href={contractFeedback.contractPath}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir Contrato
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopySignUrl(
                      contractFeedback.token,
                      contractFeedback.id
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                >
                  {copiedContractId === contractFeedback.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#059669]" />
                      Link copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#64748B]" />
                      Copiar link /assinar
                    </>
                  )}
                </button>
                <a
                  href={contractFeedback.pdfPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5 text-[#64748B]" />
                  PDF
                </a>
                <button
                  type="button"
                  aria-label="Fechar aviso de contrato gerado"
                  onClick={() => setContractFeedback(null)}
                  className="rounded-md p-1 text-[#64748B] transition hover:bg-emerald-100 hover:text-[#0F172A]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {presentationFeedback && (
            <div className="flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50/75 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <QrCode className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#0F172A]">
                    Hub de Apresentação (QR Code) gerado automaticamente para{" "}
                    {presentationFeedback.clinicName}
                  </p>
                  <p className="font-mono text-[11px] text-[#334155]">
                    {getPresentationHubPath(presentationFeedback.slug)}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                <a
                  href={getPresentationTelaoPath(presentationFeedback.slug)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                >
                  <QrCode className="h-3.5 w-3.5 text-cyan-300" />
                  Abrir Telão (QR Code)
                </a>
                <a
                  href={getPresentationHubPath(presentationFeedback.slug)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                >
                  <Smartphone className="h-3.5 w-3.5 text-[#059669]" />
                  Ver Hub
                </a>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyPresentationUrl(
                      presentationFeedback.slug,
                      "feedback-banner"
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                >
                  {copiedHubKey === "feedback-banner" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#059669]" />
                      <span className="text-[#059669]">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#64748B]" />
                      <span>Copiar Link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Fechar aviso do Hub de Apresentação"
                  onClick={() => setPresentationFeedback(null)}
                  className="rounded-md p-1 text-[#64748B] transition hover:bg-sky-100 hover:text-[#0F172A]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Tabela Limpa */}
          <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
            <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar nome, CNPJ, médico ou subdomínio..."
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {STATUS_FILTERS.map((opt) => {
                  const active = statusFilter === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatusFilter(opt.value)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? "bg-slate-100 text-[#0F172A]"
                          : "text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="overflow-x-auto xl:overflow-x-visible">
              <table className="w-full min-w-[900px] border-collapse text-left text-xs xl:min-w-0">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                    <th className="px-3 py-2.5 whitespace-nowrap">Clínica</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Responsável</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Plano</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Infraestrutura</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Status</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Contrato</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-12 text-center text-xs text-[#64748B]">
                        <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#059669]" />
                        Carregando clínicas...
                      </td>
                    </tr>
                  ) : filteredClinics.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-12 text-center text-xs text-[#64748B]">
                        Nenhuma clínica encontrada.
                      </td>
                    </tr>
                  ) : (
                    filteredClinics.map((clinic) => {
                      const statusMeta = CLINIC_STATUS_META[clinic.status];
                      const tierMeta = getClinicPlanMeta(
                        clinic.planTier,
                        clinic.activeDoctors
                      );
                      const ceilingAlert = getTierCeilingAlert(
                        clinic.planTier,
                        clinic.activeDoctors
                      );
                      const subdomainUrl = getSubdomainUrl(clinic.subdomain);
                      const latestContract = clinic.contracts?.[0] ?? null;

                      const contractStatusKey = normalizeContractStatus(
                        latestContract?.status ?? clinic.contractStatus
                      );
                      const contractMeta = CONTRACT_STATUS_META[contractStatusKey];
                      const fidelityEnd = latestContract?.endDate
                        ? new Date(latestContract.endDate)
                        : getFidelityEndDate(
                            clinic.contractStartDate,
                            clinic.fidelityMonths ?? defaultFidelityMonths
                          );

                      const provisioning = resolveClinicProvisioningState(
                        clinic,
                        tenantLookups
                      );
                      const matchedTenant = provisioning.matchedTenant;
                      const effectiveDomainUrl =
                        provisioning.displayUrl ?? subdomainUrl;
                      const effectiveDomainLabel =
                        clinic.subdomain ||
                        (provisioning.displaySlug
                          ? `${provisioning.displaySlug}.frdoc.com.br`
                          : null);
                      const checkingLegacySubdomain =
                        tenantsLoading &&
                        tenants.length === 0 &&
                        !provisioning.isProvisioned &&
                        Boolean(clinic.subdomain?.trim());
                      const hubConfig = parseClinicPresentationConfig(
                        clinic.presentationConfig
                      );
                      const hubActive = hubConfig.ativo !== false;
                      const hubSlug = clinic.presentationSlug?.trim() || "";

                      return (
                        <tr key={clinic.id} className="transition hover:bg-slate-50/70">
                          {/* Clínica & Origem */}
                          <td className="px-3 py-3 align-middle">
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                              {clinic.logoUrl && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={clinic.logoUrl}
                                  alt={`Logo ${clinic.name}`}
                                  className="h-5 w-5 shrink-0 rounded border border-slate-200 bg-white object-contain p-0.5"
                                />
                              )}
                              <span className="break-words text-[13px] font-semibold leading-snug text-[#0F172A]">
                                {clinic.name}
                              </span>
                              {clinic.isFounder && (
                                <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700">
                                  Abertura
                                </span>
                              )}
                            </div>

                            {effectiveDomainUrl && effectiveDomainLabel ? (
                              <a
                                href={effectiveDomainUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                title={effectiveDomainLabel}
                                className="mt-0.5 inline-flex max-w-[142px] items-center gap-1 text-[11px] text-[#64748B] hover:text-[#059669] 2xl:max-w-[185px]"
                              >
                                <span className="truncate">{effectiveDomainLabel}</span>
                                <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                              </a>
                            ) : (
                              <p className="mt-0.5 max-w-[142px] truncate tabular-nums text-[11px] text-[#64748B] 2xl:max-w-[185px]">
                                {clinic.cnpj || "Sem subdomínio"}
                              </p>
                            )}

                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {clinic.parceiro ? (
                                <span
                                  title={`Indicado por ${clinic.parceiro.name}`}
                                  className="inline-flex max-w-[142px] items-center truncate rounded border border-indigo-200/80 bg-indigo-50/70 px-1.5 py-0.5 text-[10px] font-medium leading-none text-indigo-700 2xl:max-w-[180px]"
                                >
                                  {clinic.parceiro.name}
                                </span>
                              ) : (
                                <span className="inline-flex items-center whitespace-nowrap rounded border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium leading-none text-[#64748B]">
                                  Venda Direta
                                </span>
                              )}
                            </div>

                            {/* Atalhos discretos do Hub de Apresentação (QR Code) */}
                            {hubSlug && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-medium">
                                <a
                                  href={getPresentationTelaoPath(hubSlug)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Abrir Telão (QR Code) de ${clinic.name}`}
                                  className="inline-flex items-center gap-0.5 text-[#0F172A] transition hover:text-[#059669]"
                                >
                                  <QrCode className="h-2.5 w-2.5 text-[#059669]" />
                                  <span>Telão</span>
                                </a>
                                <span className="text-slate-300">·</span>
                                <a
                                  href={getPresentationHubPath(hubSlug)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={`Abrir Hub Mobile de ${clinic.name}`}
                                  className="inline-flex items-center gap-0.5 text-[#64748B] transition hover:text-[#059669]"
                                >
                                  <span>Ver Hub</span>
                                  <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                                <span className="text-slate-300">·</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyPresentationUrl(
                                      hubSlug,
                                      clinic.id
                                    )
                                  }
                                  title={`Copiar link /apresentacao/${hubSlug}`}
                                  className="inline-flex items-center gap-0.5 text-[#64748B] transition hover:text-[#059669]"
                                >
                                  {copiedHubKey === clinic.id ? (
                                    <>
                                      <Check className="h-2.5 w-2.5 text-[#059669]" />
                                      <span className="text-[#059669]">Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-2.5 w-2.5" />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                                <span className="text-slate-300">·</span>
                                <button
                                  type="button"
                                  disabled={togglingHubId === clinic.id}
                                  onClick={() =>
                                    void handleToggleClinicHubActive(clinic)
                                  }
                                  title={
                                    hubActive
                                      ? "Hub público ativo — clique para pausar"
                                      : "Hub público pausado — clique para reativar"
                                  }
                                  className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-[9px] font-semibold leading-none transition disabled:opacity-50 ${
                                    hubActive
                                      ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                      : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                                  }`}
                                >
                                  <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      hubActive ? "bg-emerald-500" : "bg-slate-400"
                                    }`}
                                  />
                                  {hubActive ? "Ativo" : "Pausado"}
                                </button>
                              </div>
                            )}
                          </td>

                          {/* Responsável */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <p className="max-w-[120px] break-words text-xs font-medium leading-snug text-[#0F172A] 2xl:max-w-[145px]">
                              {clinic.responsibleName}
                            </p>
                            <p className="mt-0.5 whitespace-nowrap tabular-nums text-[11px] text-[#64748B]">
                              {clinic.whatsapp}
                            </p>
                          </td>

                          {/* Plano & Mensalidade */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <p className="whitespace-nowrap tabular-nums text-xs font-semibold text-[#0F172A]">
                              {formatBRL(clinic.monthlyFeeCents)}
                              <span className="text-[10px] font-normal text-[#64748B]">
                                /mês
                              </span>
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-[#64748B]">
                              <span className="whitespace-nowrap">
                                {tierMeta.label} · {clinic.activeDoctors} méd.
                              </span>
                              {ceilingAlert.show && clinic.status !== "CANCELED" && (
                                <span
                                  title={ceilingAlert.message}
                                  className="ml-1 whitespace-nowrap font-medium text-amber-700"
                                >
                                  ({ceilingAlert.ratioLabel})
                                </span>
                              )}
                            </p>
                          </td>

                          {/* Infraestrutura & Cruzamento Multi-Tenant */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <p className="text-[11px] font-medium leading-tight text-[#0F172A]">
                              {getInfraTypeLabel(clinic.infraType)}
                            </p>
                            <p className="mt-0.5 tabular-nums text-[10px] text-[#64748B]">
                              {clinic.infraCostCents === 0
                                ? "R$ 0,00"
                                : `${formatBRL(clinic.infraCostCents)}/mês`}
                            </p>

                            <div className="mt-1">
                              {matchedTenant ? (
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-1">
                                    <span
                                      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
                                        matchedTenant.status === "ativo"
                                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                          : "border-rose-200 bg-rose-50 text-rose-700"
                                      }`}
                                    >
                                      <span
                                        className={`h-1.5 w-1.5 rounded-full ${
                                          matchedTenant.status === "ativo"
                                            ? "bg-emerald-500"
                                            : "bg-rose-500"
                                        }`}
                                      />
                                      {matchedTenant.status === "ativo"
                                        ? "Ativo"
                                        : "Suspenso"}
                                    </span>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setStatusModalTenant(matchedTenant)
                                      }
                                      className="rounded border border-[#E2E8F0] bg-white px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A]"
                                    >
                                      {matchedTenant.status === "ativo"
                                        ? "Suspender"
                                        : "Reativar"}
                                    </button>
                                  </div>
                                  {clinic.provisionedAt && (
                                    <p
                                      title={`Provisionado em ${formatDateBR(clinic.provisionedAt)}`}
                                      className="tabular-nums text-[10px] text-[#64748B]"
                                    >
                                      Prov. {formatDateBR(clinic.provisionedAt)}
                                    </p>
                                  )}
                                </div>
                              ) : provisioning.hasPersistedLink ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    <Link2 className="h-2.5 w-2.5" />
                                    Provisionado
                                  </span>
                                  {clinic.provisionedAt && (
                                    <p
                                      title={`Provisionado em ${formatDateBR(clinic.provisionedAt)}`}
                                      className="tabular-nums text-[10px] text-[#64748B]"
                                    >
                                      Em {formatDateBR(clinic.provisionedAt)}
                                    </p>
                                  )}
                                </div>
                              ) : checkingLegacySubdomain ? (
                                <span className="inline-flex items-center gap-1 text-[10px] text-[#64748B]">
                                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                  Verificando...
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProvisionSeedClinic(clinic);
                                    setProvisionOpen(true);
                                  }}
                                  title={`Provisionar ambiente na VPS para ${clinic.name}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-left text-[10px] font-semibold leading-tight text-[#059669] transition hover:bg-emerald-100"
                                >
                                  <Rocket className="h-2.5 w-2.5 shrink-0" />
                                  <span>
                                    {clinic.status === "PRE_CADASTRO"
                                      ? "Aprovar e Provisionar"
                                      : "Provisionar"}
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Status */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta.dotClass}`}
                              />
                              <span className="text-[11px] font-medium text-[#0F172A]">
                                {statusMeta.label}
                              </span>
                            </div>
                          </td>

                          {/* Contrato */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${contractMeta.dotClass}`}
                              />
                              <span className="text-[11px] font-medium text-[#0F172A]">
                                {latestContract ? contractMeta.label : "Não gerado"}
                              </span>
                            </div>
                            {fidelityEnd && (
                              <p
                                title={`Fidelidade até ${formatDateBR(fidelityEnd)}`}
                                className="mt-0.5 whitespace-nowrap tabular-nums text-[10px] text-[#64748B]"
                              >
                                Até {formatDateBR(fidelityEnd)}
                              </p>
                            )}
                            {latestContract && (
                              <div className="mt-1 flex items-center gap-1.5 text-[10px] font-medium">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopySignUrl(
                                      latestContract.token,
                                      latestContract.id
                                    )
                                  }
                                  title="Copiar link de assinatura (/assinar)"
                                  className="inline-flex items-center gap-0.5 text-[#64748B] transition hover:text-[#059669]"
                                >
                                  {copiedContractId === latestContract.id ? (
                                    <>
                                      <Check className="h-2.5 w-2.5 text-[#059669]" />
                                      <span className="text-[#059669]">Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="h-2.5 w-2.5" />
                                      <span>Link</span>
                                    </>
                                  )}
                                </button>
                                <span className="text-slate-300">·</span>
                                <a
                                  href={`/api/contracts/${latestContract.id}/pdf`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Abrir PDF nativo do contrato"
                                  className="inline-flex items-center gap-0.5 text-[#64748B] transition hover:text-[#059669]"
                                >
                                  <Download className="h-2.5 w-2.5" />
                                  <span>PDF</span>
                                </a>
                              </div>
                            )}
                          </td>

                          {/* Ações */}
                          <td className="px-3 py-3 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-1 whitespace-nowrap">
                              <Link
                                href={`/propostas/nova?clienteId=${clinic.id}`}
                                title={`Gerar Proposta Comercial para ${clinic.name}`}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-[#0F172A] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
                              >
                                <FileText className="h-3 w-3 shrink-0 text-[#059669]" />
                                Proposta
                              </Link>

                              {latestContract ? (
                                <Link
                                  href={`/clinics/${clinic.id}/contract`}
                                  title={`Abrir contrato de ${clinic.name}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-[#059669] transition hover:bg-emerald-100/70"
                                >
                                  <FileSignature className="h-3 w-3 shrink-0" />
                                  Ver Contrato
                                </Link>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleGenerateOrOpenContract(clinic)}
                                  disabled={generatingId === clinic.id}
                                  title={`Gerar contrato preenchido automaticamente com os dados de ${clinic.name}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-[#059669] transition hover:border-emerald-300 hover:bg-emerald-50/60 disabled:opacity-50"
                                >
                                  {generatingId === clinic.id ? (
                                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                                  ) : (
                                    <FileSignature className="h-3 w-3 shrink-0" />
                                  )}
                                  Contrato
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingClinic(clinic);
                                  setDrawerOpen(true);
                                }}
                                title={`Editar ${clinic.name}`}
                                aria-label={`Editar ${clinic.name}`}
                                className="inline-flex shrink-0 items-center justify-center rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:border-slate-300 hover:bg-slate-50 hover:text-[#0F172A]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleDelete(clinic)}
                                disabled={deletingId === clinic.id}
                                title={`Excluir ${clinic.name}`}
                                aria-label={`Excluir ${clinic.name}`}
                                className="inline-flex shrink-0 items-center justify-center rounded-md border border-[#E2E8F0] bg-white p-1.5 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                              >
                                {deletingId === clinic.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Trash2 className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* ======================================================================
         * SUB-ABA 2: AMBIENTES NA PLATAFORMA (frdoc_master)
         * ==================================================================== */
        <div className="space-y-4">
          {tenantDeleteFeedback && (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-950">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#0F172A]">
                    Ambiente &ldquo;{tenantDeleteFeedback.tenant.nome}&rdquo; (
                    <span className="font-mono font-mono-num">
                      {tenantDeleteFeedback.tenant.slug}.frdoc.com.br
                    </span>
                    ) excluído permanentemente.
                  </p>
                  <p className="text-[#334155]">
                    Banco removido na VPS:{" "}
                    <code className="rounded bg-emerald-100/90 px-1.5 py-0.5 font-mono font-mono-num font-semibold text-emerald-900">
                      {tenantDeleteFeedback.dbName}
                    </code>
                    . O Cadastro Comercial e os contratos no HQ permanecem
                    preservados
                    {tenantDeleteFeedback.hqUnlink?.synced &&
                    (tenantDeleteFeedback.hqUnlink.unlinkedCount ?? 0) > 0
                      ? " (vínculo técnico limpo automaticamente)."
                      : "."}
                  </p>
                  {tenantDeleteFeedback.hqUnlink?.synced === false &&
                    tenantDeleteFeedback.hqUnlink.warning && (
                      <p className="text-[11px] font-medium text-amber-800">
                        {tenantDeleteFeedback.hqUnlink.warning}
                      </p>
                    )}
                </div>
              </div>
              <button
                type="button"
                aria-label="Fechar aviso de ambiente excluído"
                onClick={() => setTenantDeleteFeedback(null)}
                className="rounded-md p-1 text-[#64748B] transition hover:bg-emerald-100 hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
            <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  value={tenantSearch}
                  onChange={(e) => setTenantSearch(e.target.value)}
                  placeholder="Filtrar por nome, slug, banco ou plano..."
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setProvisionSeedClinic(null);
                  setProvisionOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Provisionar Novo Ambiente
              </button>
            </div>

            <div className="overflow-x-auto xl:overflow-x-visible">
              <table className="w-full min-w-[860px] border-collapse text-left text-xs xl:min-w-0">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                    <th className="px-3 py-2.5 whitespace-nowrap">Clínica / Subdomínio</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Banco Isolado</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Plano</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Cor</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Status</th>
                    <th className="px-2.5 py-2.5 whitespace-nowrap 2xl:px-3">Acessos</th>
                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {tenantsLoading && tenants.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-3 py-12 text-center text-xs text-[#64748B]"
                      >
                        <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#059669]" />
                        Consultando registros em frdoc_master...
                      </td>
                    </tr>
                  ) : filteredTenants.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-3 py-14 text-center">
                        <Database className="mx-auto mb-2.5 h-7 w-7 text-slate-300" />
                        <p className="text-xs font-semibold text-[#0F172A]">
                          {platformBanner?.kind === "offline"
                            ? "Plataforma offline no momento"
                            : "Nenhum ambiente encontrado"}
                        </p>
                        <p className="mt-1 text-[11px] text-[#64748B]">
                          {platformBanner?.kind === "offline"
                            ? "Inicie o servidor da plataforma FRdoc e clique em Atualizar Ambientes."
                            : "Provisione o primeiro ambiente isolado ou ajuste o filtro acima."}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredTenants.map((tenant) => {
                      const isDemo = tenant.slug === "demo";
                      const isActive = tenant.status === "ativo";
                      const painelUrl = `https://${tenant.slug}.frdoc.com.br`;
                      const pwaUrl = `https://app-${tenant.slug}.frdoc.com.br`;
                      const hexColor =
                        normalizeHexColor(tenant.cor_primaria) ??
                        DEFAULT_PRIMARY_COLOR;
                      const planDisplay = getPlatformPlanDisplay(
                        tenant.plan ?? tenant.plano,
                        tenant.maxActiveDoctors ?? tenant.max_active_doctors
                      );
                      const linkedHqClinic =
                        clinicsByTenantSlug.get(
                          tenant.slug.trim().toLowerCase()
                        ) ?? null;

                      return (
                        <tr
                          key={tenant.id || tenant.slug}
                          className="transition hover:bg-slate-50/70"
                        >
                          {/* Nome & Subdomínio */}
                          <td className="px-3 py-3 align-middle">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[13px] font-semibold leading-snug text-[#0F172A]">
                                {tenant.nome}
                              </span>
                              {isDemo && (
                                <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                                  Clínica 0 — Demo
                                </span>
                              )}
                              {linkedHqClinic && !isDemo && (
                                <span
                                  title={`Vinculado ao cadastro comercial: ${linkedHqClinic.name}`}
                                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
                                >
                                  <Link2 className="h-2.5 w-2.5" />
                                  HQ
                                </span>
                              )}
                            </div>
                            <p
                              title={`${tenant.slug}.frdoc.com.br`}
                              className="mt-0.5 max-w-[165px] truncate font-mono text-[11px] text-[#64748B] 2xl:max-w-[210px]"
                            >
                              {tenant.slug}.frdoc.com.br
                            </p>
                          </td>

                          {/* Banco */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <span
                              title={tenant.db_name}
                              className="inline-flex max-w-[148px] items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap text-[#0F172A] 2xl:max-w-[185px]"
                            >
                              <Database className="h-3 w-3 shrink-0 text-[#64748B]" />
                              <span className="truncate">{tenant.db_name}</span>
                            </span>
                          </td>

                          {/* Plano */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <div
                              title={planDisplay.tooltip}
                              className="inline-flex flex-col items-start gap-0.5"
                            >
                              <span className="inline-flex items-center rounded-md border border-[#E2E8F0] bg-slate-100 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-[#0F172A]">
                                {planDisplay.label}
                              </span>
                              <span
                                className={`whitespace-nowrap text-[10px] leading-tight ${
                                  planDisplay.isCustomLimit
                                    ? "font-medium text-emerald-700"
                                    : "text-[#64748B]"
                                }`}
                              >
                                {planDisplay.limitSubtitle}
                              </span>
                            </div>
                          </td>

                          {/* Cor Primária */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <span
                                className="h-3.5 w-3.5 shrink-0 rounded border border-slate-300"
                                style={{ backgroundColor: hexColor }}
                              />
                              <span className="font-mono text-[11px] font-medium text-[#0F172A]">
                                {hexColor}
                              </span>
                            </div>
                          </td>

                          {/* Status */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <span
                              className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                isActive
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-rose-200 bg-rose-50 text-rose-700"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  isActive ? "bg-emerald-500" : "bg-rose-500"
                                }`}
                              />
                              {isActive ? "Ativo" : "Suspenso"}
                            </span>
                          </td>

                          {/* Links Rápidos */}
                          <td className="px-2.5 py-3 align-middle 2xl:px-3">
                            <div className="flex items-center gap-1 whitespace-nowrap">
                              <a
                                href={painelUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
                              >
                                <span>Painel</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                              <a
                                href={pwaUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] transition hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-700"
                              >
                                <Smartphone className="h-2.5 w-2.5 text-sky-600" />
                                <span>PWA</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            </div>
                          </td>

                          {/* Ações */}
                          <td className="px-3 py-3 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setEditModalTenant(tenant)}
                                title={`Editar identidade e plano de ${tenant.nome}`}
                                className="inline-flex h-[30px] items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs font-medium whitespace-nowrap text-[#0F172A] transition hover:bg-slate-50"
                              >
                                <Palette className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                                Identidade
                              </button>

                              <button
                                type="button"
                                onClick={() => setStatusModalTenant(tenant)}
                                title={
                                  isActive
                                    ? `Suspender ambiente ${tenant.nome}`
                                    : `Reativar ambiente ${tenant.nome}`
                                }
                                className={`inline-flex h-[30px] items-center gap-1 rounded-md border px-2.5 text-xs font-semibold whitespace-nowrap transition ${
                                  isActive
                                    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                    : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                }`}
                              >
                                <Power className="h-3.5 w-3.5 shrink-0" />
                                {isActive ? "Suspender" : "Reativar"}
                              </button>

                              {isDemo ? (
                                <button
                                  type="button"
                                  disabled
                                  title="Ambiente Demo protegido contra exclusão"
                                  aria-label="Ambiente Demo protegido contra exclusão"
                                  className="inline-flex h-[30px] w-[30px] shrink-0 cursor-not-allowed items-center justify-center rounded-md border border-[#E2E8F0] bg-slate-50 text-slate-400 opacity-60"
                                >
                                  <Lock className="h-3.5 w-3.5" />
                                </button>
                              ) : isActive ? (
                                <button
                                  type="button"
                                  disabled
                                  title="Suspenda o ambiente antes de excluir"
                                  aria-label={`Suspenda o ambiente ${tenant.nome} antes de excluir`}
                                  className="inline-flex h-[30px] w-[30px] shrink-0 cursor-not-allowed items-center justify-center rounded-md border border-[#E2E8F0] bg-white text-slate-400 opacity-40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTenantDeleteFeedback(null);
                                    setDeleteModalTenant(tenant);
                                  }}
                                  title="Excluir ambiente e banco na VPS"
                                  aria-label={`Excluir ambiente ${tenant.nome} e banco na VPS`}
                                  className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md border border-rose-200 bg-white text-rose-600 transition hover:border-rose-300 hover:bg-rose-50"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Comercial Original */}
      <ClinicModal
        open={drawerOpen}
        clinic={editingClinic}
        partners={partners}
        defaultFidelityMonths={defaultFidelityMonths}
        presentationDefaults={presentationDefaults}
        onClose={() => setDrawerOpen(false)}
        onSaved={(result?: ClinicSaveResult) => {
          if (result?.contract) {
            setContractFeedback(result.contract);
          }
          if (!editingClinic && result?.clinic?.presentationSlug) {
            setPresentationFeedback({
              clinicName: result.clinic.name,
              slug: result.clinic.presentationSlug,
            });
          }
          void loadClinics();
        }}
      />

      {/* Modal de Provisionamento Multi-Tenant */}
      <ProvisionClinicModal
        open={provisionOpen}
        clinic={provisionSeedClinic}
        clinics={clinics}
        tenants={tenants}
        onClose={() => {
          setProvisionOpen(false);
          setProvisionSeedClinic(null);
        }}
        onProvisioned={(tenant, response) =>
          void handleClinicProvisioned(tenant, response)
        }
      />

      {/* Modais de Status e Identidade do Tenant */}
      <TenantStatusModal
        open={Boolean(statusModalTenant)}
        tenant={statusModalTenant}
        onClose={() => setStatusModalTenant(null)}
        onUpdated={handleTenantUpsert}
      />

      <EditTenantModal
        open={Boolean(editModalTenant)}
        tenant={editModalTenant}
        onClose={() => setEditModalTenant(null)}
        onUpdated={handleTenantUpsert}
      />

      <DeleteTenantModal
        open={Boolean(deleteModalTenant)}
        tenant={deleteModalTenant}
        onClose={() => setDeleteModalTenant(null)}
        onDeleted={handleTenantDeleted}
      />
    </div>
  );
}
