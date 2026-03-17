import { formatEurosChart, niceYTicks } from "@/lib/utils";

interface YearlyData {
  year: number;
  amount: number;
}

interface CategoryYearlyChartProps {
  data: YearlyData[];
  label: string;
}

export function CategoryYearlyChart({ data, label }: CategoryYearlyChartProps) {
  if (data.length === 0) return null;

  const svgWidth = 600;
  const svgHeight = 260;
  const paddingLeft = 70;
  const paddingRight = 10;
  const paddingTop = 30;
  const paddingBottom = 40;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;

  const maxVal = Math.max(...data.map((d) => d.amount));
  const barCount = data.length;
  const barGap = Math.max(6, Math.min(16, chartWidth / barCount * 0.25));
  const barWidth = (chartWidth - barGap * (barCount + 1)) / barCount;

  // Only show year labels every N years to avoid overlap
  const yearInterval = barCount > 20 ? 5 : barCount > 12 ? 2 : 1;

  // Y axis grid (nice round ticks)
  const { ticks: yTicks, niceMax } = niceYTicks(maxVal);
  const yGridLines = yTicks.map((val) => {
    const y = paddingTop + chartHeight - (niceMax > 0 ? (val / niceMax) * chartHeight : 0);
    return { val, y };
  });

  return (
    <div className="glass p-6 mb-6">
      <h3 className="text-lg font-heading mb-1">
        {label}: evolució anual
      </h3>
      <p className="text-xs text-foreground-subtle mb-4">
        Import total rebut per any
      </p>
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Evolució anual de ${label}`}
      >
        <defs>
          <linearGradient id="catBarGradient" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.8" />
          </linearGradient>
        </defs>

        {/* Y axis grid */}
        {yGridLines.map(({ val, y }, i) => (
          <g key={i}>
            <line
              x1={paddingLeft}
              y1={y}
              x2={svgWidth - paddingRight}
              y2={y}
              stroke="rgba(0,0,0,0.06)"
              strokeWidth={0.5}
              strokeDasharray={val > 0 ? "4 3" : undefined}
            />
            <text
              x={paddingLeft - 8}
              y={y + 3}
              textAnchor="end"
              className="fill-foreground-subtle"
              style={{ fontSize: "9px", fontFamily: "var(--font-mono, monospace)" }}
            >
              {formatEurosChart(val)}
            </text>
          </g>
        ))}

        {/* Bars */}
        {data.map((d, i) => {
          const barHeight = niceMax > 0
            ? (d.amount / niceMax) * chartHeight
            : 0;
          const x = paddingLeft + barGap + i * (barWidth + barGap);
          const y = paddingTop + chartHeight - barHeight;

          return (
            <g key={d.year}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={Math.max(barHeight, 1)}
                fill="url(#catBarGradient)"
                rx={3}
              />
              {/* Amount label above bar */}
              <text
                x={x + barWidth / 2}
                y={y - 6}
                textAnchor="middle"
                className="fill-foreground-muted"
                style={{ fontSize: barCount > 6 ? "8px" : "10px", fontFamily: "var(--font-mono, monospace)" }}
              >
                {formatEurosChart(d.amount)}
              </text>
              {/* Year label */}
              {(i % yearInterval === 0 || i === barCount - 1) && (
                <text
                  x={x + barWidth / 2}
                  y={paddingTop + chartHeight + 18}
                  textAnchor="middle"
                  className="fill-foreground-muted"
                  style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)" }}
                >
                  {d.year}
                </text>
              )}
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
