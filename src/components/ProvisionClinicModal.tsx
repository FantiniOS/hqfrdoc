"use client";

import { useEffect, useMemo, useState } from "react";
import type { PlanTier } from "@prisma/client";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  Rocket,
  ShieldAlert,
  Smartphone,
  X,
} from "lucide-react";
import type { ClinicRecord } from "@/components/ClinicModal";
import { ClinicLogoUpload } from "@/components/ClinicLogoUpload";
import {
  DEFAULT_PRIMARY_COLOR,
  formatHexColorInput,
  normalizeHexColor,
  toColorPickerValue,
} from "@/lib/color";
import { validateLogoValue } from "@/lib/logo";
import type {
  PlatformTenant,
  ProvisionClinicPayload,
  ProvisionClinicResponse,
} from "@/lib/platform-api";

export const RESERVED_PLATFORM_SLUGS = new Set([
  "www",
  "api",
  "app",
  "hq",
  "admin",
  "mail",
  "ftp",
  "demo",
  "master",
  "postgres",
  "static",
  "cdn",
  "status",
  "suporte",
  "docs",
]);

export const PLATFORM_PLAN_OPTIONS = [
  { value: "profissional", label: "Profissional" },
  { value: "enterprise", label: "Enterprise" },
  { value: "starter", label: "Starter" },
  { value: "demo", label: "Demo" },
] as const;

const SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,40}[a-z0-9])?$/;

/**
 * Converte um subdomínio comercial (ex.: "clinica.frdoc.com.br", "https://clinica.frdoc.com.br" ou "Clínica Vida")
 * em um slug limpo compatível com a plataforma (minúsculas, números e hífens).
 */
export function sanitizeSubdomainToSlug(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\.frdoc\.com\.br.*$/, "")
    .replace(/\/.*$/, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
}

/** Sanitiza em tempo real durante a digitação permitindo hífens intermediários antes de finalizar. */
function sanitizeSlugInput(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, 42);
}

function mapPlanTierToPlatformPlan(tier?: PlanTier | null): string {
  switch (tier) {
    case "SMALL":
      return "starter";
    case "ENTERPRISE":
      return "enterprise";
    case "MEDIUM":
    case "LARGE":
    default:
      return "profissional";
  }
}

export function validatePlatformSlug(slug: string): string | null {
  const clean = slug.trim().toLowerCase();
  if (!clean) {
    return "Informe o subdomínio (slug) da clínica.";
  }
  if (clean.startsWith("app-")) {
    return "Slugs iniciados por 'app-' são reservados para o App PWA dos pacientes.";
  }
  if (RESERVED_PLATFORM_SLUGS.has(clean)) {
    return `O subdomínio "${clean}" é reservado pela plataforma FRdoc.`;
  }
  if (!SLUG_REGEX.test(clean)) {
    return "Use de 3 a 42 caracteres minúsculos (a-z, 0-9 e hífen apenas no meio).";
  }
  return null;
}

interface ApiErrorState {
  code: string;
  message: string;
  status: number;
  upstreamStatus?: number | null;
}

export function ProvisionClinicModal({
  open,
  clinic,
  onClose,
  onProvisioned,
}: {
  open: boolean;
  clinic?: ClinicRecord | null;
  onClose: () => void;
  onProvisioned: (tenant: PlatformTenant) => void;
}) {
  const [nome, setNome] = useState("");
  const [slug, setSlug] = useState("");
  const [plano, setPlano] = useState("profissional");
  const [corPrimaria, setCorPrimaria] = useState(DEFAULT_PRIMARY_COLOR);
  const [pickerColor, setPickerColor] = useState(() =>
    toColorPickerValue(DEFAULT_PRIMARY_COLOR)
  );
  const [whatsapp, setWhatsapp] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoProcessing, setLogoProcessing] = useState(false);

  const [diretoriaNome, setDiretoriaNome] = useState("");
  const [diretoriaEmail, setDiretoriaEmail] = useState("");
  const [diretoriaSenha, setDiretoriaSenha] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<ApiErrorState | null>(null);
  const [result, setResult] = useState<ProvisionClinicResponse | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    setSubmitting(false);
    setLogoProcessing(false);
    setValidationError(null);
    setApiError(null);
    setResult(null);
    setCopiedField(null);

    if (clinic) {
      setNome(clinic.name ?? "");
      setSlug(sanitizeSubdomainToSlug(clinic.subdomain));
      setPlano(mapPlanTierToPlatformPlan(clinic.planTier));
      setCorPrimaria(DEFAULT_PRIMARY_COLOR);
      setPickerColor(toColorPickerValue(DEFAULT_PRIMARY_COLOR));
      setWhatsapp(clinic.whatsapp ?? "");
      setLogoUrl("");
      setDiretoriaNome(clinic.responsibleName ?? "");
      setDiretoriaEmail(clinic.email ?? "");
      setDiretoriaSenha("");
    } else {
      setNome("");
      setSlug("");
      setPlano("profissional");
      setCorPrimaria(DEFAULT_PRIMARY_COLOR);
      setPickerColor(toColorPickerValue(DEFAULT_PRIMARY_COLOR));
      setWhatsapp("");
      setLogoUrl("");
      setDiretoriaNome("");
      setDiretoriaEmail("");
      setDiretoriaSenha("");
    }
  }, [open, clinic]);

  const normalizedSlug = useMemo(
    () => slug.trim().toLowerCase().replace(/-+$/g, ""),
    [slug]
  );

  const liveSlugWarning = useMemo(() => {
    if (!slug.trim()) return null;
    return validatePlatformSlug(normalizedSlug);
  }, [slug, normalizedSlug]);

  function handleColorPickerChange(rawValue: string) {
    const normalized = normalizeHexColor(rawValue);
    if (!normalized) return;
    setCorPrimaria(normalized);
    setPickerColor(normalized.toLowerCase());
    setValidationError(null);
  }

  function handleColorTextChange(rawValue: string) {
    const formatted = formatHexColorInput(rawValue);
    setCorPrimaria(formatted);
    const valid = normalizeHexColor(formatted);
    if (valid) {
      setPickerColor(valid.toLowerCase());
    }
    setValidationError(null);
  }

  function handleColorTextBlur() {
    const valid = normalizeHexColor(corPrimaria);
    if (valid) {
      setCorPrimaria(valid);
      setPickerColor(valid.toLowerCase());
    }
  }

  if (!open) return null;

  const previewSlug = normalizedSlug || "<slug>";
  const painelPreviewUrl = `https://${previewSlug}.frdoc.com.br`;
  const pwaPreviewUrl = `https://app-${previewSlug}.frdoc.com.br`;

  async function copyText(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(key);
      setTimeout(() => {
        setCopiedField((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      // Ignora caso área de transferência esteja bloqueada pelo navegador
    }
  }

  function buildWhatsAppSummary(res: ProvisionClinicResponse): string {
    const senhaLinha = res.diretoria.senha_temporaria
      ? `🔑 *Senha Temporária:* ${res.diretoria.senha_temporaria} _(exibição única — troca obrigatória no 1º acesso)_`
      : `🔑 *Senha Inicial:* Definida no provisionamento _(troca obrigatória no 1º acesso)_`;

    return [
      `✅ *Ambiente FRdoc Provisionado — ${res.tenant.nome}*`,
      ``,
      `🌐 *Painel Clínico (Web):*`,
      `${res.urls.painel}`,
      ``,
      `📱 *App PWA do Paciente (Web Instalável):*`,
      `${res.urls.app_paciente}`,
      ``,
      `👤 *Acesso Inicial da Diretoria:*`,
      `• *Responsável:* ${res.diretoria.nome}`,
      `• *E-mail:* ${res.diretoria.email}`,
      `• ${senhaLinha}`,
      ``,
      `Ambiente 100% Web + PWA instalável direto pelo navegador, com banco de dados isolado (${res.tenant.db_name}).`,
    ].join("\n");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (logoProcessing) return;
    setValidationError(null);
    setApiError(null);

    const finalSlug = normalizedSlug;
    const slugErr = validatePlatformSlug(finalSlug);
    if (slugErr) {
      setValidationError(slugErr);
      return;
    }

    if (nome.trim().length < 2) {
      setValidationError("Informe o nome da clínica (mínimo de 2 caracteres).");
      return;
    }

    const normalizedColor = corPrimaria.trim()
      ? normalizeHexColor(corPrimaria)
      : DEFAULT_PRIMARY_COLOR;
    if (!normalizedColor) {
      setValidationError(
        "A cor primária deve estar no formato hexadecimal #RRGGBB."
      );
      return;
    }

    if (diretoriaNome.trim().length < 2) {
      setValidationError("Informe o nome do responsável da Diretoria.");
      return;
    }

    if (!diretoriaEmail.trim() || !diretoriaEmail.includes("@")) {
      setValidationError("Informe um e-mail válido para o acesso da Diretoria.");
      return;
    }

    if (diretoriaSenha.trim() && diretoriaSenha.trim().length < 8) {
      setValidationError("A senha personalizada deve ter pelo menos 8 caracteres.");
      return;
    }

    const cleanLogoUrl = logoUrl.trim();
    if (cleanLogoUrl) {
      const logoErr = validateLogoValue(cleanLogoUrl);
      if (logoErr) {
        setValidationError(logoErr);
        return;
      }
    }

    const payload: ProvisionClinicPayload = {
      slug: finalSlug,
      nome: nome.trim(),
      plano,
      cor_primaria: normalizedColor,
      whatsapp: whatsapp.trim() || undefined,
      logo_url: cleanLogoUrl || undefined,
      diretoria: {
        nome: diretoriaNome.trim(),
        email: diretoriaEmail.trim().toLowerCase(),
        senha: diretoriaSenha.trim() || undefined,
      },
    };

    setSubmitting(true);
    try {
      const res = await fetch("/api/plataforma/provisionar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (res.status === 201 && data?.sucesso) {
        const created = data as ProvisionClinicResponse;
        setSlug(finalSlug);
        setResult(created);
        onProvisioned(created.tenant);
        return;
      }

      // NUNCA redireciona para /login nem encerra a sessão do HQ em 401 da plataforma
      setApiError({
        status: res.status,
        upstreamStatus:
          typeof data?.upstreamStatus === "number" ? data.upstreamStatus : null,
        code: typeof data?.code === "string" ? data.code : "PLATFORM_ERROR",
        message:
          typeof data?.error === "string" && data.error.trim()
            ? data.error
            : `Não foi possível concluir o provisionamento na plataforma (HTTP ${res.status}).`,
      });
    } catch {
      setApiError({
        status: 503,
        code: "PLATFORM_OFFLINE",
        message:
          "Plataforma offline ou inacessível no momento. Verifique a conexão e tente novamente.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  const tabelasCriadas =
    result?.metricas?.tabelas ??
    result?.metricas?.total_tabelas ??
    result?.metricas?.tables ??
    41;
  const alimentosCriados =
    result?.metricas?.alimentos ??
    result?.metricas?.alimentos_taco ??
    result?.metricas?.taco ??
    1437;
  const examesCriados =
    result?.metricas?.exames ??
    result?.metricas?.catalogo_exames ??
    125;
  const pacientesCriados = result?.metricas?.pacientes ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-xs">
      <div className="my-6 w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
              {result ? (
                <CheckCircle2 className="h-5 w-5" />
              ) : (
                <Rocket className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {result
                  ? "Credenciais de Entrega — Ambiente Provisionado"
                  : clinic
                    ? `Provisionar Ambiente — ${clinic.name}`
                    : "Provisionar Novo Ambiente na Plataforma"}
              </h2>
              <p className="text-xs text-slate-500">
                {result
                  ? "Exibição única das credenciais iniciais e confirmação do banco isolado."
                  : "Criação automatizada de banco PostgreSQL dedicado, catálogo clínico e acesso da Diretoria."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {result ? (
          /* ================= TELA DE CREDENCIAIS DE ENTREGA (201) ================= */
          <div className="space-y-5 p-6">
            {/* Alerta amarelo de exibição única */}
            <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Atenção: Exibição única da Senha Temporária
                </p>
                <p className="text-amber-800">
                  Copie e envie as credenciais abaixo antes de fechar esta janela. Por segurança, a senha inicial não é armazenada em texto puro e exigirá{" "}
                  <strong>troca obrigatória no 1º acesso</strong>.
                </p>
              </div>
            </div>

            {/* Itens individuais com botão Copiar */}
            <div className="space-y-2.5">
              {/* Painel Web */}
              <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    Painel Clínico (Web)
                  </p>
                  <a
                    href={result.urls.painel}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1.5 truncate font-mono font-mono-num text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    <span>{result.urls.painel}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("painel", result.urls.painel)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {copiedField === "painel" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      Copiar
                    </>
                  )}
                </button>
              </div>

              {/* App PWA do Paciente */}
              <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    App PWA do Paciente (Instalável via Navegador)
                  </p>
                  <a
                    href={result.urls.app_paciente}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-0.5 inline-flex items-center gap-1.5 truncate font-mono font-mono-num text-xs font-semibold text-sky-700 hover:underline"
                  >
                    <span>{result.urls.app_paciente}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("pwa", result.urls.app_paciente)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {copiedField === "pwa" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      Copiar
                    </>
                  )}
                </button>
              </div>

              {/* E-mail da Diretoria */}
              <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                    E-mail da Diretoria ({result.diretoria.nome})
                  </p>
                  <p className="mt-0.5 truncate font-mono font-mono-num text-xs font-semibold text-slate-900">
                    {result.diretoria.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText("email", result.diretoria.email)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  {copiedField === "email" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      Copiar
                    </>
                  )}
                </button>
              </div>

              {/* Senha Temporária */}
              <div className="flex flex-col gap-2 rounded-xl border border-amber-300 bg-amber-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5 text-amber-700" />
                    <p className="text-[11px] font-semibold tracking-wider text-amber-900 uppercase">
                      Senha Temporária (Exibição Única)
                    </p>
                    <span className="rounded-md border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                      Troca obrigatória no 1º acesso
                    </span>
                  </div>
                  <p className="mt-1 font-mono font-mono-num text-sm font-bold text-slate-900">
                    {result.diretoria.senha_temporaria ??
                      "(Senha definida manualmente no formulário)"}
                  </p>
                </div>
                {result.diretoria.senha_temporaria && (
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        "senha",
                        result.diretoria.senha_temporaria ?? ""
                      )
                    }
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                  >
                    {copiedField === "senha" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 text-amber-700" />
                        Copiar
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Métricas do Banco Criado */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Database className="h-3.5 w-3.5 text-emerald-600" />
                  Infraestrutura & Seed Inicial Concluídos
                </span>
                <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono font-mono-num text-xs font-semibold text-slate-800">
                  {result.tenant.db_name}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-mono font-mono-num text-sm font-semibold text-slate-900">
                    {tabelasCriadas}
                  </p>
                  <p className="text-[11px] text-slate-500">tabelas criadas</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-mono font-mono-num text-sm font-semibold text-slate-900">
                    {alimentosCriados.toLocaleString("pt-BR")}
                  </p>
                  <p className="text-[11px] text-slate-500">alimentos TACO</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-mono font-mono-num text-sm font-semibold text-slate-900">
                    {examesCriados.toLocaleString("pt-BR")}
                  </p>
                  <p className="text-[11px] text-slate-500">exames padrão</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <p className="font-mono font-mono-num text-sm font-semibold text-emerald-600">
                    {pacientesCriados}
                  </p>
                  <p className="text-[11px] text-slate-500">pacientes (limpo)</p>
                </div>
              </div>
            </div>

            {/* Footer de Entrega */}
            <div className="flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Concluir e Fechar
              </button>

              <button
                type="button"
                onClick={() =>
                  void copyText("whatsapp_summary", buildWhatsAppSummary(result))
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
              >
                {copiedField === "whatsapp_summary" ? (
                  <>
                    <Check className="h-4 w-4" />
                    Resumo Copiado para o WhatsApp!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copiar Resumo Completo para WhatsApp
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          /* ================= FORMULÁRIO DE PROVISIONAMENTO ================= */
          <form onSubmit={handleSubmit} className="space-y-5 p-6">
            {/* Identidade do Tenant */}
            <div className="space-y-3.5">
              <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Identidade & Domínio do Ambiente
              </h3>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nome da Clínica *
                  </label>
                  <input
                    type="text"
                    required
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Clínica Endocardio"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Subdomínio (slug) *
                  </label>
                  <input
                    type="text"
                    required
                    value={slug}
                    onChange={(e) => {
                      setSlug(sanitizeSlugInput(e.target.value));
                      setValidationError(null);
                    }}
                    placeholder="endocardio"
                    className={`w-full rounded-xl border bg-white px-3 py-2 font-mono font-mono-num text-sm text-slate-900 placeholder-slate-400 outline-none focus:ring-2 ${
                      liveSlugWarning
                        ? "border-rose-300 focus:border-rose-500 focus:ring-rose-500/20"
                        : "border-slate-300 focus:border-emerald-500 focus:ring-emerald-500/20"
                    }`}
                  />
                  {liveSlugWarning && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600">
                      {liveSlugWarning}
                    </p>
                  )}
                </div>

                <div className="min-w-0">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Plano na Plataforma
                  </label>
                  <select
                    value={plano}
                    onChange={(e) => setPlano(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  >
                    {PLATFORM_PLAN_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} ({opt.value})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="provision-tenant-primary-color"
                    className="mb-1 block text-xs font-medium text-slate-700"
                  >
                    Cor Primária (#RRGGBB)
                  </label>
                  <div className="flex w-full min-w-0 items-center gap-2">
                    <input
                      type="color"
                      aria-label="Seletor de cor primária"
                      value={pickerColor}
                      onChange={(e) =>
                        handleColorPickerChange(e.target.value)
                      }
                      className="h-10 w-10 shrink-0 cursor-pointer rounded-xl border border-slate-300 bg-white p-1 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 [&::-moz-color-swatch]:rounded-lg [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch]:rounded-lg [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
                    />
                    <input
                      id="provision-tenant-primary-color"
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={corPrimaria}
                      onChange={(e) => handleColorTextChange(e.target.value)}
                      onBlur={handleColorTextBlur}
                      placeholder="#0F766E"
                      className="h-10 min-w-0 w-full flex-1 rounded-xl border border-slate-300 bg-white px-3 font-mono font-mono-num text-sm text-slate-900 uppercase outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    WhatsApp (opcional)
                  </label>
                  <input
                    type="text"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(31) 99999-9999"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono font-mono-num text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="sm:col-span-2">
                  <ClinicLogoUpload
                    key={clinic?.id ?? "new-environment"}
                    value={logoUrl}
                    onChange={(nextValue) => {
                      setLogoUrl(nextValue);
                      setValidationError(null);
                    }}
                    clinicName={nome}
                    primaryColor={corPrimaria}
                    label="Logo da Clínica"
                    optional
                    disabled={submitting}
                    onProcessingChange={setLogoProcessing}
                  />
                </div>
              </div>

              {/* Preview em tempo real */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="mb-2 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                  Preview de Endereços (100% Web + PWA Instalável)
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <span className="block text-[10px] font-semibold text-slate-400 uppercase">
                      Painel da Equipe
                    </span>
                    <span className="font-mono font-mono-num text-xs font-medium text-emerald-700">
                      {painelPreviewUrl}
                    </span>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 uppercase">
                      <Smartphone className="h-3 w-3 text-sky-600" />
                      App PWA do Paciente
                    </span>
                    <span className="block font-mono font-mono-num text-xs font-medium text-sky-700">
                      {pwaPreviewUrl}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Bloco Acesso Inicial da Diretoria */}
            <div className="space-y-3.5 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                Acesso Inicial da Diretoria
              </h3>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Nome do Responsável / Diretoria *
                  </label>
                  <input
                    type="text"
                    required
                    value={diretoriaNome}
                    onChange={(e) => setDiretoriaNome(e.target.value)}
                    placeholder="Dr. Rafael Mendes"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    E-mail de Login *
                  </label>
                  <input
                    type="email"
                    required
                    value={diretoriaEmail}
                    onChange={(e) => setDiretoriaEmail(e.target.value)}
                    placeholder="diretoria@clinica.com.br"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Senha Inicial (opcional)
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={diretoriaSenha}
                    onChange={(e) => setDiretoriaSenha(e.target.value)}
                    placeholder="Deixe em branco para gerar senha temporária forte automaticamente"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>
            </div>

            {/* Alertas de erro sem limpar o formulário */}
            {validationError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {validationError}
              </div>
            )}

            {apiError && apiError.code === "PLATFORM_AUTH_FAILED" && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="font-semibold">
                    Falha de autenticação interna HQ ↔ Plataforma · HTTP{" "}
                    {apiError.upstreamStatus ?? apiError.status} (PLATFORM_AUTH_FAILED)
                  </p>
                  <p className="mt-0.5 text-rose-700">
                    {apiError.message} Sua sessão no FRdoc HQ permanece ativa.
                  </p>
                </div>
              </div>
            )}

            {apiError && apiError.code !== "PLATFORM_AUTH_FAILED" && (
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">
                    {apiError.status === 503
                      ? "Plataforma offline ou não configurada"
                      : apiError.status === 409
                        ? "Conflito de subdomínio ou registro já existente"
                        : "Não foi possível provisionar o ambiente"}{" "}
                    · HTTP {apiError.upstreamStatus ?? apiError.status} ({apiError.code})
                  </p>
                  <p className="mt-0.5 text-amber-800">{apiError.message}</p>
                </div>
              </div>
            )}

            {/* Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting || logoProcessing || Boolean(liveSlugWarning)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Provisionando Banco & Catálogo...
                  </>
                ) : (
                  <>
                    <Rocket className="h-3.5 w-3.5" />
                    Provisionar Ambiente
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
