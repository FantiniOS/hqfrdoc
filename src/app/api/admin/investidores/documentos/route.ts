import { NextResponse } from "next/server";
import type { DocumentCategory } from "@prisma/client";
import { requireAdminApiSession } from "@/lib/auth-server";
import { parseDateInputToUTC } from "@/lib/format";
import { validateUploadedInvestorFile } from "@/lib/investor-files";
import { DOCUMENT_CATEGORY_OPTIONS } from "@/lib/investors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const investorIdFilter = searchParams.get("investorId")?.trim();

    const where =
      investorIdFilter === "SHARED"
        ? { investorId: null }
        : investorIdFilter
          ? { investorId: investorIdFilter }
          : {};

    const documentos = await prisma.investorDocument.findMany({
      where,
      orderBy: [{ dataDocumento: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        investorId: true,
        investor: {
          select: {
            id: true,
            nome: true,
          },
        },
        titulo: true,
        categoria: true,
        dataDocumento: true,
        arquivoNome: true,
        arquivoMime: true,
        createdAt: true,
      },
    });

    return NextResponse.json(
      {
        documentos: documentos.map((d) => ({
          id: d.id,
          investorId: d.investorId,
          investorNome: d.investor?.nome ?? null,
          escopo: d.investorId ? "INVESTIDOR" : "COMPARTILHADO",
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
    console.error("[api/admin/investidores/documentos GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao listar documentos." },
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
      rawInvestorId && rawInvestorId !== "SHARED" ? rawInvestorId : null;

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

    const titulo = String(formData.get("titulo") ?? "").trim();
    const categoriaRaw = String(
      formData.get("categoria") ?? "RELATORIO"
    ).trim();
    const dataDocumentoStr = String(formData.get("dataDocumento") ?? "").trim();
    const arquivoEntry = formData.get("arquivo");

    if (titulo.length < 2 || titulo.length > 240) {
      return NextResponse.json(
        { error: "Informe o título do documento (2 a 240 caracteres)." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (
      !DOCUMENT_CATEGORY_OPTIONS.includes(categoriaRaw as DocumentCategory)
    ) {
      return NextResponse.json(
        { error: "Categoria de documento inválida." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!dataDocumentoStr) {
      return NextResponse.json(
        { error: "Informe a data do documento." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const validatedFile = await validateUploadedInvestorFile(arquivoEntry);
    if (!validatedFile.ok) {
      return NextResponse.json(
        { error: validatedFile.error },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!validatedFile.file) {
      return NextResponse.json(
        { error: "Anexe o arquivo do documento (PDF, PNG, JPEG ou WebP, máx. 5 MB)." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const created = await prisma.investorDocument.create({
      data: {
        investorId,
        titulo,
        categoria: categoriaRaw as DocumentCategory,
        dataDocumento: parseDateInputToUTC(dataDocumentoStr),
        arquivoNome: validatedFile.file.nome,
        arquivoMime: validatedFile.file.mime,
        arquivoDados: validatedFile.file.dados,
      },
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
    });

    return NextResponse.json(
      {
        documento: {
          ...created,
          escopo: created.investorId ? "INVESTIDOR" : "COMPARTILHADO",
          arquivoUrl: `/api/admin/investidores/arquivos/documento/${created.id}`,
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores/documentos POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao salvar documento." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
