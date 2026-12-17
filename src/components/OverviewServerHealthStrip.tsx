"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import {
  getUsageTone,
  type ServerHealthResponse,
  type ServerHealthStatus,
} from "@/lib/server-health";

const STRIP_STATUS_META: Record<
  ServerHealthStatus,
  {
    label: string;
    dot: string;
    ping: string;
    badge: string;
    cardBorder: string;
  }
> = {
  online: {
    label: "Online",
    dot: "bg-[#059669]",
    ping: "bg-emerald-400",
    badge: "border-emerald-200 bg-emerald-50 text-[#059669]",
    cardBorder: "border-[#E2E8F0] bg-white",
  },
  warning: {
    label: "Atenção",
    dot: "bg-amber-500",
    ping: "bg-amber-400",
    badge: "border-amber-200 bg-amber-50 text-amber-700",
    cardBorder: "border-amber-200/90 bg-white",
  },
  critical: {
    label: "Crítico",
    dot: "bg-rose-500",
    ping: "bg-rose-400",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
    cardBorder: "border-rose-200 bg-rose-50/30",
  },
  offline: {
    label: "Offline",
    dot: "bg-rose-500",
    ping: "bg-rose-400",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
    cardBorder: "border-rose-200 bg-rose-50/40",
  },
};

function metricToneTextClass(percent: number): string {
  const tone = getUsageTone(percent);
  if (tone === "critical") return "text-rose-600";
  if (tone === "warning") return "text-amber-600";
  return "text-[#0F172A]";
}

export function OverviewServerHealthStrip() {
  const [health, setHealth] = useState<ServerHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function load() {
      try {
        const res = await fetch("/api/plataforma/server-health", {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = (await res.json().catch(() => null)) as
          | ServerHealthResponse
          | null;
        if (!active) return;
        if (res.ok && json && "reachable" in json) {
          setHealth(json);
        } else {
          setHealth({
            reachable: false,
            status: "offline",
            checkedAt: new Date().toISOString(),
            roundTripMs: 0,
            error: "Não foi possível verificar a saúde do servidor.",
          });
        }
      } catch (err) {
        if (!active || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
        setHealth({
          reachable: false,
          status: "offline",
          checkedAt: new Date().toISOString(),
          roundTripMs: 0,
          error: "VM Locaweb inacessível no momento.",
        });
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const meta = health ? STRIP_STATUS_META[health.status] : null;
  const badgeLabel = meta?.label ?? "Verificando...";

  return (
    <section
      aria-label="Saúde do Servidor (VM Locaweb)"
      className={`flex flex-col gap-2.5 rounded-xl border px-4 py-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
        meta ? meta.cardBorder : "border-[#E2E8F0] bg-white"
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 min-w-0">
        {/* Ponto pulsante + título + status */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            {meta ? (
              <>
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${meta.ping}`}
                />
                <span
                  className={`relative inline-flex h-2.5 w-2.5 rounded-full ${meta.dot}`}
                />
              </>
            ) : (
              <span className="relative inline-flex h-2.5 w-2.5 animate-pulse rounded-full bg-slate-300" />
            )}
          </span>

          <span className="text-xs font-semibold text-[#0F172A]">
            Saúde do Servidor (VM Locaweb)
          </span>

          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${
              meta
                ? meta.badge
                : "border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]"
            }`}
          >
            {badgeLabel}
          </span>
        </div>

        {/* Resumo em linha */}
        <div className="min-w-0 text-xs text-[#64748B]">
          {loading ? (
            <div className="h-3.5 w-52 animate-pulse rounded bg-slate-100" />
          ) : health && health.reachable ? (
            <p className="font-mono-num tabular-nums text-[11px] text-[#64748B]">
              <span>
                CPU{" "}
                <strong
                  className={`font-semibold ${metricToneTextClass(health.cpu.usagePercent)}`}
                >
                  {Math.round(health.cpu.usagePercent)}%
                </strong>
              </span>
              <span className="mx-1.5 text-slate-300">•</span>
              <span>
                RAM{" "}
                <strong
                  className={`font-semibold ${metricToneTextClass(health.memory.usedPercent)}`}
                >
                  {Math.round(health.memory.usedPercent)}%
                </strong>
              </span>
              <span className="mx-1.5 text-slate-300">•</span>
              <span>
                Disco{" "}
                <strong
                  className={`font-semibold ${metricToneTextClass(health.disk.usedPercent)}`}
                >
                  {Math.round(health.disk.usedPercent)}%
                </strong>
              </span>
              <span className="mx-1.5 text-slate-300">•</span>
              <span>
                PG{" "}
                {health.postgres.connected ? (
                  <strong className="font-semibold text-[#0F172A]">
                    {health.postgres.latencyMs !== null
                      ? `${health.postgres.latencyMs}ms`
                      : "OK"}
                  </strong>
                ) : (
                  <strong className="font-semibold text-rose-600">Erro</strong>
                )}
              </span>
            </p>
          ) : (
            <p className="truncate text-[11px] font-medium text-rose-700">
              {health && !health.reachable
                ? health.error
                : "Servidor indisponível no momento."}
            </p>
          )}
        </div>
      </div>

      <Link
        href="/infraestrutura"
        className="inline-flex shrink-0 items-center gap-0.5 self-start text-xs font-medium text-[#059669] hover:underline sm:self-center"
      >
        <span>Abrir Infraestrutura</span>
        <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>
    </section>
  );
}
