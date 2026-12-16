import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import {
  ContractAutomationError,
  generateOrReuseContractForClinic,
} from "@/lib/contract-automation";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const generateContractSchema = z.object({
  clinicId: z.string().min(1, "Informe a clínica."),
  startDate: z.string().optional().nullable(),
  fidelityMonths: z.coerce.number().int().min(1).max(60).optional().nullable(),
  setupInstallments: z.coerce.number().int().min(1).max(12).optional().nullable(),
  frdocPlusEnabled: z.boolean().optional(),
  frdocPlusMonthlyCents: z.coerce.number().int().min(0).optional(),
  frdocPlusSetupCents: z.coerce.number().int().min(0).optional(),
  reuseExisting: z.boolean().optional().default(false),
  statusMode: z.enum(["auto", "force_sent"]).optional(),
});

export async function GET(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const clinicId = searchParams.get("clinicId")?.trim();
    const includeCanceled = searchParams.get("includeCanceled") === "1";

    const contracts = await prisma.contract.findMany({
      where: {
        ...(clinicId ? { clinicId } : {}),
        ...(includeCanceled ? {} : { status: { not: "CANCELED" } }),
      },
      include: {
        clinic: {
          select: {
            id: true,
            name: true,
            legalName: true,
            cnpj: true,
            whatsapp: true,
            responsibleName: true,
          },
        },
        proposal: {
          select: {
            id: true,
            numero: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(
      { contracts },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/contracts GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao listar contratos." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => null);
    const parsed = generateContractSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
        { status: 400 }
      );
    }

    const {
      clinicId,
      startDate,
      fidelityMonths,
      setupInstallments,
      frdocPlusEnabled,
      frdocPlusMonthlyCents,
      frdocPlusSetupCents,
      reuseExisting,
      statusMode,
    } = parsed.data;

    const result = await generateOrReuseContractForClinic({
      clinicId,
      startDate,
      fidelityMonths,
      setupInstallments,
      frdocPlusEnabled,
      frdocPlusMonthlyCents,
      frdocPlusSetupCents,
      reuseExisting,
      statusMode: statusMode ?? (reuseExisting ? "auto" : "force_sent"),
    });

    return NextResponse.json(
      {
        contract: result.contract,
        summary: result.contractSummary,
        created: result.contractSummary.created,
        missingFields: result.contractSummary.missingFields,
        contractPath: result.contractSummary.contractPath,
        signPath: result.contractSummary.signPath,
        pdfPath: result.contractSummary.pdfPath,
      },
      { status: result.contractSummary.created ? 201 : 200 }
    );
  } catch (err) {
    if (err instanceof ContractAutomationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[api/contracts POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao gerar contrato congelado." },
      { status: 500 }
    );
  }
}
