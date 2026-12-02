// ============================================================================
// CLIENTE SERVER-SIDE DA API INTERNA DO FRdoc PLATAFORMA — FRdoc HQ
// ----------------------------------------------------------------------------
// USO EXCLUSIVO NO SERVIDOR (Route Handlers / Server Components).
// A chave FRDOC_PLATFORM_INTERNAL_SECRET NUNCA pode ser exposta ao navegador:
//  - não usar prefixo NEXT_PUBLIC_;
//  - não importar este módulo em componentes "use client";
//  - nunca logar a chave nem senhas (ex.: senha_temporaria).
// ============================================================================
import { NextResponse } from "next/server";
import { normalizeHexColor } from "@/lib/color";

export const PLATFORM_TIMEOUT_PROVISION_MS = 30_000;
export const PLATFORM_TIMEOUT_DEFAULT_MS = 10_000;

export type PlatformTenantStatus = "ativo" | "suspenso";

export interface PlatformTenant {
  id: string;
  slug: string;
  nome: string;
  db_name: string;
  status: PlatformTenantStatus;
  plano: string;
  logo_url: string | null;
  cor_primaria: string | null;
  whatsapp: string | null;
  criado_em?: string;
  atualizado_em?: string;
}

export interface PlatformListTenantsResponse {
  sucesso: true;
  total: number;
  tenants: PlatformTenant[];
}

export interface ProvisionClinicPayload {
  slug: string;
  nome: string;
  plano?: string;
  cor_primaria?: string;
  logo_url?: string;
  whatsapp?: string;
  diretoria: {
    nome: string;
    email: string;
    senha?: string;
  };
}

export interface ProvisionClinicResponse {
  sucesso: true;
  tenant: PlatformTenant;
  urls: { painel: string; app_paciente: string };
  diretoria: {
    nome: string;
    email: string;
    username: string;
    role: string;
    cargo: string;
    must_change_password: boolean;
    senha_temporaria?: string;
  };
  metricas: Record<string, number>;
}

export interface UpdateTenantPayload {
  status?: PlatformTenantStatus;
  nome?: string;
  plano?: string;
  cor_primaria?: string | null;
  logo_url?: string | null;
  whatsapp?: string | null;
}

export interface UpdateTenantResponse {
  sucesso: true;
  tenant: PlatformTenant;
  cache_invalidado: boolean;
  pool_evicted: boolean;
  cor_primaria_sincronizada?: boolean;
}

export class PlatformApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "PlatformApiError";
    this.status = status;
    this.code = code;
  }
}

function getPlatformConfig(): { baseUrl: string; secret: string } {
  const baseUrl = process.env.FRDOC_PLATFORM_API_URL?.trim().replace(/\/+$/, "");
  const secret = process.env.FRDOC_PLATFORM_INTERNAL_SECRET?.trim();

  if (!baseUrl || !secret) {
    throw new PlatformApiError(
      503,
      "PLATFORM_NOT_CONFIGURED",
      "Integração com a plataforma não configurada no servidor do HQ."
    );
  }
  return { baseUrl, secret };
}

function isConnectionError(err: unknown): boolean {
  const parts: string[] = [];
  let current: unknown = err;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    if (typeof current === "object") {
      const o = current as { code?: unknown; message?: unknown; cause?: unknown };
      if (typeof o.code === "string") parts.push(o.code);
      if (typeof o.message === "string") parts.push(o.message);
      current = o.cause;
    } else {
      break;
    }
  }
  const sig = parts.join(" ").toUpperCase();
  return (
    sig.includes("ECONNREFUSED") ||
    sig.includes("ENOTFOUND") ||
    sig.includes("ECONNRESET") ||
    sig.includes("EHOSTUNREACH") ||
    sig.includes("UND_ERR_CONNECT") ||
    sig.includes("FETCH FAILED")
  );
}

function safeUpstreamMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    for (const candidate of [record.message, record.detail, record.detalhes]) {
      if (typeof candidate === "string" && candidate.trim()) {
        return candidate.trim().slice(0, 300);
      }
    }
    if (
      typeof record.error === "string" &&
      record.error.trim() &&
      !/^[A-Z0-9_]{2,60}$/.test(record.error.trim())
    ) {
      return record.error.trim().slice(0, 300);
    }
    if (Array.isArray(record.issues) && record.issues.length > 0) {
      const first = record.issues[0];
      if (
        first &&
        typeof first === "object" &&
        typeof (first as { message?: unknown }).message === "string" &&
        (first as { message: string }).message.trim()
      ) {
        return (first as { message: string }).message.trim().slice(0, 300);
      }
    }
  }
  return fallback;
}

function normalizeTenantRecord(tenant: PlatformTenant): PlatformTenant {
  if (!tenant || typeof tenant !== "object") return tenant;
  const normalizedColor = normalizeHexColor(tenant.cor_primaria);
  if (!normalizedColor) return tenant;
  return { ...tenant, cor_primaria: normalizedColor };
}

function safeUpstreamCode(data: unknown, fallback: string): string {
  if (data && typeof data === "object") {
    const code = (data as { error?: unknown }).error;
    if (typeof code === "string" && /^[A-Z0-9_]{2,60}$/.test(code)) {
      return code;
    }
  }
  return fallback;
}

async function platformRequest<T>(
  method: "GET" | "POST" | "PATCH",
  path: string,
  options: { body?: unknown; timeoutMs: number }
): Promise<T> {
  const { baseUrl, secret } = getPlatformConfig();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${secret}`,
        Accept: "application/json",
        ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      throw new PlatformApiError(
        504,
        "PLATFORM_TIMEOUT",
        "A plataforma demorou demais para responder. Verifique o estado da operação antes de tentar novamente."
      );
    }
    if (isConnectionError(err)) {
      throw new PlatformApiError(
        503,
        "PLATFORM_OFFLINE",
        "A plataforma FRdoc está offline ou inacessível no momento. Tente novamente em instantes."
      );
    }
    throw new PlatformApiError(
      502,
      "PLATFORM_UNREACHABLE",
      "Falha inesperada ao comunicar com a plataforma FRdoc."
    );
  }
  clearTimeout(timeoutId);

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (response.ok) {
    return data as T;
  }

  const status = response.status;
  if (status === 400 || status === 404 || status === 409 || status === 422) {
    throw new PlatformApiError(
      status,
      safeUpstreamCode(
        data,
        status === 409
          ? "CONFLICT"
          : status === 404
            ? "NOT_FOUND"
            : "INVALID_REQUEST"
      ),
      safeUpstreamMessage(data, "Requisição recusada pela plataforma.")
    );
  }
  if (status === 401) {
    throw new PlatformApiError(
      401,
      "PLATFORM_AUTH_FAILED",
      "A plataforma recusou a chave interna do HQ. Verifique FRDOC_PLATFORM_INTERNAL_SECRET."
    );
  }
  if (status === 503) {
    throw new PlatformApiError(
      503,
      "PLATFORM_UNAVAILABLE",
      "A plataforma FRdoc está indisponível ou sem chave interna configurada."
    );
  }
  throw new PlatformApiError(
    502,
    "PLATFORM_ERROR",
    "A plataforma FRdoc retornou um erro interno ao processar a solicitação."
  );
}

export async function listPlatformTenants(): Promise<PlatformListTenantsResponse> {
  const data = await platformRequest<PlatformListTenantsResponse>(
    "GET",
    "/api/internal/tenants",
    {
      timeoutMs: PLATFORM_TIMEOUT_DEFAULT_MS,
    }
  );
  return {
    ...data,
    tenants: Array.isArray(data.tenants)
      ? data.tenants.map(normalizeTenantRecord)
      : [],
  };
}

export async function provisionPlatformClinic(
  payload: ProvisionClinicPayload
): Promise<ProvisionClinicResponse> {
  const data = await platformRequest<ProvisionClinicResponse>(
    "POST",
    "/api/internal/provisionar-clinica",
    { body: payload, timeoutMs: PLATFORM_TIMEOUT_PROVISION_MS }
  );
  return {
    ...data,
    tenant: data.tenant ? normalizeTenantRecord(data.tenant) : data.tenant,
  };
}

export async function updatePlatformTenant(
  slug: string,
  payload: UpdateTenantPayload
): Promise<UpdateTenantResponse> {
  const data = await platformRequest<UpdateTenantResponse>(
    "PATCH",
    `/api/internal/tenants/${encodeURIComponent(slug)}`,
    { body: payload, timeoutMs: PLATFORM_TIMEOUT_DEFAULT_MS }
  );
  return {
    ...data,
    tenant: data.tenant ? normalizeTenantRecord(data.tenant) : data.tenant,
  };
}

/** Converte qualquer erro em resposta HTTP limpa (sem vazar detalhes internos). */
export function platformErrorResponse(err: unknown, logLabel: string): NextResponse {
  const headers = { "Cache-Control": "no-store" };
  if (err instanceof PlatformApiError) {
    if (err.status >= 500) {
      console.error(`[${logLabel}] ${err.code}`);
    }
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status, headers }
    );
  }
  // Nunca logar payload/segredos: apenas o nome do erro
  console.error(`[${logLabel}] Falha inesperada:`, err instanceof Error ? err.name : "Error");
  return NextResponse.json(
    { error: "Erro interno ao comunicar com a plataforma.", code: "INTERNAL_ERROR" },
    { status: 500, headers }
  );
}
