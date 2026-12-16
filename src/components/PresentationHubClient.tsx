"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  CalendarCheck2,
  Check,
  Copy,
  FileText,
  KeyRound,
  MessageCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  buildPresentationCommercialWhatsAppUrl,
  buildPresentationDemoWhatsAppUrl,
  DEFAULT_PRESENTATION_ESPECIALIDADE,
  DEFAULT_PRESENTATION_SUBTITLE,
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

export function PresentationHubClient({
  presentation,
}: {
  presentation: PublicPresentationDto;
}) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [clinicLogoFailed, setClinicLogoFailed] = useState(false);

  const { mode, nome, especialidade, logoUrl, presentationConfig } = presentation;
  const showClinicLogo =
    mode === "clinic" && Boolean(logoUrl) && !clinicLogoFailed;

  const subtitle =
    especialidade &&
    especialidade.toLowerCase() !==
      DEFAULT_PRESENTATION_ESPECIALIDADE.toLowerCase()
      ? `Ecossistema Clínico para ${especialidade}`
      : DEFAULT_PRESENTATION_SUBTITLE;

  const demoWhatsAppUrl = buildPresentationDemoWhatsAppUrl(presentationConfig);
  const commercialWhatsAppUrl = buildPresentationCommercialWhatsAppUrl(
    presentationConfig,
    nome,
    mode
  );

  const hasDemoCredentials =
    presentationConfig.exibir_credenciais_demo &&
    Boolean(
      presentationConfig.demo_usuario?.trim() ||
        presentationConfig.demo_senha?.trim()
    );

  async function handleCopy(key: string, value: string) {
    const ok = await copyTextSafe(value);
    if (!ok) return;
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 2200);
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#040A16] text-slate-100 selection:bg-cyan-500/30 selection:text-cyan-100">
      {/* Iluminação executiva navy + azul royal + ciano */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(85% 42% at 50% -5%, rgba(37,99,235,0.28) 0%, rgba(6,182,212,0.12) 45%, rgba(4,10,22,0) 100%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-72"
        style={{
          background:
            "radial-gradient(70% 100% at 50% 100%, rgba(14,116,144,0.16) 0%, rgba(4,10,22,0) 75%)",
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

            {showClinicLogo && logoUrl && (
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
                    onError={() => setClinicLogoFailed(true)}
                    className="max-h-8 max-w-[140px] object-contain"
                  />
                </div>
              </>
            )}
          </div>

          <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-cyan-200">
            <Sparkles className="h-3 w-3 text-cyan-300" />
            <span>
              {mode === "clinic"
                ? "Experiência Interativa Personalizada"
                : "Demonstração Oficial FRdoc"}
            </span>
          </div>

          {mode === "clinic" ? (
            <>
              <h1 className="mt-3.5 text-2xl font-bold tracking-tight text-white sm:text-[26px]">
                {nome}
              </h1>
              <p className="mt-1.5 text-sm font-medium text-slate-300">
                {subtitle}
              </p>
            </>
          ) : (
            <>
              <h1 className="mt-3.5 text-2xl font-bold tracking-tight text-white sm:text-[26px]">
                {subtitle}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                Teste na prática a triagem clínica no WhatsApp oficial e o
                prontuário especializado.
              </p>
            </>
          )}
        </header>

        {/* Blocos Interativos Mobile-First */}
        <section className="mt-7 flex-1 space-y-4">
          {/* CARD 1 (DESTAQUE) — FRdoc Plus Triagem WhatsApp */}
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
                  Passo 1
                </span>
              </div>

              <h2 className="mt-3.5 text-lg font-bold tracking-tight text-white">
                Testar Triagem WhatsApp ao Vivo
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">
                Envie uma mensagem para o WhatsApp oficial de demonstração e
                experimente a recepção clínica automatizada em tempo real.
              </p>

              <a
                href={demoWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 px-4 py-3.5 text-[15px] font-semibold text-white shadow-[0_10px_28px_rgba(37,99,235,0.45)] transition active:scale-[0.99] hover:brightness-110"
              >
                <MessageCircle className="h-5 w-5 shrink-0" />
                <span>Iniciar Triagem no WhatsApp</span>
                <ArrowUpRight className="h-4 w-4 shrink-0 opacity-90" />
              </a>

              {presentationConfig.cpf_teste_demo && (
                <div className="mt-4 rounded-2xl border border-slate-700/70 bg-[#050C1B]/85 p-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold tracking-wider text-cyan-300 uppercase">
                        CPF fictício de teste
                      </p>
                      <p className="mt-0.5 font-mono-num text-lg font-bold tracking-wide text-white">
                        {presentationConfig.cpf_teste_demo}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          "cpf",
                          presentationConfig.cpf_teste_demo ?? ""
                        )
                      }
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
                    e envie este CPF para ver a busca automática de cadastro.
                  </p>
                </div>
              )}
            </div>
          </article>

          {/* CARD 2 — Conhecer o Prontuário (FRdoc Plataforma) */}
          <article className="rounded-3xl border border-slate-800/90 bg-slate-900/75 p-5 shadow-[0_12px_36px_rgba(0,0,0,0.35)] backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-200">
                <FileText className="h-3 w-3 text-blue-300" />
                FRdoc Plataforma
              </span>
              <span className="text-[11px] font-medium text-slate-500">
                Passo 2
              </span>
            </div>

            <h2 className="mt-3 text-base font-bold tracking-tight text-white">
              Conhecer o Prontuário
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-slate-400">
              Navegue pelo prontuário endocrinológico, curvas metabólicas,
              exames e prescrição estruturada no ambiente de demonstração.
            </p>

            <a
              href={presentationConfig.prontuario_demo_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-blue-400/35 bg-blue-600/20 px-4 py-3 text-sm font-semibold text-blue-100 transition active:scale-[0.99] hover:border-blue-400/60 hover:bg-blue-600/30"
            >
              <span>Abrir Prontuário Demo</span>
              <ArrowUpRight className="h-4 w-4 shrink-0" />
            </a>

            {hasDemoCredentials && (
              <div className="mt-4 space-y-2.5 rounded-2xl border border-slate-800 bg-[#050C1B]/80 p-3.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-200/90">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span>
                    Ambiente de degustação com dados 100% fictícios
                  </span>
                </div>

                <div className="space-y-2">
                  {presentationConfig.demo_usuario && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/80 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
                          Usuário
                        </p>
                        <p className="truncate font-mono text-xs font-semibold text-slate-100">
                          {presentationConfig.demo_usuario}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            "demo_usuario",
                            presentationConfig.demo_usuario ?? ""
                          )
                        }
                        className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          copiedKey === "demo_usuario"
                            ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                            : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                        }`}
                      >
                        {copiedKey === "demo_usuario" ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  {presentationConfig.demo_senha && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-slate-900/80 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
                          Senha
                        </p>
                        <p className="truncate font-mono text-xs font-semibold text-slate-100">
                          {presentationConfig.demo_senha}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            "demo_senha",
                            presentationConfig.demo_senha ?? ""
                          )
                        }
                        className={`inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          copiedKey === "demo_senha"
                            ? "border-emerald-400/40 bg-emerald-500/20 text-emerald-200"
                            : "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                        }`}
                      >
                        {copiedKey === "demo_senha" ? (
                          <>
                            <Check className="h-3 w-3" />
                            <span>Copiado</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copiar</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </article>

          {/* CARD 3 — Falar com a FRdoc / Agendar Implantação (se WhatsApp comercial configurado) */}
          {commercialWhatsAppUrl && (
            <article className="rounded-3xl border border-slate-800/90 bg-slate-900/60 p-5 backdrop-blur-sm">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
                  <CalendarCheck2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold tracking-tight text-white">
                    Falar com a FRdoc
                  </h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-400">
                    Tire dúvidas técnicas, solicite uma proposta sob medida ou
                    agende a implantação da sua clínica.
                  </p>
                </div>
              </div>

              <a
                href={commercialWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-700 bg-slate-800/90 px-4 py-3 text-sm font-semibold text-white transition active:scale-[0.99] hover:border-cyan-400/40 hover:bg-slate-800"
              >
                <MessageCircle className="h-4 w-4 shrink-0 text-cyan-300" />
                <span>Agendar Implantação via WhatsApp</span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" />
              </a>
            </article>
          )}
        </section>

        {/* Rodapé institucional discreto */}
        <footer className="mt-8 flex flex-col items-center gap-1.5 text-center text-[11px] text-slate-500">
          <div className="inline-flex items-center gap-1.5 text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-cyan-400/80" />
            <span>Ambiente demonstrativo seguro · Sem necessidade de login</span>
          </div>
          <p>FRdoc · Tecnologia Médica para Endocrinologia</p>
        </footer>
      </main>
    </div>
  );
}
