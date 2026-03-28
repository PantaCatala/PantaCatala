"use client";

import { formatEurosChart, niceYTicks } from "@/lib/utils";

interface YearlyDatum {
  year: number;
  total_amount: number;
  pct_menor: number;
}

interface OrganYearlyChartProps {
  data: YearlyDatum[];
  ecSemaphore: string;
}

const SEMAPHORE_COLOR: Record<string, string> = {
  RED: "#E8342E",
  AMBER: "#D9A825",
  GREEN: "#2D9B52",
};

function barColor(pct: number): string {
  if (pct > 20) return "#E8342E";
  if (pct > 10) return "#D9A825";
  return "#2D9B52";
}

export function OrganYearlyChart({ data, ecSemaphore }: OrganYearlyChartProps) {
  if (data.length === 0) return null;

  // Filter out current incomplete year
  const currentYear = new Date().getFullYear();
  const chartData = data.filter((d) => d.year < currentYear);
  if (chartData.length < 2) return null;

  const svgWidth = 600;
  const svgHeight = 220;
  const paddingLeft = 60;
  const paddingRight = 10;
  const paddingTop = 20;
  const paddingBottom = 40;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;

  const maxAmount = Math.max(...chartData.map((d) => d.total_amount), 1);
  const barCount = chartData.length;
  const barGap = Math.max(2, Math.min(8, chartWidth / barCount * 0.2));
  const barWidth = (chartWidth - barGap * (barCount + 1)) / barCount;

  const { ticks: yTicks, niceMax } = niceYTicks(maxAmount);

  const amountToY = (val: number) =>
    paddingTop + chartHeight - (niceMax > 0 ? (val / niceMax) * chartHeight : 0);

  return (
    <div className="glass p-4 sm:p-6">
      <h2 className="text-lg font-heading font-semibold">Evolució anual</h2>
      <p className="text-xs text-foreground-subtle mb-4">
        Import adjudicat per any · color per % d&apos;adjudicació directa segons l&apos;
        <a
          href="https://single-market-scoreboard.ec.europa.eu/business-framework-conditions/public-procurement_en"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 hover:opacity-80"
        >
          EC Single Market Scoreboard
        </a>
      </p>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full"
          style={{ minWidth: "320px" }}
        >
          {/* Y-axis grid lines */}
          {yTicks.map((tick) => {
            const y = amountToY(tick);
            return (
              <g key={tick}>
                <line
                  x1={paddingLeft} y1={y}
                  x2={svgWidth - paddingRight} y2={y}
                  stroke="rgba(0,0,0,0.06)"
                  strokeWidth="1"
                />
                <text
                  x={paddingLeft - 4} y={y + 4}
                  textAnchor="end"
                  fontSize="9"
                  fill="rgba(0,0,0,0.35)"
                >
                  {formatEurosChart(tick)}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {chartData.map((d, i) => {
            const barH = niceMax > 0 ? (d.total_amount / niceMax) * chartHeight : 0;
            const x = paddingLeft + barGap + i * (barWidth + barGap);
            const y = paddingTop + chartHeight - barH;
            const color = barColor(d.pct_menor);

            // Show value label if bar is tall enough (>15% of chart height)
            const showLabel = barH > chartHeight * 0.15;

            return (
              <g key={d.year}>
                <rect
                  x={x} y={y}
                  width={barWidth} height={barH}
                  fill={color}
                  opacity="0.8"
                  rx="2"
                >
                  <title>
                    {d.year}: {formatEurosChart(d.total_amount)} · {d.pct_menor.toFixed(1)}% adj. directa
                  </title>
                </rect>
                {/* Value label rotated above bar */}
                {showLabel && (
                  <text
                    x={x + barWidth / 2}
                    y={y - 3}
                    textAnchor="middle"
                    fontSize="8"
                    fill="rgba(0,0,0,0.55)"
                    transform={`rotate(-45, ${x + barWidth / 2}, ${y - 3})`}
                  >
                    {formatEurosChart(d.total_amount)}
                  </text>
                )}
                {/* Year label */}
                <text
                  x={x + barWidth / 2}
                  y={svgHeight - paddingBottom + 12}
                  textAnchor="middle"
                  fontSize="9"
                  fill="rgba(0,0,0,0.45)"
                >
                  {d.year}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-3 mt-2 text-[10px] text-foreground-muted">
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: "#2D9B52" }} />
          &lt;10% adj. directa (EC verd)
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: "#D9A825" }} />
          10–20% (EC taronja)
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: "#E8342E" }} />
          &gt;20% (EC vermell)
        </span>
      </div>
    </div>
  );
}
