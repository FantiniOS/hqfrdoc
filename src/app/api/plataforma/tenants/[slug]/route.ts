import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import { HEX_COLOR_REGEX, normalizeHexColor } from "@/lib/color";
import {
  LOGO_SERVER_MAX_DATA_URI_LENGTH,
  validateLogoValue,
} from "@/lib/logo";
import {
  platformErrorResponse,
  updatePlatformTenant,
  type UpdateTenantPayload,
} from "@/lib/platform-api";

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

const updateSchema = z
  .object({
    status: z.enum(["ativo", "suspenso"]),
    nome: z.string().trim().min(2).max(255),
    plano: z.string().trim().min(1).max(50),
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
    const payload = parsed.data as UpdateTenantPayload;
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
