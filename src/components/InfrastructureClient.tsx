"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Clock,
  Cpu,
  Database,
  Gauge,
  HardDrive,
  Loader2,
  MemoryStick,
  RefreshCw,
  Server,
  WifiOff,
} from "lucide-react";
import {
  ServerHealthTrendChart,
  type HealthTrendPoint,
} from "@/components/ServerHealthTrendChart";
import { formatPercent } from "@/lib/format";
import {
  formatDecimalBR,
  formatGigabytesBR,
  formatMegabytesBR,
  formatTimeSaoPaulo,
  formatUptimeDHM,
  getUsageTone,
  type ServerHealthOnlineResponse,
  type ServerHealthResponse,
  type ServerHealthStatus,
  type UsageTone,
} from "@/lib/server-health";

const AUTO_REFRESH_INTERVAL_MS = 10_000;
const MAX_TREND_POINTS = 30;

const TONE_STYLES: Record<
  UsageTone,
  { bar: string; text: string; badge: string }
> = {
  healthy: {
    bar: "bg-[#059669]",
    text: "text-[#059669]",
    badge: "border-emerald-200 bg-emerald-50 text-[#059669]",
  },
  warning: {
    bar: "bg-amber-500",
    text: "text-amber-600",
    badge: "border-amber-200 bg-amber-50 text-amber-700",
  },
  critical: {
    bar: "bg-rose-500",
    text: "text-rose-600",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
  },
};

const STATUS_BADGE_META: Record<
  ServerHealthStatus,
  { label: string; dot: string; ping: string; badge: string }
> = {
  online: {
    label: "Online",
    dot: "bg-[#059669]",
    ping: "bg-emerald-400",
    badge: "border-emerald-200 bg-emerald-50 text-[#059669]",
  },
  warning: {
    label: "Atenção",
    dot: "bg-amber-500",
    ping: "bg-amber-400",
    badge: "border-amber-200 bg-amber-50 text-amber-700",
  },
  critical: {
    label: "Crítico",
    dot: "bg-rose-500",
    ping: "bg-rose-400",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
  },
  offline: {
    label: "Offline",
    dot: "bg-rose-500",
    ping: "bg-rose-400",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
  },
};

function getDatabaseBadge(dbName: string): { label: string; className: string } | null {
  const lower = dbName.toLowerCase();
  if (lower === "frdoc_master" || lower.endsWith("_master")) {
    return {
      label: "Master",
      className: "border-slate-200 bg-slate-100 text-slate-700",
    };
  }
  if (lower === "frdoc_demo" || lower.endsWith("_demo")) {
    return {
      label: "Demo",
      className: "border-emerald-200 bg-emerald-50 text-[#059669]",
    };
  }
  return null;
}

function getLatencyColorClass(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "text-[#64748B]";
  if (ms > 1000) return "text-rose-600";
  if (ms >= 350) return "text-amber-600";
  return "text-[#059669]";
}

export function InfrastructureClient() {
  const [health, setHealth] = useState<ServerHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [trendPoints, setTrendPoints] = useState<HealthTrendPoint[]>([]);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const pointSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchHealth = useCallback(async (isBackground = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    if (!isBackground) {
      setRefreshing(true);
    }

    const startedAt = performance.now();
    try {
      const res = await fetch("/api/plataforma/server-health", {
        cache: "no-store",
      });
      const json = (await res.json().catch(() => null)) as
        | ServerHealthResponse
        | { error?: string }
        | null;

      if (!mountedRef.current) return;

      if (!res.ok || !json || !("reachable" in json)) {
        const message =
          json && "error" in json && typeof json.error === "string" && json.error.trim()
            ? json.error
            : `Não foi possível consultar a saúde do servidor (HTTP ${res.status}).`;
        setHealth({
          reachable: false,
          status: "offline",
          checkedAt: new Date().toISOString(),
          roundTripMs: Math.max(0, Math.round(performance.now() - startedAt)),
          error: message,
        });
        return;
      }

      setHealth(json);

      if (json.reachable) {
        pointSeqRef.current += 1;
        const point: HealthTrendPoint = {
          id: `${json.checkedAt}-${pointSeqRef.current}`,
          timeLabel: formatTimeSaoPaulo(json.checkedAt),
          collectedAt: json.checkedAt,
          cpuPercent: json.cpu.usagePercent,
          ramPercent: json.memory.usedPercent,
        };
        setTrendPoints((prev) => [...prev, point].slice(-MAX_TREND_POINTS));
      }
    } catch {
      if (!mountedRef.current) return;
      setHealth({
        reachable: false,
        status: "offline",
        checkedAt: new Date().toISOString(),
        roundTripMs: Math.max(0, Math.round(performance.now() - startedAt)),
        error: "Falha de rede ao consultar o endpoint proxy do HQ.",
      });
    } finally {
      inFlightRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchHealth(false);
  }, [fetchHealth]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      void fetchHealth(true);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchHealth]);

  const onlineData: ServerHealthOnlineResponse | null =
    health && health.reachable ? health : null;
  const offlineData = health && !health.reachable ? health : null;

  const statusMeta = health ? STATUS_BADGE_META[health.status] : null;
  const lastReadTime = health ? formatTimeSaoPaulo(health.checkedAt) : null;

  const cpuTone = onlineData ? TONE_STYLES[getUsageTone(onlineData.cpu.usagePercent)] : null;
  const ramTone = onlineData ? TONE_STYLES[getUsageTone(onlineData.memory.usedPercent)] : null;
  const diskTone = onlineData ? TONE_STYLES[getUsageTone(onlineData.disk.usedPercent)] : null;

  const pgTone = onlineData
    ? !onlineData.postgres.connected
      ? TONE_STYLES.critical
      : onlineData.postgres.connectionsPercent !== null
        ? TONE_STYLES[getUsageTone(onlineData.postgres.connectionsPercent)]
        : TONE_STYLES.healthy
    : null;

  const pgBarPercent = onlineData
    ? !onlineData.postgres.connected
      ? 100
      : onlineData.postgres.connectionsPercent ?? 0
    : 0;

  const totalDbConnections = onlineData
    ? onlineData.postgres.databases.reduce((acc, db) => acc + db.activeConnections, 0)
    : 0;

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight text-[#0F172A]">
              Infraestrutura
            </h1>

            {statusMeta ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badge}`}
              >
                <span className="relative flex h-2 w-2">
                  <span
                    className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusMeta.ping}`}
                  />
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${statusMeta.dot}`}
                  />
                </span>
                {statusMeta.label}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#64748B]">
                <Loader2 className="h-3 w-3 animate-spin" />
                Verificando...
              </span>
            )}
          </div>

          <p className="mt-0.5 text-xs text-[#64748B]">
            Monitoramento em tempo real da VM Locaweb, recursos do servidor e bancos PostgreSQL.
            {lastReadTime && (
              <>
                {" "}
                · Última leitura às{" "}
                <span className="font-mono-num tabular-nums font-medium text-[#0F172A]">
                  {lastReadTime}
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Switch Auto-atualização (10s) */}
          <button
            type="button"
            role="switch"
            aria-checked={autoRefresh}
            aria-label="Auto-atualização a cada 10 segundos"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] select-none transition hover:bg-slate-50"
          >
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                autoRefresh ? "bg-[#059669]" : "bg-slate-300"
              }`}
            >
              <span
                className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-xs transition-transform ${
                  autoRefresh ? "translate-x-3.5" : "translate-x-0.5"
                }`}
              />
            </span>
            <span className="text-[12px] text-[#334155]">
              Auto-atualização (10s)
            </span>
          </button>

          {/* Botão Atualizar agora */}
          <button
            type="button"
            onClick={() => void fetchHealth(false)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#64748B] ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Atualizar agora</span>
          </button>
        </div>
      </div>

      {/* Alerta vermelho claro de Servidor Offline */}
      {offlineData && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600">
              <WifiOff className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-rose-800">
                Servidor Offline — VM Locaweb indisponível
              </p>
              <p className="mt-0.5 text-xs text-rose-700">{offlineData.error}</p>
              <p className="mt-1 font-mono-num tabular-nums text-[11px] text-rose-600/90">
                Tentativa às {formatTimeSaoPaulo(offlineData.checkedAt)} · Latência:{" "}
                {offlineData.roundTripMs} ms
                {offlineData.upstreamStatus
                  ? ` · HTTP ${offlineData.upstreamStatus}`
                  : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchHealth(false)}
            disabled={refreshing}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100/60 disabled:opacity-50 sm:self-center"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Tentar novamente
          </button>
        </div>
      )}

      {/* 4 Cards KPI com barra de progresso semântica */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: CPU */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <Cpu className="h-3.5 w-3.5 text-slate-400" />
              <span>CPU</span>
            </div>
            <span className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono-num tabular-nums text-[10px] font-medium text-[#64748B]">
              {onlineData
                ? `${onlineData.cpu.cores} ${onlineData.cpu.cores === 1 ? "vCPU" : "vCPUs"}`
                : "—"}
            </span>
          </div>

          <p
            className={`mt-2.5 font-mono-num tabular-nums text-2xl font-semibold tracking-tight ${
              cpuTone ? cpuTone.text : "text-[#0F172A]"
            }`}
          >
            {onlineData ? formatPercent(onlineData.cpu.usagePercent) : "—"}
          </p>

          <div
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Uso de CPU"
            aria-valuenow={onlineData ? Math.round(onlineData.cpu.usagePercent) : 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                cpuTone ? cpuTone.bar : "bg-slate-200"
              }`}
              style={{
                width: `${onlineData ? Math.min(100, Math.max(0, onlineData.cpu.usagePercent)) : 0}%`,
              }}
            />
          </div>

          <p className="mt-2.5 text-[11px] text-[#64748B]">
            Load Avg:{" "}
            <span className="font-mono-num tabular-nums font-medium text-[#0F172A]">
              {onlineData
                ? `${formatDecimalBR(onlineData.cpu.loadAvg[0])} / ${formatDecimalBR(onlineData.cpu.loadAvg[1])} / ${formatDecimalBR(onlineData.cpu.loadAvg[2])}`
                : "—"}
            </span>
          </p>
        </div>

        {/* Card 2: Memória RAM */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <MemoryStick className="h-3.5 w-3.5 text-slate-400" />
              <span>Memória RAM</span>
            </div>
            <span className="font-mono-num tabular-nums text-[10px] font-medium text-[#64748B]">
              {onlineData ? `Disp. ${formatGigabytesBR(onlineData.memory.availableGb)}` : "—"}
            </span>
          </div>

          <p
            className={`mt-2.5 font-mono-num tabular-nums text-2xl font-semibold tracking-tight ${
              ramTone ? ramTone.text : "text-[#0F172A]"
            }`}
          >
            {onlineData ? formatPercent(onlineData.memory.usedPercent) : "—"}
          </p>

          <div
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Uso de Memória RAM"
            aria-valuenow={onlineData ? Math.round(onlineData.memory.usedPercent) : 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                ramTone ? ramTone.bar : "bg-slate-200"
              }`}
              style={{
                width: `${onlineData ? Math.min(100, Math.max(0, onlineData.memory.usedPercent)) : 0}%`,
              }}
            />
          </div>

          <p className="mt-2.5 text-[11px] text-[#64748B]">
            Usado / Total:{" "}
            <span className="font-mono-num tabular-nums font-medium text-[#0F172A]">
              {onlineData
                ? `${formatGigabytesBR(onlineData.memory.usedGb)} / ${formatGigabytesBR(onlineData.memory.totalGb)}`
                : "—"}
            </span>
          </p>
        </div>

        {/* Card 3: Disco (VM) */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <HardDrive className="h-3.5 w-3.5 text-slate-400" />
              <span>Disco (VM)</span>
            </div>
            <span className="font-mono-num tabular-nums text-[10px] font-medium text-[#64748B]">
              {onlineData ? `Livre ${formatGigabytesBR(onlineData.disk.freeGb, 1)}` : "—"}
            </span>
          </div>

          <p
            className={`mt-2.5 font-mono-num tabular-nums text-2xl font-semibold tracking-tight ${
              diskTone ? diskTone.text : "text-[#0F172A]"
            }`}
          >
            {onlineData ? formatPercent(onlineData.disk.usedPercent) : "—"}
          </p>

          <div
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Uso de Disco da VM"
            aria-valuenow={onlineData ? Math.round(onlineData.disk.usedPercent) : 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                diskTone ? diskTone.bar : "bg-slate-200"
              }`}
              style={{
                width: `${onlineData ? Math.min(100, Math.max(0, onlineData.disk.usedPercent)) : 0}%`,
              }}
            />
          </div>

          <p className="mt-2.5 text-[11px] text-[#64748B]">
            Usado / Total:{" "}
            <span className="font-mono-num tabular-nums font-medium text-[#0F172A]">
              {onlineData
                ? `${formatGigabytesBR(onlineData.disk.usedGb, 1)} / ${formatGigabytesBR(onlineData.disk.totalGb, 1)}`
                : "—"}
            </span>
          </p>
        </div>

        {/* Card 4: PostgreSQL */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <Database className="h-3.5 w-3.5 text-slate-400" />
              <span>PostgreSQL</span>
            </div>
            {onlineData ? (
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                  onlineData.postgres.connected
                    ? "border-emerald-200 bg-emerald-50 text-[#059669]"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {onlineData.postgres.connected ? "Conectado" : "Erro"}
              </span>
            ) : offlineData ? (
              <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                Offline
              </span>
            ) : (
              <span className="text-[10px] text-[#64748B]">—</span>
            )}
          </div>

          <p
            className={`mt-2.5 font-mono-num tabular-nums text-2xl font-semibold tracking-tight ${
              onlineData
                ? onlineData.postgres.connected
                  ? getLatencyColorClass(onlineData.postgres.latencyMs)
                  : "text-rose-600"
                : "text-[#0F172A]"
            }`}
          >
            {onlineData
              ? onlineData.postgres.connected
                ? onlineData.postgres.latencyMs !== null
                  ? `${onlineData.postgres.latencyMs} ms`
                  : "OK"
                : "Erro"
              : "—"}
          </p>

          <div
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Uso de conexões do PostgreSQL"
            aria-valuenow={Math.round(pgBarPercent)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                pgTone ? pgTone.bar : "bg-slate-200"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, pgBarPercent))}%` }}
            />
          </div>

          <p className="mt-2.5 truncate text-[11px] text-[#64748B]">
            {onlineData ? (
              onlineData.postgres.connected ? (
                <>
                  Conexões:{" "}
                  <span className="font-mono-num tabular-nums font-medium text-[#0F172A]">
                    {onlineData.postgres.activeConnections} /{" "}
                    {onlineData.postgres.maxConnections > 0
                      ? onlineData.postgres.maxConnections
                      : "—"}
                  </span>
                </>
              ) : (
                <span className="text-rose-600">
                  {onlineData.postgres.error ?? "Sem conexão com o banco"}
                </span>
              )
            ) : (
              "Conexões: —"
            )}
          </p>
        </div>
      </section>

      {/* Gráfico de Tendência ao Vivo + Resumo do Runtime */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-8">
          <ServerHealthTrendChart
            points={trendPoints}
            loading={loading && !health}
            maxPoints={MAX_TREND_POINTS}
          />
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-4">
          <div>
            <div className="mb-4">
              <h2 className="text-sm font-semibold tracking-tight text-[#0F172A]">
                Resumo do Runtime
              </h2>
              <p className="text-xs text-[#64748B]">
                Disponibilidade da VM, processo Node.js e latência de rede
              </p>
            </div>

            <dl className="divide-y divide-[#E2E8F0]">
              <div className="flex items-center justify-between gap-3 py-3 first:pt-1">
                <dt className="flex items-center gap-2 text-xs text-[#64748B]">
                  <Server className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>Uptime do Servidor</span>
                </dt>
                <dd className="font-mono-num tabular-nums text-xs font-semibold text-[#0F172A]">
                  {onlineData
                    ? formatUptimeDHM(onlineData.runtime.serverUptimeSeconds)
                    : "—"}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="flex items-center gap-2 text-xs text-[#64748B]">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>Uptime da Aplicação</span>
                </dt>
                <dd className="font-mono-num tabular-nums text-xs font-semibold text-[#0F172A]">
                  {onlineData
                    ? formatUptimeDHM(onlineData.runtime.appUptimeSeconds)
                    : "—"}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3">
                <dt className="flex items-center gap-2 text-xs text-[#64748B]">
                  <Activity className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>Memória RSS (Node.js)</span>
                </dt>
                <dd className="font-mono-num tabular-nums text-xs font-semibold text-[#0F172A]">
                  {onlineData
                    ? formatMegabytesBR(onlineData.runtime.nodeRssMb)
                    : "—"}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-3 py-3 last:pb-1">
                <dt className="flex items-center gap-2 text-xs text-[#64748B]">
                  <Gauge className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>Latência HQ → VM</span>
                </dt>
                <dd
                  className={`font-mono-num tabular-nums text-xs font-semibold ${
                    health
                      ? health.reachable
                        ? getLatencyColorClass(health.roundTripMs)
                        : "text-rose-600"
                      : "text-[#0F172A]"
                  }`}
                >
                  {health ? `${health.roundTripMs} ms` : "—"}
                </dd>
              </div>
            </dl>
          </div>

          {/* Metadados discretos de ambiente quando fornecidos */}
          <div className="mt-4 rounded-lg border border-[#E2E8F0]/80 bg-[#F8FAFC] px-3 py-2.5 text-[11px] text-[#64748B]">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <span>
                Host:{" "}
                <strong className="font-mono-num font-medium text-[#0F172A]">
                  {onlineData?.runtime.hostname ?? "VM Locaweb"}
                </strong>
              </span>
              {onlineData?.runtime.nodeVersion && (
                <span className="font-mono-num tabular-nums text-[#334155]">
                  Node {onlineData.runtime.nodeVersion}
                </span>
              )}
            </div>
            {onlineData?.postgres.version && (
              <p className="mt-1 truncate text-[10px] text-[#64748B]">
                {onlineData.postgres.version}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Tabela Bancos das Clínicas (PostgreSQL) */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex flex-col gap-2 border-b border-[#E2E8F0] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-[#0F172A]">
              Bancos das Clínicas (PostgreSQL)
            </h2>
            <p className="text-xs text-[#64748B]">
              Distribuição de armazenamento e conexões ativas por banco isolado na instância
            </p>
          </div>

          {onlineData && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[#64748B]">
                <strong className="font-mono-num tabular-nums font-semibold text-[#0F172A]">
                  {onlineData.postgres.databases.length}
                </strong>{" "}
                {onlineData.postgres.databases.length === 1 ? "banco" : "bancos"}
              </span>
              <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[#64748B]">
                Total:{" "}
                <strong className="font-mono-num tabular-nums font-semibold text-[#0F172A]">
                  {onlineData.postgres.totalSizePretty}
                </strong>
              </span>
              <span className="rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[#64748B]">
                Conexões:{" "}
                <strong className="font-mono-num tabular-nums font-semibold text-[#0F172A]">
                  {totalDbConnections}
                </strong>
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          {loading && !health ? (
            <div className="flex h-36 items-center justify-center text-xs text-[#64748B]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#059669]" />
              Carregando bancos PostgreSQL...
            </div>
          ) : !onlineData ? (
            <div className="flex h-32 items-center justify-center px-5 text-center text-xs text-[#64748B]">
              Não foi possível listar os bancos enquanto a VM Locaweb estiver offline.
            </div>
          ) : !onlineData.postgres.connected ? (
            <div className="flex h-32 items-center justify-center px-5 text-center text-xs text-rose-600">
              PostgreSQL sem conexão: {onlineData.postgres.error ?? "verifique o serviço na VM."}
            </div>
          ) : onlineData.postgres.databases.length === 0 ? (
            <div className="flex h-32 items-center justify-center px-5 text-center text-xs text-[#64748B]">
              Nenhum banco retornado pela consulta de saúde do PostgreSQL.
            </div>
          ) : (
            <table className="w-full min-w-[560px] text-left">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC]/80 text-[11px] font-medium text-[#64748B]">
                  <th className="px-5 py-2.5">Banco de Dados</th>
                  <th className="px-5 py-2.5 text-right">Tamanho</th>
                  <th className="px-5 py-2.5">Participação no PostgreSQL</th>
                  <th className="px-5 py-2.5 text-right">Conexões Ativas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {onlineData.postgres.databases.map((db) => {
                  const tag = getDatabaseBadge(db.name);
                  const pctClamped = Math.min(100, Math.max(0, db.percentOfTotal));
                  return (
                    <tr
                      key={db.name}
                      className="transition hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-xs font-semibold text-[#0F172A]">
                            {db.name}
                          </span>
                          {tag && (
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${tag.className}`}
                            >
                              {tag.label}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-3 text-right font-mono-num tabular-nums text-xs font-medium text-[#0F172A]">
                        {db.sizePretty}
                      </td>

                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-1.5 w-32 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-[#059669]"
                              style={{ width: `${pctClamped}%` }}
                            />
                          </div>
                          <span className="w-12 font-mono-num tabular-nums text-xs text-[#64748B]">
                            {formatPercent(db.percentOfTotal)}
                          </span>
                        </div>
                      </td>

                      <td className="px-5 py-3 text-right">
                        <span
                          className={`inline-flex min-w-[28px] items-center justify-center rounded-full px-2 py-0.5 font-mono-num tabular-nums text-xs font-medium ${
                            db.activeConnections > 0
                              ? "bg-emerald-50 text-[#059669]"
                              : "bg-slate-100 text-[#64748B]"
                          }`}
                        >
                          {db.activeConnections}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
