import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import type { BudgetYearlyTotal, BudgetTopEntity } from "@/types";

export const revalidate = 300;

const PAGE_SIZE = 50;
const IRPF_DECLARANTS = 4_050_000;

export const metadata: Metadata = {
  title: "Pressupostos — Transferències de la Generalitat",
  description: "Transferències pressupostàries directes de la Generalitat de Catalunya a ens públics. Imports executats, evolució anual i cost per contribuent IRPF.",
  openGraph: {
    title: "Pressupostos | Menjòmetre",
    description: "Transferències pressupostàries de la Generalitat. Qui rep els diners dels contribuents?",
  },
};

interface Props {
  searchParams: Promise<{ page?: string; sort?: string; q?: string; year?: string }>;
}

function fmtEuros(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2).replace(".", ",")} B \u20AC`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(".", ",")} M \u20AC`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(0)} K \u20AC`;
  return `${n.toFixed(0)} \u20AC`;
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
  const page = Math.max(1, parseInt(params.page ?? "1", 10) || 1);
  const sort = params.sort ?? "total";
  const query = params.q ?? "";

  const supabase = createServerClient();

  // 1. Yearly totals via RPC
  const { data: yearlyTotals, error: ytError } = await supabase.rpc("get_budget_yearly_totals");
  if (ytError) console.error("Budget yearly totals error:", ytError.message);
  const years = (yearlyTotals ?? []) as BudgetYearlyTotal[];
  const availableYears = years.map(y => y.fiscal_year).reverse();
  const selectedYear = parseInt(params.year || String(availableYears[0] || 2025), 10);

  // 2. Single RPC call for ranking — slice top 10 for donut chart
  const { data: rankingData, error: rkError } = await supabase.rpc("get_budget_top_entities", {
    p_year: selectedYear,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
    ...(query ? { p_search: query } : {}),
  });
  if (rkError) console.error("Budget top entities error:", rkError.message);
  const ranking = (rankingData ?? []) as BudgetTopEntity[];

  // Donut uses top 10 from ranking (only meaningful on page 1 without search)
  const topList = (!query && page === 1) ? ranking.slice(0, 10) : [];
  const topTotal = topList.reduce((s, e) => s + Number(e.total_executed), 0);

  // Year stats
  const yearData = years.find(y => y.fiscal_year === selectedYear);
  const yearExecuted = yearData ? Number(yearData.total_executed) : 0;
  const yearEntityCount = yearData ? Number(yearData.entity_count) : 0;

  // Chart data
  const maxYearly = Math.max(...years.map(y => Number(y.total_executed)), 1);

  // Build filter params for links
  const baseParams = [
    query ? `q=${encodeURIComponent(query)}` : "",
    sort !== "total" ? `sort=${sort}` : "",
  ].filter(Boolean).join("&");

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

            {/* Stats for selected year */}
            <div className="flex flex-wrap gap-8 sm:gap-12 mb-10">
              <div>
                <div className="text-3xl sm:text-4xl font-heading text-primary tabular-nums">
                  {fmtEuros(yearExecuted)}
                </div>
                <div className="text-xs text-foreground-subtle uppercase tracking-[0.12em] mt-1">
                  Transferències {selectedYear}
                </div>
              </div>
              <div>
                <div className="text-3xl sm:text-4xl font-heading text-primary tabular-nums">
                  {fmtPerCapita(yearExecuted / IRPF_DECLARANTS)}
                </div>
                <div className="text-xs text-foreground-subtle uppercase tracking-[0.12em] mt-1">
                  Per contribuent IRPF
                </div>
              </div>
              <div>
                <div className="text-3xl sm:text-4xl font-heading tabular-nums">
                  {yearEntityCount.toLocaleString("ca-ES")}
                </div>
                <div className="text-xs text-foreground-subtle uppercase tracking-[0.12em] mt-1">
                  Ens receptors
                </div>
              </div>
            </div>

            {/* Charts row: Evolution + Donut */}
            {topList.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
                {/* Evolution bar chart */}
                <div className="lg:col-span-2 glass p-6">
                  <h2 className="text-base font-heading mb-1">Evolució anual</h2>
                  <p className="text-xs text-foreground-muted mb-4">Import total executat per exercici (B EUR)</p>
                  <div className="flex items-end gap-2 h-48">
                    {years.map((d) => {
                      const val = Number(d.total_executed);
                      const pct = (val / maxYearly) * 100;
                      const isSelected = d.fiscal_year === selectedYear;
                      return (
                        <Link
                          key={d.fiscal_year}
                          href={`/pressupostos?year=${d.fiscal_year}${baseParams ? `&${baseParams}` : ""}`}
                          className="flex-1 flex flex-col items-center gap-1 group"
                        >
                          <span className="text-[10px] tabular-nums text-foreground-muted opacity-0 group-hover:opacity-100 transition-opacity">
                            {(val / 1e9).toFixed(1)}B
                          </span>
                          <div
                            className={`w-full rounded-t transition-colors min-h-[4px] ${
                              isSelected ? "bg-primary" : "bg-primary/30 group-hover:bg-primary/60"
                            }`}
                            style={{ height: `${Math.max(pct, 2)}%` }}
                          />
                          <span className={`text-xs tabular-nums ${isSelected ? "text-primary font-semibold" : "text-foreground-muted"}`}>
                            {String(d.fiscal_year).slice(-2)}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>

                {/* Donut chart: top 10 for selected year */}
                <div className="glass p-6">
                  <h2 className="text-base font-heading mb-1">Top 10 receptors ({selectedYear})</h2>
                  <p className="text-xs text-foreground-muted mb-4">{fmtEuros(topTotal)} entre els 10 principals</p>

                  {/* SVG Donut */}
                  <div className="flex justify-center mb-4">
                    <svg viewBox="0 0 200 200" className="w-40 h-40">
                      {(() => {
                        let cumAngle = 0;
                        return topList.map((entity, i) => {
                          const pct = topTotal > 0 ? Number(entity.total_executed) / topTotal : 0;
                          const angle = pct * 360;
                          const startAngle = cumAngle;
                          cumAngle += angle;
                          const startRad = (startAngle - 90) * (Math.PI / 180);
                          const endRad = (startAngle + angle - 90) * (Math.PI / 180);
                          const r = 80;
                          const ir = 50;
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
                              key={entity.entity_slug}
                              d={d}
                              fill={DONUT_COLORS[i % DONUT_COLORS.length]}
                              opacity={0.85}
                              className="hover:opacity-100 transition-opacity"
                            >
                              <title>{entity.entity_name}: {fmtEuros(Number(entity.total_executed))}</title>
                            </path>
                          );
                        });
                      })()}
                    </svg>
                  </div>

                  {/* Legend */}
                  <div className="space-y-1.5">
                    {topList.slice(0, 7).map((entity, i) => (
                      <Link
                        key={entity.entity_slug}
                        href={`/entitat/${entity.entity_slug}`}
                        className="flex items-center gap-2 text-xs hover:text-primary transition-colors"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: DONUT_COLORS[i % DONUT_COLORS.length] }}
                        />
                        <span className="truncate flex-1 text-foreground-muted">{entity.entity_name}</span>
                        <span className="tabular-nums text-foreground whitespace-nowrap font-medium">{fmtEuros(Number(entity.total_executed))}</span>
                      </Link>
                    ))}
                    {topList.length > 7 && (
                      <p className="text-[10px] text-foreground-subtle pl-4">+ {topList.length - 7} més</p>
                    )}
                  </div>
                </div>
              </div>
            )}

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
            <>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-foreground-muted uppercase tracking-[0.1em] text-xs border-b border-black/10">
                      <th className="pb-3 pr-3 w-8">#</th>
                      <th className="pb-3 pr-3">
                        <div className="font-semibold text-foreground">Entitat</div>
                        <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                          Organisme receptor
                        </div>
                      </th>
                      <th className="pb-3 pr-3">
                        <div className="font-semibold text-foreground">Departament</div>
                        <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                          Organ que transfereix
                        </div>
                      </th>
                      <th className="pb-3 pr-3 text-right">
                        <div className="font-semibold text-foreground">Executat {selectedYear}</div>
                        <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                          Import obligacions reconegudes
                        </div>
                      </th>
                      <th className="pb-3 pr-3 text-right">
                        <div className="font-semibold text-foreground">Execució</div>
                        <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                          % executat vs aprovat
                        </div>
                      </th>
                      <th className="pb-3 text-right">
                        <div className="font-semibold text-foreground">&euro;/Contribuent</div>
                        <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                          Per declarant IRPF
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranking.map((entity, i) => {
                      const executed = Number(entity.total_executed);
                      const approved = Number(entity.total_approved);
                      const execPct = approved > 0 ? Math.round((executed / approved) * 100) : null;
                      const perCapita = executed / IRPF_DECLARANTS;
                      return (
                        <tr key={entity.entity_slug} className="border-b border-black/5 hover:bg-black/[0.02] transition-colors">
                          <td className="py-3.5 pr-3 text-foreground-muted tabular-nums text-xs">{(page - 1) * PAGE_SIZE + i + 1}</td>
                          <td className="py-3.5 pr-3">
                            <Link href={`/entitat/${entity.entity_slug}`} className="text-foreground hover:text-primary transition-colors font-medium">
                              {entity.entity_name}
                            </Link>
                            {entity.entity_cif && (
                              <span className="ml-2 text-[10px] text-foreground-subtle tabular-nums">{entity.entity_cif}</span>
                            )}
                          </td>
                          <td className="py-3.5 pr-3 text-foreground-muted text-xs">
                            {entity.department}
                          </td>
                          <td className="py-3.5 pr-3 text-right tabular-nums font-semibold">{fmtEuros(executed)}</td>
                          <td className="py-3.5 pr-3 text-right tabular-nums">
                            {execPct !== null ? (
                              <span className={execPct > 105 ? "text-primary font-medium" : "text-foreground-muted"}>
                                {execPct}%
                              </span>
                            ) : (
                              <span className="text-foreground-subtle">—</span>
                            )}
                          </td>
                          <td className="py-3.5 text-right tabular-nums text-foreground-muted">{fmtPerCapita(perCapita)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="sm:hidden space-y-2">
                {ranking.map((entity, i) => {
                  const executed = Number(entity.total_executed);
                  const approved = Number(entity.total_approved);
                  const execPct = approved > 0 ? Math.round((executed / approved) * 100) : null;
                  return (
                    <Link key={entity.entity_slug} href={`/entitat/${entity.entity_slug}`} className="block glass p-4 hover:bg-white/5 transition-colors">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-foreground-muted tabular-nums">{(page - 1) * PAGE_SIZE + i + 1}</span>
                        <span className="text-sm font-medium flex-1 truncate">{entity.entity_name}</span>
                        <span className="text-sm font-heading text-primary tabular-nums whitespace-nowrap">{fmtEuros(executed)}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs text-foreground-muted mt-1">
                        <span className="truncate">{entity.department}</span>
                        <span className="tabular-nums whitespace-nowrap ml-2">
                          {fmtPerCapita(executed / IRPF_DECLARANTS)}/contribuent
                          {execPct !== null && <span className="ml-2">{execPct}% exec.</span>}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {/* Pagination */}
              {(ranking.length === PAGE_SIZE || page > 1) && (
                <div className="flex justify-center gap-4 mt-6">
                  {page > 1 && (
                    <Link
                      href={`/pressupostos?year=${selectedYear}&page=${page - 1}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                      className="glass-pill px-4 py-2 text-sm text-foreground-muted hover:text-primary transition-colors"
                    >
                      &larr; Anterior
                    </Link>
                  )}
                  <span className="px-4 py-2 text-sm text-foreground-subtle">Pàgina {page}</span>
                  {ranking.length === PAGE_SIZE && (
                    <Link
                      href={`/pressupostos?year=${selectedYear}&page=${page + 1}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                      className="glass-pill px-4 py-2 text-sm text-foreground-muted hover:text-primary transition-colors"
                    >
                      Següent &rarr;
                    </Link>
                  )}
                </div>
              )}
            </>
          )}

          {/* Source box */}
          <div className="mt-8 p-4 glass-subtle text-xs text-foreground-muted max-w-3xl">
            <strong className="text-foreground">Font:</strong>{" "}
            <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">
              Execució mensual del pressupost de la Generalitat de Catalunya
            </a>{" "}
            (Portal de dades obertes). Transferències corrents i de capital. Tancament desembre de cada exercici.
            Cost per contribuent: 4,05M declarants IRPF (AEAT 2024).
            Les transferències pressupostàries no s&apos;inclouen al scoring Menjòmetre.
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
