import { NextResponse } from "next/server";
import { requireAdminApiSession } from "@/lib/auth-server";
import { buildSecureFileResponse } from "@/lib/investor-files";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const ALLOWED_TYPES = new Set([
  "aporte",
  "aplicacao",
  "repasse",
  "documento",
]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ tipo: string; id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { tipo, id } = await params;
    if (!ALLOWED_TYPES.has(tipo) || !id || id.length > 80) {
      return NextResponse.json(
        { error: "Arquivo não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { searchParams } = new URL(request.url);
    const download = searchParams.get("download") === "1";

    if (tipo === "aporte") {
      const record = await prisma.investorContribution.findUnique({
        where: { id },
        select: {
          comprovanteNome: true,
          comprovanteMime: true,
          comprovanteDados: true,
        },
      });
      if (
        !record ||
        !record.comprovanteDados ||
        !record.comprovanteNome ||
        !record.comprovanteMime
      ) {
        return NextResponse.json(
          { error: "Comprovante não encontrado." },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      }
      return buildSecureFileResponse({
        dados: record.comprovanteDados,
        nome: record.comprovanteNome,
        mime: record.comprovanteMime,
        download,
      });
    }

    if (tipo === "aplicacao") {
      const record = await prisma.investorExpense.findUnique({
        where: { id },
        select: {
          comprovanteNome: true,
          comprovanteMime: true,
          comprovanteDados: true,
        },
      });
      if (
        !record ||
        !record.comprovanteDados ||
        !record.comprovanteNome ||
        !record.comprovanteMime
      ) {
        return NextResponse.json(
          { error: "Comprovante não encontrado." },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      }
      return buildSecureFileResponse({
        dados: record.comprovanteDados,
        nome: record.comprovanteNome,
        mime: record.comprovanteMime,
        download,
      });
    }

    if (tipo === "repasse") {
      const record = await prisma.investorPayout.findUnique({
        where: { id },
        select: {
          comprovanteNome: true,
          comprovanteMime: true,
          comprovanteDados: true,
        },
      });
      if (
        !record ||
        !record.comprovanteDados ||
        !record.comprovanteNome ||
        !record.comprovanteMime
      ) {
        return NextResponse.json(
          { error: "Comprovante não encontrado." },
          { status: 404, headers: { "Cache-Control": "no-store" } }
        );
      }
      return buildSecureFileResponse({
        dados: record.comprovanteDados,
        nome: record.comprovanteNome,
        mime: record.comprovanteMime,
        download,
      });
    }

    const doc = await prisma.investorDocument.findUnique({
      where: { id },
      select: {
        arquivoNome: true,
        arquivoMime: true,
        arquivoDados: true,
      },
    });
    if (!doc) {
      return NextResponse.json(
        { error: "Documento não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return buildSecureFileResponse({
      dados: doc.arquivoDados,
      nome: doc.arquivoNome,
      mime: doc.arquivoMime,
      download,
    });
  } catch (err) {
    console.error("[api/admin/investidores/arquivos GET] Erro:", err);
    return NextResponse.json(
      { error: "Não foi possível carregar o arquivo solicitado." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
