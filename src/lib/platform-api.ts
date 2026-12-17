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
import {
  normalizeMaxActiveDoctorsValue,
  normalizeOfficialPlatformPlan,
} from "@/lib/platform-plans";
import {
  normalizeServerHealthPayload,
  type ServerHealthResponse,
} from "@/lib/server-health";

export const PLATFORM_TIMEOUT_PROVISION_MS = 30_000;
export const PLATFORM_TIMEOUT_DELETE_MS = 30_000;
export const PLATFORM_TIMEOUT_BACKUP_MS = 120_000;
export const PLATFORM_TIMEOUT_DEFAULT_MS = 10_000;
export const PLATFORM_TIMEOUT_HEALTH_MS = 5_000;

export type PlatformTenantStatus = "ativo" | "suspenso";

export interface PlatformTenant {
  id: string;
  slug: string;
  nome: string;
  db_name: string;
  status: PlatformTenantStatus;
  plano: string;
  plan?: string;
  maxActiveDoctors?: number | null;
  max_active_doctors?: number | null;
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
  plan?: string;
  plano?: string;
  maxActiveDoctors?: number | null;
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

export interface HqProvisionClinicPayload extends ProvisionClinicPayload {
  clinicId?: string;
}

export interface HqLinkedClinicSummary {
  id: string;
  name: string;
  status: string;
  subdomain: string | null;
  platformTenantId: string | null;
  platformSlug: string | null;
  platformDbName: string | null;
  platformUrl: string | null;
  provisionedAt: string | null;
}

export type HqProvisionSyncStatus =
  | { synced: true; clinicId: string }
  | { synced: false; clinicId: string; warning: string };

export interface HqProvisionClinicResponse extends ProvisionClinicResponse {
  linkedClinic?: HqLinkedClinicSummary | null;
  hqSync?: HqProvisionSyncStatus;
}

export interface UpdateTenantPayload {
  status?: PlatformTenantStatus;
  nome?: string;
  plan?: string;
  plano?: string;
  maxActiveDoctors?: number | null;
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
  status_sincronizado?: boolean;
}

export interface DeleteTenantPayload {
  confirmSlug: string;
}

export interface HqUnlinkClinicStatus {
  synced: boolean;
  unlinkedCount?: number;
  warning?: string;
}

export interface DeleteTenantResponse {
  sucesso: true;
  slug?: string;
  db_name?: string;
  banco_removido?: string;
  database?: string;
  message?: string;
  tenant?: Partial<PlatformTenant> | null;
  deleted?: Partial<PlatformTenant> | null;
  hqUnlink?: HqUnlinkClinicStatus;
  [key: string]: unknown;
}

export interface PlatformTenantBackupStream {
  body: ReadableStream<Uint8Array> | ArrayBuffer;
  contentType: string;
  contentDisposition: string;
  contentLength: string | null;
}

export class PlatformApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly upstreamStatus: number | null;

  constructor(
    status: number,
    code: string,
    message: string,
    upstreamStatus: number | null = null
  ) {
    super(message);
    this.name = "PlatformApiError";
    this.status = status;
    this.code = code;
    this.upstreamStatus = upstreamStatus;
  }
}

function getPlatformConfig(): { baseUrl: string; secret: string } {
  const baseUrl = (
    process.env.FRDOC_PLATFORM_API_URL ||
    process.env.PLATFORM_API_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  const secret = (
    process.env.FRDOC_PLATFORM_INTERNAL_SECRET ||
    process.env.INTERNAL_API_SECRET ||
    ""
  ).trim();

  if (!baseUrl || !secret) {
    const missing: string[] = [];
    if (!baseUrl) {
      missing.push("FRDOC_PLATFORM_API_URL");
    }
    if (!secret) {
      missing.push("FRDOC_PLATFORM_INTERNAL_SECRET / INTERNAL_API_SECRET");
    }
    throw new PlatformApiError(
      503,
      "PLATFORM_NOT_CONFIGURED",
      `Integração com a plataforma não configurada no servidor do HQ (variável ausente: ${missing.join(", ")}).`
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

  const record = tenant as unknown as Record<string, unknown>;
  const rawPlanCandidate =
    typeof record.plan === "string" && record.plan.trim()
      ? record.plan.trim()
      : typeof record.plano === "string" && record.plano.trim()
        ? record.plano.trim()
        : "";
  const resolvedPlan = rawPlanCandidate
    ? (normalizeOfficialPlatformPlan(rawPlanCandidate) ?? rawPlanCandidate)
    : tenant.plano;

  const limitKeys = [
    "maxActiveDoctors",
    "max_active_doctors",
    "maxMedicosAtivos",
    "max_medicos_ativos",
  ] as const;

  let hasLimitField = false;
  let normalizedLimit: number | null = null;
  for (const key of limitKeys) {
    if (key in record && record[key] !== undefined) {
      hasLimitField = true;
      const parsed = normalizeMaxActiveDoctorsValue(record[key]);
      if (parsed !== null) {
        normalizedLimit = parsed;
        break;
      }
    }
  }

  const normalizedColor = normalizeHexColor(tenant.cor_primaria);

  return {
    ...tenant,
    plano: resolvedPlan,
    plan: resolvedPlan,
    ...(hasLimitField ? { maxActiveDoctors: normalizedLimit } : {}),
    ...(normalizedColor ? { cor_primaria: normalizedColor } : {}),
  };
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

function resolveSameHostHttpsUpgrade(
  originalUrl: string,
  locationHeader: string | null
): string | null {
  if (!locationHeader) return null;
  try {
    const orig = new URL(originalUrl);
    const next = new URL(locationHeader, orig);
    if (
      orig.protocol === "http:" &&
      next.protocol === "https:" &&
      orig.hostname === next.hostname &&
      orig.pathname === next.pathname &&
      orig.search === next.search
    ) {
      return next.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function throwUpstreamHttpError(status: number, data: unknown): never {
  const upstreamMsg = safeUpstreamMessage(data, "");

  if (status === 401) {
    throw new PlatformApiError(
      401,
      "PLATFORM_AUTH_FAILED",
      upstreamMsg
        ? `HTTP 401 da VPS: ${upstreamMsg} Verifique FRDOC_PLATFORM_INTERNAL_SECRET / INTERNAL_API_SECRET.`
        : "HTTP 401 da VPS: a plataforma recusou a chave interna do HQ. Verifique FRDOC_PLATFORM_INTERNAL_SECRET / INTERNAL_API_SECRET.",
      401
    );
  }
  if (status === 403) {
    throw new PlatformApiError(
      403,
      safeUpstreamCode(data, "PLATFORM_FORBIDDEN"),
      upstreamMsg
        ? `HTTP 403 da VPS: ${upstreamMsg}`
        : "HTTP 403 da VPS: acesso negado pela API interna da plataforma.",
      403
    );
  }
  if (
    status === 400 ||
    status === 404 ||
    status === 405 ||
    status === 409 ||
    status === 412 ||
    status === 413 ||
    status === 422 ||
    status === 429
  ) {
    const defaultCode =
      status === 409
        ? "CONFLICT"
        : status === 404
          ? "NOT_FOUND"
          : status === 405
            ? "METHOD_NOT_ALLOWED"
            : status === 412
              ? "PRECONDITION_FAILED"
              : status === 413
                ? "PAYLOAD_TOO_LARGE"
                : status === 429
                  ? "TOO_MANY_REQUESTS"
                  : "INVALID_REQUEST";
    const defaultMessage =
      status === 413
        ? "HTTP 413 da VPS: o payload enviado excedeu o limite aceito pela plataforma. Tente uma imagem de logo mais leve."
        : `HTTP ${status} da VPS: requisição recusada pela plataforma.`;
    throw new PlatformApiError(
      status,
      safeUpstreamCode(data, defaultCode),
      upstreamMsg ? `HTTP ${status} da VPS: ${upstreamMsg}` : defaultMessage,
      status
    );
  }
  if (status === 503) {
    throw new PlatformApiError(
      503,
      "PLATFORM_UNAVAILABLE",
      upstreamMsg
        ? `HTTP 503 da VPS: ${upstreamMsg}`
        : "HTTP 503 da VPS: a plataforma FRdoc está indisponível ou sem chave interna configurada.",
      503
    );
  }
  throw new PlatformApiError(
    502,
    safeUpstreamCode(data, "PLATFORM_ERROR"),
    upstreamMsg
      ? `HTTP ${status} da VPS: ${upstreamMsg}`
      : `HTTP ${status} da VPS: a plataforma FRdoc retornou erro interno ao processar a solicitação.`,
    status
  );
}

async function executePlatformFetch(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: {
    body?: unknown;
    timeoutMs: number;
    accept?: string;
    extraHeaders?: Record<string, string>;
  }
): Promise<Response> {
  const { baseUrl, secret } = getPlatformConfig();
  const initialUrl = `${baseUrl}${path}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs);

  const requestHeaders: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    "X-Internal-Secret": secret,
    Accept: options.accept ?? "application/json",
    ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(options.extraHeaders ?? {}),
  };
  const serializedBody =
    options.body !== undefined ? JSON.stringify(options.body) : undefined;

  let response: Response;
  try {
    response = await fetch(initialUrl, {
      method,
      headers: requestHeaders,
      body: serializedBody,
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal,
    });

    // Evita perda silenciosa do header Authorization em redirects HTTP -> HTTPS no mesmo host (ex.: Caddy 308)
    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 307 ||
      response.status === 308
    ) {
      const upgradedUrl = resolveSameHostHttpsUpgrade(
        initialUrl,
        response.headers.get("location")
      );
      if (upgradedUrl) {
        response = await fetch(upgradedUrl, {
          method,
          headers: requestHeaders,
          body: serializedBody,
          cache: "no-store",
          redirect: "manual",
          signal: controller.signal,
        });
      }
    }
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      throw new PlatformApiError(
        504,
        "PLATFORM_TIMEOUT",
        "A plataforma demorou demais para responder (timeout). Verifique o estado da operação antes de tentar novamente."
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

  const status = response.status;

  if (status >= 300 && status < 400) {
    throw new PlatformApiError(
      502,
      "PLATFORM_REDIRECT",
      `A VPS retornou redirecionamento HTTP ${status}. Configure FRDOC_PLATFORM_API_URL com a URL HTTPS final (ex.: https://plataforma.frdoc.com.br).`,
      status
    );
  }

  return response;
}

async function platformRequest<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  options: { body?: unknown; timeoutMs: number }
): Promise<T> {
  const response = await executePlatformFetch(method, path, options);
  const status = response.status;

  if (status === 204) {
    return { sucesso: true } as T;
  }

  let data: unknown = null;
  let rawText = "";
  try {
    rawText = await response.text();
    data = rawText.trim() ? JSON.parse(rawText) : null;
  } catch {
    data = null;
  }

  if (response.ok) {
    if (!data || typeof data !== "object") {
      throw new PlatformApiError(
        502,
        "PLATFORM_INVALID_RESPONSE",
        `A VPS retornou HTTP ${status} com resposta inválida (não-JSON). Verifique FRDOC_PLATFORM_API_URL.`,
        status
      );
    }
    if ((data as { sucesso?: unknown }).sucesso === false) {
      const msg = safeUpstreamMessage(
        data,
        "A plataforma rejeitou a operação."
      );
      throw new PlatformApiError(
        502,
        safeUpstreamCode(data, "PLATFORM_REJECTED"),
        `HTTP ${status} da VPS: ${msg}`,
        status
      );
    }
    return data as T;
  }

  throwUpstreamHttpError(status, data);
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
  const rawPlan = payload.plan ?? payload.plano;
  const resolvedPlan =
    typeof rawPlan === "string" && rawPlan.trim()
      ? (normalizeOfficialPlatformPlan(rawPlan) ?? rawPlan.trim())
      : undefined;
  const normalizedBody: ProvisionClinicPayload = {
    ...payload,
    ...(resolvedPlan ? { plan: resolvedPlan, plano: resolvedPlan } : {}),
  };

  const data = await platformRequest<ProvisionClinicResponse>(
    "POST",
    "/api/internal/provisionar-clinica",
    { body: normalizedBody, timeoutMs: PLATFORM_TIMEOUT_PROVISION_MS }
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
  const rawPlan = payload.plan ?? payload.plano;
  const resolvedPlan =
    typeof rawPlan === "string" && rawPlan.trim()
      ? (normalizeOfficialPlatformPlan(rawPlan) ?? rawPlan.trim())
      : undefined;
  const normalizedBody: UpdateTenantPayload = {
    ...payload,
    ...(resolvedPlan ? { plan: resolvedPlan, plano: resolvedPlan } : {}),
  };

  const data = await platformRequest<UpdateTenantResponse>(
    "PATCH",
    `/api/internal/tenants/${encodeURIComponent(slug)}`,
    { body: normalizedBody, timeoutMs: PLATFORM_TIMEOUT_DEFAULT_MS }
  );
  return {
    ...data,
    tenant: data.tenant ? normalizeTenantRecord(data.tenant) : data.tenant,
  };
}

export async function deletePlatformTenant(
  slug: string,
  payload: DeleteTenantPayload
): Promise<DeleteTenantResponse> {
  return platformRequest<DeleteTenantResponse>(
    "DELETE",
    `/api/internal/tenants/${encodeURIComponent(slug)}`,
    { body: payload, timeoutMs: PLATFORM_TIMEOUT_DELETE_MS }
  );
}

export async function downloadPlatformTenantBackup(
  slug: string
): Promise<PlatformTenantBackupStream> {
  const response = await executePlatformFetch(
    "GET",
    `/api/internal/tenants/${encodeURIComponent(slug)}/backup`,
    {
      timeoutMs: PLATFORM_TIMEOUT_BACKUP_MS,
      accept: "application/gzip, application/octet-stream, application/json",
      extraHeaders: {
        // Evita recompressão transparente em proxies intermediários sobre o arquivo .json.gz
        "Accept-Encoding": "identity",
      },
    }
  );

  if (!response.ok) {
    let data: unknown = null;
    try {
      const rawText = await response.text();
      data = rawText.trim() ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }
    throwUpstreamHttpError(response.status, data);
  }

  const rawContentType = (response.headers.get("content-type") ?? "").trim();
  const normalizedType = rawContentType.toLowerCase();
  const rawDisposition = (
    response.headers.get("content-disposition") ?? ""
  ).trim();

  if (normalizedType.includes("text/html")) {
    throw new PlatformApiError(
      502,
      "PLATFORM_INVALID_RESPONSE",
      `A VPS retornou HTTP ${response.status} em HTML ao gerar o backup. Verifique FRDOC_PLATFORM_API_URL.`,
      response.status
    );
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const fallbackDisposition = `attachment; filename="backup-${slug}-${dateStamp}.json.gz"`;
  const contentDisposition = rawDisposition || fallbackDisposition;
  const contentType = rawContentType || "application/gzip";
  const hasTransportEncoding = Boolean(response.headers.get("content-encoding"));
  const contentLength = hasTransportEncoding
    ? null
    : response.headers.get("content-length");

  if (
    normalizedType.includes("application/json") &&
    !rawDisposition.toLowerCase().includes("attachment")
  ) {
    const buffer = await response.arrayBuffer();
    try {
      const text = new TextDecoder().decode(buffer);
      const parsed = text.trim() ? JSON.parse(text) : null;
      if (
        parsed &&
        typeof parsed === "object" &&
        (parsed as { sucesso?: unknown }).sucesso === false
      ) {
        const msg = safeUpstreamMessage(
          parsed,
          "A plataforma rejeitou a geração do backup."
        );
        throw new PlatformApiError(
          502,
          safeUpstreamCode(parsed, "PLATFORM_REJECTED"),
          `HTTP ${response.status} da VPS: ${msg}`,
          response.status
        );
      }
    } catch (err) {
      if (err instanceof PlatformApiError) throw err;
    }
    return {
      body: buffer,
      contentType,
      contentDisposition,
      contentLength: String(buffer.byteLength),
    };
  }

  const body = response.body ?? (await response.arrayBuffer());
  return {
    body,
    contentType,
    contentDisposition,
    contentLength,
  };
}

function isTimeoutError(err: unknown): boolean {
  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return true;
    }
  }
  const parts: string[] = [];
  let current: unknown = err;
  for (let depth = 0; depth < 4 && current; depth += 1) {
    if (typeof current === "object") {
      const o = current as { code?: unknown; name?: unknown; message?: unknown; cause?: unknown };
      if (typeof o.code === "string") parts.push(o.code);
      if (typeof o.name === "string") parts.push(o.name);
      if (typeof o.message === "string") parts.push(o.message);
      current = o.cause;
    } else {
      break;
    }
  }
  const sig = parts.join(" ").toUpperCase();
  return (
    sig.includes("TIMEOUT") ||
    sig.includes("ETIMEDOUT") ||
    sig.includes("ABORTERROR")
  );
}

/**
 * Consulta `GET /api/internal/server-health` na VM Locaweb com timeout de 5s
 * (`AbortSignal.timeout(5000)`), reutilizando a mesma URL base e os mesmos
 * headers internos do HQ. Nunca lança exceção em caso de queda, timeout ou 5xx:
 * devolve payload estruturado `{ reachable: false, status: "offline", ... }`.
 */
export async function fetchPlatformServerHealth(): Promise<ServerHealthResponse> {
  const startedAt = performance.now();
  const elapsedMs = () => Math.max(0, Math.round(performance.now() - startedAt));

  let baseUrl: string;
  let secret: string;
  try {
    const cfg = getPlatformConfig();
    baseUrl = cfg.baseUrl;
    secret = cfg.secret;
  } catch (err: unknown) {
    const message =
      err instanceof PlatformApiError
        ? err.message
        : "Integração com a plataforma não configurada no servidor do HQ.";
    return {
      reachable: false,
      status: "offline",
      roundTripMs: elapsedMs(),
      error: message,
      code: "PLATFORM_NOT_CONFIGURED",
      checkedAt: new Date().toISOString(),
    };
  }

  const initialUrl = `${baseUrl}/api/internal/server-health`;
  const requestHeaders: Record<string, string> = {
    Authorization: `Bearer ${secret}`,
    "X-Internal-Secret": secret,
    Accept: "application/json",
  };
  const timeoutSignal = AbortSignal.timeout(PLATFORM_TIMEOUT_HEALTH_MS);

  let response: Response;
  try {
    response = await fetch(initialUrl, {
      method: "GET",
      headers: requestHeaders,
      cache: "no-store",
      redirect: "manual",
      signal: timeoutSignal,
    });

    if (
      response.status === 301 ||
      response.status === 302 ||
      response.status === 307 ||
      response.status === 308
    ) {
      const upgradedUrl = resolveSameHostHttpsUpgrade(
        initialUrl,
        response.headers.get("location")
      );
      if (upgradedUrl) {
        response = await fetch(upgradedUrl, {
          method: "GET",
          headers: requestHeaders,
          cache: "no-store",
          redirect: "manual",
          signal: timeoutSignal,
        });
      }
    }
  } catch (err: unknown) {
    const roundTripMs = elapsedMs();
    const checkedAt = new Date().toISOString();

    if (isTimeoutError(err)) {
      return {
        reachable: false,
        status: "offline",
        roundTripMs,
        error: "Tempo limite excedido (5s) ao consultar o servidor da VM Locaweb.",
        code: "PLATFORM_TIMEOUT",
        checkedAt,
      };
    }

    if (isConnectionError(err)) {
      return {
        reachable: false,
        status: "offline",
        roundTripMs,
        error: "Não foi possível conectar ao servidor da VM Locaweb.",
        code: "PLATFORM_OFFLINE",
        checkedAt,
      };
    }

    return {
      reachable: false,
      status: "offline",
      roundTripMs,
      error: "Falha de comunicação ao consultar a saúde do servidor na VM Locaweb.",
      code: "PLATFORM_UNREACHABLE",
      checkedAt,
    };
  }

  const status = response.status;

  if (status >= 300 && status < 400) {
    return {
      reachable: false,
      status: "offline",
      roundTripMs: elapsedMs(),
      error: `A VPS retornou redirecionamento HTTP ${status}. Configure FRDOC_PLATFORM_API_URL com a URL HTTPS final.`,
      code: "PLATFORM_REDIRECT",
      upstreamStatus: status,
      checkedAt: new Date().toISOString(),
    };
  }

  let data: unknown = null;
  try {
    const rawText = await response.text();
    data = rawText.trim() ? JSON.parse(rawText) : null;
  } catch {
    data = null;
  }

  const roundTripMs = elapsedMs();
  const checkedAt = new Date().toISOString();

  if (!response.ok) {
    const upstreamMsg = safeUpstreamMessage(data, "");
    if (status === 401 || status === 403) {
      return {
        reachable: false,
        status: "offline",
        roundTripMs,
        error: upstreamMsg
          ? `HTTP ${status} da VPS: ${upstreamMsg}`
          : `Falha de autenticação interna com a VPS (HTTP ${status}). Verifique FRDOC_PLATFORM_INTERNAL_SECRET.`,
        code: "PLATFORM_AUTH_FAILED",
        upstreamStatus: status,
        checkedAt,
      };
    }
    if (status === 404) {
      return {
        reachable: false,
        status: "offline",
        roundTripMs,
        error:
          "Endpoint /api/internal/server-health não encontrado na plataforma (HTTP 404). Verifique se a atualização já foi publicada na VM.",
        code: "PLATFORM_ENDPOINT_NOT_FOUND",
        upstreamStatus: status,
        checkedAt,
      };
    }
    if (status >= 500) {
      return {
        reachable: false,
        status: "offline",
        roundTripMs,
        error: upstreamMsg
          ? `Erro HTTP ${status} na VM Locaweb: ${upstreamMsg}`
          : `A VM Locaweb respondeu com erro interno HTTP ${status}.`,
        code: "PLATFORM_UPSTREAM_5XX",
        upstreamStatus: status,
        checkedAt,
      };
    }
    return {
      reachable: false,
      status: "offline",
      roundTripMs,
      error: upstreamMsg
        ? `HTTP ${status} da VPS: ${upstreamMsg}`
        : `A VPS recusou a leitura de saúde (HTTP ${status}).`,
      code: "PLATFORM_ERROR",
      upstreamStatus: status,
      checkedAt,
    };
  }

  if (!data || typeof data !== "object") {
    return {
      reachable: false,
      status: "offline",
      roundTripMs,
      error: `A VPS retornou HTTP ${status} com resposta não-JSON. Verifique FRDOC_PLATFORM_API_URL.`,
      code: "PLATFORM_INVALID_RESPONSE",
      upstreamStatus: status,
      checkedAt,
    };
  }

  if ((data as { sucesso?: unknown }).sucesso === false) {
    const msg = safeUpstreamMessage(
      data,
      "A plataforma retornou erro ao coletar métricas de saúde."
    );
    return {
      reachable: false,
      status: "offline",
      roundTripMs,
      error: msg,
      code: safeUpstreamCode(data, "PLATFORM_REJECTED"),
      upstreamStatus: status,
      checkedAt,
    };
  }

  return normalizeServerHealthPayload(data, { roundTripMs, checkedAt });
}

/** Converte qualquer erro em resposta HTTP limpa (sem vazar detalhes internos). */
export function platformErrorResponse(err: unknown, logLabel: string): NextResponse {
  const headers = { "Cache-Control": "no-store" };
  if (err instanceof PlatformApiError) {
    if (err.status >= 500) {
      console.error(
        `[${logLabel}] ${err.code}${err.upstreamStatus ? ` (VPS HTTP ${err.upstreamStatus})` : ""}`
      );
    }
    return NextResponse.json(
      {
        error: err.message,
        code: err.code,
        ...(err.upstreamStatus !== null
          ? { upstreamStatus: err.upstreamStatus }
          : {}),
      },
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
