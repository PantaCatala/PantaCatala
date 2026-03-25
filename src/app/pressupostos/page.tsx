import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { BudgetRankingTable } from "@/components/pressupostos/BudgetRankingTable";
import { BudgetCharts } from "@/components/pressupostos/BudgetCharts";
import { BudgetSankey } from "@/components/pressupostos/BudgetSankey";
import { HorizontalBars } from "@/components/pressupostos/HorizontalBars";
import { IncomeSection } from "@/components/pressupostos/IncomeSection";
import { INCOME_DATA } from "@/lib/budget-income-data";
import { SANKEY_FLOWS, INTEREST_DATA, DEBT_DATA, INCOME_GROUPS } from "@/lib/budget-sankey-data";
import { EfficiencyScores } from "@/components/pressupostos/EfficiencyScores";
import { DEPT_SCORES } from "@/lib/efficiency-scores";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { formatEuros } from "@/lib/utils";
import type { BudgetYearlyTotal, BudgetTopEntity } from "@/types";

export const revalidate = 300;

const INITIAL_LOAD = 200;

export const metadata: Metadata = {
  title: "Pressupostos — Transferències de la Generalitat",
  description: "Transferències pressupostàries directes de la Generalitat de Catalunya a ens públics. Imports executats, evolució anual i cost per contribuent IRPF.",
  openGraph: {
    title: "Pressupostos | Menjòmetre",
    description: "Transferències pressupostàries de la Generalitat. Qui rep els diners dels contribuents?",
  },
};

interface Props {
  searchParams: Promise<{ page?: string; q?: string; year?: string }>;
}

function fmtPerCapita(n: number): string {
  return n.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " \u20AC";
}

// Donut chart colors
const DONUT_COLORS = [
  "#E8342E", "#2563EB", "#059669", "#D97706", "#7C3AED",
  "#DB2777", "#0891B2", "#65A30D", "#C2410C", "#6366F1",
];

export default async function PressupostosPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = params.q ?? "";

  const supabase = createServerClient();

  // When year is provided, parallelize both RPCs; otherwise fetch yearly totals first to determine default year
  const selectedYearParam = params.year ? parseInt(params.year, 10) : null;

  const { data: yearlyTotals, error: ytError } = await supabase.rpc("get_budget_yearly_totals");
  if (ytError) console.error("Budget yearly totals error:", ytError.message);
  const years = (yearlyTotals ?? []) as BudgetYearlyTotal[];
  const availableYears = years.map(y => y.fiscal_year).reverse();
  const selectedYear = selectedYearParam || availableYears[0] || 2025;

  const { data: rankingData, error: rkError } = await supabase.rpc("get_budget_top_entities", {
    p_year: selectedYear,
    p_limit: INITIAL_LOAD,
    p_offset: 0,
    ...(query ? { p_search: query } : {}),
  });
  if (rkError) console.error("Budget top entities error:", rkError.message);
  const ranking = (rankingData ?? []) as BudgetTopEntity[];

  // Donut uses top 10 from ranking (only meaningful without search)
  const topList = !query ? ranking.slice(0, 10) : [];
  const topTotal = topList.reduce((s, e) => s + Number(e.total_executed), 0);

  // Year stats
  const yearData = years.find(y => y.fiscal_year === selectedYear);
  const yearExecuted = yearData ? Number(yearData.total_executed) : 0;
  const yearEntityCount = yearData ? Number(yearData.entity_count) : 0;

  // Income data (static import, no DB)
  const incomeForYear = INCOME_DATA.filter(r => r.fiscal_year === selectedYear);
  const incomeTotal = incomeForYear.reduce((s, r) => s + r.total_collected, 0);

  // Full budget data (static import)
  const sankeyFlows = SANKEY_FLOWS.filter(r => r.year === selectedYear);
  const interestBars = INTEREST_DATA.filter(r => r.year === selectedYear).map(r => ({ label: r.label, value: r.total }));
  const debtBars = DEBT_DATA.filter(r => r.year === selectedYear).map(r => ({ label: r.label, value: r.total }));
  const interestTotal = interestBars.reduce((s, b) => s + b.value, 0);
  const debtTotal = debtBars.reduce((s, b) => s + b.value, 0);
  const budgetGrandTotal = sankeyFlows.reduce((s, f) => s + f.total, 0);

  // Income groups for metrics (Generalitat-only from budget-sankey-data)
  const incomeGroupsYear = INCOME_GROUPS.filter(r => r.year === selectedYear);
  const incomeGenTotal = incomeGroupsYear.reduce((s, r) => s + r.total, 0);

  // "De cada 100€" breakdown
  const deptAgg = new Map<string, number>();
  for (const f of sankeyFlows) {
    const dept = f.department
      .replace("Educació i Formació Professional", "Educació")
      .replace("Particip. Ens Locals de Cat. Ing.Estat", "Ens Locals")
      .replace("Territori, Habitatge i Transició Ecol.", "Territori")
      .replace("Interior i Seguretat Pública", "Interior")
      .replace("Drets Socials i Inclusió", "Drets Socials")
      .replace("Recerca i Universitats", "Recerca")
      .replace("Ensenyament", "Educació")
      .replace("Benestar Social i Família", "Drets Socials");
    deptAgg.set(dept, (deptAgg.get(dept) ?? 0) + f.total);
  }
  const per100 = budgetGrandTotal > 0
    ? [...deptAgg.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([name, total]) => `${Math.round(total / budgetGrandTotal * 100)}€ ${name}`)
        .join(" · ")
    : "";

  // YoY analysis: find top growth / top cut for badge assignment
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

  // Unique departments for chart filter
  const departments = [...new Set(ranking.map(e => e.department))].filter(Boolean);

  // Build filter params for links
  const baseParams = query ? `q=${encodeURIComponent(query)}` : "";

  return (
    <>
      <Header />
      <main className="min-h-[calc(100vh-12rem)]">
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-b from-background via-background/95 to-background/80" />
          <div className="relative max-w-7xl mx-auto px-4 py-10 sm:py-14">
            <Breadcrumbs items={[{ label: "Pressupostos" }]} />
            <h1 className="text-3xl sm:text-4xl font-heading mt-4 mb-2">
              Pressupostos de la Generalitat
            </h1>
            <p className="text-foreground-muted text-sm max-w-2xl mb-8">
              Transferències pressupostàries directes a ens públics. Dades de l&apos;<a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">execució pressupostària oficial</a> (Portal de dades obertes de Catalunya).
            </p>

            {/* Year selector */}
            <div className="flex flex-wrap items-center gap-3 mb-8">
              <span className="text-xs uppercase tracking-[0.15em] text-foreground-subtle">Exercici:</span>
              <div className="flex flex-wrap gap-1.5">
                {availableYears.map(y => (
                  <Link
                    key={y}
                    href={`/pressupostos?year=${y}${baseParams ? `&${baseParams}` : ""}`}
                    className={`px-3.5 py-1.5 text-sm rounded-full transition-colors ${
                      y === selectedYear
                        ? "bg-primary text-white font-medium"
                        : "glass-pill text-foreground-muted hover:text-primary"
                    }`}
                  >
                    {y}
                  </Link>
                ))}
              </div>
            </div>

            {/* Full budget overview */}
            {sankeyFlows.length > 0 && (
              <>
                {/* Stat card */}
                <div className="glass-subtle p-4 rounded-lg mb-4 max-w-3xl">
                  <div className="text-2xl sm:text-3xl font-heading text-primary tabular-nums">
                    {formatEuros(budgetGrandTotal)}
                  </div>
                  <div className="text-xs text-foreground-subtle uppercase tracking-[0.12em] mt-1">
                    Pressupost executat {selectedYear}
                  </div>
                  {per100 && (
                    <p className="text-xs text-foreground-muted mt-2">
                      De cada 100€: {per100}
                    </p>
                  )}
                </div>

                {/* Sankey: chapters → departments */}
                <BudgetSankey flows={sankeyFlows} selectedYear={selectedYear} />

                {/* Income metrics — highlighted stats */}
                {incomeGroupsYear.length > 0 && (
                  <div className="glass-subtle p-5 mt-4 rounded-lg">
                    <h3 className="text-sm font-heading mb-3">D&apos;on venen els diners?</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                      {incomeGroupsYear.sort((a, b) => b.total - a.total).map(ig => (
                        <div key={ig.group}>
                          <div className="text-lg sm:text-xl font-heading tabular-nums">
                            {formatEuros(ig.total)}
                          </div>
                          <div className="text-[11px] text-foreground-muted mt-0.5">{ig.group}</div>
                          <div className="text-[10px] tabular-nums text-foreground-subtle">
                            {incomeGenTotal > 0 ? Math.round(ig.total / incomeGenTotal * 100) : 0}% dels ingressos
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-[10px] text-foreground-subtle mt-3">
                      Ingressos totals: {formatEuros(incomeGenTotal)} · Despesa: {formatEuros(budgetGrandTotal)}
                      {budgetGrandTotal > incomeGenTotal && (
                        <span className="text-primary"> · Dèficit: {formatEuros(budgetGrandTotal - incomeGenTotal)}</span>
                      )}
                    </p>
                  </div>
                )}

                {/* Interest + Debt */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                  {interestBars.length > 0 && (
                    <HorizontalBars
                      title="Interessos del deute"
                      total={interestTotal}
                      bars={interestBars}
                      footnote={`La Generalitat paga ${formatEuros(interestTotal)}/any en interessos. La major part va a l'Estat espanyol pel FLA.`}
                    />
                  )}
                  {debtBars.length > 0 && (
                    <HorizontalBars
                      title="Amortització del deute"
                      total={debtTotal}
                      bars={debtBars}
                      footnote="Cada any la Generalitat retorna préstecs que vencem i en demana de nous (rollover)."
                    />
                  )}
                </div>
              </>
            )}

            {/* Efficiency scores */}
            {DEPT_SCORES.length > 0 && (
              <div className="mt-8">
                <EfficiencyScores scores={DEPT_SCORES} />
              </div>
            )}

            {/* Transfer charts */}
            {topList.length > 0 && (
              <>
                <div className="mt-10 mb-4">
                  <h2 className="text-lg font-heading">Qui rep les transferències?</h2>
                  <p className="text-sm text-foreground-muted mt-1 max-w-2xl">
                    Dels {formatEuros(budgetGrandTotal)} del pressupost, <strong>{formatEuros(yearExecuted)}</strong> es transfereixen directament a <strong>{yearEntityCount.toLocaleString("ca-ES")} ens públics</strong> concrets (capítols 4 i 7).
                  </p>
                </div>
                <BudgetCharts
                  years={years.map(y => ({ fiscal_year: y.fiscal_year, total_executed: y.total_executed }))}
                  topList={topList.map(e => ({ entity_slug: e.entity_slug, entity_name: e.entity_name, total_executed: e.total_executed }))}
                  selectedYear={selectedYear}
                  departments={departments}
                  baseParams={baseParams}
                  yearTotal={yearExecuted}
                  entityCount={yearEntityCount}
                />
              </>
            )}

          </div>
        </section>

        {/* D'on venen els diners — Income + Fiscal Deficit */}
        <IncomeSection
          allData={INCOME_DATA}
          selectedYear={selectedYear}
          transferTotal={yearExecuted}
        />

        {/* Search */}
        <section className="max-w-7xl mx-auto px-4 pb-4">
          <form method="GET" action="/pressupostos" className="flex flex-wrap gap-2 items-center">
            <input type="hidden" name="year" value={String(selectedYear)} />
            <input
              type="text"
              name="q"
              defaultValue={query}
              placeholder="Cercar per nom d'entitat..."
              className="glass-pill px-4 py-2.5 text-sm bg-transparent text-foreground placeholder-foreground-subtle w-full sm:w-80"
            />
            <button type="submit" className="glass-pill px-5 py-2.5 text-sm text-primary font-medium hover:bg-primary/5 transition-colors">
              Cercar
            </button>
            {query && (
              <Link href={`/pressupostos?year=${selectedYear}`} className="text-xs text-foreground-muted hover:text-foreground transition-colors">
                Netejar
              </Link>
            )}
          </form>
        </section>

        {/* Ranking table for selected year */}
        <section className="max-w-7xl mx-auto px-4 pb-16">
          {ranking.length === 0 ? (
            <div className="text-center py-12">
              <p className="text-foreground-muted text-sm">
                {query ? `Cap resultat per "${query}"` : `No hi ha dades per a l'exercici ${selectedYear}`}
              </p>
              {query && (
                <Link href={`/pressupostos?year=${selectedYear}`} className="text-xs text-primary hover:underline mt-2 inline-block">
                  Netejar cerca
                </Link>
              )}
            </div>
          ) : (
            <BudgetRankingTable
              entities={withYoY.map(e => ({
                ...e,
                isTopGrowth: e.entity_slug === topGrowthSlug,
                isTopCut: e.entity_slug === topCutSlug,
              }))}
              selectedYear={selectedYear}
              prevYear={prevYear}
            />
          )}

          {/* Source box */}
          <div className="mt-8 p-4 glass-subtle text-xs text-foreground-muted max-w-4xl space-y-1">
            <p>
              <strong className="text-foreground">Font:</strong>{" "}
              <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">
                Execució mensual del pressupost de la Generalitat de Catalunya
              </a>{" "}
              (Portal de dades obertes)
            </p>
            <p>Transferències corrents i de capital. Tancament desembre de cada exercici.</p>
            <p>Variació interanual: any seleccionat vs any anterior.</p>
            <p>Variació acumulada: compara amb el primer any amb import comparable (&gt;10% del valor actual). Quan un ens canvia de model de finançament, la comparació es fa des del primer any amb dades equivalents.</p>
            <p>Les transferències pressupostàries no s&apos;inclouen al scoring Menjòmetre.</p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
