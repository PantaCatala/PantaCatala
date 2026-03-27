import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { BudgetRankingTable } from "@/components/pressupostos/BudgetRankingTable";
import { BudgetSankey } from "@/components/pressupostos/BudgetSankey";
import { BudgetHero } from "@/components/pressupostos/BudgetHero";

// DEPT_COLORS imported from @/lib/budget-utils
import { YearStepper } from "@/components/pressupostos/YearStepper";
import { HorizontalBars } from "@/components/pressupostos/HorizontalBars";
import { IncomeSection } from "@/components/pressupostos/IncomeSection";
import { EfficiencyScores } from "@/components/pressupostos/EfficiencyScores";
import { INCOME_DATA } from "@/lib/budget-income-data";
import { SANKEY_FLOWS, INTEREST_DATA, DEBT_DATA } from "@/lib/budget-sankey-data";
import { DEPT_SCORES } from "@/lib/efficiency-scores";
import { EFFICIENCY_METRICS } from "@/lib/efficiency-data";
import { CCMA_METRICS } from "@/lib/ccma-metrics";
import { shortDeptName, DEPT_COLORS } from "@/lib/budget-utils";
import { getAppointingParty } from "@/lib/political/govern-department-party-history";
import { PARTY_COLORS } from "@/lib/political/party-colors";
import { IPC_DEFLATORS } from "@/lib/ipc-deflators";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { formatEuros } from "@/lib/utils";
import type { BudgetYearlyTotal, BudgetTopEntity } from "@/types";

export const revalidate = 300;

const INITIAL_LOAD = 200;

export const metadata: Metadata = {
  title: "Pressupostos — On van els teus diners?",
  description: "Pressupostos de la Generalitat de Catalunya: distribució per departament, eficiència del servei, evolució anual i transferències a ens públics.",
  openGraph: {
    title: "Pressupostos | Menjòmetre",
    description: "On van els teus diners? Pressupostos de la Generalitat en detall.",
  },
};

interface Props {
  searchParams: Promise<{ page?: string; q?: string; year?: string; dept?: string }>;
}

// shortDeptName imported from @/lib/budget-utils

export default async function PressupostosPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = params.q ?? "";
  const deptFilter = params.dept ?? "";
  const supabase = createServerClient();
  const selectedYearParam = params.year ? parseInt(params.year, 10) : null;

  const { data: yearlyTotals, error: ytError } = await supabase.rpc("get_budget_yearly_totals");
  if (ytError) console.error("Budget yearly totals error:", ytError.message);
  const years = (yearlyTotals ?? []) as BudgetYearlyTotal[];
  const availableYears = years.map(y => y.fiscal_year).reverse();
  const selectedYear = selectedYearParam || availableYears[0] || 2025;

  const { data: rankingData, error: rkError } = await supabase.rpc("get_budget_top_entities", {
    p_year: selectedYear, p_limit: INITIAL_LOAD, p_offset: 0,
    ...(query ? { p_search: query } : {}),
  });
  if (rkError) console.error("Budget top entities error:", rkError.message);
  const ranking = (rankingData ?? []) as BudgetTopEntity[];

  const yearData = years.find(y => y.fiscal_year === selectedYear);
  const yearExecuted = yearData ? Number(yearData.total_executed) : 0;
  const yearEntityCount = yearData ? Number(yearData.entity_count) : 0;
  const prevYearData = years.find(y => y.fiscal_year === selectedYear - 1);
  const prevYearExecuted = prevYearData ? Number(prevYearData.total_executed) : null;

  const sankeyFlows = SANKEY_FLOWS.filter(r => r.year === selectedYear);
  const interestBars = INTEREST_DATA.filter(r => r.year === selectedYear).map(r => ({ label: r.label, value: r.total }));
  const debtBars = DEBT_DATA.filter(r => r.year === selectedYear).map(r => ({ label: r.label, value: r.total }));
  const interestTotal = interestBars.reduce((s, b) => s + b.value, 0);
  const debtTotal = debtBars.reduce((s, b) => s + b.value, 0);
  const budgetGrandTotal = sankeyFlows.reduce((s, f) => s + f.total, 0);

  // "De cada 100€" breakdown for hero
  const deptAgg = new Map<string, number>();
  for (const f of sankeyFlows) { const dept = shortDeptName(f.department); deptAgg.set(dept, (deptAgg.get(dept) ?? 0) + f.total); }
  const deptSlices = budgetGrandTotal > 0
    ? [...deptAgg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
        .map(([name, total], i) => ({ name, amount: total, per100: Math.round(total / budgetGrandTotal * 100), color: DEPT_COLORS[i] ?? "#9CA3AF" }))
    : [];
  const sliceTotal = deptSlices.reduce((s, d) => s + d.per100, 0);
  if (sliceTotal < 100 && budgetGrandTotal > 0) {
    deptSlices.push({ name: "Altres", amount: budgetGrandTotal - deptSlices.reduce((s, d) => s + d.amount, 0), per100: 100 - sliceTotal, color: "#9CA3AF" });
  }

  // Party attribution bar (from SANKEY_FLOWS — no extra RPC needed)
  const partyAgg = new Map<string, number>();
  for (const f of sankeyFlows) {
    const party = getAppointingParty(f.department, `${selectedYear}-12-31`);
    if (party) partyAgg.set(party, (partyAgg.get(party) ?? 0) + f.total);
  }
  const partySlices = budgetGrandTotal > 0
    ? [...partyAgg.entries()].sort((a, b) => b[1] - a[1])
        .map(([party, amount]) => ({ party, amount, pct: (amount / budgetGrandTotal) * 100, color: PARTY_COLORS[party] ?? "#6B7280" }))
    : [];

  // Pre-compute sparklines server-side (avoids shipping 150KB allFlows to client)
  const deptSparklines: Record<string, number[]> = {};
  const yearDeptTotals = new Map<number, Map<string, number>>();
  for (const f of SANKEY_FLOWS) {
    const name = shortDeptName(f.department);
    if (!yearDeptTotals.has(f.year)) yearDeptTotals.set(f.year, new Map());
    const m = yearDeptTotals.get(f.year)!;
    m.set(name, (m.get(name) ?? 0) + f.total);
  }
  const sparkYears = [...yearDeptTotals.keys()].sort();
  const allSparkDepts = new Set<string>();
  for (const m of yearDeptTotals.values()) for (const d of m.keys()) allSparkDepts.add(d);
  for (const dept of allSparkDepts) {
    deptSparklines[dept] = sparkYears.map(y => yearDeptTotals.get(y)?.get(dept) ?? 0);
  }

  // YoY: compare full budget totals from SANKEY_FLOWS (not transfer-only RPC data)
  const prevYearBudgetTotal = SANKEY_FLOWS.filter(r => r.year === selectedYear - 1).reduce((s, f) => s + f.total, 0);
  const budgetYoY = prevYearBudgetTotal > 0 ? ((budgetGrandTotal - prevYearBudgetTotal) / prevYearBudgetTotal) * 100 : null;

  // YoY analysis for ranking
  const withYoY = ranking.map((e) => {
    const exec = Number(e.total_executed);
    const prev = e.prev_year_executed != null ? Number(e.prev_year_executed) : null;
    const firstYearVal = e.first_year_executed != null ? Number(e.first_year_executed) : null;
    const yoyPct = prev && prev > 0 ? ((exec - prev) / prev) * 100 : null;
    const yoyAbs = prev != null ? exec - prev : null;
    const decadePct = firstYearVal && firstYearVal > 0 ? ((exec - firstYearVal) / firstYearVal) * 100 : null;
    return { ...e, yoyPct, yoyAbs, decadePct, firstDataYear: e.first_year, isNew: prev === null || prev === 0 };
  });
  const topGrowthSlug = withYoY.filter(e => e.yoyAbs !== null && e.yoyAbs > 0).sort((a, b) => (b.yoyAbs ?? 0) - (a.yoyAbs ?? 0))[0]?.entity_slug;
  const topCutSlug = withYoY.filter(e => e.yoyAbs !== null && e.yoyAbs < 0).sort((a, b) => (a.yoyAbs ?? 0) - (b.yoyAbs ?? 0))[0]?.entity_slug;
  const prevYear = selectedYear - 1;
  const departments = [...new Set(ranking.map(e => e.department))].filter(Boolean).sort();
  const baseParams = query ? `q=${encodeURIComponent(query)}` : "";

  // Build efficiency time-series for charts (plain objects, not Maps — must be serializable)
  const deptCostMap = new Map<string, Map<number, number>>();
  for (const f of SANKEY_FLOWS) {
    const dept = shortDeptName(f.department).replace("*", "");
    if (!deptCostMap.has(dept)) deptCostMap.set(dept, new Map());
    const m = deptCostMap.get(dept)!;
    m.set(f.year, (m.get(f.year) ?? 0) + f.total);
  }

  const costTimeSeries: Record<string, { year: number; cost: number }[]> = {};
  const metricTimeSeries: Record<string, { year: number; value: number; name: string }[]> = {};
  for (const s of DEPT_SCORES) {
    const deptName = s.department;
    const mainMetric = s.metrics[0];
    if (deptName === "CCMA (TV3)") {
      costTimeSeries[deptName] = CCMA_METRICS.map(m => ({ year: m.year, cost: m.pressupost_nominal / (IPC_DEFLATORS[m.year] ?? 1) }));
      if (mainMetric) metricTimeSeries[deptName] = CCMA_METRICS.map(m => ({ year: m.year, value: m.share_tv3, name: mainMetric.name }));
    } else {
      const byYear = deptCostMap.get(s.department);
      if (byYear) {
        costTimeSeries[deptName] = [...byYear.entries()].sort(([a], [b]) => a - b).map(([year, total]) => ({ year, cost: total / (IPC_DEFLATORS[year] ?? 1) }));
      }
      if (mainMetric) {
        const metrics = EFFICIENCY_METRICS.filter(m => m.department === s.department && m.metric_name === mainMetric.name);
        metricTimeSeries[deptName] = metrics.sort((a, b) => a.year - b.year).map(m => ({ year: m.year, value: m.metric_value, name: mainMetric.name }));
      }
    }
  }

  return (
    <>
      <Header />
      <main className="min-h-[calc(100vh-12rem)]">

        {/* ── SECTION A: EL RESUM (above the fold) ─────────────────── */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-b from-background via-background/95 to-background/80" />
          <div className="relative max-w-7xl mx-auto px-4 py-8 sm:py-12">
            <Breadcrumbs items={[{ label: "Pressupostos" }]} />

            <div className="mt-4 mb-6">
              <h1 className="text-2xl sm:text-3xl font-heading">On van els teus diners?</h1>
              <p className="text-foreground-muted text-sm mt-1 max-w-xl">
                Pressupostos executats de la Generalitat de Catalunya.{" "}
                <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">Font oficial</a>
              </p>
            </div>

            <div className="mb-4">
              <YearStepper availableYears={availableYears} selectedYear={selectedYear} baseParams={baseParams} />
            </div>

            {deptSlices.length > 0 && (
              <BudgetHero
                deptSlices={deptSlices} grandTotal={budgetGrandTotal} selectedYear={selectedYear}
                yearEntityCount={yearEntityCount} yearExecuted={yearExecuted} yoyChange={budgetYoY}
                partySlices={partySlices}
              />
            )}

          </div>
        </section>

        {/* ── SECTION B: DISTRIBUCIÓ (Sankey) ──────────────────────── */}
        {sankeyFlows.length > 0 && (
          <section className="max-w-7xl mx-auto px-4 pb-6">
            <div className="glass p-5 sm:p-6">
              <h2 className="text-base font-heading mb-1">Distribució del pressupost</h2>
              <p className="text-xs text-foreground-muted mb-1">Capítols de despesa (esquerra) → Departaments (dreta) · {formatEuros(budgetGrandTotal)} total obligacions reconegudes</p>
              {(interestTotal > 0 || debtTotal > 0) && (
                <p className="text-xs text-foreground-subtle mb-4">
                  Inclou {formatEuros(interestTotal + debtTotal)} de servei del deute ({formatEuros(debtTotal)} amortització de préstecs + {formatEuros(interestTotal)} interessos).{" "}
                  Despesa en serveis públics: {formatEuros(budgetGrandTotal - interestTotal - debtTotal)}.
                </p>
              )}
              <BudgetSankey flows={sankeyFlows} sparklines={deptSparklines} selectedYear={selectedYear} efficiencyScores={DEPT_SCORES} />
            </div>

            {(interestBars.length > 0 || debtBars.length > 0) && (
              <details className="mt-3 group">
                <summary className="text-xs text-foreground-subtle cursor-pointer hover:text-foreground-muted transition-colors list-none flex items-center gap-1.5">
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="transition-transform group-open:rotate-90"><path d="M4.5 2.5l3.5 3.5-3.5 3.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  Detall del deute: {formatEuros(interestTotal + debtTotal)} (interessos + amortització)
                </summary>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-3">
                  {interestBars.length > 0 && <HorizontalBars title="Interessos del deute" total={interestTotal} bars={interestBars} footnote={`La Generalitat paga ${formatEuros(interestTotal)}/any en interessos.`} />}
                  {debtBars.length > 0 && <HorizontalBars title="Amortització del deute" total={debtTotal} bars={debtBars} footnote="Cada any la Generalitat retorna préstecs que vencem i en demana de nous (rollover)." />}
                </div>
              </details>
            )}
          </section>
        )}

        {/* ── SECTION C: EFICIÈNCIA ────────────────────────────────── */}
        {DEPT_SCORES.length > 0 && (
          <section className="max-w-7xl mx-auto px-4 pb-6">
            <EfficiencyScores scores={DEPT_SCORES} costTimeSeries={costTimeSeries} metricTimeSeries={metricTimeSeries} />
          </section>
        )}

        {/* ── SECTION D: DÈFICIT FISCAL ──────────────────────────── */}
        <IncomeSection allData={INCOME_DATA} selectedYear={selectedYear} transferTotal={yearExecuted} />

        {/* ── SECTION E: QUI REP LES TRANSFERÈNCIES ────────────────── */}
        <section id="ranking" className="max-w-7xl mx-auto px-4 pb-16">
          <div className="mb-4">
            <h2 className="text-lg font-heading">Qui rep les transferències?</h2>
            <p className="text-sm text-foreground-muted mt-1 max-w-2xl">
              Dels {formatEuros(budgetGrandTotal)} del pressupost, <strong>{formatEuros(yearExecuted)}</strong> es transfereixen directament a <strong>{yearEntityCount.toLocaleString("ca-ES")} ens públics</strong> concrets.
            </p>
          </div>

          <form method="GET" action="/pressupostos#ranking" className="flex flex-wrap gap-2 items-center mb-4">
            <input type="hidden" name="year" value={String(selectedYear)} />
            <input type="text" name="q" defaultValue={query} placeholder="Cercar entitat receptora..."
              className="glass-pill px-4 py-2 text-sm bg-transparent text-foreground placeholder-foreground-subtle w-full sm:w-72" />
            <select name="dept" defaultValue={deptFilter}
              className="glass-pill px-4 py-2 text-sm bg-transparent text-foreground w-full sm:w-auto"
            >
              <option value="">Tots els departaments</option>
              {departments.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <button type="submit" className="glass-pill px-4 py-2 text-sm text-primary font-medium hover:bg-primary/5 transition-colors">Cercar</button>
            {(query || deptFilter) && <Link href={`/pressupostos?year=${selectedYear}`} className="text-xs text-foreground-muted hover:text-foreground transition-colors">Netejar</Link>}
          </form>

          {ranking.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-foreground-muted text-sm">{query ? `Cap resultat per "${query}"` : `No hi ha dades per a l'exercici ${selectedYear}`}</p>
              {(query || deptFilter) && <Link href={`/pressupostos?year=${selectedYear}`} className="text-xs text-primary hover:underline mt-2 inline-block">Netejar cerca</Link>}
            </div>
          ) : (
            <BudgetRankingTable
              entities={withYoY
                .filter(e => !deptFilter || e.department === deptFilter)
                .map(e => ({ ...e, isTopGrowth: e.entity_slug === topGrowthSlug, isTopCut: e.entity_slug === topCutSlug }))}
              selectedYear={selectedYear} prevYear={prevYear}
            />
          )}

          <div className="mt-8 p-4 glass-subtle text-xs text-foreground-muted max-w-4xl w-full rounded-lg space-y-1 overflow-visible">
            <p><strong className="text-foreground">Font:</strong> <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Execució mensual del pressupost de la Generalitat de Catalunya</a> (Portal de dades obertes)</p>
            <p>Transferències corrents i de capital. Tancament desembre de cada exercici.</p>
            <p>Variació interanual: any seleccionat vs any anterior.</p>
            <p>Variació acumulada: compara amb el primer any amb import comparable (&gt;10% del valor actual).</p>
            <p>Les transferències pressupostàries no s&apos;inclouen al scoring Menjòmetre.</p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
