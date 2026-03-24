import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";

export const revalidate = 300;

const PAGE_SIZE = 50;
const IRPF_DECLARANTS = 4_050_000;

export const metadata: Metadata = {
  title: "Pressupostos — Transferències de la Generalitat",
  description:
    "Consulta les transferències pressupostàries directes de la Generalitat de Catalunya a ens públics. Imports executats, evolució anual i cost per contribuent IRPF.",
  openGraph: {
    title: "Pressupostos | Menjòmetre",
    description: "Transferències pressupostàries de la Generalitat. Qui rep els diners dels contribuents?",
  },
};

interface Props {
  searchParams: Promise<{
    page?: string;
    sort?: string;
    q?: string;
    year?: string;
  }>;
}

function formatEuros(amount: number): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(2).replace(".", ",")} B €`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1).replace(".", ",")} M €`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)} K €`;
  return `${amount.toFixed(0)} €`;
}

function formatPerCapita(amount: number): string {
  return amount.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
}

export default async function PressupostosPage({ searchParams }: Props) {
  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page ?? "1", 10) || 1);
  const sort = params.sort ?? "total_budget_transfers";
  const query = params.q ?? "";
  const yearFilter = params.year ?? "";

  const supabase = createServerClient();

  // Get entities with budget transfers
  let dbQuery = supabase
    .from("entities")
    .select("id, slug, name, cif, total_budget_transfers, is_public_entity", { count: "exact" })
    .gt("total_budget_transfers", 0)
    .eq("is_anonymized", false);

  if (query) {
    dbQuery = dbQuery.ilike("name", `%${query}%`);
  }

  dbQuery = dbQuery.order(sort === "name" ? "name" : "total_budget_transfers", { ascending: sort === "name" });

  const from = (page - 1) * PAGE_SIZE;
  dbQuery = dbQuery.range(from, from + PAGE_SIZE - 1);

  const [{ data: entities, count }, { data: yearlyData }] = await Promise.all([
    dbQuery,
    // Get yearly totals for chart
    supabase
      .from("budget_transfers")
      .select("fiscal_year, executed_amount")
  ]);

  const totalPages = Math.ceil((count ?? 0) / PAGE_SIZE);
  const entityCount = count ?? 0;

  // Aggregate yearly totals from raw data (since we can't use SQL aggregates via PostgREST here)
  const yearlyTotals = new Map<number, number>();
  for (const row of (yearlyData ?? []) as { fiscal_year: number; executed_amount: number }[]) {
    yearlyTotals.set(row.fiscal_year, (yearlyTotals.get(row.fiscal_year) || 0) + (row.executed_amount || 0));
  }
  const chartData = Array.from(yearlyTotals.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, amount]) => ({ year, amount }));

  const availableYears = chartData.map(d => d.year).reverse();
  const maxChartAmount = Math.max(...chartData.map(d => d.amount), 1);

  // Build query params string
  const filterParams = [
    query ? `q=${encodeURIComponent(query)}` : "",
    yearFilter ? `year=${yearFilter}` : "",
    sort !== "total_budget_transfers" ? `sort=${sort}` : "",
  ].filter(Boolean).join("&");
  const filterSuffix = filterParams ? `&${filterParams}` : "";

  return (
    <>
      <Header />
      <main className="min-h-[calc(100vh-12rem)]">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-b from-background via-background/95 to-background/80" />
          <div className="relative max-w-7xl mx-auto px-4 py-12 sm:py-16">
            <Breadcrumbs items={[{ label: "Pressupostos" }]} />
            <h1 className="text-3xl sm:text-4xl font-heading mt-4 mb-3">
              Pressupostos de la Generalitat
            </h1>
            <p className="text-foreground-muted text-sm sm:text-base max-w-2xl mb-8">
              Transferències pressupostàries directes a ens públics: universitats,
              hospitals, transport, mitjans de comunicació i altres organismes.
              Dades de l&apos;execució pressupostària oficial.
            </p>

            {/* Stats */}
            <div className="flex flex-wrap gap-6 sm:gap-10 mb-8">
              <div>
                <div className="text-2xl sm:text-3xl font-heading text-primary tabular-nums">
                  {entityCount.toLocaleString("ca-ES")}
                </div>
                <div className="text-[11px] text-foreground-subtle uppercase tracking-[0.15em] mt-1">
                  Ens receptors
                </div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-heading text-primary tabular-nums">
                  2014–2025
                </div>
                <div className="text-[11px] text-foreground-subtle uppercase tracking-[0.15em] mt-1">
                  Cobertura temporal
                </div>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-heading text-primary tabular-nums">
                  {chartData.length > 0 ? formatEuros(chartData[chartData.length - 1].amount) : "—"}
                </div>
                <div className="text-[11px] text-foreground-subtle uppercase tracking-[0.15em] mt-1">
                  Transferències {chartData.length > 0 ? chartData[chartData.length - 1].year : ""}
                </div>
              </div>
            </div>

            {/* Yearly evolution chart */}
            {chartData.length > 0 && (
              <div className="glass p-6 mb-4">
                <h2 className="text-sm font-heading mb-1">Evolució anual de les transferències</h2>
                <p className="text-xs text-foreground-muted mb-4">Import total executat per exercici fiscal (tancament desembre)</p>
                <div className="flex items-end gap-1 sm:gap-2 h-40">
                  {chartData.map((d) => {
                    const pct = (d.amount / maxChartAmount) * 100;
                    return (
                      <div key={d.year} className="flex-1 flex flex-col items-center gap-1">
                        <span className="text-[9px] tabular-nums text-foreground-muted hidden sm:block">
                          {formatEuros(d.amount)}
                        </span>
                        <div
                          className="w-full bg-primary/80 rounded-t-sm hover:bg-primary transition-colors min-h-[2px]"
                          style={{ height: `${Math.max(pct, 1)}%` }}
                          title={`${d.year}: ${formatEuros(d.amount)}`}
                        />
                        <span className="text-[10px] tabular-nums text-foreground-muted">
                          {String(d.year).slice(-2)}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-foreground-subtle mt-3">
                  Font: <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">Portal de dades obertes de Catalunya</a> — Execució mensual del pressupost de la Generalitat (despeses)
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Filters */}
        <section className="max-w-7xl mx-auto px-4 pb-4">
          <form method="GET" action="/pressupostos" className="flex flex-wrap gap-2 items-center">
            <input
              type="text"
              name="q"
              defaultValue={query}
              placeholder="Cercar per nom d'entitat..."
              className="glass-pill px-3 py-2 text-sm bg-transparent text-foreground placeholder-foreground-subtle w-full sm:w-72"
            />
            <select
              name="year"
              defaultValue={yearFilter}
              className="glass-pill px-3 py-2 text-sm bg-transparent text-foreground cursor-pointer"
            >
              <option value="">Tots els exercicis</option>
              {availableYears.map(y => (
                <option key={y} value={String(y)}>{y}</option>
              ))}
            </select>
            <button
              type="submit"
              className="glass-pill px-4 py-2 text-sm text-primary font-medium hover:bg-primary/5"
            >
              Cercar
            </button>
            {(query || yearFilter) && (
              <Link href="/pressupostos" className="text-xs text-foreground-muted hover:text-foreground">
                Netejar filtres
              </Link>
            )}
          </form>
        </section>

        {/* Ranking Table */}
        <section className="max-w-7xl mx-auto px-4 pb-16">
          {!entities || entities.length === 0 ? (
            <p className="text-center text-foreground-muted py-16">Cap entitat trobada.</p>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-foreground-muted uppercase tracking-[0.1em] text-xs border-b border-black/10">
                      <th className="pb-3 pr-3 w-8">#</th>
                      <th className="pb-3 pr-3">
                        <div className="font-semibold text-foreground">Entitat</div>
                        <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                          Organisme receptor de la transferència
                        </div>
                      </th>
                      <th className="pb-3 pr-3 text-right">
                        <div className="font-semibold text-foreground">Pressupost rebut</div>
                        <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                          Total executat (acumulat)
                        </div>
                      </th>
                      <th className="pb-3 pr-3 text-right">
                        <div className="font-semibold text-foreground">€/contribuent</div>
                        <div className="text-[9px] normal-case tracking-normal text-foreground-muted/80 mt-0.5 font-normal">
                          Cost acumulat per declarant IRPF
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {entities.map((entity, i) => {
                      const rank = from + i + 1;
                      const perCapita = (entity.total_budget_transfers || 0) / IRPF_DECLARANTS;
                      return (
                        <tr
                          key={entity.id}
                          className="border-b border-black/5 hover:bg-black/[0.02] transition-colors"
                        >
                          <td className="py-3 pr-3 text-foreground-muted tabular-nums text-xs">{rank}</td>
                          <td className="py-3 pr-3">
                            <Link
                              href={`/entitat/${entity.slug}`}
                              className="text-foreground hover:text-primary transition-colors font-medium"
                            >
                              {entity.name}
                            </Link>
                            {entity.cif && (
                              <span className="text-xs text-foreground-muted ml-2">{entity.cif}</span>
                            )}
                          </td>
                          <td className="py-3 pr-3 text-right tabular-nums font-semibold text-foreground">
                            {formatEuros(entity.total_budget_transfers || 0)}
                          </td>
                          <td className="py-3 pr-3 text-right tabular-nums text-foreground-muted">
                            {formatPerCapita(perCapita)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile stacked cards */}
              <div className="sm:hidden space-y-3">
                {entities.map((entity, i) => {
                  const rank = from + i + 1;
                  const perCapita = (entity.total_budget_transfers || 0) / IRPF_DECLARANTS;
                  return (
                    <Link
                      key={entity.id}
                      href={`/entitat/${entity.slug}`}
                      className="block glass p-4 hover:bg-white/5 transition-colors"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-foreground-muted">{rank}</span>
                        <span className="text-sm font-medium flex-1 truncate">{entity.name}</span>
                        <span className="text-sm font-heading text-primary tabular-nums whitespace-nowrap">
                          {formatEuros(entity.total_budget_transfers || 0)}
                        </span>
                      </div>
                      <div className="text-xs text-foreground-muted mt-1">
                        {formatPerCapita(perCapita)} per contribuent IRPF
                      </div>
                    </Link>
                  );
                })}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between mt-8 pt-6 border-t border-black/10">
                  <p className="text-xs text-foreground-muted uppercase tracking-[0.1em]">
                    Pàgina {page} de {totalPages} · {entityCount.toLocaleString("ca-ES")} entitats
                  </p>
                  <div className="flex gap-2">
                    {page > 1 && (
                      <Link href={`/pressupostos?page=${page - 1}${filterSuffix}`} className="glass-pill text-xs text-primary px-3 py-1.5">
                        Anterior
                      </Link>
                    )}
                    {page < totalPages && (
                      <Link href={`/pressupostos?page=${page + 1}${filterSuffix}`} className="glass-pill text-xs text-primary px-3 py-1.5">
                        Següent
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Source */}
          <div className="mt-8 p-4 glass-subtle text-xs text-foreground-muted max-w-3xl">
            <strong className="text-foreground">Font:</strong>{" "}
            <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Execuci-mensual-del-pressupost-de-la-Generalitat-d/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">
              Execució mensual del pressupost de la Generalitat de Catalunya — Despeses
            </a>{" "}
            (Portal de dades obertes). Inclou transferències corrents i de capital. Imports corresponents al tancament de desembre de cada exercici.
            El cost per contribuent es calcula sobre 4,05M declarants IRPF a Catalunya (AEAT 2024).
            Les transferències pressupostàries no s&apos;inclouen al scoring Menjòmetre, ja que són finançament estructural, no discrecional.
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
