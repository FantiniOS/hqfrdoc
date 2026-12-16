import { z } from "zod";
import { normalizeHexColor } from "@/lib/color";
import { validateLogoValue } from "@/lib/logo";

export const DEFAULT_DEMO_WHATSAPP_NUMBER = "553173008147";
export const DEFAULT_PRESENTATION_WHATSAPP_MESSAGE =
  "Olá! Quero testar a triagem da FRdoc.";
export const DEFAULT_PRESENTATION_SUBTITLE =
  "Ecossistema Clínico para Endocrinologia";

export const ENVIRONMENT_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * Padrões globais salvos em HqSettings.presentationDefaults (JSON).
 * Mantém apenas os padrões realmente úteis para todos os ambientes provisionados.
 */
export interface PresentationGlobalDefaults {
  whatsapp_comercial: string;
  whatsapp_mensagem_padrao: string;
}

export const SYSTEM_PRESENTATION_DEFAULTS: PresentationGlobalDefaults = {
  whatsapp_comercial: "",
  whatsapp_mensagem_padrao: DEFAULT_PRESENTATION_WHATSAPP_MESSAGE,
};

/**
 * Registro administrativo salvo em `EnvironmentPresentationHub` (indexado por `envSlug`).
 */
export interface EnvironmentPresentationHubRecord {
  envSlug: string;
  ativo: boolean;
  whatsappNumero: string | null;
  whatsappMensagem: string | null;
  cpfTeste: string | null;
  pwaUrlOverride: string | null;
  exibirAcessoPwaTeste: boolean;
  pwaCpfTeste: string | null;
  pwaDataNascimentoTeste: string | null;
  pwaTesteLabel?: string | null;
  pwaTesteValor?: string | null;
  updatedAt?: string;
}

/**
 * DTO público estritamente filtrado (LGPD / Blindagem Comercial e Técnica).
 * - Nunca trafega db_name, painel médico/prontuário, credenciais de painel, valores comerciais,
 *   contratos, CNPJ, CPF real, e-mails, telefones privados ou chaves internas.
 * - Quando `exibirAcessoPwaTeste` for `false`, `pwaCpf` e `pwaDataNascimento` são sempre `null`.
 */
export interface PublicEnvironmentPresentationDto {
  slug: string;
  nome: string;
  logoUrl: string | null;
  corPrimaria: string | null;
  pwaUrl: string;
  whatsappNumero: string | null;
  whatsappMensagem: string;
  cpfTeste: string | null;
  exibirAcessoPwaTeste: boolean;
  pwaCpf: string | null;
  pwaDataNascimento: string | null;
  whatsappComercial: string | null;
}

const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed === "" ? null : trimmed;
      }
      return val;
    },
    z.string().max(max).nullable().optional()
  );

export const presentationDefaultsSchema = z.object({
  whatsapp_comercial: z.string().trim().max(32).optional().default(""),
  whatsapp_mensagem_padrao: z
    .string()
    .trim()
    .max(400)
    .optional()
    .default(DEFAULT_PRESENTATION_WHATSAPP_MESSAGE),
});

export const environmentHubUpdateSchema = z.object({
  ativo: z.boolean().default(true),
  whatsappNumero: optionalTrimmedString(32),
  whatsappMensagem: optionalTrimmedString(400),
  cpfTeste: optionalTrimmedString(32),
  pwaUrlOverride: z.preprocess(
    (val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed === "" ? null : trimmed;
      }
      return val;
    },
    z
      .string()
      .max(300, "URL do PWA muito longa.")
      .refine(
        (val) => {
          const normalized = sanitizePresentationUrl(val, "");
          return Boolean(normalized);
        },
        { message: "Informe uma URL válida iniciada por https:// ou http://." }
      )
      .nullable()
      .optional()
  ),
  exibirAcessoPwaTeste: z.boolean().default(false),
  pwaCpfTeste: optionalTrimmedString(32),
  pwaDataNascimentoTeste: z.preprocess(
    (val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      if (typeof val === "string") {
        const trimmed = val.trim();
        return trimmed === "" ? null : trimmed;
      }
      return val;
    },
    z
      .string()
      .max(20, "Data de nascimento inválida.")
      .refine((val) => isValidBirthDateBR(val), {
        message: "Informe a data de nascimento no formato DD/MM/AAAA (ex.: 15/03/1985).",
      })
      .nullable()
      .optional()
  ),
  pwaTesteLabel: optionalTrimmedString(80),
  pwaTesteValor: optionalTrimmedString(160),
});

export function isValidEnvironmentSlug(raw: string | null | undefined): boolean {
  const clean = (raw ?? "").trim().toLowerCase();
  if (!clean || clean === "telao") return false;
  return ENVIRONMENT_SLUG_REGEX.test(clean);
}

/**
 * URL padrão real do PWA do Paciente para um ambiente provisionado na plataforma.
 * Espelha exatamente a URL usada pelo botão `PWA` em "Ambientes na Plataforma".
 */
export function getDefaultEnvironmentPwaUrl(envSlug: string): string {
  const clean = envSlug.trim().toLowerCase();
  return `https://app-${clean}.frdoc.com.br`;
}

/**
 * Sanitiza número de WhatsApp para uso em `https://wa.me/{numero}`.
 * Preserva DDI 55 quando já informado; adiciona 55 para números brasileiros (10-11 dígitos).
 */
export function sanitizeWhatsAppNumber(
  raw: string | null | undefined
): string {
  const digits = (raw ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (!digits) return "";
  if (digits.startsWith("55") && digits.length >= 12) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

/**
 * Valida URL HTTP(S) segura evitando protocolos maliciosos (`javascript:`, `data:`, etc.).
 */
export function sanitizePresentationUrl(
  raw: string | null | undefined,
  fallback: string
): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return fallback;

  const candidate =
    /^https?:\/\//i.test(trimmed)
      ? trimmed
      : /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$/i.test(trimmed)
        ? `https://${trimmed}`
        : "";

  if (!candidate) return fallback;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return fallback;
    }
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return fallback;
  }
}

export function formatTestCpfDisplay(
  raw: string | null | undefined
): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  return trimmed;
}

/**
 * Máscara em tempo real para input de data de nascimento no padrão DD/MM/AAAA.
 */
export function formatBirthDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Normaliza data de nascimento para exibição em formato DD/MM/AAAA.
 */
export function formatBirthDateDisplay(
  raw: string | null | undefined
): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 8) {
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  }
  return trimmed;
}

export function isValidBirthDateBR(raw: string | null | undefined): boolean {
  const normalized = formatBirthDateDisplay(raw);
  if (!normalized) return false;
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(normalized);
  if (!match) return false;
  const day = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const year = Number.parseInt(match[3], 10);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Resolve o CPF efetivo de acesso ao PWA do Paciente:
 * usa `pwaCpfTeste` quando preenchido, ou herda automaticamente o `cpfTeste` do ambiente.
 */
export function resolveEffectivePwaCpf(
  pwaCpfTeste: string | null | undefined,
  cpfTeste: string | null | undefined
): string | null {
  const candidate = pwaCpfTeste?.trim() || cpfTeste?.trim() || null;
  return formatTestCpfDisplay(candidate);
}

export function normalizeGlobalPresentationDefaults(
  raw: unknown
): PresentationGlobalDefaults {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const rawMsg =
    typeof obj.whatsapp_mensagem_padrao === "string" &&
    obj.whatsapp_mensagem_padrao.trim()
      ? obj.whatsapp_mensagem_padrao.trim()
      : typeof obj.whatsapp_demo_mensagem === "string" &&
          obj.whatsapp_demo_mensagem.trim()
        ? obj.whatsapp_demo_mensagem.trim()
        : DEFAULT_PRESENTATION_WHATSAPP_MESSAGE;

  const rawCommercial =
    typeof obj.whatsapp_comercial === "string"
      ? obj.whatsapp_comercial.trim()
      : "";

  return {
    whatsapp_comercial: sanitizeWhatsAppNumber(rawCommercial),
    whatsapp_mensagem_padrao: rawMsg,
  };
}

/**
 * Resolve o número WhatsApp efetivo de um ambiente:
 * 1. Número configurado especificamente no Hub do ambiente;
 * 2. Número WhatsApp cadastrado na Identidade do ambiente na plataforma;
 * 3. Para a Clínica 0 (`demo`), fallback para o número oficial de demonstração (`553173008147`);
 * 4. Caso contrário, `null` (card do WhatsApp fica oculto no Hub Mobile).
 */
export function resolveEffectiveEnvironmentWhatsApp(
  envSlug: string,
  hubWhatsappNumero: string | null | undefined,
  tenantWhatsapp: string | null | undefined
): string | null {
  const fromHub = sanitizeWhatsAppNumber(hubWhatsappNumero);
  if (fromHub) return fromHub;

  const fromTenant = sanitizeWhatsAppNumber(tenantWhatsapp);
  if (fromTenant) return fromTenant;

  if (envSlug.trim().toLowerCase() === "demo") {
    return DEFAULT_DEMO_WHATSAPP_NUMBER;
  }

  return null;
}

export function sanitizePublicLogoUrl(
  rawLogo: string | null | undefined
): string | null {
  const trimmed = (rawLogo ?? "").trim();
  if (!trimmed) return null;
  const validationError = validateLogoValue(trimmed);
  if (validationError) return null;
  return trimmed;
}

export function sanitizePublicPrimaryColor(
  rawColor: string | null | undefined
): string | null {
  return normalizeHexColor(rawColor);
}

export function buildEnvironmentWhatsAppUrl(
  whatsappNumero: string | null | undefined,
  mensagem: string
): string | null {
  const phone = sanitizeWhatsAppNumber(whatsappNumero);
  if (!phone) return null;
  const cleanMsg =
    mensagem.trim() || DEFAULT_PRESENTATION_WHATSAPP_MESSAGE;
  return `https://wa.me/${phone}?text=${encodeURIComponent(cleanMsg)}`;
}

export function buildCommercialFooterWhatsAppUrl(
  whatsappComercial: string | null | undefined,
  environmentName: string
): string | null {
  const phone = sanitizeWhatsAppNumber(whatsappComercial);
  if (!phone) return null;
  const cleanName = environmentName.trim();
  const message = cleanName
    ? `Olá! Acabei de testar a apresentação da FRdoc (${cleanName}) e gostaria de falar com a equipe.`
    : "Olá! Acabei de testar a apresentação da FRdoc e gostaria de falar com a equipe.";
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function getPresentationHubPath(envSlug: string): string {
  return `/apresentacao/${encodeURIComponent(envSlug.trim().toLowerCase())}`;
}

export function getPresentationTelaoPath(envSlug: string): string {
  return `/apresentacao/${encodeURIComponent(envSlug.trim().toLowerCase())}/telao`;
}

export function normalizeAppOrigin(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  try {
    const parsed = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    );
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.origin;
  } catch {
    return "";
  }
}

export function getConfiguredPublicAppOrigin(): string {
  return normalizeAppOrigin(process.env.NEXT_PUBLIC_APP_URL);
}
