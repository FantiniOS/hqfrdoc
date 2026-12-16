"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  KeyRound,
  MessageCircle,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import {
  buildCommercialFooterWhatsAppUrl,
  buildEnvironmentWhatsAppUrl,
  DEFAULT_PRESENTATION_SUBTITLE,
  type PublicEnvironmentPresentationDto,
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

function hexToRgba(hex: string | null, alpha: number): string {
  if (!hex || !/^#[0-9A-Fa-f]{6}$/.test(hex)) {
    return `rgba(37, 99, 235, ${alpha})`;
  }
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function PresentationHubClient({
  presentation,
}: {
  presentation: PublicEnvironmentPresentationDto;
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [envLogoFailed, setEnvLogoFailed] = useState(false);

  const {
    nome,
    logoUrl,
    corPrimaria,
    pwaUrl,
    whatsappNumero,
    whatsappMensagem,
    cpfTeste,
    exibirAcessoPwaTeste,
    pwaCpf,
    pwaDataNascimento,
    whatsappComercial,
  } = presentation;

  const showEnvLogo = Boolean(logoUrl) && !envLogoFailed;
  const showPwaTestCredentials =
    exibirAcessoPwaTeste && Boolean(pwaCpf || pwaDataNascimento);
  const whatsappUrl = buildEnvironmentWhatsAppUrl(
    whatsappNumero,
    whatsappMensagem
  );
  const commercialFooterUrl = buildCommercialFooterWhatsAppUrl(
    whatsappComercial,
    nome
  );

  async function handleCopy(key: string, value: string) {
    const ok = await copyTextSafe(value);
    if (!ok) return;
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 2200);
  }

  const accentGlowTop = hexToRgba(corPrimaria, 0.24);
  const accentPillBorder = hexToRgba(corPrimaria, 0.4);

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#040A16] text-slate-100 selection:bg-cyan-500/30 selection:text-cyan-100">
      {/* Iluminação executiva dark navy + royal/ciano + acento sutil do ambiente */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background: `radial-gradient(85% 42% at 50% -5%, ${accentGlowTop} 0%, rgba(6,182,212,0.12) 48%, rgba(4,10,22,0) 100%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-64"
        style={{
          background:
            "radial-gradient(70% 100% at 50% 100%, rgba(14,116,144,0.14) 0%, rgba(4,10,22,0) 75%)",
        }}
      />

      <main className="relative z-10 mx-auto flex min-h-screen w-full max-w-md flex-col px-4 pt-7 pb-10 sm:px-5 sm:pt-10">
        {/* Cabeçalho Co-Branded */}
        <header className="text-center">
          <div className="flex items-center justify-center gap-3">
            {/* Logo Oficial FRdoc sem alterações */}
            <div className="inline-flex h-12 items-center justify-center rounded-2xl bg-white px-4 py-2 shadow-[0_8px_30px_rgba(0,0,0,0.35)] ring-1 ring-white/25">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/frdoc-logo.png"
                alt="FRdoc"
                className="h-7 w-auto object-contain"
              />
            </div>

            {showEnvLogo && logoUrl && (
              <>
                <span
                  aria-hidden="true"
                  className="text-sm font-medium text-cyan-400/70"
                >
                  ×
                </span>
                <div className="inline-flex h-12 max-w-[168px] items-center justify-center rounded-2xl bg-white px-3.5 py-2 shadow-[0_8px_30px_rgba(0,0,0,0.35)] ring-1 ring-white/25">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoUrl}
                    alt={`Logo ${nome}`}
                    onError={() => setEnvLogoFailed(true)}
                    className="max-h-8 max-w-[140px] object-contain"
                  />
                </div>
              </>
            )}
          </div>

          <div
            className="mt-5 inline-flex items-center gap-1.5 rounded-full border bg-slate-900/70 px-3 py-1 text-[11px] font-semibold tracking-wide text-cyan-200"
            style={{ borderColor: accentPillBorder }}
          >
            <Sparkles className="h-3 w-3 text-cyan-300" />
            <span>Experiência Interativa no Celular</span>
          </div>

          <h1 className="mt-3.5 text-2xl font-bold tracking-tight text-white sm:text-[26px]">
            {nome}
          </h1>
          <p className="mt-1.5 text-sm font-medium text-slate-300">
            {DEFAULT_PRESENTATION_SUBTITLE}
          </p>
        </header>

        {/* Apenas os 2 Cards da Experiência Mobile: WhatsApp (FRdoc Plus) + PWA do Paciente */}
        <section className="mt-7 flex-1 space-y-4">
          {/* CARD 1 (DESTAQUE) — Triagem no WhatsApp (FRdoc Plus) */}
          {whatsappUrl && (
            <article className="relative overflow-hidden rounded-3xl border border-cyan-400/35 bg-gradient-to-b from-[#0E2144]/95 via-[#0B1730]/95 to-[#081226]/95 p-5 shadow-[0_20px_50px_rgba(2,132,199,0.22)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-12 -right-12 h-36 w-36 rounded-full bg-cyan-400/15 blur-2xl"
              />

              <div className="relative">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-400/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-300" />
                    FRdoc Plus · Ao Vivo
                  </span>
                  <span className="text-[11px] font-medium text-slate-400">
                    Experiência 1
                  </span>
                </div>

                <h2 className="mt-3.5 text-lg font-bold tracking-tight text-white">
                  Triagem no WhatsApp
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">
                  Inicie uma conversa no WhatsApp oficial deste ambiente e teste
                  a recepção clínica automatizada ao vivo.
                </p>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 px-4 py-3.5 text-[15px] font-semibold text-white shadow-[0_10px_28px_rgba(37,99,235,0.45)] transition active:scale-[0.99] hover:brightness-110"
                >
                  <MessageCircle className="h-5 w-5 shrink-0" />
                  <span>Iniciar Triagem no WhatsApp</span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 opacity-90" />
                </a>

                {cpfTeste && (
                  <div className="mt-4 rounded-2xl border border-slate-700/70 bg-[#050C1B]/85 p-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold tracking-wider text-cyan-300 uppercase">
                          CPF fictício de teste
                        </p>
                        <p className="mt-0.5 font-mono-num text-lg font-bold tracking-wide text-white">
                          {cpfTeste}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCopy("cpf", cpfTeste)}
                        className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
                          copiedKey === "cpf"
                            ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                            : "border-cyan-400/35 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25"
                        }`}
                      >
                        {copiedKey === "cpf" ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copiar CPF</span>
                          </>
                        )}
                      </button>
                    </div>

                    <p className="mt-2.5 border-t border-slate-800/80 pt-2 text-[11px] leading-relaxed text-slate-400">
                      Toque em <strong className="text-slate-200">Retorno</strong>{" "}
                      e envie este CPF para testar o reconhecimento automático.
                    </p>
                  </div>
                )}
              </div>
            </article>
          )}

          {/* CARD 2 — PWA do Paciente */}
          <article className="rounded-3xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-[0_12px_36px_rgba(0,0,0,0.35)] backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-200">
                <Smartphone className="h-3 w-3 text-sky-300" />
                App Web do Paciente
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                {whatsappUrl ? "Experiência 2" : "Acesso Direto"}
              </span>
            </div>

            <h2 className="mt-3 text-base font-bold tracking-tight text-white">
              PWA do Paciente
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">
              Aplicativo web do paciente com acompanhamento, orientações e
              experiência mobile completa direto no navegador — sem precisar
              baixar da loja.
            </p>

            <a
              href={pwaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-sky-400/35 bg-sky-500/20 px-4 py-3 text-sm font-semibold text-sky-100 transition active:scale-[0.99] hover:border-sky-400/60 hover:bg-sky-500/30"
            >
              <Smartphone className="h-4 w-4 shrink-0" />
              <span>Abrir PWA do Paciente</span>
              <ArrowUpRight className="h-4 w-4 shrink-0" />
            </a>

            {showPwaTestCredentials && (
              <div className="mt-4 space-y-2.5 rounded-2xl border border-slate-800 bg-[#050C1B]/85 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-200">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                  <span>Dados de acesso fictícios para teste</span>
                </div>

                <div className="space-y-2">
                  {pwaCpf && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/80 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold tracking-wider text-cyan-300 uppercase">
                          CPF
                        </p>
                        <p className="mt-0.5 truncate font-mono-num text-sm font-bold tracking-wide text-slate-100">
                          {pwaCpf}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCopy("pwa_cpf", pwaCpf)}
                        className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition active:scale-[0.98] ${
                          copiedKey === "pwa_cpf"
                            ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                            : "border-cyan-400/30 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/25"
                        }`}
                      >
                        {copiedKey === "pwa_cpf" ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Copiado!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {pwaDataNascimento && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/80 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold tracking-wider text-sky-300 uppercase">
                          Data de nascimento
                        </p>
                        <p className="mt-0.5 truncate font-mono-num text-sm font-bold tracking-wide text-slate-100">
                          {pwaDataNascimento}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy("pwa_nascimento", pwaDataNascimento)
                        }
                        className={`inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition active:scale-[0.98] ${
                          copiedKey === "pwa_nascimento"
                            ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                            : "border-sky-400/30 bg-sky-500/15 text-sky-100 hover:bg-sky-500/25"
                        }`}
                      >
                        {copiedKey === "pwa_nascimento" ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            <span>Copiado!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>

                <p className="border-t border-slate-800/80 pt-2 text-[11px] leading-relaxed text-slate-400">
                  Use estes dados fictícios para entrar no aplicativo do
                  paciente.
                </p>
              </div>
            )}
          </article>
        </section>

        {/* Rodapé discreto (com link sutil para equipe FRdoc se WhatsApp comercial global estiver preenchido) */}
        <footer className="mt-8 flex flex-col items-center gap-2.5 text-center text-[11px] text-slate-500">
          {commercialFooterUrl && (
            <a
              href={commercialFooterUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900/60 px-3.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-cyan-400/40 hover:text-cyan-200"
            >
              <MessageCircle className="h-3.5 w-3.5 text-cyan-400/80" />
              <span>Falar com a equipe FRdoc</span>
              <ArrowUpRight className="h-3 w-3 opacity-75" />
            </a>
          )}

          <div className="inline-flex items-center gap-1.5 text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-400/80" />
            <span>Acesso demonstrativo seguro · Sem login administrativo</span>
          </div>
          <p>FRdoc · Tecnologia Médica para Endocrinologia</p>
        </footer>
      </main>
    </div>
  );
}
