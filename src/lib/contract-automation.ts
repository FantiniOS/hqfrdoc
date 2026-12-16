import { Prisma, type Clinic, type Contract, type PropostaComercial } from "@prisma/client";
import {
  buildContractPayload,
  generateContractToken,
  type ContractGenerationSummary,
  type ContractProposalContext,
  type ContractSettingsInput,
  type MissingFieldItem,
} from "@/lib/contract";
import {
  addOneYearUTC,
  getTodaySaoPaulo,
  parseDateInputToUTC,
} from "@/lib/format";
import { getOrCreateSettings } from "@/lib/hq-data";
import { generateUniquePresentationSlug } from "@/lib/presentation-server";
import { calculateOfficialPricing } from "@/lib/pricing";
import { prisma } from "@/lib/prisma";
import {
  extractSetupInstallmentsFromForma,
  inferModalidadeCobranca,
  normalizeServicosOpcionais,
} from "@/lib/proposta-pricing";

export type { ContractGenerationSummary };

export class ContractAutomationError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "ContractAutomationError";
    this.status = status;
  }
}

export function normalizeCnpjDigits(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\D/g, "");
}

export function formatCnpjMask(digits: string): string {
  if (digits.length !== 14) return digits;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function buildProposalContractContext(
  proposta: Pick<
    PropostaComercial,
    | "numero"
    | "formaPagamentoSetup"
    | "quantidadeMedicos"
    | "setupTabela"
    | "setupFinal"
    | "mensalidadeBase"
    | "mensalidadeFinal"
    | "frdocPlusEnabled"
    | "frdocPlusMonthlyCents"
    | "frdocPlusSetupCents"
    | "clinicaFundadora"
    | "responsavelCargo"
    | "servicosOpcionais"
    | "observacoesComerciais"
  >
): ContractProposalContext {
  return {
    numero: proposta.numero,
    modalidade: inferModalidadeCobranca(proposta.formaPagamentoSetup),
    quantidadeMedicos: proposta.quantidadeMedicos,
    setupTabelaCents: proposta.setupTabela,
    setupFinalCents: proposta.setupFinal,
    mensalidadeBaseCents: proposta.mensalidadeBase,
    mensalidadeFinalCents: proposta.mensalidadeFinal,
    frdocPlusEnabled: proposta.frdocPlusEnabled,
    frdocPlusMonthlyCents: proposta.frdocPlusEnabled
      ? proposta.frdocPlusMonthlyCents
      : 0,
    frdocPlusSetupCents: proposta.frdocPlusEnabled
      ? proposta.frdocPlusSetupCents
      : 0,
    formaPagamentoSetup: proposta.formaPagamentoSetup,
    clinicaFundadora: proposta.clinicaFundadora,
    responsavelCargo: proposta.responsavelCargo,
    servicosOpcionais: normalizeServicosOpcionais(proposta.servicosOpcionais),
    observacoesComerciais: proposta.observacoesComerciais,
  };
}

export function toContractGenerationSummary(params: {
  contract: Contract;
  clinicName: string;
  proposalNumero?: string | null;
  created: boolean;
  missingFields: MissingFieldItem[];
}): ContractGenerationSummary {
  const { contract, clinicName, proposalNumero = null, created, missingFields } =
    params;

  return {
    id: contract.id,
    clinicId: contract.clinicId,
    clinicName,
    proposalId: contract.proposalId ?? null,
    proposalNumero,
    token: contract.token,
    status: contract.status,
    planSnapshot: contract.planSnapshot,
    monthlyFeeSnapshot: contract.monthlyFeeSnapshot,
    setupFeeSnapshot: contract.setupFeeSnapshot,
    frdocPlusEnabledSnapshot: contract.frdocPlusEnabledSnapshot,
    frdocPlusMonthlySnapshot: contract.frdocPlusMonthlySnapshot,
    frdocPlusSetupSnapshot: contract.frdocPlusSetupSnapshot,
    setupInstallments: contract.setupInstallments,
    fidelityMonths: contract.fidelityMonths,
    startDate: contract.startDate.toISOString(),
    endDate: contract.endDate.toISOString(),
    documentHash: contract.documentHash,
    contractPath: `/clinics/${contract.clinicId}/contract`,
    signPath: `/assinar/${contract.token}`,
    pdfPath: `/api/contracts/${contract.id}/pdf`,
    created,
    missingFields,
  };
}

async function findExistingClinicForProposal(
  tx: Prisma.TransactionClient,
  proposta: PropostaComercial
): Promise<Clinic | null> {
  // 1. Vínculo explícito por clienteId
  if (proposta.clienteId) {
    const byId = await tx.clinic.findUnique({
      where: { id: proposta.clienteId },
    });
    if (byId) return byId;
  }

  // 2. Deduplicação por CNPJ (normalizado com e sem máscara)
  const rawCnpj = proposta.clinicaCnpj?.trim() ?? "";
  const cnpjDigits = normalizeCnpjDigits(rawCnpj);
  if (cnpjDigits.length === 14) {
    const candidates = Array.from(
      new Set([rawCnpj, cnpjDigits, formatCnpjMask(cnpjDigits)].filter(Boolean))
    );
    const directMatch = await tx.clinic.findFirst({
      where: { cnpj: { in: candidates } },
      orderBy: { createdAt: "asc" },
    });
    if (directMatch) return directMatch;

    // Fallback defensivo caso exista pontuação/espaçamento não padrão no CNPJ salvo
    const clinicsWithCnpj = await tx.clinic.findMany({
      where: { cnpj: { not: null } },
      select: { id: true, cnpj: true },
      orderBy: { createdAt: "asc" },
    });
    const matchedEntry = clinicsWithCnpj.find(
      (c) => normalizeCnpjDigits(c.cnpj) === cnpjDigits
    );
    if (matchedEntry) {
      const fullClinic = await tx.clinic.findUnique({
        where: { id: matchedEntry.id },
      });
      if (fullClinic) return fullClinic;
    }
  }

  // 3. Deduplicação por e-mail (case-insensitive)
  const email = proposta.responsavelEmail?.trim();
  if (email) {
    const byEmail = await tx.clinic.findFirst({
      where: {
        email: { equals: email, mode: "insensitive" },
      },
      orderBy: { createdAt: "asc" },
    });
    if (byEmail) return byEmail;
  }

  return null;
}

export async function createContractRecordForClinicInTx(
  tx: Prisma.TransactionClient,
  clinic: Clinic,
  settings: ContractSettingsInput,
  options: {
    proposalId?: string | null;
    proposalContext?: ContractProposalContext | null;
    statusMode: "auto" | "force_sent";
    startDateOverride?: Date | null;
    fidelityMonthsOverride?: number | null;
    setupInstallmentsOverride?: number | null;
    cancelPreviousUnsigned?: boolean;
  }
): Promise<{
  contract: Contract;
  clinic: Clinic;
  missingFields: MissingFieldItem[];
}> {
  let effectiveProposalId = options.proposalId ?? null;
  let effectiveProposalContext = options.proposalContext ?? null;

  if (options.cancelPreviousUnsigned) {
    const previousUnsigned = await tx.contract.findMany({
      where: {
        clinicId: clinic.id,
        status: { in: ["DRAFT", "SENT"] },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, proposalId: true },
    });

    if (!effectiveProposalId) {
      const inherited = previousUnsigned.find((c) => Boolean(c.proposalId));
      if (inherited?.proposalId) {
        effectiveProposalId = inherited.proposalId;
      }
    }

    if (previousUnsigned.length > 0) {
      await tx.contract.updateMany({
        where: {
          id: { in: previousUnsigned.map((c) => c.id) },
        },
        data: { status: "CANCELED" },
      });
    }
  }

  if (effectiveProposalId && !effectiveProposalContext) {
    const linkedProposal = await tx.propostaComercial.findUnique({
      where: { id: effectiveProposalId },
    });
    if (linkedProposal) {
      effectiveProposalContext = buildProposalContractContext(linkedProposal);
    }
  }

  const effectiveContractStart =
    options.startDateOverride ?? clinic.contractStartDate ?? clinic.startDate;
  const effectiveFidelity =
    options.fidelityMonthsOverride ??
    clinic.fidelityMonths ??
    settings.defaultFidelityMonths ??
    12;
  const effectiveInstallments =
    options.setupInstallmentsOverride ?? clinic.setupInstallments ?? 1;

  const built = buildContractPayload(
    {
      ...clinic,
      contractStartDate: effectiveContractStart,
      fidelityMonths: effectiveFidelity,
      setupInstallments: effectiveInstallments,
    },
    settings,
    effectiveProposalContext
  );

  const nextStatus =
    options.statusMode === "force_sent"
      ? "SENT"
      : built.missingFields.length > 0
        ? "DRAFT"
        : "SENT";

  const token = generateContractToken();

  const contract = await tx.contract.create({
    data: {
      clinicId: clinic.id,
      proposalId: effectiveProposalId,
      token,
      status: nextStatus,
      contentSnapshot: built.contentSnapshot,
      documentHash: built.documentHash,
      planSnapshot: built.planSnapshot,
      monthlyFeeSnapshot: built.monthlyFeeSnapshot,
      setupFeeSnapshot: built.setupFeeSnapshot,
      frdocPlusEnabledSnapshot: built.frdocPlusEnabledSnapshot,
      frdocPlusMonthlySnapshot: built.frdocPlusMonthlySnapshot,
      frdocPlusSetupSnapshot: built.frdocPlusSetupSnapshot,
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
  });

  const updatedClinic = await tx.clinic.update({
    where: { id: clinic.id },
    data: {
      contractStatus: nextStatus,
      contractStartDate: built.startDate,
      fidelityMonths: built.fidelityMonths,
      setupInstallments: built.setupInstallments,
    },
  });

  return {
    contract,
    clinic: updatedClinic,
    missingFields: built.missingFields,
  };
}

/**
 * Gatilho 1 — Aprovação de Proposta Comercial (Proposal -> Clinic + Contract).
 * Totalmente idempotente:
 * - Se já houver contrato não cancelado vinculado à proposta (`proposalId`), reutiliza sem duplicar.
 * - Vincula/atualiza clínica existente por `clienteId`, CNPJ ou e-mail antes de criar nova clínica.
 * - Preserva integralmente colunas de provisionamento multi-tenant (`platformTenantId`, `platformSlug`, etc.).
 */
export async function ensureContractForProposal(proposalId: string): Promise<{
  clinic: Clinic;
  contract: Contract;
  contractSummary: ContractGenerationSummary;
}> {
  const settings = await getOrCreateSettings();

  const execute = async () =>
    prisma.$transaction(async (tx) => {
      const proposta = await tx.propostaComercial.findUnique({
        where: { id: proposalId },
      });

      if (!proposta) {
        throw new ContractAutomationError(
          "Proposta comercial não encontrada.",
          404
        );
      }

      if (proposta.status !== "ACEITA") {
        throw new ContractAutomationError(
          "Marque a proposta como Aceita antes de gerar o contrato digital.",
          400
        );
      }

      const proposalContext = buildProposalContractContext(proposta);

      // 1. Trava de idempotência / anti-duplicidade por proposta
      const existingContract = await tx.contract.findFirst({
        where: {
          proposalId: proposta.id,
          status: { not: "CANCELED" },
        },
        orderBy: { createdAt: "desc" },
        include: { clinic: true },
      });

      if (existingContract) {
        if (!proposta.clienteId || proposta.clienteId !== existingContract.clinicId) {
          await tx.propostaComercial.update({
            where: { id: proposta.id },
            data: { clienteId: existingContract.clinicId },
          });
        }

        const preview = buildContractPayload(
          existingContract.clinic,
          settings,
          proposalContext
        );

        return {
          clinic: existingContract.clinic,
          contract: existingContract,
          contractSummary: toContractGenerationSummary({
            contract: existingContract,
            clinicName: existingContract.clinic.name,
            proposalNumero: proposta.numero,
            created: false,
            missingFields: preview.missingFields,
          }),
        };
      }

      // 2. Herança dos parâmetros comerciais oficiais da proposta
      const planTier = calculateOfficialPricing(proposta.quantidadeMedicos).tier;
      const modalidade = proposalContext.modalidade;
      const setupInstallments =
        modalidade === "ANUAL" || proposta.setupFinal === 0
          ? 1
          : extractSetupInstallmentsFromForma(proposta.formaPagamentoSetup);
      const today = parseDateInputToUTC(getTodaySaoPaulo().ymd);
      const fidelityMonths =
        modalidade === "ANUAL" ? 12 : settings.defaultFidelityMonths || 12;
      const inheritedFrdocPlusEnabled = Boolean(proposta.frdocPlusEnabled);
      const inheritedFrdocPlusMonthlyCents = inheritedFrdocPlusEnabled
        ? Math.max(0, proposta.frdocPlusMonthlyCents)
        : 0;
      const inheritedFrdocPlusSetupCents = inheritedFrdocPlusEnabled
        ? Math.max(0, proposta.frdocPlusSetupCents)
        : 0;

      // 3. Resolução / atualização da clínica sem duplicar por CNPJ ou e-mail
      let clinic = await findExistingClinicForProposal(tx, proposta);

      if (clinic) {
        const shouldFillWhatsapp =
          (!clinic.whatsapp?.trim() ||
            clinic.whatsapp.trim() === "(00) 00000-0000") &&
          Boolean(proposta.responsavelWhatsapp?.trim());

        const ensuredPresentationSlug =
          clinic.presentationSlug ||
          (await generateUniquePresentationSlug(tx, clinic.name, clinic.id));

        clinic = await tx.clinic.update({
          where: { id: clinic.id },
          data: {
            legalName: clinic.legalName || proposta.clinicaNome,
            presentationSlug: ensuredPresentationSlug,
            cnpj: clinic.cnpj || proposta.clinicaCnpj || null,
            legalRepName: clinic.legalRepName || proposta.responsavelNome,
            email: clinic.email || proposta.responsavelEmail || null,
            whatsapp: shouldFillWhatsapp
              ? proposta.responsavelWhatsapp!.trim()
              : clinic.whatsapp,
            activeDoctors: proposta.quantidadeMedicos,
            planTier,
            isFounder: proposta.clinicaFundadora,
            setupFee: Number((proposta.setupFinal / 100).toFixed(2)),
            setupFeeCents: proposta.setupFinal,
            setupInstallments,
            monthlyFeeCents: proposta.mensalidadeFinal,
            frdocPlusEnabled: inheritedFrdocPlusEnabled,
            frdocPlusMonthlyCents: inheritedFrdocPlusMonthlyCents,
            frdocPlusSetupCents: inheritedFrdocPlusSetupCents,
            dueDay: proposta.diaVencimento,
            contractStartDate: clinic.contractStartDate ?? today,
            fidelityMonths:
              modalidade === "ANUAL"
                ? 12
                : (clinic.fidelityMonths ?? fidelityMonths),
            parceiroId: clinic.parceiroId ?? proposta.parceiroId ?? null,
          },
        });

        if (proposta.clienteId !== clinic.id) {
          await tx.propostaComercial.update({
            where: { id: proposta.id },
            data: { clienteId: clinic.id },
          });
        }
      } else {
        const presentationSlug = await generateUniquePresentationSlug(
          tx,
          proposta.clinicaNome
        );

        clinic = await tx.clinic.create({
          data: {
            name: proposta.clinicaNome,
            legalName: proposta.clinicaNome,
            presentationSlug,
            presentationConfig: { ativo: true } as Prisma.InputJsonValue,
            cnpj: proposta.clinicaCnpj?.trim() || null,
            responsibleName: proposta.responsavelNome,
            legalRepName: proposta.responsavelNome,
            whatsapp: proposta.responsavelWhatsapp?.trim() || "(00) 00000-0000",
            email: proposta.responsavelEmail?.trim() || null,
            status: "ONBOARDING",
            activeDoctors: proposta.quantidadeMedicos,
            planTier,
            isFounder: proposta.clinicaFundadora,
            setupFee: Number((proposta.setupFinal / 100).toFixed(2)),
            setupFeeCents: proposta.setupFinal,
            setupInstallments,
            monthlyFeeCents: proposta.mensalidadeFinal,
            frdocPlusEnabled: inheritedFrdocPlusEnabled,
            frdocPlusMonthlyCents: inheritedFrdocPlusMonthlyCents,
            frdocPlusSetupCents: inheritedFrdocPlusSetupCents,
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

        await tx.propostaComercial.update({
          where: { id: proposta.id },
          data: { clienteId: clinic.id },
        });
      }

      // 4. Geração do contrato congelado vinculado à proposta e à clínica
      const createdResult = await createContractRecordForClinicInTx(
        tx,
        clinic,
        settings,
        {
          proposalId: proposta.id,
          proposalContext,
          statusMode: "auto",
          startDateOverride: clinic.contractStartDate ?? today,
          fidelityMonthsOverride:
            modalidade === "ANUAL"
              ? 12
              : (clinic.fidelityMonths ?? fidelityMonths),
          setupInstallmentsOverride: setupInstallments,
          cancelPreviousUnsigned: false,
        }
      );

      return {
        clinic: createdResult.clinic,
        contract: createdResult.contract,
        contractSummary: toContractGenerationSummary({
          contract: createdResult.contract,
          clinicName: createdResult.clinic.name,
          proposalNumero: proposta.numero,
          created: true,
          missingFields: createdResult.missingFields,
        }),
      };
    });

  try {
    return await execute();
  } catch (err) {
    // Recuperação idempotente em caso de corrida simultânea no índice único parcial Contract_proposalId_active_key
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const existing = await prisma.contract.findFirst({
        where: {
          proposalId,
          status: { not: "CANCELED" },
        },
        orderBy: { createdAt: "desc" },
        include: { clinic: true, proposal: true },
      });
      if (existing) {
        const proposalContext = existing.proposal
          ? buildProposalContractContext(existing.proposal)
          : null;
        const preview = buildContractPayload(
          existing.clinic,
          settings,
          proposalContext
        );
        return {
          clinic: existing.clinic,
          contract: existing,
          contractSummary: toContractGenerationSummary({
            contract: existing,
            clinicName: existing.clinic.name,
            proposalNumero: existing.proposal?.numero ?? null,
            created: false,
            missingFields: preview.missingFields,
          }),
        };
      }
    }
    throw err;
  }
}

/**
 * Gera ou reutiliza contrato para uma clínica já cadastrada (usado por `/api/contracts`).
 * - Quando `reuseExisting` é true (ex.: atalho "Gerar Contrato" na listagem `/clinicas`),
 *   reutiliza o contrato ativo já existente sem criar duplicata.
 * - Quando `reuseExisting` é false (ex.: "Regerar revisão atualizada"), substitui versões
 *   anteriores não assinadas (marcando-as como CANCELED) e preserva vínculo com `proposalId`.
 */
export async function generateOrReuseContractForClinic(params: {
  clinicId: string;
  startDate?: string | null;
  fidelityMonths?: number | null;
  setupInstallments?: number | null;
  frdocPlusEnabled?: boolean;
  frdocPlusMonthlyCents?: number;
  frdocPlusSetupCents?: number;
  reuseExisting?: boolean;
  statusMode?: "auto" | "force_sent";
}): Promise<{
  clinic: Clinic;
  contract: Contract;
  contractSummary: ContractGenerationSummary;
}> {
  const settings = await getOrCreateSettings();

  return prisma.$transaction(async (tx) => {
    let clinic = await tx.clinic.findUnique({
      where: { id: params.clinicId },
    });

    if (!clinic) {
      throw new ContractAutomationError("Clínica não encontrada.", 404);
    }

    if (params.reuseExisting) {
      const existing = await tx.contract.findFirst({
        where: {
          clinicId: clinic.id,
          status: { not: "CANCELED" },
        },
        orderBy: { createdAt: "desc" },
        include: { proposal: true },
      });

      if (existing) {
        const proposalContext = existing.proposal
          ? buildProposalContractContext(existing.proposal)
          : null;
        const preview = buildContractPayload(clinic, settings, proposalContext);
        return {
          clinic,
          contract: existing,
          contractSummary: toContractGenerationSummary({
            contract: existing,
            clinicName: clinic.name,
            proposalNumero: existing.proposal?.numero ?? null,
            created: false,
            missingFields: preview.missingFields,
          }),
        };
      }
    }

    // Proteção explícita: nunca sobrescrever ou alterar um contrato já assinado
    const signedContract = await tx.contract.findFirst({
      where: {
        clinicId: clinic.id,
        status: "SIGNED",
      },
      select: { id: true },
    });
    if (signedContract) {
      throw new ContractAutomationError(
        "Esta clínica já possui contrato assinado. Contratos assinados são imutáveis e não podem ser alterados.",
        409
      );
    }

    // Permite revisar/ligar/desligar FRdoc Plus antes de gerar/regerar a revisão não assinada
    if (params.frdocPlusEnabled !== undefined) {
      const prevPlusMonthly = clinic.frdocPlusEnabled
        ? clinic.frdocPlusMonthlyCents
        : 0;
      const prevPlusSetup = clinic.frdocPlusEnabled
        ? clinic.frdocPlusSetupCents
        : 0;
      const baseMonthlyCents = Math.max(
        0,
        clinic.monthlyFeeCents - prevPlusMonthly
      );
      const baseSetupCents = Math.max(0, clinic.setupFeeCents - prevPlusSetup);

      const nextPlusEnabled = Boolean(params.frdocPlusEnabled);
      const nextPlusMonthly = nextPlusEnabled
        ? Math.max(
            0,
            Math.round(
              params.frdocPlusMonthlyCents ?? clinic.frdocPlusMonthlyCents
            )
          )
        : 0;
      const nextPlusSetup = nextPlusEnabled
        ? Math.max(
            0,
            Math.round(params.frdocPlusSetupCents ?? clinic.frdocPlusSetupCents)
          )
        : 0;

      const nextMonthlyFeeCents = baseMonthlyCents + nextPlusMonthly;
      const nextSetupFeeCents = baseSetupCents + nextPlusSetup;

      clinic = await tx.clinic.update({
        where: { id: clinic.id },
        data: {
          frdocPlusEnabled: nextPlusEnabled,
          frdocPlusMonthlyCents: nextPlusMonthly,
          frdocPlusSetupCents: nextPlusSetup,
          monthlyFeeCents: nextMonthlyFeeCents,
          setupFeeCents: nextSetupFeeCents,
          setupFee: Number((nextSetupFeeCents / 100).toFixed(2)),
        },
      });
    }

    const startDateOverride = params.startDate?.trim()
      ? parseDateInputToUTC(params.startDate)
      : null;

    const result = await createContractRecordForClinicInTx(
      tx,
      clinic,
      settings,
      {
        statusMode: params.statusMode ?? "force_sent",
        startDateOverride,
        fidelityMonthsOverride: params.fidelityMonths ?? null,
        setupInstallmentsOverride: params.setupInstallments ?? null,
        cancelPreviousUnsigned: !params.reuseExisting,
      }
    );

    const linkedProposal = result.contract.proposalId
      ? await tx.propostaComercial.findUnique({
          where: { id: result.contract.proposalId },
          select: { numero: true },
        })
      : null;

    return {
      clinic: result.clinic,
      contract: result.contract,
      contractSummary: toContractGenerationSummary({
        contract: result.contract,
        clinicName: result.clinic.name,
        proposalNumero: linkedProposal?.numero ?? null,
        created: true,
        missingFields: result.missingFields,
      }),
    };
  });
}
