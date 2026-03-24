"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEuros, formatEurosChart, niceYTicks } from "@/lib/utils";
import { INCOME_GROUPS, FISCAL_DEFICIT } from "./income-constants";
import type { IncomeRow } from "@/lib/budget-income-data";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface Props {
  allData: IncomeRow[];
  selectedYear: number;
  transferTotal: number;
}

type View = "ingressos" | "evolucio";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function groupByIncomeGroup(rows: IncomeRow[]) {
  const groups: Record<string, number> = {};
  for (const r of rows) {
    groups[r.income_group] = (groups[r.income_group] ?? 0) + r.total_collected;
  }
  return INCOME_GROUPS.map(g => ({
    ...g,
    value: groups[g.key] ?? 0,
  }));
}

function groupByYear(allData: IncomeRow[]) {
  const years = new Map<number, Record<string, number>>();
  for (const r of allData) {
    if (!years.has(r.fiscal_year)) years.set(r.fiscal_year, {});
    const y = years.get(r.fiscal_year)!;
    y[r.income_group] = (y[r.income_group] ?? 0) + r.total_collected;
  }
  return [...years.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, groups]) => ({ year, groups, total: Object.values(groups).reduce((s, v) => s + v, 0) }));
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function IncomeSection({ allData, selectedYear, transferTotal }: Props) {
  const [view, setView] = useState<View>("ingressos");
  const [activeSegment, setActiveSegment] = useState<number | null>(null);

  // Data for selected year
  const yearRows = allData.filter(r => r.fiscal_year === selectedYear);
  const segments = groupByIncomeGroup(yearRows);
  const incomeTotal = segments.reduce((s, seg) => s + seg.value, 0);

  // Data for all years (stacked bar)
  const yearlyData = groupByYear(allData);
  const maxYearly = Math.max(...yearlyData.map(y => y.total), 1);

  // Fiscal deficit: per capita (using each year's population) + accumulated
  const deficitYears = Object.keys(FISCAL_DEFICIT).map(Number).sort();
  const deficitPerCapitaByYear = deficitYears.map(y => {
    const d = FISCAL_DEFICIT[y];
    return { year: y, perCapita: Math.round(d.amount / d.population), amount: d.amount, population: d.population };
  });
  const accumulatedTotal = deficitPerCapitaByYear.reduce((s, d) => s + d.amount, 0);
  // Accumulated per capita: sum of each year's per-capita (NOT total/single-year-pop)
  const accumulatedPerCapita = deficitPerCapitaByYear.reduce((s, d) => s + d.perCapita, 0);
  const maxDeficitPerCapita = Math.max(...deficitPerCapitaByYear.map(d => d.perCapita));

  // Ratio
  const transferPct = incomeTotal > 0 ? (transferTotal / incomeTotal * 100) : 0;

  // Stacked bar chart SVG dimensions
  const svgW = 700, svgH = 300;
  const pL = 70, pR = 15, pT = 15, pB = 35;
  const cW = svgW - pL - pR, cH = svgH - pT - pB;
  const barCount = yearlyData.length;
  const barGap = Math.max(3, cW / barCount * 0.15);
  const barWidth = (cW - barGap * (barCount + 1)) / barCount;
  const { ticks: yTicks, niceMax } = niceYTicks(maxYearly);

  return (
    <section className="max-w-7xl mx-auto px-4 mb-6">
      <div className="glass p-5 sm:p-6">
        {/* Header + tabs */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-heading">
              {view === "ingressos" ? `D'on venen els diners (${selectedYear})` : "Evolució del finançament"}
            </h2>
            <p className="text-xs text-foreground-muted mt-0.5">
              {view === "ingressos"
                ? `${formatEuros(incomeTotal)} d'ingressos totals`
                : "Mix d'ingressos per exercici"}
            </p>
          </div>
          <div className="flex gap-1">
            {(["ingressos", "evolucio"] as const).map(v => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
                  view === v
                    ? "bg-foreground/10 text-foreground font-medium"
                    : "text-foreground-muted hover:bg-foreground/5"
                }`}
              >
                {v === "ingressos" ? "Ingressos" : "Evolució"}
              </button>
            ))}
          </div>
        </div>

        {view === "ingressos" ? (
          /* ---- DONUT CHART ---- */
          <div className="flex flex-col sm:flex-row items-start gap-6">
            {/* Donut */}
            <div className="relative flex-shrink-0 self-center">
              <svg viewBox="0 0 260 260" className="w-56 h-56 sm:w-72 sm:h-72">
                {(() => {
                  let cumAngle = 0;
                  return segments.map((seg, i) => {
                    const pct = incomeTotal > 0 ? seg.value / incomeTotal : 0;
                    const angle = pct * 360;
                    const startAngle = cumAngle;
                    cumAngle += angle;
                    if (angle < 0.3 && seg.value === 0) return null;
                    const startRad = (startAngle - 90) * (Math.PI / 180);
                    const endRad = (startAngle + angle - 90) * (Math.PI / 180);
                    const isActive = activeSegment === i;
                    const r = isActive ? 120 : 116, ir = 72;
                    const cx = 130, cy = 130;
                    const x1 = cx + r * Math.cos(startRad), y1 = cy + r * Math.sin(startRad);
                    const x2 = cx + r * Math.cos(endRad), y2 = cy + r * Math.sin(endRad);
                    const ix1 = cx + ir * Math.cos(endRad), iy1 = cy + ir * Math.sin(endRad);
                    const ix2 = cx + ir * Math.cos(startRad), iy2 = cy + ir * Math.sin(startRad);
                    const largeArc = angle > 180 ? 1 : 0;
                    const d = `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${ir} ${ir} 0 ${largeArc} 0 ${ix2} ${iy2} Z`;
                    return (
                      <path
                        key={seg.key} d={d} fill={seg.color}
                        opacity={activeSegment === null ? 0.85 : isActive ? 1 : 0.35}
                        className="transition-all duration-200 cursor-pointer"
                        onMouseEnter={() => setActiveSegment(i)}
                        onMouseLeave={() => setActiveSegment(null)}
                        onClick={() => setActiveSegment(activeSegment === i ? null : i)}
                      />
                    );
                  });
                })()}
                {/* Center: active segment info or total */}
                {activeSegment !== null ? (() => {
                  const seg = segments[activeSegment];
                  const pct = incomeTotal > 0 ? (seg.value / incomeTotal * 100).toFixed(1) : "0";
                  return (
                    <>
                      <text x="130" y="122" textAnchor="middle" className="fill-foreground" style={{ fontSize: "17px", fontWeight: 700 }}>
                        {formatEuros(seg.value)}
                      </text>
                      <text x="130" y="144" textAnchor="middle" className="fill-foreground-muted" style={{ fontSize: "13px" }}>
                        {pct}%
                      </text>
                    </>
                  );
                })() : (
                  <text x="130" y="135" textAnchor="middle" className="fill-foreground-subtle" style={{ fontSize: "10px" }}>
                    Toca per detall
                  </text>
                )}
              </svg>
            </div>

            {/* Legend + ratio + deficit */}
            <div className="flex-1 min-w-0 space-y-4 self-center">
              {/* Legend */}
              <div className="space-y-2">
                {segments.map((seg, i) => (
                  <div
                    key={seg.key}
                    className={`flex items-start gap-2 text-xs cursor-pointer transition-colors ${
                      activeSegment === i ? "text-foreground" : "text-foreground-muted hover:text-foreground"
                    }`}
                    onMouseEnter={() => setActiveSegment(i)}
                    onMouseLeave={() => setActiveSegment(null)}
                  >
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-0.5" style={{ backgroundColor: seg.color }} />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium">{seg.label}</div>
                      <div className="text-[10px] text-foreground-subtle">{seg.description}</div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Budget ratio */}
              {incomeTotal > 0 && (
                <div className="glass-subtle p-3 rounded">
                  <div className="text-sm font-heading">De cada 100 € d&apos;ingressos</div>
                  <div className="text-xs text-foreground-muted mt-0.5">
                    <span className="text-primary font-semibold">{transferPct.toFixed(0)} €</span> van a transferències a ens públics
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ---- STACKED BAR CHART ---- */
          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto" role="img" aria-label="Evolució ingressos per any">
            {/* Y axis */}
            {yTicks.map(val => {
              const y = pT + cH - (niceMax > 0 ? (val / niceMax) * cH : 0);
              return (
                <g key={val}>
                  <line x1={pL} y1={y} x2={svgW - pR} y2={y} stroke="rgba(0,0,0,0.06)" strokeWidth={1} />
                  <text x={pL - 6} y={y + 4} textAnchor="end" className="fill-foreground-subtle" style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)" }}>
                    {formatEurosChart(val)}
                  </text>
                </g>
              );
            })}
            <line x1={pL} y1={pT + cH} x2={svgW - pR} y2={pT + cH} stroke="rgba(0,0,0,0.1)" strokeWidth={1} />

            {/* Stacked bars */}
            {yearlyData.map((yd, i) => {
              const x = pL + barGap + i * (barWidth + barGap);
              const yBase = pT + cH;
              const isSelected = yd.year === selectedYear;
              let cumH = 0;

              return (
                <Link key={yd.year} href={`/pressupostos?year=${yd.year}`}>
                  <g className="group">
                    {INCOME_GROUPS.map(g => {
                      const val = yd.groups[g.key] ?? 0;
                      const h = niceMax > 0 ? (val / niceMax) * cH : 0;
                      const segY = yBase - cumH - h;
                      cumH += h;
                      return (
                        <rect
                          key={g.key}
                          x={x} y={segY} width={barWidth} height={Math.max(h, 0)}
                          fill={g.color}
                          opacity={isSelected ? 0.85 : 0.35}
                          className="group-hover:opacity-60 transition-opacity"
                        />
                      );
                    })}
                    {/* Total label above bar */}
                    <text
                      x={x + barWidth / 2} y={yBase - cumH - 5}
                      textAnchor="middle" className="fill-foreground-muted"
                      style={{ fontSize: "8px", fontFamily: "var(--font-mono, monospace)" }}
                    >
                      {formatEurosChart(yd.total)}
                    </text>
                    {/* Year label */}
                    <text
                      x={x + barWidth / 2} y={pT + cH + 16}
                      textAnchor="middle"
                      className={isSelected ? "fill-primary" : "fill-foreground-subtle"}
                      style={{ fontSize: "10px", fontWeight: isSelected ? 700 : 400 }}
                    >
                      {yd.year}
                    </text>
                  </g>
                </Link>
              );
            })}
          </svg>
        )}

        {/* Stacked bar legend (only in evolucio view) */}
        {view === "evolucio" && (
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 mt-3">
            {INCOME_GROUPS.map(g => (
              <div key={g.key} className="flex items-center gap-1.5 text-[10px] text-foreground-muted">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: g.color }} />
                {g.label}
              </div>
            ))}
          </div>
        )}

        {/* Footnote */}
        <p className="text-[9px] text-foreground-subtle mt-4">
          Font: <a href="https://analisi.transparenciacatalunya.cat/Economia/Execuci-mensual-del-pressupost-de-la-Generalitat-d/42am-vra2" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Portal de dades obertes de Catalunya</a> — Execució pressupostària (ingressos), tancament desembre.
          Impostos propis: capítols 1-3 (cessió IRPF 50%, IVA 50%, taxes). Transferències Estat: capítols 4, 7. Deute: capítols 8, 9.
        </p>
      </div>

      {/* ---- FISCAL DEFICIT: PER CAPITA + ACCUMULATED ---- */}
      {deficitYears.length > 0 && (
        <div className="glass p-5 sm:p-6 mt-4">
          <h2 className="text-base font-heading mb-1">Dèficit fiscal per persona</h2>
          <p className="text-xs text-foreground-muted mb-6">
            Diferència entre el que els residents de Catalunya aporten en impostos i el que reben en despesa pública de l&apos;Estat.
          </p>

          <div className="flex flex-col sm:flex-row gap-6 sm:gap-10 items-start">
            {/* Big per-capita number */}
            <div className="flex-shrink-0">
              <div className="text-5xl sm:text-6xl font-heading text-primary tabular-nums leading-none">
                {Math.round(accumulatedPerCapita).toLocaleString("ca-ES")} €
              </div>
              <div className="text-sm text-foreground-muted mt-2">
                per cada resident de Catalunya
              </div>
              <div className="text-xs text-foreground-subtle mt-0.5">
                acumulat en {deficitYears.length} anys amb dades oficials ({deficitYears[0]}&ndash;{deficitYears[deficitYears.length - 1]})
              </div>
            </div>

            {/* Year-by-year mini bars */}
            <div className="flex-1 min-w-0">
              <div className="space-y-1.5">
                {deficitPerCapitaByYear.map(({ year, perCapita: pc }) => {
                  const pct = maxDeficitPerCapita > 0 ? (pc / maxDeficitPerCapita) * 100 : 0;
                  return (
                    <div key={year} className="flex items-center gap-2">
                      <span className="text-[10px] tabular-nums text-foreground-subtle w-8 text-right">{year}</span>
                      <div className="flex-1 h-4 rounded-sm overflow-hidden bg-black/[0.03]">
                        <div
                          className="h-full rounded-sm bg-primary/60 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] tabular-nums text-foreground-muted w-12 text-right">
                        {pc.toLocaleString("ca-ES")} €
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="text-[10px] text-foreground-subtle mt-2">Per càpita anual (€/persona)</p>
            </div>
          </div>

          {/* Accumulated total */}
          <div className="mt-6 pt-4 border-t border-black/5">
            <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
              <div>
                <span className="text-2xl font-heading text-foreground tabular-nums">{formatEuros(accumulatedTotal)}</span>
                <span className="text-xs text-foreground-muted ml-2">dèficit acumulat</span>
              </div>
              <div className="text-xs text-foreground-subtle">
                = {(accumulatedTotal / 43_000_000_000).toFixed(1)}× el pressupost anual de la Generalitat
              </div>
            </div>
          </div>

          <p className="text-[9px] text-foreground-subtle mt-4">
            Font: Departament d&apos;Economia i Finances, Generalitat de Catalunya. Metodologia: flux monetari.
            Anys sense dades publicades (2015-2018) no s&apos;inclouen al càlcul.
            Per càpita calculat amb la població de cada any (Idescat).
          </p>
        </div>
      )}
    </section>
  );
}
