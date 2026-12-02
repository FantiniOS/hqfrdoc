import { NextResponse } from "next/server";
import { requireAdminApiSession } from "@/lib/auth-server";
import { buildContractPayload, generateContractToken } from "@/lib/contract";
import { addOneYearUTC, getTodaySaoPaulo, parseDateInputToUTC } from "@/lib/format";
import { getOrCreateSettings } from "@/lib/hq-data";
import { calculateOfficialPricing } from "@/lib/pricing";
import { prisma } from "@/lib/prisma";
import {
  extractSetupInstallmentsFromForma,
  inferModalidadeCobranca,
} from "@/lib/proposta-pricing";

export const dynamic = "force-dynamic";

/**
 * Converte uma proposta ACEITA em contrato digital no módulo de contratos do HQ.
 * - Se já houver clínica vinculada (clienteId), atualiza seus parâmetros comerciais conforme a proposta aceita.
 * - Se for lead novo (clienteId nulo), cria o cadastro da clínica com os dados da proposta e vincula clienteId.
 * - Gera o snapshot congelado do contrato e retorna o caminho `/clinics/[id]/contract`.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;

    const [proposta, settings] = await Promise.all([
      prisma.propostaComercial.findUnique({ where: { id } }),
      getOrCreateSettings(),
    ]);

    if (!proposta) {
      return NextResponse.json(
        { error: "Proposta comercial não encontrada." },
        { status: 404 }
      );
    }

    if (proposta.status !== "ACEITA") {
      return NextResponse.json(
        {
          error:
            "Marque a proposta como Aceita antes de gerar o contrato digital.",
        },
        { status: 400 }
      );
    }

    const planTier = calculateOfficialPricing(proposta.quantidadeMedicos).tier;
    const modalidade = inferModalidadeCobranca(proposta.formaPagamentoSetup);
    const setupInstallments =
      modalidade === "ANUAL" || proposta.setupFinal === 0
        ? 1
        : extractSetupInstallmentsFromForma(proposta.formaPagamentoSetup);
    const today = parseDateInputToUTC(getTodaySaoPaulo().ymd);
    const fidelityMonths =
      modalidade === "ANUAL" ? 12 : settings.defaultFidelityMonths || 12;

    let clinic = proposta.clienteId
      ? await prisma.clinic.findUnique({ where: { id: proposta.clienteId } })
      : null;

    if (clinic) {
      clinic = await prisma.clinic.update({
        where: { id: clinic.id },
        data: {
          activeDoctors: proposta.quantidadeMedicos,
          planTier,
          isFounder: proposta.clinicaFundadora,
          setupFee: Number((proposta.setupFinal / 100).toFixed(2)),
          setupFeeCents: proposta.setupFinal,
          setupInstallments,
          monthlyFeeCents: proposta.mensalidadeFinal,
          dueDay: proposta.diaVencimento,
          contractStartDate: clinic.contractStartDate ?? today,
          fidelityMonths: clinic.fidelityMonths ?? fidelityMonths,
        },
      });
    } else {
      clinic = await prisma.clinic.create({
        data: {
          name: proposta.clinicaNome,
          legalName: proposta.clinicaNome,
          cnpj: proposta.clinicaCnpj,
          responsibleName: proposta.responsavelNome,
          legalRepName: proposta.responsavelNome,
          whatsapp: proposta.responsavelWhatsapp || "(00) 00000-0000",
          email: proposta.responsavelEmail,
          status: "ONBOARDING",
          activeDoctors: proposta.quantidadeMedicos,
          planTier,
          isFounder: proposta.clinicaFundadora,
          setupFee: Number((proposta.setupFinal / 100).toFixed(2)),
          setupFeeCents: proposta.setupFinal,
          setupInstallments,
          monthlyFeeCents: proposta.mensalidadeFinal,
          dueDay: proposta.diaVencimento,
          startDate: today,
          nextAdjustmentDate: addOneYearUTC(today),
          contractStartDate: today,
          fidelityMonths,
          contractStatus: "DRAFT",
          infraType: "ORACLE_ALWAYS_FREE",
          infraCostCents: 0,
          technicalNotes: `Originada da Proposta Comercial ${proposta.numero}.`,
          parceiroId: proposta.parceiroId ?? null,
        },
      });

      await prisma.propostaComercial.update({
        where: { id: proposta.id },
        data: { clienteId: clinic.id },
      });
    }

    // Gera contrato digital congelado pronto para revisão e envio
    const built = buildContractPayload(
      {
        ...clinic,
        contractStartDate: clinic.contractStartDate ?? today,
        fidelityMonths: clinic.fidelityMonths ?? fidelityMonths,
        setupInstallments,
      },
      settings
    );

    const token = generateContractToken();

    const [contract] = await prisma.$transaction([
      prisma.contract.create({
        data: {
          clinicId: clinic.id,
          token,
          status: "SENT",
          contentSnapshot: built.contentSnapshot,
          documentHash: built.documentHash,
          planSnapshot: built.planSnapshot,
          monthlyFeeSnapshot: built.monthlyFeeSnapshot,
          setupFeeSnapshot: built.setupFeeSnapshot,
          setupInstallments: built.setupInstallments,
          isFounderSnapshot: built.isFounderSnapshot,
          dueDaySnapshot: built.dueDaySnapshot,
          infraSnapshot: built.infraSnapshot,
          penaltyPctSnapshot: built.penaltyPctSnapshot,
          courtSnapshot: built.courtSnapshot,
          clinicLegalNameSnapshot: built.clinicLegalNameSnapshot,
          clinicCnpjSnapshot: built.clinicCnpjSnapshot,
          clinicSubdomainSnapshot: built.clinicSubdomainSnapshot,
          hqLegalNameSnapshot: built.hqLegalNameSnapshot,
          hqCnpjSnapshot: built.hqCnpjSnapshot,
          fidelityMonths: built.fidelityMonths,
          startDate: built.startDate,
          endDate: built.endDate,
        },
      }),
      prisma.clinic.update({
        where: { id: clinic.id },
        data: {
          contractStatus: "SENT",
          contractStartDate: built.startDate,
          fidelityMonths: built.fidelityMonths,
          setupInstallments: built.setupInstallments,
        },
      }),
    ]);

    return NextResponse.json(
      {
        clinicId: clinic.id,
        contractId: contract.id,
        contractPath: `/clinics/${clinic.id}/contract`,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[api/propostas/[id]/converter-contrato POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao converter proposta em contrato digital." },
      { status: 500 }
    );
  }
}
