import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import type { ClinicStatus } from "@prisma/client";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import {
  PLATFORM_SLUG_REGEX,
  RESERVED_PLATFORM_SLUGS,
} from "@/lib/clinic-provisioning";
import { HEX_COLOR_REGEX } from "@/lib/color";
import { normalizeSubdomain } from "@/lib/format";
import {
  LOGO_SERVER_MAX_DATA_URI_LENGTH,
  validateLogoValue,
} from "@/lib/logo";
import {
  platformErrorResponse,
  provisionPlatformClinic,
  type HqLinkedClinicSummary,
  type HqProvisionSyncStatus,
  type ProvisionClinicPayload,
} from "@/lib/platform-api";
import {
  getPlatformPlanDefaultLimit,
  normalizeOfficialPlatformPlan,
  PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND,
} from "@/lib/platform-plans";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const emptyToUndefined = (val: unknown) =>
  typeof val === "string" && val.trim() === "" ? undefined : val;

const preprocessOptionalHexColor = (val: unknown): unknown => {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.startsWith("#")
    ? trimmed.toUpperCase()
    : `#${trimmed.toUpperCase()}`;
};

const preprocessOptionalMaxActiveDoctors = (val: unknown): unknown => {
  if (val === undefined) return undefined;
  if (val === null) return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;
    if (/^\d+$/.test(trimmed)) {
      return Number.parseInt(trimmed, 10);
    }
    return trimmed;
  }
  return val;
};

const provisionSchema = z.object({
  clinicId: z.preprocess(
    emptyToUndefined,
    z.string().trim().min(1).max(64).optional()
  ),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      PLATFORM_SLUG_REGEX,
      "Slug inválido. Use 3 a 42 caracteres minúsculos (a-z, 0-9 e hífen apenas no meio)."
    )
    .refine((s) => !s.startsWith("app-"), {
      message: "Slugs iniciados por 'app-' são reservados para o PWA dos pacientes.",
    })
    .refine((s) => !RESERVED_PLATFORM_SLUGS.has(s), {
      message: "Este slug é reservado pela plataforma.",
    }),
  nome: z.string().trim().min(2, "Informe o nome da clínica.").max(150),
  plan: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(50).optional()),
  plano: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(50).optional()),
  maxActiveDoctors: z.preprocess(
    preprocessOptionalMaxActiveDoctors,
    z
      .number({
        invalid_type_error:
          "O limite de médicos ativos deve ser um número inteiro positivo.",
      })
      .int("O limite de médicos ativos deve ser um número inteiro positivo.")
      .min(1, "O limite de médicos ativos deve ser no mínimo 1.")
      .max(
        PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND,
        `O limite de médicos ativos deve ser no máximo ${PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND}.`
      )
      .nullable()
      .optional()
  ),
  cor_primaria: z.preprocess(
    preprocessOptionalHexColor,
    z
      .string()
      .regex(HEX_COLOR_REGEX, "Cor primária deve estar no formato #RRGGBB.")
      .optional()
  ),
  logo_url: z.preprocess(
    emptyToUndefined,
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
      .optional()
  ),
  whatsapp: z.preprocess(emptyToUndefined, z.string().trim().max(30).optional()),
  diretoria: z.object({
    nome: z.string().trim().min(2, "Informe o nome da Diretoria.").max(160),
    email: z.string().trim().toLowerCase().email("E-mail da Diretoria inválido.").max(160),
    senha: z.preprocess(
      emptyToUndefined,
      z.string().min(8, "A senha deve ter ao menos 8 caracteres.").max(128).optional()
    ),
  }),
});

/**
 * POST /api/plataforma/provisionar
 * BFF protegido (sessão HQ): valida o payload, verifica anti-duplicidade quando `clinicId`
 * é informado, provisiona o ambiente na VPS e atualiza o registro existente no HQ sem duplicar.
 * A resposta pode conter `diretoria.senha_temporaria` (exibida uma única vez) — nunca logada.
 */
export async function POST(request: Request) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  const body = await request.json().catch(() => null);
  const parsed = provisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Dados de provisionamento inválidos.",
        code: "INVALID_PAYLOAD",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { clinicId, ...platformPayload } = parsed.data;
  const requestedSubdomain = normalizeSubdomain(platformPayload.slug);

  let targetClinic: {
    id: string;
    name: string;
    status: ClinicStatus;
    subdomain: string | null;
    platformTenantId: string | null;
    platformSlug: string | null;
    provisionedAt: Date | null;
    logoUrl: string | null;
  } | null = null;

  // Pré-validação anti-duplicidade no banco do HQ antes de acionar a VPS
  if (clinicId) {
    try {
      targetClinic = await prisma.clinic.findUnique({
        where: { id: clinicId },
        select: {
          id: true,
          name: true,
          status: true,
          subdomain: true,
          platformTenantId: true,
          platformSlug: true,
          provisionedAt: true,
          logoUrl: true,
        },
      });
    } catch (dbErr) {
      console.error(
        "[api/plataforma/provisionar POST] Erro ao consultar clínica no HQ:",
        dbErr instanceof Error ? dbErr.name : "Error"
      );
      return NextResponse.json(
        {
          error: "Erro ao verificar cadastro da clínica no banco do HQ.",
          code: "HQ_DB_ERROR",
        },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!targetClinic) {
      return NextResponse.json(
        {
          error: "A clínica selecionada no HQ não foi encontrada.",
          code: "CLINIC_NOT_FOUND",
        },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (
      targetClinic.provisionedAt ||
      targetClinic.platformTenantId ||
      targetClinic.platformSlug
    ) {
      const linkedRef = targetClinic.platformSlug
        ? `${targetClinic.platformSlug}.frdoc.com.br`
        : targetClinic.subdomain ?? "já vinculado";
      return NextResponse.json(
        {
          error: `A clínica "${targetClinic.name}" já possui ambiente provisionado vinculado no HQ (${linkedRef}).`,
          code: "CLINIC_ALREADY_PROVISIONED",
        },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }

    try {
      const conflictingClinic = await prisma.clinic.findFirst({
        where: {
          id: { not: clinicId },
          OR: [
            { platformSlug: platformPayload.slug },
            ...(requestedSubdomain ? [{ subdomain: requestedSubdomain }] : []),
          ],
        },
        select: { id: true, name: true, subdomain: true, platformSlug: true },
      });

      if (conflictingClinic) {
        return NextResponse.json(
          {
            error: `O subdomínio "${requestedSubdomain ?? platformPayload.slug}" já está vinculado a outra clínica cadastrada no HQ (${conflictingClinic.name}). Escolha outro slug ou importe o cadastro correto.`,
            code: "SUBDOMAIN_ALREADY_IN_USE",
          },
          { status: 409, headers: { "Cache-Control": "no-store" } }
        );
      }
    } catch (dbErr) {
      console.error(
        "[api/plataforma/provisionar POST] Erro ao validar unicidade de subdomínio no HQ:",
        dbErr instanceof Error ? dbErr.name : "Error"
      );
      return NextResponse.json(
        {
          error: "Erro ao validar disponibilidade do subdomínio no HQ.",
          code: "HQ_DB_ERROR",
        },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  try {
    const rawPlan = platformPayload.plan ?? platformPayload.plano;
    const resolvedPlan = rawPlan
      ? (normalizeOfficialPlatformPlan(rawPlan) ?? rawPlan)
      : undefined;
    const resolvedMaxActiveDoctors =
      platformPayload.maxActiveDoctors !== undefined
        ? platformPayload.maxActiveDoctors
        : resolvedPlan
          ? getPlatformPlanDefaultLimit(resolvedPlan)
          : undefined;

    const upstreamPayload: ProvisionClinicPayload = {
      slug: platformPayload.slug,
      nome: platformPayload.nome,
      ...(resolvedPlan ? { plan: resolvedPlan, plano: resolvedPlan } : {}),
      ...(resolvedMaxActiveDoctors !== undefined
        ? { maxActiveDoctors: resolvedMaxActiveDoctors }
        : {}),
      ...(platformPayload.cor_primaria
        ? { cor_primaria: platformPayload.cor_primaria }
        : {}),
      ...(platformPayload.logo_url
        ? { logo_url: platformPayload.logo_url }
        : {}),
      ...(platformPayload.whatsapp
        ? { whatsapp: platformPayload.whatsapp }
        : {}),
      diretoria: platformPayload.diretoria,
    };

    // Envia exatamente o contrato esperado pela VPS (sem vazar clinicId interno do HQ)
    const result = await provisionPlatformClinic(upstreamPayload);

    let linkedClinic: HqLinkedClinicSummary | null = null;
    let hqSync: HqProvisionSyncStatus | undefined;

    if (clinicId && targetClinic && result.sucesso && result.tenant) {
      const tenantSlug = (result.tenant.slug || platformPayload.slug)
        .trim()
        .toLowerCase();
      const finalSubdomain = normalizeSubdomain(tenantSlug);
      const tenantId = result.tenant.id?.trim() || null;
      const tenantDbName = result.tenant.db_name?.trim() || null;
      const panelUrl =
        result.urls?.painel?.trim() ||
        (finalSubdomain ? `https://${finalSubdomain}` : null);
      const parsedCreatedAt = result.tenant.criado_em
        ? new Date(result.tenant.criado_em)
        : null;
      const provisionedAt =
        parsedCreatedAt && !Number.isNaN(parsedCreatedAt.getTime())
          ? parsedCreatedAt
          : new Date();
      const nextStatus: ClinicStatus =
        targetClinic.status === "PRE_CADASTRO" ? "ACTIVE" : targetClinic.status;

      try {
        const updated = await prisma.clinic.update({
          where: { id: clinicId },
          data: {
            subdomain: finalSubdomain,
            platformTenantId: tenantId,
            platformSlug: tenantSlug,
            platformDbName: tenantDbName,
            platformUrl: panelUrl,
            provisionedAt,
            status: nextStatus,
            ...(!targetClinic.logoUrl && platformPayload.logo_url
              ? { logoUrl: platformPayload.logo_url }
              : {}),
          },
          select: {
            id: true,
            name: true,
            status: true,
            subdomain: true,
            platformTenantId: true,
            platformSlug: true,
            platformDbName: true,
            platformUrl: true,
            provisionedAt: true,
          },
        });

        linkedClinic = {
          ...updated,
          provisionedAt: updated.provisionedAt
            ? updated.provisionedAt.toISOString()
            : null,
        };
        hqSync = { synced: true, clinicId: updated.id };
      } catch (syncErr) {
        // Jamais descartar a resposta 201 após provisionamento bem-sucedido na VPS,
        // pois `diretoria.senha_temporaria` é de exibição única.
        console.error(
          "[api/plataforma/provisionar POST] Ambiente provisionado na VPS, mas falhou ao atualizar vínculo no HQ:",
          syncErr instanceof Error ? syncErr.name : "Error"
        );
        hqSync = {
          synced: false,
          clinicId,
          warning:
            "O ambiente foi provisionado na VPS com sucesso, mas não foi possível salvar o vínculo automaticamente no cadastro do HQ. Atualize o subdomínio da clínica manualmente.",
        };
      }
    }

    revalidatePath("/clinicas");
    revalidatePath("/");

    return NextResponse.json(
      {
        ...result,
        ...(linkedClinic !== null ? { linkedClinic } : {}),
        ...(hqSync ? { hqSync } : {}),
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    return platformErrorResponse(err, "api/plataforma/provisionar POST");
  }
}
