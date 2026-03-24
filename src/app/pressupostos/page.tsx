import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { BudgetRankingTable } from "@/components/pressupostos/BudgetRankingTable";
import { BudgetCharts } from "@/components/pressupostos/BudgetCharts";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { formatEuros } from "@/lib/utils";
import { IRPF_DECLARANTS } from "@/lib/constants";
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

  // Chart data
  const maxYearly = Math.max(...years.map(y => Number(y.total_executed)), 1);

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
              Transferències pressupostàries directes a ens públics. Dades de l&apos;execució pressupostària oficial.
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

            {/* Charts: toggle Evolució / Receptors */}
            {topList.length > 0 && (
              <BudgetCharts
                years={years.map(y => ({ fiscal_year: y.fiscal_year, total_executed: y.total_executed }))}
                topList={topList.map(e => ({ entity_slug: e.entity_slug, entity_name: e.entity_name, total_executed: e.total_executed }))}
                selectedYear={selectedYear}
                departments={departments}
                baseParams={baseParams}
              />
            )}

            {/* Stats — AFTER charts */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 mb-6">
              <div className="glass-subtle p-4 rounded-lg">
                <div className="text-2xl sm:text-3xl font-heading text-primary tabular-nums">
                  {formatEuros(yearExecuted)}
                </div>
                <div className="text-xs text-foreground-subtle uppercase tracking-[0.12em] mt-1">
                  Transferències {selectedYear}
                </div>
                <p className="text-[10px] text-foreground-subtle/70 mt-2 leading-relaxed">
                  Import total de les obligacions reconegudes en transferències corrents i de capital de la Generalitat a ens públics.
                </p>
              </div>
              <div className="glass-subtle p-4 rounded-lg">
                <div className="text-2xl sm:text-3xl font-heading text-primary tabular-nums">
                  {fmtPerCapita(yearExecuted / IRPF_DECLARANTS)}
                </div>
                <div className="text-xs text-foreground-subtle uppercase tracking-[0.12em] mt-1">
                  Per contribuent IRPF
                </div>
                <p className="text-[10px] text-foreground-subtle/70 mt-2 leading-relaxed">
                  Import mitjà que cada declarant d&apos;IRPF a Catalunya destina a transferències pressupostàries. Base: 4,05M declarants (AEAT 2024).
                </p>
              </div>
              <div className="glass-subtle p-4 rounded-lg">
                <div className="text-2xl sm:text-3xl font-heading tabular-nums">
                  {yearEntityCount.toLocaleString("ca-ES")}
                </div>
                <div className="text-xs text-foreground-subtle uppercase tracking-[0.12em] mt-1">
                  Ens receptors
                </div>
                <p className="text-[10px] text-foreground-subtle/70 mt-2 leading-relaxed">
                  Organismes públics que han rebut transferències directes de la Generalitat durant l&apos;exercici {selectedYear}.
                </p>
              </div>
            </div>

            {false && (() => {
              // OLD INLINE CHARTS — replaced by BudgetCharts component
              // Prepare donut data: top 5 individually + "Altres"
              const DONUT_SHOW = 5;
              const donutMain = topList.slice(0, DONUT_SHOW);
              const donutOthers = topList.slice(DONUT_SHOW);
              const othersTotal = donutOthers.reduce((s, e) => s + Number(e.total_executed), 0);
              const donutSegments = [
                ...donutMain.map((e, i) => ({ label: e.entity_name, value: Number(e.total_executed), color: DONUT_COLORS[i], slug: e.entity_slug })),
                ...(othersTotal > 0 ? [{ label: `Altres (${donutOthers.length})`, value: othersTotal, color: "#9CA3AF", slug: "" }] : []),
              ];
              const donutTotal = donutSegments.reduce((s, seg) => s + seg.value, 0);

              // Y-axis scale for bar chart
              const maxM = Math.round(maxYearly / 1e6);
              const yTicks = [0, Math.round(maxM * 0.25), Math.round(maxM * 0.5), Math.round(maxM * 0.75), maxM];

              return (
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-4">
                {/* Evolution bar chart — compact */}
                <div className="lg:col-span-2 glass p-5">
                  <h2 className="text-base font-heading mb-1">Evolució anual</h2>
                  <p className="text-xs text-foreground-muted mb-3">Import executat per exercici (M EUR)</p>
                  <div className="flex">
                    {/* Y axis */}
                    <div className="flex flex-col justify-between text-[9px] tabular-nums text-foreground-subtle pr-1" style={{ height: "160px" }}>
                      {[...yTicks].reverse().map((t) => (
                        <span key={t}>{t > 0 ? `${(t / 1000).toFixed(0)}K` : "0"}</span>
                      ))}
                    </div>
                    {/* Bars */}
                    <div className="flex items-end gap-1 flex-1" style={{ height: "160px" }}>
                      {years.map((d) => {
                        const val = Number(d.total_executed);
                        const pct = (val / maxYearly) * 100;
                        const barH = Math.max(Math.round(pct * 1.5), 3);
                        const isSelected = d.fiscal_year === selectedYear;
                        return (
                          <Link
                            key={d.fiscal_year}
                            href={`/pressupostos?year=${d.fiscal_year}${baseParams ? `&${baseParams}` : ""}`}
                            className="flex-1 flex flex-col items-center justify-end group"
                            style={{ height: "100%" }}
                          >
                            <span className="text-[8px] tabular-nums text-foreground-muted mb-0.5">
                              {Math.round(val / 1e6 / 1000).toFixed(0)}K
                            </span>
                            <div
                              className={`w-full max-w-[28px] rounded-t transition-colors ${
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
                </div>

                {/* Donut chart: top receptors — wide */}
                <div className="lg:col-span-3 glass p-5">
                  <h2 className="text-base font-heading mb-1">Principals receptors ({selectedYear})</h2>
                  <p className="text-xs text-foreground-muted mb-4">{formatEuros(topTotal)} entre els {topList.length} principals ens</p>

                  <div className="flex flex-col sm:flex-row items-center gap-6">
                    {/* SVG Donut — larger */}
                    <div className="flex-shrink-0">
                      <svg viewBox="0 0 200 200" className="w-48 h-48">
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

                    {/* Legend — full names, no truncation */}
                    <div className="flex-1 space-y-2 min-w-0">
                      {donutSegments.map((seg, i) => (
                        seg.slug ? (
                          <Link
                            key={seg.slug}
                            href={`/entitat/${seg.slug}`}
                            className="flex items-start gap-2 text-xs hover:text-primary transition-colors"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-0.5"
                              style={{ backgroundColor: seg.color }}
                            />
                            <span className="flex-1 text-foreground-muted leading-tight">{seg.label}</span>
                            <span className="tabular-nums text-foreground whitespace-nowrap font-medium">{formatEuros(seg.value)}</span>
                          </Link>
                        ) : (
                          <div key="altres" className="flex items-start gap-2 text-xs">
                            <span
                              className="w-2.5 h-2.5 rounded-full flex-shrink-0 mt-0.5"
                              style={{ backgroundColor: seg.color }}
                            />
                            <span className="flex-1 text-foreground-subtle leading-tight">{seg.label}</span>
                            <span className="tabular-nums text-foreground-subtle whitespace-nowrap">{formatEuros(seg.value)}</span>
                          </div>
                        )
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              );
            })()}

            {/* Source */}
            <p className="text-[10px] text-foreground-muted mb-2">
              Font: <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Portal de dades obertes de Catalunya</a> — Execució pressupostària (despeses), tancament desembre
            </p>
          </div>
        </section>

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
            <p>Cost per contribuent: 4,05M declarants IRPF (AEAT 2024). Variació interanual: any seleccionat vs any anterior.</p>
            <p>Variació acumulada: compara amb el primer any amb import comparable (&gt;10% del valor actual). Quan un ens canvia de model de finançament, la comparació es fa des del primer any amb dades equivalents.</p>
            <p>Les transferències pressupostàries no s&apos;inclouen al scoring Menjòmetre.</p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
