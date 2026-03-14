"use client";

import { useState } from "react";

interface YearlyTotal {
  year: number;
  grantAmount: number;
  contractAmount: number;
}

interface AggregateYearlyChartProps {
  data: YearlyTotal[];
  mode: "stacked" | "grants-only" | "contracts-only";
}

/** Compact format for chart labels: 1,2B / 340M / 55K / 0 */
function compactEuros(amount: number): string {
  if (amount >= 1_000_000_000) {
    const b = amount / 1_000_000_000;
    return `${b.toFixed(1).replace(".", ",")}B`;
  }
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000;
    return m >= 100
      ? `${Math.round(m)}M`
      : `${m.toFixed(1).replace(".", ",")}M`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}K`;
  }
  if (amount === 0) return "0";
  return `${Math.round(amount)}`;
}

type Filter = "all" | "grants" | "contracts";

export function AggregateYearlyChart({ data, mode: initialMode }: AggregateYearlyChartProps) {
  const [filter, setFilter] = useState<Filter>("all");

  if (data.length === 0) return null;

  // Determine effective display mode
  const effectiveMode = initialMode === "stacked"
    ? (filter === "grants" ? "grants-only" : filter === "contracts" ? "contracts-only" : "stacked")
    : initialMode;

  const svgWidth = 600;
  const svgHeight = 260;
  const paddingLeft = 55;
  const paddingRight = 10;
  const paddingTop = 20;
  const paddingBottom = 40;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;

  const getBarValue = (d: YearlyTotal) => {
    if (effectiveMode === "grants-only") return d.grantAmount;
    if (effectiveMode === "contracts-only") return d.contractAmount;
    return d.grantAmount + d.contractAmount;
  };

  const maxVal = Math.max(...data.map(getBarValue), 1);
  const barCount = data.length;
  const barGap = Math.max(2, Math.min(8, chartWidth / barCount * 0.15));
  const barWidth = (chartWidth - barGap * (barCount + 1)) / barCount;

  // Y axis grid (4 steps)
  const ySteps = 4;
  const yGridLines = Array.from({ length: ySteps + 1 }, (_, i) => {
    const val = (maxVal / ySteps) * i;
    const y = paddingTop + chartHeight - (maxVal > 0 ? (val / maxVal) * chartHeight : 0);
    return { val, y };
  });

  // Only show year labels every N years to avoid overlap
  const yearInterval = barCount > 20 ? 5 : barCount > 12 ? 2 : 1;

  // Only show bar value labels for bars tall enough (top 60% of values)
  const sortedValues = data.map(getBarValue).sort((a, b) => b - a);
  const valueThreshold = sortedValues[Math.min(Math.floor(sortedValues.length * 0.4), sortedValues.length - 1)] || 0;

  const title = effectiveMode === "contracts-only"
    ? "Contractes: evolució anual"
    : effectiveMode === "grants-only"
    ? "Subvencions: evolució anual"
    : "Evolució anual";

  const subtitle = effectiveMode === "contracts-only"
    ? "Import total adjudicat per any"
    : effectiveMode === "grants-only"
    ? "Import total concedit per any"
    : "Subvencions i contractes per any";

  const isStackedMode = initialMode === "stacked";

  return (
    <div className="glass p-6 mb-6">
      <h3 className="text-lg font-heading mb-1">{title}</h3>
      <p className="text-xs text-foreground-subtle mb-2">{subtitle}</p>
      {isStackedMode && (
        <div className="flex items-center gap-4 mb-3 text-[11px] text-foreground-muted">
          <button
            onClick={() => setFilter(f => f === "grants" ? "all" : "grants")}
            className={`flex items-center gap-1.5 transition-opacity cursor-pointer ${
              filter === "contracts" ? "opacity-30" : ""
            }`}
          >
            <span
              className="inline-block w-2.5 h-2.5 rounded-sm"
              style={{ background: "var(--color-primary)", opacity: filter === "contracts" ? 0.3 : 0.6 }}
            />
            Subvencions
          </button>
          <button
            onClick={() => setFilter(f => f === "contracts" ? "all" : "contracts")}
            className={`flex items-center gap-1.5 transition-opacity cursor-pointer ${
              filter === "grants" ? "opacity-30" : ""
            }`}
          >
            <span
              className="inline-block w-2.5 h-2.5 rounded-sm"
              style={{ background: "#4A90D9", opacity: filter === "grants" ? 0.3 : 0.6 }}
            />
            Contractes
          </button>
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
              x={paddingLeft - 6}
              y={y + 3}
              textAnchor="end"
              className="fill-foreground-subtle"
              style={{ fontSize: "8px", fontFamily: "var(--font-mono, monospace)" }}
            >
              {compactEuros(val)}
            </text>
          </g>
        ))}

        {/* Bars */}
        {data.map((d, i) => {
          const x = paddingLeft + barGap + i * (barWidth + barGap);
          const yBase = paddingTop + chartHeight;
          const showYear = i % yearInterval === 0 || i === barCount - 1;
          const barValue = getBarValue(d);
          const showLabel = barValue >= valueThreshold && barValue > 0;

          if (effectiveMode === "stacked") {
            const grantH = maxVal > 0 ? (d.grantAmount / maxVal) * chartHeight : 0;
            const contractH = maxVal > 0 ? (d.contractAmount / maxVal) * chartHeight : 0;
            const totalH = grantH + contractH;
            return (
              <g key={d.year}>
                {grantH > 0 && (
                  <rect
                    x={x} y={yBase - grantH} width={barWidth}
                    height={Math.max(grantH, 1)}
                    fill="url(#aggGrantGradient)"
                    rx={contractH > 0 ? 0 : 3}
                  />
                )}
                {contractH > 0 && (
                  <rect
                    x={x} y={yBase - grantH - contractH} width={barWidth}
                    height={contractH}
                    fill="url(#aggContractGradient)"
                    rx={3}
                  />
                )}
                {showLabel && (
                  <text
                    x={x + barWidth / 2} y={yBase - totalH - 4}
                    textAnchor="middle" className="fill-foreground-muted"
                    style={{ fontSize: "6px", fontFamily: "var(--font-mono, monospace)" }}
                  >
                    {compactEuros(d.grantAmount + d.contractAmount)}
                  </text>
                )}
                {showYear && (
                  <text
                    x={x + barWidth / 2} y={paddingTop + chartHeight + 14}
                    textAnchor="middle" className="fill-foreground-muted"
                    style={{ fontSize: "8px", fontFamily: "var(--font-mono, monospace)" }}
                  >
                    {d.year}
                  </text>
                )}
              </g>
            );
          }

          // Single-series mode
          const barH = maxVal > 0 ? (barValue / maxVal) * chartHeight : 0;
          const gradientId = effectiveMode === "contracts-only" ? "aggContractGradient" : "aggGrantGradient";
          return (
            <g key={d.year}>
              <rect
                x={x} y={yBase - barH} width={barWidth}
                height={Math.max(barH, 1)}
                fill={`url(#${gradientId})`}
                rx={3}
              />
              {showLabel && (
                <text
                  x={x + barWidth / 2} y={yBase - barH - 4}
                  textAnchor="middle" className="fill-foreground-muted"
                  style={{ fontSize: "6px", fontFamily: "var(--font-mono, monospace)" }}
                >
                  {compactEuros(barValue)}
                </text>
              )}
              {showYear && (
                <text
                  x={x + barWidth / 2} y={paddingTop + chartHeight + 14}
                  textAnchor="middle" className="fill-foreground-muted"
                  style={{ fontSize: "8px", fontFamily: "var(--font-mono, monospace)" }}
                >
                  {d.year}
                </text>
              )}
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
