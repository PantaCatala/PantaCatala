"use client";

import { useState } from "react";
import { formatEuros } from "@/lib/utils";

interface DeptSlice {
  name: string;
  amount: number;
  per100: number;
  color: string;
}

interface PartySlice {
  party: string;
  amount: number;
  pct: number;
  color: string;
}

interface Props {
  deptSlices: DeptSlice[];
  grandTotal: number;
  selectedYear: number;
  yearEntityCount: number;
  yearExecuted: number;
  yoyChange: number | null;
  partySlices?: PartySlice[];
}

export function BudgetHero({
  deptSlices, grandTotal, selectedYear, yearEntityCount, yearExecuted, yoyChange, partySlices,
}: Props) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (deptSlices.length === 0) return null;

  return (
    <div className="space-y-4">
      <h2 className="text-lg sm:text-xl font-heading">
        De cada 100 € del pressupost
      </h2>

      {/* Desktop: horizontal stacked bar with gaps */}
      <div className="hidden sm:block">
        <div className="flex h-14 gap-[2px]" role="img" aria-label="Distribució del pressupost per departament">
          {deptSlices.map((s, i) => (
            <div
              key={s.name}
              className="relative flex items-center justify-center cursor-pointer transition-[opacity,transform] duration-200 rounded-md"
              style={{
                width: `${s.per100}%`,
                backgroundColor: s.color,
                opacity: hoveredIdx === null ? 1 : hoveredIdx === i ? 1 : 0.3,
                minWidth: s.per100 >= 2 ? undefined : "4px",
                transform: hoveredIdx === i ? "scaleY(1.1)" : "scaleY(1)",
                transformOrigin: "center",
              }}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {s.per100 >= 7 && (
                <span className="text-white text-xs font-bold truncate px-1.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
                  {s.per100} €
                </span>
              )}
            </div>
          ))}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-3">
          {deptSlices.map((s, i) => (
            <div
              key={s.name}
              className={`flex items-center gap-1.5 text-[13px] cursor-pointer transition-all duration-150 ${
                hoveredIdx === i ? "text-foreground font-semibold" : hoveredIdx !== null ? "text-foreground-subtle" : "text-foreground-muted"
              }`}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <span className="w-3 h-3 rounded-[3px] flex-shrink-0" style={{ backgroundColor: s.color }} />
              <span className="tabular-nums font-semibold" style={{ color: hoveredIdx === i ? s.color : undefined }}>
                {s.per100} €
              </span>
              <span>{s.name}</span>
              {hoveredIdx === i && (
                <span className="text-[11px] text-foreground-subtle ml-0.5">({formatEuros(s.amount)})</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Mobile: vertical colored bars */}
      <div className="sm:hidden space-y-1">
        {deptSlices.map((s) => (
          <div key={s.name} className="flex items-center gap-2">
            <span className="w-10 text-right text-sm font-heading tabular-nums font-bold" style={{ color: s.color }}>
              {s.per100} €
            </span>
            <div className="flex-1 h-6 rounded overflow-hidden bg-black/[0.04]">
              <div className="h-full rounded" style={{ width: `${Math.max(s.per100, 2)}%`, backgroundColor: s.color }} />
            </div>
            <span className="text-[12px] text-foreground-muted min-w-0 truncate max-w-[10rem]">{s.name}</span>
          </div>
        ))}
      </div>

      {/* Party attribution bar */}
      {partySlices && partySlices.length > 0 && (
        <div className="pt-1">
          <p className="text-[10px] uppercase tracking-[0.08em] text-foreground-muted mb-2">Per coalició de govern</p>
          <div className="flex h-4 gap-[2px] rounded overflow-hidden" role="img" aria-label="Distribució del pressupost per coalició de govern">
            {partySlices.map(s => (
              <div
                key={s.party}
                className="h-full"
                style={{ width: `${s.pct}%`, backgroundColor: s.color, minWidth: s.pct >= 1 ? undefined : "2px" }}
                title={`${s.party}: ${s.pct.toFixed(1)}%`}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
            {partySlices.map(s => (
              <div key={s.party} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                <span className="text-[11px] text-foreground-muted">{s.party}</span>
                <span className="text-[11px] text-foreground-subtle tabular-nums">{s.pct.toFixed(0)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Key stats */}
      <div className="flex flex-wrap gap-x-8 gap-y-2 pt-1">
        <div>
          <span className="text-xl sm:text-2xl font-heading text-primary tabular-nums">{formatEuros(grandTotal)}</span>
          <span className="text-foreground-subtle ml-1.5 text-xs">pressupost executat {selectedYear}</span>
        </div>
        {yearEntityCount > 0 && (
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg font-heading tabular-nums">{yearEntityCount.toLocaleString("ca-ES")}</span>
            <span className="text-xs text-foreground-subtle">ens receptors</span>
          </div>
        )}
        {yoyChange !== null && (
          <div className="flex items-baseline gap-1.5">
            <span className={`text-lg font-heading tabular-nums ${yoyChange > 0 ? "text-emerald-600" : yoyChange < 0 ? "text-primary" : "text-foreground-muted"}`}>
              {yoyChange > 0 ? "+" : ""}{yoyChange.toFixed(1)}%
            </span>
            <span className="text-xs text-foreground-subtle">vs any anterior</span>
          </div>
        )}
      </div>
    </div>
  );
}
