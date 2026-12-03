import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { requireAdminApiSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ documentoId: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { documentoId } = await params;
    await prisma.investorDocument.delete({ where: { id: documentoId } });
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
        { error: "Documento não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error(
      "[api/admin/investidores/documentos/[documentoId] DELETE] Erro:",
      err
    );
    return NextResponse.json(
      { error: "Erro ao excluir documento." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
