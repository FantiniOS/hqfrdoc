"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  KeyRound,
  Loader2,
  QrCode,
  Save,
  Smartphone,
  X,
} from "lucide-react";
import { DEFAULT_PRIMARY_COLOR, normalizeHexColor } from "@/lib/color";
import type { PlatformTenant } from "@/lib/platform-api";
import {
  DEFAULT_DEMO_WHATSAPP_NUMBER,
  formatBirthDateDisplay,
  formatBirthDateInput,
  getConfiguredPublicAppOrigin,
  getDefaultEnvironmentPwaUrl,
  getPresentationHubPath,
  getPresentationTelaoPath,
  resolveEffectiveEnvironmentWhatsApp,
  resolveEffectivePwaCpf,
  SYSTEM_PRESENTATION_DEFAULTS,
  type EnvironmentPresentationHubRecord,
  type PresentationGlobalDefaults,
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

export function EnvironmentHubModal({
  open,
  tenant,
  initialHub,
  globalDefaults = SYSTEM_PRESENTATION_DEFAULTS,
  onClose,
  onSaved,
}: {
  open: boolean;
  tenant: PlatformTenant | null;
  initialHub: EnvironmentPresentationHubRecord | null;
  globalDefaults?: PresentationGlobalDefaults;
  onClose: () => void;
  onSaved: (hub: EnvironmentPresentationHubRecord) => void;
}) {
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [ativo, setAtivo] = useState(true);
  const [whatsappNumero, setWhatsappNumero] = useState("");
  const [whatsappMensagem, setWhatsappMensagem] = useState("");
  const [cpfTeste, setCpfTeste] = useState("");
  const [showPwaOverride, setShowPwaOverride] = useState(false);
  const [pwaUrlOverride, setPwaUrlOverride] = useState("");
  const [exibirAcessoPwaTeste, setExibirAcessoPwaTeste] = useState(false);
  const [pwaCpfTeste, setPwaCpfTeste] = useState("");
  const [pwaDataNascimentoTeste, setPwaDataNascimentoTeste] = useState("");
  const [liveDefaults, setLiveDefaults] =
    useState<PresentationGlobalDefaults>(globalDefaults);

  useEffect(() => {
    if (!open || !tenant) return;

    const envSlug = tenant.slug.trim().toLowerCase();
    const applyHubState = (hub: EnvironmentPresentationHubRecord | null) => {
      setAtivo(hub ? hub.ativo : true);
      setWhatsappNumero(hub?.whatsappNumero ?? "");
      setWhatsappMensagem(hub?.whatsappMensagem ?? "");
      setCpfTeste(hub?.cpfTeste ?? "");
      const overrideVal = hub?.pwaUrlOverride?.trim() ?? "";
      setPwaUrlOverride(overrideVal);
      setShowPwaOverride(Boolean(overrideVal));
      setExibirAcessoPwaTeste(Boolean(hub?.exibirAcessoPwaTeste));
      setPwaCpfTeste(hub?.pwaCpfTeste ?? "");
      setPwaDataNascimentoTeste(
        formatBirthDateDisplay(hub?.pwaDataNascimentoTeste) ?? ""
      );
    };

    setError(null);
    setSavedNotice(false);
    setCopiedLink(false);
    setLiveDefaults(globalDefaults);
    applyHubState(initialHub);

    let active = true;
    setLoadingRemote(true);
    fetch(`/api/plataforma/presentation-hub/${encodeURIComponent(envSlug)}`, {
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.presentationDefaults) {
          setLiveDefaults(data.presentationDefaults);
        }
        applyHubState(data.hub ?? null);
      })
      .catch(() => {
        // Mantém estado inicial sem travar o modal
      })
      .finally(() => {
        if (active) setLoadingRemote(false);
      });

    return () => {
      active = false;
    };
  }, [open, tenant, initialHub, globalDefaults]);

  if (!open || !tenant) return null;

  const envSlug = tenant.slug.trim().toLowerCase();
  const isDemo = envSlug === "demo";
  const isSuspended = tenant.status !== "ativo";
  const defaultPwaUrl = getDefaultEnvironmentPwaUrl(envSlug);
  const hubPath = getPresentationHubPath(envSlug);
  const telaoPath = getPresentationTelaoPath(envSlug);
  const accentColor =
    normalizeHexColor(tenant.cor_primaria) ?? DEFAULT_PRIMARY_COLOR;

  const effectiveWhatsapp = resolveEffectiveEnvironmentWhatsApp(
    envSlug,
    whatsappNumero,
    tenant.whatsapp
  );
  const previewPwaCpf = resolveEffectivePwaCpf(pwaCpfTeste, cpfTeste);
  const previewPwaBirth = formatBirthDateDisplay(pwaDataNascimentoTeste);
  const isPwaCpfInherited = !pwaCpfTeste.trim() && Boolean(cpfTeste.trim());

  async function handleCopyHubUrl() {
    const origin =
      getConfiguredPublicAppOrigin() ||
      (typeof window !== "undefined" ? window.location.origin : "");
    const fullUrl = `${origin}${hubPath}`;
    const ok = await copyTextSafe(fullUrl);
    if (!ok) return;
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2200);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(false);

    try {
      const res = await fetch(
        `/api/plataforma/presentation-hub/${encodeURIComponent(envSlug)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({
            ativo,
            whatsappNumero: whatsappNumero.trim() || null,
            whatsappMensagem: whatsappMensagem.trim() || null,
            cpfTeste: cpfTeste.trim() || null,
            pwaUrlOverride: showPwaOverride
              ? pwaUrlOverride.trim() || null
              : null,
            exibirAcessoPwaTeste,
            pwaCpfTeste: pwaCpfTeste.trim() || null,
            pwaDataNascimentoTeste: pwaDataNascimentoTeste.trim() || null,
          }),
        }
      );

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.hub) {
        setError(
          typeof data?.error === "string"
            ? data.error
            : "Erro ao salvar configurações do Hub de Apresentação."
        );
        return;
      }

      const savedHub = data.hub as EnvironmentPresentationHubRecord;
      onSaved(savedHub);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 3000);
    } catch {
      setError("Falha de comunicação ao salvar o Hub de Apresentação.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="my-6 w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Cabeçalho */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-cyan-300 shadow-xs">
              <QrCode className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="truncate text-base font-semibold text-slate-900">
                  Hub de Apresentação (QR Code)
                </h2>
                {isDemo && (
                  <span className="rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800">
                    Clínica 0 — Demo
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                <span className="font-medium text-slate-700">
                  {tenant.nome}
                </span>
                <span>·</span>
                <span className="font-mono">{envSlug}.frdoc.com.br</span>
                <span
                  title={`Cor primária: ${accentColor}`}
                  className="inline-block h-2.5 w-2.5 rounded-full border border-slate-300"
                  style={{ backgroundColor: accentColor }}
                />
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal Hub QR"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {/* Aviso se ambiente estiver suspenso na plataforma */}
          {isSuspended && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                Este ambiente está <strong>Suspenso</strong> na plataforma.
                Enquanto suspenso, o Hub público e o Telão exibem
                automaticamente a tela de apresentação indisponível.
              </span>
            </div>
          )}

          {/* Barra de Atalhos Diretos + Switch Ativo/Pausado */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={telaoPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800"
                >
                  <QrCode className="h-3.5 w-3.5 text-cyan-300" />
                  Abrir Telão (QR Code)
                </a>
                <a
                  href={hubPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition hover:border-emerald-300 hover:bg-emerald-50/50 hover:text-[#059669]"
                >
                  <Smartphone className="h-3.5 w-3.5 text-[#059669]" />
                  Abrir Hub Mobile
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyHubUrl()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  {copiedLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#059669]" />
                      <span className="text-[#059669]">Link copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      <span>Copiar Link do Hub</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-slate-200/80 pt-2.5">
              <div>
                <p className="text-xs font-semibold text-slate-900">
                  Link público do ambiente{" "}
                  <code className="ml-1 rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                    {hubPath}
                  </code>
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {ativo
                    ? "Ativo — acessível via QR Code sem login (apenas WhatsApp + PWA do Paciente)."
                    : "Pausado — link público bloqueado exibindo tela de apresentação indisponível."}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={ativo}
                aria-label="Ativar ou pausar link público deste ambiente"
                onClick={() => setAtivo((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  ativo ? "bg-[#059669]" : "bg-slate-300"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                    ativo ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>

          {loadingRemote && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Loader2 className="h-3 w-3 animate-spin text-[#059669]" />
              Sincronizando configurações salvas deste ambiente...
            </div>
          )}

          {/* Configurações Próprias deste Ambiente */}
          <div className="space-y-4">
            {/* WhatsApp do Ambiente + CPF de Teste */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-800">
                  Número WhatsApp do Ambiente (FRdoc Plus)
                </label>
                <input
                  type="text"
                  value={whatsappNumero}
                  onChange={(e) => setWhatsappNumero(e.target.value)}
                  placeholder={
                    tenant.whatsapp?.trim()
                      ? `Padrão Identidade: ${tenant.whatsapp.trim()}`
                      : isDemo
                        ? `Padrão Demo: ${DEFAULT_DEMO_WHATSAPP_NUMBER}`
                        : "Ex.: 5531999999999"
                  }
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-800">
                  CPF Fictício de Teste{" "}
                  <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input
                  type="text"
                  value={cpfTeste}
                  onChange={(e) => setCpfTeste(e.target.value)}
                  placeholder="Ex.: 123.456.789-00"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono-num text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
                />
              </div>
            </div>

            {effectiveWhatsapp ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-[11px] text-emerald-900">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]" />
                <span>
                  Botão WhatsApp ativo para{" "}
                  <strong className="font-mono font-mono-num">
                    +{effectiveWhatsapp}
                  </strong>
                  {!whatsappNumero.trim() && tenant.whatsapp?.trim()
                    ? " (herdado da Identidade deste ambiente)"
                    : !whatsappNumero.trim() && isDemo
                      ? " (número padrão oficial de demonstração)"
                      : ""}
                  .
                </span>
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  Nenhum WhatsApp cadastrado neste ambiente. O card de{" "}
                  <strong>Triagem no WhatsApp</strong> ficará oculto no Hub
                  Mobile até você preencher um número acima (ou na{" "}
                  <strong>Identidade</strong> do ambiente).
                </span>
              </div>
            )}

            {/* Mensagem Inicial do WhatsApp */}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-800">
                Mensagem Inicial do WhatsApp
              </label>
              <input
                type="text"
                value={whatsappMensagem}
                onChange={(e) => setWhatsappMensagem(e.target.value)}
                placeholder={liveDefaults.whatsapp_mensagem_padrao}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#059669] focus:ring-2 focus:ring-emerald-500/15"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Deixe em branco para usar o padrão global definido em
                Configurações.
              </p>
            </div>

            {/* URL do PWA do Paciente (Automática + Override Opcional) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Smartphone className="h-3.5 w-3.5 text-sky-600" />
                  URL do PWA do Paciente
                </span>
                <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                  {showPwaOverride && pwaUrlOverride.trim()
                    ? "Personalizada"
                    : "Automática da plataforma"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="truncate font-mono text-xs text-slate-700">
                  {showPwaOverride && pwaUrlOverride.trim()
                    ? pwaUrlOverride.trim()
                    : defaultPwaUrl}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (showPwaOverride) {
                      setShowPwaOverride(false);
                      setPwaUrlOverride("");
                    } else {
                      setShowPwaOverride(true);
                      if (!pwaUrlOverride.trim()) {
                        setPwaUrlOverride(defaultPwaUrl);
                      }
                    }
                  }}
                  className="shrink-0 text-[11px] font-medium text-[#059669] hover:underline"
                >
                  {showPwaOverride ? "Usar automática" : "Personalizar URL"}
                </button>
              </div>

              {showPwaOverride && (
                <div>
                  <input
                    type="text"
                    value={pwaUrlOverride}
                    onChange={(e) => setPwaUrlOverride(e.target.value)}
                    placeholder={defaultPwaUrl}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-[#059669]"
                  />
                </div>
              )}
            </div>

            {/* Dados de acesso ao PWA do Paciente (Telão e Celular) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                    Dados de acesso ao PWA do Paciente (Telão e Celular)
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Exibe CPF fictício e Data de nascimento no Passo 3 do Telão
                    e no Card 2 do Hub Mobile com cópia em 1 toque.
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={exibirAcessoPwaTeste}
                  aria-label="Exibir dados de acesso ao PWA do Paciente"
                  onClick={() => setExibirAcessoPwaTeste((prev) => !prev)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    exibirAcessoPwaTeste ? "bg-[#059669]" : "bg-slate-300"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                      exibirAcessoPwaTeste
                        ? "translate-x-5"
                        : "translate-x-0.5"
                    }`}
                  />
                </button>
              </div>

              {exibirAcessoPwaTeste && (
                <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-700">
                        CPF do PWA{" "}
                        <span className="font-normal text-slate-400">
                          (opcional)
                        </span>
                      </label>
                      <input
                        type="text"
                        value={pwaCpfTeste}
                        onChange={(e) => setPwaCpfTeste(e.target.value)}
                        placeholder="Mesmo CPF de teste do WhatsApp (deixe vazio para reutilizar)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#059669]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-700">
                        Data de nascimento
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={10}
                        value={pwaDataNascimentoTeste}
                        onChange={(e) =>
                          setPwaDataNascimentoTeste(
                            formatBirthDateInput(e.target.value)
                          )
                        }
                        placeholder="DD/MM/AAAA (ex.: 15/03/1985)"
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono-num text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-[#059669]"
                      />
                    </div>
                  </div>

                  {/* Prévia discreta de como será exibido no Telão e no Celular */}
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
                    <p className="font-semibold text-slate-800">
                      Prévia de exibição (Telão e Celular):
                    </p>
                    {previewPwaCpf || previewPwaBirth ? (
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-num">
                        <span>
                          <span className="font-sans text-slate-400">CPF:</span>{" "}
                          <strong className="text-slate-900">
                            {previewPwaCpf ?? "—"}
                          </strong>
                          {isPwaCpfInherited && (
                            <span className="ml-1 font-sans text-[10px] text-[#059669]">
                              (herdado do WhatsApp)
                            </span>
                          )}
                        </span>
                        <span>
                          <span className="font-sans text-slate-400">
                            Data de nascimento:
                          </span>{" "}
                          <strong className="text-slate-900">
                            {previewPwaBirth ?? "—"}
                          </strong>
                        </span>
                      </div>
                    ) : (
                      <p className="mt-0.5 text-amber-700">
                        Preencha o CPF (acima ou no campo CPF fictício de teste)
                        e/ou a Data de nascimento para exibir no Telão e no Hub
                        Mobile.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          {savedNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-[#059669]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Configurações do Hub de Apresentação salvas com sucesso.
            </div>
          )}

          {/* Rodapé */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Fechar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Salvar Hub QR
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
