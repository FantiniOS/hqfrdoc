import type { PlanTier } from "@prisma/client";
import type { PlatformTenant } from "@/lib/platform-api";
import {
  PLATFORM_PLAN_OPTIONS,
  type OfficialPlatformPlanValue,
} from "@/lib/platform-plans";
import { resolveClinicPlanCode } from "@/lib/pricing";

export { PLATFORM_PLAN_OPTIONS };

export const RESERVED_PLATFORM_SLUGS = new Set([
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

export const PLATFORM_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,40}[a-z0-9])?$/;

/**
 * Converte um subdomínio comercial (ex.: "clinica.frdoc.com.br", "https://clinica.frdoc.com.br" ou "Clínica Vida")
 * em um slug limpo compatível com a plataforma (minúsculas, números e hífens).
 */
export function sanitizeSubdomainToSlug(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\.frdoc\.com\.br.*$/, "")
    .replace(/\/.*$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42)
    .replace(/-+$/g, "");
}

/** Sanitiza em tempo real durante a digitação permitindo hífens intermediários antes de finalizar. */
export function sanitizeSlugInput(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, 42);
}

/**
 * Gera sugestão automática de slug a partir do nome da clínica, evitando prefixos/nomes reservados.
 */
export function suggestSlugFromClinicName(
  rawName: string | null | undefined
): string {
  let slug = sanitizeSubdomainToSlug(rawName);
  if (!slug) return "";

  if (slug.startsWith("app-")) {
    const stripped = slug.replace(/^app-+/, "");
    slug =
      stripped.length >= 3
        ? stripped
        : `clinica-${stripped || "frdoc"}`.slice(0, 42).replace(/-+$/g, "");
  }

  if (RESERVED_PLATFORM_SLUGS.has(slug)) {
    slug = `${slug}-clinica`.slice(0, 42).replace(/-+$/g, "");
  }

  return slug;
}

/**
 * Sugere o slug inicial para uma clínica importada do HQ:
 * prioriza o subdomínio/slug já salvo e, quando ausente, gera a partir do nome fantasia ou razão social.
 */
export function suggestSlugFromClinic(clinic: {
  subdomain?: string | null;
  platformSlug?: string | null;
  name?: string | null;
  legalName?: string | null;
}): string {
  const fromPlatformSlug = sanitizeSubdomainToSlug(clinic.platformSlug);
  if (fromPlatformSlug) return fromPlatformSlug;

  const fromSubdomain = sanitizeSubdomainToSlug(clinic.subdomain);
  if (fromSubdomain) return fromSubdomain;

  const fromName = suggestSlugFromClinicName(clinic.name);
  if (fromName) return fromName;

  return suggestSlugFromClinicName(clinic.legalName);
}

export function validatePlatformSlug(slug: string): string | null {
  const clean = slug.trim().toLowerCase();
  if (!clean) {
    return "Informe o subdomínio (slug) da clínica.";
  }
  if (clean.startsWith("app-")) {
    return "Slugs iniciados por 'app-' são reservados para o App PWA dos pacientes.";
  }
  if (RESERVED_PLATFORM_SLUGS.has(clean)) {
    return `O subdomínio "${clean}" é reservado pela plataforma FRdoc.`;
  }
  if (!PLATFORM_SLUG_REGEX.test(clean)) {
    return "Use de 3 a 42 caracteres minúsculos (a-z, 0-9 e hífen apenas no meio).";
  }
  return null;
}

export function mapPlanTierToPlatformPlan(
  tier?: PlanTier | null,
  activeDoctors?: number | null
): OfficialPlatformPlanValue {
  const code = resolveClinicPlanCode(tier, activeDoctors);
  switch (code) {
    case "SOLO":
      return "solo";
    case "ESSENCIAL":
      return "essencial";
    case "PRO":
      return "pro";
    case "PRIME":
      return "prime";
    case "ENTERPRISE":
      return "enterprise";
    default:
      return "essencial";
  }
}

export function normalizeSearchText(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function digitsOnly(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/\D/g, "");
}

export interface ClinicProvisioningLinkFields {
  subdomain?: string | null;
  platformTenantId?: string | null;
  platformSlug?: string | null;
  platformDbName?: string | null;
  platformUrl?: string | null;
  provisionedAt?: string | null;
}

export interface TenantLookupMaps {
  byId: Map<string, PlatformTenant>;
  bySlug: Map<string, PlatformTenant>;
}

export interface ClinicProvisioningState {
  isProvisioned: boolean;
  hasPersistedLink: boolean;
  matchedTenant: PlatformTenant | null;
  displaySlug: string | null;
  displayUrl: string | null;
  provisionedAt: string | null;
}

export function buildTenantLookupMaps(
  tenants: PlatformTenant[]
): TenantLookupMaps {
  const byId = new Map<string, PlatformTenant>();
  const bySlug = new Map<string, PlatformTenant>();

  for (const tenant of tenants) {
    if (tenant.id?.trim()) {
      byId.set(tenant.id.trim(), tenant);
    }
    if (tenant.slug?.trim()) {
      bySlug.set(tenant.slug.trim().toLowerCase(), tenant);
    }
  }

  return { byId, bySlug };
}

export function resolveClinicProvisioningState(
  clinic: ClinicProvisioningLinkFields,
  lookups: TenantLookupMaps
): ClinicProvisioningState {
  const platformTenantId = clinic.platformTenantId?.trim() || null;
  const platformSlug = sanitizeSubdomainToSlug(clinic.platformSlug) || null;
  const subdomainSlug = sanitizeSubdomainToSlug(clinic.subdomain) || null;

  const matchedTenant =
    (platformTenantId ? lookups.byId.get(platformTenantId) ?? null : null) ??
    (platformSlug ? lookups.bySlug.get(platformSlug) ?? null : null) ??
    (subdomainSlug ? lookups.bySlug.get(subdomainSlug) ?? null : null);

  const hasPersistedLink = Boolean(
    clinic.provisionedAt || platformTenantId || platformSlug
  );

  const isProvisioned = Boolean(matchedTenant) || hasPersistedLink;

  const displaySlug =
    matchedTenant?.slug?.trim().toLowerCase() ||
    platformSlug ||
    (isProvisioned ? subdomainSlug : null) ||
    null;

  const displayUrl =
    clinic.platformUrl?.trim() ||
    (displaySlug ? `https://${displaySlug}.frdoc.com.br` : null);

  return {
    isProvisioned,
    hasPersistedLink,
    matchedTenant,
    displaySlug,
    displayUrl,
    provisionedAt: clinic.provisionedAt ?? matchedTenant?.criado_em ?? null,
  };
}
