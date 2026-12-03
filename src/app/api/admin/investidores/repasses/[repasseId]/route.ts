import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { requireAdminApiSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ repasseId: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { repasseId } = await params;
    await prisma.investorPayout.delete({ where: { id: repasseId } });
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
        { error: "Repasse não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error(
      "[api/admin/investidores/repasses/[repasseId] DELETE] Erro:",
      err
    );
    return NextResponse.json(
      { error: "Erro ao excluir repasse." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
