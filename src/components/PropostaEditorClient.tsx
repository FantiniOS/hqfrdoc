"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { PropostaStatus } from "@prisma/client";
import {
  ArrowLeft,
  Building2,
  Check,
  Copy,
  Download,
  FileSignature,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  UserPlus,
} from "lucide-react";
import {
  centsToReaisString,
  dateToInputYMD,
  formatBRL,
  formatDateBR,
  getTodaySaoPaulo,
  parseBRLToCents,
  parseDateInputToUTC,
} from "@/lib/format";
import {
  buildPropostaWhatsAppMessage,
  calcularPropostaFRdoc,
  computeValidadeDate,
  FORMAS_PAGAMENTO_SETUP,
  PROPOSTA_STATUS_META,
  SERVICOS_OPCIONAIS_CATALOGO,
  type ServicoOpcionalItem,
} from "@/lib/proposta-pricing";

export interface ClinicOptionItem {
  id: string;
  name: string;
  legalName: string | null;
  cnpj: string | null;
  responsibleName: string;
  whatsapp: string;
  email: string | null;
  activeDoctors: number;
  isFounder: boolean;
  dueDay: number;
}

export interface InitialPropostaData {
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
  quantidadeMedicos: number;
  clinicaFundadora: boolean;
  setupTabela: number;
  setupFinal: number;
  mensalidadeBase: number;
  mensalidadeFinal: number;
  formaPagamentoSetup: string;
  diaVencimento: number;
  servicosOpcionais: ServicoOpcionalItem[];
  observacoesComerciais: string | null;
}

interface OptionalState {
  selected: boolean;
  valorInput: string;
  sobConsulta: boolean;
}

const STATUS_OPTIONS: PropostaStatus[] = [
  "RASCUNHO",
  "ENVIADA",
  "ACEITA",
  "RECUSADA",
  "EXPIRADA",
];

function buildInitialOpcionaisState(
  existing?: ServicoOpcionalItem[]
): Record<string, OptionalState> {
  const map = new Map((existing ?? []).map((o) => [o.id, o]));
  const state: Record<string, OptionalState> = {};

  for (const cat of SERVICOS_OPCIONAIS_CATALOGO) {
    const found = map.get(cat.id);
    if (found) {
      state[cat.id] = {
        selected: true,
        sobConsulta: found.sobConsulta || found.valorCents === null,
        valorInput:
          found.valorCents !== null
            ? centsToReaisString(found.valorCents)
            : cat.valorPadraoCents !== null
              ? centsToReaisString(cat.valorPadraoCents)
              : "",
      };
    } else {
      state[cat.id] = {
        selected: false,
        sobConsulta: cat.sobConsultaPadrao,
        valorInput:
          cat.valorPadraoCents !== null
            ? centsToReaisString(cat.valorPadraoCents)
            : "",
      };
    }
  }
  return state;
}

export function PropostaEditorClient({
  clinics,
  initialProposta = null,
  preselectedClienteId = null,
}: {
  clinics: ClinicOptionItem[];
  initialProposta?: InitialPropostaData | null;
  preselectedClienteId?: string | null;
}) {
  const router = useRouter();
  const isEditing = Boolean(initialProposta);

  const preselectedClinic = useMemo(() => {
    const targetId = initialProposta?.clienteId ?? preselectedClienteId;
    if (!targetId) return null;
    return clinics.find((c) => c.id === targetId) ?? null;
  }, [clinics, initialProposta, preselectedClienteId]);

  const [clienteMode, setClienteMode] = useState<"cadastrado" | "lead">(
    initialProposta
      ? initialProposta.clienteId
        ? "cadastrado"
        : "lead"
      : preselectedClinic
        ? "cadastrado"
        : clinics.length > 0
          ? "cadastrado"
          : "lead"
  );
  const [clinicSearch, setClinicSearch] = useState("");
  const [clienteId, setClienteId] = useState<string | null>(
    initialProposta?.clienteId ?? preselectedClinic?.id ?? null
  );

  const [clinicaNome, setClinicaNome] = useState(
    initialProposta?.clinicaNome ?? preselectedClinic?.name ?? ""
  );
  const [clinicaCnpj, setClinicaCnpj] = useState(
    initialProposta?.clinicaCnpj ?? preselectedClinic?.cnpj ?? ""
  );
  const [responsavelNome, setResponsavelNome] = useState(
    initialProposta?.responsavelNome ?? preselectedClinic?.responsibleName ?? ""
  );
  const [responsavelCargo, setResponsavelCargo] = useState(
    initialProposta?.responsavelCargo ?? "Diretoria Clínica"
  );
  const [responsavelEmail, setResponsavelEmail] = useState(
    initialProposta?.responsavelEmail ?? preselectedClinic?.email ?? ""
  );
  const [responsavelWhatsapp, setResponsavelWhatsapp] = useState(
    initialProposta?.responsavelWhatsapp ?? preselectedClinic?.whatsapp ?? ""
  );

  const [searchingCnpj, setSearchingCnpj] = useState(false);
  const [cnpjNote, setCnpjNote] = useState<string | null>(null);

  const initialMedicos =
    initialProposta?.quantidadeMedicos ?? preselectedClinic?.activeDoctors ?? 1;
  const initialFundadora =
    initialProposta?.clinicaFundadora ?? preselectedClinic?.isFounder ?? false;

  const initialAutoCalc = useMemo(
    () =>
      calcularPropostaFRdoc({
        quantidadeMedicos: initialMedicos,
        clinicaFundadora: initialFundadora,
      }),
    [initialMedicos, initialFundadora]
  );

  const [quantidadeMedicos, setQuantidadeMedicos] = useState(initialMedicos);
  const [clinicaFundadora, setClinicaFundadora] = useState(initialFundadora);

  const [setupManual, setSetupManual] = useState(
    initialProposta
      ? initialProposta.setupFinal !== initialAutoCalc.setupFinalCents
      : false
  );
  const [mensalidadeManual, setMensalidadeManual] = useState(
    initialProposta
      ? initialProposta.mensalidadeFinal !== initialAutoCalc.mensalidadeFinalCents
      : false
  );
  const [setupInput, setSetupInput] = useState(
    centsToReaisString(
      initialProposta?.setupFinal ?? initialAutoCalc.setupFinalCents
    )
  );
  const [mensalidadeInput, setMensalidadeInput] = useState(
    centsToReaisString(
      initialProposta?.mensalidadeFinal ?? initialAutoCalc.mensalidadeFinalCents
    )
  );

  const [formaPagamentoSetup, setFormaPagamentoSetup] = useState(
    initialProposta?.formaPagamentoSetup ??
      (initialFundadora ? "Cartão até 3x" : "PIX")
  );
  const [diaVencimento, setDiaVencimento] = useState(
    initialProposta?.diaVencimento ?? preselectedClinic?.dueDay ?? 10
  );
  const [dataEmissao, setDataEmissao] = useState(
    initialProposta
      ? dateToInputYMD(initialProposta.dataEmissao)
      : getTodaySaoPaulo().ymd
  );
  const [validadeDias, setValidadeDias] = useState(
    initialProposta?.validadeDias ?? 15
  );
  const [status, setStatus] = useState<PropostaStatus>(
    initialProposta?.status ?? "RASCUNHO"
  );
  const [observacoesComerciais, setObservacoesComerciais] = useState(
    initialProposta?.observacoesComerciais ?? ""
  );

  const [opcionaisState, setOpcionaisState] = useState<
    Record<string, OptionalState>
  >(() => buildInitialOpcionaisState(initialProposta?.servicosOpcionais));

  const [saving, setSaving] = useState(false);
  const [converting, setConverting] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sincroniza inputs de preço quando quantidade de médicos ou Clínica Fundadora mudar (se não estiver em override manual)
  useEffect(() => {
    const auto = calcularPropostaFRdoc({
      quantidadeMedicos,
      clinicaFundadora,
    });
    if (!setupManual) {
      setSetupInput(centsToReaisString(auto.setupFinalCents));
    }
    if (!mensalidadeManual) {
      setMensalidadeInput(centsToReaisString(auto.mensalidadeFinalCents));
    }
  }, [quantidadeMedicos, clinicaFundadora, setupManual, mensalidadeManual]);

  const servicosOpcionaisSelecionados: ServicoOpcionalItem[] = useMemo(() => {
    const list: ServicoOpcionalItem[] = [];
    for (const cat of SERVICOS_OPCIONAIS_CATALOGO) {
      const st = opcionaisState[cat.id];
      if (!st?.selected) continue;
      list.push({
        id: cat.id,
        titulo: cat.titulo,
        descricao: cat.descricao,
        referenciaPreco: cat.referenciaPreco,
        sobConsulta: st.sobConsulta,
        valorCents: st.sobConsulta ? null : parseBRLToCents(st.valorInput),
      });
    }
    return list;
  }, [opcionaisState]);

  const calc = useMemo(
    () =>
      calcularPropostaFRdoc({
        quantidadeMedicos,
        clinicaFundadora,
        setupFinalOverrideCents: setupManual
          ? parseBRLToCents(setupInput)
          : null,
        mensalidadeFinalOverrideCents: mensalidadeManual
          ? parseBRLToCents(mensalidadeInput)
          : null,
        servicosOpcionais: servicosOpcionaisSelecionados,
      }),
    [
      quantidadeMedicos,
      clinicaFundadora,
      setupManual,
      setupInput,
      mensalidadeManual,
      mensalidadeInput,
      servicosOpcionaisSelecionados,
    ]
  );

  const validadeDate = useMemo(
    () => computeValidadeDate(parseDateInputToUTC(dataEmissao), validadeDias),
    [dataEmissao, validadeDias]
  );

  const filteredClinics = useMemo(() => {
    const q = clinicSearch.trim().toLowerCase();
    if (!q) return clinics;
    return clinics.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.legalName ?? "").toLowerCase().includes(q) ||
        (c.cnpj ?? "").toLowerCase().includes(q) ||
        c.responsibleName.toLowerCase().includes(q)
    );
  }, [clinics, clinicSearch]);

  function handleSelectClinic(clinic: ClinicOptionItem) {
    setClienteMode("cadastrado");
    setClienteId(clinic.id);
    setClinicaNome(clinic.name);
    setClinicaCnpj(clinic.cnpj ?? "");
    setResponsavelNome(clinic.responsibleName);
    setResponsavelEmail(clinic.email ?? "");
    setResponsavelWhatsapp(clinic.whatsapp ?? "");
    setQuantidadeMedicos(Math.max(1, clinic.activeDoctors));
    setClinicaFundadora(clinic.isFounder);
    setDiaVencimento(clinic.dueDay || 10);
    setSetupManual(false);
    setMensalidadeManual(false);
    if (clinic.isFounder) {
      setFormaPagamentoSetup("Cartão até 3x");
    }
  }

  function handleSwitchToLead() {
    setClienteMode("lead");
    setClienteId(null);
  }

  function handleToggleFundadora(checked: boolean) {
    setClinicaFundadora(checked);
    setSetupManual(false);
    if (checked && formaPagamentoSetup === "PIX") {
      setFormaPagamentoSetup("Cartão até 3x");
    }
  }

  function handleRestoreOfficialPricing() {
    const auto = calcularPropostaFRdoc({
      quantidadeMedicos,
      clinicaFundadora,
    });
    setSetupManual(false);
    setMensalidadeManual(false);
    setSetupInput(centsToReaisString(auto.setupFinalCents));
    setMensalidadeInput(centsToReaisString(auto.mensalidadeFinalCents));
  }

  async function handleLookupCnpj() {
    const digits = clinicaCnpj.replace(/\D/g, "");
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
      if (data.cnpj) setClinicaCnpj(data.cnpj);
      if (data.tradeName || data.legalName) {
        setClinicaNome(data.tradeName || data.legalName);
      }
      if (data.email && !responsavelEmail.trim()) setResponsavelEmail(data.email);
      if (data.phone && !responsavelWhatsapp.trim()) {
        setResponsavelWhatsapp(data.phone);
      }
      if (
        Array.isArray(data.partners) &&
        data.partners[0]?.name &&
        !responsavelNome.trim()
      ) {
        setResponsavelNome(data.partners[0].name);
      }
      setCnpjNote(`Receita Federal: ${data.statusText || "CNPJ localizado"}.`);
    } catch {
      setCnpjNote("Falha ao consultar CNPJ.");
    } finally {
      setSearchingCnpj(false);
    }
  }

  async function handleSave(downloadPdfAfter = false) {
    setError(null);
    if (clinicaNome.trim().length < 2) {
      setError("Informe o nome da clínica contratante.");
      return;
    }
    if (responsavelNome.trim().length < 2) {
      setError("Informe o nome do responsável / diretoria.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        clienteId: clienteMode === "cadastrado" ? clienteId : null,
        clinicaNome: clinicaNome.trim(),
        clinicaCnpj: clinicaCnpj.trim() || null,
        responsavelNome: responsavelNome.trim(),
        responsavelCargo: responsavelCargo.trim() || null,
        responsavelEmail: responsavelEmail.trim() || null,
        responsavelWhatsapp: responsavelWhatsapp.trim() || null,
        dataEmissao,
        validadeDias,
        status,
        quantidadeMedicos: calc.quantidadeMedicos,
        clinicaFundadora,
        setupFinal: calc.setupFinalCents,
        mensalidadeFinal: calc.mensalidadeFinalCents,
        formaPagamentoSetup: formaPagamentoSetup.trim() || "PIX",
        diaVencimento,
        servicosOpcionais: servicosOpcionaisSelecionados,
        observacoesComerciais: observacoesComerciais.trim() || null,
      };

      const url = initialProposta
        ? `/api/propostas/${initialProposta.id}`
        : "/api/propostas";
      const res = await fetch(url, {
        method: initialProposta ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Erro ao salvar proposta comercial.");
        return;
      }

      const savedId = data.proposta?.id ?? initialProposta?.id;
      if (downloadPdfAfter && savedId) {
        window.open(`/api/propostas/${savedId}/pdf`, "_blank", "noopener,noreferrer");
      }

      router.push("/propostas");
      router.refresh();
    } catch {
      setError("Falha de comunicação com o servidor.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyWhatsAppPreview() {
    const message = buildPropostaWhatsAppMessage({
      numero: initialProposta?.numero ?? "PROP-2026-NOVA",
      clinicaNome: clinicaNome.trim() || "Sua Clínica",
      responsavelNome: responsavelNome.trim() || "Doutor(a)",
      faixa: calc.faixa,
      quantidadeMedicos: calc.quantidadeMedicos,
      clinicaFundadora,
      setupTabela: calc.setupTabelaCents,
      setupFinal: calc.setupFinalCents,
      mensalidadeFinal: calc.mensalidadeFinalCents,
      formaPagamentoSetup,
      diaVencimento,
      dataEmissao: parseDateInputToUTC(dataEmissao),
      validadeDias,
      servicosOpcionais: servicosOpcionaisSelecionados,
    });
    await navigator.clipboard.writeText(message);
    setCopiedWa(true);
    setTimeout(() => setCopiedWa(false), 2200);
  }

  async function handleConvertToContract() {
    if (!initialProposta) return;
    setConverting(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/propostas/${initialProposta.id}/converter-contrato`,
        { method: "POST" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao gerar contrato.");
        return;
      }
      if (data.contractPath) {
        router.push(data.contractPath);
      }
    } catch {
      setError("Falha de comunicação ao gerar contrato.");
    } finally {
      setConverting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Barra Superior */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/propostas"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar
          </Link>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
              {isEditing
                ? `Editar Proposta ${initialProposta?.numero}`
                : "Nova Proposta Comercial — FRdoc 2.0"}
            </h1>
            <p className="text-xs text-[#64748B]">
              Preenchimento automático pela carteira do HQ, tabela oficial e prévia em tempo real.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditing && initialProposta && (
            <a
              href={`/api/propostas/${initialProposta.id}/pdf`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-[#059669]" />
              Baixar PDF
            </a>
          )}

          {isEditing && status === "ACEITA" && (
            <button
              type="button"
              onClick={() => void handleConvertToContract()}
              disabled={converting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {converting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSignature className="h-3.5 w-3.5 text-emerald-400" />
              )}
              Gerar Contrato
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Grid Principal: Formulário à esquerda + Cartão Lateral de Prévia à direita */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Coluna Esquerda (Formulário) */}
        <div className="space-y-5 lg:col-span-8">
          {/* Card 1: Seleção de Cliente / Lead */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex flex-col gap-3 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  1. Clínica Contratante & Contato
                </h2>
                <p className="text-xs text-[#64748B]">
                  Selecione uma clínica cadastrada no HQ ou informe um lead novo sem sair da tela.
                </p>
              </div>

              <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setClienteMode("cadastrado")}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                    clienteMode === "cadastrado"
                      ? "bg-white text-[#0F172A] shadow-xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5 text-[#059669]" />
                  Cliente do HQ
                </button>
                <button
                  type="button"
                  onClick={handleSwitchToLead}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                    clienteMode === "lead"
                      ? "bg-white text-[#0F172A] shadow-xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5 text-sky-600" />
                  Lead Novo
                </button>
              </div>
            </div>

            {clienteMode === "cadastrado" && (
              <div className="mt-4 space-y-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="text"
                    value={clinicSearch}
                    onChange={(e) => setClinicSearch(e.target.value)}
                    placeholder="Filtrar clínicas cadastradas por nome, CNPJ ou médico..."
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] py-2 pr-3 pl-9 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669] focus:bg-white"
                  />
                </div>

                {clinics.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#E2E8F0] px-3 py-3 text-xs text-[#64748B]">
                    Nenhuma clínica cadastrada no HQ ainda. Use a aba{" "}
                    <strong>Lead Novo</strong> para preencher manualmente.
                  </p>
                ) : (
                  <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                    {filteredClinics.map((c) => {
                      const selected = clienteId === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectClinic(c)}
                          className={`flex items-start justify-between rounded-lg border px-3 py-2 text-left transition ${
                            selected
                              ? "border-[#059669] bg-emerald-50/70"
                              : "border-[#E2E8F0] bg-white hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#0F172A]">
                              {c.name}
                            </p>
                            <p className="truncate text-[11px] text-[#64748B]">
                              {c.responsibleName}
                              {c.cnpj ? ` · ${c.cnpj}` : ""}
                            </p>
                          </div>
                          <span className="ml-2 shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono-num text-[10px] font-medium text-[#334155]">
                            {c.activeDoctors}m
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Campos do Snapshot da Proposta */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Nome da Clínica *
                </label>
                <input
                  type="text"
                  required
                  value={clinicaNome}
                  onChange={(e) => setClinicaNome(e.target.value)}
                  placeholder="Ex.: Clínica Endocardio"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  CNPJ (opcional)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={clinicaCnpj}
                    onChange={(e) => setClinicaCnpj(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleLookupCnpj()}
                    disabled={searchingCnpj}
                    title="Consultar CNPJ na Receita Federal"
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    {searchingCnpj ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Search className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                {cnpjNote && (
                  <p className="mt-1 text-[11px] text-[#059669]">{cnpjNote}</p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Responsável / Diretoria *
                </label>
                <input
                  type="text"
                  required
                  value={responsavelNome}
                  onChange={(e) => setResponsavelNome(e.target.value)}
                  placeholder="Ex.: Dr. Rafael Mendes"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Cargo / Função
                </label>
                <input
                  type="text"
                  value={responsavelCargo}
                  onChange={(e) => setResponsavelCargo(e.target.value)}
                  placeholder="Ex.: Diretor Clínico / Sócio-Administrador"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  WhatsApp
                </label>
                <input
                  type="text"
                  value={responsavelWhatsapp}
                  onChange={(e) => setResponsavelWhatsapp(e.target.value)}
                  placeholder="(31) 99999-9999"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  E-mail
                </label>
                <input
                  type="email"
                  value={responsavelEmail}
                  onChange={(e) => setResponsavelEmail(e.target.value)}
                  placeholder="contato@clinica.com.br"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
            </div>
          </section>

          {/* Card 2: Dimensionamento & Precificação Oficial FRdoc 2.0 */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex flex-col gap-2 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  2. Dimensionamento & Condições Comerciais
                </h2>
                <p className="text-xs text-[#64748B]">
                  Secretárias, recepção e diretoria administrativa são sempre inclusas sem custo adicional.
                </p>
              </div>
              {(calc.setupSobNegociacaoManual ||
                calc.mensalidadeSobNegociacaoManual) && (
                <button
                  type="button"
                  onClick={handleRestoreOfficialPricing}
                  className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#059669] transition hover:bg-emerald-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restaurar Tabela Oficial
                </button>
              )}
            </div>

            {/* Controle de Médicos + Toggle Clínica Fundadora */}
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Médicos com Agenda Ativa
                </label>
                <p className="mt-0.5 text-[11px] text-[#64748B]">
                  Faixa automática:{" "}
                  <strong className="text-[#0F172A]">
                    {calc.resumoFormatado.faixaCompleta}
                  </strong>
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Diminuir médicos"
                    onClick={() =>
                      setQuantidadeMedicos((prev) => Math.max(1, prev - 1))
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] transition hover:bg-slate-50"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={quantidadeMedicos}
                    onChange={(e) =>
                      setQuantidadeMedicos(
                        Math.max(1, Math.min(500, Number(e.target.value) || 1))
                      )
                    }
                    className="h-9 w-20 rounded-lg border border-[#E2E8F0] bg-white text-center font-mono-num text-sm font-bold text-[#0F172A] outline-none focus:border-[#059669]"
                  />
                  <button
                    type="button"
                    aria-label="Aumentar médicos"
                    onClick={() =>
                      setQuantidadeMedicos((prev) => Math.min(500, prev + 1))
                    }
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0F172A] transition hover:bg-slate-50"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-[#64748B]">
                  {calc.formulaMensalidade}
                </p>
              </div>

              {/* Toggle Condição Clínica Fundadora */}
              <div
                className={`rounded-xl border p-3.5 transition ${
                  clinicaFundadora
                    ? "border-emerald-300 bg-emerald-50/70"
                    : "border-[#E2E8F0] bg-[#F8FAFC]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Sparkles
                        className={`h-3.5 w-3.5 ${
                          clinicaFundadora ? "text-[#059669]" : "text-slate-400"
                        }`}
                      />
                      <span className="text-xs font-semibold text-[#0F172A]">
                        Condição Clínica Fundadora
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Aplica <strong>50% OFF no Setup</strong> (de{" "}
                      {calc.resumoFormatado.setupTabela} por{" "}
                      {formatBRL(calc.setupComDescontoFundadoraCents)}), parcelável em até 3x com fidelidade de 12 meses.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    aria-label="Ativar condição Clínica Fundadora"
                    checked={clinicaFundadora}
                    onChange={(e) => handleToggleFundadora(e.target.checked)}
                    className="mt-0.5 h-4 w-4 cursor-pointer accent-[#059669]"
                  />
                </div>
                {clinicaFundadora && (
                  <p className="mt-2 font-mono-num text-[11px] font-semibold text-[#059669]">
                    Economia de {formatBRL(calc.descontoSetupCents)} · 3x de{" "}
                    {calc.resumoFormatado.setupParcela3x}
                  </p>
                )}
              </div>
            </div>

            {/* Valores Negociados + Pagamento + Vencimento + Validade + Status */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 flex items-center justify-between text-xs font-medium text-[#0F172A]">
                  <span>Setup — Pag. Único (R$)</span>
                  {calc.setupSobNegociacaoManual && (
                    <span className="text-[10px] font-semibold text-amber-700">
                      Negociado
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={setupInput}
                  onChange={(e) => {
                    setSetupInput(e.target.value);
                    setSetupManual(true);
                  }}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm font-semibold text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center justify-between text-xs font-medium text-[#0F172A]">
                  <span>Mensalidade Recorrente (R$)</span>
                  {calc.mensalidadeSobNegociacaoManual && (
                    <span className="text-[10px] font-semibold text-amber-700">
                      Negociado
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  value={mensalidadeInput}
                  onChange={(e) => {
                    setMensalidadeInput(e.target.value);
                    setMensalidadeManual(true);
                  }}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm font-semibold text-[#059669] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Forma Pagamento Setup
                </label>
                <select
                  value={
                    FORMAS_PAGAMENTO_SETUP.includes(
                      formaPagamentoSetup as (typeof FORMAS_PAGAMENTO_SETUP)[number]
                    )
                      ? formaPagamentoSetup
                      : "__custom__"
                  }
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") {
                      setFormaPagamentoSetup(e.target.value);
                    }
                  }}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                >
                  {FORMAS_PAGAMENTO_SETUP.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  {!FORMAS_PAGAMENTO_SETUP.includes(
                    formaPagamentoSetup as (typeof FORMAS_PAGAMENTO_SETUP)[number]
                  ) && <option value="__custom__">{formaPagamentoSetup}</option>}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Dia Vencimento (1–28)
                </label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  value={diaVencimento}
                  onChange={(e) =>
                    setDiaVencimento(
                      Math.max(1, Math.min(28, Number(e.target.value) || 10))
                    )
                  }
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Data de Emissão
                </label>
                <input
                  type="date"
                  value={dataEmissao}
                  onChange={(e) => setDataEmissao(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                    Validade (dias)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={validadeDias}
                    onChange={(e) =>
                      setValidadeDias(
                        Math.max(1, Math.min(180, Number(e.target.value) || 15))
                      )
                    }
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-2 font-mono-num text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(e.target.value as PropostaStatus)
                    }
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-2 text-xs font-medium text-[#0F172A] outline-none focus:border-[#059669]"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {PROPOSTA_STATUS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </section>

          {/* Card 3: Serviços Opcionais Sob Demanda */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="border-b border-[#E2E8F0] pb-3">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                3. Serviços Opcionais Sob Demanda
              </h2>
              <p className="text-xs text-[#64748B]">
                Marque os serviços adicionais a incluir na proposta e ajuste os valores negociados. O Aplicativo Web Instalável (PWA) com o ícone e a identidade da clínica já está incluso em todos os planos.
              </p>
            </div>

            <div className="mt-4 space-y-2.5">
              {SERVICOS_OPCIONAIS_CATALOGO.map((cat) => {
                const st = opcionaisState[cat.id];
                const isSelected = Boolean(st?.selected);

                return (
                  <div
                    key={cat.id}
                    className={`rounded-lg border p-3 transition ${
                      isSelected
                        ? "border-emerald-300 bg-emerald-50/40"
                        : "border-[#E2E8F0] bg-white"
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) =>
                            setOpcionaisState((prev) => ({
                              ...prev,
                              [cat.id]: {
                                ...prev[cat.id],
                                selected: e.target.checked,
                              },
                            }))
                          }
                          className="mt-0.5 h-4 w-4 accent-[#059669]"
                        />
                        <div>
                          <p className="text-xs font-semibold text-[#0F172A]">
                            {cat.titulo}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#64748B]">
                            {cat.descricao} ·{" "}
                            <span className="font-medium text-[#334155]">
                              Ref.: {cat.referenciaPreco}
                            </span>
                          </p>
                        </div>
                      </label>

                      {isSelected && (
                        <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
                          <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#64748B]">
                            <input
                              type="checkbox"
                              checked={st.sobConsulta}
                              onChange={(e) =>
                                setOpcionaisState((prev) => ({
                                  ...prev,
                                  [cat.id]: {
                                    ...prev[cat.id],
                                    sobConsulta: e.target.checked,
                                  },
                                }))
                              }
                              className="h-3.5 w-3.5 accent-[#059669]"
                            />
                            Sob consulta
                          </label>
                          {!st.sobConsulta && (
                            <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-white px-2">
                              <span className="text-[11px] text-[#64748B]">
                                R$
                              </span>
                              <input
                                type="text"
                                value={st.valorInput}
                                onChange={(e) =>
                                  setOpcionaisState((prev) => ({
                                    ...prev,
                                    [cat.id]: {
                                      ...prev[cat.id],
                                      valorInput: e.target.value,
                                    },
                                  }))
                                }
                                placeholder="0,00"
                                className="w-20 py-1 pl-1.5 font-mono-num text-xs font-semibold text-[#0F172A] outline-none"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Card 4: Observações Comerciais */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <label className="block text-sm font-semibold text-[#0F172A]">
              4. Observações Comerciais (opcional)
            </label>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Incluídas automaticamente no Quadro de Aceite (Seção 7) do PDF comercial.
            </p>
            <textarea
              rows={3}
              value={observacoesComerciais}
              onChange={(e) => setObservacoesComerciais(e.target.value)}
              placeholder="Ex.: Início do faturamento mensal previsto para 30 dias após o Go-Live; treinamento presencial/online agendado conforme disponibilidade da equipe."
              className="mt-3 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
            />
          </section>
        </div>

        {/* Coluna Direita: Cartão Lateral de Prévia Comercial em Tempo Real */}
        <aside className="lg:col-span-4">
          <div className="sticky top-6 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-xs">
            {/* Faixa Institucional Discreta com Logo */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-5 py-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/frdoc-logo.png"
                alt="FRdoc"
                className="h-5 w-auto object-contain opacity-95"
              />
              <span className="font-mono-num text-[11px] font-medium text-[#64748B]">
                {initialProposta?.numero ?? "Sequencial auto"}
              </span>
            </div>

            {/* Cabeçalho Executivo Navy */}
            <div className="border-b border-slate-800 bg-[#0F172A] px-5 py-3.5 text-white">
              <div className="flex items-center justify-between">
                <span className="rounded bg-[#059669] px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase">
                  Prévia FRdoc 2.0
                </span>
                <span className="text-[10px] text-slate-300">
                  Proposta Comercial
                </span>
              </div>
              <p className="mt-2 truncate text-sm font-semibold">
                {clinicaNome.trim() || "Selecione ou digite a clínica"}
              </p>
              <p className="truncate text-[11px] text-slate-300">
                {responsavelNome.trim() || "Responsável não informado"}
              </p>
            </div>

            {/* Corpo da Prévia */}
            <div className="space-y-4 p-5 text-xs">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
                <div>
                  <p className="text-[11px] text-[#64748B]">Plano / Faixa</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0F172A]">
                    Faixa {calc.faixaLabel}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#64748B]">Médicos Ativos</p>
                  <p className="mt-0.5 font-mono-num text-sm font-semibold text-[#0F172A]">
                    {calc.quantidadeMedicos}
                  </p>
                </div>
              </div>

              {/* Setup */}
              <div className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[#64748B]">
                    Implantação / Setup (Pagamento Único)
                  </span>
                  <span className="shrink-0 font-mono-num text-base font-bold text-[#0F172A]">
                    {calc.resumoFormatado.setupFinal}
                  </span>
                </div>
                {clinicaFundadora && (
                  <p className="text-[11px] font-medium text-[#059669]">
                    Clínica Fundadora: 50% OFF sobre{" "}
                    <span className="line-through">
                      {calc.resumoFormatado.setupTabela}
                    </span>{" "}
                    (3x de {calc.resumoFormatado.setupParcela3x})
                  </p>
                )}
                <p className="text-[11px] text-[#64748B]">
                  Pagamento: {formaPagamentoSetup}
                </p>
              </div>

              {/* Mensalidade & Valor Médio por Médico */}
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-emerald-900">
                    Mensalidade (Tudo Incluso)
                  </span>
                  <span className="shrink-0 font-mono-num text-lg font-bold text-[#059669]">
                    {calc.resumoFormatado.mensalidadeFinal}
                    <span className="font-sans text-[11px] font-medium text-emerald-800">
                      /mês
                    </span>
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-emerald-200/70 pt-2 text-[11px]">
                  <span className="text-emerald-900/80">
                    Valor médio por médico
                  </span>
                  <span className="font-mono-num font-bold text-emerald-950">
                    {calc.resumoFormatado.valorMedioPorMedico}/mês
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-emerald-900/75">
                  Recorrente · Vencimento todo dia{" "}
                  {String(diaVencimento).padStart(2, "0")} · Recepção & diretoria
                  inclusas · 100% Web + PWA instalável
                </p>
              </div>

              {/* Opcionais selecionados */}
              <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[#0F172A]">
                    Serviços Opcionais
                  </span>
                  <span className="font-mono-num text-[11px] font-semibold text-[#0F172A]">
                    {calc.resumoFormatado.totalOpcionais}
                  </span>
                </div>
                {servicosOpcionaisSelecionados.length > 0 && (
                  <ul className="space-y-1 text-[11px] text-[#64748B]">
                    {servicosOpcionaisSelecionados.map((o) => (
                      <li
                        key={o.id}
                        className="flex items-start justify-between gap-2"
                      >
                        <span className="truncate">• {o.titulo}</span>
                        <span className="shrink-0 font-mono-num font-medium text-[#0F172A]">
                          {o.sobConsulta || o.valorCents === null
                            ? "Sob consulta"
                            : formatBRL(o.valorCents)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Validade */}
              <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-3 text-[11px] text-[#64748B]">
                <span>Validade da Proposta</span>
                <span className="font-mono-num font-medium text-[#0F172A]">
                  {validadeDias} dias (até {formatDateBR(validadeDate)})
                </span>
              </div>

              {/* Ações */}
              <div className="space-y-2 border-t border-[#E2E8F0] pt-4">
                <button
                  type="button"
                  onClick={() => void handleSave(true)}
                  disabled={saving}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  {isEditing ? "Salvar e Baixar PDF" : "Gerar Proposta e Baixar PDF"}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSave(false)}
                  disabled={saving}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5 text-[#64748B]" />
                  )}
                  {isEditing ? "Salvar Alterações" : "Salvar Rascunho"}
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyWhatsAppPreview()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-100"
                >
                  {copiedWa ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#059669]" />
                      Mensagem WhatsApp copiada!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#64748B]" />
                      Copiar Mensagem WhatsApp
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
