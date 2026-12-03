"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  ImageOff,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { DEFAULT_PRIMARY_COLOR, normalizeHexColor } from "@/lib/color";
import {
  ALLOWED_LOGO_EXTENSIONS,
  ALLOWED_LOGO_MIME_TYPES,
  formatLogoByteSize,
  getClinicMonogram,
  getDataUriFormatLabel,
  isLogoDataUri,
  LOGO_ACCEPT_ATTRIBUTE,
  LOGO_MAX_HEIGHT,
  LOGO_MAX_RAW_BYTES,
  LOGO_MAX_WIDTH,
  LOGO_TARGET_MAX_DATA_URI_BYTES,
} from "@/lib/logo";

interface OptimizedLogoMeta {
  dataUri: string;
  fileName: string;
  mimeType: "image/webp" | "image/png";
  width: number;
  height: number;
  originalBytes: number;
  optimizedBytes: number;
}

const CHECKERBOARD_STYLE: React.CSSProperties = {
  backgroundColor: "#f8fafc",
  backgroundImage: [
    "linear-gradient(45deg, #e2e8f0 25%, transparent 25%)",
    "linear-gradient(-45deg, #e2e8f0 25%, transparent 25%)",
    "linear-gradient(45deg, transparent 75%, #e2e8f0 75%)",
    "linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)",
  ].join(", "),
  backgroundSize: "14px 14px",
  backgroundPosition: "0 0, 0 7px, 7px -7px, -7px 0",
};

function getFileExtension(fileName: string): string {
  const parts = fileName.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] ?? "" : "";
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        reject(
          new Error(
            "Não foi possível ler as dimensões da imagem selecionada."
          )
        );
        return;
      }
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(
        new Error(
          "Não foi possível carregar o arquivo selecionado. Verifique se é uma imagem PNG, WebP ou JPEG válida."
        )
      );
    };
    img.src = objectUrl;
  });
}

function drawResizedTransparentCanvas(
  img: HTMLImageElement,
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) {
    throw new Error(
      "Seu navegador não suportou o processamento da imagem via Canvas."
    );
  }
  // Mantém fundo 100% transparente (nunca preenche com cor sólida)
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, width, height);
  return canvas;
}

/**
 * Valida, redimensiona (máx. 640x240 mantendo proporção) e otimiza a imagem
 * preservando transparência (WebP com fallback automático para PNG) abaixo de ~150 KB.
 */
async function optimizeClinicLogoFile(
  file: File
): Promise<{ dataUri: string; meta: OptimizedLogoMeta }> {
  const mime = (file.type || "").toLowerCase().trim();
  const ext = getFileExtension(file.name);

  const validByMime = mime ? ALLOWED_LOGO_MIME_TYPES.has(mime) : false;
  const validByExt = ALLOWED_LOGO_EXTENSIONS.has(ext);
  if ((mime && !validByMime) || (!mime && !validByExt)) {
    throw new Error(
      "Formato não suportado. Envie uma imagem PNG, WebP ou JPEG (.png, .webp, .jpg)."
    );
  }

  if (file.size === 0) {
    throw new Error("O arquivo selecionado está vazio.");
  }

  if (file.size > LOGO_MAX_RAW_BYTES) {
    throw new Error(
      `Arquivo muito grande (${formatLogoByteSize(file.size)}). O limite antes da otimização é de 5 MB.`
    );
  }

  const img = await loadImageFromFile(file);

  const baseScale = Math.min(
    1,
    LOGO_MAX_WIDTH / img.naturalWidth,
    LOGO_MAX_HEIGHT / img.naturalHeight
  );
  const baseWidth = Math.max(1, Math.round(img.naturalWidth * baseScale));
  const baseHeight = Math.max(1, Math.round(img.naturalHeight * baseScale));

  const initialCanvas = drawResizedTransparentCanvas(img, baseWidth, baseHeight);

  // Detecta suporte real do navegador a exportação WebP (browsers sem suporte retornam image/png)
  const webpProbe = initialCanvas.toDataURL("image/webp", 0.9);
  const supportsWebp = webpProbe.startsWith("data:image/webp;base64,");

  let bestDataUri: string | null = null;
  let bestMime: "image/webp" | "image/png" = supportsWebp
    ? "image/webp"
    : "image/png";
  let bestWidth = baseWidth;
  let bestHeight = baseHeight;

  if (supportsWebp) {
    if (webpProbe.length <= LOGO_TARGET_MAX_DATA_URI_BYTES) {
      bestDataUri = webpProbe;
    } else {
      const qualities = [0.84, 0.78, 0.72, 0.64, 0.56, 0.48];
      for (const quality of qualities) {
        const candidate = initialCanvas.toDataURL("image/webp", quality);
        if (
          candidate.startsWith("data:image/webp;base64,") &&
          candidate.length <= LOGO_TARGET_MAX_DATA_URI_BYTES
        ) {
          bestDataUri = candidate;
          break;
        }
      }
    }

    if (!bestDataUri) {
      const dimensionScales = [0.85, 0.72, 0.6, 0.5, 0.4];
      for (const scale of dimensionScales) {
        const w = Math.max(1, Math.round(baseWidth * scale));
        const h = Math.max(1, Math.round(baseHeight * scale));
        if (Math.max(w, h) < 64) break;

        const scaledCanvas = drawResizedTransparentCanvas(img, w, h);
        for (const quality of [0.8, 0.68, 0.55]) {
          const candidate = scaledCanvas.toDataURL("image/webp", quality);
          if (
            candidate.startsWith("data:image/webp;base64,") &&
            candidate.length <= LOGO_TARGET_MAX_DATA_URI_BYTES
          ) {
            bestDataUri = candidate;
            bestWidth = w;
            bestHeight = h;
            break;
          }
        }
        if (bestDataUri) break;
      }
    }
  } else {
    // Fallback lossless preservando transparência em PNG
    const initialPng = initialCanvas.toDataURL("image/png");
    if (initialPng.length <= LOGO_TARGET_MAX_DATA_URI_BYTES) {
      bestDataUri = initialPng;
    } else {
      const dimensionScales = [0.85, 0.72, 0.6, 0.5, 0.4, 0.32];
      for (const scale of dimensionScales) {
        const w = Math.max(1, Math.round(baseWidth * scale));
        const h = Math.max(1, Math.round(baseHeight * scale));
        if (Math.max(w, h) < 64) break;

        const scaledCanvas = drawResizedTransparentCanvas(img, w, h);
        const candidate = scaledCanvas.toDataURL("image/png");
        if (candidate.length <= LOGO_TARGET_MAX_DATA_URI_BYTES) {
          bestDataUri = candidate;
          bestWidth = w;
          bestHeight = h;
          break;
        }
      }
    }
  }

  if (!bestDataUri || bestDataUri.length > LOGO_TARGET_MAX_DATA_URI_BYTES) {
    throw new Error(
      "Não foi possível reduzir esta imagem para abaixo de 150 KB preservando a qualidade. Tente um arquivo mais leve ou com menor detalhamento."
    );
  }

  return {
    dataUri: bestDataUri,
    meta: {
      dataUri: bestDataUri,
      fileName: file.name || "logo",
      mimeType: bestMime,
      width: bestWidth,
      height: bestHeight,
      originalBytes: file.size,
      optimizedBytes: bestDataUri.length,
    },
  };
}

export interface ClinicLogoUploadProps {
  value: string;
  onChange: (nextValue: string) => void;
  clinicName?: string;
  primaryColor?: string | null;
  label?: string;
  optional?: boolean;
  hadInitialLogo?: boolean;
  disabled?: boolean;
  onProcessingChange?: (processing: boolean) => void;
}

export function ClinicLogoUpload({
  value,
  onChange,
  clinicName,
  primaryColor,
  label = "Logo da Clínica",
  optional = false,
  hadInitialLogo = false,
  disabled = false,
  onProcessingChange,
}: ClinicLogoUploadProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);

  const [isDragging, setIsDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedMeta, setUploadedMeta] = useState<OptimizedLogoMeta | null>(
    null
  );
  const [loadedDimensions, setLoadedDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [imageBroken, setImageBroken] = useState(false);

  const cleanValue = value.trim();
  const hasLogo = cleanValue.length > 0;
  const monogram = getClinicMonogram(clinicName);
  const accentColor = normalizeHexColor(primaryColor) ?? DEFAULT_PRIMARY_COLOR;

  // Reinicia estados de prévia quando o valor muda externamente (ex.: abertura do modal ou troca de tenant)
  useEffect(() => {
    setImageBroken(false);
    setLoadedDimensions(null);
    if (!cleanValue) {
      setUploadedMeta(null);
    }
  }, [cleanValue]);

  // Limpa uploadedMeta caso o valor tenha sido substituído externamente por outro valor
  useEffect(() => {
    onProcessingChange?.(processing);
  }, [processing, onProcessingChange]);

  function openFilePicker() {
    if (disabled || processing) return;
    fileInputRef.current?.click();
  }

  async function processSelectedFile(file: File | null | undefined) {
    if (!file || disabled || processing) return;

    setError(null);
    setProcessing(true);
    try {
      const { dataUri, meta } = await optimizeClinicLogoFile(file);
      setUploadedMeta(meta);
      setImageBroken(false);
      setLoadedDimensions({ width: meta.width, height: meta.height });
      onChange(dataUri);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível processar a imagem selecionada."
      );
    } finally {
      setProcessing(false);
    }
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Limpa o input para permitir reenviar o mesmo arquivo após remoção
    e.target.value = "";
    void processSelectedFile(file);
  }

  function handleDragEnter(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || processing) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || processing) return;
    e.dataTransfer.dropEffect = "copy";
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (disabled || processing) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processSelectedFile(file);
    }
  }

  function handleRemoveLogo() {
    if (disabled || processing) return;
    setError(null);
    setUploadedMeta(null);
    setImageBroken(false);
    setLoadedDimensions(null);
    onChange("");
  }

  const activeUploadedMeta =
    uploadedMeta && uploadedMeta.dataUri === cleanValue ? uploadedMeta : null;
  const isDataUri = hasLogo && isLogoDataUri(cleanValue);
  const savedFormatLabel = isDataUri ? getDataUriFormatLabel(cleanValue) : null;
  const savedPayloadSize = isDataUri
    ? formatLogoByteSize(cleanValue.length)
    : null;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-slate-700"
        >
          {label}
          {optional && (
            <span className="ml-1 font-normal text-slate-400">(opcional)</span>
          )}
        </label>
        <span className="text-[11px] text-slate-400">
          PNG, WebP ou JPG · até 5 MB
        </span>
      </div>

      <input
        id={inputId}
        ref={fileInputRef}
        type="file"
        accept={LOGO_ACCEPT_ATTRIBUTE}
        onChange={handleFileInputChange}
        disabled={disabled || processing}
        className="sr-only"
      />

      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`rounded-xl border transition ${
          isDragging
            ? "border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20"
            : imageBroken
              ? "border-amber-300 bg-amber-50/40"
              : "border-slate-300 bg-slate-50/60"
        } ${disabled ? "opacity-60" : ""}`}
      >
        {hasLogo ? (
          <div className="p-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              {/* Prévia sobre fundo quadriculado sutil para conferir transparência */}
              <div
                onClick={openFilePicker}
                role="button"
                tabIndex={disabled || processing ? -1 : 0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    openFilePicker();
                  }
                }}
                title="Clique ou arraste outra imagem para trocar a logo"
                style={CHECKERBOARD_STYLE}
                className="relative flex h-20 w-full shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-slate-200 px-3 py-2 transition hover:border-emerald-400 sm:w-44"
              >
                {processing ? (
                  <div className="flex items-center gap-1.5 rounded-md bg-white/90 px-2.5 py-1 text-[11px] font-medium text-slate-600 shadow-xs">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                    Otimizando...
                  </div>
                ) : imageBroken ? (
                  <div className="flex flex-col items-center justify-center gap-1 rounded-md bg-white/90 px-2.5 py-1.5 text-center text-amber-700">
                    <ImageOff className="h-4 w-4" />
                    <span className="text-[10px] font-semibold">
                      Imagem indisponível
                    </span>
                  </div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={cleanValue}
                    src={cleanValue}
                    alt="Prévia da logo da clínica"
                    onLoad={(e) => {
                      setImageBroken(false);
                      setLoadedDimensions({
                        width: e.currentTarget.naturalWidth,
                        height: e.currentTarget.naturalHeight,
                      });
                    }}
                    onError={() => {
                      setImageBroken(true);
                      setLoadedDimensions(null);
                    }}
                    className="max-h-16 max-w-full object-contain"
                  />
                )}
              </div>

              {/* Metadados e ações */}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="min-w-0">
                  {activeUploadedMeta ? (
                    <>
                      <p
                        title={activeUploadedMeta.fileName}
                        className="truncate text-xs font-semibold text-slate-800"
                      >
                        {activeUploadedMeta.fileName}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono font-mono-num text-[10px] font-semibold text-emerald-700">
                          {formatLogoByteSize(activeUploadedMeta.optimizedBytes)}
                        </span>
                        <span className="font-mono font-mono-num">
                          {activeUploadedMeta.width}×{activeUploadedMeta.height}{" "}
                          px
                        </span>
                        <span>·</span>
                        <span className="uppercase">
                          {activeUploadedMeta.mimeType === "image/webp"
                            ? "WebP"
                            : "PNG"}
                        </span>
                        <span className="text-slate-400">
                          (transparência preservada)
                        </span>
                      </div>
                    </>
                  ) : isDataUri ? (
                    <>
                      <p className="text-xs font-semibold text-slate-800">
                        Logo atual do ambiente
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        {savedPayloadSize && (
                          <span className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono font-mono-num text-[10px] font-semibold text-slate-700">
                            {savedPayloadSize}
                          </span>
                        )}
                        {loadedDimensions && (
                          <span className="font-mono font-mono-num">
                            {loadedDimensions.width}×{loadedDimensions.height} px
                          </span>
                        )}
                        {savedFormatLabel && (
                          <>
                            <span>·</span>
                            <span>{savedFormatLabel}</span>
                          </>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-semibold text-slate-800">
                        Logo salva (URL anterior)
                      </p>
                      <p
                        title={cleanValue}
                        className="mt-0.5 truncate font-mono text-[11px] text-slate-500"
                      >
                        {cleanValue}
                      </p>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openFilePicker}
                    disabled={disabled || processing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-slate-500" />
                    Trocar Logo
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    disabled={disabled || processing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remover Logo
                  </button>
                </div>
              </div>
            </div>

            {imageBroken && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  {isDataUri
                    ? "Não foi possível exibir a imagem salva anteriormente."
                    : "Não foi possível carregar a imagem da URL antiga."}{" "}
                  Use <strong>Trocar Logo</strong> para enviar um arquivo do
                  computador ou <strong>Remover Logo</strong> para voltar ao
                  monograma padrão.
                </span>
              </div>
            )}
          </div>
        ) : (
          <div
            onClick={openFilePicker}
            className="flex cursor-pointer flex-col gap-3 p-3.5 transition hover:bg-slate-100/70 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-center gap-3">
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white shadow-xs"
                style={{ backgroundColor: accentColor }}
                title="Monograma padrão quando nenhuma logo está definida"
              >
                {processing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  monogram
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-800">
                  {processing
                    ? "Otimizando imagem..."
                    : isDragging
                      ? "Solte a imagem da logo aqui"
                      : "Clique ou arraste a logo da clínica"}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Redimensionada automaticamente até {LOGO_MAX_WIDTH}×
                  {LOGO_MAX_HEIGHT} px com fundo transparente.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openFilePicker();
              }}
              disabled={disabled || processing}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
            >
              {processing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              Escolher Logo
            </button>
          </div>
        )}
      </div>

      {!hasLogo && hadInitialLogo && (
        <p className="text-[11px] text-amber-700">
          Logo removida — ao salvar, o ambiente voltará a exibir o monograma
          padrão da clínica ({monogram}).
        </p>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
