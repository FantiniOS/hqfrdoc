import { headers } from "next/headers";
import type { Prisma, PrismaClient } from "@prisma/client";
import QRCode from "qrcode";
import {
  DEFAULT_PRESENTATION_ESPECIALIDADE,
  getConfiguredPublicAppOrigin,
  normalizeAppOrigin,
  resolvePublicPresentationConfig,
  sanitizePresentationSlug,
  sanitizePublicLogoUrl,
  type PublicPresentationDto,
} from "@/lib/presentation";
import { prisma } from "@/lib/prisma";

type PrismaLike = PrismaClient | Prisma.TransactionClient;

export type PublicPresentationLookupResult =
  | { available: true; presentation: PublicPresentationDto }
  | { available: false };

/**
 * Gera um `presentation_slug` único tratando acentos, espaços, nomes reservados e colisões (-2, -3...).
 */
export async function generateUniquePresentationSlug(
  db: PrismaLike,
  rawNameOrSlug: string,
  excludeClinicId?: string
): Promise<string> {
  const baseSlug = sanitizePresentationSlug(rawNameOrSlug, "clinica");

  const existing = await db.clinic.findMany({
    where: {
      presentationSlug: {
        startsWith: baseSlug,
      },
      ...(excludeClinicId ? { id: { not: excludeClinicId } } : {}),
    },
    select: {
      presentationSlug: true,
    },
  });

  const taken = new Set(
    existing
      .map((item) => item.presentationSlug?.toLowerCase())
      .filter((s): s is string => Boolean(s))
  );

  if (!taken.has(baseSlug)) {
    return baseSlug;
  }

  for (let suffix = 2; suffix < 10_000; suffix++) {
    const truncated = baseSlug.slice(0, 54).replace(/-+$/g, "");
    const candidate = `${truncated}-${suffix}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }

  return `${baseSlug.slice(0, 48).replace(/-+$/g, "")}-${Date.now().toString(36)}`;
}

/**
 * Garante de forma idempotente que clínicas legadas ainda sem `presentationSlug`
 * recebam um slug único persistido automaticamente.
 */
export async function ensureMissingPresentationSlugsForClinics<
  T extends { id: string; name: string; presentationSlug: string | null },
>(clinics: T[]): Promise<T[]> {
  const missing = clinics.filter((c) => !c.presentationSlug?.trim());
  if (missing.length === 0) return clinics;

  const assignedMap = new Map<string, string>();
  for (const clinic of missing) {
    const slug = await generateUniquePresentationSlug(
      prisma,
      clinic.name,
      clinic.id
    );
    await prisma.clinic.update({
      where: { id: clinic.id },
      data: { presentationSlug: slug },
      select: { id: true },
    });
    assignedMap.set(clinic.id, slug);
  }

  return clinics.map((clinic) => {
    const assigned = assignedMap.get(clinic.id);
    return assigned ? { ...clinic, presentationSlug: assigned } : clinic;
  });
}

/**
 * Carrega apenas `presentationDefaults` da tabela `HqSettings` (blindagem LGPD/comercial:
 * nunca seleciona PIX, CNPJ, CPF ou alíquotas).
 */
async function fetchGlobalPresentationDefaultsRaw(): Promise<unknown> {
  const settings = await prisma.hqSettings.findUnique({
    where: { id: "default" },
    select: {
      presentationDefaults: true,
    },
  });
  return settings?.presentationDefaults ?? null;
}

/**
 * DTO público estritamente filtrado para a rota institucional genérica (`/apresentacao` e `/apresentacao/telao`).
 */
export async function getPublicInstitutionalPresentation(): Promise<PublicPresentationDto> {
  const globalDefaultsRaw = await fetchGlobalPresentationDefaultsRaw();
  const { config } = resolvePublicPresentationConfig(globalDefaultsRaw, null);

  return {
    mode: "institutional",
    slug: null,
    nome: "FRdoc",
    especialidade: DEFAULT_PRESENTATION_ESPECIALIDADE,
    logoUrl: null,
    presentationConfig: {
      ...config,
      ativo: true,
    },
  };
}

/**
 * DTO público estritamente filtrado para `/apresentacao/[slug]` e `/apresentacao/[slug]/telao`.
 * BLINDAGEM LGPD / COMERCIAL:
 * - Seleciona EXCLUSIVAMENTE `name`, `presentationSlug`, `logoUrl` e `presentationConfig`.
 * - Jamais lê nem trafega valores de proposta, mensalidades, contratos, CNPJ/CPF real, e-mails,
 *   telefones privados ou notas comerciais.
 * - Quando inexistente ou `ativo === false`, retorna `{ available: false }` sem vazar metadados.
 */
export async function getPublicClinicPresentationBySlug(
  rawSlug: string
): Promise<PublicPresentationLookupResult> {
  const normalizedSlug = (rawSlug ?? "").trim().toLowerCase();
  if (!normalizedSlug || !/^[a-z0-9-]{1,80}$/.test(normalizedSlug)) {
    return { available: false };
  }

  const [clinic, globalDefaultsRaw] = await Promise.all([
    prisma.clinic.findUnique({
      where: { presentationSlug: normalizedSlug },
      select: {
        name: true,
        presentationSlug: true,
        logoUrl: true,
        presentationConfig: true,
      },
    }),
    fetchGlobalPresentationDefaultsRaw(),
  ]);

  if (!clinic || !clinic.presentationSlug) {
    return { available: false };
  }

  const { especialidade, config } = resolvePublicPresentationConfig(
    globalDefaultsRaw,
    clinic.presentationConfig
  );

  if (!config.ativo) {
    return { available: false };
  }

  return {
    available: true,
    presentation: {
      mode: "clinic",
      slug: clinic.presentationSlug,
      nome: clinic.name.trim(),
      especialidade,
      logoUrl: sanitizePublicLogoUrl(clinic.logoUrl),
      presentationConfig: config,
    },
  };
}

/**
 * Resolve a origem pública preferindo `NEXT_PUBLIC_APP_URL` e usando headers da requisição como fallback SSR.
 */
export async function resolvePublicPresentationOrigin(): Promise<string> {
  const envOrigin = getConfiguredPublicAppOrigin();
  if (envOrigin) return envOrigin;

  try {
    const hdrs = await headers();
    const forwardedHost = hdrs.get("x-forwarded-host")?.split(",")[0]?.trim();
    const host = forwardedHost || hdrs.get("host")?.trim();
    if (!host) return "";

    const forwardedProto = hdrs.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto =
      forwardedProto ||
      (host.startsWith("localhost") || host.startsWith("127.0.0.1")
        ? "http"
        : "https");

    return normalizeAppOrigin(`${proto}://${host}`);
  } catch {
    return "";
  }
}

/**
 * Gera o QR Code vetorial SVG localmente (sem API externa) para projeção em telão.
 */
export async function generatePresentationQrSvg(url: string): Promise<string> {
  if (!url) return "";
  return QRCode.toString(url, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    width: 512,
    color: {
      dark: "#050B18",
      light: "#FFFFFF",
    },
  });
}
