"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  DocumentCategory,
  ExpenseCategory,
  InvestorAgreementType,
  MilestoneCategory,
  MilestoneStatus,
} from "@prisma/client";
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Link2,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import {
  FilePreviewModal,
  type PreviewFileTarget,
} from "@/components/FilePreviewModal";
import { InvestorDetailDrawer } from "@/components/InvestorDetailDrawer";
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
  DOCUMENT_CATEGORY_META,
  DOCUMENT_CATEGORY_OPTIONS,
  EXPENSE_CATEGORY_META,
  EXPENSE_CATEGORY_OPTIONS,
  MILESTONE_CATEGORY_META,
  MILESTONE_CATEGORY_OPTIONS,
  MILESTONE_STATUS_META,
  MILESTONE_STATUS_OPTIONS,
  formatBRLDecimal,
  formatDateTimeBR,
} from "@/lib/investors";

type AdminSectionTab =
  | "investidores"
  | "aplicacoes"
  | "documentos"
  | "marcos";

interface SummaryData {
  totalCaptado: number;
  totalPrevisto: number;
  totalAplicado: number;
  generalExpensesTotal: number;
  saldoEmCaixa: number;
  totalRepassado: number;
  totalInvestidores: number;
  investidoresAtivos: number;
  generalExpensesCount: number;
  sharedDocsCount: number;
  milestonesCount: number;
}

interface InvestorRow {
  id: string;
  nome: string;
  email: string;
  documento: string | null;
  telefone: string | null;
  ativo: boolean;
  exibirMetricasNegocio: boolean;
  ultimoAcessoEm: string | null;
  modalidadeAcordo: InvestorAgreementType;
  totalAportado: number;
  totalPrevisto: number;
  totalAplicadoDireto: number;
  totalRepassado: number;
  counts: {
    aportes: number;
    aplicacoes: number;
    repasses: number;
    documentos: number;
  };
}

interface AdminExpenseRow {
  id: string;
  investorId: string | null;
  investorNome: string | null;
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
}

interface AdminDocumentRow {
  id: string;
  investorId: string | null;
  investorNome: string | null;
  escopo: "INVESTIDOR" | "COMPARTILHADO";
  titulo: string;
  categoria: DocumentCategory;
  dataDocumento: string;
  arquivoNome: string;
  arquivoMime: string;
  arquivoUrl: string;
}

interface MilestoneRow {
  id: string;
  dataMarco: string;
  titulo: string;
  descricao: string;
  categoria: MilestoneCategory;
  status: MilestoneStatus;
  visivelNoPortal: boolean;
  createdAt: string;
}

export function InvestorsAdminClient() {
  const [section, setSection] = useState<AdminSectionTab>("investidores");
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [investors, setInvestors] = useState<InvestorRow[]>([]);
  const [expenses, setExpenses] = useState<AdminExpenseRow[]>([]);
  const [documents, setDocuments] = useState<AdminDocumentRow[]>([]);
  const [milestones, setMilestones] = useState<MilestoneRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  // Detalhe de investidor e preview de arquivos
  const [selectedInvestorId, setSelectedInvestorId] = useState<string | null>(
    null
  );
  const [previewTarget, setPreviewTarget] = useState<PreviewFileTarget | null>(
    null
  );

  // Drawer Novo Investidor
  const [createOpen, setCreateOpen] = useState(false);
  const [newNome, setNewNome] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newDocumento, setNewDocumento] = useState("");
  const [newTelefone, setNewTelefone] = useState("");
  const [newModalidade, setNewModalidade] =
    useState<InvestorAgreementType>("MUTUO_CONVERSIVEL");
  const [newParticipacao, setNewParticipacao] = useState("");
  const [newRevenueShare, setNewRevenueShare] = useState("");
  const [newTaxaFixa, setNewTaxaFixa] = useState("");
  const [newMetaPayback, setNewMetaPayback] = useState("");
  const [newDataInicio, setNewDataInicio] = useState(
    () => getTodaySaoPaulo().ymd
  );
  const [newResumo, setNewResumo] = useState("");
  const [newExibirMetricas, setNewExibirMetricas] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Modal de exibição única da senha criada
  const [createdCreds, setCreatedCreds] = useState<{
    nome: string;
    email: string;
    password: string;
  } | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Form rápido de Aplicação (Caixa Geral ou Investidor)
  const [expInvestorId, setExpInvestorId] = useState("");
  const [expData, setExpData] = useState(() => getTodaySaoPaulo().ymd);
  const [expCategoria, setExpCategoria] =
    useState<ExpenseCategory>("INFRAESTRUTURA");
  const [expDescricao, setExpDescricao] = useState("");
  const [expFornecedor, setExpFornecedor] = useState("");
  const [expValor, setExpValor] = useState("");
  const [expVisivel, setExpVisivel] = useState(true);
  const [expFile, setExpFile] = useState<File | null>(null);
  const [savingExp, setSavingExp] = useState(false);
  const [expScopeFilter, setExpScopeFilter] = useState<
    "ALL" | "CAIXA_GERAL" | "INVESTIDOR"
  >("ALL");
  const expFileRef = useRef<HTMLInputElement | null>(null);

  // Form rápido de Documento Compartilhado / Individual
  const [docInvestorId, setDocInvestorId] = useState("");
  const [docTitulo, setDocTitulo] = useState("");
  const [docCategoria, setDocCategoria] =
    useState<DocumentCategory>("RELATORIO");
  const [docData, setDocData] = useState(() => getTodaySaoPaulo().ymd);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [savingDoc, setSavingDoc] = useState(false);
  const docFileRef = useRef<HTMLInputElement | null>(null);

  // Form / Edição de Marcos Operacionais
  const [editingMilestoneId, setEditingMilestoneId] = useState<string | null>(
    null
  );
  const [msData, setMsData] = useState(() => getTodaySaoPaulo().ymd);
  const [msTitulo, setMsTitulo] = useState("");
  const [msDescricao, setMsDescricao] = useState("");
  const [msCategoria, setMsCategoria] = useState<MilestoneCategory>("PRODUTO");
  const [msStatus, setMsStatus] = useState<MilestoneStatus>("CONCLUIDO");
  const [msVisivel, setMsVisivel] = useState(true);
  const [savingMs, setSavingMs] = useState(false);

  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invRes, expRes, docRes, msRes] = await Promise.all([
        fetch("/api/admin/investidores", { cache: "no-store" }),
        fetch("/api/admin/investidores/aplicacoes", { cache: "no-store" }),
        fetch("/api/admin/investidores/documentos", { cache: "no-store" }),
        fetch("/api/admin/investidores/marcos", { cache: "no-store" }),
      ]);

      const [invData, expDataJson, docDataJson, msDataJson] = await Promise.all(
        [
          invRes.json().catch(() => ({})),
          expRes.json().catch(() => ({})),
          docRes.json().catch(() => ({})),
          msRes.json().catch(() => ({})),
        ]
      );

      if (!invRes.ok) {
        throw new Error(
          invData.error ?? "Erro ao carregar módulo de investidores."
        );
      }

      setSummary(invData.summary ?? null);
      setInvestors(invData.investors ?? []);
      setExpenses(expDataJson.aplicacoes ?? []);
      setDocuments(docDataJson.documentos ?? []);
      setMilestones(msDataJson.marcos ?? []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao carregar dados de investidores."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredInvestors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return investors;
    return investors.filter(
      (i) =>
        i.nome.toLowerCase().includes(q) ||
        i.email.toLowerCase().includes(q) ||
        (i.documento ?? "").toLowerCase().includes(q)
    );
  }, [investors, search]);

  const filteredExpenses = useMemo(() => {
    if (expScopeFilter === "ALL") return expenses;
    return expenses.filter((e) => e.escopo === expScopeFilter);
  }, [expenses, expScopeFilter]);

  function openCreateDrawer() {
    setNewNome("");
    setNewEmail("");
    setNewDocumento("");
    setNewTelefone("");
    setNewModalidade("MUTUO_CONVERSIVEL");
    setNewParticipacao("");
    setNewRevenueShare("");
    setNewTaxaFixa("");
    setNewMetaPayback("");
    setNewDataInicio(getTodaySaoPaulo().ymd);
    setNewResumo("");
    setNewExibirMetricas(false);
    setNewPassword("");
    setCreateError(null);
    setCreateOpen(true);
  }

  async function handleCopyPortalLink() {
    const url = `${window.location.origin}/investidor/login`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // fallback silencioso
    }
  }

  async function handleCopyCreatedCreds() {
    if (!createdCreds) return;
    const url = `${window.location.origin}/investidor/login`;
    const text = `Portal do Investidor FRdoc (Somente Leitura)\nURL: ${url}\nE-mail: ${createdCreds.email}\nSenha: ${createdCreds.password}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      // fallback silencioso
    }
  }

  async function handleCreateInvestor(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/admin/investidores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome: newNome,
          email: newEmail,
          documento: newDocumento || null,
          telefone: newTelefone || null,
          modalidadeAcordo: newModalidade,
          percentualParticipacao: newParticipacao || null,
          percentualRevenueShare: newRevenueShare || null,
          taxaRetornoFixo: newTaxaFixa || null,
          metaPaybackValor: newMetaPayback || null,
          dataInicioAcordo: newDataInicio || null,
          resumoCondicoes: newResumo || null,
          exibirMetricasNegocio: newExibirMetricas,
          password: newPassword.trim() || undefined,
          ativo: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCreateError(data.error ?? "Erro ao cadastrar investidor.");
        return;
      }

      setCreateOpen(false);
      setCopiedCreds(false);
      setCreatedCreds({
        nome: data.investor?.nome ?? newNome,
        email: data.investor?.email ?? newEmail,
        password: data.generatedPassword ?? "",
      });
      setFeedback(`Investidor "${data.investor?.nome ?? newNome}" cadastrado.`);
      await loadAll();
    } catch {
      setCreateError("Falha de conexão ao cadastrar investidor.");
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    setSavingExp(true);
    setError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.set("investorId", expInvestorId);
      fd.set("visivelNoPortal", expVisivel ? "true" : "false");
      fd.set("dataAplicacao", expData);
      fd.set("categoria", expCategoria);
      fd.set("descricao", expDescricao);
      fd.set("fornecedor", expFornecedor);
      fd.set("valor", expValor);
      if (expFile) fd.set("comprovante", expFile);

      const res = await fetch("/api/admin/investidores/aplicacoes", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao registrar aplicação.");
        return;
      }
      setExpDescricao("");
      setExpFornecedor("");
      setExpValor("");
      setExpFile(null);
      if (expFileRef.current) expFileRef.current.value = "";
      setFeedback("Aplicação de capital registrada.");
      await loadAll();
    } catch {
      setError("Falha ao registrar aplicação.");
    } finally {
      setSavingExp(false);
    }
  }

  async function handleToggleExpenseVisibility(item: AdminExpenseRow) {
    setBusyId(item.id);
    try {
      const res = await fetch(`/api/admin/investidores/aplicacoes/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visivelNoPortal: !item.visivelNoPortal }),
      });
      if (res.ok) await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteExpense(id: string) {
    if (!window.confirm("Deseja realmente excluir esta aplicação?")) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/investidores/aplicacoes/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setFeedback("Aplicação removida.");
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateDocument(e: React.FormEvent) {
    e.preventDefault();
    if (!docFile) {
      setError("Selecione o arquivo do documento (PDF/Imagem, máx. 5 MB).");
      return;
    }
    setSavingDoc(true);
    setError(null);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.set("investorId", docInvestorId);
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
      if (docFileRef.current) docFileRef.current.value = "";
      setFeedback("Documento salvo no cofre.");
      await loadAll();
    } catch {
      setError("Falha ao enviar documento.");
    } finally {
      setSavingDoc(false);
    }
  }

  async function handleDeleteDocument(id: string) {
    if (!window.confirm("Deseja realmente excluir este documento?")) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/investidores/documentos/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setFeedback("Documento excluído.");
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  function startEditMilestone(ms: MilestoneRow) {
    setEditingMilestoneId(ms.id);
    setMsData(dateToInputYMD(ms.dataMarco));
    setMsTitulo(ms.titulo);
    setMsDescricao(ms.descricao);
    setMsCategoria(ms.categoria);
    setMsStatus(ms.status);
    setMsVisivel(ms.visivelNoPortal);
  }

  function resetMilestoneForm() {
    setEditingMilestoneId(null);
    setMsData(getTodaySaoPaulo().ymd);
    setMsTitulo("");
    setMsDescricao("");
    setMsCategoria("PRODUTO");
    setMsStatus("CONCLUIDO");
    setMsVisivel(true);
  }

  async function handleSaveMilestone(e: React.FormEvent) {
    e.preventDefault();
    setSavingMs(true);
    setError(null);
    setFeedback(null);
    try {
      const url = editingMilestoneId
        ? `/api/admin/investidores/marcos/${editingMilestoneId}`
        : "/api/admin/investidores/marcos";
      const method = editingMilestoneId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataMarco: msData,
          titulo: msTitulo,
          descricao: msDescricao,
          categoria: msCategoria,
          status: msStatus,
          visivelNoPortal: msVisivel,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Erro ao salvar marco operacional.");
        return;
      }
      resetMilestoneForm();
      setFeedback(
        editingMilestoneId
          ? "Marco operacional atualizado."
          : "Marco operacional publicado."
      );
      await loadAll();
    } catch {
      setError("Falha ao salvar marco operacional.");
    } finally {
      setSavingMs(false);
    }
  }

  async function handleToggleMilestonePortal(ms: MilestoneRow) {
    setBusyId(ms.id);
    try {
      const res = await fetch(`/api/admin/investidores/marcos/${ms.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visivelNoPortal: !ms.visivelNoPortal }),
      });
      if (res.ok) await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeleteMilestone(id: string) {
    if (!window.confirm("Deseja realmente excluir este marco operacional?")) {
      return;
    }
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/investidores/marcos/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        if (editingMilestoneId === id) resetMilestoneForm();
        setFeedback("Marco operacional excluído.");
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            Investidores
          </h1>
          <p className="text-xs text-[#64748B]">
            Gestão de acordos, aportes, uso do capital com comprovantes,
            repasses, documentos e marcos operacionais do Portal do Investidor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyPortalLink()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
          >
            {copiedLink ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#059669]" />
                Link copiado!
              </>
            ) : (
              <>
                <Link2 className="h-3.5 w-3.5 text-[#64748B]" />
                Link do Portal
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#64748B] ${loading ? "animate-spin" : ""}`}
            />
            Atualizar
          </button>

          <button
            type="button"
            onClick={openCreateDrawer}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo Investidor
          </button>
        </div>
      </div>

      {/* Resumo Executivo (4 KPIs) */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs text-[#64748B]">Total Captado</p>
          <p className="mt-1.5 font-mono-num text-xl font-semibold tracking-tight text-[#0F172A]">
            {summary ? formatBRLDecimal(summary.totalCaptado) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            {summary
              ? `${summary.investidoresAtivos} de ${summary.totalInvestidores} investidor(es) ativo(s)${summary.totalPrevisto > 0 ? ` · +${formatBRLDecimal(summary.totalPrevisto)} previsto` : ""}`
              : "Aportes confirmados"}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs text-[#64748B]">Total Aplicado</p>
          <p className="mt-1.5 font-mono-num text-xl font-semibold tracking-tight text-[#0F172A]">
            {summary ? formatBRLDecimal(summary.totalAplicado) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            {summary
              ? `${expenses.length} lançamento(s) · ${summary.generalExpensesCount} caixa geral`
              : "Uso do capital"}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs text-[#64748B]">Saldo em Caixa</p>
          <p
            className={`mt-1.5 font-mono-num text-xl font-semibold tracking-tight ${
              (summary?.saldoEmCaixa ?? 0) >= 0
                ? "text-[#059669]"
                : "text-rose-700"
            }`}
          >
            {summary ? formatBRLDecimal(summary.saldoEmCaixa) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Captado menos total aplicado
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <p className="text-xs text-[#64748B]">Total Repassado</p>
          <p className="mt-1.5 font-mono-num text-xl font-semibold tracking-tight text-[#059669]">
            {summary ? formatBRLDecimal(summary.totalRepassado) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Payback e amortizações devolvidas
          </p>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {feedback && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-[#059669]" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Abas do Módulo */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E2E8F0] pb-2">
        {(
          [
            {
              key: "investidores",
              label: "Investidores",
              count: investors.length,
            },
            {
              key: "aplicacoes",
              label: "Aplicações / Caixa Geral",
              count: expenses.length,
            },
            {
              key: "documentos",
              label: "Cofre de Documentos",
              count: documents.length,
            },
            {
              key: "marcos",
              label: "Diário de Marcos Operacionais",
              count: milestones.length,
            },
          ] as const
        ).map((tab) => {
          const active = section === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                setSection(tab.key);
                setError(null);
                setFeedback(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                active
                  ? "bg-white text-[#0F172A] shadow-xs ring-1 ring-[#E2E8F0]"
                  : "text-[#64748B] hover:bg-slate-100/70 hover:text-[#0F172A]"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  active
                    ? "bg-emerald-50 text-[#059669]"
                    : "bg-slate-100 text-[#64748B]"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* SEÇÃO 1: INVESTIDORES */}
      {section === "investidores" && (
        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
          <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, e-mail ou CPF/CNPJ..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
              />
            </div>

            <p className="text-[11px] text-[#64748B]">
              Portal somente leitura em{" "}
              <span className="font-mono font-medium text-[#0F172A]">
                /investidor/login
              </span>
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                  <th className="px-4 py-2.5">Investidor</th>
                  <th className="px-4 py-2.5">Modalidade do Acordo</th>
                  <th className="px-4 py-2.5">Total Aportado</th>
                  <th className="px-4 py-2.5">Total Repassado</th>
                  <th className="px-4 py-2.5">Status / Portal</th>
                  <th className="px-4 py-2.5">Último Acesso</th>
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
                      Carregando investidores...
                    </td>
                  </tr>
                ) : filteredInvestors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-14 text-center text-xs text-[#64748B]"
                    >
                      <Landmark className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                      <p className="font-medium text-[#0F172A]">
                        Nenhum investidor cadastrado ainda.
                      </p>
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        Clique em &ldquo;Novo Investidor&rdquo; para criar o
                        acordo e liberar o Portal do Investidor.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredInvestors.map((inv) => (
                    <tr
                      key={inv.id}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="px-4 py-3 align-middle">
                        <p className="text-[13px] font-medium text-[#0F172A]">
                          {inv.nome}
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          {inv.email}
                          {inv.documento ? ` · ${inv.documento}` : ""}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-middle">
                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-[#0F172A]">
                          {AGREEMENT_TYPE_META[inv.modalidadeAcordo].label}
                        </span>
                      </td>

                      <td className="px-4 py-3 align-middle">
                        <p className="font-mono-num text-xs font-semibold text-[#0F172A]">
                          {formatBRLDecimal(inv.totalAportado)}
                        </p>
                        {inv.totalPrevisto > 0 && (
                          <p className="font-mono-num text-[10px] text-amber-700">
                            +{formatBRLDecimal(inv.totalPrevisto)} previsto
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 align-middle">
                        <p className="font-mono-num text-xs font-semibold text-[#059669]">
                          {formatBRLDecimal(inv.totalRepassado)}
                        </p>
                      </td>

                      <td className="px-4 py-3 align-middle">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              inv.ativo
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-rose-200 bg-rose-50 text-rose-700"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                inv.ativo ? "bg-emerald-500" : "bg-rose-500"
                              }`}
                            />
                            {inv.ativo ? "Ativo" : "Inativo"}
                          </span>
                          {inv.exibirMetricasNegocio && (
                            <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                              Clínicas + MRR
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-middle font-mono-num text-[11px] text-[#64748B]">
                        {formatDateTimeBR(inv.ultimoAcessoEm)}
                      </td>

                      <td className="px-4 py-3 text-right align-middle">
                        <button
                          type="button"
                          onClick={() => setSelectedInvestorId(inv.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#059669] hover:text-[#059669]"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5" />
                          Gerenciar
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SEÇÃO 2: APLICAÇÕES / CAIXA GERAL */}
      {section === "aplicacoes" && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateExpense}
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                Registrar Aplicação / Uso do Capital
              </h2>
              <span className="text-[11px] text-[#64748B]">
                Deixe em &ldquo;Caixa Geral&rdquo; para exibir a todos os
                investidores ativos
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Data *
                </label>
                <input
                  type="date"
                  required
                  value={expData}
                  onChange={(e) => setExpData(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Categoria *
                </label>
                <select
                  value={expCategoria}
                  onChange={(e) =>
                    setExpCategoria(e.target.value as ExpenseCategory)
                  }
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                >
                  {EXPENSE_CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {EXPENSE_CATEGORY_META[c].label}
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
                  value={expValor}
                  onChange={(e) => setExpValor(e.target.value)}
                  placeholder="Ex.: 2.350,00"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Vínculo do Capital
                </label>
                <select
                  value={expInvestorId}
                  onChange={(e) => setExpInvestorId(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                >
                  <option value="">Caixa Geral FRdoc (todos)</option>
                  {investors.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      Investidor: {inv.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Descrição *
                </label>
                <input
                  type="text"
                  required
                  value={expDescricao}
                  onChange={(e) => setExpDescricao(e.target.value)}
                  placeholder="Ex.: Registro de marca no INPI / Servidor VPS"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Fornecedor (opcional)
                </label>
                <input
                  type="text"
                  value={expFornecedor}
                  onChange={(e) => setExpFornecedor(e.target.value)}
                  placeholder="Ex.: INPI / Vercel / Supabase"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Comprovante / NF (PDF/Imagem, máx. 5 MB)
                </label>
                <input
                  ref={expFileRef}
                  type="file"
                  accept={INVESTOR_FILE_ACCEPT}
                  onChange={(e) => setExpFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs text-[#64748B] file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[#0F172A]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={expVisivel}
                  onChange={(e) => setExpVisivel(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#059669]"
                />
                Visível no Portal do Investidor
              </label>

              <button
                type="submit"
                disabled={savingExp}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {savingExp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Registrar Aplicação
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3">
              <h3 className="text-xs font-semibold text-[#0F172A]">
                Extrato Consolidado de Aplicações ({filteredExpenses.length})
              </h3>
              <div className="flex items-center gap-1">
                {(
                  [
                    { key: "ALL", label: "Todas" },
                    { key: "CAIXA_GERAL", label: "Caixa Geral" },
                    { key: "INVESTIDOR", label: "Por Investidor" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setExpScopeFilter(f.key)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      expScopeFilter === f.key
                        ? "bg-slate-100 text-[#0F172A]"
                        : "text-[#64748B] hover:bg-slate-50"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                    <th className="px-4 py-2.5">Data</th>
                    <th className="px-4 py-2.5">Categoria</th>
                    <th className="px-4 py-2.5">Descrição / Fornecedor</th>
                    <th className="px-4 py-2.5">Vínculo</th>
                    <th className="px-4 py-2.5 text-right">Valor</th>
                    <th className="px-4 py-2.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {filteredExpenses.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-xs text-[#64748B]"
                      >
                        Nenhuma aplicação registrada para este filtro.
                      </td>
                    </tr>
                  ) : (
                    filteredExpenses.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono-num text-[11px] text-[#64748B]">
                          {formatDateBR(e.dataAplicacao)}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${EXPENSE_CATEGORY_META[e.categoria].badgeClass}`}
                          >
                            {EXPENSE_CATEGORY_META[e.categoria].label}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-[#0F172A]">
                            {e.descricao}
                          </p>
                          {e.fornecedor && (
                            <p className="text-[11px] text-[#64748B]">
                              {e.fornecedor}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-[11px] text-[#64748B]">
                          {e.investorNome ? e.investorNome : "Caixa Geral"}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-[#0F172A]">
                          {formatBRLDecimal(e.valor)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {e.temComprovante && e.comprovanteUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewTarget({
                                    url: e.comprovanteUrl!,
                                    title: `Comprovante — ${e.descricao}`,
                                    filename:
                                      e.comprovanteNome ?? "comprovante",
                                    mime:
                                      e.comprovanteMime ?? "application/pdf",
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
                                void handleToggleExpenseVisibility(e)
                              }
                              disabled={busyId === e.id}
                              title={
                                e.visivelNoPortal
                                  ? "Visível no Portal (clique para ocultar)"
                                  : "Oculto no Portal (clique para exibir)"
                              }
                              className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] hover:bg-slate-50"
                            >
                              {e.visivelNoPortal ? (
                                <Eye className="h-3.5 w-3.5 text-[#059669]" />
                              ) : (
                                <EyeOff className="h-3.5 w-3.5 text-slate-400" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteExpense(e.id)}
                              disabled={busyId === e.id}
                              aria-label="Excluir aplicação"
                              className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SEÇÃO 3: DOCUMENTOS */}
      {section === "documentos" && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateDocument}
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3.5"
          >
            <h2 className="text-sm font-semibold text-[#0F172A]">
              Enviar Documento ao Cofre
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Título *
                </label>
                <input
                  type="text"
                  required
                  value={docTitulo}
                  onChange={(e) => setDocTitulo(e.target.value)}
                  placeholder="Ex.: Relatório Trimestral Q4/2026"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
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
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                >
                  {DOCUMENT_CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {DOCUMENT_CATEGORY_META[c].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Data *
                </label>
                <input
                  type="date"
                  required
                  value={docData}
                  onChange={(e) => setDocData(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Destinatário
                </label>
                <select
                  value={docInvestorId}
                  onChange={(e) => setDocInvestorId(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                >
                  <option value="">Compartilhado (todos os ativos)</option>
                  {investors.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      Exclusivo: {inv.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Arquivo * (PDF, PNG, JPEG ou WebP — máx. 5 MB)
                </label>
                <input
                  ref={docFileRef}
                  type="file"
                  required
                  accept={INVESTOR_FILE_ACCEPT}
                  onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs text-[#64748B] file:mr-2 file:rounded file:border-0 file:bg-slate-100 file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-[#0F172A]"
                />
              </div>

              <button
                type="submit"
                disabled={savingDoc}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {savingDoc ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Salvar Documento
              </button>
            </div>
          </form>

          <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
            <div className="divide-y divide-[#E2E8F0]">
              {documents.length === 0 ? (
                <p className="px-4 py-12 text-center text-xs text-[#64748B]">
                  Nenhum documento armazenado ainda.
                </p>
              ) : (
                documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${DOCUMENT_CATEGORY_META[doc.categoria].badgeClass}`}
                        >
                          {DOCUMENT_CATEGORY_META[doc.categoria].label}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-[#64748B]">
                          {doc.investorNome
                            ? `Exclusivo: ${doc.investorNome}`
                            : "Compartilhado (Institucional)"}
                        </span>
                        <span className="font-mono-num text-[11px] text-[#64748B]">
                          {formatDateBR(doc.dataDocumento)}
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                        <FileText className="h-3.5 w-3.5 text-[#059669]" />
                        {doc.titulo}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {doc.arquivoNome}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewTarget({
                            url: doc.arquivoUrl,
                            title: doc.titulo,
                            filename: doc.arquivoNome,
                            mime: doc.arquivoMime,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#059669]" />
                        Visualizar
                      </button>
                      <a
                        href={`${doc.arquivoUrl}?download=1`}
                        download={doc.arquivoNome}
                        className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5 text-[#64748B]" />
                        Baixar
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDocument(doc.id)}
                        disabled={busyId === doc.id}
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
        </div>
      )}

      {/* SEÇÃO 4: DIÁRIO DE MARCOS OPERACIONAIS */}
      {section === "marcos" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <form
            onSubmit={handleSaveMilestone}
            className="rounded-xl border border-[#E2E8F0] bg-white p-5 space-y-3.5 lg:col-span-5 lg:self-start"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A]">
                {editingMilestoneId
                  ? "Editar Marco Operacional"
                  : "Novo Marco Operacional"}
              </h2>
              {editingMilestoneId && (
                <button
                  type="button"
                  onClick={resetMilestoneForm}
                  className="text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
                >
                  Cancelar edição
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Data do Marco *
                </label>
                <input
                  type="date"
                  required
                  value={msData}
                  onChange={(e) => setMsData(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Categoria *
                </label>
                <select
                  value={msCategoria}
                  onChange={(e) =>
                    setMsCategoria(e.target.value as MilestoneCategory)
                  }
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                >
                  {MILESTONE_CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {MILESTONE_CATEGORY_META[c].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                Título da Entrega / Marco *
              </label>
              <input
                type="text"
                required
                value={msTitulo}
                onChange={(e) => setMsTitulo(e.target.value)}
                placeholder="Ex.: Protocolo de registro da marca FRdoc no INPI"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                Descrição Executiva *
              </label>
              <textarea
                rows={4}
                required
                value={msDescricao}
                onChange={(e) => setMsDescricao(e.target.value)}
                placeholder="Detalhe o avanço alcançado, impacto comercial ou técnico..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#64748B]">
                  Status
                </label>
                <select
                  value={msStatus}
                  onChange={(e) =>
                    setMsStatus(e.target.value as MilestoneStatus)
                  }
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                >
                  {MILESTONE_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {MILESTONE_STATUS_META[s].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#0F172A]">
                  <input
                    type="checkbox"
                    checked={msVisivel}
                    onChange={(e) => setMsVisivel(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#059669]"
                  />
                  Publicar no Portal
                </label>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingMs}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {savingMs ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {editingMilestoneId ? "Salvar Alterações" : "Publicar Marco"}
            </button>
          </form>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-7">
            <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Linha do Tempo de Evolução FRdoc ({milestones.length})
            </h3>
            {milestones.length === 0 ? (
              <p className="py-12 text-center text-xs text-[#64748B]">
                Nenhum marco operacional cadastrado ainda.
              </p>
            ) : (
              <div className="space-y-3">
                {milestones.map((ms) => (
                  <div
                    key={ms.id}
                    className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 font-mono-num text-[11px] font-medium text-[#64748B]">
                          <Calendar className="h-3 w-3" />
                          {formatDateBR(ms.dataMarco)}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${MILESTONE_CATEGORY_META[ms.categoria].badgeClass}`}
                        >
                          {MILESTONE_CATEGORY_META[ms.categoria].label}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${MILESTONE_STATUS_META[ms.status].badgeClass}`}
                        >
                          {MILESTONE_STATUS_META[ms.status].label}
                        </span>
                        {!ms.visivelNoPortal && (
                          <span className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-medium text-[#64748B]">
                            Oculto no Portal
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditMilestone(ms)}
                          title="Editar marco"
                          className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] hover:bg-slate-50 hover:text-[#0F172A]"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleMilestonePortal(ms)}
                          disabled={busyId === ms.id}
                          title={
                            ms.visivelNoPortal
                              ? "Ocultar no Portal"
                              : "Publicar no Portal"
                          }
                          className="rounded-md border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] hover:bg-slate-50"
                        >
                          {ms.visivelNoPortal ? (
                            <Eye className="h-3 w-3 text-[#059669]" />
                          ) : (
                            <EyeOff className="h-3 w-3 text-slate-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMilestone(ms.id)}
                          disabled={busyId === ms.id}
                          aria-label="Excluir marco"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                    <h4 className="mt-2 text-xs font-semibold text-[#0F172A]">
                      {ms.titulo}
                    </h4>
                    <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#64748B]">
                      {ms.descricao}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drawer: Novo Investidor */}
      <SlideOverDrawer
        open={createOpen}
        title="Novo Investidor"
        subtitle="Configure os dados de acesso e o acordo contratual. Uma senha segura será gerada e exibida uma única vez."
        widthClass="max-w-lg"
        onClose={() => setCreateOpen(false)}
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="create-investor-form"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Cadastrar Investidor
            </button>
          </div>
        }
      >
        <form
          id="create-investor-form"
          onSubmit={handleCreateInvestor}
          className="space-y-4"
        >
          {createError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {createError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Nome Completo / Razão Social *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={newNome}
                onChange={(e) => setNewNome(e.target.value)}
                placeholder="Ex.: Dr. Carlos Eduardo Mendes"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                E-mail de Acesso ao Portal *
              </label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="investidor@exemplo.com.br"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                CPF / CNPJ (opcional)
              </label>
              <input
                type="text"
                value={newDocumento}
                onChange={(e) => setNewDocumento(e.target.value)}
                placeholder="000.000.000-00"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Telefone (opcional)
              </label>
              <input
                type="text"
                value={newTelefone}
                onChange={(e) => setNewTelefone(e.target.value)}
                placeholder="(31) 99999-9999"
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Acordo Contratual
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Modalidade *
                </label>
                <select
                  value={newModalidade}
                  onChange={(e) =>
                    setNewModalidade(e.target.value as InvestorAgreementType)
                  }
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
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
                  Data de Início
                </label>
                <input
                  type="date"
                  value={newDataInicio}
                  onChange={(e) => setNewDataInicio(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  % Participação
                </label>
                <input
                  type="text"
                  value={newParticipacao}
                  onChange={(e) => setNewParticipacao(e.target.value)}
                  placeholder="Ex.: 5,00"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  % Revenue Share
                </label>
                <input
                  type="text"
                  value={newRevenueShare}
                  onChange={(e) => setNewRevenueShare(e.target.value)}
                  placeholder="Ex.: 10,00"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Taxa Retorno Fixo (%)
                </label>
                <input
                  type="text"
                  value={newTaxaFixa}
                  onChange={(e) => setNewTaxaFixa(e.target.value)}
                  placeholder="Ex.: 15,00"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Meta de Payback (R$)
                </label>
                <input
                  type="text"
                  value={newMetaPayback}
                  onChange={(e) => setNewMetaPayback(e.target.value)}
                  placeholder="Ex.: 100.000,00"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                Resumo das Condições
              </label>
              <textarea
                rows={3}
                value={newResumo}
                onChange={(e) => setNewResumo(e.target.value)}
                placeholder="Condições específicas acordadas em contrato..."
                className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#0F172A]">
              Senha Inicial (opcional — deixe vazio para gerar senha forte
              automática)
            </label>
            <input
              type="text"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Gerada automaticamente no servidor se vazio"
              className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 font-mono text-xs text-[#0F172A] outline-none focus:border-[#059669]"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#E2E8F0] bg-white p-3">
            <input
              type="checkbox"
              checked={newExibirMetricas}
              onChange={(e) => setNewExibirMetricas(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#059669]"
            />
            <span className="text-xs text-[#0F172A]">
              <strong className="font-semibold">
                Exibir Clínicas Ativas e MRR no Portal
              </strong>
              <span className="block text-[11px] text-[#64748B]">
                Mostra apenas indicadores agregados (sem nomes de clínicas ou
                dados privados).
              </span>
            </span>
          </label>
        </form>
      </SlideOverDrawer>

      {/* Modal de Senha Gerada (Exibição Única) */}
      {createdCreds && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setCreatedCreds(null)}
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-[#059669]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Credenciais do Portal do Investidor
                </h3>
                <p className="text-[11px] text-[#64748B]">
                  {createdCreds.nome} · Exibição única
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2 text-xs">
              <p className="text-[#64748B]">
                URL de Login:{" "}
                <span className="font-mono font-medium text-[#0F172A]">
                  /investidor/login
                </span>
              </p>
              <p className="text-[#64748B]">
                E-mail:{" "}
                <span className="font-mono font-medium text-[#0F172A]">
                  {createdCreds.email}
                </span>
              </p>
              <div>
                <p className="mb-1 text-[#64748B]">Senha temporária:</p>
                <div className="rounded border border-emerald-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-[#0F172A] select-all">
                  {createdCreds.password}
                </div>
              </div>
            </div>

            <p className="text-[11px] text-[#64748B]">
              Por segurança, esta senha não poderá ser visualizada novamente
              após fechar esta janela. O investidor poderá alterá-la no próprio
              portal.
            </p>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCreatedCreds()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#059669] hover:bg-emerald-100"
              >
                {copiedCreds ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copiar Credenciais
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setCreatedCreds(null)}
                className="rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Concluir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawer de Detalhe do Investidor (5 Abas) */}
      <InvestorDetailDrawer
        investorId={selectedInvestorId}
        onClose={() => setSelectedInvestorId(null)}
        onChanged={() => void loadAll()}
        onPreviewFile={(target) => setPreviewTarget(target)}
      />

      {/* Modal de Visualização Segura de PDF/Imagem */}
      <FilePreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}
