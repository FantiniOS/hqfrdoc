"use client";

import { useCallback, useId, useMemo, useState, useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatPercent } from "@/lib/format";

export interface HealthTrendPoint {
  id: string;
  timeLabel: string;
  collectedAt: string;
  cpuPercent: number;
  ramPercent: number;
}

interface ServerHealthTrendChartProps {
  points: HealthTrendPoint[];
  loading?: boolean;
  maxPoints?: number;
}

type SeriesKey = "cpu" | "ram";

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

interface TrendTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: HealthTrendPoint;
  }>;
  visible: Record<SeriesKey, boolean>;
}

function TrendTooltip({ active, payload, visible }: TrendTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div className="min-w-[186px] rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur-sm">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="text-[11px] font-semibold text-[#0F172A]">
          Leitura ao vivo
        </span>
        <span className="font-mono-num tabular-nums text-[11px] text-[#64748B]">
          {point.timeLabel}
        </span>
      </div>

      <div className="space-y-1.5">
        <div
          className={`flex items-center justify-between gap-4 text-xs transition-opacity ${
            visible.cpu ? "opacity-100" : "opacity-45"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#0F172A]" />
            <span className="text-[#64748B]">CPU</span>
          </div>
          <span className="font-mono-num tabular-nums font-semibold text-[#0F172A]">
            {formatPercent(point.cpuPercent)}
          </span>
        </div>

        <div
          className={`flex items-center justify-between gap-4 text-xs transition-opacity ${
            visible.ram ? "opacity-100" : "opacity-45"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#059669]" />
            <span className="text-[#64748B]">Memória RAM</span>
          </div>
          <span className="font-mono-num tabular-nums font-semibold text-[#059669]">
            {formatPercent(point.ramPercent)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ServerHealthTrendChart({
  points,
  loading = false,
  maxPoints = 30,
}: ServerHealthTrendChartProps) {
  const rawUid = useId();
  const uid = useMemo(() => rawUid.replace(/[^a-zA-Z0-9_-]/g, ""), [rawUid]);
  const isClient = useIsClient();

  const [visible, setVisible] = useState<Record<SeriesKey, boolean>>({
    cpu: true,
    ram: true,
  });

  const toggleSeries = useCallback((key: SeriesKey) => {
    setVisible((prev) => {
      const activeCount = (prev.cpu ? 1 : 0) + (prev.ram ? 1 : 0);
      if (prev[key] && activeCount <= 1) return prev;
      return { ...prev, [key]: !prev[key] };
    });
  }, []);

  const stats = useMemo(() => {
    if (points.length === 0) {
      return {
        latestCpu: null as number | null,
        latestRam: null as number | null,
        peakCpu: null as number | null,
        peakRam: null as number | null,
      };
    }
    let peakCpu = points[0].cpuPercent;
    let peakRam = points[0].ramPercent;
    for (let i = 1; i < points.length; i += 1) {
      if (points[i].cpuPercent > peakCpu) peakCpu = points[i].cpuPercent;
      if (points[i].ramPercent > peakRam) peakRam = points[i].ramPercent;
    }
    const latest = points[points.length - 1];
    return {
      latestCpu: latest.cpuPercent,
      latestRam: latest.ramPercent,
      peakCpu,
      peakRam,
    };
  }, [points]);

  const cpuGradId = `${uid}-cpu-area`;
  const ramGradId = `${uid}-ram-area`;
  const activeCount = (visible.cpu ? 1 : 0) + (visible.ram ? 1 : 0);
  const showPointDots = points.length <= 12;

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-[#0F172A]">
            Tendência ao Vivo (sessão atual)
          </h2>
          <p className="text-xs text-[#64748B]">
            Evolução de CPU (%) e Memória RAM (%) nos últimos até {maxPoints} pontos coletados
          </p>
        </div>

        <span className="inline-flex shrink-0 self-start items-center rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono-num tabular-nums text-[11px] font-medium text-[#64748B]">
          {points.length} / {maxPoints} leituras
        </span>
      </div>

      {/* Legenda interativa + picos da sessão */}
      <div className="mt-3 mb-2 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Filtrar séries do gráfico de tendência"
          className="flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => toggleSeries("cpu")}
            aria-pressed={visible.cpu}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
              visible.cpu && activeCount === 1
                ? "cursor-default border-[#E2E8F0] bg-white text-[#0F172A]"
                : visible.cpu
                  ? "cursor-pointer border-[#E2E8F0] bg-white text-[#0F172A] hover:border-slate-300 hover:bg-slate-50"
                  : "cursor-pointer border-dashed border-[#CBD5E1] bg-slate-50/60 text-[#94A3B8] opacity-60 hover:opacity-85"
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-[#0F172A]" />
            <span className={visible.cpu ? "" : "line-through"}>CPU (%)</span>
            {stats.latestCpu !== null && (
              <span className="font-mono-num tabular-nums text-[#64748B]">
                {formatPercent(stats.latestCpu)}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => toggleSeries("ram")}
            aria-pressed={visible.ram}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
              visible.ram && activeCount === 1
                ? "cursor-default border-[#E2E8F0] bg-white text-[#0F172A]"
                : visible.ram
                  ? "cursor-pointer border-[#E2E8F0] bg-white text-[#0F172A] hover:border-slate-300 hover:bg-slate-50"
                  : "cursor-pointer border-dashed border-[#CBD5E1] bg-slate-50/60 text-[#94A3B8] opacity-60 hover:opacity-85"
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-[#059669]" />
            <span className={visible.ram ? "" : "line-through"}>RAM (%)</span>
            {stats.latestRam !== null && (
              <span className="font-mono-num tabular-nums text-[#059669]">
                {formatPercent(stats.latestRam)}
              </span>
            )}
          </button>
        </div>

        {stats.peakCpu !== null && stats.peakRam !== null && (
          <div className="flex items-center gap-3 text-[11px] text-[#64748B]">
            <span>
              Pico CPU:{" "}
              <strong className="font-mono-num tabular-nums font-medium text-[#0F172A]">
                {formatPercent(stats.peakCpu)}
              </strong>
            </span>
            <span>
              Pico RAM:{" "}
              <strong className="font-mono-num tabular-nums font-medium text-[#0F172A]">
                {formatPercent(stats.peakRam)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Área do Gráfico */}
      <div className="mt-1 h-[240px] w-full min-w-0">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#059669]" />
            Coletando telemetria inicial...
          </div>
        ) : points.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC]/60 px-4 text-center text-xs text-[#64748B]">
            Aguardando primeira leitura bem-sucedida da VM Locaweb para traçar a série ao vivo.
          </div>
        ) : !isClient ? (
          <div className="h-full w-full" aria-hidden="true" />
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart
              data={points}
              margin={{ top: 10, right: 12, left: 0, bottom: 2 }}
            >
              <defs>
                <linearGradient id={cpuGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0F172A" stopOpacity={0.12} />
                  <stop offset="100%" stopColor="#0F172A" stopOpacity={0.01} />
                </linearGradient>
                <linearGradient id={ramGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#059669" stopOpacity={0.14} />
                  <stop offset="100%" stopColor="#059669" stopOpacity={0.01} />
                </linearGradient>
              </defs>

              <CartesianGrid
                vertical={false}
                stroke="#E2E8F0"
                strokeDasharray="3 3"
              />

              <XAxis
                dataKey="timeLabel"
                axisLine={{ stroke: "#E2E8F0" }}
                tickLine={false}
                minTickGap={28}
                tick={{
                  fill: "#64748B",
                  fontSize: 10,
                  style: { fontVariantNumeric: "tabular-nums" },
                }}
                dy={6}
              />

              <YAxis
                domain={[0, 100]}
                ticks={[0, 25, 50, 75, 100]}
                axisLine={false}
                tickLine={false}
                width={42}
                tick={{
                  fill: "#64748B",
                  fontSize: 11,
                  style: { fontVariantNumeric: "tabular-nums" },
                }}
                tickFormatter={(value: number) => `${value}%`}
              />

              {/* Faixas semânticas de atenção (70%) e crítico (85%) */}
              <ReferenceLine
                y={70}
                stroke="#D97706"
                strokeOpacity={0.35}
                strokeDasharray="4 4"
              />
              <ReferenceLine
                y={85}
                stroke="#E11D48"
                strokeOpacity={0.38}
                strokeDasharray="4 4"
              />

              <Tooltip
                content={<TrendTooltip visible={visible} />}
                cursor={{ stroke: "#CBD5E1", strokeDasharray: "3 3" }}
                animationDuration={120}
              />

              {visible.ram && (
                <>
                  <Area
                    type="monotone"
                    dataKey="ramPercent"
                    stroke="none"
                    fill={`url(#${ramGradId})`}
                    isAnimationActive={false}
                    dot={false}
                    activeDot={false}
                    tooltipType="none"
                  />
                  <Line
                    type="monotone"
                    dataKey="ramPercent"
                    name="RAM (%)"
                    stroke="#059669"
                    strokeWidth={2}
                    isAnimationActive={false}
                    dot={
                      showPointDots
                        ? { r: 3, fill: "#FFFFFF", stroke: "#059669", strokeWidth: 1.75 }
                        : false
                    }
                    activeDot={{
                      r: 4.5,
                      fill: "#059669",
                      stroke: "#FFFFFF",
                      strokeWidth: 2,
                    }}
                  />
                </>
              )}

              {visible.cpu && (
                <>
                  <Area
                    type="monotone"
                    dataKey="cpuPercent"
                    stroke="none"
                    fill={`url(#${cpuGradId})`}
                    isAnimationActive={false}
                    dot={false}
                    activeDot={false}
                    tooltipType="none"
                  />
                  <Line
                    type="monotone"
                    dataKey="cpuPercent"
                    name="CPU (%)"
                    stroke="#0F172A"
                    strokeWidth={2}
                    isAnimationActive={false}
                    dot={
                      showPointDots
                        ? { r: 3, fill: "#FFFFFF", stroke: "#0F172A", strokeWidth: 1.75 }
                        : false
                    }
                    activeDot={{
                      r: 4.5,
                      fill: "#0F172A",
                      stroke: "#FFFFFF",
                      strokeWidth: 2,
                    }}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
