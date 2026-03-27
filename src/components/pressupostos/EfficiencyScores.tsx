"use client";

import { useState } from "react";
import { formatEuros } from "@/lib/utils";
import type { DeptEfficiencyScore } from "@/lib/efficiency-scores";

interface Props {
  scores: DeptEfficiencyScore[];
  costTimeSeries?: Record<string, { year: number; cost: number }[]>;
  metricTimeSeries?: Record<string, { year: number; value: number; name: string }[]>;
}

/** Compute trend: compares annualized cost growth vs service growth (pp/year). Positive gap = cost grows faster = worse. */
function computeTrend(costAnnual: number, serviceAnnual: number): { label: string; arrow: string; color: string } {
  const gap = costAnnual - serviceAnnual;
  if (gap < 0) return { label: "millora", arrow: "↘", color: "#059669" };
  if (gap > 2) return { label: "empitjora", arrow: "↗", color: "#E8342E" };
  return { label: "estable", arrow: "→", color: "#D97706" };
}

function fmtMetricValue(name: string, value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(".", ",")}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(0).replace(".", ",")}K`;
  if (value % 1 !== 0) return value.toFixed(1).replace(".", ",");
  return value.toLocaleString("ca-ES");
}

export function EfficiencyScores({ scores, costTimeSeries, metricTimeSeries }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (scores.length === 0) return null;

  // ── Headline metric: budget-weighted annual loss of purchasing power ──
  const totalBudget = scores.reduce((s, d) => s + d.cost_nominal_current, 0);
  let weightedAnnualRate = 0;
  for (const s of scores) {
    const years = s.year_current - s.year_base;
    if (years <= 0) continue;
    // Annual rate of inefficiency change (positive = losing purchasing power)
    const annualIneff = Math.pow(s.inefficiency, 1 / years) - 1;
    weightedAnnualRate += (s.cost_nominal_current / totalBudget) * annualIneff;
  }
  const headlinePct = Math.abs(weightedAnnualRate * 100);
  const isOverallLoss = weightedAnnualRate > 0;
  // Count improving vs worsening departments
  const improving = scores.filter(s => s.inefficiency < 1).length;
  const worsening = scores.filter(s => s.inefficiency > 1.05).length;

  return (
    <div className="space-y-3" data-testid="efficiency-scores">
      <div className="mb-4">
        <h2 className="text-base font-heading">Rendiment de l&apos;euro públic</h2>

        {/* ── "LA FRASE" — the screenshot-worthy headline ── */}
        <div className="glass p-6 sm:p-8 rounded-xl mt-3 text-center">
          <div className={`text-5xl sm:text-7xl font-heading tabular-nums leading-none tracking-tight ${isOverallLoss ? "text-[#E8342E]" : "text-[#059669]"}`}>
            {isOverallLoss ? "−" : "+"}{headlinePct.toFixed(1).replace(".", ",")}%
          </div>
          <div className="text-base sm:text-lg text-foreground mt-3 font-medium leading-snug max-w-md mx-auto">
            {isOverallLoss
              ? <>Cada any, cada euro nou de despesa pública ofereix un <strong>{headlinePct.toFixed(1).replace(".", ",")}%</strong> menys de servei</>
              : <>Cada any, cada euro nou de despesa pública ofereix un <strong>{headlinePct.toFixed(1).replace(".", ",")}%</strong> més de servei</>
            }
          </div>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-1 mt-4 text-sm text-foreground-muted">
            {worsening > 0 && <span><span className="text-[#E8342E] font-semibold">{worsening}</span> departaments empitjoren</span>}
            {improving > 0 && <span><span className="text-[#059669] font-semibold">{improving}</span> {improving === 1 ? "millora" : "milloren"}</span>}
          </div>
          <div className="text-xs text-foreground-subtle mt-2">
            Ponderat per pressupost · {scores.length} departaments analitzats
          </div>
        </div>

        <details className="mt-3">
          <summary className="text-[13px] text-foreground-muted cursor-pointer hover:text-foreground transition-colors">
            Com es calcula?
          </summary>
          <div className="glass-subtle p-4 rounded-lg mt-2 text-[13px] text-foreground-muted leading-relaxed space-y-1.5">
            <p>
              Comparem l&apos;evolució del <strong className="text-foreground">cost real</strong> de cada departament amb els <strong className="text-foreground">indicadors de servei que publica la pròpia Generalitat</strong> al <a href="https://analisi.transparenciacatalunya.cat" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Portal de dades obertes de Catalunya</a>.
            </p>
            <p className="text-foreground-subtle">
              Si el cost puja però el servei no millora proporcionalment, el sistema necessita més pressupost per mantenir el mateix nivell de servei. Les causes poden ser múltiples: canvis de model de gestió, inflació sectorial, variacions demogràfiques, o ineficiències. Aquesta anàlisi no determina la causa — exposa la dada.
            </p>
            <p className="text-[11px] text-foreground-subtle">
              Deflactors: Salut i Educació usen l&apos;<strong>IPC sectorial de Catalunya</strong> (grups 06 i 10 de l&apos;<a href="https://www.ine.es/jaxiT3/Tabla.htm?t=22352" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">INE</a>) per capturar la inflació real d&apos;aquests sectors; la resta usa l&apos;IPC general. Els factors externs (demografia, renda, canvis normatius) no estan controlats — aquesta mètrica mesura eficiència de cost agregada, no causalitat.
              Cada departament es compara amb si mateix en el temps. Metodologia: mitjana geomètrica d&apos;indicadors normalitzats (<a href="https://www.oecd.org/en/publications/handbook-on-constructing-composite-indicators-methodology-and-user-guide_9789264043466-en.html" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">OECD Handbook on Composite Indicators, 2008</a>; <a href="https://www.ecb.europa.eu/pub/pdf/scpwps/ecbwp242.pdf" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Afonso, Schuknecht & Tanzi, 2005</a>).
            </p>
          </div>
        </details>
      </div>

      {scores.map((s) => {
        const isExpanded = expanded === s.department;
        const costPct = Math.round((s.cost_ratio - 1) * 100);
        const improvPct = Math.round((s.improvement - 1) * 100);
        const mainMetric = s.metrics[0];
        const costData = costTimeSeries?.[s.department] ?? [];
        const metricData = metricTimeSeries?.[s.department] ?? [];

        // CAGR: annualized rates for comparable cross-department display
        const years = s.year_current - s.year_base;
        const costAnnual = years > 0 ? ((Math.pow(s.cost_ratio, 1 / years) - 1) * 100) : costPct;
        const improvAnnual = years > 0 ? ((Math.pow(s.improvement, 1 / years) - 1) * 100) : improvPct;
        const costAnnualFmt = costAnnual >= 0 ? `+${costAnnual.toFixed(1)}` : costAnnual.toFixed(1);
        const improvAnnualFmt = improvAnnual >= 0 ? `+${improvAnnual.toFixed(1)}` : improvAnnual.toFixed(1);

        const trend = computeTrend(costAnnual, improvAnnual);

        return (
          <button
            key={s.department}
            className="w-full text-left glass-subtle p-4 sm:p-5 rounded-xl transition-all hover:bg-foreground/[0.02]"
            onClick={() => setExpanded(isExpanded ? null : s.department)}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="text-[15px] font-heading truncate">{s.department}</span>
                <span
                  className="text-[10px] px-2 py-0.5 rounded-full font-semibold uppercase tracking-wide"
                  style={{ backgroundColor: `${trend.color}15`, color: trend.color }}
                >
                  {trend.arrow} {trend.label}
                </span>
              </div>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className={`text-foreground-subtle flex-shrink-0 transition-transform duration-200 ${isExpanded ? "rotate-180" : ""}`}>
                <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>

            {/* Summary: annual rates, directly comparable */}
            <p className="text-[15px] text-foreground mt-2 font-medium leading-snug">
              Cost: <span className={costAnnual <= 0 ? "text-[#059669]" : "text-[#E8342E]"}>{costAnnualFmt}%/any</span> · Servei: <span className={improvAnnual >= 0 ? "text-[#059669]" : "text-[#E8342E]"}>{improvAnnualFmt}%/any</span>
            </p>
            <p className="text-[12px] text-foreground-subtle mt-0.5">
              {s.year_base}–{s.year_current} ({years} {years === 1 ? "any" : "anys"})
              {years <= 2 && <span className="text-amber-600 ml-1.5">⚠ poques dades</span>}
            </p>

            {/* Expanded: cost bar + individual metric bars */}
            {isExpanded && (() => {
              // All values on the same diverging scale
              const allPcts = [costPct, ...s.metrics.map(m => {
                // For down_good, show the change as negative (more days = worse)
                return m.direction === "down_good" ? -m.change_pct : m.change_pct;
              })];
              const absMax = Math.max(...allPcts.map(Math.abs), 1);
              // Scale: max value = 45% width (of total bar), proportional from there
              // This makes small values visually small and large values visually large
              const barW = (v: number) => `${Math.max(Math.abs(v) / absMax * 45, 1)}%`;

              const metricLabels: Record<string, string> = {
                "up_good": "cobertura",
                "down_good": "outcome",
              };

              return (
              <div className="mt-4 pt-4 border-t border-foreground/[0.06] space-y-4" onClick={(e) => e.stopPropagation()}>
                <div className="space-y-3">
                  {/* Cost bar */}
                  <div>
                    <div className="flex items-center gap-2 text-[12px] mb-1">
                      <span className="text-foreground-muted">Cost real (descomptant inflació)</span>
                    </div>
                    <div className="relative h-6 bg-foreground/[0.03] rounded">
                      <div className="absolute left-1/2 top-0 bottom-0 w-px bg-foreground/10" />
                      <div className="absolute top-0.5 bottom-0.5 rounded" style={{
                        backgroundColor: "#E8342E", opacity: 0.75,
                        ...(costPct >= 0 ? { left: "50%", width: barW(costPct) } : { right: "50%", width: barW(costPct) }),
                      }} />
                      <div className={`absolute top-0 bottom-0 flex items-center text-[11px] font-semibold tabular-nums ${costPct >= 0 ? "text-[#E8342E]" : "text-[#059669]"}`}
                        style={costPct >= 0 ? { left: `calc(50% + ${barW(costPct)} + 6px)` } : { right: `calc(50% + ${barW(costPct)} + 6px)` }}>
                        {costPct >= 0 ? "+" : ""}{costPct}% <span className="font-normal text-foreground-subtle">({costAnnualFmt}%/any)</span>
                      </div>
                    </div>
                    <div className="text-[10px] text-foreground-subtle mt-0.5">
                      {formatEuros(s.cost_real_base)} → {formatEuros(s.cost_real_current)} (EUR constants {s.year_base}) · {years} anys
                    </div>
                  </div>

                  {/* Individual metric bars — each on the same scale */}
                  {s.metrics.map(m => {
                    // For down_good: positive change_pct means WORSE (more days), show as negative
                    const displayPct = m.direction === "down_good" ? -m.change_pct : m.change_pct;
                    const isPositive = displayPct >= 0;
                    return (
                      <div key={m.name}>
                        <div className="flex items-center gap-2 text-[12px] mb-1">
                          <span className="text-foreground-muted">{m.name}</span>
                          <span className="text-[9px] text-foreground-subtle/70">({metricLabels[m.direction] ?? "indicador"})</span>
                        </div>
                        <div className="relative h-6 bg-foreground/[0.03] rounded">
                          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-foreground/10" />
                          <div className="absolute top-0.5 bottom-0.5 rounded" style={{
                            backgroundColor: isPositive ? "#059669" : "#E8342E", opacity: 0.65,
                            ...(isPositive ? { left: "50%", width: barW(displayPct) } : { right: "50%", width: barW(displayPct) }),
                          }} />
                          <div className={`absolute top-0 bottom-0 flex items-center text-[11px] font-semibold tabular-nums ${isPositive ? "text-[#059669]" : "text-[#E8342E]"}`}
                            style={isPositive ? { left: `calc(50% + ${barW(displayPct)} + 6px)` } : { right: `calc(50% + ${barW(displayPct)} + 6px)` }}>
                            {isPositive ? "+" : ""}{Math.round(displayPct)}%
                          </div>
                        </div>
                        <div className="text-[10px] text-foreground-subtle mt-0.5">
                          {fmtMetricValue(m.name, m.value_base)} → {fmtMetricValue(m.name, m.value_current)}
                          {m.unit && <span className="text-foreground-subtle/70"> {m.unit}</span>}
                          {m.direction === "down_good" && " · menys = millor"}
                          {m.source_label && (
                            <> · Font: {m.source_url
                              ? <a href={m.source_url} target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">{m.source_label}</a>
                              : m.source_label
                            }</>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <p className="text-[10px] text-foreground-subtle">
                  Font: <a href="https://analisi.transparenciacatalunya.cat" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Dades obertes Catalunya</a> · Cost deflactat per <a href="https://www.ine.es/jaxiT3/Tabla.htm?t=22350" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">IPC Catalunya (INE)</a>, base {s.year_base}
                </p>
              </div>
              );
            })()}
          </button>
        );
      })}

      <p className="text-[10px] text-foreground-subtle mt-2 max-w-2xl leading-relaxed">
        Dades del <a href="https://analisi.transparenciacatalunya.cat" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Portal de dades obertes de Catalunya</a>.
        Les diferències entre cost i servei poden tenir múltiples causes: canvis de model, inflació sectorial, variacions demogràfiques, o ineficiències. Aquesta anàlisi no determina la causa.
      </p>
    </div>
  );
}
