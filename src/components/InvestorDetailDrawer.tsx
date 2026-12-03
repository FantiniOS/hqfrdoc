"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ContributionStatus,
  DocumentCategory,
  ExpenseCategory,
  InvestorAgreementType,
} from "@prisma/client";
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Loader2,
  Paperclip,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import type { PreviewFileTarget } from "@/components/FilePreviewModal";
import { SlideOverDrawer } from "@/components/SlideOverDrawer";
import {
  dateToInputYMD,
  formatDateBR,
  getTodaySaoPaulo,
} from "@/lib/format";
import { INVESTOR_FILE_ACCEPT } from "@/lib/investor-files";
import {
  AGREEMENT_TYPE_META,
  AGREEMENT_TYPE_OPTIONS,
  CONTRIBUTION_STATUS_META,
  CONTRIBUTION_STATUS_OPTIONS,
  DOCUMENT_CATEGORY_META,
  DOCUMENT_CATEGORY_OPTIONS,
  EXPENSE_CATEGORY_META,
  EXPENSE_CATEGORY_OPTIONS,
  formatBRLDecimal,
  formatDateTimeBR,
} from "@/lib/investors";

type DrawerTab = "acordo" | "aportes" | "aplicacoes" | "repasses" | "documentos";

interface InvestorDetailResponse {
  investor: {
    id: string;
    nome: string;
    email: string;
    documento: string | null;
    telefone: string | null;
    ativo: boolean;
    exibirMetricasNegocio: boolean;
    ultimoAcessoEm: string | null;
    modalidadeAcordo: InvestorAgreementType;
    percentualParticipacao: number | null;
    percentualRevenueShare: number | null;
    taxaRetornoFixo: number | null;
    metaPaybackValor: number | null;
    dataInicioAcordo: string | null;
    resumoCondicoes: string | null;
    createdAt: string;
    updatedAt: string;
  };
  kpis: {
    totalAportado: number;
    totalPrevisto: number;
    totalAplicadoDireto: number;
    totalAplicadoVisivel: number;
    saldoPortalEstimado: number;
    totalRepassado: number;
    percentualPayback: number;
  };
  aportes: Array<{
    id: string;
    dataAporte: string;
    valor: number;
    descricao: string;
    status: ContributionStatus;
    temComprovante: boolean;
    comprovanteNome: string | null;
    comprovanteMime: string | null;
    comprovanteUrl: string | null;
  }>;
  aplicacoes: Array<{
    id: string;
    investorId: string | null;
    escopo: "INVESTIDOR" | "CAIXA_GERAL";
    visivelNoPortal: boolean;
    dataAplicacao: string;
    categoria: ExpenseCategory;
    descricao: string;
    fornecedor: string | null;
    valor: number;
    temComprovante: boolean;
    comprovanteNome: string | null;
    comprovanteMime: string | null;
    comprovanteUrl: string | null;
  }>;
  repasses: Array<{
    id: string;
    dataRepasse: string;
    valor: number;
    referencia: string;
    temComprovante: boolean;
    comprovanteNome: string | null;
    comprovanteMime: string | null;
    comprovanteUrl: string | null;
  }>;
  documentos: Array<{
    id: string;
    investorId: string | null;
    escopo: "INVESTIDOR" | "COMPARTILHADO";
    titulo: string;
    categoria: DocumentCategory;
    dataDocumento: string;
    arquivoNome: string;
    arquivoMime: string;
    arquivoUrl: string;
  }>;
}

export function InvestorDetailDrawer({
  investorId,
  onClose,
  onChanged,
  onPreviewFile,
}: {
  investorId: string | null;
  onClose: () => void;
  onChanged: () => void;
  onPreviewFile: (target: PreviewFileTarget) => void;
}) {
  const [activeTab, setActiveTab] = useState<DrawerTab>("acordo");
  const [detail, setDetail] = useState<InvestorDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Acordo e Acesso form
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [documento, setDocumento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [exibirMetricasNegocio, setExibirMetricasNegocio] = useState(false);
  const [modalidadeAcordo, setModalidadeAcordo] =
    useState<InvestorAgreementType>("MUTUO_CONVERSIVEL");
  const [percentualParticipacao, setPercentualParticipacao] = useState("");
  const [percentualRevenueShare, setPercentualRevenueShare] = useState("");
  const [taxaRetornoFixo, setTaxaRetornoFixo] = useState("");
  const [metaPaybackValor, setMetaPaybackValor] = useState("");
  const [dataInicioAcordo, setDataInicioAcordo] = useState("");
  const [resumoCondicoes, setResumoCondicoes] = useState("");
  const [savingAcordo, setSavingAcordo] = useState(false);

  // Redefinição de senha (exibição única)
  const [customPassword, setCustomPassword] = useState("");
  const [resettingPassword, setResettingPassword] = useState(false);
  const [oneTimePassword, setOneTimePassword] = useState<string | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);

  // Novo Aporte
  const [aporteData, setAporteData] = useState(() => getTodaySaoPaulo().ymd);
  const [aporteValor, setAporteValor] = useState("");
  const [aporteDescricao, setAporteDescricao] = useState("");
  const [aporteStatus, setAporteStatus] =
    useState<ContributionStatus>("CONFIRMADO");
  const [aporteFile, setAporteFile] = useState<File | null>(null);
  const [savingAporte, setSavingAporte] = useState(false);
  const aporteFileInputRef = useRef<HTMLInputElement | null>(null);

  // Nova Aplicação
  const [appData, setAppData] = useState(() => getTodaySaoPaulo().ymd);
  const [appCategoria, setAppCategoria] =
    useState<ExpenseCategory>("DESENVOLVIMENTO");
  const [appDescricao, setAppDescricao] = useState("");
  const [appFornecedor, setAppFornecedor] = useState("");
  const [appValor, setAppValor] = useState("");
  const [appEscopo, setAppEscopo] = useState<"INVESTIDOR" | "CAIXA_GERAL">(
    "INVESTIDOR"
  );
  const [appVisivel, setAppVisivel] = useState(true);
  const [appFile, setAppFile] = useState<File | null>(null);
  const [savingApp, setSavingApp] = useState(false);
  const appFileInputRef = useRef<HTMLInputElement | null>(null);

  // Novo Repasse
  const [repData, setRepData] = useState(() => getTodaySaoPaulo().ymd);
  const [repValor, setRepValor] = useState("");
  const [repReferencia, setRepReferencia] = useState("");
  const [repFile, setRepFile] = useState<File | null>(null);
  const [savingRep, setSavingRep] = useState(false);
  const repFileInputRef = useRef<HTMLInputElement | null>(null);

  // Novo Documento
  const [docTitulo, setDocTitulo] = useState("");
  const [docCategoria, setDocCategoria] =
    useState<DocumentCategory>("CONTRATO");
  const [docData, setDocData] = useState(() => getTodaySaoPaulo().ymd);
  const [docEscopo, setDocEscopo] = useState<"INVESTIDOR" | "COMPARTILHADO">(
    "INVESTIDOR"
  );
  const [docFile, setDocFile] = useState<File | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);

  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const hydrateAgreementForm = useCallback((inv: InvestorDetailResponse["investor"]) => {
    setNome(inv.nome);
    setEmail(inv.email);
    setDocumento(inv.documento ?? "");
    setTelefone(inv.telefone ?? "");
    setAtivo(inv.ativo);
    setExibirMetricasNegocio(inv.exibirMetricasNegocio);
    setModalidadeAcordo(inv.modalidadeAcordo);
    setPercentualParticipacao(
      inv.percentualParticipacao !== null
        ? String(inv.percentualParticipacao).replace(".", ",")
        : ""
    );
    setPercentualRevenueShare(
      inv.percentualRevenueShare !== null
        ? String(inv.percentualRevenueShare).replace(".", ",")
        : ""
    );
    setTaxaRetornoFixo(
      inv.taxaRetornoFixo !== null
        ? String(inv.taxaRetornoFixo).replace(".", ",")
        : ""
    );
    setMetaPaybackValor(
      inv.metaPaybackValor !== null
        ? inv.metaPaybackValor.toFixed(2).replace(".", ",")
        : ""
    );
    setDataInicioAcordo(dateToInputYMD(inv.dataInicioAcordo));
    setResumoCondicoes(inv.resumoCondicoes ?? "");
  }, []);

  const loadDetail = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/admin/investidores/${id}`, {
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error ?? "Erro ao carregar investidor.");
        }
        setDetail(data as InvestorDetailResponse);
        hydrateAgreementForm((data as InvestorDetailResponse).investor);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Falha ao carregar detalhes."
        );
      } finally {
        setLoading(false);
      }
    },
    [hydrateAgreementForm]
  );

  useEffect(() => {
    if (!investorId) {
      setDetail(null);
      setOneTimePassword(null);
      setFeedback(null);
      setError(null);
      setActiveTab("acordo");
      return;
    }
    setOneTimePassword(null);
    setCustomPassword("");
    setFeedback(null);
    void loadDetail(investorId);
  }, [investorId, loadDetail]);

  async function handleSaveAgreement(e: React.FormEvent) {
    e.preventDefault();
    if (!investorId) return;
    setSavingAcordo(true);
    setError(null);
    setFeedback(null);

    try {
      const res = await fetch(`/api/admin/investidores/${investorId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome,
          email,
          documento: documento || null,
          telefone: telefone || null,
          ativo,
          exibirMetricasNegocio,
          modalidadeAcordo,
          percentualParticipacao: percentualParticipacao || null,
          percentualRevenueShare: percentualRevenueShare || null,
          taxaRetornoFixo: taxaRetornoFixo || null,
          metaPaybackValor: metaPaybackValor || null,
          dataInicioAcordo: dataInicioAcordo || null,
          resumoCondicoes: resumoCondicoes || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao salvar alterações.");
        return;
      }
      setFeedback("Dados cadastrais, acordo e permissões atualizados com sucesso.");
      await loadDetail(investorId);
      onChanged();
    } catch {
      setError("Falha de conexão ao salvar alterações.");
    } finally {
      setSavingAcordo(false);
    }
  }

  async function handleResetPassword(mode: "auto" | "custom") {
    if (!investorId) return;
    if (mode === "custom" && customPassword.trim().length < 8) {
      setError("A nova senha deve ter pelo menos 8 caracteres.");
      return;
    }

    setResettingPassword(true);
    setError(null);
    setFeedback(null);
    setOneTimePassword(null);
    setCopiedCredentials(false);

    try {
      const payload =
        mode === "auto"
          ? { generatePassword: true }
          : { newPassword: customPassword.trim() };
      const res = await fetch(`/api/admin/investidores/${investorId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao redefinir senha.");
        return;
      }
      if (data.generatedPassword) {
        setOneTimePassword(data.generatedPassword);
      }
      setCustomPassword("");
      setFeedback(
        "Nova senha salva com hash seguro. Copie e envie ao investidor — ela será exibida apenas esta vez."
      );
    } catch {
      setError("Falha de comunicação ao redefinir senha.");
    } finally {
      setResettingPassword(false);
    }
  }

  async function handleCopyCredentials() {
    if (!oneTimePassword || !detail) return;
    const portalUrl = `${window.location.origin}/investidor/login`;
    const msg = `Acesso ao Portal do Investidor FRdoc (Somente Leitura)\nURL: ${portalUrl}\nE-mail: ${detail.investor.email}\nSenha: ${oneTimePassword}`;
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedCredentials(true);
      setTimeout(() => setCopiedCredentials(false), 2500);
    } catch {
      // fallback silencioso
    }
  }

  async function handleCreateAporte(e: React.FormEvent) {
    e.preventDefault();
    if (!investorId) return;
    setSavingAporte(true);
    setError(null);
    setFeedback(null);

    try {
      const fd = new FormData();
      fd.set("dataAporte", aporteData);
      fd.set("valor", aporteValor);
      fd.set("descricao", aporteDescricao);
      fd.set("status", aporteStatus);
      if (aporteFile) fd.set("comprovante", aporteFile);

      const res = await fetch(`/api/admin/investidores/${investorId}/aportes`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao registrar aporte.");
        return;
      }
      setAporteValor("");
      setAporteDescricao("");
      setAporteStatus("CONFIRMADO");
      setAporteFile(null);
      if (aporteFileInputRef.current) aporteFileInputRef.current.value = "";
      setFeedback("Aporte registrado com sucesso.");
      await loadDetail(investorId);
      onChanged();
    } catch {
      setError("Falha ao enviar aporte.");
    } finally {
      setSavingAporte(false);
    }
  }

  async function handleToggleAporteStatus(
    aporteId: string,
    currentStatus: ContributionStatus
  ) {
    if (!investorId) return;
    setBusyActionId(aporteId);
    setError(null);
    try {
      const nextStatus: ContributionStatus =
        currentStatus === "CONFIRMADO" ? "PREVISTO" : "CONFIRMADO";
      const res = await fetch(`/api/admin/investidores/aportes/${aporteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao alterar status do aporte.");
        return;
      }
      await loadDetail(investorId);
      onChanged();
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleDeleteAporte(aporteId: string) {
    if (!investorId) return;
    if (!window.confirm("Deseja realmente excluir este aporte?")) return;
    setBusyActionId(aporteId);
    setError(null);
    try {
      const res = await fetch(`/api/admin/investidores/aportes/${aporteId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao excluir aporte.");
        return;
      }
      setFeedback("Aporte removido.");
      await loadDetail(investorId);
      onChanged();
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleCreateAplicacao(e: React.FormEvent) {
    e.preventDefault();
    if (!investorId) return;
    setSavingApp(true);
    setError(null);
    setFeedback(null);

    try {
      const fd = new FormData();
      fd.set("investorId", appEscopo === "INVESTIDOR" ? investorId : "");
      fd.set("visivelNoPortal", appVisivel ? "true" : "false");
      fd.set("dataAplicacao", appData);
      fd.set("categoria", appCategoria);
      fd.set("descricao", appDescricao);
      fd.set("fornecedor", appFornecedor);
      fd.set("valor", appValor);
      if (appFile) fd.set("comprovante", appFile);

      const res = await fetch("/api/admin/investidores/aplicacoes", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao registrar aplicação.");
        return;
      }
      setAppDescricao("");
      setAppFornecedor("");
      setAppValor("");
      setAppFile(null);
      if (appFileInputRef.current) appFileInputRef.current.value = "";
      setFeedback("Aplicação de capital registrada com sucesso.");
      await loadDetail(investorId);
      onChanged();
    } catch {
      setError("Falha ao registrar aplicação.");
    } finally {
      setSavingApp(false);
    }
  }

  async function handleToggleAppVisible(
    aplicacaoId: string,
    currentVisible: boolean
  ) {
    if (!investorId) return;
    setBusyActionId(aplicacaoId);
    try {
      const res = await fetch(
        `/api/admin/investidores/aplicacoes/${aplicacaoId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visivelNoPortal: !currentVisible }),
        }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao alterar visibilidade.");
        return;
      }
      await loadDetail(investorId);
      onChanged();
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleDeleteAplicacao(aplicacaoId: string) {
    if (!investorId) return;
    if (!window.confirm("Deseja realmente excluir esta aplicação?")) return;
    setBusyActionId(aplicacaoId);
    try {
      const res = await fetch(
        `/api/admin/investidores/aplicacoes/${aplicacaoId}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao excluir aplicação.");
        return;
      }
      setFeedback("Aplicação removida.");
      await loadDetail(investorId);
      onChanged();
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleCreateRepasse(e: React.FormEvent) {
    e.preventDefault();
    if (!investorId) return;
    setSavingRep(true);
    setError(null);
    setFeedback(null);

    try {
      const fd = new FormData();
      fd.set("dataRepasse", repData);
      fd.set("valor", repValor);
      fd.set("referencia", repReferencia);
      if (repFile) fd.set("comprovante", repFile);

      const res = await fetch(`/api/admin/investidores/${investorId}/repasses`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao registrar repasse.");
        return;
      }
      setRepValor("");
      setRepReferencia("");
      setRepFile(null);
      if (repFileInputRef.current) repFileInputRef.current.value = "";
      setFeedback("Repasse / payback registrado com sucesso.");
      await loadDetail(investorId);
      onChanged();
    } catch {
      setError("Falha ao registrar repasse.");
    } finally {
      setSavingRep(false);
    }
  }

  async function handleDeleteRepasse(repasseId: string) {
    if (!investorId) return;
    if (!window.confirm("Deseja realmente excluir este repasse?")) return;
    setBusyActionId(repasseId);
    try {
      const res = await fetch(
        `/api/admin/investidores/repasses/${repasseId}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao excluir repasse.");
        return;
      }
      setFeedback("Repasse removido.");
      await loadDetail(investorId);
      onChanged();
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleCreateDocumento(e: React.FormEvent) {
    e.preventDefault();
    if (!investorId) return;
    if (!docFile) {
      setError("Selecione o arquivo (PDF, PNG, JPEG ou WebP, máx. 5 MB).");
      return;
    }

    setSavingDoc(true);
    setError(null);
    setFeedback(null);

    try {
      const fd = new FormData();
      fd.set("investorId", docEscopo === "INVESTIDOR" ? investorId : "");
      fd.set("titulo", docTitulo);
      fd.set("categoria", docCategoria);
      fd.set("dataDocumento", docData);
      fd.set("arquivo", docFile);

      const res = await fetch("/api/admin/investidores/documentos", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao enviar documento.");
        return;
      }
      setDocTitulo("");
      setDocFile(null);
      if (docFileInputRef.current) docFileInputRef.current.value = "";
      setFeedback("Documento salvo no cofre com sucesso.");
      await loadDetail(investorId);
      onChanged();
    } catch {
      setError("Falha ao enviar documento.");
    } finally {
      setSavingDoc(false);
    }
  }

  async function handleDeleteDocumento(documentoId: string) {
    if (!investorId) return;
    if (!window.confirm("Deseja realmente excluir este documento?")) return;
    setBusyActionId(documentoId);
    try {
      const res = await fetch(
        `/api/admin/investidores/documentos/${documentoId}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Erro ao excluir documento.");
        return;
      }
      setFeedback("Documento removido.");
      await loadDetail(investorId);
      onChanged();
    } finally {
      setBusyActionId(null);
    }
  }

  const tabs: Array<{ key: DrawerTab; label: string; count?: number }> = [
    { key: "acordo", label: "Acordo e Acesso" },
    { key: "aportes", label: "Aportes", count: detail?.aportes.length },
    {
      key: "aplicacoes",
      label: "Aplicações",
      count: detail?.aplicacoes.length,
    },
    { key: "repasses", label: "Repasses", count: detail?.repasses.length },
    {
      key: "documentos",
      label: "Documentos",
      count: detail?.documentos.length,
    },
  ];

  return (
    <SlideOverDrawer
      open={Boolean(investorId)}
      title={detail ? detail.investor.nome : "Detalhes do Investidor"}
      subtitle={
        detail
          ? `${detail.investor.email} · ${AGREEMENT_TYPE_META[detail.investor.modalidadeAcordo].label} · Último acesso: ${formatDateTimeBR(detail.investor.ultimoAcessoEm)}`
          : "Carregando informações do investidor..."
      }
      widthClass="max-w-3xl"
      onClose={onClose}
    >
      {loading && !detail ? (
        <div className="flex items-center justify-center py-20 text-xs text-[#64748B]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#059669]" />
          Carregando dados do investidor...
        </div>
      ) : !detail ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
          {error ?? "Não foi possível carregar este investidor."}
        </div>
      ) : (
        <div className="space-y-5">
          {/* Resumo rápido do investidor */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
              <p className="text-[11px] text-[#64748B]">Aportado</p>
              <p className="mt-0.5 font-mono-num text-sm font-semibold text-[#0F172A]">
                {formatBRLDecimal(detail.kpis.totalAportado)}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
              <p className="text-[11px] text-[#64748B]">Aplicado (Portal)</p>
              <p className="mt-0.5 font-mono-num text-sm font-semibold text-[#0F172A]">
                {formatBRLDecimal(detail.kpis.totalAplicadoVisivel)}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
              <p className="text-[11px] text-[#64748B]">Saldo Portal</p>
              <p
                className={`mt-0.5 font-mono-num text-sm font-semibold ${
                  detail.kpis.saldoPortalEstimado >= 0
                    ? "text-[#059669]"
                    : "text-rose-700"
                }`}
              >
                {formatBRLDecimal(detail.kpis.saldoPortalEstimado)}
              </p>
            </div>
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2.5">
              <p className="text-[11px] text-[#64748B]">Payback</p>
              <p className="mt-0.5 font-mono-num text-sm font-semibold text-[#059669]">
                {formatBRLDecimal(detail.kpis.totalRepassado)}{" "}
                <span className="text-[11px] font-medium text-[#64748B]">
                  ({detail.kpis.percentualPayback.toFixed(1).replace(".", ",")}%)
                </span>
              </p>
            </div>
          </div>

          {/* Abas */}
          <div className="flex flex-wrap gap-1 border-b border-[#E2E8F0] pb-2">
            {tabs.map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.key);
                    setError(null);
                    setFeedback(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-[#0F172A] text-white"
                      : "text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === "number" && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-[#64748B]"
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          {feedback && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#059669]" />
              <span>{feedback}</span>
            </div>
          )}

          {/* ABA 1: ACORDO E ACESSO */}
          {activeTab === "acordo" && (
            <div className="space-y-6">
              <form onSubmit={handleSaveAgreement} className="space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      Nome Completo / Razão Social *
                    </label>
                    <input
                      type="text"
                      required
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      E-mail de Login *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      CPF / CNPJ (opcional)
                    </label>
                    <input
                      type="text"
                      value={documento}
                      onChange={(e) => setDocumento(e.target.value)}
                      placeholder="000.000.000-00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      Telefone / WhatsApp (opcional)
                    </label>
                    <input
                      type="text"
                      value={telefone}
                      onChange={(e) => setTelefone(e.target.value)}
                      placeholder="(31) 99999-9999"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                {/* Bloco Acordo Contratual */}
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Acordo Contratual (Editável)
                  </h3>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                        Modalidade do Acordo *
                      </label>
                      <select
                        value={modalidadeAcordo}
                        onChange={(e) =>
                          setModalidadeAcordo(
                            e.target.value as InvestorAgreementType
                          )
                        }
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                      >
                        {AGREEMENT_TYPE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {AGREEMENT_TYPE_META[opt].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                        Data de Início do Acordo
                      </label>
                      <input
                        type="date"
                        value={dataInicioAcordo}
                        onChange={(e) => setDataInicioAcordo(e.target.value)}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                        % Participação Societária
                      </label>
                      <input
                        type="text"
                        value={percentualParticipacao}
                        onChange={(e) =>
                          setPercentualParticipacao(e.target.value)
                        }
                        placeholder="Ex.: 5,00"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                        % Revenue Share
                      </label>
                      <input
                        type="text"
                        value={percentualRevenueShare}
                        onChange={(e) =>
                          setPercentualRevenueShare(e.target.value)
                        }
                        placeholder="Ex.: 10,00"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                        Taxa de Retorno Fixo (%)
                      </label>
                      <input
                        type="text"
                        value={taxaRetornoFixo}
                        onChange={(e) => setTaxaRetornoFixo(e.target.value)}
                        placeholder="Ex.: 15,00"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                        Meta de Payback / Retorno (R$)
                      </label>
                      <input
                        type="text"
                        value={metaPaybackValor}
                        onChange={(e) => setMetaPaybackValor(e.target.value)}
                        placeholder="Ex.: 150.000,00"
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                      Resumo das Condições Contratuais (exibido no Portal)
                    </label>
                    <textarea
                      rows={3}
                      value={resumoCondicoes}
                      onChange={(e) => setResumoCondicoes(e.target.value)}
                      placeholder="Descreva regras de amortização, carência, gatilho de conversão, periodicidade de repasses..."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                {/* Controles de Acesso e Visibilidade */}
                <div className="space-y-2.5 rounded-xl border border-[#E2E8F0] bg-white p-4">
                  <label className="flex cursor-pointer items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#0F172A]">
                        Acesso Ativo ao Portal do Investidor
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        Quando desativado, o login e qualquer sessão ativa deste
                        investidor são bloqueados imediatamente.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={ativo}
                      onChange={(e) => setAtivo(e.target.checked)}
                      className="mt-1 h-4 w-4 accent-[#059669]"
                    />
                  </label>

                  <div className="border-t border-[#E2E8F0] pt-2.5">
                    <label className="flex cursor-pointer items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[#0F172A]">
                          Exibir Clínicas Ativas e MRR no Portal
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          Libera somente indicadores agregados (total de clínicas
                          ativas e MRR). Nunca expõe nomes de clínicas, dados de
                          pacientes ou detalhes técnicos.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={exibirMetricasNegocio}
                        onChange={(e) =>
                          setExibirMetricasNegocio(e.target.checked)
                        }
                        className="mt-1 h-4 w-4 accent-[#059669]"
                      />
                    </label>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingAcordo}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingAcordo && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Salvar Acordo e Permissões
                  </button>
                </div>
              </form>

              {/* Bloco de Redefinição de Senha */}
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-[#059669]" />
                  <h3 className="text-xs font-semibold text-[#0F172A]">
                    Definir ou Redefinir Senha de Acesso
                  </h3>
                </div>
                <p className="text-[11px] text-[#64748B]">
                  A senha é armazenada exclusivamente com hash criptográfico
                  forte (scrypt). Ao gerar ou definir uma nova senha, ela será
                  exibida apenas uma vez para envio seguro ao investidor.
                </p>

                {oneTimePassword && (
                  <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                        <ShieldCheck className="h-4 w-4 text-[#059669]" />
                        Senha gerada (exibição única)
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCredentials()}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        {copiedCredentials ? (
                          <>
                            <Check className="h-3 w-3" />
                            Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copiar credenciais
                          </>
                        )}
                      </button>
                    </div>
                    <div className="rounded border border-emerald-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-[#0F172A] select-all">
                      {oneTimePassword}
                    </div>
                    <p className="text-[11px] text-emerald-800">
                      Portal: <span className="font-mono">/investidor/login</span>{" "}
                      · E-mail: <span className="font-mono">{detail.investor.email}</span>
                    </p>
                  </div>
                )}

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={customPassword}
                    onChange={(e) => setCustomPassword(e.target.value)}
                    placeholder="Opcional: digite uma senha personalizada (mín. 8 chars)"
                    className="flex-1 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleResetPassword("custom")}
                    disabled={resettingPassword || customPassword.trim().length < 8}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    Salvar Digitada
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleResetPassword("auto")}
                    disabled={resettingPassword}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                  >
                    {resettingPassword ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Gerar Nova Senha Forte
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ABA 2: APORTES */}
          {activeTab === "aportes" && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateAporte}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
              >
                <h3 className="text-xs font-semibold text-[#0F172A]">
                  Registrar Novo Aporte
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Data do Aporte *
                    </label>
                    <input
                      type="date"
                      required
                      value={aporteData}
                      onChange={(e) => setAporteData(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Valor (R$) *
                    </label>
                    <input
                      type="text"
                      required
                      value={aporteValor}
                      onChange={(e) => setAporteValor(e.target.value)}
                      placeholder="Ex.: 25.000,00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Status *
                    </label>
                    <select
                      value={aporteStatus}
                      onChange={(e) =>
                        setAporteStatus(e.target.value as ContributionStatus)
                      }
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    >
                      {CONTRIBUTION_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {CONTRIBUTION_STATUS_META[st].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Descrição *
                    </label>
                    <input
                      type="text"
                      required
                      value={aporteDescricao}
                      onChange={(e) => setAporteDescricao(e.target.value)}
                      placeholder="Ex.: 1ª Tranche — Mútuo Conversível"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Comprovante (PDF/Imagem, máx. 5 MB)
                    </label>
                    <input
                      ref={aporteFileInputRef}
                      type="file"
                      accept={INVESTOR_FILE_ACCEPT}
                      onChange={(e) =>
                        setAporteFile(e.target.files?.[0] ?? null)
                      }
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs text-[#64748B] file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[#0F172A]"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingAporte}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingAporte ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Adicionar Aporte
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {detail.aportes.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#E2E8F0] py-10 text-center text-xs text-[#64748B]">
                    Nenhum aporte registrado para este investidor.
                  </p>
                ) : (
                  detail.aportes.map((a) => (
                    <div
                      key={a.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-num text-xs text-[#64748B]">
                            {formatDateBR(a.dataAporte)}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${CONTRIBUTION_STATUS_META[a.status].badgeClass}`}
                          >
                            {CONTRIBUTION_STATUS_META[a.status].label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs font-medium text-[#0F172A]">
                          {a.descricao}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-sm font-semibold text-[#0F172A]">
                          {formatBRLDecimal(a.valor)}
                        </span>

                        {a.temComprovante && a.comprovanteUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewFile({
                                url: a.comprovanteUrl!,
                                title: `Comprovante — ${a.descricao}`,
                                filename: a.comprovanteNome ?? "comprovante",
                                mime: a.comprovanteMime ?? "application/pdf",
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <Paperclip className="h-3 w-3 text-[#059669]" />
                            Ver
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleAporteStatus(a.id, a.status)
                          }
                          disabled={busyActionId === a.id}
                          title="Alternar entre Confirmado e Previsto"
                          className="rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
                        >
                          {a.status === "CONFIRMADO"
                            ? "Marcar Previsto"
                            : "Confirmar"}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteAporte(a.id)}
                          disabled={busyActionId === a.id}
                          aria-label="Excluir aporte"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ABA 3: APLICAÇÕES (USO DO CAPITAL) */}
          {activeTab === "aplicacoes" && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateAplicacao}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
              >
                <h3 className="text-xs font-semibold text-[#0F172A]">
                  Registrar Aplicação / Uso do Capital
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Data *
                    </label>
                    <input
                      type="date"
                      required
                      value={appData}
                      onChange={(e) => setAppData(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Categoria *
                    </label>
                    <select
                      value={appCategoria}
                      onChange={(e) =>
                        setAppCategoria(e.target.value as ExpenseCategory)
                      }
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    >
                      {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          {EXPENSE_CATEGORY_META[cat].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Valor (R$) *
                    </label>
                    <input
                      type="text"
                      required
                      value={appValor}
                      onChange={(e) => setAppValor(e.target.value)}
                      placeholder="Ex.: 1.450,00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Descrição *
                    </label>
                    <input
                      type="text"
                      required
                      value={appDescricao}
                      onChange={(e) => setAppDescricao(e.target.value)}
                      placeholder="Ex.: Registro de marca INPI / Servidor dedicado"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Fornecedor (opcional)
                    </label>
                    <input
                      type="text"
                      value={appFornecedor}
                      onChange={(e) => setAppFornecedor(e.target.value)}
                      placeholder="Ex.: Oracle Cloud / INPI / Escritório Jurídico"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Vínculo do Capital
                    </label>
                    <select
                      value={appEscopo}
                      onChange={(e) =>
                        setAppEscopo(
                          e.target.value as "INVESTIDOR" | "CAIXA_GERAL"
                        )
                      }
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    >
                      <option value="INVESTIDOR">
                        Vinculado a {detail.investor.nome}
                      </option>
                      <option value="CAIXA_GERAL">
                        Caixa Geral FRdoc (visível aos investidores)
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Nota Fiscal / Comprovante (PDF/Imagem, máx. 5 MB)
                    </label>
                    <input
                      ref={appFileInputRef}
                      type="file"
                      accept={INVESTOR_FILE_ACCEPT}
                      onChange={(e) => setAppFile(e.target.files?.[0] ?? null)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs text-[#64748B] file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[#0F172A]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#0F172A]">
                    <input
                      type="checkbox"
                      checked={appVisivel}
                      onChange={(e) => setAppVisivel(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#059669]"
                    />
                    Exibir no Portal do Investidor
                  </label>

                  <button
                    type="submit"
                    disabled={savingApp}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingApp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Registrar Aplicação
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {detail.aplicacoes.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#E2E8F0] py-10 text-center text-xs text-[#64748B]">
                    Nenhuma aplicação de capital registrada para este investidor
                    ou no caixa geral.
                  </p>
                ) : (
                  detail.aplicacoes.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num text-xs text-[#64748B]">
                            {formatDateBR(item.dataAplicacao)}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${EXPENSE_CATEGORY_META[item.categoria].badgeClass}`}
                          >
                            {EXPENSE_CATEGORY_META[item.categoria].label}
                          </span>
                          <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-[#64748B]">
                            {item.escopo === "INVESTIDOR"
                              ? "Alocado ao Investidor"
                              : "Caixa Geral"}
                          </span>
                          {!item.visivelNoPortal && (
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                              Oculto no Portal
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs font-medium text-[#0F172A]">
                          {item.descricao}
                        </p>
                        {item.fornecedor && (
                          <p className="text-[11px] text-[#64748B]">
                            Fornecedor: {item.fornecedor}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-sm font-semibold text-[#0F172A]">
                          {formatBRLDecimal(item.valor)}
                        </span>

                        {item.temComprovante && item.comprovanteUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewFile({
                                url: item.comprovanteUrl!,
                                title: `Comprovante — ${item.descricao}`,
                                filename:
                                  item.comprovanteNome ?? "comprovante",
                                mime:
                                  item.comprovanteMime ?? "application/pdf",
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <Paperclip className="h-3 w-3 text-[#059669]" />
                            NF/Comp.
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleAppVisible(
                              item.id,
                              item.visivelNoPortal
                            )
                          }
                          disabled={busyActionId === item.id}
                          title={
                            item.visivelNoPortal
                              ? "Ocultar no Portal"
                              : "Tornar visível no Portal"
                          }
                          className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
                        >
                          {item.visivelNoPortal ? (
                            <Eye className="h-3.5 w-3.5 text-[#059669]" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDeleteAplicacao(item.id)}
                          disabled={busyActionId === item.id}
                          aria-label="Excluir aplicação"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ABA 4: REPASSES / PAYBACK */}
          {activeTab === "repasses" && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateRepasse}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
              >
                <h3 className="text-xs font-semibold text-[#0F172A]">
                  Registrar Repasse / Amortização (Payback)
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Data do Repasse *
                    </label>
                    <input
                      type="date"
                      required
                      value={repData}
                      onChange={(e) => setRepData(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Valor (R$) *
                    </label>
                    <input
                      type="text"
                      required
                      value={repValor}
                      onChange={(e) => setRepValor(e.target.value)}
                      placeholder="Ex.: 3.200,00"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Referência *
                    </label>
                    <input
                      type="text"
                      required
                      value={repReferencia}
                      onChange={(e) => setRepReferencia(e.target.value)}
                      placeholder="Ex.: Repasse Q1 / Amortização"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex-1">
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Comprovante de Transferência (PDF/Imagem, máx. 5 MB)
                    </label>
                    <input
                      ref={repFileInputRef}
                      type="file"
                      accept={INVESTOR_FILE_ACCEPT}
                      onChange={(e) => setRepFile(e.target.files?.[0] ?? null)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs text-[#64748B] file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[#0F172A]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingRep}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingRep ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Registrar Repasse
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {detail.repasses.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#E2E8F0] py-10 text-center text-xs text-[#64748B]">
                    Nenhum repasse registrado ainda.
                  </p>
                ) : (
                  detail.repasses.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-mono-num text-xs text-[#64748B]">
                          {formatDateBR(r.dataRepasse)}
                        </span>
                        <p className="mt-0.5 text-xs font-medium text-[#0F172A]">
                          {r.referencia}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-sm font-semibold text-[#059669]">
                          {formatBRLDecimal(r.valor)}
                        </span>

                        {r.temComprovante && r.comprovanteUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewFile({
                                url: r.comprovanteUrl!,
                                title: `Repasse — ${r.referencia}`,
                                filename: r.comprovanteNome ?? "comprovante",
                                mime: r.comprovanteMime ?? "application/pdf",
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                          >
                            <Paperclip className="h-3 w-3 text-[#059669]" />
                            Ver
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleDeleteRepasse(r.id)}
                          disabled={busyActionId === r.id}
                          aria-label="Excluir repasse"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ABA 5: DOCUMENTOS */}
          {activeTab === "documentos" && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateDocumento}
                className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3"
              >
                <h3 className="text-xs font-semibold text-[#0F172A]">
                  Enviar Documento para o Cofre
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Título do Documento *
                    </label>
                    <input
                      type="text"
                      required
                      value={docTitulo}
                      onChange={(e) => setDocTitulo(e.target.value)}
                      placeholder="Ex.: Contrato de Mútuo Conversível Assinado"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Categoria *
                    </label>
                    <select
                      value={docCategoria}
                      onChange={(e) =>
                        setDocCategoria(e.target.value as DocumentCategory)
                      }
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    >
                      {DOCUMENT_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          {DOCUMENT_CATEGORY_META[cat].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Data do Documento *
                    </label>
                    <input
                      type="date"
                      required
                      value={docData}
                      onChange={(e) => setDocData(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Escopo
                    </label>
                    <select
                      value={docEscopo}
                      onChange={(e) =>
                        setDocEscopo(
                          e.target.value as "INVESTIDOR" | "COMPARTILHADO"
                        )
                      }
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    >
                      <option value="INVESTIDOR">
                        Exclusivo de {detail.investor.nome}
                      </option>
                      <option value="COMPARTILHADO">
                        Institucional (todos os investidores)
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                      Arquivo * (PDF/Imagem, máx. 5 MB)
                    </label>
                    <input
                      ref={docFileInputRef}
                      type="file"
                      required
                      accept={INVESTOR_FILE_ACCEPT}
                      onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2 py-1 text-xs text-[#64748B] file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[#0F172A]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingDoc}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {savingDoc ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Enviar Documento
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {detail.documentos.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#E2E8F0] py-10 text-center text-xs text-[#64748B]">
                    Nenhum documento cadastrado para este investidor.
                  </p>
                ) : (
                  detail.documentos.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${DOCUMENT_CATEGORY_META[doc.categoria].badgeClass}`}
                          >
                            {DOCUMENT_CATEGORY_META[doc.categoria].label}
                          </span>
                          <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-[#64748B]">
                            {doc.escopo === "INVESTIDOR"
                              ? "Individual"
                              : "Compartilhado"}
                          </span>
                          <span className="font-mono-num text-[11px] text-[#64748B]">
                            {formatDateBR(doc.dataDocumento)}
                          </span>
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-[#0F172A]">
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                          <span className="truncate">{doc.titulo}</span>
                        </p>
                        <p className="truncate text-[11px] text-[#64748B]">
                          {doc.arquivoNome}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewFile({
                              url: doc.arquivoUrl,
                              title: doc.titulo,
                              filename: doc.arquivoNome,
                              mime: doc.arquivoMime,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                        >
                          <Eye className="h-3 w-3 text-[#059669]" />
                          Ver
                        </button>
                        <a
                          href={`${doc.arquivoUrl}?download=1`}
                          download={doc.arquivoNome}
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                        >
                          <Download className="h-3 w-3 text-[#64748B]" />
                          Baixar
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleDeleteDocumento(doc.id)}
                          disabled={busyActionId === doc.id}
                          aria-label="Excluir documento"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </SlideOverDrawer>
  );
}
