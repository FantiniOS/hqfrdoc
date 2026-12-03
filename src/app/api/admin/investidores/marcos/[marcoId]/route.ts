import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import { parseDateInputToUTC } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const patchMilestoneSchema = z.object({
  dataMarco: z.string().trim().min(8).optional(),
  titulo: z.string().trim().min(2).max(200).optional(),
  descricao: z.string().trim().min(2).max(4000).optional(),
  categoria: z
    .enum(["PRODUTO", "COMERCIAL", "INFRAESTRUTURA", "JURIDICO", "FINANCEIRO"])
    .optional(),
  status: z.enum(["CONCLUIDO", "EM_ANDAMENTO"]).optional(),
  visivelNoPortal: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ marcoId: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { marcoId } = await params;
    const body = await request.json().catch(() => null);
    const parsed = patchMilestoneSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados do marco inválidos." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;
    const updateData: Prisma.OperationalMilestoneUpdateInput = {};
    if (data.dataMarco !== undefined) {
      updateData.dataMarco = parseDateInputToUTC(data.dataMarco);
    }
    if (data.titulo !== undefined) updateData.titulo = data.titulo;
    if (data.descricao !== undefined) updateData.descricao = data.descricao;
    if (data.categoria !== undefined) updateData.categoria = data.categoria;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.visivelNoPortal !== undefined) {
      updateData.visivelNoPortal = data.visivelNoPortal;
    }

    const updated = await prisma.operationalMilestone.update({
      where: { id: marcoId },
      data: updateData,
    });

    return NextResponse.json(
      { marco: updated },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      return NextResponse.json(
        { error: "Marco operacional não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("[api/admin/investidores/marcos/[marcoId] PATCH] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar marco operacional." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ marcoId: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { marcoId } = await params;
    await prisma.operationalMilestone.delete({ where: { id: marcoId } });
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
        { error: "Marco operacional não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error(
      "[api/admin/investidores/marcos/[marcoId] DELETE] Erro:",
      err
    );
    return NextResponse.json(
      { error: "Erro ao excluir marco operacional." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
