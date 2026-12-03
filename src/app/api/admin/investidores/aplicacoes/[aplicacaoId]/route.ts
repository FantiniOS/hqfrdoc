import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import { decimalToNumber } from "@/lib/investors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const patchExpenseSchema = z.object({
  visivelNoPortal: z.boolean().optional(),
  categoria: z
    .enum([
      "INFRAESTRUTURA",
      "DESENVOLVIMENTO",
      "JURIDICO_INPI",
      "MARKETING_COMERCIAL",
      "OPERACIONAL",
      "OUTROS",
    ])
    .optional(),
  descricao: z.string().trim().min(2).max(400).optional(),
  fornecedor: z.string().trim().max(180).optional().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ aplicacaoId: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { aplicacaoId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = patchExpenseSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const updated = await prisma.investorExpense.update({
      where: { id: aplicacaoId },
      data: parsed.data,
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
        { error: "Aplicação não encontrada." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error(
      "[api/admin/investidores/aplicacoes/[aplicacaoId] PATCH] Erro:",
      err
    );
    return NextResponse.json(
      { error: "Erro ao atualizar aplicação." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ aplicacaoId: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { aplicacaoId } = await params;
    await prisma.investorExpense.delete({ where: { id: aplicacaoId } });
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
        { error: "Aplicação não encontrada." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error(
      "[api/admin/investidores/aplicacoes/[aplicacaoId] DELETE] Erro:",
      err
    );
    return NextResponse.json(
      { error: "Erro ao excluir aplicação." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
