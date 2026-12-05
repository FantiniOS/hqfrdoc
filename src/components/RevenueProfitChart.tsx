"use client";

import { useCallback, useId, useMemo, useState, useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Rectangle,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
} from "recharts";
import {
  formatBRL,
  formatPercent,
  getCompetenceLabel,
} from "@/lib/format";

export interface ChartPoint {
  competence: string;
  label: string;
  receivedCents: number;
  costsAndTaxesCents: number;
  netProfitCents: number;
  received: number;
  costsAndTaxes: number;
  netProfit: number;
}

export interface RevenueProfitChartProps {
  data: ChartPoint[];
  loading?: boolean;
}

type ViewMode = "combined" | "comparative";
type SeriesKey = "received" | "costsAndTaxes" | "netProfit";

interface EnrichedChartPoint extends ChartPoint {
  index: number;
  fullMonthLabel: string;
  marginPercent: number | null;
  prevNetProfitCents: number | null;
  prevLabel: string | null;
  deltaProfitCents: number | null;
}

interface SmartYScale {
  domain: [number, number];
  ticks: number[];
  axisWidth: number;
}

const emptySubscribe = () => () => {};

function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}

/**
 * Formata valores do eixo Y em BRL compacto no padrão executivo brasileiro:
 * R$ 0, R$ 500, R$ 1,2 mil, -R$ 50, R$ 1,5 mi.
 */
function formatYAxisBRL(valueReais: number): string {
  if (!Number.isFinite(valueReais) || Math.abs(valueReais) < 0.005) {
    return "R$ 0";
  }

  const sign = valueReais < 0 ? "-" : "";
  const abs = Math.abs(valueReais);

  if (abs >= 1_000_000) {
    const millions = abs / 1_000_000;
    const rounded = Number(millions.toFixed(1));
    const formatted = Number.isInteger(rounded)
      ? Math.round(rounded).toString()
      : rounded.toFixed(1).replace(".", ",");
    return `${sign}R$ ${formatted} mi`;
  }

  if (abs >= 1_000) {
    const thousands = abs / 1_000;
    if (thousands >= 100) {
      return `${sign}R$ ${Math.round(thousands)} mil`;
    }
    const rounded = Number(thousands.toFixed(1));
    const formatted = Number.isInteger(rounded)
      ? Math.round(rounded).toString()
      : rounded.toFixed(1).replace(".", ",");
    return `${sign}R$ ${formatted} mil`;
  }

  if (abs < 10 && !Number.isInteger(abs)) {
    return `${sign}R$ ${abs.toFixed(1).replace(".", ",")}`;
  }

  return `${sign}R$ ${Math.round(abs)}`;
}

/**
 * Calcula domínio e ticks "limpos" com 18%–20% de respiro acima do máximo e abaixo do mínimo,
 * sempre ancorando R$ 0 como tick exato para leitura financeira imediata.
 */
function computeSmartYScale(
  data: EnrichedChartPoint[],
  visible: Record<SeriesKey, boolean>
): SmartYScale {
  const values: number[] = [0];

  for (const point of data) {
    if (visible.received) values.push(point.received);
    if (visible.costsAndTaxes) values.push(point.costsAndTaxes);
    if (visible.netProfit) values.push(point.netProfit);
  }

  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);

  if (rawMin === 0 && rawMax === 0) {
    const defaultTicks = [0, 250, 500, 750, 1000];
    return {
      domain: [0, 1000],
      ticks: defaultTicks,
      axisWidth: 66,
    };
  }

  const paddedMax = rawMax > 0 ? rawMax * 1.18 : 0;
  const paddedMin = rawMin < 0 ? rawMin * 1.2 : 0;
  const span = Math.max(paddedMax - paddedMin, 1);

  const roughStep = span / 4;
  const exponent = Math.floor(Math.log10(roughStep));
  const magnitude = Math.pow(10, exponent);
  const niceBases = [1, 1.5, 2, 2.5, 3, 5, 10, 15, 20];

  let chosenStep = magnitude * 10;
  let minStepIndex = 0;
  let maxStepIndex = 4;

  for (const base of niceBases) {
    const candidate = base * magnitude;
    const lowIdx = paddedMin < 0 ? Math.floor(paddedMin / candidate) : 0;
    const highIdx = paddedMax > 0 ? Math.ceil(paddedMax / candidate) : 0;
    const intervalCount = highIdx - lowIdx;

    if (intervalCount >= 2 && intervalCount <= 5) {
      chosenStep = candidate;
      minStepIndex = lowIdx;
      maxStepIndex = highIdx;
      break;
    }
  }

  // Fallback seguro caso o loop não encontre intervalo <= 5
  if (maxStepIndex - minStepIndex > 6 || maxStepIndex === minStepIndex) {
    const fallbackStep = Math.ceil(span / 4);
    chosenStep = Math.max(fallbackStep, 1);
    minStepIndex = paddedMin < 0 ? Math.floor(paddedMin / chosenStep) : 0;
    maxStepIndex = paddedMax > 0 ? Math.ceil(paddedMax / chosenStep) : 0;
  }

  const ticks: number[] = [];
  for (let i = minStepIndex; i <= maxStepIndex; i++) {
    // Evita ruído de ponto flutuante como -0 ou 0.30000000000000004
    const val = i === 0 ? 0 : Number((i * chosenStep).toFixed(4));
    ticks.push(val);
  }

  const domainMin = ticks[0] ?? 0;
  const domainMax = ticks[ticks.length - 1] ?? 1000;

  const maxLabelChars = ticks.reduce(
    (maxLen, tick) => Math.max(maxLen, formatYAxisBRL(tick).length),
    0
  );
  const axisWidth = Math.min(82, Math.max(58, maxLabelChars * 7 + 14));

  return {
    domain: [domainMin, domainMax],
    ticks,
    axisWidth,
  };
}

interface ColumnCursorProps {
  points?: Array<{ x: number; y: number }>;
  top?: number;
  left?: number;
  height?: number;
  width?: number;
  dataCount: number;
}

function ColumnHighlightCursor({
  points,
  top,
  left = 0,
  height,
  width,
  dataCount,
}: ColumnCursorProps) {
  const cx = points?.[0]?.x;
  if (cx == null || top == null || height == null || width == null || width <= 0) {
    return null;
  }

  const slotWidth = width / Math.max(dataCount, 1);
  const bandWidth = Math.min(slotWidth * 0.86, 108);
  const rawX = cx - bandWidth / 2;
  const clampedX = Math.max(left, Math.min(rawX, left + width - bandWidth));
  const clampedWidth = Math.min(bandWidth, left + width - clampedX);

  return (
    <g className="pointer-events-none">
      <rect
        x={clampedX}
        y={top}
        width={Math.max(clampedWidth, 0)}
        height={Math.max(height, 0)}
        rx={8}
        fill="rgba(15, 23, 42, 0.04)"
        style={{ transition: "x 150ms ease-out, width 150ms ease-out" }}
      />
    </g>
  );
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: EnrichedChartPoint;
  }>;
  visibleSeries: Record<SeriesKey, boolean>;
}

function ExecutiveTooltip({
  active,
  payload,
  visibleSeries,
}: CustomTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  const isProfitPositive = point.netProfitCents >= 0;
  const hasRevenue = point.receivedCents > 0;
  const deltaCents = point.deltaProfitCents;
  const showDelta = deltaCents !== null && deltaCents !== 0;

  let deltaPercentText: string | null = null;
  if (
    showDelta &&
    point.prevNetProfitCents !== null &&
    point.prevNetProfitCents !== 0
  ) {
    const pct = (deltaCents / Math.abs(point.prevNetProfitCents)) * 100;
    if (Number.isFinite(pct) && Math.abs(pct) <= 9999) {
      deltaPercentText = `${pct > 0 ? "+" : ""}${formatPercent(pct)}`;
    }
  }

  let badgeLabel = "Sem receita";
  let badgeClass =
    "bg-slate-100 text-[#64748B] ring-1 ring-inset ring-slate-200/80";

  if (hasRevenue && point.marginPercent !== null) {
    badgeLabel = `Margem ${formatPercent(point.marginPercent)}`;
    badgeClass =
      point.marginPercent >= 0
        ? "bg-emerald-50 text-[#059669] ring-1 ring-inset ring-emerald-600/15"
        : "bg-rose-50 text-[#E11D48] ring-1 ring-inset ring-rose-600/15";
  } else if (point.netProfitCents < 0) {
    badgeLabel = "Déficit";
    badgeClass =
      "bg-rose-50 text-[#E11D48] ring-1 ring-inset ring-rose-600/15";
  }

  return (
    <div className="min-w-[230px] rounded-xl border border-slate-200 bg-white/95 p-3.5 shadow-lg backdrop-blur-sm">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-[#0F172A]">
          {point.fullMonthLabel}
        </span>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 font-mono-num tabular-nums text-[10px] font-medium ${badgeClass}`}
        >
          {badgeLabel}
        </span>
      </div>

      <div className="space-y-1.5">
        <div
          className={`flex items-center justify-between gap-4 text-xs transition-opacity ${
            visibleSeries.received ? "opacity-100" : "opacity-50"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px] bg-gradient-to-b from-[#0F172A] to-[#334155]" />
            <span className="text-[#64748B]">Recebido</span>
          </div>
          <span className="font-mono-num tabular-nums font-medium text-[#0F172A]">
            {formatBRL(point.receivedCents)}
          </span>
        </div>

        <div
          className={`flex items-center justify-between gap-4 text-xs transition-opacity ${
            visibleSeries.costsAndTaxes ? "opacity-100" : "opacity-50"
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-[#94A3B8]/60 bg-[#CBD5E1]" />
            <span className="text-[#64748B]">Custos + Impostos</span>
          </div>
          <span className="font-mono-num tabular-nums font-medium text-[#334155]">
            {formatBRL(point.costsAndTaxesCents)}
          </span>
        </div>

        <div className="my-2 border-t border-slate-100" />

        <div
          className={`flex items-center justify-between gap-4 text-xs transition-opacity ${
            visibleSeries.netProfit ? "opacity-100" : "opacity-50"
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                backgroundColor: isProfitPositive ? "#059669" : "#E11D48",
              }}
            />
            <span className="font-medium text-[#0F172A]">Lucro Líquido</span>
          </div>
          <span
            className={`font-mono-num tabular-nums font-semibold ${
              isProfitPositive ? "text-[#059669]" : "text-[#E11D48]"
            }`}
          >
            {formatBRL(point.netProfitCents)}
          </span>
        </div>
      </div>

      {showDelta && (
        <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-slate-100 pt-2 text-[11px]">
          <span className="text-[#64748B]">
            vs. {point.prevLabel ?? "mês anterior"}
          </span>
          <span
            className={`font-mono-num tabular-nums font-medium ${
              deltaCents > 0 ? "text-[#059669]" : "text-[#E11D48]"
            }`}
          >
            {deltaCents > 0 ? "↑ +" : "↓ "}
            {formatBRL(deltaCents)}
            {deltaPercentText ? ` (${deltaPercentText})` : ""}
          </span>
        </div>
      )}
    </div>
  );
}

interface ProfitDotProps {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: EnrichedChartPoint;
}

function renderProfitDot(props: ProfitDotProps) {
  const { cx, cy, index, payload } = props;
  if (cx == null || cy == null || !payload) return <g key={`dot-empty-${index ?? 0}`} />;

  const color = payload.netProfitCents >= 0 ? "#059669" : "#E11D48";

  return (
    <circle
      key={`profit-dot-${payload.competence}-${index ?? 0}`}
      cx={cx}
      cy={cy}
      r={4}
      fill="#FFFFFF"
      stroke={color}
      strokeWidth={2}
    />
  );
}

function renderProfitActiveDot(props: ProfitDotProps) {
  const { cx, cy, index, payload } = props;
  if (cx == null || cy == null || !payload) {
    return <g key={`active-dot-empty-${index ?? 0}`} />;
  }

  const isPositive = payload.netProfitCents >= 0;
  const strokeColor = isPositive ? "#059669" : "#E11D48";
  const haloColor = isPositive ? "#10B981" : "#F43F5E";

  return (
    <g key={`profit-active-dot-${payload.competence}-${index ?? 0}`}>
      <circle cx={cx} cy={cy} r={9} fill={haloColor} fillOpacity={0.18} />
      <circle
        cx={cx}
        cy={cy}
        r={5}
        fill={strokeColor}
        stroke="#FFFFFF"
        strokeWidth={2}
      />
    </g>
  );
}

export function RevenueProfitChart({
  data,
  loading = false,
}: RevenueProfitChartProps) {
  const rawUid = useId();
  const uid = useMemo(() => rawUid.replace(/[^a-zA-Z0-9_-]/g, ""), [rawUid]);
  const isClient = useIsClient();

  const [viewMode, setViewMode] = useState<ViewMode>("combined");
  const [chartWidth, setChartWidth] = useState<number>(560);
  const [visibleSeries, setVisibleSeries] = useState<Record<SeriesKey, boolean>>({
    received: true,
    costsAndTaxes: true,
    netProfit: true,
  });

  const handleResize = useCallback((width: number) => {
    if (Number.isFinite(width) && width > 0) {
      setChartWidth(width);
    }
  }, []);

  const toggleSeries = useCallback((key: SeriesKey) => {
    setVisibleSeries((prev) => {
      const activeCount = Object.values(prev).filter(Boolean).length;
      if (prev[key] && activeCount <= 1) {
        return prev;
      }
      return {
        ...prev,
        [key]: !prev[key],
      };
    });
  }, []);

  const enrichedData = useMemo<EnrichedChartPoint[]>(() => {
    return data.map((point, index) => {
      const prev = index > 0 ? data[index - 1] : null;
      const fullMonthLabel = getCompetenceLabel(point.competence) || point.label;
      const marginPercent =
        point.receivedCents > 0
          ? (point.netProfitCents / point.receivedCents) * 100
          : null;

      return {
        ...point,
        index,
        fullMonthLabel,
        marginPercent,
        prevNetProfitCents: prev ? prev.netProfitCents : null,
        prevLabel: prev ? prev.label : null,
        deltaProfitCents: prev ? point.netProfitCents - prev.netProfitCents : null,
      };
    });
  }, [data]);

  const summary = useMemo(() => {
    const totalReceivedCents = data.reduce((sum, p) => sum + p.receivedCents, 0);
    const totalCostsCents = data.reduce((sum, p) => sum + p.costsAndTaxesCents, 0);
    const totalProfitCents = data.reduce((sum, p) => sum + p.netProfitCents, 0);
    const accumulatedMargin =
      totalReceivedCents > 0
        ? (totalProfitCents / totalReceivedCents) * 100
        : null;

    return {
      totalReceivedCents,
      totalCostsCents,
      totalProfitCents,
      accumulatedMargin,
    };
  }, [data]);

  const profitPolarity = useMemo(() => {
    if (enrichedData.length === 0) {
      return {
        mode: "positive" as const,
        zeroOffset: 1,
      };
    }

    const profits = enrichedData.map((p) => p.netProfit);
    const maxProfit = Math.max(...profits);
    const minProfit = Math.min(...profits);

    if (maxProfit > 0 && minProfit < 0) {
      const zeroOffset = maxProfit / (maxProfit - minProfit);
      return {
        mode: "mixed" as const,
        zeroOffset: Math.min(Math.max(zeroOffset, 0.001), 0.999),
      };
    }

    if (minProfit < 0) {
      return {
        mode: "negative" as const,
        zeroOffset: 0,
      };
    }

    return {
      mode: "positive" as const,
      zeroOffset: 1,
    };
  }, [enrichedData]);

  const yScale = useMemo(
    () => computeSmartYScale(enrichedData, visibleSeries),
    [enrichedData, visibleSeries]
  );

  const visibleBarCount = useMemo(() => {
    let count = 0;
    if (visibleSeries.received) count += 1;
    if (visibleSeries.costsAndTaxes) count += 1;
    if (viewMode === "comparative" && visibleSeries.netProfit) count += 1;
    return Math.max(count, 1);
  }, [visibleSeries, viewMode]);

  const responsiveBarSize = useMemo(() => {
    const plotWidth = Math.max(chartWidth - yScale.axisWidth - 16, 180);
    const monthCount = Math.max(enrichedData.length, 6);
    const slotWidth = plotWidth / monthCount;

    if (viewMode === "combined") {
      const ideal = Math.round(plotWidth / 22);
      const maxFit = Math.floor(
        (slotWidth - 12 - (visibleBarCount - 1) * 4) / visibleBarCount
      );
      if (plotWidth < 360) {
        return Math.max(12, Math.min(20, maxFit));
      }
      return Math.max(18, Math.min(26, ideal, maxFit));
    }

    // Modo Comparativo (até 3 barras pareadas)
    const ideal = Math.round(plotWidth / (visibleBarCount === 3 ? 27 : 22));
    const maxFit = Math.floor(
      (slotWidth - 10 - (visibleBarCount - 1) * 4) / visibleBarCount
    );
    const minWidth = visibleBarCount === 3 ? 14 : 18;
    const maxWidth = visibleBarCount === 3 ? 22 : 26;
    return Math.max(10, Math.min(maxWidth, Math.max(minWidth, Math.min(ideal, maxFit))));
  }, [chartWidth, yScale.axisWidth, enrichedData.length, viewMode, visibleBarCount]);

  // IDs únicos de gradientes SVG
  const revGradId = `${uid}-rev-grad`;
  const revActiveGradId = `${uid}-rev-active-grad`;
  const costGradId = `${uid}-cost-grad`;
  const costActiveGradId = `${uid}-cost-active-grad`;
  const profitPosBarGradId = `${uid}-profit-pos-bar`;
  const profitPosBarActiveGradId = `${uid}-profit-pos-bar-active`;
  const profitNegBarGradId = `${uid}-profit-neg-bar`;
  const profitNegBarActiveGradId = `${uid}-profit-neg-bar-active`;
  const profitAreaPosGradId = `${uid}-profit-area-pos`;
  const profitAreaNegGradId = `${uid}-profit-area-neg`;
  const profitAreaMixedGradId = `${uid}-profit-area-mixed`;
  const profitStrokeMixedGradId = `${uid}-profit-stroke-mixed`;

  const profitStroke =
    profitPolarity.mode === "mixed"
      ? `url(#${profitStrokeMixedGradId})`
      : profitPolarity.mode === "negative"
        ? "#E11D48"
        : "#059669";

  const profitAreaFill =
    profitPolarity.mode === "mixed"
      ? `url(#${profitAreaMixedGradId})`
      : profitPolarity.mode === "negative"
        ? `url(#${profitAreaNegGradId})`
        : `url(#${profitAreaPosGradId})`;

  const renderReceivedBar = useCallback(
    (props: BarShapeProps) => {
      const { x, y, width, height, isActive } = props;
      const absHeight = Math.abs(height);
      if (absHeight < 0.5 || width <= 0) {
        return <g />;
      }
      const topY = height < 0 ? y + height : y;
      return (
        <Rectangle
          x={x}
          y={topY}
          width={width}
          height={absHeight}
          radius={[6, 6, 0, 0]}
          fill={isActive ? `url(#${revActiveGradId})` : `url(#${revGradId})`}
          className="transition-all duration-200"
        />
      );
    },
    [revActiveGradId, revGradId]
  );

  const renderCostsBar = useCallback(
    (props: BarShapeProps) => {
      const { x, y, width, height, isActive } = props;
      const absHeight = Math.abs(height);
      if (absHeight < 0.5 || width <= 0) {
        return <g />;
      }
      const topY = height < 0 ? y + height : y;
      return (
        <Rectangle
          x={x}
          y={topY}
          width={width}
          height={absHeight}
          radius={[6, 6, 0, 0]}
          fill={isActive ? `url(#${costActiveGradId})` : `url(#${costGradId})`}
          stroke={isActive ? "#64748B" : "#94A3B8"}
          strokeOpacity={isActive ? 0.5 : 0.35}
          strokeWidth={1}
          className="transition-all duration-200"
        />
      );
    },
    [costActiveGradId, costGradId]
  );

  const renderProfitBar = useCallback(
    (props: BarShapeProps) => {
      const { x, y, width, height, isActive, payload } = props;
      const absHeight = Math.abs(height);
      if (absHeight < 0.5 || width <= 0) {
        return <g />;
      }
      const point = payload as EnrichedChartPoint | undefined;
      const isNegative = (point?.netProfitCents ?? 0) < 0 || height < 0;
      const topY = height < 0 ? y + height : y;
      const fill = isNegative
        ? isActive
          ? `url(#${profitNegBarActiveGradId})`
          : `url(#${profitNegBarGradId})`
        : isActive
          ? `url(#${profitPosBarActiveGradId})`
          : `url(#${profitPosBarGradId})`;

      return (
        <Rectangle
          x={x}
          y={topY}
          width={width}
          height={absHeight}
          radius={isNegative ? [0, 0, 6, 6] : [6, 6, 0, 0]}
          fill={fill}
          className="transition-all duration-200"
        />
      );
    },
    [
      profitNegBarActiveGradId,
      profitNegBarGradId,
      profitPosBarActiveGradId,
      profitPosBarGradId,
    ]
  );

  const hasNegativeZone = yScale.domain[0] < 0;
  const activeSeriesCount = Object.values(visibleSeries).filter(Boolean).length;
  const hasVisibleBars =
    visibleSeries.received ||
    visibleSeries.costsAndTaxes ||
    (viewMode === "comparative" && visibleSeries.netProfit);

  const profitPillColor =
    profitPolarity.mode === "negative"
      ? "#E11D48"
      : profitPolarity.mode === "mixed"
        ? "linear-gradient(90deg, #059669 50%, #E11D48 50%)"
        : "#059669";

  return (
    <div className="flex h-full flex-col">
      {/* Cabeçalho com título + Segmented Control */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-[#0F172A]">
            Faturamento vs. Lucro (6 meses)
          </h2>
          <p className="text-xs text-[#64748B]">
            Histórico consolidado de caixa recebido, despesas e margem
          </p>
        </div>

        <div
          role="group"
          aria-label="Alternar modo de visualização do gráfico"
          className="inline-flex shrink-0 self-start rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
        >
          <button
            type="button"
            onClick={() => setViewMode("combined")}
            aria-pressed={viewMode === "combined"}
            aria-label="Modo Combinado: barras de receita e custos com linha de lucro líquido"
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-all duration-200 ${
              viewMode === "combined"
                ? "bg-white text-[#0F172A] shadow-xs"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            Combinado
          </button>
          <button
            type="button"
            onClick={() => setViewMode("comparative")}
            aria-pressed={viewMode === "comparative"}
            aria-label="Modo Comparativo: barras agrupadas de recebido, custos e lucro líquido"
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-all duration-200 ${
              viewMode === "comparative"
                ? "bg-white text-[#0F172A] shadow-xs"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            Comparativo
          </button>
        </div>
      </div>

      {/* Mini Resumo Executivo (Acumulado 6 meses) */}
      <div className="mt-3.5 grid grid-cols-1 gap-2 rounded-lg border border-[#E2E8F0]/80 bg-[#F8FAFC]/80 px-3 py-2 sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-[#E2E8F0]">
        <div className="flex items-center justify-between sm:block sm:pr-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#0F172A]" />
            <span>Recebido (6m)</span>
          </div>
          {loading ? (
            <div className="mt-1 h-4 w-20 animate-pulse rounded bg-slate-200/80" />
          ) : (
            <p className="mt-0.5 font-mono-num tabular-nums text-xs font-semibold text-[#0F172A]">
              {formatBRL(summary.totalReceivedCents)}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between sm:block sm:px-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#94A3B8]" />
            <span>Custos + Imp. (6m)</span>
          </div>
          {loading ? (
            <div className="mt-1 h-4 w-20 animate-pulse rounded bg-slate-200/80" />
          ) : (
            <p className="mt-0.5 font-mono-num tabular-nums text-xs font-semibold text-[#334155]">
              {formatBRL(summary.totalCostsCents)}
            </p>
          )}
        </div>

        <div className="flex items-center justify-between sm:block sm:pl-3">
          <div className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor:
                  summary.totalProfitCents >= 0 ? "#059669" : "#E11D48",
              }}
            />
            <span>Resultado (6m)</span>
          </div>
          {loading ? (
            <div className="mt-1 h-4 w-24 animate-pulse rounded bg-slate-200/80" />
          ) : (
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <span
                className={`font-mono-num tabular-nums text-xs font-semibold ${
                  summary.totalProfitCents >= 0
                    ? "text-[#059669]"
                    : "text-[#E11D48]"
                }`}
              >
                {formatBRL(summary.totalProfitCents)}
              </span>
              {summary.accumulatedMargin !== null && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono-num tabular-nums text-[10px] font-medium leading-none ${
                    summary.accumulatedMargin >= 0
                      ? "bg-emerald-50 text-[#059669] ring-1 ring-inset ring-emerald-600/15"
                      : "bg-rose-50 text-[#E11D48] ring-1 ring-inset ring-rose-600/15"
                  }`}
                >
                  {formatPercent(summary.accumulatedMargin)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Legenda Interativa em Pills */}
      <div
        role="group"
        aria-label="Filtrar séries visíveis no gráfico"
        className="mt-3 mb-2 flex flex-wrap items-center gap-1.5"
      >
        <button
          type="button"
          onClick={() => toggleSeries("received")}
          aria-pressed={visibleSeries.received}
          aria-label={`${visibleSeries.received ? "Ocultar" : "Exibir"} série Recebido`}
          title={
            visibleSeries.received && activeSeriesCount === 1
              ? "Pelo menos uma série deve permanecer visível"
              : undefined
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all duration-200 ${
            visibleSeries.received && activeSeriesCount === 1
              ? "cursor-default border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              : visibleSeries.received
                ? "cursor-pointer border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 hover:bg-slate-50/70"
                : "cursor-pointer border-dashed border-[#CBD5E1] bg-slate-50/60 text-[#94A3B8] opacity-55 hover:opacity-80"
          }`}
        >
          <span className="h-2.5 w-2.5 rounded-[3px] bg-gradient-to-b from-[#0F172A] to-[#334155]" />
          <span
            className={
              visibleSeries.received ? "" : "line-through decoration-slate-400/80"
            }
          >
            Recebido
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggleSeries("costsAndTaxes")}
          aria-pressed={visibleSeries.costsAndTaxes}
          aria-label={`${visibleSeries.costsAndTaxes ? "Ocultar" : "Exibir"} série Custos + Impostos`}
          title={
            visibleSeries.costsAndTaxes && activeSeriesCount === 1
              ? "Pelo menos uma série deve permanecer visível"
              : undefined
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all duration-200 ${
            visibleSeries.costsAndTaxes && activeSeriesCount === 1
              ? "cursor-default border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              : visibleSeries.costsAndTaxes
                ? "cursor-pointer border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 hover:bg-slate-50/70"
                : "cursor-pointer border-dashed border-[#CBD5E1] bg-slate-50/60 text-[#94A3B8] opacity-55 hover:opacity-80"
          }`}
        >
          <span className="h-2.5 w-2.5 rounded-[3px] border border-[#94A3B8]/60 bg-[#CBD5E1]" />
          <span
            className={
              visibleSeries.costsAndTaxes
                ? ""
                : "line-through decoration-slate-400/80"
            }
          >
            Custos + Impostos
          </span>
        </button>

        <button
          type="button"
          onClick={() => toggleSeries("netProfit")}
          aria-pressed={visibleSeries.netProfit}
          aria-label={`${visibleSeries.netProfit ? "Ocultar" : "Exibir"} série Lucro Líquido`}
          title={
            visibleSeries.netProfit && activeSeriesCount === 1
              ? "Pelo menos uma série deve permanecer visível"
              : undefined
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all duration-200 ${
            visibleSeries.netProfit && activeSeriesCount === 1
              ? "cursor-default border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              : visibleSeries.netProfit
                ? "cursor-pointer border-[#E2E8F0] bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 hover:bg-slate-50/70"
                : "cursor-pointer border-dashed border-[#CBD5E1] bg-slate-50/60 text-[#94A3B8] opacity-55 hover:opacity-80"
          }`}
        >
          {viewMode === "combined" ? (
            <span className="relative flex h-2.5 w-4 items-center justify-center">
              <span
                className="h-[2px] w-full rounded-full"
                style={{ background: profitPillColor }}
              />
              <span
                className="absolute h-2 w-2 rounded-full border-[1.5px] bg-white"
                style={{
                  borderColor:
                    profitPolarity.mode === "negative" ? "#E11D48" : "#059669",
                }}
              />
            </span>
          ) : (
            <span
              className="h-2.5 w-2.5 rounded-[3px]"
              style={{ background: profitPillColor }}
            />
          )}
          <span
            className={
              visibleSeries.netProfit
                ? ""
                : "line-through decoration-slate-400/80"
            }
          >
            Lucro Líquido
          </span>
        </button>
      </div>

      {/* Área do Gráfico */}
      <div className="mt-1 h-[244px] w-full min-w-0">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-[#64748B]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#059669]" />
            Carregando série...
          </div>
        ) : enrichedData.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC]/60 text-xs text-[#64748B]">
            Nenhum dado financeiro disponível para o período.
          </div>
        ) : !isClient ? (
          <div className="h-full w-full" aria-hidden="true" />
        ) : (
          <ResponsiveContainer
            width="100%"
            height="100%"
            minWidth={0}
            onResize={handleResize}
          >
            <ComposedChart
              data={enrichedData}
              margin={{ top: 12, right: 12, left: 0, bottom: 2 }}
              barGap={4}
              barCategoryGap="22%"
            >
              <defs>
                {/* Gradiente Grafite Executivo — Recebido */}
                <linearGradient id={revGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0F172A" stopOpacity={0.96} />
                  <stop offset="100%" stopColor="#334155" stopOpacity={0.88} />
                </linearGradient>
                <linearGradient id={revActiveGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#020617" stopOpacity={1} />
                  <stop offset="100%" stopColor="#1E293B" stopOpacity={0.96} />
                </linearGradient>

                {/* Gradiente Neutro Sofisticado — Custos + Impostos */}
                <linearGradient id={costGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#CBD5E1" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#E2E8F0" stopOpacity={0.85} />
                </linearGradient>
                <linearGradient id={costActiveGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#94A3B8" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#CBD5E1" stopOpacity={0.9} />
                </linearGradient>

                {/* Gradientes de Barra — Lucro Líquido (Modo Comparativo) */}
                <linearGradient id={profitPosBarGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#059669" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="#10B981" stopOpacity={0.82} />
                </linearGradient>
                <linearGradient
                  id={profitPosBarActiveGradId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#047857" stopOpacity={1} />
                  <stop offset="100%" stopColor="#059669" stopOpacity={0.92} />
                </linearGradient>
                <linearGradient id={profitNegBarGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F43F5E" stopOpacity={0.84} />
                  <stop offset="100%" stopColor="#E11D48" stopOpacity={0.96} />
                </linearGradient>
                <linearGradient
                  id={profitNegBarActiveGradId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#E11D48" stopOpacity={0.92} />
                  <stop offset="100%" stopColor="#BE123C" stopOpacity={1} />
                </linearGradient>

                {/* Gradientes Translúcidos de Área — Lucro Líquido (Modo Combinado) */}
                <linearGradient id={profitAreaPosGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity={0.14} />
                  <stop offset="100%" stopColor="#10B981" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id={profitAreaNegGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F43F5E" stopOpacity={0.02} />
                  <stop offset="100%" stopColor="#F43F5E" stopOpacity={0.14} />
                </linearGradient>
                <linearGradient
                  id={profitAreaMixedGradId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#10B981" stopOpacity={0.14} />
                  <stop
                    offset={profitPolarity.zeroOffset}
                    stopColor="#10B981"
                    stopOpacity={0.02}
                  />
                  <stop
                    offset={profitPolarity.zeroOffset}
                    stopColor="#F43F5E"
                    stopOpacity={0.02}
                  />
                  <stop offset="100%" stopColor="#F43F5E" stopOpacity={0.14} />
                </linearGradient>

                {/* Gradiente Semântico Dinâmico de Linha (cruzando R$ 0) */}
                <linearGradient
                  id={profitStrokeMixedGradId}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#059669" />
                  <stop offset={profitPolarity.zeroOffset} stopColor="#059669" />
                  <stop offset={profitPolarity.zeroOffset} stopColor="#E11D48" />
                  <stop offset="100%" stopColor="#E11D48" />
                </linearGradient>
              </defs>

              {/* Zona sutil de déficit abaixo de R$ 0 */}
              {hasNegativeZone && (
                <ReferenceArea
                  y1={yScale.domain[0]}
                  y2={0}
                  fill="#FFF1F2"
                  fillOpacity={0.68}
                  stroke="none"
                  ifOverflow="hidden"
                  zIndex={-150}
                />
              )}

              <CartesianGrid
                vertical={false}
                stroke="#E2E8F0"
                strokeDasharray="3 3"
              />

              <XAxis
                dataKey="label"
                axisLine={{ stroke: "#E2E8F0" }}
                tickLine={false}
                tick={{
                  fill: "#64748B",
                  fontSize: 11,
                }}
                dy={6}
                padding={
                  hasVisibleBars
                    ? { left: 4, right: 4 }
                    : { left: 24, right: 24 }
                }
              />

              <YAxis
                domain={yScale.domain}
                ticks={yScale.ticks}
                axisLine={false}
                tickLine={false}
                width={yScale.axisWidth}
                tick={{
                  fill: "#64748B",
                  fontSize: 11,
                  style: { fontVariantNumeric: "tabular-nums" },
                }}
                tickFormatter={formatYAxisBRL}
              />

              {/* Linha de Referência em R$ 0 */}
              <ReferenceLine
                y={0}
                stroke="#94A3B8"
                strokeWidth={1.25}
                zIndex={350}
              />

              <Tooltip
                content={<ExecutiveTooltip visibleSeries={visibleSeries} />}
                cursor={<ColumnHighlightCursor dataCount={enrichedData.length} />}
                animationDuration={150}
              />

              {/* Série: Recebido (Caixa) */}
              {visibleSeries.received && (
                <Bar
                  dataKey="received"
                  name="Recebido"
                  barSize={responsiveBarSize}
                  shape={renderReceivedBar}
                  activeBar={true}
                  animationDuration={300}
                />
              )}

              {/* Série: Custos + Impostos */}
              {visibleSeries.costsAndTaxes && (
                <Bar
                  dataKey="costsAndTaxes"
                  name="Custos + Impostos"
                  barSize={responsiveBarSize}
                  shape={renderCostsBar}
                  activeBar={true}
                  animationDuration={300}
                />
              )}

              {/* Série Protagonista: Lucro Líquido */}
              {visibleSeries.netProfit && viewMode === "combined" && (
                <>
                  <Area
                    type="monotone"
                    dataKey="netProfit"
                    baseValue={0}
                    stroke="none"
                    fill={profitAreaFill}
                    dot={false}
                    activeDot={false}
                    legendType="none"
                    tooltipType="none"
                    zIndex={150}
                    animationDuration={300}
                  />
                  <Line
                    type="monotone"
                    dataKey="netProfit"
                    name="Lucro Líquido"
                    stroke={profitStroke}
                    strokeWidth={2.5}
                    dot={renderProfitDot}
                    activeDot={renderProfitActiveDot}
                    zIndex={420}
                    animationDuration={300}
                  />
                </>
              )}

              {visibleSeries.netProfit && viewMode === "comparative" && (
                <Bar
                  dataKey="netProfit"
                  name="Lucro Líquido"
                  barSize={responsiveBarSize}
                  shape={renderProfitBar}
                  activeBar={true}
                  animationDuration={300}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
