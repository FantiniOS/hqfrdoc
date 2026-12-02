import { NextResponse } from "next/server";
import { forbiddenResponse, requireApiSession } from "@/lib/auth-server";
import { dateToInputYMD } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import { generatePropostaPdfBytes } from "@/lib/proposta-pdf";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const proposta = await prisma.propostaComercial.findUnique({
      where: { id },
    });

    if (!proposta) {
      return NextResponse.json(
        { error: "Proposta comercial não encontrada." },
        { status: 404 }
      );
    }

    if (
      session.role === "PARCEIRO" &&
      (!session.uid || proposta.parceiroId !== session.uid)
    ) {
      return forbiddenResponse(
        "Acesso negado. Você só pode baixar o PDF das suas próprias propostas."
      );
    }

    const pdfBytes = await generatePropostaPdfBytes(proposta);
    const { searchParams } = new URL(request.url);
    const inlinePreview = searchParams.get("inline") === "1";

    const safeClinicSlug = proposta.clinicaNome
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 42);

    const dateStr = dateToInputYMD(proposta.dataEmissao) || "2026-01-01";
    const filename = `Proposta_FRdoc_${safeClinicSlug || proposta.numero}_${dateStr}.pdf`;

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${
          inlinePreview ? "inline" : "attachment"
        }; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[api/propostas/[id]/pdf GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao gerar PDF da proposta comercial." },
      { status: 500 }
    );
  }
}
