"use client";

import { useState } from "react";
import { formatEuros } from "@/lib/utils";
import type { DeptEfficiencyScore } from "@/lib/pressupostos-data";

interface Props {
  scores: DeptEfficiencyScore[];
}

function scoreColor(score: number): string {
  if (score < 25) return "#059669"; // green — efficient
  if (score < 50) return "#D97706"; // amber — proportional
  if (score < 75) return "#E8342E"; // red — inefficient
  return "#991B1B"; // dark red — alert
}

function scoreLabel(score: number): string {
  if (score < 25) return "Eficient";
  if (score < 50) return "Proporcional";
  if (score < 75) return "Ineficient";
  return "Alerta";
}

function fmtPct(n: number): string {
  const sign = n >= 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

export function EfficiencyScores({ scores }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (scores.length === 0) return null;

  return (
    <div className="space-y-3" data-testid="efficiency-scores">
      <div className="flex items-baseline gap-3 mb-1">
        <h2 className="text-base font-heading">Índex d&apos;Eficiència</h2>
        <span className="text-[10px] text-foreground-subtle">
          Score ALT = cost creix més que servei (0-100)
        </span>
      </div>

      {scores.map((s) => {
        const color = scoreColor(s.score);
        const isExpanded = expanded === s.department;
        const costPct = Math.round((s.cost_ratio - 1) * 100);
        const improvPct = Math.round((s.improvement - 1) * 100);

        return (
          <button
            key={s.department}
            className="w-full text-left glass-subtle p-4 rounded-lg transition-all hover:bg-foreground/[0.02]"
            onClick={() => setExpanded(isExpanded ? null : s.department)}
          >
            {/* Header row */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-sm font-heading truncate">{s.department}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full font-medium" style={{ backgroundColor: `${color}15`, color }}>
                  {scoreLabel(s.score)}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className="text-2xl font-heading tabular-nums" style={{ color }}>
                  {s.score}
                </span>
                <span className="text-xs text-foreground-subtle">/100</span>
              </div>
            </div>

            {/* Score bar */}
            <div className="h-1.5 bg-foreground/5 rounded-full mt-2 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${s.score}%`, backgroundColor: color }}
              />
            </div>

            {/* Summary line */}
            <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-2 text-[11px] text-foreground-muted">
              <span className="tabular-nums">Cost real: {costPct >= 0 ? "↑" : "↓"}{Math.abs(costPct)}%</span>
              <span className="tabular-nums">Servei: {improvPct >= 0 ? "↑" : "↓"}{Math.abs(improvPct)}%</span>
              <span className="text-foreground-subtle">({s.year_base}–{s.year_current})</span>
            </div>

            {/* Expanded detail */}
            {isExpanded && (
              <div className="mt-3 pt-3 border-t border-foreground/5 space-y-2" onClick={(e) => e.stopPropagation()}>
                {/* Cost breakdown */}
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-foreground-subtle">Cost nominal</div>
                    <div className="tabular-nums">{formatEuros(s.cost_nominal_base)} → {formatEuros(s.cost_nominal_current)}</div>
                  </div>
                  <div>
                    <div className="text-foreground-subtle">Cost real (€{s.year_base})</div>
                    <div className="tabular-nums">{formatEuros(s.cost_real_base)} → {formatEuros(s.cost_real_current)}</div>
                  </div>
                </div>

                {/* Metrics */}
                <div className="space-y-1.5 mt-2">
                  {s.metrics.map((m) => {
                    const isGood = m.direction === "up_good" ? m.change_pct >= 0 : m.change_pct <= 0;
                    return (
                      <div key={m.name} className="flex items-center justify-between text-xs">
                        <span className="text-foreground-muted flex items-center gap-1">
                          <span className={isGood ? "text-green-600" : "text-red-500"}>
                            {isGood ? "●" : "○"}
                          </span>
                          {m.name}
                        </span>
                        <span className="tabular-nums text-foreground-subtle">
                          {typeof m.value_base === "number" && m.value_base > 10000
                            ? `${(m.value_base / 1e6).toFixed(2)}M → ${(m.value_current / 1e6).toFixed(2)}M`
                            : `${m.value_base} → ${m.value_current}`}
                          {" "}
                          <span className={isGood ? "text-green-600" : "text-red-500"}>
                            {fmtPct(m.change_pct)}
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Summary */}
                <p className="text-[11px] text-foreground-muted mt-2 italic">
                  {s.summary}
                </p>

                {/* Source */}
                <p className="text-[9px] text-foreground-subtle mt-1">
                  Font: Dades obertes Catalunya · EUR constants {s.year_base} (deflactat IPC Catalunya)
                </p>
              </div>
            )}
          </button>
        );
      })}

      <p className="text-[9px] text-foreground-subtle mt-2 max-w-2xl">
        L&apos;Índex d&apos;Eficiència mesura si el cost real (deflactat per IPC) creix proporcionalment a la millora del servei.
        Score alt indica que el cost creix significativament més que les mètriques de servei.
        No implica malversació — pot reflectir inflació sectorial, envelliment poblacional, o canvis de model.
      </p>
    </div>
  );
}
