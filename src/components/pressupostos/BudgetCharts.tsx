"use client";

import { useState } from "react";
import Link from "next/link";
import { formatEuros } from "@/lib/utils";

const DONUT_COLORS = [
  "#E8342E", "#2563EB", "#059669", "#D97706", "#7C3AED",
  "#DB2777", "#0891B2", "#65A30D", "#C2410C", "#6366F1",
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

function fmtM(n: number): string {
  return Math.round(n / 1e6).toLocaleString("ca-ES");
}

export function BudgetCharts({ years, topList, selectedYear, departments, baseParams }: Props) {
  const [view, setView] = useState<View>("receptors");
  const [deptFilter, setDeptFilter] = useState<string>("");

  // Filter top list by department if selected
  const filteredTop = deptFilter
    ? topList.filter(() => true) // TODO: needs department per entity in topList
    : topList;

  // Donut: top 5 + "Altres"
  const DONUT_SHOW = 5;
  const donutMain = filteredTop.slice(0, DONUT_SHOW);
  const donutOthers = filteredTop.slice(DONUT_SHOW);
  const othersTotal = donutOthers.reduce((s, e) => s + Number(e.total_executed), 0);
  const donutSegments = [
    ...donutMain.map((e, i) => ({ label: e.entity_name, value: Number(e.total_executed), color: DONUT_COLORS[i], slug: e.entity_slug })),
    ...(othersTotal > 0 ? [{ label: `Altres (${donutOthers.length})`, value: othersTotal, color: "#9CA3AF", slug: "" }] : []),
  ];
  const donutTotal = donutSegments.reduce((s, seg) => s + seg.value, 0);

  // Bar chart
  const maxYearly = Math.max(...years.map(y => Number(y.total_executed)), 1);
  const maxM = Math.round(maxYearly / 1e6);
  const yTicks = [0, Math.round(maxM * 0.5), maxM];

  return (
    <div className="glass p-5">
      {/* Toggle tabs */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-heading">
            {view === "evolucio" ? "Evolució anual" : `Principals receptors (${selectedYear})`}
          </h2>
          <p className="text-xs text-foreground-muted mt-0.5">
            {view === "evolucio"
              ? "Import executat per exercici (M EUR)"
              : `${formatEuros(donutTotal)} entre els ${filteredTop.length} principals ens`}
          </p>
        </div>
        <div className="flex gap-1">
          <button
            onClick={() => setView("evolucio")}
            className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
              view === "evolucio"
                ? "bg-foreground/10 text-foreground font-medium"
                : "text-foreground-muted hover:bg-foreground/5"
            }`}
          >
            Evolució
          </button>
          <button
            onClick={() => setView("receptors")}
            className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
              view === "receptors"
                ? "bg-foreground/10 text-foreground font-medium"
                : "text-foreground-muted hover:bg-foreground/5"
            }`}
          >
            Receptors
          </button>
        </div>
      </div>

      {/* Department filter (only for receptors view) */}
      {view === "receptors" && departments.length > 1 && (
        <div className="flex flex-wrap gap-1 mb-4">
          <button
            onClick={() => setDeptFilter("")}
            className={`px-2 py-0.5 text-[10px] rounded transition-colors ${
              !deptFilter ? "bg-primary/10 text-primary font-medium" : "text-foreground-muted hover:bg-foreground/5"
            }`}
          >
            Tots
          </button>
          {departments.slice(0, 8).map((dept) => (
            <button
              key={dept}
              onClick={() => setDeptFilter(deptFilter === dept ? "" : dept)}
              className={`px-2 py-0.5 text-[10px] rounded transition-colors ${
                deptFilter === dept ? "bg-primary/10 text-primary font-medium" : "text-foreground-muted hover:bg-foreground/5"
              }`}
            >
              {dept.length > 25 ? dept.slice(0, 25) + "…" : dept}
            </button>
          ))}
        </div>
      )}

      {view === "evolucio" ? (
        /* Bar chart */
        <div className="flex">
          {/* Y axis */}
          <div className="flex flex-col justify-between text-[9px] tabular-nums text-foreground-subtle pr-2" style={{ height: "180px" }}>
            {[...yTicks].reverse().map((t) => (
              <span key={t}>{t > 0 ? `${fmtM(t * 1e6)} M` : "0"}</span>
            ))}
          </div>
          {/* Bars */}
          <div className="flex items-end gap-1 flex-1" style={{ height: "180px" }}>
            {years.map((d) => {
              const val = Number(d.total_executed);
              const pct = (val / maxYearly) * 100;
              const barH = Math.max(Math.round(pct * 1.7), 3);
              const isSelected = d.fiscal_year === selectedYear;
              return (
                <Link
                  key={d.fiscal_year}
                  href={`/pressupostos?year=${d.fiscal_year}${baseParams ? `&${baseParams}` : ""}`}
                  className="flex-1 flex flex-col items-center justify-end group"
                  style={{ height: "100%" }}
                >
                  <span className="text-[8px] tabular-nums text-foreground-muted mb-0.5">
                    {fmtM(val)} M
                  </span>
                  <div
                    className={`w-full max-w-[32px] rounded-t transition-colors ${
                      isSelected ? "bg-primary" : "bg-primary/30 group-hover:bg-primary/60"
                    }`}
                    style={{ height: `${barH}px` }}
                  />
                  <span className={`text-[9px] tabular-nums mt-1 ${isSelected ? "text-primary font-semibold" : "text-foreground-muted"}`}>
                    {d.fiscal_year}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      ) : (
        /* Donut + Legend */
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="flex-shrink-0">
            <svg viewBox="0 0 200 200" className="w-52 h-52">
              {(() => {
                let cumAngle = 0;
                return donutSegments.map((seg, i) => {
                  const pct = donutTotal > 0 ? seg.value / donutTotal : 0;
                  const angle = pct * 360;
                  const startAngle = cumAngle;
                  cumAngle += angle;
                  const startRad = (startAngle - 90) * (Math.PI / 180);
                  const endRad = (startAngle + angle - 90) * (Math.PI / 180);
                  const r = 85;
                  const ir = 55;
                  const x1 = 100 + r * Math.cos(startRad);
                  const y1 = 100 + r * Math.sin(startRad);
                  const x2 = 100 + r * Math.cos(endRad);
                  const y2 = 100 + r * Math.sin(endRad);
                  const ix1 = 100 + ir * Math.cos(endRad);
                  const iy1 = 100 + ir * Math.sin(endRad);
                  const ix2 = 100 + ir * Math.cos(startRad);
                  const iy2 = 100 + ir * Math.sin(startRad);
                  const largeArc = angle > 180 ? 1 : 0;
                  const d = `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${ir} ${ir} 0 ${largeArc} 0 ${ix2} ${iy2} Z`;
                  return (
                    <path
                      key={i}
                      d={d}
                      fill={seg.color}
                      opacity={0.85}
                      className="hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <title>{seg.label}: {formatEuros(seg.value)} ({(pct * 100).toFixed(1)}%)</title>
                    </path>
                  );
                });
              })()}
            </svg>
          </div>
          <div className="flex-1 space-y-2 min-w-0">
            {donutSegments.map((seg, i) => (
              seg.slug ? (
                <Link
                  key={seg.slug}
                  href={`/entitat/${seg.slug}`}
                  className="flex items-start gap-2 text-xs hover:text-primary transition-colors"
                >
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-0.5" style={{ backgroundColor: seg.color }} />
                  <span className="flex-1 text-foreground-muted leading-tight">{seg.label}</span>
                  <span className="tabular-nums text-foreground whitespace-nowrap font-medium">{formatEuros(seg.value)}</span>
                  <span className="tabular-nums text-foreground-subtle whitespace-nowrap text-[10px]">{(seg.value / donutTotal * 100).toFixed(1)}%</span>
                </Link>
              ) : (
                <div key="altres" className="flex items-start gap-2 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-0.5" style={{ backgroundColor: seg.color }} />
                  <span className="flex-1 text-foreground-subtle leading-tight">{seg.label}</span>
                  <span className="tabular-nums text-foreground-subtle whitespace-nowrap">{formatEuros(seg.value)}</span>
                  <span className="tabular-nums text-foreground-subtle whitespace-nowrap text-[10px]">{(seg.value / donutTotal * 100).toFixed(1)}%</span>
                </div>
              )
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
