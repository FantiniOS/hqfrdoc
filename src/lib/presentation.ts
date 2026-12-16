import { z } from "zod";
import { validateLogoValue } from "@/lib/logo";

export const DEFAULT_PRESENTATION_WHATSAPP_DEMO_NUMBER = "553173008147";
export const DEFAULT_PRESENTATION_WHATSAPP_DEMO_MESSAGE =
  "Olá! Quero testar a triagem da FRdoc.";
export const DEFAULT_PRESENTATION_PRONTUARIO_URL = "https://demo.frdoc.com.br";
export const DEFAULT_PRESENTATION_ESPECIALIDADE = "Endocrinologia";
export const DEFAULT_PRESENTATION_SUBTITLE =
  "Ecossistema Clínico para Endocrinologia";

export const RESERVED_PRESENTATION_SLUGS = new Set([
  "telao",
  "api",
  "admin",
  "hq",
  "login",
  "novo",
  "nova",
  "config",
  "configuracoes",
  "public",
  "static",
]);

export const PRESENTATION_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

/**
 * Configuração padrão global salva em HqSettings.presentationDefaults (JSON).
 */
export interface PresentationGlobalDefaults {
  whatsapp_demo_numero: string;
  whatsapp_demo_mensagem: string;
  cpf_teste_demo: string;
  prontuario_demo_url: string;
  exibir_credenciais_demo: boolean;
  demo_usuario: string;
  demo_senha: string;
  whatsapp_comercial: string;
}

/**
 * Override opcional salvo em Clinic.presentationConfig (JSON).
 * Campos nulos/ausentes herdam automaticamente os padrões globais do HQ.
 */
export interface ClinicPresentationConfigOverride {
  ativo?: boolean;
  especialidade?: string | null;
  whatsapp_demo_numero?: string | null;
  whatsapp_demo_mensagem?: string | null;
  cpf_teste_demo?: string | null;
  prontuario_demo_url?: string | null;
  exibir_credenciais_demo?: boolean | null;
  demo_usuario?: string | null;
  demo_senha?: string | null;
  whatsapp_comercial?: string | null;
}

/**
 * DTO público estrito de configuração do Hub — nunca inclui segredos nem credenciais
 * quando `exibir_credenciais_demo` for `false`.
 */
export interface PublicPresentationConfigDto {
  ativo: boolean;
  whatsapp_demo_numero: string;
  whatsapp_demo_mensagem: string;
  cpf_teste_demo: string | null;
  prontuario_demo_url: string;
  exibir_credenciais_demo: boolean;
  demo_usuario: string | null;
  demo_senha: string | null;
  whatsapp_comercial: string | null;
}

/**
 * DTO público estritamente filtrado (LGPD / Blindagem Comercial).
 * Nunca deve incluir CNPJ, CPF real, e-mail, telefone privado, mensalidade, contrato ou notas.
 */
export interface PublicPresentationDto {
  mode: "institutional" | "clinic";
  slug: string | null;
  nome: string;
  especialidade: string;
  logoUrl: string | null;
  presentationConfig: PublicPresentationConfigDto;
}

export const SYSTEM_PRESENTATION_DEFAULTS: PresentationGlobalDefaults = {
  whatsapp_demo_numero: DEFAULT_PRESENTATION_WHATSAPP_DEMO_NUMBER,
  whatsapp_demo_mensagem: DEFAULT_PRESENTATION_WHATSAPP_DEMO_MESSAGE,
  cpf_teste_demo: "",
  prontuario_demo_url: DEFAULT_PRESENTATION_PRONTUARIO_URL,
  exibir_credenciais_demo: false,
  demo_usuario: "",
  demo_senha: "",
  whatsapp_comercial: "",
};

const optionalShortString = (max: number) =>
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
  whatsapp_demo_numero: z
    .string()
    .trim()
    .max(32)
    .optional()
    .default(DEFAULT_PRESENTATION_WHATSAPP_DEMO_NUMBER),
  whatsapp_demo_mensagem: z
    .string()
    .trim()
    .max(400)
    .optional()
    .default(DEFAULT_PRESENTATION_WHATSAPP_DEMO_MESSAGE),
  cpf_teste_demo: z.string().trim().max(32).optional().default(""),
  prontuario_demo_url: z
    .string()
    .trim()
    .max(300)
    .optional()
    .default(DEFAULT_PRESENTATION_PRONTUARIO_URL),
  exibir_credenciais_demo: z.boolean().optional().default(false),
  demo_usuario: z.string().trim().max(120).optional().default(""),
  demo_senha: z.string().trim().max(120).optional().default(""),
  whatsapp_comercial: z.string().trim().max(32).optional().default(""),
});

export const clinicPresentationConfigSchema = z
  .object({
    ativo: z.boolean().optional(),
    especialidade: optionalShortString(100),
    whatsapp_demo_numero: optionalShortString(32),
    whatsapp_demo_mensagem: optionalShortString(400),
    cpf_teste_demo: optionalShortString(32),
    prontuario_demo_url: optionalShortString(300),
    exibir_credenciais_demo: z.boolean().nullable().optional(),
    demo_usuario: optionalShortString(120),
    demo_senha: optionalShortString(120),
    whatsapp_comercial: optionalShortString(32),
  })
  .strict();

/**
 * Converte qualquer texto (nome da clínica ou slug digitado) em um slug limpo,
 * sem acentos, minúsculo e seguro para URL.
 */
export function sanitizePresentationSlug(
  raw: string | null | undefined,
  fallback = "clinica"
): string {
  const normalized = (raw ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");

  let slug = normalized || fallback;
  if (RESERVED_PRESENTATION_SLUGS.has(slug)) {
    slug = `${slug}-clinica`.slice(0, 60).replace(/-+$/g, "");
  }
  return slug;
}

/**
 * Sanitiza durante digitação permitindo hífens intermediários.
 */
export function sanitizePresentationSlugTyping(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, 60);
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
  fallback = DEFAULT_PRESENTATION_PRONTUARIO_URL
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

export function normalizeGlobalPresentationDefaults(
  raw: unknown
): PresentationGlobalDefaults {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const str = (key: string, fallback: string) => {
    const val = obj[key];
    return typeof val === "string" && val.trim() ? val.trim() : fallback;
  };

  const optStr = (key: string) => {
    const val = obj[key];
    return typeof val === "string" ? val.trim() : "";
  };

  const demoNumber = sanitizeWhatsAppNumber(
    str("whatsapp_demo_numero", DEFAULT_PRESENTATION_WHATSAPP_DEMO_NUMBER)
  );

  return {
    whatsapp_demo_numero:
      demoNumber || DEFAULT_PRESENTATION_WHATSAPP_DEMO_NUMBER,
    whatsapp_demo_mensagem: str(
      "whatsapp_demo_mensagem",
      DEFAULT_PRESENTATION_WHATSAPP_DEMO_MESSAGE
    ),
    cpf_teste_demo: optStr("cpf_teste_demo"),
    prontuario_demo_url: sanitizePresentationUrl(
      str("prontuario_demo_url", DEFAULT_PRESENTATION_PRONTUARIO_URL),
      DEFAULT_PRESENTATION_PRONTUARIO_URL
    ),
    exibir_credenciais_demo: obj.exibir_credenciais_demo === true,
    demo_usuario: optStr("demo_usuario"),
    demo_senha: optStr("demo_senha"),
    whatsapp_comercial: sanitizeWhatsAppNumber(optStr("whatsapp_comercial")),
  };
}

export function parseClinicPresentationConfig(
  raw: unknown
): ClinicPresentationConfigOverride {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ativo: true };
  }
  const obj = raw as Record<string, unknown>;
  const strOrNull = (key: string): string | null | undefined => {
    if (!(key in obj)) return undefined;
    const val = obj[key];
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  };

  return {
    ativo: typeof obj.ativo === "boolean" ? obj.ativo : true,
    especialidade: strOrNull("especialidade"),
    whatsapp_demo_numero: strOrNull("whatsapp_demo_numero"),
    whatsapp_demo_mensagem: strOrNull("whatsapp_demo_mensagem"),
    cpf_teste_demo: strOrNull("cpf_teste_demo"),
    prontuario_demo_url: strOrNull("prontuario_demo_url"),
    exibir_credenciais_demo:
      typeof obj.exibir_credenciais_demo === "boolean"
        ? obj.exibir_credenciais_demo
        : null,
    demo_usuario: strOrNull("demo_usuario"),
    demo_senha: strOrNull("demo_senha"),
    whatsapp_comercial: strOrNull("whatsapp_comercial"),
  };
}

/**
 * Resolve a configuração pública final aplicando a cascata:
 * Padrões do Sistema -> Padrões Globais do HQ -> Overrides da Clínica.
 */
export function resolvePublicPresentationConfig(
  globalRaw: unknown,
  clinicRaw?: unknown
): {
  especialidade: string;
  config: PublicPresentationConfigDto;
} {
  const globals = normalizeGlobalPresentationDefaults(globalRaw);
  const override = clinicRaw ? parseClinicPresentationConfig(clinicRaw) : null;

  const ativo = override ? override.ativo !== false : true;
  const especialidade =
    override?.especialidade?.trim() || DEFAULT_PRESENTATION_ESPECIALIDADE;

  const resolvedDemoNumber =
    sanitizeWhatsAppNumber(override?.whatsapp_demo_numero) ||
    globals.whatsapp_demo_numero ||
    DEFAULT_PRESENTATION_WHATSAPP_DEMO_NUMBER;

  const resolvedDemoMessage =
    override?.whatsapp_demo_mensagem?.trim() ||
    globals.whatsapp_demo_mensagem ||
    DEFAULT_PRESENTATION_WHATSAPP_DEMO_MESSAGE;

  const resolvedCpf = formatTestCpfDisplay(
    override?.cpf_teste_demo ?? (globals.cpf_teste_demo || null)
  );

  const resolvedProntuarioUrl = sanitizePresentationUrl(
    override?.prontuario_demo_url || globals.prontuario_demo_url,
    DEFAULT_PRESENTATION_PRONTUARIO_URL
  );

  const exibirCredenciais =
    typeof override?.exibir_credenciais_demo === "boolean"
      ? override.exibir_credenciais_demo
      : globals.exibir_credenciais_demo;

  const rawDemoUser =
    override?.demo_usuario?.trim() || globals.demo_usuario.trim() || null;
  const rawDemoPass =
    override?.demo_senha?.trim() || globals.demo_senha.trim() || null;

  // Blindagem estrita: nunca trafegar usuário/senha demo quando o toggle estiver desligado
  const demoUsuario = exibirCredenciais ? rawDemoUser : null;
  const demoSenha = exibirCredenciais ? rawDemoPass : null;

  const resolvedCommercialPhone =
    sanitizeWhatsAppNumber(override?.whatsapp_comercial) ||
    globals.whatsapp_comercial ||
    null;

  return {
    especialidade,
    config: {
      ativo,
      whatsapp_demo_numero: resolvedDemoNumber,
      whatsapp_demo_mensagem: resolvedDemoMessage,
      cpf_teste_demo: resolvedCpf,
      prontuario_demo_url: resolvedProntuarioUrl,
      exibir_credenciais_demo: exibirCredenciais,
      demo_usuario: demoUsuario,
      demo_senha: demoSenha,
      whatsapp_comercial: resolvedCommercialPhone || null,
    },
  };
}

/**
 * Sanitiza `logoUrl` antes de incluir no DTO público.
 */
export function sanitizePublicLogoUrl(
  rawLogo: string | null | undefined
): string | null {
  const trimmed = (rawLogo ?? "").trim();
  if (!trimmed) return null;
  const validationError = validateLogoValue(trimmed);
  if (validationError) return null;
  return trimmed;
}

export function buildPresentationDemoWhatsAppUrl(
  config: PublicPresentationConfigDto
): string {
  const phone =
    sanitizeWhatsAppNumber(config.whatsapp_demo_numero) ||
    DEFAULT_PRESENTATION_WHATSAPP_DEMO_NUMBER;
  const message =
    config.whatsapp_demo_mensagem.trim() ||
    DEFAULT_PRESENTATION_WHATSAPP_DEMO_MESSAGE;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function buildPresentationCommercialWhatsAppUrl(
  config: PublicPresentationConfigDto,
  clinicName: string,
  mode: "institutional" | "clinic"
): string | null {
  const phone = sanitizeWhatsAppNumber(config.whatsapp_comercial);
  if (!phone) return null;

  const message =
    mode === "clinic" && clinicName.trim()
      ? `Olá! Acabei de ver a apresentação da FRdoc para a ${clinicName.trim()}.`
      : "Olá! Acabei de ver a apresentação da FRdoc e gostaria de agendar uma implantação.";

  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function getPresentationHubPath(slug?: string | null): string {
  const clean = (slug ?? "").trim();
  return clean ? `/apresentacao/${encodeURIComponent(clean)}` : "/apresentacao";
}

export function getPresentationTelaoPath(slug?: string | null): string {
  const clean = (slug ?? "").trim();
  return clean
    ? `/apresentacao/${encodeURIComponent(clean)}/telao`
    : "/apresentacao/telao";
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

/**
 * Monta o JSON limpo a ser persistido em `Clinic.presentationConfig`,
 * removendo chaves vazias para preservar a herança automática dos padrões globais.
 */
export function compactClinicPresentationConfigForStorage(
  input: ClinicPresentationConfigOverride
): ClinicPresentationConfigOverride {
  const clean: ClinicPresentationConfigOverride = {
    ativo: input.ativo !== false,
  };

  if (input.especialidade?.trim()) {
    clean.especialidade = input.especialidade.trim();
  }
  if (input.whatsapp_demo_numero?.trim()) {
    const num = sanitizeWhatsAppNumber(input.whatsapp_demo_numero);
    if (num) clean.whatsapp_demo_numero = num;
  }
  if (input.whatsapp_demo_mensagem?.trim()) {
    clean.whatsapp_demo_mensagem = input.whatsapp_demo_mensagem.trim();
  }
  if (input.cpf_teste_demo?.trim()) {
    clean.cpf_teste_demo = input.cpf_teste_demo.trim();
  }
  if (input.prontuario_demo_url?.trim()) {
    clean.prontuario_demo_url = sanitizePresentationUrl(
      input.prontuario_demo_url,
      DEFAULT_PRESENTATION_PRONTUARIO_URL
    );
  }
  if (typeof input.exibir_credenciais_demo === "boolean") {
    clean.exibir_credenciais_demo = input.exibir_credenciais_demo;
  }
  if (input.demo_usuario?.trim()) {
    clean.demo_usuario = input.demo_usuario.trim();
  }
  if (input.demo_senha?.trim()) {
    clean.demo_senha = input.demo_senha.trim();
  }
  if (input.whatsapp_comercial?.trim()) {
    const num = sanitizeWhatsAppNumber(input.whatsapp_comercial);
    if (num) clean.whatsapp_comercial = num;
  }

  return clean;
}
