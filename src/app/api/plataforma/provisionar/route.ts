import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApiSession } from "@/lib/auth-server";
import { HEX_COLOR_REGEX } from "@/lib/color";
import {
  LOGO_SERVER_MAX_DATA_URI_LENGTH,
  validateLogoValue,
} from "@/lib/logo";
import {
  platformErrorResponse,
  provisionPlatformClinic,
  type ProvisionClinicPayload,
} from "@/lib/platform-api";

export const dynamic = "force-dynamic";

const RESERVED_SLUGS = new Set([
  "www",
  "api",
  "app",
  "hq",
  "admin",
  "mail",
  "ftp",
  "demo",
  "master",
  "postgres",
  "static",
  "cdn",
  "status",
  "suporte",
  "docs",
]);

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

const provisionSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z0-9](?:[a-z0-9-]{1,40}[a-z0-9])?$/,
      "Slug inválido. Use 3 a 42 caracteres minúsculos (a-z, 0-9 e hífen apenas no meio)."
    )
    .refine((s) => !s.startsWith("app-"), {
      message: "Slugs iniciados por 'app-' são reservados para o PWA dos pacientes.",
    })
    .refine((s) => !RESERVED_SLUGS.has(s), {
      message: "Este slug é reservado pela plataforma.",
    }),
  nome: z.string().trim().min(2, "Informe o nome da clínica.").max(150),
  plano: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(50).optional()),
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
 * BFF protegido (sessão HQ): valida o payload e provisiona uma nova clínica na plataforma.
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

  try {
    const payload = parsed.data as ProvisionClinicPayload;
    const result = await provisionPlatformClinic(payload);
    revalidatePath("/clinicas");
    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    return platformErrorResponse(err, "api/plataforma/provisionar POST");
  }
}
