import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import { HEX_COLOR_REGEX, normalizeHexColor } from "@/lib/color";
import {
  LOGO_SERVER_MAX_DATA_URI_LENGTH,
  validateLogoValue,
} from "@/lib/logo";
import {
  deletePlatformTenant,
  platformErrorResponse,
  updatePlatformTenant,
  type HqUnlinkClinicStatus,
  type UpdateTenantPayload,
} from "@/lib/platform-api";
import {
  normalizeOfficialPlatformPlan,
  PLATFORM_MAX_ACTIVE_DOCTORS_UPPER_BOUND,
} from "@/lib/platform-plans";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const SLUG_PARAM_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const nullableTrimmed = (max: number) =>
  z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? null : val),
    z.string().trim().max(max).nullable()
  );

const preprocessHexColor = (val: unknown): unknown => {
  if (typeof val !== "string") return val;
  const trimmed = val.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("#")
    ? trimmed.toUpperCase()
    : `#${trimmed.toUpperCase()}`;
};

const preprocessMaxActiveDoctors = (val: unknown): unknown => {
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

const updateSchema = z
  .object({
    status: z.enum(["ativo", "suspenso"]),
    nome: z.string().trim().min(2).max(255),
    plan: z.string().trim().min(1).max(50),
    plano: z.string().trim().min(1).max(50),
    maxActiveDoctors: z.preprocess(
      preprocessMaxActiveDoctors,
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
    ),
    cor_primaria: z.preprocess(
      preprocessHexColor,
      z
        .string()
        .regex(HEX_COLOR_REGEX, "Cor primária deve estar no formato #RRGGBB.")
        .nullable()
    ),
    logo_url: z.preprocess(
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
    ),
    whatsapp: nullableTrimmed(30),
  })
  .partial()
  .strict();

/**
 * PATCH /api/plataforma/tenants/[slug]
 * BFF protegido (sessão HQ): atualiza status/metadados da clínica na plataforma
 * (suspensão e reativação são efetivas imediatamente).
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  const { slug: rawSlug } = await params;
  const slug = (rawSlug ?? "").trim().toLowerCase();
  if (!SLUG_PARAM_REGEX.test(slug)) {
    return NextResponse.json(
      { error: "Slug de clínica inválido.", code: "INVALID_SLUG" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Dados de atualização inválidos.",
        code: "INVALID_PAYLOAD",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (Object.keys(parsed.data).length === 0) {
    return NextResponse.json(
      { error: "Informe ao menos um campo para atualizar.", code: "EMPTY_UPDATE" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { plan: rawPlanInput, plano: rawPlanoInput, ...rest } = parsed.data;
    const rawPlan = rawPlanInput ?? rawPlanoInput;
    const resolvedPlan = rawPlan
      ? (normalizeOfficialPlatformPlan(rawPlan) ?? rawPlan)
      : undefined;

    const payload: UpdateTenantPayload = {
      ...rest,
      ...(resolvedPlan ? { plan: resolvedPlan, plano: resolvedPlan } : {}),
    };
    const result = await updatePlatformTenant(slug, payload);

    if (!result || result.sucesso !== true || !result.tenant || !result.tenant.slug) {
      return NextResponse.json(
        {
          error:
            "A VPS respondeu HTTP 200, mas sem os dados atualizados do ambiente. A ação não foi confirmada.",
          code: "PLATFORM_INVALID_RESPONSE",
          upstreamStatus: 200,
        },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (payload.status && result.tenant.status !== payload.status) {
      console.warn(
        "[api/plataforma/tenants/[slug] PATCH] status não refletido no retorno da plataforma",
        {
          slug,
          requestedStatus: payload.status,
          returnedStatus: result.tenant.status,
        }
      );
      return NextResponse.json(
        {
          error: `A VPS retornou HTTP 200, mas o status do ambiente não foi alterado (esperado: "${payload.status}", retornado: "${result.tenant.status ?? "vazio"}").`,
          code: "STATUS_NOT_PERSISTED",
          upstreamStatus: 200,
          tenant: result.tenant,
        },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    const requestedColor =
      typeof payload.cor_primaria === "string"
        ? normalizeHexColor(payload.cor_primaria)
        : null;
    const returnedColor = normalizeHexColor(result.tenant.cor_primaria);

    if (requestedColor && returnedColor !== requestedColor) {
      console.warn(
        "[api/plataforma/tenants/[slug] PATCH] cor_primaria não refletida no retorno da plataforma",
        { slug, requestedColor, returnedColor }
      );
      return NextResponse.json(
        {
          error: `A VPS retornou HTTP 200, mas não persistiu a cor primária ${requestedColor} (valor retornado: ${result.tenant.cor_primaria ?? "vazio"}).`,
          code: "COLOR_NOT_PERSISTED",
          upstreamStatus: 200,
          tenant: result.tenant,
        },
        { status: 502, headers: { "Cache-Control": "no-store" } }
      );
    }

    revalidatePath("/clinicas");

    return NextResponse.json(
      {
        ...result,
        cor_primaria_sincronizada: true,
        status_sincronizado: true,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return platformErrorResponse(err, "api/plataforma/tenants/[slug] PATCH");
  }
}

const deleteSchema = z
  .object({
    confirmSlug: z
      .string()
      .trim()
      .min(1, "Informe o slug de confirmação para excluir o ambiente."),
  })
  .strict();

function extractDeletedTenantId(
  result: Record<string, unknown>
): string | null {
  const candidates = [
    (result.tenant as { id?: unknown } | undefined)?.id,
    (result.deleted as { id?: unknown } | undefined)?.id,
    result.tenantId,
    result.id,
  ];
  for (const item of candidates) {
    if (typeof item === "string" && item.trim()) {
      return item.trim();
    }
  }
  return null;
}

function extractDeletedDbName(result: Record<string, unknown>): string | null {
  const candidates = [
    result.db_name,
    result.banco_removido,
    result.database,
    (result.tenant as { db_name?: unknown } | undefined)?.db_name,
    (result.deleted as { db_name?: unknown } | undefined)?.db_name,
  ];
  for (const item of candidates) {
    if (typeof item === "string" && item.trim()) {
      return item.trim();
    }
  }
  return null;
}

/**
 * DELETE /api/plataforma/tenants/[slug]
 * BFF protegido (sessão ADMIN do HQ): bloqueia `demo`, encaminha `{ confirmSlug }`
 * para `DELETE /api/internal/tenants/[slug]` na VPS e limpa apenas o vínculo técnico
 * de ambiente provisionado no cadastro comercial local do HQ (sem apagar a clínica,
 * contratos, propostas ou histórico financeiro).
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { errorResponse } = await requireAdminApiSession();
  if (errorResponse) return errorResponse;

  const { slug: rawSlug } = await params;
  const slug = (rawSlug ?? "").trim().toLowerCase();
  if (!SLUG_PARAM_REGEX.test(slug)) {
    return NextResponse.json(
      { error: "Slug de clínica inválido.", code: "INVALID_SLUG" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (slug === "demo") {
    return NextResponse.json(
      {
        error: "O ambiente Demo (Clínica 0) é protegido contra exclusão.",
        code: "DEMO_PROTECTED",
      },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = deleteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Confirmação de exclusão inválida.",
        code: "INVALID_PAYLOAD",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (parsed.data.confirmSlug !== slug) {
    return NextResponse.json(
      {
        error: `O slug de confirmação deve ser idêntico a "${slug}".`,
        code: "CONFIRM_SLUG_MISMATCH",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const result = await deletePlatformTenant(slug, {
      confirmSlug: parsed.data.confirmSlug,
    });

    const record = result as Record<string, unknown>;
    const deletedTenantId = extractDeletedTenantId(record);
    const deletedDbName = extractDeletedDbName(record);

    // Limpa SOMENTE o vínculo técnico de ambiente provisionado na tabela Clinic do HQ,
    // mantendo 100% intactos o cadastro comercial, subdomínio comercial, contratos,
    // propostas e histórico financeiro.
    let hqUnlink: HqUnlinkClinicStatus;
    try {
      const domainFull = `${slug}.frdoc.com.br`;
      const orConditions: Prisma.ClinicWhereInput[] = [
        { platformSlug: { equals: slug, mode: "insensitive" } },
        {
          AND: [
            { subdomain: { equals: domainFull, mode: "insensitive" } },
            {
              OR: [
                { provisionedAt: { not: null } },
                { platformTenantId: { not: null } },
                { platformSlug: { not: null } },
                { platformDbName: { not: null } },
                { platformUrl: { not: null } },
              ],
            },
          ],
        },
      ];
      if (deletedTenantId) {
        orConditions.push({ platformTenantId: deletedTenantId });
      }

      const unlinkResult = await prisma.clinic.updateMany({
        where: { OR: orConditions },
        data: {
          platformTenantId: null,
          platformSlug: null,
          platformDbName: null,
          platformUrl: null,
          provisionedAt: null,
        },
      });

      hqUnlink = {
        synced: true,
        unlinkedCount: unlinkResult.count,
      };
    } catch (unlinkErr) {
      console.error(
        "[api/plataforma/tenants/[slug] DELETE] Ambiente excluído na VPS, mas falhou ao limpar vínculo técnico no HQ:",
        unlinkErr instanceof Error ? unlinkErr.name : "Error"
      );
      hqUnlink = {
        synced: false,
        warning:
          "O ambiente e o banco foram removidos na VPS, mas não foi possível limpar automaticamente a referência técnica no cadastro comercial do HQ.",
      };
    }

    revalidatePath("/clinicas");

    return NextResponse.json(
      {
        ...result,
        sucesso: true,
        slug,
        ...(deletedDbName ? { db_name: deletedDbName } : {}),
        hqUnlink,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    return platformErrorResponse(err, "api/plataforma/tenants/[slug] DELETE");
  }
}
