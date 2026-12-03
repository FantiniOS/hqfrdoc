"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  ContributionStatus,
  DocumentCategory,
  ExpenseCategory,
  InvestorAgreementType,
  MilestoneCategory,
  MilestoneStatus,
} from "@prisma/client";
import {
  Activity,
  AlertCircle,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileText,
  Filter,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Paperclip,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";
import {
  FilePreviewModal,
  type PreviewFileTarget,
} from "@/components/FilePreviewModal";
import {
  InvestorAllocationChart,
  type AllocationSlice,
} from "@/components/InvestorAllocationChart";
import { dateToInputYMD, formatDateBR } from "@/lib/format";
import {
  AGREEMENT_TYPE_META,
  CONTRIBUTION_STATUS_META,
  DOCUMENT_CATEGORY_META,
  EXPENSE_CATEGORY_META,
  EXPENSE_CATEGORY_OPTIONS,
  MILESTONE_CATEGORY_META,
  MILESTONE_STATUS_META,
  formatBRLDecimal,
  formatPercentValue,
} from "@/lib/investors";

interface PortalPayload {
  investor: {
    id: string;
    nome: string;
    email: string;
    documento: string | null;
    telefone: string | null;
    ultimoAcessoEm: string | null;
    modalidadeAcordo: InvestorAgreementType;
    percentualParticipacao: number | null;
    percentualRevenueShare: number | null;
    taxaRetornoFixo: number | null;
    metaPaybackValor: number | null;
    dataInicioAcordo: string | null;
    resumoCondicoes: string | null;
  };
  kpis: {
    totalAportado: number;
    totalPrevisto: number;
    aportesConfirmadosCount: number;
    totalAplicado: number;
    totalAplicadoDireto: number;
    totalAplicadoCaixaGeral: number;
    aplicacoesCount: number;
    saldoEmCaixa: number;
    totalRepassado: number;
    repassesCount: number;
    metaPaybackValor: number | null;
    basePaybackValor: number;
    basePaybackTipo: "META_CONTRATUAL" | "APORTADO";
    percentualPayback: number;
  };
  metricasNegocio: {
    clinicasAtivas: number;
    mrrValor: number;
  } | null;
  alocacaoPorCategoria: AllocationSlice[];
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
    escopo: "INVESTIDOR" | "CAIXA_GERAL";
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
    escopo: "INVESTIDOR" | "COMPARTILHADO";
    titulo: string;
    categoria: DocumentCategory;
    dataDocumento: string;
    arquivoNome: string;
    arquivoMime: string;
    arquivoUrl: string;
  }>;
  marcos: Array<{
    id: string;
    dataMarco: string;
    titulo: string;
    descricao: string;
    categoria: MilestoneCategory;
    status: MilestoneStatus;
    createdAt: string;
  }>;
}

export function InvestorPortalClient({
  initialInvestorName,
}: {
  initialInvestorName: string;
}) {
  const router = useRouter();
  const [data, setData] = useState<PortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  // Filtros do extrato de aplicações
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "ALL">(
    "ALL"
  );
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [expenseSearch, setExpenseSearch] = useState("");

  // Modal de Preview de Comprovantes / Documentos
  const [previewTarget, setPreviewTarget] = useState<PreviewFileTarget | null>(
    null
  );

  // Modal Alterar Senha
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/investidor/portal", {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (res.status === 401 || res.status === 403) {
        router.replace("/investidor/login?expired=1");
        return;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          json.error ?? "Não foi possível carregar os dados do portal."
        );
      }
      setData(json as PortalPayload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar o portal."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/investidor/login");
      router.refresh();
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 8) {
      setPasswordError("A nova senha deve ter pelo menos 8 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("A confirmação da nova senha não confere.");
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch("/api/investidor/alterar-senha", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPasswordError(json.error ?? "Não foi possível alterar a senha.");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Senha atualizada com sucesso.");
    } catch {
      setPasswordError("Falha de conexão com o servidor.");
    } finally {
      setSavingPassword(false);
    }
  }

  const filteredAplicacoes = useMemo(() => {
    if (!data) return [];
    const q = expenseSearch.trim().toLowerCase();
    return data.aplicacoes.filter((item) => {
      if (categoryFilter !== "ALL" && item.categoria !== categoryFilter) {
        return false;
      }
      const ymd = dateToInputYMD(item.dataAplicacao);
      if (dateFrom && ymd && ymd < dateFrom) return false;
      if (dateTo && ymd && ymd > dateTo) return false;
      if (q) {
        const hay = `${item.descricao} ${item.fornecedor ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, categoryFilter, dateFrom, dateTo, expenseSearch]);

  const filteredAplicacoesTotal = useMemo(
    () => filteredAplicacoes.reduce((sum, item) => sum + item.valor, 0),
    [filteredAplicacoes]
  );

  const hasActiveFilters =
    categoryFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    Boolean(expenseSearch.trim());

  const investorName = data?.investor.nome ?? initialInvestorName;
  const kpis = data?.kpis;
  const agreement = data?.investor;
  const paybackBarWidth = Math.min(100, Math.max(0, kpis?.percentualPayback ?? 0));

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A]">
      {/* Cabeçalho Exclusivo do Portal do Investidor (Zero links para o HQ Admin) */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/frdoc-logo.png"
              alt="FRdoc"
              className="h-6 w-auto object-contain"
            />
            <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#059669]">
              PORTAL DO INVESTIDOR
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-2 text-xs sm:flex">
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-[#F8FAFC] px-2.5 py-0.5 text-[11px] font-medium text-[#64748B]">
                <Lock className="h-3 w-3 text-[#059669]" />
                Somente Leitura
              </span>
              <span className="font-medium text-[#0F172A]">{investorName}</span>
            </div>

            <button
              type="button"
              onClick={() => void loadPortal()}
              disabled={loading}
              aria-label="Atualizar dados"
              className="inline-flex items-center justify-center rounded-lg border border-[#E2E8F0] bg-white p-1.5 text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A] disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setPasswordError(null);
                setPasswordSuccess(null);
                setCurrentPassword("");
                setNewPassword("");
                setConfirmPassword("");
                setPasswordModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#64748B]" />
              <span>Alterar senha</span>
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#64748B] transition hover:bg-slate-50 hover:text-[#0F172A] disabled:opacity-50"
            >
              {loggingOut ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5" />
              )}
              <span>Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8 sm:py-8">
        {/* Saudação Executiva */}
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium text-[#059669]">
              Prestação de Contas & Transparência
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
              Olá, {investorName}
            </h1>
            <p className="text-xs text-[#64748B]">
              Acompanhe em tempo real o capital aportado, aplicações
              comprovadas, repasses, documentos e entregas do FRdoc.
            </p>
          </div>
          {agreement?.documento && (
            <p className="font-mono-num text-[11px] text-[#64748B]">
              Doc.: {agreement.documento}
            </p>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="flex items-center justify-center rounded-xl border border-[#E2E8F0] bg-white py-24 text-xs text-[#64748B]">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#059669]" />
            Carregando indicadores do seu investimento...
          </div>
        ) : data && kpis && agreement ? (
          <>
            {/* 4 CARDS PRINCIPAIS DE KPIs */}
            <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {/* Total Aportado */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                <p className="text-xs font-medium text-[#64748B]">
                  Total Aportado
                </p>
                <p className="mt-2 font-mono-num text-xl font-semibold tracking-tight text-[#0F172A]">
                  {formatBRLDecimal(kpis.totalAportado)}
                </p>
                <p className="mt-1.5 text-[11px] text-[#64748B]">
                  {kpis.aportesConfirmadosCount}{" "}
                  {kpis.aportesConfirmadosCount === 1
                    ? "aporte confirmado"
                    : "aportes confirmados"}
                  {kpis.totalPrevisto > 0 && (
                    <span className="block font-mono-num text-amber-700">
                      +{formatBRLDecimal(kpis.totalPrevisto)} previsto
                    </span>
                  )}
                </p>
              </div>

              {/* Total Aplicado */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                <p className="text-xs font-medium text-[#64748B]">
                  Total Aplicado
                </p>
                <p className="mt-2 font-mono-num text-xl font-semibold tracking-tight text-[#0F172A]">
                  {formatBRLDecimal(kpis.totalAplicado)}
                </p>
                <p className="mt-1.5 text-[11px] text-[#64748B]">
                  {kpis.aplicacoesCount}{" "}
                  {kpis.aplicacoesCount === 1
                    ? "aplicação registrada"
                    : "aplicações registradas"}
                  {kpis.totalAportado > 0 && (
                    <span>
                      {" "}
                      ·{" "}
                      {Math.min(
                        999,
                        (kpis.totalAplicado / kpis.totalAportado) * 100
                      )
                        .toFixed(1)
                        .replace(".", ",")}
                      % alocado
                    </span>
                  )}
                </p>
              </div>

              {/* Saldo em Caixa */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                <p className="text-xs font-medium text-[#64748B]">
                  Saldo em Caixa
                </p>
                <p
                  className={`mt-2 font-mono-num text-xl font-semibold tracking-tight ${
                    kpis.saldoEmCaixa >= 0 ? "text-[#059669]" : "text-rose-700"
                  }`}
                >
                  {formatBRLDecimal(kpis.saldoEmCaixa)}
                </p>
                <p className="mt-1.5 text-[11px] text-[#64748B]">
                  Aportado menos total aplicado
                </p>
              </div>

              {/* Payback / Retorno */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-[#64748B]">
                    Payback / Retorno
                  </p>
                  <span className="font-mono-num text-xs font-semibold text-[#059669]">
                    {kpis.percentualPayback.toFixed(1).replace(".", ",")}%
                  </span>
                </div>
                <p className="mt-2 font-mono-num text-xl font-semibold tracking-tight text-[#059669]">
                  {formatBRLDecimal(kpis.totalRepassado)}
                </p>
                <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-[#059669] transition-all duration-500"
                    style={{ width: `${paybackBarWidth}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#64748B]">
                  {kpis.basePaybackTipo === "META_CONTRATUAL"
                    ? `Meta contratual: ${formatBRLDecimal(kpis.basePaybackValor)}`
                    : `Base: ${formatBRLDecimal(kpis.basePaybackValor)} aportado`}
                </p>
              </div>
            </section>

            {/* BLOCO OPCIONAL: EVOLUÇÃO DO NEGÓCIO (EXIBIDO SOMENTE SE AUTORIZADO) */}
            {data.metricasNegocio !== null && (
              <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-[#059669]" />
                    <h2 className="text-sm font-semibold text-[#0F172A]">
                      Evolução do Negócio FRdoc
                    </h2>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-[#F8FAFC] px-2.5 py-0.5 text-[10px] font-medium text-[#64748B]">
                    Indicadores agregados e anonimizados
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-[#059669]">
                        <Building2 className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#64748B]">
                          Clínicas Ativas
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          Operando em produção na plataforma
                        </p>
                      </div>
                    </div>
                    <p className="font-mono-num text-2xl font-semibold text-[#0F172A]">
                      {data.metricasNegocio.clinicasAtivas}
                    </p>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-[#059669]">
                        <Activity className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-[#64748B]">
                          MRR (Receita Recorrente Mensal)
                        </p>
                        <p className="text-[11px] text-[#64748B]">
                          Consolidado das clínicas ativas
                        </p>
                      </div>
                    </div>
                    <p className="font-mono-num text-2xl font-semibold text-[#059669]">
                      {formatBRLDecimal(data.metricasNegocio.mrrValor)}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* MODALIDADE DO ACORDO + GRÁFICO DE ALOCAÇÃO DE CAPITAL */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Card Modalidade do Acordo */}
              <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-5">
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Modalidade do Acordo Vigente
                      </p>
                      <h2 className="mt-1 text-base font-semibold text-[#0F172A]">
                        {AGREEMENT_TYPE_META[agreement.modalidadeAcordo].label}
                      </h2>
                    </div>
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#059669]">
                      Ativo
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-[#64748B]">
                    {
                      AGREEMENT_TYPE_META[agreement.modalidadeAcordo]
                        .description
                    }
                  </p>

                  <div className="grid grid-cols-2 gap-2.5">
                    {agreement.dataInicioAcordo && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                        <p className="text-[10px] font-medium uppercase text-[#64748B]">
                          Início do Acordo
                        </p>
                        <p className="mt-0.5 font-mono-num text-xs font-semibold text-[#0F172A]">
                          {formatDateBR(agreement.dataInicioAcordo)}
                        </p>
                      </div>
                    )}
                    {agreement.percentualParticipacao !== null && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                        <p className="text-[10px] font-medium uppercase text-[#64748B]">
                          Participação
                        </p>
                        <p className="mt-0.5 font-mono-num text-xs font-semibold text-[#0F172A]">
                          {formatPercentValue(agreement.percentualParticipacao)}
                        </p>
                      </div>
                    )}
                    {agreement.percentualRevenueShare !== null && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                        <p className="text-[10px] font-medium uppercase text-[#64748B]">
                          Revenue Share
                        </p>
                        <p className="mt-0.5 font-mono-num text-xs font-semibold text-[#0F172A]">
                          {formatPercentValue(agreement.percentualRevenueShare)}
                        </p>
                      </div>
                    )}
                    {agreement.taxaRetornoFixo !== null && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                        <p className="text-[10px] font-medium uppercase text-[#64748B]">
                          Taxa Retorno Fixo
                        </p>
                        <p className="mt-0.5 font-mono-num text-xs font-semibold text-[#0F172A]">
                          {formatPercentValue(agreement.taxaRetornoFixo)}
                        </p>
                      </div>
                    )}
                    {agreement.metaPaybackValor !== null && (
                      <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                        <p className="text-[10px] font-medium uppercase text-[#64748B]">
                          Meta de Retorno
                        </p>
                        <p className="mt-0.5 font-mono-num text-xs font-semibold text-[#059669]">
                          {formatBRLDecimal(agreement.metaPaybackValor)}
                        </p>
                      </div>
                    )}
                  </div>

                  {agreement.resumoCondicoes && (
                    <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Condições Contratuais Registradas
                      </p>
                      <p className="whitespace-pre-line text-xs leading-relaxed text-[#0F172A]">
                        {agreement.resumoCondicoes}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-[#E2E8F0] pt-3 text-[11px] text-[#64748B]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                  <span>
                    Termos gerenciados exclusivamente pela administração FRdoc.
                  </span>
                </div>
              </div>

              {/* Gráfico de Alocação de Capital */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-7">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F172A]">
                      Alocação de Capital por Categoria
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      Clique em uma categoria para filtrar o extrato abaixo.
                    </p>
                  </div>
                </div>

                <InvestorAllocationChart
                  data={data.alocacaoPorCategoria}
                  totalAplicado={kpis.totalAplicado}
                  selectedCategory={categoryFilter}
                  onSelectCategory={setCategoryFilter}
                />
              </div>
            </section>

            {/* EXTRATO DETALHADO DE APLICAÇÕES */}
            <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
              <div className="border-b border-[#E2E8F0] px-5 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-[#0F172A]">
                      Extrato Detalhado de Aplicações (Uso do Capital)
                    </h2>
                    <p className="text-xs text-[#64748B]">
                      {filteredAplicacoes.length}{" "}
                      {filteredAplicacoes.length === 1
                        ? "lançamento exibido"
                        : "lançamentos exibidos"}{" "}
                      · Total filtrado:{" "}
                      <span className="font-mono-num font-semibold text-[#0F172A]">
                        {formatBRLDecimal(filteredAplicacoesTotal)}
                      </span>
                    </p>
                  </div>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={() => {
                        setCategoryFilter("ALL");
                        setDateFrom("");
                        setDateTo("");
                        setExpenseSearch("");
                      }}
                      className="inline-flex items-center gap-1 self-start rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-[#64748B] hover:text-[#0F172A]"
                    >
                      <X className="h-3 w-3" />
                      Limpar filtros
                    </button>
                  )}
                </div>

                {/* Barra de Filtros */}
                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                    <input
                      type="text"
                      value={expenseSearch}
                      onChange={(e) => setExpenseSearch(e.target.value)}
                      placeholder="Buscar descrição ou fornecedor..."
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F172A] placeholder-slate-400 outline-none focus:border-[#059669]"
                    />
                  </div>

                  <div className="relative">
                    <Filter className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                    <select
                      value={categoryFilter}
                      onChange={(e) =>
                        setCategoryFilter(
                          e.target.value as ExpenseCategory | "ALL"
                        )
                      }
                      aria-label="Filtrar por categoria"
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    >
                      <option value="ALL">Todas as categorias</option>
                      {EXPENSE_CATEGORY_OPTIONS.map((cat) => (
                        <option key={cat} value={cat}>
                          {EXPENSE_CATEGORY_META[cat].label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#64748B]">De</span>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#64748B]">Até</span>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs text-[#0F172A] outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                      <th className="px-5 py-2.5">Data</th>
                      <th className="px-4 py-2.5">Categoria</th>
                      <th className="px-4 py-2.5">Descrição</th>
                      <th className="px-4 py-2.5">Origem</th>
                      <th className="px-4 py-2.5 text-right">Valor</th>
                      <th className="px-5 py-2.5 text-right">Comprovante</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredAplicacoes.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-5 py-12 text-center text-xs text-[#64748B]"
                        >
                          Nenhuma aplicação encontrada para os filtros
                          selecionados.
                        </td>
                      </tr>
                    ) : (
                      filteredAplicacoes.map((item) => (
                        <tr
                          key={item.id}
                          className="transition hover:bg-slate-50/70"
                        >
                          <td className="px-5 py-3 font-mono-num text-[11px] text-[#64748B]">
                            {formatDateBR(item.dataAplicacao)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${EXPENSE_CATEGORY_META[item.categoria].badgeClass}`}
                            >
                              {EXPENSE_CATEGORY_META[item.categoria].label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-[#0F172A]">
                              {item.descricao}
                            </p>
                            {item.fornecedor && (
                              <p className="text-[11px] text-[#64748B]">
                                Fornecedor: {item.fornecedor}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-[11px] text-[#64748B]">
                            {item.escopo === "INVESTIDOR"
                              ? "Capital Alocado"
                              : "Caixa Geral FRdoc"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#0F172A]">
                            {formatBRLDecimal(item.valor)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            {item.temComprovante && item.comprovanteUrl ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewTarget({
                                    url: item.comprovanteUrl!,
                                    title: `Comprovante — ${item.descricao}`,
                                    filename:
                                      item.comprovanteNome ?? "comprovante",
                                    mime:
                                      item.comprovanteMime ?? "application/pdf",
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-[#059669] transition hover:bg-emerald-100"
                              >
                                <Paperclip className="h-3 w-3" />
                                Ver Comprovante
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* HISTÓRICO DE APORTES E REPASSES */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Aportes */}
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                <div className="border-b border-[#E2E8F0] px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Histórico de Aportes
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Entradas de capital confirmadas e previstas
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                        <th className="px-4 py-2.5">Data</th>
                        <th className="px-4 py-2.5">Descrição</th>
                        <th className="px-4 py-2.5">Status</th>
                        <th className="px-4 py-2.5 text-right">Valor</th>
                        <th className="px-4 py-2.5 text-right">Comp.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.aportes.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-4 py-10 text-center text-xs text-[#64748B]"
                          >
                            Nenhum aporte registrado ainda.
                          </td>
                        </tr>
                      ) : (
                        data.aportes.map((a) => (
                          <tr key={a.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono-num text-[11px] text-[#64748B]">
                              {formatDateBR(a.dataAporte)}
                            </td>
                            <td className="px-4 py-3 font-medium text-[#0F172A]">
                              {a.descricao}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${CONTRIBUTION_STATUS_META[a.status].badgeClass}`}
                              >
                                {CONTRIBUTION_STATUS_META[a.status].label}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#0F172A]">
                              {formatBRLDecimal(a.valor)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {a.temComprovante && a.comprovanteUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewTarget({
                                      url: a.comprovanteUrl!,
                                      title: `Aporte — ${a.descricao}`,
                                      filename:
                                        a.comprovanteNome ?? "comprovante",
                                      mime:
                                        a.comprovanteMime ?? "application/pdf",
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                                >
                                  <Paperclip className="h-3 w-3 text-[#059669]" />
                                  Ver
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  —
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Repasses / Payback */}
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                <div className="border-b border-[#E2E8F0] px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Repasses / Payback Recebidos
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Amortizações e retornos transferidos
                  </p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                        <th className="px-4 py-2.5">Data</th>
                        <th className="px-4 py-2.5">Referência</th>
                        <th className="px-4 py-2.5 text-right">Valor</th>
                        <th className="px-4 py-2.5 text-right">Comp.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.repasses.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-10 text-center text-xs text-[#64748B]"
                          >
                            Nenhum repasse efetuado até o momento.
                          </td>
                        </tr>
                      ) : (
                        data.repasses.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono-num text-[11px] text-[#64748B]">
                              {formatDateBR(r.dataRepasse)}
                            </td>
                            <td className="px-4 py-3 font-medium text-[#0F172A]">
                              {r.referencia}
                            </td>
                            <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#059669]">
                              {formatBRLDecimal(r.valor)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {r.temComprovante && r.comprovanteUrl ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreviewTarget({
                                      url: r.comprovanteUrl!,
                                      title: `Repasse — ${r.referencia}`,
                                      filename:
                                        r.comprovanteNome ?? "comprovante",
                                      mime:
                                        r.comprovanteMime ?? "application/pdf",
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-slate-50"
                                >
                                  <Paperclip className="h-3 w-3 text-[#059669]" />
                                  Ver
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">
                                  —
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* COFRE DE DOCUMENTOS + DIÁRIO DE MARCOS OPERACIONAIS */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              {/* Cofre de Documentos */}
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white lg:col-span-5">
                <div className="border-b border-[#E2E8F0] px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Cofre de Documentos
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Contratos, aditivos, balancetes e relatórios disponíveis
                  </p>
                </div>

                <div className="divide-y divide-[#E2E8F0]">
                  {data.documentos.length === 0 ? (
                    <p className="px-5 py-12 text-center text-xs text-[#64748B]">
                      Nenhum documento disponibilizado ainda.
                    </p>
                  ) : (
                    data.documentos.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex flex-col gap-2.5 px-5 py-3.5 transition hover:bg-slate-50/70"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${DOCUMENT_CATEGORY_META[doc.categoria].badgeClass}`}
                          >
                            {DOCUMENT_CATEGORY_META[doc.categoria].label}
                          </span>
                          <span className="rounded-full border border-slate-200 bg-[#F8FAFC] px-2 py-0.5 text-[10px] font-medium text-[#64748B]">
                            {doc.escopo === "INVESTIDOR"
                              ? "Individual"
                              : "Institucional"}
                          </span>
                          <span className="font-mono-num text-[11px] text-[#64748B]">
                            {formatDateBR(doc.dataDocumento)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-[#059669]" />
                              <span className="truncate">{doc.titulo}</span>
                            </p>
                            <p className="truncate text-[11px] text-[#64748B]">
                              {doc.arquivoNome}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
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
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Diário de Marcos Operacionais */}
              <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-7">
                <div className="mb-4">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Diário de Marcos Operacionais
                  </h2>
                  <p className="text-xs text-[#64748B]">
                    Linha do tempo cronológica de entregas e evolução do FRdoc
                  </p>
                </div>

                {data.marcos.length === 0 ? (
                  <p className="py-12 text-center text-xs text-[#64748B]">
                    Nenhum marco operacional publicado até o momento.
                  </p>
                ) : (
                  <ol className="relative space-y-5 border-l border-[#E2E8F0] pl-5">
                    {data.marcos.map((ms) => (
                      <li key={ms.id} className="relative">
                        <span
                          className={`absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${MILESTONE_STATUS_META[ms.status].dotClass}`}
                        />
                        <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/60 p-3.5">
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
                          </div>
                          <h3 className="mt-1.5 text-xs font-semibold text-[#0F172A]">
                            {ms.titulo}
                          </h3>
                          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#64748B]">
                            {ms.descricao}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </section>
          </>
        ) : null}

        {/* Rodapé institucional discreto */}
        <footer className="border-t border-[#E2E8F0] pt-5 text-center text-[11px] text-[#64748B]">
          FRdoc · Portal do Investidor (Acesso Exclusivo Somente Leitura) ·
          Informações confidenciais
        </footer>
      </main>

      {/* Modal Alterar Senha */}
      {passwordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setPasswordModalOpen(false)}
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Alterar senha"
            className="relative z-10 w-full max-w-md rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#E2E8F0] pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#059669]" />
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Alterar Minha Senha
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPasswordModalOpen(false)}
                aria-label="Fechar"
                className="rounded-lg p-1 text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3.5">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B] hover:text-[#0F172A]"
                >
                  {showPasswords ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Ocultar senhas
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Mostrar senhas
                    </>
                  )}
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Senha Atual *
                </label>
                <input
                  type={showPasswords ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Nova Senha * (mínimo 8 caracteres)
                </label>
                <input
                  type={showPasswords ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#0F172A]">
                  Confirmar Nova Senha *
                </label>
                <input
                  type={showPasswords ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm text-[#0F172A] outline-none focus:border-[#059669]"
                />
              </div>

              {passwordError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {passwordError}
                </div>
              )}

              {passwordSuccess && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                  <span>{passwordSuccess}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(false)}
                  className="rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                >
                  {savingPassword && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Atualizar Senha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Visualização Segura de Comprovantes / Documentos */}
      <FilePreviewModal
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />
    </div>
  );
}
