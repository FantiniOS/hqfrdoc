import { NextResponse } from "next/server";
import { Prisma, type ClinicStatus } from "@prisma/client";
import { z } from "zod";
import { forbiddenResponse, requireApiSession } from "@/lib/auth-server";
import {
  createContractRecordForClinicInTx,
  toContractGenerationSummary,
} from "@/lib/contract-automation";
import {
  addOneYearUTC,
  getTodaySaoPaulo,
  normalizeSubdomain,
  parseDateInputToUTC,
} from "@/lib/format";
import { getOrCreateSettings } from "@/lib/hq-data";
import {
  LOGO_SERVER_MAX_DATA_URI_LENGTH,
  validateLogoValue,
} from "@/lib/logo";
import {
  clinicPresentationConfigSchema,
  compactClinicPresentationConfigForStorage,
  normalizeGlobalPresentationDefaults,
} from "@/lib/presentation";
import {
  ensureMissingPresentationSlugsForClinics,
  generateUniquePresentationSlug,
} from "@/lib/presentation-server";
import { calculateOfficialPricing } from "@/lib/pricing";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const ALL_CLINIC_STATUSES: ClinicStatus[] = [
  "PRE_CADASTRO",
  "ACTIVE",
  "ONBOARDING",
  "DELINQUENT",
  "PAUSED",
  "CANCELED",
];

const optionalPositiveInt = z.preprocess(
  (val) => (val === "" || val === null || val === undefined ? null : Number(val)),
  z.number().int().min(1).max(60).nullable()
);

const optionalLogoSchema = z.preprocess(
  (val) => (typeof val === "string" && val.trim() === "" ? null : val),
  z
    .string()
    .trim()
    .max(
      LOGO_SERVER_MAX_DATA_URI_LENGTH,
      "A imagem do logo excede o tamanho máximo permitido."
    )
    .superRefine((val, ctx) => {
      const err = validateLogoValue(val);
      if (err) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }
    })
    .nullable()
    .optional()
);

const adminClinicPayloadSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da clínica."),
  legalName: z.string().trim().max(200).optional().nullable(),
  cnpj: z.string().trim().max(32).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  responsibleName: z.string().trim().min(2, "Informe o médico ou responsável."),
  legalRepName: z.string().trim().max(160).optional().nullable(),
  legalRepCpf: z.string().trim().max(24).optional().nullable(),
  whatsapp: z.string().trim().min(8, "Informe o WhatsApp de contato."),
  email: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .or(z.literal(""))
    .optional()
    .nullable(),
  subdomain: z.string().trim().optional().nullable(),
  status: z
    .enum([
      "PRE_CADASTRO",
      "ACTIVE",
      "ONBOARDING",
      "DELINQUENT",
      "PAUSED",
      "CANCELED",
    ])
    .default("ONBOARDING"),
  activeDoctors: z.coerce
    .number()
    .int()
    .min(1, "Informe pelo menos 1 médico ativo.")
    .max(500),
  planTier: z.enum(["SMALL", "MEDIUM", "LARGE", "ENTERPRISE"]).optional(),
  isFounder: z.boolean().default(false),
  setupFeeCents: z.coerce.number().int().min(0),
  setupInstallments: optionalPositiveInt.optional(),
  monthlyFeeCents: z.coerce.number().int().min(0),
  frdocPlusEnabled: z.boolean().default(false),
  frdocPlusMonthlyCents: z.coerce.number().int().min(0).default(0),
  frdocPlusSetupCents: z.coerce.number().int().min(0).default(0),
  dueDay: z.coerce
    .number()
    .int()
    .min(1, "Dia entre 1 e 28.")
    .max(28, "Dia entre 1 e 28."),
  startDate: z.string().min(8, "Informe a data de início."),
  nextAdjustmentDate: z.string().optional().nullable(),
  contractStartDate: z.string().optional().nullable(),
  fidelityMonths: optionalPositiveInt.optional(),
  contractStatus: z.enum(["DRAFT", "SENT", "SIGNED"]).default("DRAFT"),
  infraType: z
    .enum(["ORACLE_ALWAYS_FREE", "ORACLE_DEDICATED_VM", "PAID_DEDICATED_DB"])
    .default("ORACLE_ALWAYS_FREE"),
  infraCostCents: z.coerce.number().int().min(0).default(0),
  technicalNotes: z.string().trim().optional().nullable(),
  parceiroId: z.string().trim().optional().nullable(),
  presentationSlug: z.string().trim().max(80).optional().nullable(),
  logoUrl: optionalLogoSchema,
  presentationConfig: clinicPresentationConfigSchema.optional().nullable(),
  generateContract: z.boolean().optional().default(false),
});

const partnerIndicationSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da clínica."),
  cnpj: z.string().trim().max(32).optional().nullable(),
  responsibleName: z.string().trim().min(2, "Informe o médico responsável."),
  whatsapp: z.string().trim().min(8, "Informe o WhatsApp de contato."),
  email: z
    .string()
    .trim()
    .email("Informe um e-mail válido.")
    .or(z.literal(""))
    .optional()
    .nullable(),
  activeDoctors: z.coerce
    .number()
    .int()
    .min(1, "Informe pelo menos 1 médico ativo.")
    .max(500)
    .default(1),
  technicalNotes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(request: Request) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim() ?? "";
    const status = searchParams.get("status")?.trim() ?? "";

    const where: Prisma.ClinicWhereInput = {};

    // Isolamento estrito: PARCEIRO vê EXCLUSIVAMENTE suas próprias indicações
    if (session.role === "PARCEIRO") {
      if (!session.uid) {
        return forbiddenResponse("Sessão de parceiro inválida.");
      }
      where.parceiroId = session.uid;
    }

    if (status && ALL_CLINIC_STATUSES.includes(status as ClinicStatus)) {
      where.status = status as ClinicStatus;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { legalName: { contains: search, mode: "insensitive" } },
        { responsibleName: { contains: search, mode: "insensitive" } },
        { subdomain: { contains: search, mode: "insensitive" } },
        { cnpj: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }

    if (session.role === "PARCEIRO") {
      const clinics = await prisma.clinic.findMany({
        where,
        select: {
          id: true,
          name: true,
          cnpj: true,
          responsibleName: true,
          whatsapp: true,
          email: true,
          status: true,
          activeDoctors: true,
          planTier: true,
          setupFeeCents: true,
          monthlyFeeCents: true,
          technicalNotes: true,
          startDate: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [{ createdAt: "desc" }],
      });

      return NextResponse.json(
        { clinics },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const [rawClinics, settings, partners] = await Promise.all([
      prisma.clinic.findMany({
        where,
        include: {
          parceiro: {
            select: {
              id: true,
              name: true,
              username: true,
              email: true,
              ativo: true,
            },
          },
          contracts: {
            where: { status: { not: "CANCELED" } },
            orderBy: { createdAt: "desc" },
            take: 1,
            select: {
              id: true,
              proposalId: true,
              token: true,
              status: true,
              signedAt: true,
              startDate: true,
              endDate: true,
              documentHash: true,
            },
          },
        },
        orderBy: [{ createdAt: "desc" }],
      }),
      getOrCreateSettings(),
      prisma.user.findMany({
        where: { role: "PARCEIRO" },
        orderBy: [{ name: "asc" }],
        select: {
          id: true,
          name: true,
          username: true,
          email: true,
          ativo: true,
        },
      }),
    ]);

    const clinics = await ensureMissingPresentationSlugsForClinics(rawClinics);

    return NextResponse.json(
      {
        clinics,
        partners,
        defaultFidelityMonths: settings.defaultFidelityMonths,
        presentationDefaults: normalizeGlobalPresentationDefaults(
          settings.presentationDefaults
        ),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/clinics GET] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao listar clínicas." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const body = await request.json().catch(() => null);

    // =========================================================================
    // FLUXO PARCEIRO: força no servidor status = PRE_CADASTRO e parceiroId = session.uid
    // Jamais provisiona na VPS nem aceita override manual de preços/status.
    // =========================================================================
    if (session.role === "PARCEIRO") {
      if (!session.uid) {
        return forbiddenResponse("Sessão de parceiro inválida.");
      }

      const parsed = partnerIndicationSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          {
            error:
              parsed.error.issues[0]?.message ?? "Dados da indicação inválidos.",
          },
          { status: 400 }
        );
      }

      const data = parsed.data;
      const official = calculateOfficialPricing(data.activeDoctors);
      const today = parseDateInputToUTC(getTodaySaoPaulo().ymd);
      const presentationSlug = await generateUniquePresentationSlug(
        prisma,
        data.name
      );

      const clinic = await prisma.clinic.create({
        data: {
          name: data.name,
          legalName: null,
          cnpj: data.cnpj?.trim() || null,
          responsibleName: data.responsibleName,
          whatsapp: data.whatsapp,
          email: data.email?.trim() || null,
          subdomain: null,
          presentationSlug,
          presentationConfig: { ativo: true } as Prisma.InputJsonValue,
          status: "PRE_CADASTRO",
          activeDoctors: data.activeDoctors,
          planTier: official.tier,
          isFounder: false,
          setupFee: Number((official.setupFeeCents / 100).toFixed(2)),
          setupFeeCents: official.setupFeeCents,
          setupInstallments: null,
          monthlyFeeCents: official.monthlyFeeCents,
          dueDay: 10,
          startDate: today,
          nextAdjustmentDate: addOneYearUTC(today),
          contractStartDate: null,
          fidelityMonths: null,
          contractStatus: "DRAFT",
          infraType: "ORACLE_ALWAYS_FREE",
          infraCostCents: 0,
          technicalNotes: data.technicalNotes?.trim() || null,
          parceiroId: session.uid,
        },
      });

      return NextResponse.json({ clinic }, { status: 201 });
    }

    // =========================================================================
    // FLUXO ADMIN: cadastro completo com status livre e vínculo opcional a parceiro
    // =========================================================================
    const parsed = adminClinicPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "Dados da clínica inválidos.",
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const official = calculateOfficialPricing(data.activeDoctors);
    const startDate = parseDateInputToUTC(data.startDate);
    const nextAdjustmentDate = data.nextAdjustmentDate?.trim()
      ? parseDateInputToUTC(data.nextAdjustmentDate)
      : addOneYearUTC(startDate);
    const contractStartDate = data.contractStartDate?.trim()
      ? parseDateInputToUTC(data.contractStartDate)
      : null;

    let linkedParceiroId: string | null = null;
    if (data.parceiroId?.trim()) {
      const partner = await prisma.user.findUnique({
        where: { id: data.parceiroId.trim() },
        select: { id: true },
      });
      if (partner) {
        linkedParceiroId = partner.id;
      }
    }

    const frdocPlusEnabled = Boolean(data.frdocPlusEnabled);
    const frdocPlusMonthlyCents = frdocPlusEnabled
      ? Math.max(0, Math.round(data.frdocPlusMonthlyCents))
      : 0;
    const frdocPlusSetupCents = frdocPlusEnabled
      ? Math.max(0, Math.round(data.frdocPlusSetupCents))
      : 0;

    const presentationSlug = await generateUniquePresentationSlug(
      prisma,
      data.presentationSlug?.trim() || data.name
    );
    const presentationConfig = compactClinicPresentationConfigForStorage(
      data.presentationConfig ?? { ativo: true }
    );

    const clinicCreateData = {
      name: data.name,
      legalName: data.legalName?.trim() || null,
      cnpj: data.cnpj?.trim() || null,
      address: data.address?.trim() || null,
      responsibleName: data.responsibleName,
      legalRepName: data.legalRepName?.trim() || null,
      legalRepCpf: data.legalRepCpf?.trim() || null,
      whatsapp: data.whatsapp,
      email: data.email?.trim() || null,
      subdomain: normalizeSubdomain(data.subdomain),
      presentationSlug,
      logoUrl: data.logoUrl?.trim() || null,
      presentationConfig: presentationConfig as unknown as Prisma.InputJsonValue,
      status: data.status,
      activeDoctors: data.activeDoctors,
      planTier: data.planTier ?? official.tier,
      isFounder: data.isFounder,
      setupFee: Number((data.setupFeeCents / 100).toFixed(2)),
      setupFeeCents: data.setupFeeCents,
      setupInstallments: data.setupInstallments ?? null,
      monthlyFeeCents: data.monthlyFeeCents,
      frdocPlusEnabled,
      frdocPlusMonthlyCents,
      frdocPlusSetupCents,
      dueDay: data.dueDay,
      startDate,
      nextAdjustmentDate,
      contractStartDate,
      fidelityMonths: data.fidelityMonths ?? null,
      contractStatus: data.contractStatus,
      infraType: data.infraType,
      infraCostCents: data.infraCostCents,
      technicalNotes: data.technicalNotes?.trim() || null,
      parceiroId: linkedParceiroId,
    };

    // Gatilho 2 — Cadastro de Clínica com geração automática de contrato na mesma transação
    if (data.generateContract) {
      const settings = await getOrCreateSettings();
      const effectiveContractStart = contractStartDate ?? startDate;
      const effectiveFidelity =
        data.fidelityMonths ?? settings.defaultFidelityMonths ?? 12;
      const effectiveInstallments = data.setupInstallments ?? 1;

      const txResult = await prisma.$transaction(async (tx) => {
        const createdClinic = await tx.clinic.create({
          data: {
            ...clinicCreateData,
            contractStartDate: effectiveContractStart,
            fidelityMonths: effectiveFidelity,
            setupInstallments: effectiveInstallments,
          },
        });

        const contractResult = await createContractRecordForClinicInTx(
          tx,
          createdClinic,
          settings,
          {
            proposalId: null,
            proposalContext: null,
            statusMode: "auto",
            startDateOverride: effectiveContractStart,
            fidelityMonthsOverride: effectiveFidelity,
            setupInstallmentsOverride: effectiveInstallments,
            cancelPreviousUnsigned: false,
          }
        );

        return {
          clinic: contractResult.clinic,
          contract: toContractGenerationSummary({
            contract: contractResult.contract,
            clinicName: contractResult.clinic.name,
            proposalNumero: null,
            created: true,
            missingFields: contractResult.missingFields,
          }),
        };
      });

      return NextResponse.json(txResult, { status: 201 });
    }

    const clinic = await prisma.clinic.create({
      data: clinicCreateData,
    });

    return NextResponse.json({ clinic, contract: null }, { status: 201 });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const targetStr = Array.isArray(err.meta?.target)
        ? err.meta.target.join(",")
        : String(err.meta?.target ?? "");
      if (targetStr.includes("presentation_slug")) {
        return NextResponse.json(
          { error: "Este slug de apresentação já está em uso por outra clínica." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Este subdomínio já está vinculado a outra clínica." },
        { status: 409 }
      );
    }
    console.error("[api/clinics POST] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao cadastrar clínica." },
      { status: 500 }
    );
  }
}
