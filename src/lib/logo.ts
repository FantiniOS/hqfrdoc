export const LOGO_MAX_RAW_BYTES = 5 * 1024 * 1024; // 5 MB antes da compressão
export const LOGO_MAX_WIDTH = 640;
export const LOGO_MAX_HEIGHT = 240;

/**
 * Limite alvo no navegador para o Data URI final (~150 KB), mantendo o payload
 * JSON leve no tráfego HQ <-> VPS e no banco de metadados da plataforma.
 */
export const LOGO_TARGET_MAX_DATA_URI_BYTES = 150 * 1024;

/**
 * Teto defensivo no servidor BFF do HQ para Data URIs de logo.
 * Mantém folga segura acima dos ~150 KB gerados pelo otimizador do navegador
 * sem permitir uploads descontrolados de vários megabytes.
 */
export const LOGO_SERVER_MAX_DATA_URI_LENGTH = 260_000;
export const LOGO_MAX_URL_LENGTH = 500;

export const LOGO_ACCEPT_ATTRIBUTE =
  "image/png,image/webp,image/jpeg,.png,.webp,.jpg,.jpeg";

export const ALLOWED_LOGO_MIME_TYPES = new Set([
  "image/png",
  "image/webp",
  "image/jpeg",
  "image/jpg",
]);

export const ALLOWED_LOGO_EXTENSIONS = new Set([
  "png",
  "webp",
  "jpg",
  "jpeg",
]);

export const LOGO_DATA_URI_REGEX =
  /^data:image\/(?:webp|png|jpeg|jpg);base64,[A-Za-z0-9+/]+=*$/i;

export const LEGACY_LOGO_URL_REGEX = /^(?:https?:\/\/|\/)/i;

export function isLogoDataUri(value: string): boolean {
  return LOGO_DATA_URI_REGEX.test(value.trim());
}

export function isLegacyLogoUrl(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length <= LOGO_MAX_URL_LENGTH &&
    LEGACY_LOGO_URL_REGEX.test(trimmed)
  );
}

/**
 * Valida o valor de `logo_url` aceito pelo HQ e encaminhado à VPS:
 * - Data URI raster seguro (webp, png, jpeg) dentro do teto defensivo; OU
 * - URL legada (https://, http:// ou caminho relativo /) com até 500 chars.
 * Retorna `null` quando válido ou mensagem de erro amigável.
 */
export function validateLogoValue(rawValue: string): string | null {
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  if (trimmed.toLowerCase().startsWith("data:")) {
    if (!LOGO_DATA_URI_REGEX.test(trimmed)) {
      return "A imagem do logo deve estar em formato PNG, WebP ou JPEG válido.";
    }
    if (trimmed.length > LOGO_SERVER_MAX_DATA_URI_LENGTH) {
      return "A imagem do logo excede o tamanho máximo permitido. Escolha uma imagem mais leve.";
    }
    return null;
  }

  if (!LEGACY_LOGO_URL_REGEX.test(trimmed)) {
    return "Logo inválido. Envie uma imagem PNG, WebP ou JPEG.";
  }

  if (trimmed.length > LOGO_MAX_URL_LENGTH) {
    return "A URL do logo excede o tamanho máximo permitido.";
  }

  return null;
}

export function formatLogoByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toLocaleString("pt-BR", {
      minimumFractionDigits: kb < 10 ? 1 : 0,
      maximumFractionDigits: 1,
    })} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  })} MB`;
}

export function getDataUriFormatLabel(dataUri: string): string | null {
  const match = /^data:image\/(webp|png|jpeg|jpg);base64,/i.exec(
    dataUri.trim()
  );
  if (!match) return null;
  const raw = match[1].toLowerCase();
  if (raw === "webp") return "WebP";
  if (raw === "png") return "PNG";
  return "JPEG";
}

export function getClinicMonogram(name: string | null | undefined): string {
  const clean = (name ?? "").trim();
  if (!clean) return "FR";
  const words = clean
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]/g, ""))
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return "FR";
}
