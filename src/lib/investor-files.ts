import { NextResponse } from "next/server";

export const INVESTOR_FILE_MAX_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_INVESTOR_FILE_MIMES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const INVESTOR_FILE_ACCEPT =
  "application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp";

export type AllowedInvestorFileMime =
  | "application/pdf"
  | "image/png"
  | "image/jpeg"
  | "image/webp";

export interface ValidatedUploadedFile {
  nome: string;
  mime: AllowedInvestorFileMime;
  dados: Uint8Array<ArrayBuffer>;
  sizeBytes: number;
}

const MIME_TO_EXTENSION: Record<AllowedInvestorFileMime, string> = {
  "application/pdf": ".pdf",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

/**
 * Detecta o MIME real exclusivamente a partir dos magic bytes do arquivo.
 * Nunca confia na extensão do arquivo ou no header Content-Type enviado pelo cliente.
 */
export function detectMagicByteMime(
  bytes: Uint8Array
): AllowedInvestorFileMime | null {
  if (bytes.length < 12) return null;

  // PDF: "%PDF-" (25 50 44 46 2D)
  if (
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "application/pdf";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }

  // WebP: "RIFF" (52 49 46 46) .... "WEBP" (57 45 42 50)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function sanitizeStoredFilename(
  rawName: string | null | undefined,
  mime: AllowedInvestorFileMime
): string {
  const ext = MIME_TO_EXTENSION[mime];
  const baseOnly = (rawName ?? "")
    .replace(/^.*[\\/]/, "")
    .replace(/[\r\n\t\0"<>|:*?]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!baseOnly) {
    return `arquivo${ext}`;
  }

  const withoutTrailingDots = baseOnly.replace(/\.+$/, "");
  const trimmed = withoutTrailingDots.slice(0, 120).trim();
  if (!trimmed) {
    return `arquivo${ext}`;
  }

  const lower = trimmed.toLowerCase();
  const hasMatchingExt =
    (mime === "application/pdf" && lower.endsWith(".pdf")) ||
    (mime === "image/png" && lower.endsWith(".png")) ||
    (mime === "image/jpeg" &&
      (lower.endsWith(".jpg") || lower.endsWith(".jpeg"))) ||
    (mime === "image/webp" && lower.endsWith(".webp"));

  if (hasMatchingExt) return trimmed;
  return `${trimmed}${ext}`;
}

export function normalizeClientMime(rawMime: string | null | undefined): string {
  const lower = (rawMime ?? "").trim().toLowerCase();
  if (lower === "image/jpg") return "image/jpeg";
  return lower;
}

/**
 * Valida um objeto File vindo de request.formData():
 * - Tamanho máximo de 5 MB
 * - Magic bytes obrigatoriamente PDF, PNG, JPEG ou WebP
 * - Consistência entre MIME declarado (quando enviado) e magic bytes reais
 */
export async function validateUploadedInvestorFile(
  fileEntry: FormDataEntryValue | null | undefined
): Promise<
  | { ok: true; file: ValidatedUploadedFile | null }
  | { ok: false; error: string }
> {
  if (fileEntry === null || fileEntry === undefined) {
    return { ok: true, file: null };
  }

  if (typeof fileEntry === "string") {
    return { ok: true, file: null };
  }

  if (fileEntry.size === 0) {
    return { ok: true, file: null };
  }

  if (fileEntry.size > INVESTOR_FILE_MAX_BYTES) {
    return {
      ok: false,
      error: "O arquivo excede o limite máximo permitido de 5 MB.",
    };
  }

  const arrayBuffer = await fileEntry.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);

  if (bytes.byteLength === 0) {
    return { ok: false, error: "O arquivo enviado está vazio." };
  }

  if (bytes.byteLength > INVESTOR_FILE_MAX_BYTES) {
    return {
      ok: false,
      error: "O arquivo excede o limite máximo permitido de 5 MB.",
    };
  }

  const detectedMime = detectMagicByteMime(bytes);
  if (!detectedMime) {
    return {
      ok: false,
      error:
        "Formato de arquivo inválido ou não suportado. Envie apenas PDF, PNG, JPEG ou WebP.",
    };
  }

  const clientMime = normalizeClientMime(fileEntry.type);
  if (
    clientMime &&
    clientMime !== "application/octet-stream" &&
    (!ALLOWED_INVESTOR_FILE_MIMES.has(clientMime) || clientMime !== detectedMime)
  ) {
    return {
      ok: false,
      error:
        "O tipo declarado do arquivo não corresponde ao conteúdo real (magic bytes). Envie um arquivo PDF, PNG, JPEG ou WebP íntegro.",
    };
  }

  return {
    ok: true,
    file: {
      nome: sanitizeStoredFilename(fileEntry.name, detectedMime),
      mime: detectedMime,
      dados: bytes,
      sizeBytes: bytes.byteLength,
    },
  };
}

/**
 * Monta resposta HTTP binária segura para visualização inline ou download autenticado.
 */
export function buildSecureFileResponse(params: {
  dados: Uint8Array;
  nome: string;
  mime: string;
  download: boolean;
}): NextResponse {
  const detectedMime = detectMagicByteMime(params.dados);
  const safeMime: AllowedInvestorFileMime =
    detectedMime ??
    (ALLOWED_INVESTOR_FILE_MIMES.has(params.mime)
      ? (params.mime as AllowedInvestorFileMime)
      : "application/pdf");

  const safeFilename = sanitizeStoredFilename(params.nome, safeMime);
  const asciiFallback = safeFilename
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .trim() || `documento${MIME_TO_EXTENSION[safeMime]}`;

  const dispositionType = params.download ? "attachment" : "inline";
  const contentDisposition = `${dispositionType}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeFilename)}`;

  const bodyBytes = Uint8Array.from(params.dados);

  return new NextResponse(bodyBytes, {
    status: 200,
    headers: {
      "Content-Type": safeMime,
      "Content-Disposition": contentDisposition,
      "Content-Length": String(bodyBytes.byteLength),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store, max-age=0",
      "Pragma": "no-cache",
    },
  });
}
