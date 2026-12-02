export const DEFAULT_PRIMARY_COLOR = "#0F766E";
export const HEX_COLOR_REGEX = /^#[0-9A-F]{6}$/;

/**
 * Formata e normaliza a entrada de texto hexadecimal em tempo real:
 * - Mantém apenas dígitos hexadecimais (0-9, A-F) em maiúsculas, limitados a 6 chars.
 * - Garante sempre `#` na frente assim que houver qualquer dígito hexadecimal.
 * - Permite campo vazio ("") ou apenas "#" durante a digitação/apagamento.
 */
export function formatHexColorInput(raw: string): string {
  const digits = raw.replace(/[^0-9a-fA-F]/g, "").slice(0, 6).toUpperCase();
  if (!digits) {
    return raw.includes("#") ? "#" : "";
  }
  return `#${digits}`;
}

/**
 * Normaliza uma cor hexadecimal completa para `#RRGGBB` em maiúsculas.
 * Aceita valores com ou sem `#` e espaços extras nas extremidades.
 * Retorna `null` se não houver exatamente 6 dígitos hexadecimais válidos.
 */
export function normalizeHexColor(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withoutHash = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
  if (!/^[0-9a-fA-F]{6}$/.test(withoutHash)) {
    return null;
  }
  return `#${withoutHash.toUpperCase()}`;
}

/**
 * Converte uma cor para o formato exigido pelo `<input type="color">` (`#rrggbb` minúsculo).
 */
export function toColorPickerValue(
  raw: string | null | undefined,
  fallback = DEFAULT_PRIMARY_COLOR
): string {
  const normalized =
    normalizeHexColor(raw) ??
    normalizeHexColor(fallback) ??
    DEFAULT_PRIMARY_COLOR;
  return normalized.toLowerCase();
}
