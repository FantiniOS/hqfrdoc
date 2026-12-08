import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  getClearSessionCookieOptions,
} from "@/lib/auth";
import {
  hashPassword,
  requireApiSession,
  verifyOwnerCredentials,
  verifyPasswordHash,
} from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { normalizeUsername } from "@/lib/username";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({
        required_error: "Informe sua senha atual.",
        invalid_type_error: "Informe sua senha atual.",
      })
      .min(1, "Informe sua senha atual.")
      .max(128, "Senha atual inválida."),
    newPassword: z
      .string({
        required_error: "Informe a nova senha.",
        invalid_type_error: "Informe a nova senha.",
      })
      .min(8, "A nova senha deve ter no mínimo 8 caracteres.")
      .max(128, "A nova senha deve ter no máximo 128 caracteres.")
      .refine(
        (val) => /\p{L}/u.test(val) && /\d/.test(val),
        "A nova senha deve conter letras e números."
      ),
    confirmPassword: z
      .string({
        required_error: "Confirme a nova senha.",
        invalid_type_error: "Confirme a nova senha.",
      })
      .min(1, "Confirme a nova senha.")
      .max(128, "Confirmação de senha inválida."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "A confirmação da nova senha não confere.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "A nova senha deve ser diferente da senha atual.",
    path: ["newPassword"],
  });

async function invalidCurrentPasswordResponse() {
  // Pequeno atraso para dificultar tentativas automatizadas
  await new Promise((resolve) => setTimeout(resolve, 200));
  return NextResponse.json(
    { error: "Senha atual incorreta." },
    { status: 400, headers: NO_STORE_HEADERS }
  );
}

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dados de senha inválidos.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { currentPassword, newPassword } = parsed.data;

    if (!session.isEnvOwner && session.uid) {
      const user = await prisma.user.findUnique({
        where: { id: session.uid },
        select: { id: true, passwordHash: true, ativo: true },
      });

      if (!user || !user.ativo) {
        return NextResponse.json(
          { error: "Não foi possível validar sua conta." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      const validCurrent = await verifyPasswordHash(
        currentPassword,
        user.passwordHash
      );
      if (!validCurrent) {
        return invalidCurrentPasswordResponse();
      }

      const nextHash = hashPassword(newPassword);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: nextHash },
      });
    } else {
      // Conta proprietária autenticada via .env: valida a senha atual e persiste a nova
      // credencial no registro ADMIN em User (sem alterar .env nem o schema do banco).
      const ownerUsername =
        normalizeUsername(session.sub) || session.sub.trim().toLowerCase();

      if (!ownerUsername) {
        return NextResponse.json(
          { error: "Não foi possível identificar a conta autenticada." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const existingOwner = await prisma.user.findUnique({
        where: { username: ownerUsername },
        select: { id: true, passwordHash: true, ativo: true },
      });

      if (existingOwner) {
        if (!existingOwner.ativo) {
          return NextResponse.json(
            { error: "Não foi possível validar sua conta." },
            { status: 403, headers: NO_STORE_HEADERS }
          );
        }

        const validCurrent = await verifyPasswordHash(
          currentPassword,
          existingOwner.passwordHash
        );
        if (!validCurrent) {
          return invalidCurrentPasswordResponse();
        }

        const nextHash = hashPassword(newPassword);
        await prisma.user.update({
          where: { id: existingOwner.id },
          data: { passwordHash: nextHash },
        });
      } else {
        const ownerCheck = await verifyOwnerCredentials(
          session.sub,
          currentPassword
        );
        if (!ownerCheck.ok) {
          return invalidCurrentPasswordResponse();
        }

        const nextHash = hashPassword(newPassword);
        await prisma.user.create({
          data: {
            name: session.name || session.sub,
            username: ownerUsername,
            email: null,
            passwordHash: nextHash,
            role: "ADMIN",
            ativo: true,
          },
        });
      }
    }

    const response = NextResponse.json(
      {
        ok: true,
        message:
          "Senha atualizada com sucesso. Redirecionando para um novo login...",
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
    response.cookies.set(SESSION_COOKIE_NAME, "", getClearSessionCookieOptions());
    return response;
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Não foi possível concluir a alteração de senha. Tente novamente." },
        { status: 409, headers: NO_STORE_HEADERS }
      );
    }

    console.error(
      "[api/auth/password POST] Falha ao processar alteração de senha."
    );
    return NextResponse.json(
      { error: "Não foi possível atualizar a senha no momento." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
