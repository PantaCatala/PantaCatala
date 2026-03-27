"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEuros } from "@/lib/utils";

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
  yearTotal?: number;
  entityCount?: number;
}

type View = "evolucio" | "receptors";

function fmtBillions(n: number): string {
  const m = n / 1e6;
  if (m >= 1000) return `${Math.round(m / 1000).toLocaleString("ca-ES")}K M`;
  if (m >= 1) return `${Math.round(m).toLocaleString("ca-ES")} M`;
  return `${m.toFixed(1).replace(".", ",")} M`;
}

export function BudgetCharts({ years, topList, selectedYear, baseParams, yearTotal, entityCount }: Props) {
  const [view, setView] = useState<View>("receptors");
  const [hoveredSegment, setHoveredSegment] = useState<number | null>(null);

  // Donut: top 10 + "Altres" (calculated from year total)
  const topSum = topList.reduce((s, e) => s + Number(e.total_executed), 0);
  const othersTotal = yearTotal ? yearTotal - topSum : 0;
  const othersCount = entityCount ? entityCount - topList.length : 0;
  const donutSegments = [
    ...topList.map((e, i) => ({ label: e.entity_name, value: Number(e.total_executed), color: DONUT_COLORS[i], slug: e.entity_slug })),
    ...(othersTotal > 0 ? [{ label: `Altres (${othersCount})`, value: othersTotal, color: DONUT_COLORS[10], slug: "" }] : []),
  ];
  const donutTotal = donutSegments.reduce((s, seg) => s + seg.value, 0);

  // --- Bar chart ---
  const svgWidth = 700;
  const svgHeight = 320;
  const paddingLeft = 55;
  const paddingRight = 15;
  const paddingTop = 25;
  const paddingBottom = 35;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;

  const barValues = years.map(y => Number(y.total_executed));
  const maxVal = Math.max(...barValues, 1);
  const barCount = years.length;
  const barGap = Math.max(6, chartWidth / barCount * 0.2);
  const barWidth = (chartWidth - barGap * (barCount + 1)) / barCount;

  // Y axis: nice ticks in M EUR
  const maxM = maxVal / 1e6;
  const step = maxM > 15000 ? 5000 : maxM > 5000 ? 2000 : maxM > 2000 ? 1000 : 500;
  const niceMax = Math.ceil(maxM / step) * step;
  const yTicksM: number[] = [];
  for (let t = 0; t <= niceMax; t += step) yTicksM.push(t);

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
              : `${formatEuros(donutTotal)} entre ${entityCount ?? topList.length} ens receptors`}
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
        /* SVG Bar chart */
        <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} className="w-full h-auto" role="img" aria-label="Evolució anual de pressupostos">
          {/* Y axis grid + labels */}
          {yTicksM.map((mVal) => {
            const y = paddingTop + chartHeight - (niceMax > 0 ? (mVal / niceMax) * chartHeight : 0);
            return (
              <g key={mVal}>
                <line x1={paddingLeft} y1={y} x2={svgWidth - paddingRight} y2={y} stroke="rgba(0,0,0,0.06)" strokeWidth={1} />
                <text x={paddingLeft - 6} y={y + 4} textAnchor="end" className="fill-foreground-subtle" style={{ fontSize: "9px", fontFamily: "var(--font-mono, monospace)" }}>
                  {mVal >= 1000 ? `${(mVal / 1000).toFixed(0)}K M €` : `${mVal} M €`}
                </text>
              </g>
            );
          })}

          <line x1={paddingLeft} y1={paddingTop + chartHeight} x2={svgWidth - paddingRight} y2={paddingTop + chartHeight} stroke="rgba(0,0,0,0.1)" strokeWidth={1} />

          {/* Bars */}
          {years.map((d, i) => {
            const val = Number(d.total_executed);
            const valM = val / 1e6;
            const barHeight = niceMax > 0 ? (valM / niceMax) * chartHeight : 0;
            const x = paddingLeft + barGap + i * (barWidth + barGap);
            const yBase = paddingTop + chartHeight;
            const isSelected = d.fiscal_year === selectedYear;

            return (
              <Link key={d.fiscal_year} href={`/pressupostos?year=${d.fiscal_year}${baseParams ? `&${baseParams}` : ""}`}>
                <g className="group">
                  <rect
                    x={x} y={yBase - barHeight} width={barWidth} height={Math.max(barHeight, 2)}
                    fill="#E8342E" opacity={isSelected ? 0.85 : 0.3} rx={2}
                    className="group-hover:opacity-60 transition-opacity"
                  />
                  <text x={x + barWidth / 2} y={yBase - barHeight - 5} textAnchor="middle" className="fill-foreground-muted" style={{ fontSize: "9px", fontFamily: "var(--font-mono, monospace)" }}>
                    {fmtBillions(val)} €
                  </text>
                  <text x={x + barWidth / 2} y={paddingTop + chartHeight + 18} textAnchor="middle" className={isSelected ? "fill-primary" : "fill-foreground-subtle"} style={{ fontSize: "10px", fontWeight: isSelected ? 700 : 400 }}>
                    {d.fiscal_year}
                  </text>
                </g>
              </Link>
            );
          })}
        </svg>
      ) : (
        /* Donut: BIG centered, legend below, data on hover */
        <div className="flex flex-col items-center">
          <div className="relative">
            <svg viewBox="0 0 300 300" className="w-80 h-80 sm:w-96 sm:h-96">
              {(() => {
                let cumAngle = 0;
                return donutSegments.map((seg, i) => {
                  const pct = donutTotal > 0 ? seg.value / donutTotal : 0;
                  const angle = pct * 360;
                  const startAngle = cumAngle;
                  cumAngle += angle;
                  const startRad = (startAngle - 90) * (Math.PI / 180);
                  const endRad = (startAngle + angle - 90) * (Math.PI / 180);
                  const r = 130, ir = 82;
                  const isHovered = hoveredSegment === i;
                  const eR = isHovered ? r + 5 : r;
                  const cx = 150, cy = 150;
                  const x1 = cx + eR * Math.cos(startRad), y1 = cy + eR * Math.sin(startRad);
                  const x2 = cx + eR * Math.cos(endRad), y2 = cy + eR * Math.sin(endRad);
                  const ix1 = cx + ir * Math.cos(endRad), iy1 = cy + ir * Math.sin(endRad);
                  const ix2 = cx + ir * Math.cos(startRad), iy2 = cy + ir * Math.sin(startRad);
                  const largeArc = angle > 180 ? 1 : 0;
                  const d = `M ${x1} ${y1} A ${eR} ${eR} 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${ir} ${ir} 0 ${largeArc} 0 ${ix2} ${iy2} Z`;
                  return (
                    <path
                      key={i} d={d} fill={seg.color}
                      opacity={hoveredSegment !== null && hoveredSegment !== i ? 0.25 : 0.85}
                      className="transition-all duration-150 cursor-pointer"
                      onMouseEnter={() => setHoveredSegment(i)}
                      onMouseLeave={() => setHoveredSegment(null)}
                      onClick={() => setHoveredSegment(hoveredSegment === i ? null : i)}
                    />
                  );
                });
              })()}
            </svg>
            {/* Center: hovered data or total */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              {hoveredSegment !== null ? (
                <>
                  <span className="text-xl font-heading tabular-nums font-semibold text-foreground">
                    {formatEuros(donutSegments[hoveredSegment].value)}
                  </span>
                  <span className="text-sm text-foreground-muted tabular-nums">
                    {(donutSegments[hoveredSegment].value / donutTotal * 100).toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-foreground-subtle mt-1 max-w-[140px] text-center leading-tight">
                    {donutSegments[hoveredSegment].label}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-xl font-heading tabular-nums font-semibold text-foreground">
                    {formatEuros(donutTotal)}
                  </span>
                  <span className="text-[10px] text-foreground-subtle">
                    Total {selectedYear}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Legend: below, compact, only color + name */}
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1.5 mt-5 max-w-2xl">
            {donutSegments.map((seg, i) => (
              seg.slug ? (
                <Link
                  key={seg.slug}
                  href={`/entitat/${seg.slug}`}
                  className={`flex items-center gap-1.5 text-[11px] transition-colors ${
                    hoveredSegment === i ? "text-foreground font-medium" : "text-foreground-muted hover:text-foreground"
                  }`}
                  onMouseEnter={() => setHoveredSegment(i)}
                  onMouseLeave={() => setHoveredSegment(null)}
                >
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: seg.color }} />
                  <span>{seg.label}</span>
                </Link>
              ) : (
                <span
                  key="altres"
                  className={`flex items-center gap-1.5 text-[11px] ${
                    hoveredSegment === i ? "text-foreground font-medium" : "text-foreground-subtle"
                  }`}
                  onMouseEnter={() => setHoveredSegment(i)}
                  onMouseLeave={() => setHoveredSegment(null)}
                >
                  <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: seg.color }} />
                  <span>{seg.label}</span>
                </span>
              )
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
