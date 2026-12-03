"use client";

import type { ExpenseCategory } from "@prisma/client";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatBRLDecimal } from "@/lib/investors";

export interface AllocationSlice {
  categoria: ExpenseCategory;
  label: string;
  color: string;
  valor: number;
  quantidade: number;
  percentual: number;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{
    payload?: AllocationSlice;
  }>;
}

function AllocationTooltip({ active, payload }: CustomTooltipProps) {
  const slice = payload?.[0]?.payload;
  if (!active || !slice) return null;

  return (
    <div className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 shadow-md">
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: slice.color }}
        />
        <span className="text-xs font-semibold text-[#0F172A]">
          {slice.label}
        </span>
      </div>
      <p className="mt-1 font-mono-num text-xs font-semibold text-[#0F172A]">
        {formatBRLDecimal(slice.valor)}{" "}
        <span className="font-normal text-[#64748B]">
          ({slice.percentual.toFixed(1).replace(".", ",")}%)
        </span>
      </p>
      <p className="text-[11px] text-[#64748B]">
        {slice.quantidade}{" "}
        {slice.quantidade === 1 ? "lançamento" : "lançamentos"}
      </p>
    </div>
  );
}

export function InvestorAllocationChart({
  data,
  totalAplicado,
  selectedCategory,
  onSelectCategory,
}: {
  data: AllocationSlice[];
  totalAplicado: number;
  selectedCategory: ExpenseCategory | "ALL";
  onSelectCategory: (cat: ExpenseCategory | "ALL") => void;
}) {
  if (data.length === 0 || totalAplicado <= 0) {
    return (
      <div className="flex h-52 items-center justify-center rounded-lg border border-dashed border-[#E2E8F0] bg-[#F8FAFC]/60 text-xs text-[#64748B]">
        Nenhuma aplicação registrada para exibição gráfica até o momento.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
      <div className="relative h-[220px] w-full md:col-span-5">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="valor"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={58}
              outerRadius={88}
              paddingAngle={2}
              stroke="#FFFFFF"
              strokeWidth={2}
              onClick={(_entry, index) => {
                const slice = data[index];
                if (!slice) return;
                onSelectCategory(
                  selectedCategory === slice.categoria ? "ALL" : slice.categoria
                );
              }}
              style={{ cursor: "pointer" }}
            >
              {data.map((slice) => (
                <Cell
                  key={slice.categoria}
                  fill={slice.color}
                  opacity={
                    selectedCategory === "ALL" ||
                    selectedCategory === slice.categoria
                      ? 1
                      : 0.35
                  }
                />
              ))}
            </Pie>
            <Tooltip content={<AllocationTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
            Aplicado
          </span>
          <span className="font-mono-num text-xs font-semibold text-[#0F172A]">
            {formatBRLDecimal(totalAplicado)}
          </span>
        </div>
      </div>

      <div className="space-y-2 md:col-span-7">
        {data.map((slice) => {
          const isSelected = selectedCategory === slice.categoria;
          return (
            <button
              key={slice.categoria}
              type="button"
              onClick={() =>
                onSelectCategory(isSelected ? "ALL" : slice.categoria)
              }
              className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${
                isSelected
                  ? "border-[#059669] bg-emerald-50/40"
                  : "border-[#E2E8F0] bg-white hover:bg-slate-50"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-[#0F172A]">
                    {slice.label}
                  </p>
                  <p className="text-[10px] text-[#64748B]">
                    {slice.quantidade}{" "}
                    {slice.quantidade === 1 ? "lançamento" : "lançamentos"}
                  </p>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <p className="font-mono-num text-xs font-semibold text-[#0F172A]">
                  {formatBRLDecimal(slice.valor)}
                </p>
                <p className="font-mono-num text-[11px] text-[#64748B]">
                  {slice.percentual.toFixed(1).replace(".", ",")}%
                </p>
              </div>
            </button>
          );
        })}
        {selectedCategory !== "ALL" && (
          <button
            type="button"
            onClick={() => onSelectCategory("ALL")}
            className="text-[11px] font-medium text-[#059669] hover:underline"
          >
            Mostrar todas as categorias no extrato
          </button>
        )}
      </div>
    </div>
  );
}
