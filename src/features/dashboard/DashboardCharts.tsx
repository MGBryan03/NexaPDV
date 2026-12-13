import { useState } from "react";
import { brl } from "@/utils/format";

interface BarPoint {
  label: string;
  fullLabel: string;
  value: number;
  count: number;
}

export function RevenueBarChart({ title, series }: { title: string; series: BarPoint[] }) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const maxRaw = Math.max(...series.map((s) => s.value), 10);
  const step = Math.ceil(maxRaw / 4 / 10) * 10 || 25;
  const maxAxis = step * 4;
  const yTicks = [maxAxis, step * 3, step * 2, step, 0];

  function formatCompact(v: number): string {
    if (v === 0) return "R$ 0";
    if (v >= 1000) return `R$ ${(v / 1000).toFixed(1).replace(".", ",")} mil`;
    return brl(v);
  }

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-xs">
      <div className="mb-5 flex items-center justify-between">
        <h3 className="text-base font-bold tracking-tight">{title}</h3>
        <span className="text-xs text-muted-foreground">Toque ou passe o cursor nas barras</span>
      </div>

      <div className="relative flex h-64 gap-3">
        {/* Eixo Y */}
        <div className="flex flex-col justify-between pb-6 text-right text-[11px] text-muted-foreground shrink-0">
          {yTicks.map((tick, idx) => (
            <span key={idx}>{formatCompact(tick)}</span>
          ))}
        </div>

        {/* Área das Barras */}
        <div className="relative flex-1 flex flex-col justify-end">
          {/* Linhas de grade horizontais */}
          <div className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
            {yTicks.map((_, idx) => (
              <div key={idx} className="border-b border-border/40 w-full" />
            ))}
          </div>

          <div className="relative z-10 flex h-full items-end gap-2 sm:gap-3 pb-6 pt-2">
            {series.map((point, idx) => {
              const heightPct = maxAxis > 0 ? Math.min(100, (point.value / maxAxis) * 100) : 0;
              const isHovered = hoveredIndex === idx;

              return (
                <div
                  key={`${point.label}-${idx}`}
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  onClick={() => setHoveredIndex(isHovered ? null : idx)}
                  className="group relative flex h-full flex-1 flex-col items-center justify-end cursor-pointer"
                >
                  {/* Tooltip flutuante estilo card */}
                  {isHovered && (
                    <div className="absolute -top-14 z-20 min-w-[132px] rounded-xl border bg-popover px-3 py-2 text-xs shadow-lg pointer-events-none whitespace-nowrap">
                      <div className="font-semibold text-foreground">{point.fullLabel}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-muted-foreground">
                        <span className="h-2 w-2 rounded-full bg-blue-500 inline-block" />
                        <span>Faturamento</span>
                        <span className="font-bold text-foreground">{brl(point.value)}</span>
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {point.count} venda(s)
                      </div>
                    </div>
                  )}

                  {/* Barra vertical com cantos superiores arredondados */}
                  <div
                    style={{ height: `${Math.max(heightPct, point.value > 0 ? 4 : 1.5)}%` }}
                    className={`w-full max-w-[54px] rounded-t-lg transition-all duration-200 ${
                      point.value > 0
                        ? isHovered
                          ? "bg-blue-400 shadow-md"
                          : "bg-gradient-to-t from-blue-600 to-blue-400"
                        : "bg-muted"
                    }`}
                  />

                  {/* Rótulo do Eixo X */}
                  <span
                    className={`absolute -bottom-6 text-[11px] font-medium truncate max-w-full ${
                      isHovered ? "text-primary font-bold" : "text-muted-foreground"
                    }`}
                  >
                    {point.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

interface PaymentSlice {
  method: string;
  label: string;
  total: number;
  pct: number;
  color: string;
}

export function PaymentDonutChart({ items }: { items: PaymentSlice[] }) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const grandTotal = items.reduce((acc, i) => acc + i.total, 0);

  // Calcula os arcos SVG do Donut
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  let cumulativePct = 0;

  return (
    <div className="rounded-2xl border bg-card p-5 shadow-xs flex flex-col justify-between">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-bold tracking-tight">Vendas por forma de pagamento</h3>
        <span className="text-xs font-semibold text-muted-foreground">
          Total: {brl(grandTotal)}
        </span>
      </div>

      {items.length === 0 ? (
        <div className="flex h-52 items-center justify-center text-sm text-muted-foreground">
          Nenhuma venda registrada neste período.
        </div>
      ) : (
        <>
          <div className="relative mx-auto my-2 flex h-48 w-48 items-center justify-center">
            <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90">
              {items.map((slice, idx) => {
                const sliceLength = (slice.pct / 100) * circumference;
                const dashArray = `${Math.max(0, sliceLength - 2)} ${circumference}`;
                const dashOffset = -((cumulativePct / 100) * circumference);
                cumulativePct += slice.pct;
                const isSelected = activeIdx === idx;

                return (
                  <circle
                    key={slice.method}
                    cx="90"
                    cy="90"
                    r={radius}
                    fill="transparent"
                    stroke={slice.color}
                    strokeWidth={isSelected ? 32 : 28}
                    strokeDasharray={dashArray}
                    strokeDashoffset={dashOffset}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onMouseLeave={() => setActiveIdx(null)}
                    onClick={() => setActiveIdx(isSelected ? null : idx)}
                    className="cursor-pointer transition-all duration-200"
                  />
                );
              })}
            </svg>

            {/* Centro do Donut */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6">
              {activeIdx !== null && items[activeIdx] ? (
                <>
                  <span className="text-[11px] font-semibold text-muted-foreground truncate max-w-full">
                    {items[activeIdx].label}
                  </span>
                  <span className="text-sm font-bold">{brl(items[activeIdx].total)}</span>
                  <span className="text-[11px] font-bold text-primary">
                    {items[activeIdx].pct}%
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[11px] text-muted-foreground">Receita</span>
                  <span className="text-sm font-bold">{brl(grandTotal)}</span>
                </>
              )}
            </div>
          </div>

          {/* Legenda horizontal */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            {items.map((slice, idx) => (
              <button
                key={slice.method}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
                onClick={() => setActiveIdx(activeIdx === idx ? null : idx)}
                className="inline-flex items-center gap-1.5 text-xs font-medium hover:opacity-80 cursor-pointer"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: slice.color }}
                />
                <span>{slice.label}</span>
                <span className="text-muted-foreground">({slice.pct}%)</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
