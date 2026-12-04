"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ClinicStatus } from "@prisma/client";
import {
  AlertTriangle,
  Building2,
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSignature,
  FileText,
  Layers,
  Link2,
  Loader2,
  Palette,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Rocket,
  Search,
  ShieldAlert,
  Smartphone,
  Trash2,
  WifiOff,
} from "lucide-react";
import {
  ClinicModal,
  type ClinicRecord,
  type PartnerOption,
} from "@/components/ClinicModal";
import { ProvisionClinicModal } from "@/components/ProvisionClinicModal";
import {
  EditTenantModal,
  TenantStatusModal,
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
} from "@/lib/contract";
import { formatBRL, formatDateBR, getSubdomainUrl } from "@/lib/format";
import type {
  HqProvisionClinicResponse,
  PlatformListTenantsResponse,
  PlatformTenant,
} from "@/lib/platform-api";
import {
  CLINIC_STATUS_META,
  getClinicPlanMeta,
  getTierCeilingAlert,
  INFRA_TYPE_LABELS,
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ClinicStatus>("ALL");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingClinic, setEditingClinic] = useState<ClinicRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [copiedContractId, setCopiedContractId] = useState<string | null>(null);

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
    return tenants.filter(
      (t) =>
        t.nome.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.db_name.toLowerCase().includes(q) ||
        t.plano.toLowerCase().includes(q)
    );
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
    try {
      const res = await fetch("/api/contracts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clinicId: clinic.id }),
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            Clínicas
          </h1>
          <p className="text-xs text-[#64748B]">
            Carteira ativa, consulta Receita Federal, infraestrutura dedicada, provisionamento multi-tenant e contratos eletrônicos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadTenants()}
            disabled={tenantsLoading}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#64748B] ${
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
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-[#059669] transition hover:bg-emerald-100"
              >
                <Rocket className="h-3.5 w-3.5" />
                Provisionar Ambiente
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingClinic(null);
                  setDrawerOpen(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
              >
                <Plus className="h-3.5 w-3.5" />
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
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" />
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

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1160px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                    <th className="px-4 py-2.5">Clínica</th>
                    <th className="px-4 py-2.5">Origem</th>
                    <th className="px-4 py-2.5">Responsável</th>
                    <th className="px-4 py-2.5">Plano & Mensalidade</th>
                    <th className="px-4 py-2.5">Infraestrutura & Ambiente</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Contrato</th>
                    <th className="px-4 py-2.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-xs text-[#64748B]">
                        <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#059669]" />
                        Carregando clínicas...
                      </td>
                    </tr>
                  ) : filteredClinics.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-12 text-center text-xs text-[#64748B]">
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

                      return (
                        <tr key={clinic.id} className="transition hover:bg-slate-50/70">
                          {/* Clínica */}
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[13px] font-medium text-[#0F172A]">
                                {clinic.name}
                              </span>
                              {clinic.isFounder && (
                                <span className="text-[10px] font-medium text-emerald-700">
                                  · Abertura
                                </span>
                              )}
                            </div>
                            {effectiveDomainUrl && effectiveDomainLabel ? (
                              <a
                                href={effectiveDomainUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[#64748B] hover:text-[#059669]"
                              >
                                <span>{effectiveDomainLabel}</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            ) : (
                              <p className="mt-0.5 font-mono-num text-[11px] text-[#64748B]">
                                {clinic.cnpj || "Sem subdomínio"}
                              </p>
                            )}
                          </td>

                          {/* Origem (Venda Direta ou Parceiro Indicador) */}
                          <td className="px-4 py-3 align-middle">
                            {clinic.parceiro ? (
                              <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                                {clinic.parceiro.name}
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
                                Venda Direta
                              </span>
                            )}
                          </td>

                          {/* Responsável */}
                          <td className="px-4 py-3 align-middle">
                            <p className="text-xs font-medium text-[#0F172A]">
                              {clinic.responsibleName}
                            </p>
                            <p className="font-mono-num text-[11px] text-[#64748B]">
                              {clinic.whatsapp}
                            </p>
                          </td>

                          {/* Plano & Mensalidade */}
                          <td className="px-4 py-3 align-middle">
                            <p className="font-mono-num text-[13px] font-semibold text-[#0F172A]">
                              {formatBRL(clinic.monthlyFeeCents)}
                              <span className="font-sans text-[11px] font-normal text-[#64748B]">
                                /mês
                              </span>
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              {tierMeta.label} · {clinic.activeDoctors} méd.
                              {ceilingAlert.show && clinic.status !== "CANCELED" && (
                                <span className="ml-1 font-medium text-amber-700">
                                  ({ceilingAlert.ratioLabel})
                                </span>
                              )}
                            </p>
                          </td>

                          {/* Infraestrutura & Cruzamento Multi-Tenant */}
                          <td className="px-4 py-3 align-middle">
                            <p className="text-xs text-[#0F172A]">
                              {INFRA_TYPE_LABELS[clinic.infraType]}
                            </p>
                            <p className="font-mono-num text-[11px] text-[#64748B]">
                              {clinic.infraCostCents === 0
                                ? "R$ 0,00"
                                : `${formatBRL(clinic.infraCostCents)}/mês`}
                            </p>

                            <div className="mt-1.5">
                              {matchedTenant ? (
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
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
                                        ? "Ambiente Ativo"
                                        : "Ambiente Suspenso"}
                                    </span>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setStatusModalTenant(matchedTenant)
                                      }
                                      className="rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-medium text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A]"
                                    >
                                      {matchedTenant.status === "ativo"
                                        ? "Suspender"
                                        : "Reativar"}
                                    </button>
                                  </div>
                                  {clinic.provisionedAt && (
                                    <p className="font-mono-num text-[10px] text-[#64748B]">
                                      Provisionado em {formatDateBR(clinic.provisionedAt)}
                                    </p>
                                  )}
                                </div>
                              ) : provisioning.hasPersistedLink ? (
                                <div className="space-y-1">
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                    <Link2 className="h-3 w-3" />
                                    Ambiente Provisionado
                                  </span>
                                  {clinic.provisionedAt && (
                                    <p className="font-mono-num text-[10px] text-[#64748B]">
                                      Em {formatDateBR(clinic.provisionedAt)}
                                    </p>
                                  )}
                                </div>
                              ) : checkingLegacySubdomain ? (
                                <span className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  Verificando ambiente...
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProvisionSeedClinic(clinic);
                                    setProvisionOpen(true);
                                  }}
                                  title={`Provisionar ambiente na VPS para ${clinic.name}`}
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-[#059669] transition hover:bg-emerald-100"
                                >
                                  <Rocket className="h-3 w-3" />
                                  {clinic.status === "PRE_CADASTRO"
                                    ? "Aprovar e Provisionar"
                                    : "Provisionar ambiente"}
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Status */}
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                              />
                              <span className="text-xs font-medium text-[#0F172A]">
                                {statusMeta.label}
                              </span>
                            </div>
                          </td>

                          {/* Contrato */}
                          <td className="px-4 py-3 align-middle">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${contractMeta.dotClass}`}
                              />
                              <span className="text-xs font-medium text-[#0F172A]">
                                {latestContract ? contractMeta.label : "Não gerado"}
                              </span>
                            </div>
                            {fidelityEnd && (
                              <p className="mt-0.5 font-mono-num text-[11px] text-[#64748B]">
                                Fidelidade até {formatDateBR(fidelityEnd)}
                              </p>
                            )}
                          </td>

                          {/* Ações */}
                          <td className="px-4 py-3 text-right align-middle">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <Link
                                href={`/propostas/nova?clienteId=${clinic.id}`}
                                title={`Gerar Proposta Comercial para ${clinic.name}`}
                                className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
                              >
                                <FileText className="h-3 w-3 text-[#059669]" />
                                Gerar Proposta
                              </Link>

                              {latestContract ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleCopySignUrl(
                                        latestContract.token,
                                        latestContract.id
                                      )
                                    }
                                    title="Copiar link de assinatura /assinar"
                                    className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                                  >
                                    {copiedContractId === latestContract.id ? (
                                      <>
                                        <Check className="h-3 w-3 text-[#059669]" />
                                        Copiado
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3 w-3 text-[#64748B]" />
                                        Link
                                      </>
                                    )}
                                  </button>

                                  <a
                                    href={`/api/contracts/${latestContract.id}/pdf`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Abrir PDF nativo do contrato"
                                    className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                                  >
                                    <Download className="h-3 w-3 text-[#64748B]" />
                                    PDF
                                  </a>

                                  <Link
                                    href={`/clinics/${clinic.id}/contract`}
                                    className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#059669] transition hover:bg-emerald-50/50"
                                  >
                                    Detalhes
                                  </Link>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleGenerateOrOpenContract(clinic)}
                                  disabled={generatingId === clinic.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#059669] transition hover:bg-emerald-50/60 disabled:opacity-50"
                                >
                                  {generatingId === clinic.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <FileSignature className="h-3 w-3" />
                                  )}
                                  Gerar Contrato
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingClinic(clinic);
                                  setDrawerOpen(true);
                                }}
                                aria-label={`Editar ${clinic.name}`}
                                className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleDelete(clinic)}
                                disabled={deletingId === clinic.id}
                                aria-label={`Remover ${clinic.name}`}
                                className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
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

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                  <th className="px-4 py-2.5">Clínica / Subdomínio</th>
                  <th className="px-4 py-2.5">Banco Isolado</th>
                  <th className="px-4 py-2.5">Plano</th>
                  <th className="px-4 py-2.5">Cor Primária</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Acessos Web & PWA</th>
                  <th className="px-4 py-2.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {tenantsLoading && tenants.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-12 text-center text-xs text-[#64748B]"
                    >
                      <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#059669]" />
                      Consultando registros em frdoc_master...
                    </td>
                  </tr>
                ) : filteredTenants.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-14 text-center">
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
                        <td className="px-4 py-3 align-middle">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-medium text-[#0F172A]">
                              {tenant.nome}
                            </span>
                            {isDemo && (
                              <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                                Clínica 0 — Demo
                              </span>
                            )}
                            {linkedHqClinic && !isDemo && (
                              <span
                                title={`Vinculado ao cadastro comercial: ${linkedHqClinic.name}`}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700"
                              >
                                <Link2 className="h-2.5 w-2.5" />
                                Vinculado ao HQ
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono font-mono-num text-[11px] text-[#64748B]">
                            {tenant.slug}.frdoc.com.br
                          </p>
                        </td>

                        {/* Banco */}
                        <td className="px-4 py-3 align-middle">
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 font-mono font-mono-num text-xs font-medium text-[#0F172A]">
                            <Database className="h-3 w-3 text-[#64748B]" />
                            {tenant.db_name}
                          </span>
                        </td>

                        {/* Plano */}
                        <td className="px-4 py-3 align-middle">
                          <span className="rounded-md border border-[#E2E8F0] bg-slate-100 px-2 py-0.5 text-xs font-medium text-[#0F172A] capitalize">
                            {tenant.plano}
                          </span>
                        </td>

                        {/* Cor Primária */}
                        <td className="px-4 py-3 align-middle">
                          <div className="inline-flex items-center gap-2">
                            <span
                              className="h-3.5 w-3.5 rounded border border-slate-300"
                              style={{ backgroundColor: hexColor }}
                            />
                            <span className="font-mono font-mono-num text-xs font-medium text-[#0F172A]">
                              {hexColor}
                            </span>
                          </div>
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3 align-middle">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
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
                        <td className="px-4 py-3 align-middle">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <a
                              href={painelUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
                            >
                              <span>Painel</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                            <a
                              href={pwaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] transition hover:border-sky-300 hover:bg-sky-50/50 hover:text-sky-700"
                            >
                              <Smartphone className="h-3 w-3 text-sky-600" />
                              <span>App PWA</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </td>

                        {/* Ações */}
                        <td className="px-4 py-3 text-right align-middle">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditModalTenant(tenant)}
                              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                            >
                              <Palette className="h-3 w-3 text-[#64748B]" />
                              Editar Identidade
                            </button>

                            <button
                              type="button"
                              onClick={() => setStatusModalTenant(tenant)}
                              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-semibold transition ${
                                isActive
                                  ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              }`}
                            >
                              <Power className="h-3 w-3" />
                              {isActive ? "Suspender" : "Reativar"}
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
      )}

      {/* Drawer Comercial Original */}
      <ClinicModal
        open={drawerOpen}
        clinic={editingClinic}
        partners={partners}
        defaultFidelityMonths={defaultFidelityMonths}
        onClose={() => setDrawerOpen(false)}
        onSaved={() => void loadClinics()}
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
    </div>
  );
}
