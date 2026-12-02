"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Building2,
  Info,
  Loader2,
  Percent,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { formatBRL, formatDateBR } from "@/lib/format";

interface ActiveCommissionClinic {
  id: string;
  name: string;
  responsibleName: string;
  planLabel: string;
  activeDoctors: number;
  monthlyFeeCents: number;
  monthlyCommissionCents: number;
  projection12MonthsCents: number;
  startDate: string;
}

interface ComissoesResponse {
  summary: {
    activeClinicsCount: number;
    preCadastroCount: number;
    canceledCount: number;
    activeMrrCents: number;
    monthlyCommissionCents: number;
    projection12MonthsCents: number;
    commissionRatePercent: number;
  };
  activeClinics: ActiveCommissionClinic[];
}

export function PartnerComissoesClient() {
  const [data, setData] = useState<ComissoesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadComissoes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/parceiro/comissoes", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error ?? "Erro ao carregar extrato de comissões.");
      }
      setData(json as ComissoesResponse);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao carregar comissões."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadComissoes();
  }, [loadComissoes]);

  const summary = data?.summary;
  const activeClinics = data?.activeClinics ?? [];

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
            Comissões (15%)
          </h1>
          <p className="text-xs text-[#64748B]">
            Extrato recorrente de 15% sobre a mensalidade das suas clínicas ativas indicadas.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadComissoes()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-60 sm:self-auto"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-[#64748B] ${
              loading ? "animate-spin" : ""
            }`}
          />
          Atualizar
        </button>
      </div>

      {/* 3 Cards de Resumo */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#64748B]">Clínicas Ativas Indicadas</p>
            <Building2 className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#0F172A]">
            {summary ? summary.activeClinicsCount : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            {summary
              ? `${summary.preCadastroCount} em pré-cadastro · ${summary.canceledCount} cancelada(s)`
              : "—"}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-emerald-900">
              Comissão Mensal Recorrente (15%)
            </p>
            <Percent className="h-4 w-4 text-[#059669]" />
          </div>
          <p className="mt-2 font-mono-num text-2xl font-bold text-[#059669]">
            {summary ? formatBRL(summary.monthlyCommissionCents) : "—"}
          </p>
          <p className="mt-1 font-mono-num text-[11px] text-emerald-900/75">
            {summary
              ? `15% sobre ${formatBRL(summary.activeMrrCents)}/mês ativos`
              : "—"}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#64748B]">Projeção 12 Meses</p>
            <TrendingUp className="h-4 w-4 text-[#059669]" />
          </div>
          <p className="mt-2 font-mono-num text-2xl font-semibold text-[#0F172A]">
            {summary ? formatBRL(summary.projection12MonthsCents) : "—"}
          </p>
          <p className="mt-1 text-[11px] text-[#64748B]">
            Mantendo a carteira ativa atual por 12 meses
          </p>
        </div>
      </div>

      {/* Nota Curta de Regra de Comissionamento */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs text-[#334155]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-[#0F172A]">
            Regra de comissionamento:
          </strong>{" "}
          a comissão recorrente de <strong>15%</strong> incide exclusivamente
          sobre <strong>mensalidades liquidadas</strong> de clínicas ativas após
          o período de <strong>garantia de 15 dias</strong>, e{" "}
          <strong>não incide sobre taxas de setup</strong>, clínicas em
          pré-cadastro ou canceladas.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* Tabela de Clínicas Ativas */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="border-b border-[#E2E8F0] px-4 py-3">
          <h2 className="text-sm font-semibold text-[#0F172A]">
            Clínicas Ativas Comissionadas
          </h2>
          <p className="text-[11px] text-[#64748B]">
            Apenas clínicas com status Ativa entram no cálculo de comissão recorrente.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-medium text-[#64748B]">
                <th className="px-4 py-2.5">Clínica</th>
                <th className="px-4 py-2.5">Plano & Médicos</th>
                <th className="px-4 py-2.5">Início</th>
                <th className="px-4 py-2.5 text-right">Mensalidade Ativa</th>
                <th className="px-4 py-2.5 text-right">Comissão (15%/mês)</th>
                <th className="px-4 py-2.5 text-right">Projeção 12m</th>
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
                    Calculando comissões...
                  </td>
                </tr>
              ) : activeClinics.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-14 text-center text-xs text-[#64748B]"
                  >
                    <Percent className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                    <p className="font-medium text-[#0F172A]">
                      Nenhuma clínica ativa comissionada ainda.
                    </p>
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Assim que suas indicações em pré-cadastro forem ativadas
                      pela equipe FRdoc, elas aparecerão automaticamente aqui.
                    </p>
                    <Link
                      href="/parceiro/indicacoes"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
                    >
                      Ver Minhas Indicações
                    </Link>
                  </td>
                </tr>
              ) : (
                activeClinics.map((c) => (
                  <tr key={c.id} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3 align-middle">
                      <p className="text-[13px] font-medium text-[#0F172A]">
                        {c.name}
                      </p>
                      <p className="text-[11px] text-[#64748B]">
                        {c.responsibleName}
                      </p>
                    </td>
                    <td className="px-4 py-3 align-middle">
                      <p className="font-medium text-[#0F172A]">{c.planLabel}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {c.activeDoctors}{" "}
                        {c.activeDoctors === 1 ? "médico" : "médicos"} ativo(s)
                      </p>
                    </td>
                    <td className="px-4 py-3 align-middle font-mono-num text-[11px] text-[#64748B]">
                      {formatDateBR(c.startDate)}
                    </td>
                    <td className="px-4 py-3 text-right align-middle font-mono-num font-medium text-[#0F172A]">
                      {formatBRL(c.monthlyFeeCents)}
                    </td>
                    <td className="px-4 py-3 text-right align-middle font-mono-num text-[13px] font-semibold text-[#059669]">
                      {formatBRL(c.monthlyCommissionCents)}
                    </td>
                    <td className="px-4 py-3 text-right align-middle font-mono-num font-medium text-[#334155]">
                      {formatBRL(c.projection12MonthsCents)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {activeClinics.length > 0 && summary && (
              <tfoot>
                <tr className="border-t border-[#E2E8F0] bg-[#F8FAFC] font-mono-num text-xs font-semibold">
                  <td colSpan={3} className="px-4 py-3 font-sans text-[#0F172A]">
                    Total ({summary.activeClinicsCount} clínica(s) ativa(s))
                  </td>
                  <td className="px-4 py-3 text-right text-[#0F172A]">
                    {formatBRL(summary.activeMrrCents)}
                  </td>
                  <td className="px-4 py-3 text-right text-[#059669]">
                    {formatBRL(summary.monthlyCommissionCents)}
                  </td>
                  <td className="px-4 py-3 text-right text-[#0F172A]">
                    {formatBRL(summary.projection12MonthsCents)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
