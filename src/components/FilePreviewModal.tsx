"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  X,
} from "lucide-react";

export interface PreviewFileTarget {
  url: string;
  title: string;
  filename: string;
  mime: string;
}

export function FilePreviewModal({
  target,
  onClose,
}: {
  target: PreviewFileTarget | null;
  onClose: () => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) {
      setBlobUrl(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    setLoading(true);
    setError(null);
    setBlobUrl(null);

    async function loadFile() {
      if (!target) return;
      try {
        const res = await fetch(target.url, {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error ?? "Não foi possível carregar o arquivo."
          );
        }
        const blob = await res.blob();
        if (cancelled) return;
        createdObjectUrl = URL.createObjectURL(blob);
        setBlobUrl(createdObjectUrl);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Erro ao visualizar o arquivo."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadFile();

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [target]);

  useEffect(() => {
    if (!target) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const isPdf = target.mime === "application/pdf";
  const downloadUrl = `${target.url}${target.url.includes("?") ? "&" : "?"}download=1`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        onClick={onClose}
        aria-hidden="true"
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={target.title}
        className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#059669]">
              {isPdf ? (
                <FileText className="h-4 w-4" />
              ) : (
                <ImageIcon className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-[#0F172A]">
                {target.title}
              </h3>
              <p className="truncate text-[11px] text-[#64748B]">
                {target.filename}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {blobUrl && (
              <a
                href={blobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5 text-[#64748B]" />
                Nova aba
              </a>
            )}
            <a
              href={downloadUrl}
              download={target.filename}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              <Download className="h-3.5 w-3.5" />
              Baixar
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar visualização"
              className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-slate-200/70 hover:text-[#0F172A]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-100/70 p-4">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-20 text-xs text-[#64748B]">
              <Loader2 className="h-6 w-6 animate-spin text-[#059669]" />
              <span>Carregando visualização segura...</span>
            </div>
          ) : error ? (
            <div className="flex max-w-md flex-col items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-5 py-6 text-center text-xs text-rose-700">
              <AlertCircle className="h-5 w-5 text-rose-600" />
              <p className="font-medium">{error}</p>
              <a
                href={downloadUrl}
                className="mt-1 inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] shadow-xs hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Tentar baixar diretamente
              </a>
            </div>
          ) : blobUrl ? (
            isPdf ? (
              <iframe
                src={blobUrl}
                title={target.title}
                className="h-[72vh] w-full rounded-lg border border-[#E2E8F0] bg-white"
              />
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={blobUrl}
                alt={target.title}
                className="max-h-[72vh] max-w-full rounded-lg border border-[#E2E8F0] bg-white object-contain shadow-xs"
              />
            )
          ) : null}
        </div>
      </div>
    </div>
  );
}
