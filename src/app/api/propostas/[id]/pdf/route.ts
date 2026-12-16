import { NextResponse } from "next/server";
import { forbiddenResponse, requireApiSession } from "@/lib/auth-server";
import { dateToInputYMD } from "@/lib/format";
import { prisma } from "@/lib/prisma";
import {
  generatePropostaPdfBytes,
  type PdfPropostaRecord,
} from "@/lib/proposta-pdf";
import {
  calcularPropostaFRdoc,
  inferModalidadeCobranca,
  normalizeServicosOpcionais,
} from "@/lib/proposta-pricing";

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
      select: {
        id: true,
        numero: true,
        parceiroId: true,
        clinicaNome: true,
        clinicaCnpj: true,
        responsavelNome: true,
        responsavelCargo: true,
        responsavelEmail: true,
        responsavelWhatsapp: true,
        dataEmissao: true,
        validadeDias: true,
        status: true,
        faixa: true,
        quantidadeMedicos: true,
        clinicaFundadora: true,
        setupTabela: true,
        setupFinal: true,
        mensalidadeBase: true,
        mensalidadeFinal: true,
        frdocPlusEnabled: true,
        frdocPlusMonthlyCents: true,
        frdocPlusSetupCents: true,
        formaPagamentoSetup: true,
        diaVencimento: true,
        servicosOpcionais: true,
        observacoesComerciais: true,
      },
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

    const frdocPlusEnabled = Boolean(proposta.frdocPlusEnabled);
    const frdocPlusMonthlyCents = frdocPlusEnabled
      ? Math.max(0, Math.round(proposta.frdocPlusMonthlyCents ?? 0))
      : 0;
    const frdocPlusSetupCents = frdocPlusEnabled
      ? Math.max(0, Math.round(proposta.frdocPlusSetupCents ?? 0))
      : 0;

    const baseSetupFinalCents = Math.max(
      0,
      proposta.setupFinal - frdocPlusSetupCents
    );
    const baseMensalidadeFinalCents = Math.max(
      0,
      proposta.mensalidadeFinal - frdocPlusMonthlyCents
    );

    const modalidade = inferModalidadeCobranca(proposta.formaPagamentoSetup);
    const servicosOpcionais = normalizeServicosOpcionais(
      proposta.servicosOpcionais
    );

    const calc = calcularPropostaFRdoc({
      quantidadeMedicos: proposta.quantidadeMedicos,
      modalidade,
      clinicaFundadora: proposta.clinicaFundadora,
      setupFinalOverrideCents: baseSetupFinalCents,
      mensalidadeFinalOverrideCents: baseMensalidadeFinalCents,
      frdocPlusEnabled,
      frdocPlusMonthlyCents,
      frdocPlusSetupCents,
      servicosOpcionais,
    });

    const pdfRecord: PdfPropostaRecord = {
      id: proposta.id,
      numero: proposta.numero,
      clinicaNome: proposta.clinicaNome,
      clinicaCnpj: proposta.clinicaCnpj,
      responsavelNome: proposta.responsavelNome,
      responsavelCargo: proposta.responsavelCargo,
      responsavelEmail: proposta.responsavelEmail,
      responsavelWhatsapp: proposta.responsavelWhatsapp,
      dataEmissao: proposta.dataEmissao,
      validadeDias: proposta.validadeDias,
      status: proposta.status,
      faixa: proposta.faixa,
      quantidadeMedicos: proposta.quantidadeMedicos,
      clinicaFundadora: proposta.clinicaFundadora,
      setupTabela: proposta.setupTabela,
      setupFinal: calc.setupFinalCents,
      mensalidadeBase: proposta.mensalidadeBase,
      mensalidadeFinal: calc.mensalidadeFinalCents,
      frdocPlusEnabled: calc.frdocPlusEnabled,
      frdocPlusMonthlyCents: calc.frdocPlusMonthlyCents,
      frdocPlusSetupCents: calc.frdocPlusSetupCents,
      formaPagamentoSetup: proposta.formaPagamentoSetup,
      diaVencimento: proposta.diaVencimento,
      servicosOpcionais,
      observacoesComerciais: proposta.observacoesComerciais,
    };

    const pdfBytes = await generatePropostaPdfBytes(pdfRecord, calc);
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
