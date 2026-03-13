import { formatEuros } from "@/lib/utils";
import type { EntityYearlyStats } from "@/types";

interface YearlyChartProps {
  yearlyStats: EntityYearlyStats[];
}

export function YearlyChart({ yearlyStats }: YearlyChartProps) {
  if (yearlyStats.length === 0) return null;

  const maxAmount = Math.max(...yearlyStats.map((s) => s.total_amount));
  const barCount = yearlyStats.length;

  // SVG dimensions
  const svgWidth = 600;
  const svgHeight = 280;
  const paddingLeft = 10;
  const paddingRight = 10;
  const paddingTop = 30;
  const paddingBottom = 40;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;
  const barGap = Math.max(4, Math.min(12, chartWidth / barCount * 0.2));
  const barWidth = (chartWidth - barGap * (barCount + 1)) / barCount;

  return (
    <div className="glass p-6 glass-in">
      <h3 className="text-lg font-heading mb-4">
        Evolucio anual
      </h3>
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto"
        role="img"
        aria-label="Evolucio anual de subvencions"
      >
        <defs>
          <linearGradient id="barGradient" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.8" />
          </linearGradient>
        </defs>

        {/* Bars */}
        {yearlyStats.map((ys, i) => {
          const barHeight = maxAmount > 0
            ? (ys.total_amount / maxAmount) * chartHeight
            : 0;
          const x = paddingLeft + barGap + i * (barWidth + barGap);
          const y = paddingTop + chartHeight - barHeight;

          return (
            <g key={ys.year}>
              {/* Glow behind bar */}
              <rect
                x={x - 2}
                y={y}
                width={barWidth + 4}
                height={Math.max(barHeight, 1)}
                fill="var(--color-primary)"
                opacity="0.08"
                rx={4}
                filter="url(#blur)"
              />
              {/* Bar */}
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(barHeight, 1)}
                fill="url(#barGradient)"
                rx={3}
              />
              {/* Amount label above bar */}
              <text
                x={x + barWidth / 2}
                y={y - 6}
                textAnchor="middle"
                className="fill-foreground-muted"
                style={{ fontSize: barCount > 6 ? "9px" : "10px", fontFamily: "var(--font-mono, monospace)" }}
              >
                {formatEuros(ys.total_amount)}
              </text>
              {/* Year label */}
              <text
                x={x + barWidth / 2}
                y={paddingTop + chartHeight + 16}
                textAnchor="middle"
                className="fill-foreground-subtle"
                style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)" }}
              >
                {ys.year}
              </text>
              {/* Grant count */}
              <text
                x={x + barWidth / 2}
                y={paddingTop + chartHeight + 30}
                textAnchor="middle"
                className="fill-foreground-subtle"
                style={{ fontSize: "8px" }}
              >
                {ys.grant_count} subv.
              </text>
            </g>
          );
        })}

        {/* Baseline */}
        <line
          x1={paddingLeft}
          y1={paddingTop + chartHeight}
          x2={svgWidth - paddingRight}
          y2={paddingTop + chartHeight}
          stroke="rgba(0,0,0,0.08)"
          strokeWidth={1}
        />
      </svg>
    </div>
  );
}
