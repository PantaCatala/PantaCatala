import { formatEurosChart } from "@/lib/utils";
import type { EntityYearlyStats } from "@/types";

interface YearlyChartProps {
  yearlyStats: EntityYearlyStats[];
}

export function YearlyChart({ yearlyStats }: YearlyChartProps) {
  if (yearlyStats.length === 0) return null;

  const hasContracts = yearlyStats.some((s) => s.contract_amount > 0);
  const hasCredits = yearlyStats.some((s) => (s.credit_amount || 0) > 0);
  const maxAmount = Math.max(
    ...yearlyStats.map((s) => s.total_amount + (s.contract_amount || 0))
  );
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

  const yearInterval = barCount > 20 ? 5 : barCount > 12 ? 2 : 1;

  return (
    <div className="glass p-6 glass-in">
      <h3 className="text-lg font-heading mb-4">
        Evolució anual
      </h3>
      {(hasContracts || hasCredits) && (
        <div className="flex items-center gap-4 mb-3 text-xs text-foreground-muted">
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-3 h-3 rounded-sm" style={{ background: "var(--color-primary)", opacity: 0.6 }} />
            Subvencions
          </span>
          {hasContracts && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 rounded-sm" style={{ background: "#4A90D9", opacity: 0.6 }} />
              Contractes
            </span>
          )}
          {hasCredits && (
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-3 h-3 rounded-sm" style={{ background: "#D97706", opacity: 0.7 }} />
              Préstecs
            </span>
          )}
        </div>
      )}
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto"
        role="img"
        aria-label="Evolució anual de fons públics"
      >
        <defs>
          <linearGradient id="barGradient" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="contractGradient" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#4A90D9" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#4A90D9" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id="creditGradient" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor="#D97706" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#D97706" stopOpacity="0.8" />
          </linearGradient>
        </defs>

        {/* Bars */}
        {yearlyStats.map((ys, i) => {
          const creditAmount = ys.credit_amount || 0;
          const grantAmount = ys.total_amount - creditAmount;
          const contractAmount = ys.contract_amount || 0;
          const totalAmount = ys.total_amount + contractAmount;
          const totalBarHeight = maxAmount > 0
            ? (totalAmount / maxAmount) * chartHeight
            : 0;
          const grantBarHeight = maxAmount > 0
            ? (grantAmount / maxAmount) * chartHeight
            : 0;
          const creditBarHeight = maxAmount > 0
            ? (creditAmount / maxAmount) * chartHeight
            : 0;
          const contractBarHeight = maxAmount > 0
            ? (contractAmount / maxAmount) * chartHeight
            : 0;
          const x = paddingLeft + barGap + i * (barWidth + barGap);
          const yBase = paddingTop + chartHeight;

          return (
            <g key={ys.year}>
              {/* Grant bar (bottom) */}
              <rect
                x={x}
                y={yBase - grantBarHeight}
                width={barWidth}
                height={Math.max(grantBarHeight, 1)}
                fill="url(#barGradient)"
                rx={creditAmount > 0 || contractAmount > 0 ? 0 : 3}
              />
              {/* Credit bar (stacked on grants) */}
              {creditBarHeight > 0 && (
                <rect
                  x={x}
                  y={yBase - grantBarHeight - creditBarHeight}
                  width={barWidth}
                  height={creditBarHeight}
                  fill="url(#creditGradient)"
                  rx={contractAmount > 0 ? 0 : 3}
                />
              )}
              {/* Contract bar (stacked on top) */}
              {contractBarHeight > 0 && (
                <rect
                  x={x}
                  y={yBase - grantBarHeight - creditBarHeight - contractBarHeight}
                  width={barWidth}
                  height={contractBarHeight}
                  fill="url(#contractGradient)"
                  rx={3}
                />
              )}
              {/* Amount label above bar */}
              <text
                x={x + barWidth / 2}
                y={yBase - totalBarHeight - 6}
                textAnchor="middle"
                className="fill-foreground-muted"
                style={{ fontSize: barCount > 6 ? "11px" : "12px", fontFamily: "var(--font-mono, monospace)" }}
              >
                {formatEurosChart(totalAmount)}
              </text>
              {/* Year label */}
              {(i % yearInterval === 0 || i === barCount - 1) && (
                <text
                  x={x + barWidth / 2}
                  y={paddingTop + chartHeight + 18}
                  textAnchor="middle"
                  className="fill-foreground-subtle"
                  style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)" }}
                >
                  {ys.year}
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
