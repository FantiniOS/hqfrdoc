import { NextResponse } from "next/server";
import { z } from "zod";
import {
  hashPassword,
  requireInvestorApiSession,
  verifyPasswordHash,
} from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const changeInvestorPasswordSchema = z.object({
  currentPassword: z.string().min(1, "Informe sua senha atual."),
  newPassword: z
    .string()
    .min(8, "A nova senha deve ter pelo menos 8 caracteres.")
    .max(128, "A nova senha deve ter no máximo 128 caracteres."),
});

export async function POST(request: Request) {
  const { investorId, errorResponse } = await requireInvestorApiSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const parsed = changeInvestorPasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dados de senha inválidos.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const investor = await prisma.investor.findUnique({
      where: { id: investorId },
      select: { id: true, passwordHash: true, ativo: true },
    });

    if (!investor || !investor.ativo) {
      return NextResponse.json(
        { error: "Investidor não encontrado ou inativo." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const validCurrent = await verifyPasswordHash(
      parsed.data.currentPassword,
      investor.passwordHash
    );
    if (!validCurrent) {
      return NextResponse.json(
        { error: "Senha atual incorreta." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (parsed.data.currentPassword === parsed.data.newPassword) {
      return NextResponse.json(
        { error: "A nova senha deve ser diferente da senha atual." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    await prisma.investor.update({
      where: { id: investor.id },
      data: { passwordHash: hashPassword(parsed.data.newPassword) },
    });

    return NextResponse.json(
      { ok: true, message: "Senha alterada com sucesso." },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/investidor/alterar-senha POST] Erro:", err);
    return NextResponse.json(
      { error: "Não foi possível alterar sua senha no momento." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
