import { headers } from "next/headers";
import QRCode from "qrcode";
import { listPlatformTenants, type PlatformTenant } from "@/lib/platform-api";
import {
  formatBirthDateDisplay,
  formatTestCpfDisplay,
  getConfiguredPublicAppOrigin,
  getDefaultEnvironmentPwaUrl,
  isValidEnvironmentSlug,
  normalizeAppOrigin,
  normalizeGlobalPresentationDefaults,
  resolveEffectiveEnvironmentWhatsApp,
  resolveEffectivePwaCpf,
  sanitizePresentationUrl,
  sanitizePublicLogoUrl,
  sanitizePublicPrimaryColor,
  type PublicEnvironmentPresentationDto,
} from "@/lib/presentation";
import { prisma } from "@/lib/prisma";

export type PublicEnvironmentPresentationLookupResult =
  | { available: true; presentation: PublicEnvironmentPresentationDto }
  | { available: false };

/**
 * Busca apenas o tenant público correspondente ao `envSlug` na plataforma via BFF server-side.
 * Nunca propaga erros nem segredos da plataforma para rotas públicas.
 */
async function findActivePlatformTenantBySlug(
  envSlug: string
): Promise<PlatformTenant | null> {
  try {
    const response = await listPlatformTenants();
    const match = response.tenants.find(
      (t) => t.slug.trim().toLowerCase() === envSlug
    );
    if (!match) return null;
    if (match.status !== "ativo") return null;
    return match;
  } catch (err) {
    console.error(
      "[presentation-server] Falha ao consultar ambiente na plataforma:",
      err instanceof Error ? err.name : "Error"
    );
    return null;
  }
}

/**
 * DTO público estritamente filtrado para `/apresentacao/[slug]`, `/apresentacao/[slug]/telao`
 * e `GET /api/public/presentation/[slug]`.
 *
 * BLINDAGEM LGPD / COMERCIAL / PLATAFORMA:
 * - Exige que o ambiente exista na plataforma e esteja com status `"ativo"` (ambientes suspensos
 *   ou removidos retornam `{ available: false }`).
 * - Exige que o Hub do ambiente não esteja pausado (`ativo !== false`).
 * - Jamais trafega `db_name`, URL do painel médico/prontuário, credenciais de painel, dados
 *   comerciais do HQ, contratos, CNPJ, CPF real, e-mails, telefones privados ou segredos internos.
 * - `pwaAcessoTeste` só é serializado quando `exibirAcessoPwaTeste === true` e houver valor preenchido.
 */
export async function getPublicEnvironmentPresentationBySlug(
  rawSlug: string
): Promise<PublicEnvironmentPresentationLookupResult> {
  const normalizedSlug = (rawSlug ?? "").trim().toLowerCase();
  if (!isValidEnvironmentSlug(normalizedSlug)) {
    return { available: false };
  }

  const [tenant, hubRecord, settings] = await Promise.all([
    findActivePlatformTenantBySlug(normalizedSlug),
    prisma.environmentPresentationHub.findUnique({
      where: { envSlug: normalizedSlug },
      select: {
        envSlug: true,
        ativo: true,
        whatsappNumero: true,
        whatsappMensagem: true,
        cpfTeste: true,
        pwaUrlOverride: true,
        exibirAcessoPwaTeste: true,
        pwaCpfTeste: true,
        pwaDataNascimentoTeste: true,
      },
    }),
    prisma.hqSettings.findUnique({
      where: { id: "default" },
      select: {
        presentationDefaults: true,
      },
    }),
  ]);

  if (!tenant) {
    return { available: false };
  }

  if (hubRecord && hubRecord.ativo === false) {
    return { available: false };
  }

  const globalDefaults = normalizeGlobalPresentationDefaults(
    settings?.presentationDefaults
  );

  const defaultPwaUrl = getDefaultEnvironmentPwaUrl(normalizedSlug);
  const resolvedPwaUrl = sanitizePresentationUrl(
    hubRecord?.pwaUrlOverride,
    defaultPwaUrl
  );

  const resolvedWhatsappNumero = resolveEffectiveEnvironmentWhatsApp(
    normalizedSlug,
    hubRecord?.whatsappNumero,
    tenant.whatsapp
  );

  const resolvedWhatsappMensagem =
    hubRecord?.whatsappMensagem?.trim() ||
    globalDefaults.whatsapp_mensagem_padrao;

  const resolvedCpfTeste = formatTestCpfDisplay(hubRecord?.cpfTeste);

  // Blindagem LGPD: quando exibirAcessoPwaTeste for false, forçar pwaCpf e pwaDataNascimento para null
  const exibirAcessoPwaTeste = Boolean(hubRecord?.exibirAcessoPwaTeste);
  const pwaCpfEfetivo = resolveEffectivePwaCpf(
    hubRecord?.pwaCpfTeste,
    hubRecord?.cpfTeste
  );
  const pwaDataNascimentoEfetiva = formatBirthDateDisplay(
    hubRecord?.pwaDataNascimentoTeste
  );

  const pwaCpf = exibirAcessoPwaTeste ? pwaCpfEfetivo : null;
  const pwaDataNascimento = exibirAcessoPwaTeste
    ? pwaDataNascimentoEfetiva
    : null;

  return {
    available: true,
    presentation: {
      slug: normalizedSlug,
      nome: tenant.nome.trim() || normalizedSlug,
      logoUrl: sanitizePublicLogoUrl(tenant.logo_url),
      corPrimaria: sanitizePublicPrimaryColor(tenant.cor_primaria),
      pwaUrl: resolvedPwaUrl,
      whatsappNumero: resolvedWhatsappNumero,
      whatsappMensagem: resolvedWhatsappMensagem,
      cpfTeste: resolvedCpfTeste,
      exibirAcessoPwaTeste,
      pwaCpf,
      pwaDataNascimento,
      whatsappComercial: globalDefaults.whatsapp_comercial || null,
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
