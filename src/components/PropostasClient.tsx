"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { PropostaFaixa, PropostaStatus } from "@prisma/client";
import {
  Check,
  CheckCircle2,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  FileSignature,
  FileText,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { AppUserRole } from "@/lib/auth";
import {
  CONTRACT_STATUS_META,
  normalizeContractStatus,
  type ContractGenerationSummary,
} from "@/lib/contract";
import { formatBRL, formatDateBR, getDaysDiffFromToday } from "@/lib/format";
import {
  buildPropostaWhatsAppMessage,
  computeValidadeDate,
  inferModalidadeCobranca,
  isLegacyFundadoraDescontoParcial,
  PROPOSTA_STATUS_META,
  resolvePlanoComercial,
  type ServicoOpcionalItem,
} from "@/lib/proposta-pricing";
import { sanitizeBrazilianPhone } from "@/lib/whatsapp";

export interface PropostaListItem {
  id: string;
  numero: string;
  clienteId: string | null;
  clinicaNome: string;
  clinicaCnpj: string | null;
  responsavelNome: string;
  responsavelCargo: string | null;
  responsavelEmail: string | null;
  responsavelWhatsapp: string | null;
  dataEmissao: string;
  validadeDias: number;
  status: PropostaStatus;
  faixa: PropostaFaixa;
  quantidadeMedicos: number;
  clinicaFundadora: boolean;
  setupTabela: number;
  setupFinal: number;
  mensalidadeBase: number;
  mensalidadeFinal: number;
  frdocPlusEnabled: boolean;
  frdocPlusMonthlyCents: number;
  frdocPlusSetupCents: number;
  formaPagamentoSetup: string;
  diaVencimento: number;
  servicosOpcionais: ServicoOpcionalItem[];
  observacoesComerciais: string | null;
  createdAt: string;
  updatedAt: string;
  cliente?: {
    id: string;
    name: string;
    status: string;
  } | null;
  contracts?: Array<{
    id: string;
    clinicId: string;
    token: string;
    status: string;
    signedAt: string | null;
    createdAt: string;
  }>;
  parceiro?: {
    id: string;
    name: string;
  } | null;
}

interface Totalizadores {
  total: number;
  rascunhos: number;
  emAberto: number;
  enviadas: number;
  aceitas: number;
  recusadas: number;
  expiradas: number;
  valorMensalNegociacaoCents: number;
  valorMensalAceitasCents: number;
}

const STATUS_FILTERS: Array<{ value: "ALL" | PropostaStatus; label: string }> = [
  { value: "ALL", label: "Todas" },
  { value: "RASCUNHO", label: "Rascunho" },
  { value: "ENVIADA", label: "Enviadas" },
  { value: "ACEITA", label: "Aceitas" },
  { value: "RECUSADA", label: "Recusadas" },
  { value: "EXPIRADA", label: "Expiradas" },
];

const STATUS_OPTIONS: PropostaStatus[] = [
  "RASCUNHO",
  "ENVIADA",
  "ACEITA",
  "RECUSADA",
  "EXPIRADA",
];

const PARTNER_STATUS_OPTIONS: PropostaStatus[] = [
  "RASCUNHO",
  "ENVIADA",
  "RECUSADA",
  "EXPIRADA",
];

export function PropostasClient({
  userRole = "ADMIN",
}: {
  userRole?: AppUserRole;
}) {
  const isPartner = userRole === "PARCEIRO";
  const router = useRouter();
  const [propostas, setPropostas] = useState<PropostaListItem[]>([]);
  const [totalizadores, setTotalizadores] = useState<Totalizadores>({
    total: 0,
    rascunhos: 0,
    emAberto: 0,
    enviadas: 0,
    aceitas: 0,
    recusadas: 0,
    expiradas: 0,
    valorMensalNegociacaoCents: 0,
    valorMensalAceitasCents: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | PropostaStatus>("ALL");

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedContractId, setCopiedContractId] = useState<string | null>(null);
  const [contractFeedback, setContractFeedback] =
    useState<ContractGenerationSummary | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadPropostas = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/propostas", { cache: "no-store" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Erro ao listar propostas.");
      }
      const json = await res.json();
      setPropostas(json.propostas ?? []);
      if (json.totalizadores) {
        setTotalizadores(json.totalizadores);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar propostas."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPropostas();
  }, [loadPropostas]);

  useEffect(() => {
    if (isPartner) return;
    try {
      const raw = window.sessionStorage.getItem("frdoc_last_proposal_contract");
      if (!raw) return;
      window.sessionStorage.removeItem("frdoc_last_proposal_contract");
      const parsed = JSON.parse(raw) as ContractGenerationSummary;
      if (parsed && parsed.id && parsed.contractPath && parsed.signPath) {
        setContractFeedback(parsed);
      }
    } catch {
      // ignora erro de leitura do sessionStorage
    }
  }, [isPartner]);

  async function handleCopyContractSignLink(
    signPath: string,
    contractId: string
  ) {
    const url = `${window.location.origin}${signPath}`;
    await navigator.clipboard.writeText(url);
    setCopiedContractId(contractId);
    setTimeout(() => setCopiedContractId(null), 2200);
  }

  const filteredPropostas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return propostas.filter((p) => {
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.numero.toLowerCase().includes(q) ||
        p.clinicaNome.toLowerCase().includes(q) ||
        p.responsavelNome.toLowerCase().includes(q) ||
        (p.clinicaCnpj ?? "").toLowerCase().includes(q)
      );
    });
  }, [propostas, search, statusFilter]);

  async function handleStatusChange(
    proposta: PropostaListItem,
    nextStatus: PropostaStatus
  ) {
    if (nextStatus === proposta.status) return;
    setUpdatingStatusId(proposta.id);
    setError(null);
    try {
      const res = await fetch(`/api/propostas/${proposta.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao atualizar status da proposta.");
        return;
      }
      if (data.contract) {
        setContractFeedback(data.contract as ContractGenerationSummary);
      }
      await loadPropostas();
    } catch {
      setError("Falha de comunicação ao atualizar status.");
    } finally {
      setUpdatingStatusId(null);
    }
  }

  async function handleCopyWhatsApp(proposta: PropostaListItem) {
    const modalidade = inferModalidadeCobranca(proposta.formaPagamentoSetup);
    const message = buildPropostaWhatsAppMessage({
      numero: proposta.numero,
      clinicaNome: proposta.clinicaNome,
      responsavelNome: proposta.responsavelNome,
      faixa: proposta.faixa,
      quantidadeMedicos: proposta.quantidadeMedicos,
      modalidade,
      clinicaFundadora: proposta.clinicaFundadora,
      setupTabela: proposta.setupTabela,
      setupFinal: proposta.setupFinal,
      mensalidadeFinal: proposta.mensalidadeFinal,
      frdocPlusEnabled: proposta.frdocPlusEnabled,
      frdocPlusMonthlyCents: proposta.frdocPlusMonthlyCents,
      frdocPlusSetupCents: proposta.frdocPlusSetupCents,
      formaPagamentoSetup: proposta.formaPagamentoSetup,
      diaVencimento: proposta.diaVencimento,
      dataEmissao: proposta.dataEmissao,
      validadeDias: proposta.validadeDias,
      servicosOpcionais: proposta.servicosOpcionais,
    });
    await navigator.clipboard.writeText(message);
    setCopiedId(proposta.id);
    setTimeout(() => setCopiedId(null), 2200);
  }

  async function handleDuplicate(proposta: PropostaListItem) {
    setDuplicatingId(proposta.id);
    setError(null);
    try {
      const modalidade = inferModalidadeCobranca(proposta.formaPagamentoSetup);
      const res = await fetch("/api/propostas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clienteId: proposta.clienteId,
          clinicaNome: proposta.clinicaNome,
          clinicaCnpj: proposta.clinicaCnpj,
          responsavelNome: proposta.responsavelNome,
          responsavelCargo: proposta.responsavelCargo,
          responsavelEmail: proposta.responsavelEmail,
          responsavelWhatsapp: proposta.responsavelWhatsapp,
          validadeDias: proposta.validadeDias,
          status: "RASCUNHO",
          quantidadeMedicos: proposta.quantidadeMedicos,
          modalidade,
          clinicaFundadora: proposta.clinicaFundadora,
          setupPlanoFinal: Math.max(
            0,
            proposta.setupFinal -
              (proposta.frdocPlusEnabled ? proposta.frdocPlusSetupCents : 0)
          ),
          mensalidadePlanoFinal: Math.max(
            0,
            proposta.mensalidadeFinal -
              (proposta.frdocPlusEnabled ? proposta.frdocPlusMonthlyCents : 0)
          ),
          setupFinal: proposta.setupFinal,
          mensalidadeFinal: proposta.mensalidadeFinal,
          frdocPlusEnabled: proposta.frdocPlusEnabled,
          frdocPlusMonthlyCents: proposta.frdocPlusMonthlyCents,
          frdocPlusSetupCents: proposta.frdocPlusSetupCents,
          formaPagamentoSetup: proposta.formaPagamentoSetup,
          diaVencimento: proposta.diaVencimento,
          servicosOpcionais: proposta.servicosOpcionais ?? [],
          observacoesComerciais: proposta.observacoesComerciais,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao duplicar proposta.");
        return;
      }
      if (data.proposta?.id) {
        router.push(`/propostas/${data.proposta.id}/editar`);
      } else {
        await loadPropostas();
      }
    } catch {
      setError("Falha de comunicação ao duplicar proposta.");
    } finally {
      setDuplicatingId(null);
    }
  }

  async function handleConvertToContract(proposta: PropostaListItem) {
    setConvertingId(proposta.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/propostas/${proposta.id}/converter-contrato`,
        { method: "POST" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao gerar contrato a partir da proposta.");
        return;
      }
      if (data.contractPath) {
        router.push(data.contractPath);
      }
    } catch {
      setError("Falha de comunicação ao gerar contrato.");
    } finally {
      setConvertingId(null);
    }
  }

  async function handleDelete(proposta: PropostaListItem) {
    if (
      !window.confirm(
        `Excluir o rascunho ${proposta.numero} (${proposta.clinicaNome})?`
      )
    ) {
      return;
    }
    setDeletingId(proposta.id);
    setError(null);
    try {
      const res = await fetch(`/api/propostas/${proposta.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao excluir rascunho.");
        return;
      }
      await loadPropostas();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            Propostas Comerciais — FRdoc
          </h1>
          <p className="text-xs text-[#64748B]">
            Planos Solo, Essencial, Pro, Prime e Enterprise · Modalidades Mensal e Anual (Setup isento), garantia de 15 dias e PDF executivo pronto para envio.
          </p>
        </div>

        <Link
          href="/propostas/nova"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Nova Proposta
        </Link>
      </div>

      {/* Totalizadores */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Em Aberto</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
            {totalizadores.emAberto}
          </p>
          <p className="text-[11px] text-[#64748B]">
            {totalizadores.rascunhos} rascunho(s) · {totalizadores.enviadas} enviada(s)
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Enviadas</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-sky-700">
            {totalizadores.enviadas}
          </p>
          <p className="text-[11px] text-[#64748B]">Aguardando retorno</p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">Aceitas</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#059669]">
            {totalizadores.aceitas}
          </p>
          <p className="font-mono-num text-[11px] text-[#64748B]">
            {formatBRL(totalizadores.valorMensalAceitasCents)}/mês fechados
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
          <p className="text-xs text-[#64748B]">MRR em Negociação</p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-[#0F172A]">
            {formatBRL(totalizadores.valorMensalNegociacaoCents)}
          </p>
          <p className="text-[11px] text-[#64748B]">Mensalidade em propostas abertas</p>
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
                {contractFeedback.created
                  ? `Contrato gerado automaticamente${
                      contractFeedback.proposalNumero
                        ? ` para ${contractFeedback.proposalNumero}`
                        : ""
                    } (${contractFeedback.clinicName})`
                  : `Contrato já vinculado${
                      contractFeedback.proposalNumero
                        ? ` a ${contractFeedback.proposalNumero}`
                        : ""
                    } (${contractFeedback.clinicName}) — reutilizado sem duplicidade`}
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
                  Pendente para envio direto:{" "}
                  {contractFeedback.missingFields
                    .map((f) => f.label)
                    .join(", ")}
                  . Revise ou complete no cadastro antes de enviar ao cliente.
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
                void handleCopyContractSignLink(
                  contractFeedback.signPath,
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
              aria-label="Fechar aviso de contrato"
              onClick={() => setContractFeedback(null)}
              className="rounded-md p-1 text-[#64748B] transition hover:bg-emerald-100 hover:text-[#0F172A]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Tabela */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar número, clínica, CNPJ ou responsável..."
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
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                <th className="px-4 py-2.5">Número</th>
                <th className="px-4 py-2.5">Clínica & Responsável</th>
                <th className="px-4 py-2.5">Plano / Médicos</th>
                <th className="px-4 py-2.5">Valores</th>
                <th className="px-4 py-2.5">Validade</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-xs text-[#64748B]"
                  >
                    <Loader2 className="mr-2 inline h-4 w-4 animate-spin text-[#059669]" />
                    Carregando propostas comerciais...
                  </td>
                </tr>
              ) : filteredPropostas.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-14 text-center text-xs text-[#64748B]"
                  >
                    <FileText className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                    <p className="font-medium text-[#0F172A]">
                      Nenhuma proposta encontrada.
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Crie sua primeira proposta comercial FRdoc com cálculo automático da tabela oficial e PDF executivo.
                    </p>
                    <Link
                      href="/propostas/nova"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Nova Proposta
                    </Link>
                  </td>
                </tr>
              ) : (
                filteredPropostas.map((p) => {
                  const plano = resolvePlanoComercial(
                    p.quantidadeMedicos,
                    p.faixa
                  );
                  const modalidade = inferModalidadeCobranca(
                    p.formaPagamentoSetup
                  );
                  const isEnterprise = plano.codigo === "ENTERPRISE";
                  const isAbertura =
                    modalidade === "MENSAL" &&
                    p.clinicaFundadora &&
                    p.setupFinal === 0;
                  const isLegacyParcial = isLegacyFundadoraDescontoParcial(
                    p.clinicaFundadora,
                    p.setupTabela,
                    p.setupFinal
                  );
                  const setupSobConsulta =
                    isEnterprise &&
                    modalidade === "MENSAL" &&
                    !p.clinicaFundadora &&
                    p.setupFinal === 0;
                  const mensalidadeSobConsulta =
                    isEnterprise && p.mensalidadeFinal === 0;

                  const statusMeta = PROPOSTA_STATUS_META[p.status];
                  const validadeDate = computeValidadeDate(
                    p.dataEmissao,
                    p.validadeDias
                  );
                  const diffValidade = getDaysDiffFromToday(validadeDate);
                  const mediaMedico = Math.round(
                    p.mensalidadeFinal / Math.max(1, p.quantidadeMedicos)
                  );
                  const phone = p.responsavelWhatsapp
                    ? sanitizeBrazilianPhone(p.responsavelWhatsapp)
                    : "";
                  const waDirectUrl = phone
                    ? `https://wa.me/${phone}?text=${encodeURIComponent(
                        buildPropostaWhatsAppMessage({
                          numero: p.numero,
                          clinicaNome: p.clinicaNome,
                          responsavelNome: p.responsavelNome,
                          faixa: p.faixa,
                          quantidadeMedicos: p.quantidadeMedicos,
                          modalidade,
                          clinicaFundadora: p.clinicaFundadora,
                          setupTabela: p.setupTabela,
                          setupFinal: p.setupFinal,
                          mensalidadeFinal: p.mensalidadeFinal,
                          frdocPlusEnabled: p.frdocPlusEnabled,
                          frdocPlusMonthlyCents: p.frdocPlusMonthlyCents,
                          frdocPlusSetupCents: p.frdocPlusSetupCents,
                          formaPagamentoSetup: p.formaPagamentoSetup,
                          diaVencimento: p.diaVencimento,
                          dataEmissao: p.dataEmissao,
                          validadeDias: p.validadeDias,
                          servicosOpcionais: p.servicosOpcionais,
                        })
                      )}`
                    : null;

                  return (
                    <tr
                      key={p.id}
                      className="transition hover:bg-slate-50/70"
                    >
                      {/* Número & Emissão */}
                      <td className="px-4 py-3 align-middle">
                        <Link
                          href={`/propostas/${p.id}/editar`}
                          className="font-mono-num text-xs font-semibold text-[#0F172A] hover:text-[#059669]"
                        >
                          {p.numero}
                        </Link>
                        <p className="mt-0.5 text-[11px] text-[#64748B]">
                          Emissão {formatDateBR(p.dataEmissao)}
                        </p>
                      </td>

                      {/* Clínica & Responsável */}
                      <td className="px-4 py-3 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] font-medium text-[#0F172A]">
                            {p.clinicaNome}
                          </span>
                          {!p.clienteId && (
                            <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                              Lead
                            </span>
                          )}
                          {!isPartner && p.parceiro && (
                            <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                              {p.parceiro.name}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#64748B]">
                          {p.responsavelNome}
                          {p.responsavelCargo ? ` · ${p.responsavelCargo}` : ""}
                        </p>
                      </td>

                      {/* Plano / Médicos */}
                      <td className="px-4 py-3 align-middle">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${plano.badgeClass}`}
                          >
                            {plano.nome}
                          </span>
                          {modalidade === "ANUAL" && (
                            <span className="inline-flex items-center rounded-md border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-800">
                              Anual 12m
                            </span>
                          )}
                          {isAbertura && (
                            <span className="inline-flex items-center gap-0.5 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]">
                              <Sparkles className="h-2.5 w-2.5" />
                              Abertura (5 Clínicas)
                            </span>
                          )}
                          {isLegacyParcial && (
                            <span className="inline-flex items-center gap-0.5 rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              Cond. Especial
                            </span>
                          )}
                          {p.frdocPlusEnabled && (
                            <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]">
                              + FRdoc Plus
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-[#64748B]">
                          {p.quantidadeMedicos}{" "}
                          {p.quantidadeMedicos === 1 ? "médico" : "médicos"} ativo(s)
                        </p>
                      </td>

                      {/* Valores */}
                      <td className="px-4 py-3 align-middle">
                        <p className="font-mono-num text-[13px] font-semibold text-[#0F172A]">
                          {mensalidadeSobConsulta ? (
                            "Sob consulta"
                          ) : (
                            <>
                              {formatBRL(p.mensalidadeFinal)}
                              <span className="font-sans text-[11px] font-normal text-[#64748B]">
                                /mês
                              </span>
                            </>
                          )}
                        </p>
                        <p className="font-mono-num text-[11px] text-[#64748B]">
                          {setupSobConsulta
                            ? "Setup: Sob consulta"
                            : p.setupFinal === 0
                              ? "Setup: Isento (R$ 0,00)"
                              : `Setup: ${formatBRL(p.setupFinal)}`}
                          {!mensalidadeSobConsulta &&
                            (modalidade === "ANUAL"
                              ? ` · Anual ${formatBRL(p.mensalidadeFinal * 12)}`
                              : ` · ${formatBRL(mediaMedico)}/méd.`)}
                        </p>
                      </td>

                      {/* Validade */}
                      <td className="px-4 py-3 align-middle">
                        <p className="font-mono-num text-xs font-medium text-[#0F172A]">
                          {formatDateBR(validadeDate)}
                        </p>
                        <p
                          className={`text-[11px] ${
                            diffValidade < 0 &&
                            (p.status === "RASCUNHO" || p.status === "ENVIADA")
                              ? "font-medium text-amber-700"
                              : "text-[#64748B]"
                          }`}
                        >
                          {diffValidade < 0
                            ? `Venceu há ${Math.abs(diffValidade)}d`
                            : diffValidade === 0
                              ? "Vence hoje"
                              : `${p.validadeDias} dias`}
                        </p>
                      </td>

                      {/* Status com troca rápida */}
                      <td className="px-4 py-3 align-middle">
                        <div className="relative inline-flex items-center">
                          <span
                            className={`pointer-events-none absolute left-2 h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`}
                          />
                          <select
                            aria-label={`Status da proposta ${p.numero}`}
                            value={p.status}
                            disabled={
                              updatingStatusId === p.id ||
                              (isPartner && p.status === "ACEITA")
                            }
                            onChange={(e) =>
                              void handleStatusChange(
                                p,
                                e.target.value as PropostaStatus
                              )
                            }
                            className={`cursor-pointer rounded-md border py-1 pr-6 pl-5 text-[11px] font-semibold outline-none transition disabled:opacity-50 ${statusMeta.badgeClass}`}
                          >
                            {(isPartner
                              ? p.status === "ACEITA"
                                ? STATUS_OPTIONS
                                : PARTNER_STATUS_OPTIONS
                              : STATUS_OPTIONS
                            ).map((st) => (
                              <option key={st} value={st}>
                                {PROPOSTA_STATUS_META[st].label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      {/* Ações diretas */}
                      <td className="px-4 py-3 text-right align-middle">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <a
                            href={`/api/propostas/${p.id}/pdf?inline=1`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Visualizar / imprimir PDF comercial"
                            className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A]"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </a>

                          <a
                            href={`/api/propostas/${p.id}/pdf`}
                            title="Baixar PDF comercial pronto"
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
                          >
                            <Download className="h-3 w-3 text-[#059669]" />
                            PDF
                          </a>

                          <button
                            type="button"
                            onClick={() => void handleCopyWhatsApp(p)}
                            title="Copiar mensagem comercial pronta para WhatsApp"
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                          >
                            {copiedId === p.id ? (
                              <>
                                <Check className="h-3 w-3 text-[#059669]" />
                                Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3 text-[#64748B]" />
                                WhatsApp
                              </>
                            )}
                          </button>

                          {waDirectUrl && (
                            <a
                              href={waDirectUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Abrir conversa no WhatsApp com a mensagem preenchida"
                              className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#059669] transition hover:bg-emerald-50"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          )}

                          {!isPartner &&
                            p.status === "ACEITA" &&
                            (() => {
                              const linkedContract = p.contracts?.[0] ?? null;
                              if (linkedContract) {
                                const cStatusMeta =
                                  CONTRACT_STATUS_META[
                                    normalizeContractStatus(
                                      linkedContract.status
                                    )
                                  ];
                                return (
                                  <>
                                    <Link
                                      href={`/clinics/${linkedContract.clinicId}/contract`}
                                      title={`Contrato vinculado (${cStatusMeta.label})`}
                                      className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-[#059669] transition hover:bg-emerald-100"
                                    >
                                      <span
                                        className={`h-1.5 w-1.5 rounded-full ${cStatusMeta.dotClass}`}
                                      />
                                      Contrato
                                    </Link>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyContractSignLink(
                                          `/assinar/${linkedContract.token}`,
                                          linkedContract.id
                                        )
                                      }
                                      title="Copiar link de assinatura eletrônica"
                                      className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                                    >
                                      {copiedContractId === linkedContract.id ? (
                                        <>
                                          <Check className="h-3 w-3 text-[#059669]" />
                                          Link copiado
                                        </>
                                      ) : (
                                        <>
                                          <Copy className="h-3 w-3 text-[#64748B]" />
                                          Link
                                        </>
                                      )}
                                    </button>
                                  </>
                                );
                              }

                              return (
                                <button
                                  type="button"
                                  onClick={() => void handleConvertToContract(p)}
                                  disabled={convertingId === p.id}
                                  title="Gerar contrato digital no HQ com os dados desta proposta aceita"
                                  className="inline-flex items-center gap-1 rounded-md bg-[#059669] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                                >
                                  {convertingId === p.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <FileSignature className="h-3 w-3" />
                                  )}
                                  Gerar Contrato
                                </button>
                              );
                            })()}

                          <button
                            type="button"
                            onClick={() => void handleDuplicate(p)}
                            disabled={duplicatingId === p.id}
                            title="Duplicar proposta"
                            className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A] disabled:opacity-50"
                          >
                            {duplicatingId === p.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <CopyPlus className="h-3.5 w-3.5" />
                            )}
                          </button>

                          <Link
                            href={`/propostas/${p.id}/editar`}
                            title="Editar proposta"
                            className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Link>

                          {!isPartner && p.status === "RASCUNHO" && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(p)}
                              disabled={deletingId === p.id}
                              title="Excluir rascunho"
                              className="rounded-md p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                            >
                              {deletingId === p.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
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
  );
}
