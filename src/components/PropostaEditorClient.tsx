"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { PropostaFaixa, PropostaStatus } from "@prisma/client";
import {
  ArrowLeft,
  Building2,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSignature,
  Loader2,
  Lock,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from "lucide-react";
import type { AppUserRole } from "@/lib/auth";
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
  CONDICAO_ABERTURA_META,
  ESCOPO_INCLUSO_TODOS_PLANOS,
  FORMA_PAGAMENTO_SETUP_ABERTURA,
  FORMAS_PAGAMENTO_SETUP_ANUAL,
  FORMAS_PAGAMENTO_SETUP_MENSAL,
  FRDOC_PLUS_META,
  GARANTIA_COMERCIAL_15_DIAS,
  inferModalidadeCobranca,
  isLegacyFundadoraDescontoParcial,
  PROPOSTA_STATUS_META,
  SERVICOS_OPCIONAIS_CATALOGO,
  TABELA_PLANOS_OFICIAL,
  type ModalidadeCobranca,
  type PlanoOficialRow,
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
  frdocPlusEnabled?: boolean;
  frdocPlusMonthlyCents?: number;
  frdocPlusSetupCents?: number;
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
  faixa?: PropostaFaixa;
  quantidadeMedicos: number;
  clinicaFundadora: boolean;
  setupTabela: number;
  setupFinal: number;
  mensalidadeBase: number;
  mensalidadeFinal: number;
  frdocPlusEnabled?: boolean;
  frdocPlusMonthlyCents?: number;
  frdocPlusSetupCents?: number;
  formaPagamentoSetup: string;
  diaVencimento: number;
  servicosOpcionais: ServicoOpcionalItem[];
  observacoesComerciais: string | null;
  linkedContract?: {
    id: string;
    clinicId: string;
    token: string;
    status: string;
    signedAt: string | null;
  } | null;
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

const PARTNER_STATUS_OPTIONS: PropostaStatus[] = [
  "RASCUNHO",
  "ENVIADA",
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

function formatPriceInputForCalc(
  cents: number,
  isSobConsulta: boolean
): string {
  if (isSobConsulta && cents === 0) return "";
  return centsToReaisString(cents);
}

export function PropostaEditorClient({
  clinics,
  initialProposta = null,
  preselectedClienteId = null,
  userRole = "ADMIN",
}: {
  clinics: ClinicOptionItem[];
  initialProposta?: InitialPropostaData | null;
  preselectedClienteId?: string | null;
  userRole?: AppUserRole;
}) {
  const router = useRouter();
  const isEditing = Boolean(initialProposta);
  const isPartner = userRole === "PARCEIRO";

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
  const initialModalidade: ModalidadeCobranca = initialProposta
    ? inferModalidadeCobranca(initialProposta.formaPagamentoSetup)
    : "MENSAL";
  const initialCondicaoAbertura =
    initialModalidade === "MENSAL"
      ? (initialProposta?.clinicaFundadora ?? preselectedClinic?.isFounder ?? false)
      : false;

  const initialAutoCalc = useMemo(
    () =>
      calcularPropostaFRdoc({
        quantidadeMedicos: initialMedicos,
        modalidade: initialModalidade,
        clinicaFundadora: initialCondicaoAbertura,
      }),
    [initialMedicos, initialModalidade, initialCondicaoAbertura]
  );

  const initialFrdocPlusEnabled =
    initialProposta?.frdocPlusEnabled ??
    preselectedClinic?.frdocPlusEnabled ??
    false;
  const initialFrdocPlusMonthlyCents = initialFrdocPlusEnabled
    ? Math.max(
        0,
        initialProposta?.frdocPlusMonthlyCents ??
          preselectedClinic?.frdocPlusMonthlyCents ??
          0
      )
    : 0;
  const initialFrdocPlusSetupCents = initialFrdocPlusEnabled
    ? Math.max(
        0,
        initialProposta?.frdocPlusSetupCents ??
          preselectedClinic?.frdocPlusSetupCents ??
          0
      )
    : 0;

  const initialBaseSetupCents = initialProposta
    ? Math.max(
        0,
        initialProposta.setupFinal -
          (initialProposta.frdocPlusEnabled
            ? (initialProposta.frdocPlusSetupCents ?? 0)
            : 0)
      )
    : initialAutoCalc.setupPlanoFinalCents;

  const initialBaseMensalidadeCents = initialProposta
    ? Math.max(
        0,
        initialProposta.mensalidadeFinal -
          (initialProposta.frdocPlusEnabled
            ? (initialProposta.frdocPlusMonthlyCents ?? 0)
            : 0)
      )
    : initialAutoCalc.mensalidadePlanoFinalCents;

  const [quantidadeMedicos, setQuantidadeMedicos] = useState(initialMedicos);
  const [modalidade, setModalidade] =
    useState<ModalidadeCobranca>(initialModalidade);
  const [condicaoAbertura, setCondicaoAbertura] = useState(
    initialCondicaoAbertura
  );

  const [frdocPlusEnabled, setFrdocPlusEnabled] = useState(
    initialFrdocPlusEnabled
  );
  const [frdocPlusMonthlyInput, setFrdocPlusMonthlyInput] = useState(() =>
    centsToReaisString(initialFrdocPlusMonthlyCents)
  );
  const [frdocPlusSetupInput, setFrdocPlusSetupInput] = useState(() =>
    centsToReaisString(initialFrdocPlusSetupCents)
  );

  const [setupManual, setSetupManual] = useState(
    initialProposta
      ? initialBaseSetupCents !== initialAutoCalc.setupPlanoFinalCents
      : false
  );
  const [mensalidadeManual, setMensalidadeManual] = useState(
    initialProposta
      ? initialBaseMensalidadeCents !==
        initialAutoCalc.mensalidadePlanoFinalCents
      : false
  );

  const [setupInput, setSetupInput] = useState(() => {
    const val = initialBaseSetupCents;
    const isEnterpriseSobConsulta =
      initialAutoCalc.isEnterprise &&
      initialModalidade === "MENSAL" &&
      !initialCondicaoAbertura &&
      val === 0;
    return formatPriceInputForCalc(val, isEnterpriseSobConsulta);
  });

  const [mensalidadeInput, setMensalidadeInput] = useState(() => {
    const val = initialBaseMensalidadeCents;
    const isEnterpriseSobConsulta = initialAutoCalc.isEnterprise && val === 0;
    return formatPriceInputForCalc(val, isEnterpriseSobConsulta);
  });

  const [formaPagamentoSetup, setFormaPagamentoSetup] = useState(
    initialProposta?.formaPagamentoSetup ??
      (initialModalidade === "ANUAL"
        ? FORMAS_PAGAMENTO_SETUP_ANUAL[0]
        : initialCondicaoAbertura
          ? FORMA_PAGAMENTO_SETUP_ABERTURA
          : FORMAS_PAGAMENTO_SETUP_MENSAL[0])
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
  const [copiedContractLink, setCopiedContractLink] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sincroniza inputs de preço do plano base quando quantidade de médicos, modalidade ou condição Abertura mudar (sem tocar nos valores do FRdoc Plus)
  useEffect(() => {
    const auto = calcularPropostaFRdoc({
      quantidadeMedicos,
      modalidade,
      clinicaFundadora: condicaoAbertura,
    });
    if (!setupManual) {
      setSetupInput(
        formatPriceInputForCalc(auto.setupPlanoFinalCents, auto.setupSobConsulta)
      );
    }
    if (!mensalidadeManual) {
      setMensalidadeInput(
        formatPriceInputForCalc(
          auto.mensalidadePlanoFinalCents,
          auto.mensalidadeSobConsulta
        )
      );
    }
  }, [
    quantidadeMedicos,
    modalidade,
    condicaoAbertura,
    setupManual,
    mensalidadeManual,
  ]);

  const servicosOpcionaisSelecionados: ServicoOpcionalItem[] = useMemo(() => {
    const list: ServicoOpcionalItem[] = [];
    for (const cat of SERVICOS_OPCIONAIS_CATALOGO) {
      const st = opcionaisState[cat.id];
      if (!st?.selected) continue;
      if (isPartner) {
        list.push({
          id: cat.id,
          titulo: cat.titulo,
          descricao: cat.descricao,
          referenciaPreco: cat.referenciaPreco,
          sobConsulta: cat.sobConsultaPadrao || cat.valorPadraoCents === null,
          valorCents: cat.valorPadraoCents,
        });
      } else {
        list.push({
          id: cat.id,
          titulo: cat.titulo,
          descricao: cat.descricao,
          referenciaPreco: cat.referenciaPreco,
          sobConsulta: st.sobConsulta,
          valorCents: st.sobConsulta ? null : parseBRLToCents(st.valorInput),
        });
      }
    }
    return list;
  }, [opcionaisState, isPartner]);

  const parsedFrdocPlusMonthlyCents = useMemo(
    () => (frdocPlusEnabled ? parseBRLToCents(frdocPlusMonthlyInput) : 0),
    [frdocPlusEnabled, frdocPlusMonthlyInput]
  );

  const parsedFrdocPlusSetupCents = useMemo(
    () => (frdocPlusEnabled ? parseBRLToCents(frdocPlusSetupInput) : 0),
    [frdocPlusEnabled, frdocPlusSetupInput]
  );

  const calc = useMemo(
    () =>
      calcularPropostaFRdoc({
        quantidadeMedicos,
        modalidade,
        clinicaFundadora: condicaoAbertura,
        setupFinalOverrideCents:
          !isPartner && setupManual
            ? setupInput.trim() === ""
              ? 0
              : parseBRLToCents(setupInput)
            : null,
        mensalidadeFinalOverrideCents:
          !isPartner && mensalidadeManual
            ? mensalidadeInput.trim() === ""
              ? 0
              : parseBRLToCents(mensalidadeInput)
            : null,
        frdocPlusEnabled,
        frdocPlusMonthlyCents: parsedFrdocPlusMonthlyCents,
        frdocPlusSetupCents: parsedFrdocPlusSetupCents,
        servicosOpcionais: servicosOpcionaisSelecionados,
      }),
    [
      quantidadeMedicos,
      modalidade,
      condicaoAbertura,
      isPartner,
      setupManual,
      setupInput,
      mensalidadeManual,
      mensalidadeInput,
      frdocPlusEnabled,
      parsedFrdocPlusMonthlyCents,
      parsedFrdocPlusSetupCents,
      servicosOpcionaisSelecionados,
    ]
  );

  const isLegacyParcial = useMemo(
    () =>
      Boolean(
        initialProposta &&
          isLegacyFundadoraDescontoParcial(
            condicaoAbertura,
            initialProposta.setupTabela,
            calc.setupPlanoFinalCents
          )
      ),
    [initialProposta, condicaoAbertura, calc.setupPlanoFinalCents]
  );

  const paymentOptionsForMode = useMemo<string[]>(() => {
    if (modalidade === "ANUAL") {
      return [...FORMAS_PAGAMENTO_SETUP_ANUAL];
    }
    if (condicaoAbertura && calc.setupPlanoFinalCents === 0) {
      return [FORMA_PAGAMENTO_SETUP_ABERTURA, ...FORMAS_PAGAMENTO_SETUP_MENSAL];
    }
    return [...FORMAS_PAGAMENTO_SETUP_MENSAL];
  }, [modalidade, condicaoAbertura, calc.setupPlanoFinalCents]);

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
    setModalidade("MENSAL");
    setCondicaoAbertura(clinic.isFounder);
    setDiaVencimento(clinic.dueDay || 10);
    setSetupManual(false);
    setMensalidadeManual(false);
    setFormaPagamentoSetup(
      clinic.isFounder
        ? FORMA_PAGAMENTO_SETUP_ABERTURA
        : FORMAS_PAGAMENTO_SETUP_MENSAL[0]
    );
    const plusOn = Boolean(clinic.frdocPlusEnabled);
    setFrdocPlusEnabled(plusOn);
    setFrdocPlusMonthlyInput(
      centsToReaisString(plusOn ? (clinic.frdocPlusMonthlyCents ?? 0) : 0)
    );
    setFrdocPlusSetupInput(
      centsToReaisString(plusOn ? (clinic.frdocPlusSetupCents ?? 0) : 0)
    );
  }

  function handleSwitchToLead() {
    setClienteMode("lead");
    setClienteId(null);
  }

  function handleSelectPlanCard(plan: PlanoOficialRow) {
    const inRange =
      quantidadeMedicos >= plan.minMedicos &&
      (plan.maxMedicos === null || quantidadeMedicos <= plan.maxMedicos);
    if (!inRange) {
      setQuantidadeMedicos(plan.minMedicos);
    }
    setSetupManual(false);
    setMensalidadeManual(false);
  }

  function handleSelectModalidade(nextMode: ModalidadeCobranca) {
    setModalidade(nextMode);
    setSetupManual(false);
    if (nextMode === "ANUAL") {
      setCondicaoAbertura(false);
      setFormaPagamentoSetup(FORMAS_PAGAMENTO_SETUP_ANUAL[0]);
    } else {
      setFormaPagamentoSetup(
        condicaoAbertura
          ? FORMA_PAGAMENTO_SETUP_ABERTURA
          : FORMAS_PAGAMENTO_SETUP_MENSAL[0]
      );
    }
  }

  function handleToggleAbertura(checked: boolean) {
    if (checked && modalidade === "ANUAL") {
      setModalidade("MENSAL");
    }
    setCondicaoAbertura(checked);
    setSetupManual(false);
    setMensalidadeManual(false);
    setFormaPagamentoSetup(
      checked
        ? FORMA_PAGAMENTO_SETUP_ABERTURA
        : FORMAS_PAGAMENTO_SETUP_MENSAL[0]
    );
  }

  function handleRestoreOfficialPricing() {
    const auto = calcularPropostaFRdoc({
      quantidadeMedicos,
      modalidade,
      clinicaFundadora: condicaoAbertura,
    });
    setSetupManual(false);
    setMensalidadeManual(false);
    setSetupInput(
      formatPriceInputForCalc(auto.setupPlanoFinalCents, auto.setupSobConsulta)
    );
    setMensalidadeInput(
      formatPriceInputForCalc(
        auto.mensalidadePlanoFinalCents,
        auto.mensalidadeSobConsulta
      )
    );
    setFormaPagamentoSetup(
      modalidade === "ANUAL"
        ? FORMAS_PAGAMENTO_SETUP_ANUAL[0]
        : condicaoAbertura
          ? FORMA_PAGAMENTO_SETUP_ABERTURA
          : FORMAS_PAGAMENTO_SETUP_MENSAL[0]
    );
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
      if (data.email && !responsavelEmail.trim()) {
        setResponsavelEmail(data.email);
      }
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

  async function handleSave(
    pdfAction: "none" | "download" | "inline" = "none",
    options?: { stayOnPage?: boolean }
  ) {
    setError(null);
    if (clinicaNome.trim().length < 2) {
      setError("Informe o nome da clínica contratante.");
      return;
    }
    if (responsavelNome.trim().length < 2) {
      setError("Informe o nome do responsável / diretoria.");
      return;
    }

    // Abre a aba de visualização sincronamente dentro do gesto do usuário
    // para evitar bloqueio de pop-up após o await do salvamento.
    const previewWindow =
      pdfAction === "inline" ? window.open("", "_blank") : null;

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
        modalidade,
        clinicaFundadora: modalidade === "MENSAL" && condicaoAbertura,
        setupPlanoFinal: calc.setupPlanoFinalCents,
        mensalidadePlanoFinal: calc.mensalidadePlanoFinalCents,
        setupFinal: calc.setupFinalCents,
        mensalidadeFinal: calc.mensalidadeFinalCents,
        frdocPlusEnabled: calc.frdocPlusEnabled,
        frdocPlusMonthlyCents: calc.frdocPlusMonthlyCents,
        frdocPlusSetupCents: calc.frdocPlusSetupCents,
        formaPagamentoSetup:
          formaPagamentoSetup.trim() ||
          (modalidade === "ANUAL"
            ? FORMAS_PAGAMENTO_SETUP_ANUAL[0]
            : condicaoAbertura
              ? FORMA_PAGAMENTO_SETUP_ABERTURA
              : FORMAS_PAGAMENTO_SETUP_MENSAL[0]),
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
        if (previewWindow && !previewWindow.closed) {
          previewWindow.close();
        }
        setError(data.error ?? "Erro ao salvar proposta comercial.");
        return;
      }

      const savedId = data.proposta?.id ?? initialProposta?.id;
      if (data.contract) {
        try {
          window.sessionStorage.setItem(
            "frdoc_last_proposal_contract",
            JSON.stringify(data.contract)
          );
        } catch {
          // ignora erro de storage
        }
      }

      const cacheBust = Date.now();
      if (pdfAction === "download" && savedId) {
        const pdfDownloadUrl = `/api/propostas/${savedId}/pdf?t=${cacheBust}`;
        const link = document.createElement("a");
        link.href = pdfDownloadUrl;
        link.rel = "noopener noreferrer";
        document.body.appendChild(link);
        link.click();
        link.remove();
      } else if (pdfAction === "inline" && savedId) {
        const pdfInlineUrl = `/api/propostas/${savedId}/pdf?inline=1&t=${cacheBust}`;
        if (previewWindow && !previewWindow.closed) {
          previewWindow.location.href = pdfInlineUrl;
        } else {
          window.open(pdfInlineUrl, "_blank", "noopener,noreferrer");
        }
      } else if (previewWindow && !previewWindow.closed) {
        previewWindow.close();
      }

      if (options?.stayOnPage && isEditing) {
        router.refresh();
      } else {
        router.push("/propostas");
        router.refresh();
      }
    } catch {
      if (previewWindow && !previewWindow.closed) {
        previewWindow.close();
      }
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
      modalidade,
      clinicaFundadora: modalidade === "MENSAL" && condicaoAbertura,
      setupTabela: calc.setupTabelaCents,
      setupFinal: calc.setupFinalCents,
      mensalidadeFinal: calc.mensalidadeFinalCents,
      frdocPlusEnabled: calc.frdocPlusEnabled,
      frdocPlusMonthlyCents: calc.frdocPlusMonthlyCents,
      frdocPlusSetupCents: calc.frdocPlusSetupCents,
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

  async function handleCopyLinkedContractLink() {
    const token = initialProposta?.linkedContract?.token;
    if (!token) return;
    await navigator.clipboard.writeText(
      `${window.location.origin}/assinar/${token}`
    );
    setCopiedContractLink(true);
    setTimeout(() => setCopiedContractLink(false), 2200);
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
                : "Nova Proposta Comercial — FRdoc"}
            </h1>
            <p className="text-xs text-[#64748B]">
              Tabela oficial de planos (Solo, Essencial, Pro, Prime e Enterprise), modalidades Mensal/Anual e garantia comercial de 15 dias.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isEditing && initialProposta && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave("inline", { stayOnPage: true })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#64748B]" />
                ) : (
                  <Printer className="h-3.5 w-3.5 text-[#64748B]" />
                )}
                Visualizar / Imprimir
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void handleSave("download", { stayOnPage: true })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#059669]" />
                ) : (
                  <Download className="h-3.5 w-3.5 text-[#059669]" />
                )}
                Baixar PDF
              </button>
            </>
          )}

          {!isPartner &&
            isEditing &&
            status === "ACEITA" &&
            (initialProposta?.linkedContract ? (
              <>
                <Link
                  href={`/clinics/${initialProposta.linkedContract.clinicId}/contract`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
                >
                  <FileSignature className="h-3.5 w-3.5" />
                  Abrir Contrato
                </Link>
                <button
                  type="button"
                  onClick={() => void handleCopyLinkedContractLink()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
                >
                  {copiedContractLink ? (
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
              </>
            ) : (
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
            ))}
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
                  {isPartner
                    ? "Selecione uma das suas indicações cadastradas ou informe um lead novo."
                    : "Selecione uma clínica cadastrada no HQ ou informe um lead novo sem sair da tela."}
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
                  {isPartner ? "Minhas Indicações" : "Cliente do HQ"}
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

          {/* Card 2: Dimensionamento, Tabela Oficial & Condições Comerciais */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex flex-col gap-2 border-b border-[#E2E8F0] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  2. Plano, Modalidade & Condições Comerciais
                </h2>
                <p className="text-xs text-[#64748B]">
                  Todos os planos incluem ambiente próprio, PWA do paciente, backup diário criptografado, suporte técnico e zero taxas extras por paciente.
                </p>
              </div>
              {isPartner ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#64748B]">
                  <Lock className="h-3 w-3" />
                  Tabela oficial vigente
                </span>
              ) : (
                (calc.setupSobNegociacaoManual ||
                  calc.mensalidadeSobNegociacaoManual) && (
                  <button
                    type="button"
                    onClick={handleRestoreOfficialPricing}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#059669] transition hover:bg-emerald-50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restaurar Tabela Oficial
                  </button>
                )
              )}
            </div>

            {/* Grade interativa da Tabela Oficial de 5 Planos */}
            <div className="mt-4">
              <p className="mb-2 text-[11px] font-semibold tracking-wider text-[#64748B] uppercase">
                Tabela Oficial de Planos FRdoc (clique para selecionar)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
                {TABELA_PLANOS_OFICIAL.map((plan) => {
                  const selected = calc.planoCodigo === plan.codigo;
                  return (
                    <button
                      key={plan.codigo}
                      type="button"
                      onClick={() => handleSelectPlanCard(plan)}
                      className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                        selected
                          ? "border-[#059669] bg-emerald-50/70 ring-1 ring-emerald-500/20"
                          : "border-[#E2E8F0] bg-[#F8FAFC] hover:border-slate-300 hover:bg-white"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-[#0F172A]">
                            {plan.nome}
                          </span>
                          {selected && (
                            <span className="h-2 w-2 rounded-full bg-[#059669]" />
                          )}
                        </div>
                        <p className="mt-0.5 text-[10px] text-[#64748B]">
                          {plan.medicos}
                        </p>
                      </div>

                      <div className="mt-2.5 space-y-0.5 border-t border-slate-200/80 pt-2">
                        <p className="font-mono-num text-xs font-bold text-[#059669]">
                          {plan.sobConsulta
                            ? "Sob consulta"
                            : formatBRL(plan.mensalidadeCents)}
                          {!plan.sobConsulta && (
                            <span className="font-sans text-[10px] font-normal text-[#64748B]">
                              /mês
                            </span>
                          )}
                        </p>
                        <p className="font-mono-num text-[10px] text-[#334155]">
                          Setup: {plan.setupLabel}
                        </p>
                        <p className="font-mono-num text-[10px] text-[#64748B]">
                          Anual:{" "}
                          {plan.sobConsulta
                            ? "Sob consulta"
                            : formatBRL(plan.anualCents)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Controle de Médicos + Modalidade (Mensal vs Anual) */}
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Médicos ativos */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <label className="block text-xs font-semibold text-[#0F172A]">
                  Médicos com Agenda Ativa
                </label>
                <p className="mt-0.5 text-[11px] text-[#64748B]">
                  Plano automático:{" "}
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

              {/* Seletor Modalidade Mensal vs Anual */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                <div className="flex items-center gap-1.5">
                  <CalendarCheck2 className="h-3.5 w-3.5 text-[#059669]" />
                  <span className="text-xs font-semibold text-[#0F172A]">
                    Modalidade de Contratação
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectModalidade("MENSAL")}
                    className={`rounded-lg border px-2.5 py-2 text-left transition ${
                      modalidade === "MENSAL"
                        ? "border-[#059669] bg-white ring-1 ring-emerald-500/20"
                        : "border-[#E2E8F0] bg-white/60 hover:bg-white"
                    }`}
                  >
                    <p className="text-xs font-semibold text-[#0F172A]">
                      Mensal
                    </p>
                    <p className="mt-0.5 text-[10px] leading-snug text-[#64748B]">
                      Setup até 3x + mensalidade cheia
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectModalidade("ANUAL")}
                    className={`rounded-lg border px-2.5 py-2 text-left transition ${
                      modalidade === "ANUAL"
                        ? "border-[#059669] bg-emerald-50/70 ring-1 ring-emerald-500/20"
                        : "border-[#E2E8F0] bg-white/60 hover:bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-[#0F172A]">
                        Anual (12m)
                      </p>
                      <span className="rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold text-[#059669]">
                        SETUP R$ 0
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] leading-snug text-[#64748B]">
                      Setup isento + 12x mensalidade cheia
                    </p>
                  </button>
                </div>
                {modalidade === "ANUAL" && !calc.anualSobConsulta && (
                  <p className="mt-2 font-mono-num text-[11px] font-semibold text-[#059669]">
                    Total anual: {calc.resumoFormatado.valorAnualFinal} (12x{" "}
                    {calc.resumoFormatado.mensalidadeFinal}) · Economia de{" "}
                    {calc.resumoFormatado.setupTabela} no setup
                  </p>
                )}
              </div>
            </div>

            {/* Toggle Condição Especial: Abertura / Primeiras 5 Clínicas */}
            <div
              className={`mt-4 rounded-xl border p-3.5 transition ${
                condicaoAbertura && modalidade === "MENSAL"
                  ? "border-emerald-300 bg-emerald-50/70"
                  : "border-[#E2E8F0] bg-[#F8FAFC]"
              }`}
            >
              <label className="flex cursor-pointer items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Sparkles
                      className={`h-3.5 w-3.5 ${
                        condicaoAbertura && modalidade === "MENSAL"
                          ? "text-[#059669]"
                          : "text-slate-400"
                      }`}
                    />
                    <span className="text-xs font-semibold text-[#0F172A]">
                      {CONDICAO_ABERTURA_META.titulo}
                    </span>
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]">
                      Setup R$ 0,00 no Mensal
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#64748B]">
                    Zera a taxa de implantação (<strong>Setup R$ 0,00</strong>)
                    na modalidade Mensal em troca de{" "}
                    <strong>depoimento e autorização de referência</strong>, sem
                    conceder desconto na mensalidade.
                    {modalidade === "ANUAL" &&
                      " (No Plano Anual o setup já é isento pela fidelidade de 12 meses — marcar esta opção alterna para Mensal.)"}
                  </p>
                </div>
                <input
                  type="checkbox"
                  aria-label="Ativar condição especial Abertura / Primeiras 5 Clínicas"
                  checked={modalidade === "MENSAL" && condicaoAbertura}
                  onChange={(e) => handleToggleAbertura(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#059669]"
                />
              </label>

              {condicaoAbertura && modalidade === "MENSAL" && !isLegacyParcial && (
                <p className="mt-2 font-mono-num text-[11px] font-semibold text-[#059669]">
                  Setup isento (de {calc.resumoFormatado.setupTabela} por R$ 0,00) ·
                  Mensalidade cheia mantida:{" "}
                  {calc.resumoFormatado.mensalidadeFinal}
                  {!calc.mensalidadeSobConsulta && "/mês"}
                </p>
              )}

              {isLegacyParcial && initialProposta && (
                <p className="mt-2 text-[11px] font-medium text-amber-800">
                  Proposta legada preservada com setup salvo de{" "}
                  <strong className="font-mono-num">
                    {formatBRL(initialProposta.setupFinal)}
                  </strong>{" "}
                  (sobre {formatBRL(initialProposta.setupTabela)}). Clique em{" "}
                  &ldquo;Restaurar Tabela Oficial&rdquo; caso queira atualizar
                  para a nova condição de isenção integral do setup.
                </p>
              )}
            </div>

            {calc.isEnterprise && (
              <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 text-[11px] text-sky-900">
                {isPartner ? (
                  <>
                    <strong>Plano Enterprise (acima de 15 médicos):</strong>{" "}
                    será emitido como{" "}
                    <strong>&ldquo;Sob consulta&rdquo;</strong> conforme a
                    tabela oficial vigente do FRdoc.
                  </>
                ) : (
                  <>
                    <strong>Plano Enterprise (acima de 15 médicos):</strong>{" "}
                    deixe os campos abaixo em branco para exibir{" "}
                    <strong>&ldquo;Sob consulta&rdquo;</strong> ou informe
                    valores customizados negociados para esta clínica.
                  </>
                )}
              </div>
            )}

            {/* Valores Negociados + Pagamento + Vencimento + Validade + Status */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 flex items-center justify-between text-xs font-medium text-[#0F172A]">
                  <span>Implantação / Setup (R$)</span>
                  {isPartner ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#64748B]">
                      <Lock className="h-2.5 w-2.5" />
                      Tabela oficial
                    </span>
                  ) : (
                    calc.setupSobNegociacaoManual && (
                      <span className="text-[10px] font-semibold text-amber-700">
                        Customizado
                      </span>
                    )
                  )}
                </label>
                {isPartner ? (
                  <div
                    aria-label="Implantação / Setup (Tabela oficial)"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-mono-num text-sm font-semibold text-[#0F172A]"
                  >
                    {calc.resumoFormatado.setupPlanoFinal}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={setupInput}
                    placeholder={calc.isEnterprise ? "Sob consulta" : "0,00"}
                    onChange={(e) => {
                      setSetupInput(e.target.value);
                      setSetupManual(true);
                    }}
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm font-semibold text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
                  />
                )}
              </div>

              <div>
                <label className="mb-1 flex items-center justify-between text-xs font-medium text-[#0F172A]">
                  <span>Mensalidade Cheia (R$)</span>
                  {isPartner ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#64748B]">
                      <Lock className="h-2.5 w-2.5" />
                      Tabela oficial
                    </span>
                  ) : (
                    calc.mensalidadeSobNegociacaoManual && (
                      <span className="text-[10px] font-semibold text-amber-700">
                        Customizado
                      </span>
                    )
                  )}
                </label>
                {isPartner ? (
                  <div
                    aria-label="Mensalidade Cheia (Tabela oficial)"
                    className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 font-mono-num text-sm font-semibold text-[#059669]"
                  >
                    {calc.resumoFormatado.mensalidadePlanoFinal}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={mensalidadeInput}
                    placeholder={calc.isEnterprise ? "Sob consulta" : "0,00"}
                    onChange={(e) => {
                      setMensalidadeInput(e.target.value);
                      setMensalidadeManual(true);
                    }}
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm font-semibold text-[#059669] placeholder-slate-400 outline-none focus:border-[#059669]"
                  />
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Condição Pagamento Setup
                </label>
                <select
                  value={
                    paymentOptionsForMode.includes(formaPagamentoSetup)
                      ? formaPagamentoSetup
                      : "__custom__"
                  }
                  onChange={(e) => {
                    if (e.target.value !== "__custom__") {
                      setFormaPagamentoSetup(e.target.value);
                    }
                  }}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] outline-none focus:border-[#059669]"
                >
                  {paymentOptionsForMode.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  {!paymentOptionsForMode.includes(formaPagamentoSetup) && (
                    <option value="__custom__">{formaPagamentoSetup}</option>
                  )}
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
                    disabled={isPartner && status === "ACEITA"}
                    onChange={(e) =>
                      setStatus(e.target.value as PropostaStatus)
                    }
                    className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-2 text-xs font-medium text-[#0F172A] outline-none focus:border-[#059669] disabled:cursor-not-allowed disabled:bg-[#F8FAFC] disabled:text-[#64748B]"
                  >
                    {(isPartner ? PARTNER_STATUS_OPTIONS : STATUS_OPTIONS).map(
                      (st) => (
                        <option key={st} value={st}>
                          {PROPOSTA_STATUS_META[st].label}
                        </option>
                      )
                    )}
                    {isPartner && status === "ACEITA" && (
                      <option value="ACEITA">
                        {PROPOSTA_STATUS_META.ACEITA.label}
                      </option>
                    )}
                  </select>
                </div>
              </div>
            </div>

            {!isPartner && status === "ACEITA" && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-[11px] text-emerald-950">
                <FileSignature className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" />
                <span>
                  {initialProposta?.linkedContract
                    ? "Esta proposta já possui contrato digital vinculado. Alterações salvas mantêm o vínculo existente sem criar duplicidade."
                    : "Ao salvar com status Aceita, o sistema vinculará a clínica (sem duplicar por CNPJ/e-mail) e gerará automaticamente o contrato digital com os dados desta proposta."}
                </span>
              </div>
            )}

            {/* Faixa informativa de Garantia 15 dias + Escopo incluso */}
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 text-[11px] text-indigo-950">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <p className="font-semibold">
                  {GARANTIA_COMERCIAL_15_DIAS.titulo} inclusa automaticamente na
                  proposta e no PDF
                </p>
                <p className="mt-0.5 text-indigo-900/80">
                  {GARANTIA_COMERCIAL_15_DIAS.descricao}
                </p>
              </div>
            </div>
          </section>

          {/* Card Adicional: Módulo FRdoc Plus (Recepção & Triagem WhatsApp Oficial) */}
          <section
            className={`rounded-xl border bg-white p-5 transition ${
              frdocPlusEnabled
                ? "border-emerald-300 ring-1 ring-emerald-500/15"
                : "border-[#E2E8F0]"
            }`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    {FRDOC_PLUS_META.titulo}
                  </h2>
                  {frdocPlusEnabled && (
                    <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]">
                      Ativo na proposta
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[#64748B]">
                  {FRDOC_PLUS_META.escopoResumo}
                </p>
              </div>

              <div className="inline-flex shrink-0 items-center gap-2.5 self-start sm:self-center">
                <span
                  onClick={() => setFrdocPlusEnabled((prev) => !prev)}
                  className="cursor-pointer select-none text-xs font-medium text-[#0F172A]"
                >
                  Incluir FRdoc Plus nesta proposta
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={frdocPlusEnabled}
                  aria-label="Incluir FRdoc Plus nesta proposta"
                  onClick={() => setFrdocPlusEnabled((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                    frdocPlusEnabled ? "bg-[#059669]" : "bg-slate-200"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      frdocPlusEnabled ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>

            {frdocPlusEnabled && (
              <div className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-medium text-[#0F172A]">
                      <span>Mensalidade FRdoc Plus (R$)</span>
                      <span className="text-[10px] text-[#64748B]">
                        Valor livre (aceita R$ 0,00)
                      </span>
                    </label>
                    <input
                      type="text"
                      value={frdocPlusMonthlyInput}
                      onChange={(e) => setFrdocPlusMonthlyInput(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm font-semibold text-[#059669] placeholder-slate-400 outline-none focus:border-[#059669]"
                    />
                  </div>

                  <div>
                    <label className="mb-1 flex items-center justify-between text-xs font-medium text-[#0F172A]">
                      <span>Setup / Implantação FRdoc Plus (R$)</span>
                      <span className="text-[10px] text-[#64748B]">
                        Padrão 0,00 · editável
                      </span>
                    </label>
                    <input
                      type="text"
                      value={frdocPlusSetupInput}
                      onChange={(e) => setFrdocPlusSetupInput(e.target.value)}
                      placeholder="0,00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono-num text-sm font-semibold text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[#64748B]">
                  {FRDOC_PLUS_META.notaMetaCurta}
                </p>
              </div>
            )}
          </section>

          {/* Card 3: Serviços Opcionais Sob Demanda */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="border-b border-[#E2E8F0] pb-3">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                3. Serviços Opcionais Sob Demanda
              </h2>
              <p className="text-xs text-[#64748B]">
                Ambiente próprio (&lt;clinica&gt;.frdoc.com.br), PWA instalável do paciente, backup diário criptografado e suporte técnico já estão inclusos em todos os planos.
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

                      {isSelected &&
                        (isPartner ? (
                          <div className="flex shrink-0 items-center pl-6 sm:pl-0">
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono-num text-[11px] font-semibold text-[#334155]">
                              <Lock className="h-2.5 w-2.5 text-[#64748B]" />
                              {cat.sobConsultaPadrao ||
                              cat.valorPadraoCents === null
                                ? "Sob consulta"
                                : formatBRL(cat.valorPadraoCents)}
                            </span>
                          </div>
                        ) : (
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
                        ))}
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
              placeholder="Ex.: Início do faturamento mensal previsto para 30 dias após o Go-Live; treinamento online agendado conforme disponibilidade da equipe."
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
              <div className="flex items-center justify-between gap-2">
                <span className="rounded bg-[#059669] px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase">
                  Prévia FRdoc
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {modalidade === "ANUAL" ? "ANUAL · 12 MESES" : "MENSAL"}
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
                  <p className="text-[11px] text-[#64748B]">Plano Oficial</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#0F172A]">
                    Plano {calc.faixaLabel}
                  </p>
                  <p className="text-[10px] text-[#64748B]">
                    {calc.faixaRangeLabel}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#64748B]">Médicos Ativos</p>
                  <p className="mt-0.5 font-mono-num text-sm font-semibold text-[#0F172A]">
                    {calc.quantidadeMedicos}
                  </p>
                </div>
              </div>

              {/* Implantação / Setup */}
              <div className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[#64748B]">Implantação (Setup)</span>
                  <span className="shrink-0 font-mono-num text-base font-bold text-[#0F172A]">
                    {calc.setupSobConsulta
                      ? "Sob consulta"
                      : calc.setupFinalCents === 0
                        ? "R$ 0,00 (Isento)"
                        : calc.resumoFormatado.setupFinal}
                  </span>
                </div>

                {calc.frdocPlusEnabled && (
                  <div className="space-y-0.5 rounded-md border border-slate-200/80 bg-[#F8FAFC] px-2.5 py-1.5 text-[11px] text-[#64748B]">
                    <div className="flex items-center justify-between gap-2">
                      <span>Plano Base ({calc.faixaLabel})</span>
                      <span className="font-mono-num font-medium text-[#0F172A]">
                        {calc.setupPlanoFinalCents === 0 && calc.setupIsento
                          ? "R$ 0,00 (Isento)"
                          : calc.resumoFormatado.setupPlanoFinal}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span>Módulo FRdoc Plus</span>
                      <span className="font-mono-num font-medium text-[#0F172A]">
                        {calc.resumoFormatado.frdocPlusSetup}
                      </span>
                    </div>
                  </div>
                )}

                {modalidade === "ANUAL" && calc.setupFinalCents === 0 && (
                  <p className="text-[11px] font-medium text-[#059669]">
                    Setup isento no Plano Anual (12 meses)
                    {calc.setupTabelaCents > 0 && (
                      <>
                        {" "}
                        · de{" "}
                        <span className="line-through">
                          {calc.resumoFormatado.setupTabela}
                        </span>
                      </>
                    )}
                  </p>
                )}

                {modalidade === "MENSAL" &&
                  condicaoAbertura &&
                  calc.setupFinalCents === 0 && (
                    <p className="text-[11px] font-medium text-[#059669]">
                      Abertura (Primeiras 5 Clínicas): setup zerado
                      {calc.setupTabelaCents > 0 && (
                        <>
                          {" "}
                          (de{" "}
                          <span className="line-through">
                            {calc.resumoFormatado.setupTabela}
                          </span>
                          )
                        </>
                      )}{" "}
                      em troca de depoimento e autorização de referência
                    </p>
                  )}

                {!calc.setupSobConsulta &&
                  calc.setupFinalCents > 0 &&
                  (modalidade === "MENSAL" && !condicaoAbertura ? (
                    <p className="text-[11px] text-[#64748B]">
                      Parcelável em até 3x de{" "}
                      <strong className="font-mono-num text-[#0F172A]">
                        {calc.resumoFormatado.setupParcela3x}
                      </strong>{" "}
                      · {formaPagamentoSetup}
                    </p>
                  ) : (
                    calc.frdocPlusEnabled &&
                    calc.frdocPlusSetupCents > 0 && (
                      <p className="text-[11px] text-[#059669]">
                        Plano Base isento · Setup referente ao Módulo FRdoc Plus
                      </p>
                    )
                  ))}
              </div>

              {/* Mensalidade / Anual */}
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-emerald-900">
                    {modalidade === "ANUAL"
                      ? "Plano Anual (12x)"
                      : calc.frdocPlusEnabled
                        ? "Mensalidade Consolidada"
                        : "Mensalidade (Cheia)"}
                  </span>
                  <span className="shrink-0 font-mono-num text-lg font-bold text-[#059669]">
                    {calc.resumoFormatado.mensalidadeFinal}
                    {!calc.mensalidadeSobConsulta && (
                      <span className="font-sans text-[11px] font-medium text-emerald-800">
                        /mês
                      </span>
                    )}
                  </span>
                </div>

                {calc.frdocPlusEnabled && (
                  <div className="mt-2 space-y-1 border-t border-emerald-200/70 pt-2 text-[11px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-emerald-900/80">
                        Plano Base ({calc.faixaLabel})
                      </span>
                      <span className="font-mono-num font-semibold text-emerald-950">
                        {calc.resumoFormatado.mensalidadePlanoFinal}
                        {!(calc.isEnterprise && calc.mensalidadePlanoFinalCents === 0) &&
                          "/mês"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-emerald-900/80">
                        Módulo FRdoc Plus
                      </span>
                      <span className="font-mono-num font-semibold text-emerald-950">
                        + {calc.resumoFormatado.frdocPlusMonthly}/mês
                      </span>
                    </div>
                  </div>
                )}

                {!calc.mensalidadeSobConsulta && (
                  <div className="mt-2 space-y-1 border-t border-emerald-200/70 pt-2 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-900/80">
                        {modalidade === "ANUAL"
                          ? "Total Anual (Setup isento)"
                          : "Equivalente no Anual (Setup R$ 0)"}
                      </span>
                      <span className="font-mono-num font-bold text-emerald-950">
                        {calc.resumoFormatado.valorAnualFinal}/ano
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-emerald-900/80">
                        Média por médico ativo
                      </span>
                      <span className="font-mono-num font-semibold text-emerald-950">
                        {calc.resumoFormatado.valorMedioPorMedico}/mês
                      </span>
                    </div>
                  </div>
                )}

                <p className="mt-1.5 text-[11px] text-emerald-900/75">
                  Vencimento todo dia {String(diaVencimento).padStart(2, "0")} ·
                  Sem taxas extras por paciente
                </p>
              </div>

              {/* Garantia Comercial 15 dias */}
              <div className="flex items-start gap-2 rounded-lg border border-indigo-200/80 bg-indigo-50/60 p-2.5 text-[11px] text-indigo-950">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
                <span>
                  <strong>Garantia de 15 dias:</strong> cancelamento com
                  reembolso integral caso a clínica não se adapte.
                </span>
              </div>

              {/* Escopo Incluso em Todos os Planos */}
              <div className="space-y-1.5 border-t border-[#E2E8F0] pt-3">
                <p className="text-[11px] font-semibold text-[#0F172A]">
                  Incluso em todos os planos:
                </p>
                <ul className="space-y-1 text-[11px] text-[#64748B]">
                  {ESCOPO_INCLUSO_TODOS_PLANOS.map((item) => (
                    <li key={item.titulo} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#059669]" />
                      <span>{item.titulo}</span>
                    </li>
                  ))}
                  {calc.frdocPlusEnabled && (
                    <li className="flex items-start gap-1.5 font-medium text-[#065F46]">
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[#059669]" />
                      <span>{FRDOC_PLUS_META.itemIncluso}</span>
                    </li>
                  )}
                </ul>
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
                  onClick={() => void handleSave("download")}
                  disabled={saving}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  {isEditing
                    ? "Salvar e Baixar PDF"
                    : "Gerar Proposta e Baixar PDF"}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSave("inline")}
                  disabled={saving}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
                >
                  <Printer className="h-3.5 w-3.5 text-[#64748B]" />
                  {isEditing
                    ? "Salvar e Visualizar / Imprimir"
                    : "Gerar e Visualizar / Imprimir"}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSave("none")}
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
