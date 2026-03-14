import { formatEuros } from "@/lib/utils";

interface YearlyTotal {
  year: number;
  grantAmount: number;
  contractAmount: number;
}

interface AggregateYearlyChartProps {
  data: YearlyTotal[];
  mode: "stacked" | "grants-only" | "contracts-only";
}

export function AggregateYearlyChart({ data, mode }: AggregateYearlyChartProps) {
  if (data.length === 0) return null;

  const svgWidth = 600;
  const svgHeight = 260;
  const paddingLeft = 70;
  const paddingRight = 10;
  const paddingTop = 30;
  const paddingBottom = 40;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;

  const getBarValue = (d: YearlyTotal) => {
    if (mode === "grants-only") return d.grantAmount;
    if (mode === "contracts-only") return d.contractAmount;
    return d.grantAmount + d.contractAmount;
  };

  const maxVal = Math.max(...data.map(getBarValue));
  const barCount = data.length;
  const barGap = Math.max(6, Math.min(16, chartWidth / barCount * 0.25));
  const barWidth = (chartWidth - barGap * (barCount + 1)) / barCount;

  // Y axis grid (4 steps)
  const ySteps = 4;
  const yGridLines = Array.from({ length: ySteps + 1 }, (_, i) => {
    const val = (maxVal / ySteps) * i;
    const y = paddingTop + chartHeight - (maxVal > 0 ? (val / maxVal) * chartHeight : 0);
    return { val, y };
  });

  const title = mode === "contracts-only"
    ? "Contractes: evolució anual"
    : mode === "grants-only"
    ? "Subvencions: evolució anual"
    : "Evolució anual";

  const subtitle = mode === "contracts-only"
    ? "Import total adjudicat per any"
    : mode === "grants-only"
    ? "Import total concedit per any"
    : "Subvencions i contractes per any";

  return (
    <div className="glass p-6 mb-6">
      <h3 className="text-lg font-heading mb-1">{title}</h3>
      <p className="text-xs text-foreground-subtle mb-2">{subtitle}</p>
      {mode === "stacked" && (
        <div className="flex items-center gap-4 mb-3 text-xs text-foreground-muted">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm" style={{ background: "var(--color-primary)", opacity: 0.6 }} />
            Subvencions
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm" style={{ background: "#4A90D9", opacity: 0.6 }} />
            Contractes
          </span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto"
        role="img"
        aria-label={title}
      >
        <defs>
          <linearGradient id="aggGrantGradient" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="aggContractGradient" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#4A90D9" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#4A90D9" stopOpacity="0.7" />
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
              {formatEuros(val)}
            </text>
          </g>
        ))}

        {/* Bars */}
        {data.map((d, i) => {
          const x = paddingLeft + barGap + i * (barWidth + barGap);
          const yBase = paddingTop + chartHeight;

          if (mode === "stacked") {
            const grantH = maxVal > 0 ? (d.grantAmount / maxVal) * chartHeight : 0;
            const contractH = maxVal > 0 ? (d.contractAmount / maxVal) * chartHeight : 0;
            const totalH = grantH + contractH;
            return (
              <g key={d.year}>
                {/* Grant bar (bottom) */}
                <rect
                  x={x} y={yBase - grantH} width={barWidth}
                  height={Math.max(grantH, 1)}
                  fill="url(#aggGrantGradient)"
                  rx={contractH > 0 ? 0 : 3}
                />
                {/* Contract bar (top) */}
                {contractH > 0 && (
                  <rect
                    x={x} y={yBase - grantH - contractH} width={barWidth}
                    height={contractH}
                    fill="url(#aggContractGradient)"
                    rx={3}
                  />
                )}
                {/* Amount label */}
                <text
                  x={x + barWidth / 2} y={yBase - totalH - 6}
                  textAnchor="middle" className="fill-foreground-muted"
                  style={{ fontSize: barCount > 6 ? "8px" : "10px", fontFamily: "var(--font-mono, monospace)" }}
                >
                  {formatEuros(d.grantAmount + d.contractAmount)}
                </text>
                {/* Year */}
                <text
                  x={x + barWidth / 2} y={paddingTop + chartHeight + 18}
                  textAnchor="middle" className="fill-foreground-muted"
                  style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)" }}
                >
                  {d.year}
                </text>
              </g>
            );
          }

          // Single-series mode
          const val = getBarValue(d);
          const barH = maxVal > 0 ? (val / maxVal) * chartHeight : 0;
          const gradientId = mode === "contracts-only" ? "aggContractGradient" : "aggGrantGradient";
          return (
            <g key={d.year}>
              <rect
                x={x} y={yBase - barH} width={barWidth}
                height={Math.max(barH, 1)}
                fill={`url(#${gradientId})`}
                rx={3}
              />
              <text
                x={x + barWidth / 2} y={yBase - barH - 6}
                textAnchor="middle" className="fill-foreground-muted"
                style={{ fontSize: barCount > 6 ? "8px" : "10px", fontFamily: "var(--font-mono, monospace)" }}
              >
                {formatEuros(val)}
              </text>
              <text
                x={x + barWidth / 2} y={paddingTop + chartHeight + 18}
                textAnchor="middle" className="fill-foreground-muted"
                style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)" }}
              >
                {d.year}
              </text>
            </g>
          );
        })}

        {/* Baseline */}
        <line
          x1={paddingLeft} y1={paddingTop + chartHeight}
          x2={svgWidth - paddingRight} y2={paddingTop + chartHeight}
          stroke="rgba(0,0,0,0.08)" strokeWidth={1}
        />
      </svg>
    </div>
  );
}
