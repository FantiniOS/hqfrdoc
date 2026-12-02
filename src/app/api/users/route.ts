import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { hashPassword, requireAdminApiSession } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const createUserSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome completo do usuário.").max(140),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("Informe um e-mail válido.")
    .max(160),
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
    const passwordHash = hashPassword(data.password);

    const created = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash,
        role: data.role,
        ativo: data.ativo,
      },
      select: {
        id: true,
        name: true,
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
      return NextResponse.json(
        { error: "Já existe um usuário cadastrado com este e-mail." },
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
