"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ClinicStatus, PlanTier } from "@prisma/client";
import {
  Building2,
  FileText,
  Info,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { SlideOverDrawer } from "@/components/SlideOverDrawer";
import { formatBRL, formatDateBR } from "@/lib/format";
import {
  calculateOfficialPricing,
  CLINIC_STATUS_META,
  getClinicPlanMeta,
  OFFICIAL_PLAN_OPTIONS,
  type OfficialPlanCode,
} from "@/lib/pricing";

interface PartnerClinicRow {
  id: string;
  name: string;
  cnpj: string | null;
  responsibleName: string;
  whatsapp: string;
  email: string | null;
  status: ClinicStatus;
  activeDoctors: number;
  planTier: PlanTier;
  setupFeeCents: number;
  monthlyFeeCents: number;
  technicalNotes: string | null;
  startDate: string;
  createdAt: string;
}

type PartnerFilter = "ALL" | "PRE_CADASTRO" | "ACTIVE" | "CANCELED";

export function PartnerIndicacoesClient({
  partnerName,
}: {
  partnerName?: string;
}) {
  const [clinics, setClinics] = useState<PartnerClinicRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PartnerFilter>("ALL");

  // Drawer Nova / Editar Indicação (apenas PRE_CADASTRO)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<PartnerClinicRow | null>(null);
  const [name, setName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [responsibleName, setResponsibleName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [selectedPlanCode, setSelectedPlanCode] =
    useState<OfficialPlanCode>("SOLO");
  const [activeDoctors, setActiveDoctors] = useState(1);
  const [technicalNotes, setTechnicalNotes] = useState("");
  const [searchingCnpj, setSearchingCnpj] = useState(false);
  const [cnpjNote, setCnpjNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadClinics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/clinics", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? "Erro ao carregar suas indicações.");
      }
      setClinics(data.clinics ?? []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar indicações."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadClinics();
  }, [loadClinics]);

  const filteredClinics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clinics.filter((c) => {
      if (statusFilter !== "ALL" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.responsibleName.toLowerCase().includes(q) ||
        (c.cnpj ?? "").toLowerCase().includes(q) ||
        c.whatsapp.toLowerCase().includes(q)
      );
    });
  }, [clinics, search, statusFilter]);

  const metrics = useMemo(() => {
    const preCadastro = clinics.filter((c) => c.status === "PRE_CADASTRO");
    const active = clinics.filter((c) => c.status === "ACTIVE");
    const canceled = clinics.filter((c) => c.status === "CANCELED");
    return {
      total: clinics.length,
      preCadastroCount: preCadastro.length,
      activeCount: active.length,
      canceledCount: canceled.length,
    };
  }, [clinics]);

  const officialPreview = useMemo(
    () => calculateOfficialPricing(activeDoctors),
    [activeDoctors]
  );

  function openNewIndication() {
    setEditing(null);
    setName("");
    setCnpj("");
    setResponsibleName("");
    setWhatsapp("");
    setEmail("");
    setSelectedPlanCode("SOLO");
    setActiveDoctors(1);
    setTechnicalNotes("");
    setCnpjNote(null);
    setFormError(null);
    setDrawerOpen(true);
  }

  function openEditIndication(clinic: PartnerClinicRow) {
    if (clinic.status !== "PRE_CADASTRO") return;
    const planMeta = getClinicPlanMeta(clinic.planTier, clinic.activeDoctors);
    setEditing(clinic);
    setName(clinic.name);
    setCnpj(clinic.cnpj ?? "");
    setResponsibleName(clinic.responsibleName);
    setWhatsapp(clinic.whatsapp);
    setEmail(clinic.email ?? "");
    setSelectedPlanCode(planMeta.code);
    setActiveDoctors(Math.max(1, clinic.activeDoctors));
    setTechnicalNotes(clinic.technicalNotes ?? "");
    setCnpjNote(null);
    setFormError(null);
    setDrawerOpen(true);
  }

  function handleSelectPlan(code: OfficialPlanCode) {
    setSelectedPlanCode(code);
    const opt = OFFICIAL_PLAN_OPTIONS.find((p) => p.code === code);
    if (!opt) return;
    const inRange =
      activeDoctors >= opt.minDoctors &&
      (opt.maxDoctors === null || activeDoctors <= opt.maxDoctors);
    if (!inRange) {
      setActiveDoctors(opt.minDoctors);
    }
  }

  function handleDoctorsChange(next: number) {
    const safe = Math.max(1, Math.min(500, Math.trunc(next || 1)));
    setActiveDoctors(safe);
    const calc = calculateOfficialPricing(safe);
    setSelectedPlanCode(calc.planCode);
  }

  async function handleLookupCnpj() {
    const digits = cnpj.replace(/\D/g, "");
    if (digits.length !== 14) {
      setCnpjNote("Digite os 14 números do CNPJ.");
      return;
    }
    setSearchingCnpj(true);
    setCnpjNote(null);
    try {
      const res = await fetch(`/api/cnpj/${digits}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCnpjNote(data.error ?? "Não foi possível consultar o CNPJ.");
        return;
      }
      if (data.cnpj) setCnpj(data.cnpj);
      if (data.tradeName || data.legalName) {
        setName(data.tradeName || data.legalName);
      }
      if (data.email && !email.trim()) setEmail(data.email);
      if (data.phone && !whatsapp.trim()) setWhatsapp(data.phone);
      if (
        Array.isArray(data.partners) &&
        data.partners[0]?.name &&
        !responsibleName.trim()
      ) {
        setResponsibleName(data.partners[0].name);
      }
      setCnpjNote(`Receita Federal: ${data.statusText || "CNPJ localizado"}.`);
    } catch {
      setCnpjNote("Falha ao consultar CNPJ.");
    } finally {
      setSearchingCnpj(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSaving(true);

    try {
      const payload = {
        name: name.trim(),
        cnpj: cnpj.trim() || null,
        responsibleName: responsibleName.trim(),
        whatsapp: whatsapp.trim(),
        email: email.trim() || null,
        activeDoctors,
        technicalNotes: technicalNotes.trim() || null,
      };

      const url = editing ? `/api/clinics/${editing.id}` : "/api/clinics";
      const res = await fetch(url, {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFormError(data.error ?? "Erro ao salvar indicação.");
        return;
      }

      setDrawerOpen(false);
      setFeedback(
        editing
          ? `Pré-cadastro de "${name.trim()}" atualizado.`
          : `Indicação "${name.trim()}" registrada como Pré-cadastro.`
      );
      await loadClinics();
    } catch {
      setFormError("Falha de comunicação com o servidor.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            Minhas Indicações
          </h1>
          <p className="text-xs text-[#64748B]">
            Cadastre clínicas em negociação como pré-cadastro e acompanhe o status de ativação.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadClinics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#64748B] ${
                loading ? "animate-spin" : ""
              }`}
            />
            Atualizar
          </button>

          <button
            type="button"
            onClick={openNewIndication}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova Indicação
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Total de Indicações</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
            {metrics.total}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Em Pré-cadastro</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-indigo-700">
            {metrics.preCadastroCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Clínicas Ativas</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#059669]">
            {metrics.activeCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Canceladas</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#64748B]">
            {metrics.canceledCount}
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Tabela de Indicações */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar clínica, médico, CNPJ ou WhatsApp..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { value: "ALL", label: "Todas" },
                { value: "PRE_CADASTRO", label: "Pré-cadastro" },
                { value: "ACTIVE", label: "Ativas" },
                { value: "CANCELED", label: "Canceladas" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  statusFilter === opt.value
                    ? "bg-slate-100 text-[#0F172A]"
                    : "text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                <th className="px-4 py-2.5">Clínica</th>
                <th className="px-4 py-2.5">Médico Responsável & Contato</th>
                <th className="px-4 py-2.5">Plano Pretendido</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Data</th>
                <th className="px-4 py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-12 text-center text-xs text-[#64748B]"
                  >
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#059669]" />
                    Carregando suas indicações...
                  </td>
                </tr>
              ) : filteredClinics.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-14 text-center text-xs text-[#64748B]"
                  >
                    <Building2 className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                    <p className="font-medium text-[#0F172A]">
                      Nenhuma indicação encontrada.
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Clique em &ldquo;Nova Indicação&rdquo; para cadastrar sua primeira clínica em pré-cadastro.
                    </p>
                    <button
                      type="button"
                      onClick={openNewIndication}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Nova Indicação
                    </button>
                  </td>
                </tr>
              ) : (
                filteredClinics.map((clinic) => {
                  const statusMeta = CLINIC_STATUS_META[clinic.status];
                  const planMeta = getClinicPlanMeta(
                    clinic.planTier,
                    clinic.activeDoctors
                  );
                  const isEnterprise = planMeta.code === "ENTERPRISE";

                  return (
                    <tr
                      key={clinic.id}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3 align-middle">
                        <p className="text-[13px] font-medium text-[#0F172A]">
                          {clinic.name}
                        </p>
                        <p className="mt-0.5 font-mono-num text-[11px] text-[#64748B]">
                          {clinic.cnpj || "CNPJ não informado"}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-middle">
                        <p className="text-xs font-medium text-[#0F172A]">
                          {clinic.responsibleName}
                        </p>
                        <p className="font-mono-num text-[11px] text-[#64748B]">
                          {clinic.whatsapp}
                          {clinic.email ? ` · ${clinic.email}` : ""}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-middle">
                        <p className="font-mono-num text-xs font-semibold text-[#0F172A]">
                          {planMeta.label} ·{" "}
                          {isEnterprise && clinic.monthlyFeeCents === 0
                            ? "Sob consulta"
                            : `${formatBRL(clinic.monthlyFeeCents)}/mês`}
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          {clinic.activeDoctors}{" "}
                          {clinic.activeDoctors === 1 ? "médico" : "médicos"}{" "}
                          ativo(s)
                        </p>
                      </td>

                      <td className="px-4 py-3 align-middle">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                          />
                          {statusMeta.label}
                        </span>
                      </td>

                      <td className="px-4 py-3 align-middle font-mono-num text-[11px] text-[#64748B]">
                        {formatDateBR(clinic.createdAt)}
                      </td>

                      <td className="px-4 py-3 text-right align-middle">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Link
                            href={`/propostas/nova?clienteId=${clinic.id}`}
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
                          >
                            <FileText className="h-3 w-3 text-[#059669]" />
                            Gerar Proposta
                          </Link>

                          {clinic.status === "PRE_CADASTRO" && (
                            <button
                              type="button"
                              onClick={() => openEditIndication(clinic)}
                              title="Editar pré-cadastro"
                              className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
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

      {/* Drawer: Nova Indicação (sempre salva como PRE_CADASTRO) */}
      <SlideOverDrawer
        open={drawerOpen}
        title={editing ? "Editar Pré-cadastro" : "Nova Indicação"}
        subtitle="A clínica é salva em Pré-cadastro e vinculada automaticamente ao seu perfil de parceiro."
        widthClass="max-w-lg"
        onClose={() => setDrawerOpen(false)}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="partner-indication-form"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editing ? "Salvar Pré-cadastro" : "Registrar Indicação"}
            </button>
          </div>
        }
      >
        <form
          id="partner-indication-form"
          onSubmit={handleSubmit}
          className="space-y-4"
        >
          <div className="flex items-start gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 p-3 text-[11px] text-indigo-950">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
            <span>
              Novas indicações entram sempre com status{" "}
              <strong>Pré-cadastro</strong>
              {partnerName ? (
                <>
                  {" "}
                  e ficam automaticamente vinculadas a{" "}
                  <strong>{partnerName}</strong>
                </>
              ) : null}
              . Após o fechamento do contrato, a equipe FRdoc realiza a ativação
              e liberação do ambiente dedicado.
            </span>
          </div>

          {formError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {formError}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              CNPJ (opcional — consulta automática)
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={cnpj}
                onChange={(e) => setCnpj(e.target.value)}
                placeholder="00.000.000/0001-00"
                className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
              <button
                type="button"
                onClick={() => void handleLookupCnpj()}
                disabled={searchingCnpj}
                className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-medium text-[#0F172A] transition hover:bg-slate-100 disabled:opacity-50"
              >
                {searchingCnpj ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  "Buscar"
                )}
              </button>
            </div>
            {cnpjNote && (
              <p className="mt-1 text-[11px] text-[#059669]">{cnpjNote}</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              Nome da Clínica *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Clínica Endocardio"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Médico Responsável *
              </label>
              <input
                type="text"
                required
                value={responsibleName}
                onChange={(e) => setResponsibleName(e.target.value)}
                placeholder="Ex.: Dr. Rafael Mendes"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                WhatsApp *
              </label>
              <input
                type="text"
                required
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="(31) 99999-9999"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              E-mail de Contato (opcional)
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="contato@clinica.com.br"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Plano Pretendido *
              </label>
              <select
                value={selectedPlanCode}
                onChange={(e) =>
                  handleSelectPlan(e.target.value as OfficialPlanCode)
                }
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              >
                {OFFICIAL_PLAN_OPTIONS.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.label} —{" "}
                    {p.isCustomPricing
                      ? "Sob consulta"
                      : `${formatBRL(p.monthlyFeeCents)}/mês`}{" "}
                    ({p.range})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Médicos Ativos *
              </label>
              <input
                type="number"
                min={1}
                max={500}
                required
                value={activeDoctors}
                onChange={(e) => handleDoctorsChange(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#64748B]">
            Tabela oficial ({officialPreview.tierLabel}):{" "}
            {officialPreview.isCustomPricing ? (
              <strong className="text-[#0F172A]">Sob consulta</strong>
            ) : (
              <>
                <strong className="font-mono-num text-[#059669]">
                  {formatBRL(officialPreview.monthlyFeeCents)}/mês
                </strong>{" "}
                · Setup {formatBRL(officialPreview.setupFeeCents)}
              </>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              Observações Comerciais (opcional)
            </label>
            <textarea
              rows={3}
              value={technicalNotes}
              onChange={(e) => setTechnicalNotes(e.target.value)}
              placeholder="Contexto da negociação, especialidades, previsão de fechamento..."
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
