import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import { parseDateInputToUTC } from "@/lib/format";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const createMilestoneSchema = z.object({
  dataMarco: z.string().trim().min(8, "Informe a data do marco."),
  titulo: z.string().trim().min(2, "Informe o título do marco.").max(200),
  descricao: z.string().trim().min(2, "Informe a descrição do marco.").max(4000),
  categoria: z
    .enum(["PRODUTO", "COMERCIAL", "INFRAESTRUTURA", "JURIDICO", "FINANCEIRO"])
    .default("PRODUTO"),
  status: z.enum(["CONCLUIDO", "EM_ANDAMENTO"]).default("CONCLUIDO"),
  visivelNoPortal: z.boolean().default(true),
});

export async function GET() {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const marcos = await prisma.operationalMilestone.findMany({
      orderBy: [{ dataMarco: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json(
      { marcos },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores/marcos GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao listar marcos operacionais." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const parsed = createMilestoneSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados do marco inválidos." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const data = parsed.data;
    const created = await prisma.operationalMilestone.create({
      data: {
        dataMarco: parseDateInputToUTC(data.dataMarco),
        titulo: data.titulo,
        descricao: data.descricao,
        categoria: data.categoria,
        status: data.status,
        visivelNoPortal: data.visivelNoPortal,
      },
    });

    return NextResponse.json(
      { marco: created },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores/marcos POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao criar marco operacional." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
