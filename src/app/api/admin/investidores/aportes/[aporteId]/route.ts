import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import { decimalToNumber } from "@/lib/investors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const patchContributionSchema = z.object({
  status: z.enum(["CONFIRMADO", "PREVISTO"]).optional(),
  descricao: z.string().trim().min(2).max(300).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ aporteId: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { aporteId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = patchContributionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const updated = await prisma.investorContribution.update({
      where: { id: aporteId },
      data: parsed.data,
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
    });

    return NextResponse.json(
      {
        aporte: {
          ...updated,
          valor: decimalToNumber(updated.valor),
          temComprovante: Boolean(
            updated.comprovanteNome && updated.comprovanteMime
          ),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      return NextResponse.json(
        { error: "Aporte não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[api/admin/investidores/aportes/[aporteId] PATCH] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar aporte." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ aporteId: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { aporteId } = await params;
    await prisma.investorContribution.delete({ where: { id: aporteId } });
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
        { error: "Aporte não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[api/admin/investidores/aportes/[aporteId] DELETE] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao excluir aporte." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
