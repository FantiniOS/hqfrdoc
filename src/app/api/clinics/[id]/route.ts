import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  forbiddenResponse,
  requireAdminApiSession,
  requireApiSession,
} from "@/lib/auth-server";
import { normalizeSubdomain, parseDateInputToUTC } from "@/lib/format";
import {
  LOGO_SERVER_MAX_DATA_URI_LENGTH,
  validateLogoValue,
} from "@/lib/logo";
import {
  clinicPresentationConfigSchema,
  compactClinicPresentationConfigForStorage,
  parseClinicPresentationConfig,
} from "@/lib/presentation";
import { generateUniquePresentationSlug } from "@/lib/presentation-server";
import { calculateOfficialPricing } from "@/lib/pricing";
import { prisma } from "@/lib/prisma";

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

const adminClinicUpdateSchema = z.object({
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
  status: z.enum([
    "PRE_CADASTRO",
    "ACTIVE",
    "ONBOARDING",
    "DELINQUENT",
    "PAUSED",
    "CANCELED",
  ]),
  activeDoctors: z.coerce.number().int().min(1).max(500),
  planTier: z.enum(["SMALL", "MEDIUM", "LARGE", "ENTERPRISE"]).optional(),
  isFounder: z.boolean().default(false),
  setupFeeCents: z.coerce.number().int().min(0),
  setupInstallments: optionalPositiveInt.optional(),
  monthlyFeeCents: z.coerce.number().int().min(0),
  frdocPlusEnabled: z.boolean().default(false),
  frdocPlusMonthlyCents: z.coerce.number().int().min(0).default(0),
  frdocPlusSetupCents: z.coerce.number().int().min(0).default(0),
  dueDay: z.coerce.number().int().min(1).max(28),
  startDate: z.string().min(8),
  nextAdjustmentDate: z.string().optional().nullable(),
  contractStartDate: z.string().optional().nullable(),
  fidelityMonths: optionalPositiveInt.optional(),
  contractStatus: z.enum(["DRAFT", "SENT", "SIGNED"]).default("DRAFT"),
  infraType: z.enum([
    "ORACLE_ALWAYS_FREE",
    "ORACLE_DEDICATED_VM",
    "PAID_DEDICATED_DB",
  ]),
  infraCostCents: z.coerce.number().int().min(0),
  technicalNotes: z.string().trim().optional().nullable(),
  parceiroId: z.string().trim().optional().nullable(),
  presentationSlug: z.string().trim().max(80).optional().nullable(),
  logoUrl: optionalLogoSchema,
  presentationConfig: clinicPresentationConfigSchema.optional().nullable(),
});

const partnerClinicUpdateSchema = z.object({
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
  activeDoctors: z.coerce.number().int().min(1).max(500),
  technicalNotes: z.string().trim().max(2000).optional().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = await requireApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => null);

    // =========================================================================
    // FLUXO PARCEIRO: só edita própria indicação enquanto estiver em PRE_CADASTRO
    // =========================================================================
    if (session.role === "PARCEIRO") {
      if (!session.uid) {
        return forbiddenResponse("Sessão de parceiro inválida.");
      }

      const existing = await prisma.clinic.findUnique({
        where: { id },
        select: { id: true, parceiroId: true, status: true },
      });

      if (!existing || existing.parceiroId !== session.uid) {
        return forbiddenResponse(
          "Acesso negado. Você só pode acessar suas próprias indicações."
        );
      }

      if (existing.status !== "PRE_CADASTRO") {
        return forbiddenResponse(
          "Apenas indicações em Pré-cadastro podem ser editadas pelo parceiro."
        );
      }

      const parsed = partnerClinicUpdateSchema.safeParse(body);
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

      const clinic = await prisma.clinic.update({
        where: { id },
        data: {
          name: data.name,
          cnpj: data.cnpj?.trim() || null,
          responsibleName: data.responsibleName,
          whatsapp: data.whatsapp,
          email: data.email?.trim() || null,
          activeDoctors: data.activeDoctors,
          planTier: official.tier,
          setupFee: Number((official.setupFeeCents / 100).toFixed(2)),
          setupFeeCents: official.setupFeeCents,
          monthlyFeeCents: official.monthlyFeeCents,
          technicalNotes: data.technicalNotes?.trim() || null,
          // Garantias de servidor: nunca muda status nem dono
          status: "PRE_CADASTRO",
          parceiroId: session.uid,
        },
      });

      return NextResponse.json({ clinic });
    }

    // =========================================================================
    // FLUXO ADMIN: atualização completa (incluindo aprovação de PRE_CADASTRO)
    // =========================================================================
    if (
      body &&
      typeof body === "object" &&
      "quickAction" in body &&
      body.quickAction === "APPROVE_PROVISIONED"
    ) {
      const quickParsed = z
        .object({
          quickAction: z.literal("APPROVE_PROVISIONED"),
          subdomain: z.string().trim().optional().nullable(),
          platformTenantId: z.string().trim().max(120).optional().nullable(),
          platformSlug: z.string().trim().max(64).optional().nullable(),
          platformDbName: z.string().trim().max(120).optional().nullable(),
          platformUrl: z.string().trim().max(255).optional().nullable(),
        })
        .safeParse(body);

      if (!quickParsed.success) {
        return NextResponse.json(
          { error: "Dados de aprovação inválidos." },
          { status: 400 }
        );
      }

      const existingClinic = await prisma.clinic.findUnique({
        where: { id },
        select: {
          id: true,
          status: true,
          subdomain: true,
          platformTenantId: true,
          platformSlug: true,
          platformDbName: true,
          platformUrl: true,
          provisionedAt: true,
        },
      });

      if (!existingClinic) {
        return NextResponse.json(
          { error: "Clínica não encontrada." },
          { status: 404 }
        );
      }

      const updateData: Prisma.ClinicUpdateInput = {};
      if (existingClinic.status === "PRE_CADASTRO") {
        updateData.status = "ACTIVE";
      }
      if (quickParsed.data.subdomain) {
        updateData.subdomain = normalizeSubdomain(quickParsed.data.subdomain);
      }
      if (quickParsed.data.platformTenantId) {
        updateData.platformTenantId = quickParsed.data.platformTenantId;
      }
      if (quickParsed.data.platformSlug) {
        updateData.platformSlug = quickParsed.data.platformSlug.toLowerCase();
      }
      if (quickParsed.data.platformDbName) {
        updateData.platformDbName = quickParsed.data.platformDbName;
      }
      if (quickParsed.data.platformUrl) {
        updateData.platformUrl = quickParsed.data.platformUrl;
      }
      if (
        !existingClinic.provisionedAt &&
        (quickParsed.data.platformSlug ||
          quickParsed.data.platformTenantId ||
          quickParsed.data.subdomain)
      ) {
        updateData.provisionedAt = new Date();
      }

      if (Object.keys(updateData).length === 0) {
        return NextResponse.json({ clinic: existingClinic });
      }

      const clinic = await prisma.clinic.update({
        where: { id },
        data: updateData,
      });

      return NextResponse.json({ clinic });
    }

    if (
      body &&
      typeof body === "object" &&
      "quickAction" in body &&
      body.quickAction === "UPDATE_PRESENTATION"
    ) {
      const quickPresParsed = z
        .object({
          quickAction: z.literal("UPDATE_PRESENTATION"),
          ativo: z.boolean().optional(),
          presentationSlug: z.string().trim().max(80).optional().nullable(),
          logoUrl: optionalLogoSchema,
          presentationConfig: clinicPresentationConfigSchema
            .optional()
            .nullable(),
        })
        .safeParse(body);

      if (!quickPresParsed.success) {
        return NextResponse.json(
          {
            error:
              quickPresParsed.error.issues[0]?.message ??
              "Configuração de apresentação inválida.",
          },
          { status: 400 }
        );
      }

      const existingClinic = await prisma.clinic.findUnique({
        where: { id },
        select: {
          id: true,
          name: true,
          presentationSlug: true,
          presentationConfig: true,
        },
      });

      if (!existingClinic) {
        return NextResponse.json(
          { error: "Clínica não encontrada." },
          { status: 404 }
        );
      }

      const qp = quickPresParsed.data;
      const updateData: Prisma.ClinicUpdateInput = {};

      if (qp.presentationSlug !== undefined) {
        updateData.presentationSlug = await generateUniquePresentationSlug(
          prisma,
          qp.presentationSlug?.trim() || existingClinic.name,
          id
        );
      } else if (!existingClinic.presentationSlug) {
        updateData.presentationSlug = await generateUniquePresentationSlug(
          prisma,
          existingClinic.name,
          id
        );
      }

      if (qp.logoUrl !== undefined) {
        updateData.logoUrl = qp.logoUrl?.trim() || null;
      }

      if (qp.presentationConfig !== undefined || qp.ativo !== undefined) {
        const currentConfig = parseClinicPresentationConfig(
          existingClinic.presentationConfig
        );
        const merged = compactClinicPresentationConfigForStorage({
          ...currentConfig,
          ...(qp.presentationConfig ?? {}),
          ...(qp.ativo !== undefined ? { ativo: qp.ativo } : {}),
        });
        updateData.presentationConfig = merged as unknown as Prisma.InputJsonValue;
      }

      const clinic = await prisma.clinic.update({
        where: { id },
        data: updateData,
      });

      return NextResponse.json({ clinic });
    }

    const parsed = adminClinicUpdateSchema.safeParse(body);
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

    let parceiroUpdate: { parceiroId: string | null } | Record<string, never> =
      {};
    if (data.parceiroId !== undefined) {
      if (!data.parceiroId || !data.parceiroId.trim()) {
        parceiroUpdate = { parceiroId: null };
      } else {
        const partner = await prisma.user.findUnique({
          where: { id: data.parceiroId.trim() },
          select: { id: true },
        });
        parceiroUpdate = { parceiroId: partner ? partner.id : null };
      }
    }

    const frdocPlusEnabled = Boolean(data.frdocPlusEnabled);
    const frdocPlusMonthlyCents = frdocPlusEnabled
      ? Math.max(0, Math.round(data.frdocPlusMonthlyCents))
      : 0;
    const frdocPlusSetupCents = frdocPlusEnabled
      ? Math.max(0, Math.round(data.frdocPlusSetupCents))
      : 0;

    const existingPresentation = await prisma.clinic.findUnique({
      where: { id },
      select: { presentationSlug: true },
    });

    if (!existingPresentation) {
      return NextResponse.json(
        { error: "Clínica não encontrada." },
        { status: 404 }
      );
    }

    let resolvedPresentationSlug = existingPresentation.presentationSlug;
    if (data.presentationSlug !== undefined) {
      const requestedRaw = data.presentationSlug?.trim() ?? "";
      if (requestedRaw) {
        resolvedPresentationSlug = await generateUniquePresentationSlug(
          prisma,
          requestedRaw,
          id
        );
      } else if (!resolvedPresentationSlug) {
        resolvedPresentationSlug = await generateUniquePresentationSlug(
          prisma,
          data.name,
          id
        );
      }
    } else if (!resolvedPresentationSlug) {
      resolvedPresentationSlug = await generateUniquePresentationSlug(
        prisma,
        data.name,
        id
      );
    }

    const presentationConfigUpdate: {
      presentationConfig?: Prisma.InputJsonValue;
    } =
      data.presentationConfig !== undefined
        ? {
            presentationConfig: compactClinicPresentationConfigForStorage(
              data.presentationConfig ?? { ativo: true }
            ) as unknown as Prisma.InputJsonValue,
          }
        : {};

    const logoUpdate: { logoUrl?: string | null } =
      data.logoUrl !== undefined
        ? { logoUrl: data.logoUrl?.trim() || null }
        : {};

    const clinic = await prisma.clinic.update({
      where: { id },
      data: {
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
        presentationSlug: resolvedPresentationSlug,
        ...logoUpdate,
        ...presentationConfigUpdate,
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
        startDate: parseDateInputToUTC(data.startDate),
        nextAdjustmentDate: data.nextAdjustmentDate?.trim()
          ? parseDateInputToUTC(data.nextAdjustmentDate)
          : null,
        contractStartDate: data.contractStartDate?.trim()
          ? parseDateInputToUTC(data.contractStartDate)
          : null,
        fidelityMonths: data.fidelityMonths ?? null,
        contractStatus: data.contractStatus,
        infraType: data.infraType,
        infraCostCents: data.infraCostCents,
        technicalNotes: data.technicalNotes?.trim() || null,
        ...parceiroUpdate,
      },
    });

    return NextResponse.json({ clinic });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002") {
        const targetStr = Array.isArray(err.meta?.target)
          ? err.meta.target.join(",")
          : String(err.meta?.target ?? "");
        if (targetStr.includes("presentation_slug")) {
          return NextResponse.json(
            {
              error:
                "Este slug de apresentação já está em uso por outra clínica.",
            },
            { status: 409 }
          );
        }
        return NextResponse.json(
          { error: "Este subdomínio já está vinculado a outra clínica." },
          { status: 409 }
        );
      }
      if (err.code === "P2025") {
        return NextResponse.json(
          { error: "Clínica não encontrada." },
          { status: 404 }
        );
      }
    }
    console.error("[api/clinics/[id] PATCH] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao atualizar clínica." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  try {
    const { id } = await params;
    await prisma.clinic.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      return NextResponse.json(
        { error: "Clínica não encontrada." },
        { status: 404 }
      );
    }
    console.error("[api/clinics/[id] DELETE] Erro:", err);
    return NextResponse.json(
      { error: "Erro ao remover clínica." },
      { status: 500 }
    );
  }
}
