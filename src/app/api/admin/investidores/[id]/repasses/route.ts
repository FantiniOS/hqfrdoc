import { NextResponse } from "next/server";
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
    const dataRepasseStr = String(formData.get("dataRepasse") ?? "").trim();
    const valorStr = String(formData.get("valor") ?? "").trim();
    const referencia = String(formData.get("referencia") ?? "").trim();
    const comprovanteEntry = formData.get("comprovante");

    if (!dataRepasseStr) {
      return NextResponse.json(
        { error: "Informe a data do repasse." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const parsedValor = parseDecimalInput(valorStr, {
      allowZero: false,
      max: 999_999_999_999,
    });
    if (!parsedValor) {
      return NextResponse.json(
        { error: "Informe um valor de repasse válido maior que zero." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (referencia.length < 2 || referencia.length > 300) {
      return NextResponse.json(
        {
          error:
            "Informe a referência do repasse (ex.: Repasse Q1 / Amortização).",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const validatedFile = await validateUploadedInvestorFile(comprovanteEntry);
    if (!validatedFile.ok) {
      return NextResponse.json(
        { error: validatedFile.error },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const created = await prisma.investorPayout.create({
      data: {
        investorId,
        dataRepasse: parseDateInputToUTC(dataRepasseStr),
        valor: parsedValor,
        referencia,
        comprovanteNome: validatedFile.file?.nome ?? null,
        comprovanteMime: validatedFile.file?.mime ?? null,
        comprovanteDados: validatedFile.file?.dados ?? null,
      },
      select: {
        id: true,
        investorId: true,
        dataRepasse: true,
        valor: true,
        referencia: true,
        comprovanteNome: true,
        comprovanteMime: true,
        createdAt: true,
      },
    });

    return NextResponse.json(
      {
        repasse: {
          ...created,
          valor: decimalToNumber(created.valor),
          temComprovante: Boolean(
            created.comprovanteNome && created.comprovanteMime
          ),
          comprovanteUrl:
            created.comprovanteNome && created.comprovanteMime
              ? `/api/admin/investidores/arquivos/repasse/${created.id}`
              : null,
        },
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/admin/investidores/[id]/repasses POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao registrar repasse." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
