"use client";

import { useState } from "react";
import { formatEuros } from "@/lib/utils";
import { DeptSparkline } from "./DeptSparkline";
import type { DeptEfficiencyScore } from "@/lib/efficiency-scores";
import { scoreColor } from "@/lib/budget-utils";

interface DeptData {
  name: string;
  total: number;
  pct: number;
  color: string;
  sparklineValues: number[];
  chapters: { name: string; total: number }[];
  efficiencyScore?: DeptEfficiencyScore;
}

interface Props {
  departments: DeptData[];
  grandTotal: number;
  selectedYear: number;
}

// scoreColor imported from @/lib/budget-utils

function scoreLabel(score: number): string {
  if (score < 25) return "Eficient";
  if (score < 50) return "Proporcional";
  if (score < 75) return "Ineficient";
  return "Alerta";
}

export function MobileBudgetAccordion({ departments, grandTotal, selectedYear }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="space-y-1.5" data-testid="mobile-budget-accordion">
      {departments.map((dept) => {
        const isExpanded = expanded === dept.name;
        const eff = dept.efficiencyScore;

        return (
          <button
            key={dept.name}
            className="w-full text-left"
            onClick={() => setExpanded(isExpanded ? null : dept.name)}
          >
            <div className={`flex items-center gap-2 px-3 py-3 rounded-lg transition-colors ${isExpanded ? "bg-foreground/[0.03]" : "hover:bg-foreground/[0.02]"}`}>
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: dept.color }} />
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium truncate">{dept.name}</span>
                  <span className="text-sm tabular-nums text-foreground-muted flex-shrink-0">
                    {formatEuros(dept.total)}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <div className="flex-1 h-1.5 bg-foreground/5 rounded-full overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${dept.pct}%`, backgroundColor: dept.color, opacity: 0.65 }} />
                  </div>
                  <span className="text-[10px] tabular-nums text-foreground-subtle w-7 text-right">{dept.pct}%</span>
                </div>
              </div>
              {dept.sparklineValues.length >= 2 && (
                <DeptSparkline values={dept.sparklineValues} color={dept.color} width={48} height={18} />
              )}
              {eff && (
                <span className="text-[9px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0" style={{ backgroundColor: `${scoreColor(eff.score)}15`, color: scoreColor(eff.score) }}>
                  {eff.score}
                </span>
              )}
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className={`text-foreground-subtle flex-shrink-0 transition-transform duration-150 ${isExpanded ? "rotate-180" : ""}`}>
                <path d="M3.5 5.25L7 8.75l3.5-3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>

            {isExpanded && (
              <div className="px-3 pb-3 space-y-3" onClick={(e) => e.stopPropagation()}>
                {dept.chapters.length > 0 && (
                  <div className="space-y-1 mt-1">
                    <div className="text-[10px] text-foreground-subtle uppercase tracking-wider">Per capítol</div>
                    {dept.chapters.sort((a, b) => b.total - a.total).map(ch => (
                      <div key={ch.name} className="flex items-center justify-between text-xs">
                        <span className="text-foreground-muted truncate">{ch.name}</span>
                        <span className="tabular-nums text-foreground-subtle ml-2 flex-shrink-0">
                          {formatEuros(ch.total)} ({dept.total > 0 ? Math.round(ch.total / dept.total * 100) : 0}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {eff && (
                  <div className="pt-2 border-t border-foreground/5">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] text-foreground-subtle uppercase tracking-wider">Eficiència</span>
                      <span className="text-[9px] px-1.5 py-0.5 rounded-full font-medium" style={{ backgroundColor: `${scoreColor(eff.score)}15`, color: scoreColor(eff.score) }}>
                        {scoreLabel(eff.score)} ({eff.score}/100)
                      </span>
                    </div>
                    <p className="text-[11px] text-foreground-muted italic">{eff.summary}</p>
                  </div>
                )}
              </div>
            )}
          </button>
        );
      })}
      <p className="text-[10px] text-foreground-subtle mt-2 px-3">
        * Ens Locals: participació dels ajuntaments i diputacions en els tributs de l&apos;Estat.
      </p>
    </div>
  );
}
