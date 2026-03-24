"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEuros, formatEurosChart, niceYTicks } from "@/lib/utils";

const DONUT_COLORS = [
  "#E8342E", "#2563EB", "#059669", "#D97706", "#7C3AED",
  "#DB2777", "#0891B2", "#65A30D", "#C2410C", "#6366F1",
  "#9CA3AF",
];

interface YearData {
  fiscal_year: number;
  total_executed: string | number;
}

interface TopEntity {
  entity_slug: string;
  entity_name: string;
  total_executed: string | number;
}

interface Props {
  years: YearData[];
  topList: TopEntity[];
  selectedYear: number;
  departments: string[];
  baseParams: string;
}

type View = "evolucio" | "receptors";

export function BudgetCharts({ years, topList, selectedYear, baseParams }: Props) {
  const [view, setView] = useState<View>("receptors");

  // Donut: top 10 + "Altres"
  const DONUT_SHOW = 10;
  const donutMain = topList.slice(0, DONUT_SHOW);
  const donutOthers = topList.slice(DONUT_SHOW);
  const othersTotal = donutOthers.reduce((s, e) => s + Number(e.total_executed), 0);
  const donutSegments = [
    ...donutMain.map((e, i) => ({ label: e.entity_name, value: Number(e.total_executed), color: DONUT_COLORS[i], slug: e.entity_slug })),
    ...(othersTotal > 0 ? [{ label: `Altres (${donutOthers.length})`, value: othersTotal, color: DONUT_COLORS[10], slug: "" }] : []),
  ];
  const donutTotal = donutSegments.reduce((s, seg) => s + seg.value, 0);

  // --- Bar chart SVG (same pattern as AggregateYearlyChart) ---
  const svgWidth = 700;
  const svgHeight = 300;
  const paddingLeft = 60;
  const paddingRight = 15;
  const paddingTop = 15;
  const paddingBottom = 35;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;

  const barValues = years.map(y => Number(y.total_executed));
  const maxVal = Math.max(...barValues, 1);
  const barCount = years.length;
  const barGap = Math.max(4, chartWidth / barCount * 0.2);
  const barWidth = (chartWidth - barGap * (barCount + 1)) / barCount;

  const { ticks: yTicks, niceMax } = niceYTicks(maxVal);
  const yGridLines = yTicks.map((val) => ({
    val,
    y: paddingTop + chartHeight - (niceMax > 0 ? (val / niceMax) * chartHeight : 0),
  }));

  return (
    <div className="glass p-5 sm:p-6">
      {/* Toggle tabs */}
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-base font-heading">
            {view === "evolucio" ? "Evolució anual" : `Principals receptors (${selectedYear})`}
          </h2>
          <p className="text-xs text-foreground-muted mt-0.5">
            {view === "evolucio"
              ? "Import executat per exercici"
              : `${formatEuros(donutTotal)} entre els ${topList.length} principals ens`}
          </p>
        </div>
        <div className="flex gap-1">
          {(["evolucio", "receptors"] as const).map(v => (
            <button
              key={v}
              onClick={() => setView(v)}
              className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                view === v
                  ? "bg-foreground/10 text-foreground font-medium"
                  : "text-foreground-muted hover:bg-foreground/5"
              }`}
            >
              {v === "evolucio" ? "Evolució" : "Receptors"}
            </button>
          ))}
        </div>
      </div>

      {view === "evolucio" ? (
        /* SVG Bar chart — same pattern as AggregateYearlyChart */
        <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-auto" role="img" aria-label="Evolució anual de pressupostos">
          {/* Y axis grid lines + labels */}
          {yGridLines.map(({ val, y }) => (
            <g key={val}>
              <line x1={paddingLeft} y1={y} x2={svgWidth - paddingRight} y2={y} stroke="rgba(0,0,0,0.06)" strokeWidth={1} />
              <text x={paddingLeft - 6} y={y + 4} textAnchor="end" className="fill-foreground-subtle" style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)" }}>
                {formatEurosChart(val)}
              </text>
            </g>
          ))}

          {/* Baseline */}
          <line x1={paddingLeft} y1={paddingTop + chartHeight} x2={svgWidth - paddingRight} y2={paddingTop + chartHeight} stroke="rgba(0,0,0,0.1)" strokeWidth={1} />

          {/* Bars */}
          {years.map((d, i) => {
            const val = Number(d.total_executed);
            const barHeight = niceMax > 0 ? (val / niceMax) * chartHeight : 0;
            const x = paddingLeft + barGap + i * (barWidth + barGap);
            const yBase = paddingTop + chartHeight;
            const isSelected = d.fiscal_year === selectedYear;

            return (
              <Link key={d.fiscal_year} href={`/pressupostos?year=${d.fiscal_year}${baseParams ? `&${baseParams}` : ""}`}>
                <g className="group">
                  <rect
                    x={x} y={yBase - barHeight} width={barWidth} height={Math.max(barHeight, 2)}
                    fill={isSelected ? "#E8342E" : "#E8342E"}
                    opacity={isSelected ? 0.85 : 0.3}
                    rx={2}
                    className="group-hover:opacity-60 transition-opacity"
                  />
                  {/* Value above bar */}
                  <text
                    x={x + barWidth / 2} y={yBase - barHeight - 5}
                    textAnchor="middle" className="fill-foreground-muted"
                    style={{ fontSize: "9px", fontFamily: "var(--font-mono, monospace)" }}
                  >
                    {formatEurosChart(val)}
                  </text>
                  {/* Year label */}
                  <text
                    x={x + barWidth / 2} y={paddingTop + chartHeight + 16}
                    textAnchor="middle"
                    className={isSelected ? "fill-primary" : "fill-foreground-subtle"}
                    style={{ fontSize: "10px", fontWeight: isSelected ? 700 : 400 }}
                  >
                    {d.fiscal_year}
                  </text>
                </g>
              </Link>
            );
          })}
        </svg>
      ) : (
        /* Donut + Legend */
        <div className="flex flex-col sm:flex-row items-start gap-6 min-h-[280px]">
          <div className="flex-shrink-0 self-center">
            <svg viewBox="0 0 200 200" className="w-56 h-56">
              {(() => {
                let cumAngle = 0;
                return donutSegments.map((seg, i) => {
                  const pct = donutTotal > 0 ? seg.value / donutTotal : 0;
                  const angle = pct * 360;
                  const startAngle = cumAngle;
                  cumAngle += angle;
                  const startRad = (startAngle - 90) * (Math.PI / 180);
                  const endRad = (startAngle + angle - 90) * (Math.PI / 180);
                  const r = 88, ir = 58;
                  const x1 = 100 + r * Math.cos(startRad), y1 = 100 + r * Math.sin(startRad);
                  const x2 = 100 + r * Math.cos(endRad), y2 = 100 + r * Math.sin(endRad);
                  const ix1 = 100 + ir * Math.cos(endRad), iy1 = 100 + ir * Math.sin(endRad);
                  const ix2 = 100 + ir * Math.cos(startRad), iy2 = 100 + ir * Math.sin(startRad);
                  const largeArc = angle > 180 ? 1 : 0;
                  const d = `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${ir} ${ir} 0 ${largeArc} 0 ${ix2} ${iy2} Z`;
                  return (
                    <path key={i} d={d} fill={seg.color} opacity={0.85} className="hover:opacity-100 transition-opacity cursor-pointer">
                      <title>{seg.label}: {formatEuros(seg.value)} ({(pct * 100).toFixed(1)}%)</title>
                    </path>
                  );
                });
              })()}
            </svg>
          </div>
          <div className="flex-1 space-y-1.5 min-w-0 self-center">
            {donutSegments.map((seg) => (
              seg.slug ? (
                <Link key={seg.slug} href={`/entitat/${seg.slug}`} className="flex items-center gap-2 text-xs hover:text-primary transition-colors">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: seg.color }} />
                  <span className="text-foreground-muted leading-tight min-w-0 truncate max-w-[260px]">{seg.label}</span>
                  <span className="tabular-nums text-foreground whitespace-nowrap font-medium ml-auto">{formatEuros(seg.value)}</span>
                  <span className="tabular-nums text-foreground-subtle whitespace-nowrap text-[10px] w-10 text-right">{(seg.value / donutTotal * 100).toFixed(1)}%</span>
                </Link>
              ) : (
                <div key="altres" className="flex items-center gap-2 text-xs">
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: seg.color }} />
                  <span className="text-foreground-subtle leading-tight">{seg.label}</span>
                  <span className="tabular-nums text-foreground-subtle whitespace-nowrap ml-auto">{formatEuros(seg.value)}</span>
                  <span className="tabular-nums text-foreground-subtle whitespace-nowrap text-[10px] w-10 text-right">{(seg.value / donutTotal * 100).toFixed(1)}%</span>
                </div>
              )
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
