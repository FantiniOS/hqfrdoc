import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { hashPassword, requireAdminApiSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { isValidUsername, normalizeUsername } from "@/lib/username";

export const dynamic = "force-dynamic";

const createUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Informe o nome completo do parceiro.")
    .max(140),
  username: z
    .string()
    .trim()
    .transform((val) => normalizeUsername(val))
    .refine((val) => isValidUsername(val), {
      message:
        "Nome de usuário inválido. Use 3 a 40 caracteres (letras minúsculas, números, ponto, hífen ou underline), sem espaços ou acentos.",
    }),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido.")
    .or(z.literal(""))
    .optional()
    .nullable(),
  password: z
    .string()
    .min(8, "A senha inicial deve ter pelo menos 8 caracteres.")
    .max(128),
  role: z.enum(["ADMIN", "PARCEIRO"]).default("PARCEIRO"),
  ativo: z.boolean().default(true),
});

export async function GET() {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const users = await prisma.user.findMany({
      orderBy: [{ role: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        role: true,
        ativo: true,
        createdAt: true,
        updatedAt: true,
        clinics: {
          select: {
            id: true,
            status: true,
            monthlyFeeCents: true,
          },
        },
        _count: {
          select: {
            clinics: true,
            propostas: true,
          },
        },
      },
    });

    const formatted = users.map((u) => {
      const activeClinics = u.clinics.filter((c) => c.status === "ACTIVE");
      const preCadastroCount = u.clinics.filter(
        (c) => c.status === "PRE_CADASTRO"
      ).length;
      const monthlyCommissionCents = activeClinics.reduce(
        (sum, c) => sum + Math.round(c.monthlyFeeCents * 0.15),
        0
      );

      return {
        id: u.id,
        name: u.name,
        username: u.username,
        email: u.email,
        role: u.role,
        ativo: u.ativo,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
        totalIndicacoes: u._count.clinics,
        totalPropostas: u._count.propostas,
        clinicasAtivasCount: activeClinics.length,
        preCadastroCount,
        monthlyCommissionCents,
      };
    });

    return NextResponse.json(
      { users: formatted },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/users GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao listar usuários e parceiros." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createUserSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dados do usuário inválidos.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Impede colisão com o usuário proprietário configurado em .env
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

    const passwordHash = hashPassword(data.password);

    const created = await prisma.user.create({
      data: {
        name: data.name,
        username: data.username,
        email: data.email?.trim() ? data.email.trim().toLowerCase() : null,
        passwordHash,
        role: data.role,
        ativo: data.ativo,
      },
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
      {
        user: {
          ...created,
          totalIndicacoes: 0,
          totalPropostas: 0,
          clinicasAtivasCount: 0,
          preCadastroCount: 0,
          monthlyCommissionCents: 0,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const targets = Array.isArray(err.meta?.target)
        ? err.meta.target.map(String)
        : [String(err.meta?.target ?? "")];
      const isEmailConflict = targets.some((t) => t.includes("email"));
      return NextResponse.json(
        {
          error: isEmailConflict
            ? "Já existe um usuário cadastrado com este e-mail."
            : "Já existe um usuário cadastrado com este nome de usuário.",
        },
        { status: 409 }
      );
    }
    console.error("[api/users POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao cadastrar usuário/parceiro." },
      { status: 500 }
    );
  }
}
