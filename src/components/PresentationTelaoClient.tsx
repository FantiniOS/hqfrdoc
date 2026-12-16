"use client";

import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Maximize2,
  Minimize2,
  QrCode,
  Sparkles,
} from "lucide-react";
import {
  DEFAULT_PRESENTATION_ESPECIALIDADE,
  DEFAULT_PRESENTATION_SUBTITLE,
  getConfiguredPublicAppOrigin,
  getPresentationHubPath,
  type PublicPresentationDto,
} from "@/lib/presentation";

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback abaixo
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function PresentationTelaoClient({
  presentation,
  initialOrigin,
  initialQrSvg,
}: {
  presentation: PublicPresentationDto;
  initialOrigin: string;
  initialQrSvg: string;
}) {
  const configuredOrigin = getConfiguredPublicAppOrigin();
  const [origin, setOrigin] = useState<string>(
    configuredOrigin || initialOrigin
  );
  const [qrSvg, setQrSvg] = useState<string>(initialQrSvg);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloading, setDownloading] = useState<"png" | "svg" | null>(null);
  const [clinicLogoFailed, setClinicLogoFailed] = useState(false);

  const hubPath = useMemo(
    () => getPresentationHubPath(presentation.slug),
    [presentation.slug]
  );

  // Sincroniza com window.location.origin apenas quando NEXT_PUBLIC_APP_URL não estiver definida
  useEffect(() => {
    if (configuredOrigin) return;
    if (typeof window !== "undefined" && window.location.origin) {
      setOrigin((prev) =>
        prev === window.location.origin ? prev : window.location.origin
      );
    }
  }, [configuredOrigin]);

  const targetUrl = useMemo(() => {
    const cleanOrigin = origin.replace(/\/+$/, "");
    return cleanOrigin ? `${cleanOrigin}${hubPath}` : hubPath;
  }, [origin, hubPath]);

  const displayShortUrl = useMemo(
    () => targetUrl.replace(/^https?:\/\//i, ""),
    [targetUrl]
  );

  // Regera SVG vetorial localmente caso o origin seja resolvido no navegador
  useEffect(() => {
    if (!targetUrl || !targetUrl.startsWith("http")) return;
    let active = true;
    QRCode.toString(targetUrl, {
      type: "svg",
      errorCorrectionLevel: "M",
      margin: 2,
      width: 512,
      color: {
        dark: "#050B18",
        light: "#FFFFFF",
      },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        // Mantém SVG inicial
      });

    return () => {
      active = false;
    };
  }, [targetUrl]);

  // Monitora estado real de Fullscreen (F11 / botão)
  useEffect(() => {
    function handleFullscreenChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  async function handleToggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Alguns navegadores bloqueiam API fullscreen fora de gesto direto
    }
  }

  async function handleCopyLink() {
    const ok = await copyTextSafe(targetUrl);
    if (!ok) return;
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  }

  async function handleDownloadPng() {
    setDownloading("png");
    try {
      const dataUrl = await QRCode.toDataURL(targetUrl, {
        errorCorrectionLevel: "M",
        margin: 3,
        width: 1200,
        color: {
          dark: "#050B18",
          light: "#FFFFFF",
        },
      });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `qr-frdoc-${presentation.slug || "apresentacao"}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(null);
    }
  }

  async function handleDownloadSvg() {
    setDownloading("svg");
    try {
      const svgString = await QRCode.toString(targetUrl, {
        type: "svg",
        errorCorrectionLevel: "M",
        margin: 3,
        width: 1024,
        color: {
          dark: "#050B18",
          light: "#FFFFFF",
        },
      });
      const blob = new Blob([svgString], {
        type: "image/svg+xml;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `qr-frdoc-${presentation.slug || "apresentacao"}.svg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(null);
    }
  }

  const { mode, nome, especialidade, logoUrl, presentationConfig } = presentation;
  const showClinicLogo =
    mode === "clinic" && Boolean(logoUrl) && !clinicLogoFailed;

  const subtitle =
    especialidade &&
    especialidade.toLowerCase() !==
      DEFAULT_PRESENTATION_ESPECIALIDADE.toLowerCase()
      ? `Ecossistema Clínico para ${especialidade}`
      : DEFAULT_PRESENTATION_SUBTITLE;

  const cpfTeste = presentationConfig.cpf_teste_demo;

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#040A16] text-slate-100 selection:bg-cyan-500/30 selection:text-cyan-100">
      {/* Fundo arquitetônico navy + royal blue + ciano para projeção widescreen */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(60% 65% at 15% 10%, rgba(37,99,235,0.24) 0%, rgba(4,10,22,0) 65%), radial-gradient(50% 65% at 88% 55%, rgba(6,182,212,0.18) 0%, rgba(4,10,22,0) 70%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #94a3b8 1px, transparent 1px), linear-gradient(to bottom, #94a3b8 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      {/* Área Principal Widescreen */}
      <main className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 items-center px-6 py-8 sm:px-10 lg:px-14 xl:px-16">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12 xl:gap-16">
          {/* ESQUERDA: Marca Co-Branded + Título + 3 Passos Objetivos */}
          <div className="space-y-7 lg:col-span-7 xl:space-y-8">
            {/* Lockup de Marcas */}
            <div className="flex flex-wrap items-center gap-4">
              {/* Logo Oficial FRdoc inalterada */}
              <div className="inline-flex h-14 items-center justify-center rounded-2xl bg-white px-5 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.4)] ring-1 ring-white/25 sm:h-16 sm:px-6">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/frdoc-logo.png"
                  alt="FRdoc"
                  className="h-8 w-auto object-contain sm:h-9"
                />
              </div>

              {showClinicLogo && logoUrl && (
                <>
                  <span
                    aria-hidden="true"
                    className="text-xl font-light text-cyan-400/70"
                  >
                    ×
                  </span>
                  <div className="inline-flex h-14 max-w-[240px] items-center justify-center rounded-2xl bg-white px-5 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.4)] ring-1 ring-white/25 sm:h-16">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logoUrl}
                      alt={`Logo ${nome}`}
                      onError={() => setClinicLogoFailed(true)}
                      className="max-h-10 max-w-[200px] object-contain"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Badge Clínica Convidada / Subtítulo */}
            <div className="space-y-3">
              <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-4 py-1.5 text-xs font-semibold tracking-wide text-cyan-200 sm:text-sm">
                <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                {mode === "clinic" ? (
                  <span>
                    Apresentação exclusiva ·{" "}
                    <strong className="text-white">{nome}</strong>
                  </span>
                ) : (
                  <span>{subtitle}</span>
                )}
              </div>

              <h1 className="max-w-2xl text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[42px] xl:text-[52px] xl:leading-[1.08]">
                Teste o ecossistema{" "}
                <span className="bg-gradient-to-r from-blue-400 via-cyan-300 to-sky-300 bg-clip-text text-transparent">
                  FRdoc
                </span>{" "}
                no seu celular
              </h1>

              {mode === "clinic" && (
                <p className="text-base font-medium text-slate-300 sm:text-lg">
                  {subtitle}
                </p>
              )}
            </div>

            {/* 3 Passos Objetivos de Alta Legibilidade */}
            <ol className="space-y-3.5 sm:space-y-4">
              <li className="flex items-start gap-4 rounded-2xl border border-slate-800/90 bg-slate-900/65 px-5 py-4 backdrop-blur-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 font-mono-num text-base font-bold text-white shadow-md">
                  1
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className="text-base font-semibold text-white sm:text-lg xl:text-xl">
                    Aponte a câmera para o QR Code
                  </p>
                  <p className="mt-0.5 text-sm text-slate-400 sm:text-base">
                    Acesso instantâneo no navegador — sem instalar app e sem
                    criar conta.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-4 rounded-2xl border border-slate-800/90 bg-slate-900/65 px-5 py-4 backdrop-blur-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 font-mono-num text-base font-bold text-white shadow-md">
                  2
                </span>
                <div className="min-w-0 pt-0.5">
                  <p className="text-base font-semibold text-white sm:text-lg xl:text-xl">
                    Inicie a triagem no WhatsApp oficial
                  </p>
                  <p className="mt-0.5 text-sm text-slate-400 sm:text-base">
                    Experimente o atendimento inteligente do FRdoc Plus ao vivo.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-4 rounded-2xl border border-cyan-500/35 bg-gradient-to-r from-[#0C2142]/85 to-slate-900/75 px-5 py-4 backdrop-blur-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 font-mono-num text-base font-bold text-white shadow-md">
                  3
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  {cpfTeste ? (
                    <>
                      <p className="text-base font-semibold text-white sm:text-lg xl:text-xl">
                        Use o CPF de demonstração
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center rounded-xl border border-cyan-400/45 bg-[#050C1B] px-4 py-2 font-mono-num text-2xl font-bold tracking-wider text-cyan-200 shadow-inner sm:text-3xl xl:text-4xl">
                          {cpfTeste}
                        </span>
                        <span className="text-xs leading-snug text-slate-300 sm:text-sm">
                          Toque em <strong className="text-white">Retorno</strong>{" "}
                          e envie este CPF fictício
                        </span>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-base font-semibold text-white sm:text-lg xl:text-xl">
                        Explore a triagem e o Prontuário Demo
                      </p>
                      <p className="mt-0.5 text-sm text-slate-300 sm:text-base">
                        Navegue também pelo ambiente de demonstração da FRdoc
                        Plataforma.
                      </p>
                    </>
                  )}
                </div>
              </li>
            </ol>
          </div>

          {/* DIREITA: QR Code Vetorial Gigante em Moldura Branca de Alto Contraste */}
          <div className="flex flex-col items-center justify-center lg:col-span-5">
            <div className="relative flex flex-col items-center">
              {/* Halo azul/ciano sutil atrás da moldura */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-4 rounded-[36px] bg-gradient-to-br from-blue-500/30 via-cyan-400/20 to-blue-700/25 blur-2xl"
              />

              <div className="relative rounded-[30px] bg-white p-5 shadow-[0_28px_90px_rgba(0,0,0,0.6)] ring-4 ring-white/15 sm:p-7">
                <div
                  aria-label={`QR Code para ${targetUrl}`}
                  className="flex h-[260px] w-[260px] items-center justify-center overflow-hidden rounded-xl bg-white sm:h-[320px] sm:w-[320px] xl:h-[380px] xl:w-[380px] 2xl:h-[420px] 2xl:w-[420px] [&>svg]:block [&>svg]:h-full [&>svg]:w-full"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />

                <div className="mt-4 flex flex-col items-center border-t border-slate-200 pt-3.5 text-center">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wide text-slate-900 uppercase sm:text-sm">
                    <QrCode className="h-4 w-4 text-blue-600" />
                    <span>Escaneie com a câmera do celular</span>
                  </div>
                  <p
                    title={targetUrl}
                    className="mt-1 max-w-[300px] truncate font-mono text-[11px] font-medium text-slate-500 sm:max-w-[360px] sm:text-xs"
                  >
                    {displayShortUrl}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Controles Discretos no Rodapé (sem poluir a projeção) */}
      <footer className="relative z-10 border-t border-slate-800/60 bg-[#040A16]/70 px-6 py-3 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] font-medium text-slate-500">
            FRdoc · Modo Projeção para Reuniões e Eventos (pressione{" "}
            <kbd className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
              F11
            </kbd>{" "}
            para tela cheia)
          </p>

          <div className="flex flex-wrap items-center gap-2 opacity-70 transition-opacity hover:opacity-100 focus-within:opacity-100">
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:bg-slate-800 hover:text-white"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-cyan-300" />
                  <span>Sair da tela cheia</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 text-cyan-300" />
                  <span>Tela cheia</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:bg-slate-800 hover:text-white"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Link copiado</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-slate-400" />
                  <span>Copiar link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadPng()}
              disabled={downloading !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:bg-slate-800 hover:text-white disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" />
              <span>
                {downloading === "png" ? "Gerando..." : "Baixar QR (PNG)"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => void handleDownloadSvg()}
              disabled={downloading !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-cyan-400/50 hover:bg-slate-800 hover:text-white disabled:opacity-50"
            >
              <FileCode2 className="h-3.5 w-3.5 text-slate-400" />
              <span>
                {downloading === "svg" ? "Gerando..." : "Baixar QR (SVG)"}
              </span>
            </button>

            <a
              href={hubPath}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-cyan-400/50 hover:bg-slate-800 hover:text-white"
            >
              <span>Ver Hub</span>
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
