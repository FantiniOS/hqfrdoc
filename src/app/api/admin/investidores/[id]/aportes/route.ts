import { NextResponse } from "next/server";
import type { ContributionStatus } from "@prisma/client";
import { requireAdminApiSession } from "@/lib/auth-server";
import { parseDateInputToUTC } from "@/lib/format";
import { validateUploadedInvestorFile } from "@/lib/investor-files";
import { decimalToNumber, parseDecimalInput } from "@/lib/investors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id: investorId } = await params;
    const investor = await prisma.investor.findUnique({
      where: { id: investorId },
      select: { id: true },
    });
    if (!investor) {
      return NextResponse.json(
        { error: "Investidor não encontrado." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const formData = await request.formData();
    const dataAporteStr = String(formData.get("dataAporte") ?? "").trim();
    const valorStr = String(formData.get("valor") ?? "").trim();
    const descricao = String(formData.get("descricao") ?? "").trim();
    const statusRaw = String(formData.get("status") ?? "CONFIRMADO").trim();
    const comprovanteEntry = formData.get("comprovante");

    if (!dataAporteStr) {
      return NextResponse.json(
        { error: "Informe a data do aporte." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsedValor = parseDecimalInput(valorStr, {
      allowZero: false,
      max: 999_999_999_999,
    });
    if (!parsedValor) {
      return NextResponse.json(
        { error: "Informe um valor de aporte válido maior que zero." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (descricao.length < 2 || descricao.length > 300) {
      return NextResponse.json(
        { error: "Informe uma descrição para o aporte (2 a 300 caracteres)." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const status: ContributionStatus =
      statusRaw === "PREVISTO" ? "PREVISTO" : "CONFIRMADO";

    const validatedFile = await validateUploadedInvestorFile(comprovanteEntry);
    if (!validatedFile.ok) {
      return NextResponse.json(
        { error: validatedFile.error },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const created = await prisma.investorContribution.create({
      data: {
        investorId,
        dataAporte: parseDateInputToUTC(dataAporteStr),
        valor: parsedValor,
        descricao,
        status,
        comprovanteNome: validatedFile.file?.nome ?? null,
        comprovanteMime: validatedFile.file?.mime ?? null,
        comprovanteDados: validatedFile.file?.dados ?? null,
      },
      select: {
        id: true,
        investorId: true,
        dataAporte: true,
        valor: true,
        descricao: true,
        status: true,
        comprovanteNome: true,
        comprovanteMime: true,
        createdAt: true,
      },
    });

    return NextResponse.json(
      {
        aporte: {
          ...created,
          valor: decimalToNumber(created.valor),
          temComprovante: Boolean(
            created.comprovanteNome && created.comprovanteMime
          ),
          comprovanteUrl:
            created.comprovanteNome && created.comprovanteMime
              ? `/api/admin/investidores/arquivos/aporte/${created.id}`
              : null,
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores/[id]/aportes POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao registrar aporte." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
