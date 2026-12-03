import { NextResponse } from "next/server";
import type { ExpenseCategory } from "@prisma/client";
import { requireInvestorApiSession } from "@/lib/auth-server";
import {
  EXPENSE_CATEGORY_META,
  decimalToNullableNumber,
  decimalToNumber,
  roundCurrency,
} from "@/lib/investors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  // Anti-IDOR rigoroso: investorId é extraído EXCLUSIVAMENTE da sessão autenticada
  const { investorId, errorResponse } = await requireInvestorApiSession();
  if (errorResponse) return errorResponse;

  try {
    const investor = await prisma.investor.findUnique({
      where: { id: investorId },
      select: {
        id: true,
        nome: true,
        email: true,
        documento: true,
        telefone: true,
        ativo: true,
        exibirMetricasNegocio: true,
        ultimoAcessoEm: true,
        modalidadeAcordo: true,
        percentualParticipacao: true,
        percentualRevenueShare: true,
        taxaRetornoFixo: true,
        metaPaybackValor: true,
        dataInicioAcordo: true,
        resumoCondicoes: true,
        createdAt: true,
      },
    });

    if (!investor || !investor.ativo) {
      return NextResponse.json(
        { error: "Acesso não autorizado." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [aportes, aplicacoes, repasses, documentos, marcos] =
      await Promise.all([
        prisma.investorContribution.findMany({
          where: { investorId: investor.id },
          orderBy: [{ dataAporte: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            dataAporte: true,
            valor: true,
            descricao: true,
            status: true,
            comprovanteNome: true,
            comprovanteMime: true,
            createdAt: true,
          },
        }),
        prisma.investorExpense.findMany({
          where: {
            visivelNoPortal: true,
            OR: [{ investorId: investor.id }, { investorId: null }],
          },
          orderBy: [{ dataAplicacao: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            investorId: true,
            dataAplicacao: true,
            categoria: true,
            descricao: true,
            fornecedor: true,
            valor: true,
            comprovanteNome: true,
            comprovanteMime: true,
            createdAt: true,
          },
        }),
        prisma.investorPayout.findMany({
          where: { investorId: investor.id },
          orderBy: [{ dataRepasse: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            dataRepasse: true,
            valor: true,
            referencia: true,
            comprovanteNome: true,
            comprovanteMime: true,
            createdAt: true,
          },
        }),
        prisma.investorDocument.findMany({
          where: {
            OR: [{ investorId: investor.id }, { investorId: null }],
          },
          orderBy: [{ dataDocumento: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            investorId: true,
            titulo: true,
            categoria: true,
            dataDocumento: true,
            arquivoNome: true,
            arquivoMime: true,
            createdAt: true,
          },
        }),
        prisma.operationalMilestone.findMany({
          where: { visivelNoPortal: true },
          orderBy: [{ dataMarco: "desc" }, { createdAt: "desc" }],
          select: {
            id: true,
            dataMarco: true,
            titulo: true,
            descricao: true,
            categoria: true,
            status: true,
            createdAt: true,
          },
        }),
      ]);

    // Métricas estritamente agregadas de negócio (NUNCA consultadas nem enviadas se desabilitado)
    let metricasNegocio: { clinicasAtivas: number; mrrValor: number } | null =
      null;
    if (investor.exibirMetricasNegocio) {
      const aggregate = await prisma.clinic.aggregate({
        where: { status: "ACTIVE" },
        _count: { _all: true },
        _sum: { monthlyFeeCents: true },
      });
      metricasNegocio = {
        clinicasAtivas: aggregate._count._all,
        mrrValor: roundCurrency((aggregate._sum.monthlyFeeCents ?? 0) / 100),
      };
    }

    const totalAportado = roundCurrency(
      aportes
        .filter((a) => a.status === "CONFIRMADO")
        .reduce((sum, a) => sum + decimalToNumber(a.valor), 0)
    );
    const totalPrevisto = roundCurrency(
      aportes
        .filter((a) => a.status === "PREVISTO")
        .reduce((sum, a) => sum + decimalToNumber(a.valor), 0)
    );

    const totalAplicadoDireto = roundCurrency(
      aplicacoes
        .filter((e) => e.investorId === investor.id)
        .reduce((sum, e) => sum + decimalToNumber(e.valor), 0)
    );
    const totalAplicadoCaixaGeral = roundCurrency(
      aplicacoes
        .filter((e) => e.investorId === null)
        .reduce((sum, e) => sum + decimalToNumber(e.valor), 0)
    );
    const totalAplicado = roundCurrency(
      totalAplicadoDireto + totalAplicadoCaixaGeral
    );
    const saldoEmCaixa = roundCurrency(totalAportado - totalAplicado);

    const totalRepassado = roundCurrency(
      repasses.reduce((sum, r) => sum + decimalToNumber(r.valor), 0)
    );

    const metaPaybackValor = decimalToNullableNumber(investor.metaPaybackValor);
    const usaMetaContratual =
      metaPaybackValor !== null && metaPaybackValor > 0;
    const basePaybackValor = usaMetaContratual
      ? metaPaybackValor
      : totalAportado;
    const percentualPayback =
      basePaybackValor > 0
        ? Math.round((totalRepassado / basePaybackValor) * 10000) / 100
        : 0;

    // Distribuição por categoria para o gráfico de alocação de capital
    const categoryTotals = new Map<
      ExpenseCategory,
      { valor: number; quantidade: number }
    >();
    for (const item of aplicacoes) {
      const current = categoryTotals.get(item.categoria) ?? {
        valor: 0,
        quantidade: 0,
      };
      current.valor = roundCurrency(current.valor + decimalToNumber(item.valor));
      current.quantidade += 1;
      categoryTotals.set(item.categoria, current);
    }

    const alocacaoPorCategoria = Array.from(categoryTotals.entries())
      .map(([categoria, stats]) => ({
        categoria,
        label: EXPENSE_CATEGORY_META[categoria].label,
        color: EXPENSE_CATEGORY_META[categoria].color,
        valor: stats.valor,
        quantidade: stats.quantidade,
        percentual:
          totalAplicado > 0
            ? Math.round((stats.valor / totalAplicado) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.valor - a.valor);

    return NextResponse.json(
      {
        investor: {
          id: investor.id,
          nome: investor.nome,
          email: investor.email,
          documento: investor.documento,
          telefone: investor.telefone,
          ultimoAcessoEm: investor.ultimoAcessoEm,
          modalidadeAcordo: investor.modalidadeAcordo,
          percentualParticipacao: decimalToNullableNumber(
            investor.percentualParticipacao
          ),
          percentualRevenueShare: decimalToNullableNumber(
            investor.percentualRevenueShare
          ),
          taxaRetornoFixo: decimalToNullableNumber(investor.taxaRetornoFixo),
          metaPaybackValor,
          dataInicioAcordo: investor.dataInicioAcordo,
          resumoCondicoes: investor.resumoCondicoes,
        },
        kpis: {
          totalAportado,
          totalPrevisto,
          aportesConfirmadosCount: aportes.filter(
            (a) => a.status === "CONFIRMADO"
          ).length,
          totalAplicado,
          totalAplicadoDireto,
          totalAplicadoCaixaGeral,
          aplicacoesCount: aplicacoes.length,
          saldoEmCaixa,
          totalRepassado,
          repassesCount: repasses.length,
          metaPaybackValor,
          basePaybackValor,
          basePaybackTipo: usaMetaContratual ? "META_CONTRATUAL" : "APORTADO",
          percentualPayback,
        },
        metricasNegocio,
        alocacaoPorCategoria,
        aportes: aportes.map((a) => ({
          id: a.id,
          dataAporte: a.dataAporte,
          valor: decimalToNumber(a.valor),
          descricao: a.descricao,
          status: a.status,
          temComprovante: Boolean(a.comprovanteNome && a.comprovanteMime),
          comprovanteNome: a.comprovanteNome,
          comprovanteMime: a.comprovanteMime,
          comprovanteUrl:
            a.comprovanteNome && a.comprovanteMime
              ? `/api/investidor/arquivos/aporte/${a.id}`
              : null,
        })),
        aplicacoes: aplicacoes.map((e) => ({
          id: e.id,
          escopo: e.investorId === investor.id ? "INVESTIDOR" : "CAIXA_GERAL",
          dataAplicacao: e.dataAplicacao,
          categoria: e.categoria,
          descricao: e.descricao,
          fornecedor: e.fornecedor,
          valor: decimalToNumber(e.valor),
          temComprovante: Boolean(e.comprovanteNome && e.comprovanteMime),
          comprovanteNome: e.comprovanteNome,
          comprovanteMime: e.comprovanteMime,
          comprovanteUrl:
            e.comprovanteNome && e.comprovanteMime
              ? `/api/investidor/arquivos/aplicacao/${e.id}`
              : null,
        })),
        repasses: repasses.map((r) => ({
          id: r.id,
          dataRepasse: r.dataRepasse,
          valor: decimalToNumber(r.valor),
          referencia: r.referencia,
          temComprovante: Boolean(r.comprovanteNome && r.comprovanteMime),
          comprovanteNome: r.comprovanteNome,
          comprovanteMime: r.comprovanteMime,
          comprovanteUrl:
            r.comprovanteNome && r.comprovanteMime
              ? `/api/investidor/arquivos/repasse/${r.id}`
              : null,
        })),
        documentos: documentos.map((d) => ({
          id: d.id,
          escopo: d.investorId === investor.id ? "INVESTIDOR" : "COMPARTILHADO",
          titulo: d.titulo,
          categoria: d.categoria,
          dataDocumento: d.dataDocumento,
          arquivoNome: d.arquivoNome,
          arquivoMime: d.arquivoMime,
          arquivoUrl: `/api/investidor/arquivos/documento/${d.id}`,
        })),
        marcos,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/investidor/portal GET] Erro:", err);
    return NextResponse.json(
      { error: "Não foi possível carregar os dados do Portal do Investidor." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
