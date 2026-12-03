import { NextResponse } from "next/server";
import type { ExpenseCategory } from "@prisma/client";
import { requireAdminApiSession } from "@/lib/auth-server";
import { parseDateInputToUTC } from "@/lib/format";
import { validateUploadedInvestorFile } from "@/lib/investor-files";
import {
  EXPENSE_CATEGORY_OPTIONS,
  decimalToNumber,
  parseDecimalInput,
} from "@/lib/investors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const investorIdFilter = searchParams.get("investorId")?.trim();

    const where =
      investorIdFilter === "GENERAL"
        ? { investorId: null }
        : investorIdFilter
          ? { investorId: investorIdFilter }
          : {};

    const aplicacoes = await prisma.investorExpense.findMany({
      where,
      orderBy: [{ dataAplicacao: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        investorId: true,
        investor: {
          select: {
            id: true,
            nome: true,
          },
        },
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
    });

    return NextResponse.json(
      {
        aplicacoes: aplicacoes.map((e) => ({
          id: e.id,
          investorId: e.investorId,
          investorNome: e.investor?.nome ?? null,
          escopo: e.investorId ? "INVESTIDOR" : "CAIXA_GERAL",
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
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores/aplicacoes GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao listar aplicações de capital." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const formData = await request.formData();
    const rawInvestorId = String(formData.get("investorId") ?? "").trim();
    const investorId =
      rawInvestorId && rawInvestorId !== "GENERAL" ? rawInvestorId : null;

    if (investorId) {
      const exists = await prisma.investor.findUnique({
        where: { id: investorId },
        select: { id: true },
      });
      if (!exists) {
        return NextResponse.json(
          { error: "Investidor vinculado não encontrado." },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      }
    }

    const visivelStr = String(formData.get("visivelNoPortal") ?? "true").trim();
    const visivelNoPortal = visivelStr !== "false" && visivelStr !== "0";
    const dataAplicacaoStr = String(formData.get("dataAplicacao") ?? "").trim();
    const categoriaRaw = String(
      formData.get("categoria") ?? "OPERACIONAL"
    ).trim();
    const descricao = String(formData.get("descricao") ?? "").trim();
    const fornecedor = String(formData.get("fornecedor") ?? "").trim() || null;
    const valorStr = String(formData.get("valor") ?? "").trim();
    const comprovanteEntry = formData.get("comprovante");

    if (!dataAplicacaoStr) {
      return NextResponse.json(
        { error: "Informe a data da aplicação." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (
      !EXPENSE_CATEGORY_OPTIONS.includes(categoriaRaw as ExpenseCategory)
    ) {
      return NextResponse.json(
        { error: "Categoria de aplicação inválida." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (descricao.length < 2 || descricao.length > 400) {
      return NextResponse.json(
        { error: "Informe uma descrição para a aplicação (2 a 400 caracteres)." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsedValor = parseDecimalInput(valorStr, {
      allowZero: false,
      max: 999_999_999_999,
    });
    if (!parsedValor) {
      return NextResponse.json(
        { error: "Informe um valor válido maior que zero." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const validatedFile = await validateUploadedInvestorFile(comprovanteEntry);
    if (!validatedFile.ok) {
      return NextResponse.json(
        { error: validatedFile.error },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const created = await prisma.investorExpense.create({
      data: {
        investorId,
        visivelNoPortal,
        dataAplicacao: parseDateInputToUTC(dataAplicacaoStr),
        categoria: categoriaRaw as ExpenseCategory,
        descricao,
        fornecedor,
        valor: parsedValor,
        comprovanteNome: validatedFile.file?.nome ?? null,
        comprovanteMime: validatedFile.file?.mime ?? null,
        comprovanteDados: validatedFile.file?.dados ?? null,
      },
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
    });

    return NextResponse.json(
      {
        aplicacao: {
          ...created,
          escopo: created.investorId ? "INVESTIDOR" : "CAIXA_GERAL",
          valor: decimalToNumber(created.valor),
          temComprovante: Boolean(
            created.comprovanteNome && created.comprovanteMime
          ),
          comprovanteUrl:
            created.comprovanteNome && created.comprovanteMime
              ? `/api/admin/investidores/arquivos/aplicacao/${created.id}`
              : null,
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores/aplicacoes POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao registrar aplicação de capital." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
