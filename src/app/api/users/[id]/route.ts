import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { hashPassword, requireAdminApiSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { isValidUsername, normalizeUsername } from "@/lib/username";

export const dynamic = "force-dynamic";

const patchUserSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  username: z
    .string()
    .trim()
    .transform((val) => normalizeUsername(val))
    .refine((val) => isValidUsername(val), {
      message:
        "Nome de usuário inválido. Use 3 a 40 caracteres (letras minúsculas, números, ponto, hífen ou underline).",
    })
    .optional(),
  role: z.enum(["ADMIN", "PARCEIRO"]).optional(),
  ativo: z.boolean().optional(),
  newPassword: z
    .string()
    .min(8, "A nova senha deve ter pelo menos 8 caracteres.")
    .max(128)
    .optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);
    const parsed = patchUserSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "Dados de atualização inválidos.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Evita auto-desativação acidental de um admin logado via DB
    if (session.uid && session.uid === id && data.ativo === false) {
      return NextResponse.json(
        {
          error:
            "Você não pode desativar o seu próprio acesso de administrador.",
        },
        { status: 400 }
      );
    }

    if (data.username !== undefined) {
      const envAdminUser = process.env.HQ_ADMIN_USER?.trim() ?? "";
      if (
        envAdminUser &&
        (data.username === envAdminUser.toLowerCase() ||
          data.username === normalizeUsername(envAdminUser))
      ) {
        return NextResponse.json(
          {
            error:
              "Este nome de usuário é reservado ao administrador principal do HQ.",
          },
          { status: 409 }
        );
      }
    }

    const updateData: Prisma.UserUpdateInput = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.username !== undefined) updateData.username = data.username;
    if (data.role !== undefined) updateData.role = data.role;
    if (data.ativo !== undefined) updateData.ativo = data.ativo;
    if (data.newPassword !== undefined) {
      updateData.passwordHash = hashPassword(data.newPassword);
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: "Informe ao menos um campo para atualizar." },
        { status: 400 }
      );
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        ativo: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json(
      { user: updated },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        return NextResponse.json(
          { error: "Já existe um usuário cadastrado com este nome de usuário." },
          { status: 409 }
        );
      }
      if (err.code === "P2025") {
        return NextResponse.json(
          { error: "Usuário não encontrado." },
          { status: 404 }
        );
      }
    }
    console.error("[api/users/[id] PATCH] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar usuário." },
      { status: 500 }
    );
  }
}
