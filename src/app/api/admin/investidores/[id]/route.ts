import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  generateStrongPasswordServer,
  hashPassword,
  requireAdminApiSession,
} from "@/lib/auth-server";
import { parseDateInputToUTC } from "@/lib/format";
import {
  decimalToNullableNumber,
  decimalToNumber,
  parseDecimalInput,
  roundCurrency,
} from "@/lib/investors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const patchInvestorSchema = z.object({
  nome: z.string().trim().min(2).max(160).optional(),
  email: z.string().trim().toLowerCase().email().max(180).optional(),
  documento: z.string().trim().max(32).optional().nullable(),
  telefone: z.string().trim().max(40).optional().nullable(),
  ativo: z.boolean().optional(),
  exibirMetricasNegocio: z.boolean().optional(),
  modalidadeAcordo: z
    .enum([
      "MUTUO_CONVERSIVEL",
      "REVENUE_SHARE",
      "EMPRESTIMO_RETORNO_FIXO",
      "PARTICIPACAO",
    ])
    .optional(),
  percentualParticipacao: z.union([z.string(), z.number()]).optional().nullable(),
  percentualRevenueShare: z.union([z.string(), z.number()]).optional().nullable(),
  taxaRetornoFixo: z.union([z.string(), z.number()]).optional().nullable(),
  metaPaybackValor: z.union([z.string(), z.number()]).optional().nullable(),
  dataInicioAcordo: z.string().trim().optional().nullable(),
  resumoCondicoes: z.string().trim().max(5000).optional().nullable(),
  newPassword: z
    .string()
    .min(8, "A nova senha deve ter pelo menos 8 caracteres.")
    .max(128)
    .optional(),
  generatePassword: z.boolean().optional(),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;

    const investor = await prisma.investor.findUnique({
      where: { id },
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
        updatedAt: true,
      },
    });

    if (!investor) {
      return NextResponse.json(
        { error: "Investidor não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const [aportes, aplicacoes, repasses, documentos] = await Promise.all([
      prisma.investorContribution.findMany({
        where: { investorId: investor.id },
        orderBy: [{ dataAporte: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          investorId: true,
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
          OR: [{ investorId: investor.id }, { investorId: null }],
        },
        orderBy: [{ dataAplicacao: "desc" }, { createdAt: "desc" }],
        select: {
          id: true,
          investorId: true,
          visivelNoPortal: true,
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
          investorId: true,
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
    ]);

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
    const totalAplicadoVisivel = roundCurrency(
      aplicacoes
        .filter((e) => e.visivelNoPortal)
        .reduce((sum, e) => sum + decimalToNumber(e.valor), 0)
    );
    const totalRepassado = roundCurrency(
      repasses.reduce((sum, r) => sum + decimalToNumber(r.valor), 0)
    );
    const metaPaybackValor = decimalToNullableNumber(investor.metaPaybackValor);
    const basePayback =
      metaPaybackValor && metaPaybackValor > 0
        ? metaPaybackValor
        : totalAportado;
    const percentualPayback =
      basePayback > 0
        ? Math.round((totalRepassado / basePayback) * 10000) / 100
        : 0;

    return NextResponse.json(
      {
        investor: {
          ...investor,
          percentualParticipacao: decimalToNullableNumber(
            investor.percentualParticipacao
          ),
          percentualRevenueShare: decimalToNullableNumber(
            investor.percentualRevenueShare
          ),
          taxaRetornoFixo: decimalToNullableNumber(investor.taxaRetornoFixo),
          metaPaybackValor,
        },
        kpis: {
          totalAportado,
          totalPrevisto,
          totalAplicadoDireto,
          totalAplicadoVisivel,
          saldoPortalEstimado: roundCurrency(totalAportado - totalAplicadoVisivel),
          totalRepassado,
          percentualPayback,
        },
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
              ? `/api/admin/investidores/arquivos/aporte/${a.id}`
              : null,
          createdAt: a.createdAt,
        })),
        aplicacoes: aplicacoes.map((e) => ({
          id: e.id,
          investorId: e.investorId,
          escopo: e.investorId === investor.id ? "INVESTIDOR" : "CAIXA_GERAL",
          visivelNoPortal: e.visivelNoPortal,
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
              ? `/api/admin/investidores/arquivos/aplicacao/${e.id}`
              : null,
          createdAt: e.createdAt,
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
              ? `/api/admin/investidores/arquivos/repasse/${r.id}`
              : null,
          createdAt: r.createdAt,
        })),
        documentos: documentos.map((d) => ({
          id: d.id,
          investorId: d.investorId,
          escopo: d.investorId === investor.id ? "INVESTIDOR" : "COMPARTILHADO",
          titulo: d.titulo,
          categoria: d.categoria,
          dataDocumento: d.dataDocumento,
          arquivoNome: d.arquivoNome,
          arquivoMime: d.arquivoMime,
          arquivoUrl: `/api/admin/investidores/arquivos/documento/${d.id}`,
          createdAt: d.createdAt,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores/[id] GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao carregar detalhes do investidor." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    const parsed = patchInvestorSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Dados de atualização do investidor inválidos.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;
    const updateData: Prisma.InvestorUpdateInput = {};

    if (data.nome !== undefined) updateData.nome = data.nome;
    if (data.email !== undefined) updateData.email = data.email;
    if (data.documento !== undefined) {
      updateData.documento = data.documento?.trim() || null;
    }
    if (data.telefone !== undefined) {
      updateData.telefone = data.telefone?.trim() || null;
    }
    if (data.ativo !== undefined) updateData.ativo = data.ativo;
    if (data.exibirMetricasNegocio !== undefined) {
      updateData.exibirMetricasNegocio = data.exibirMetricasNegocio;
    }
    if (data.modalidadeAcordo !== undefined) {
      updateData.modalidadeAcordo = data.modalidadeAcordo;
    }
    if (data.percentualParticipacao !== undefined) {
      updateData.percentualParticipacao =
        parseDecimalInput(data.percentualParticipacao, {
          allowZero: true,
          max: 100,
        }) ?? null;
    }
    if (data.percentualRevenueShare !== undefined) {
      updateData.percentualRevenueShare =
        parseDecimalInput(data.percentualRevenueShare, {
          allowZero: true,
          max: 100,
        }) ?? null;
    }
    if (data.taxaRetornoFixo !== undefined) {
      updateData.taxaRetornoFixo =
        parseDecimalInput(data.taxaRetornoFixo, {
          allowZero: true,
          max: 9999,
        }) ?? null;
    }
    if (data.metaPaybackValor !== undefined) {
      updateData.metaPaybackValor =
        parseDecimalInput(data.metaPaybackValor, {
          allowZero: false,
          max: 999_999_999_999,
        }) ?? null;
    }
    if (data.dataInicioAcordo !== undefined) {
      updateData.dataInicioAcordo = data.dataInicioAcordo?.trim()
        ? parseDateInputToUTC(data.dataInicioAcordo)
        : null;
    }
    if (data.resumoCondicoes !== undefined) {
      updateData.resumoCondicoes = data.resumoCondicoes?.trim() || null;
    }

    let generatedPassword: string | null = null;
    if (data.generatePassword) {
      generatedPassword = generateStrongPasswordServer(12);
      updateData.passwordHash = hashPassword(generatedPassword);
    } else if (data.newPassword) {
      generatedPassword = data.newPassword;
      updateData.passwordHash = hashPassword(data.newPassword);
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: "Informe ao menos um campo para atualizar." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const updated = await prisma.investor.update({
      where: { id },
      data: updateData,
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
        updatedAt: true,
      },
    });

    return NextResponse.json(
      {
        investor: {
          ...updated,
          percentualParticipacao: decimalToNullableNumber(
            updated.percentualParticipacao
          ),
          percentualRevenueShare: decimalToNullableNumber(
            updated.percentualRevenueShare
          ),
          taxaRetornoFixo: decimalToNullableNumber(updated.taxaRetornoFixo),
          metaPaybackValor: decimalToNullableNumber(updated.metaPaybackValor),
        },
        ...(generatedPassword ? { generatedPassword } : {}),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        return NextResponse.json(
          { error: "Já existe outro investidor cadastrado com este e-mail." },
          { status: 409, headers: { "Cache-Control": "no-store" } }
        );
      }
      if (err.code === "P2025") {
        return NextResponse.json(
          { error: "Investidor não encontrado." },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      }
    }
    console.error("[api/admin/investidores/[id] PATCH] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar investidor." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    await prisma.investor.delete({ where: { id } });
    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      return NextResponse.json(
        { error: "Investidor não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[api/admin/investidores/[id] DELETE] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao excluir investidor." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
