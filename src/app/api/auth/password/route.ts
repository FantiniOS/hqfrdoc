import { NextResponse } from "next/server";
import { z } from "zod";
import {
  hashPassword,
  requireApiSession,
  verifyPasswordHash,
} from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Informe sua senha atual."),
  newPassword: z
    .string()
    .min(8, "A nova senha deve ter pelo menos 8 caracteres.")
    .max(128),
});

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    if (session.isEnvOwner || !session.uid) {
      return NextResponse.json(
        {
          error:
            "A senha do proprietário configurado via variáveis de ambiente deve ser alterada em HQ_ADMIN_PASSWORD_HASH.",
        },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dados de senha inválidos.",
        },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: session.uid },
      select: { id: true, passwordHash: true, ativo: true },
    });

    if (!user || !user.ativo) {
      return NextResponse.json(
        { error: "Usuário não encontrado ou inativo." },
        { status: 403 }
      );
    }

    const validCurrent = await verifyPasswordHash(
      parsed.data.currentPassword,
      user.passwordHash
    );
    if (!validCurrent) {
      return NextResponse.json(
        { error: "Senha atual incorreta." },
        { status: 400 }
      );
    }

    if (parsed.data.currentPassword === parsed.data.newPassword) {
      return NextResponse.json(
        { error: "A nova senha deve ser diferente da senha atual." },
        { status: 400 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(parsed.data.newPassword) },
    });

    return NextResponse.json(
      { ok: true, message: "Senha atualizada com sucesso." },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/auth/password POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao alterar senha." },
      { status: 500 }
    );
  }
}
