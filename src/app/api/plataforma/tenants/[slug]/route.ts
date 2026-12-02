import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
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

const updateSchema = z
  .object({
    status: z.enum(["ativo", "suspenso"]),
    nome: z.string().trim().min(2).max(255),
    plano: z.string().trim().min(1).max(50),
    cor_primaria: z.preprocess(
      (val) => (typeof val === "string" && val.trim() === "" ? null : val),
      z
        .string()
        .trim()
        .regex(/^#[0-9a-fA-F]{6}$/, "Cor primária deve estar no formato #RRGGBB.")
        .nullable()
    ),
    logo_url: nullableTrimmed(500),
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
    const result = await updatePlatformTenant(slug, parsed.data as UpdateTenantPayload);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return platformErrorResponse(err, "api/plataforma/tenants/[slug] PATCH");
  }
}
