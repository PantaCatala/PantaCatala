import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Metadata } from "next";
import { formatEuros } from "@/lib/utils";

export const revalidate = 300;

const PAGE_SIZE = 50;

export const metadata: Metadata = {
  title: "Càrrecs públics — Directius del sector públic",
  description:
    "Ranking de directius i alts càrrecs del sector públic de Catalunya, ordenats per fons públics gestionats. Salaris, posicions i entitats vinculades.",
  openGraph: {
    title: "Càrrecs públics | Menjòmetre",
    description:
      "Qui gestiona els fons públics? Directius del sector públic de Catalunya amb salaris i entitats.",
  },
};

interface CarrecRow {
  politician_id: string;
  person_name: string;
  position: string;
  department: string;
  entity_name: string | null;
  entity_slug: string | null;
  salary_eur: number | null;
  /** NULL = no linked entity. */
  total_public_funds_managed: number | null;
  source: string;
  is_active: boolean;
  total_count: number;
}

interface Props {
  searchParams: Promise<{ page?: string; q?: string }>;
}

function displayName(name: string): string {
  if (name !== name.toUpperCase() || name.length <= 3) return name;
  return name
    .toLowerCase()
    .replace(/(^|\s|'|-)\p{L}/gu, (c) => c.toUpperCase())
    .replace(/\b(De|Del|Dels|La|Les|El|Els|D|L|I)\b/g, (m) => m.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase());
}

function formatDepartment(dept: string): string {
  // Extract just the entity name before the first '('
  const idx = dept.indexOf("(");
  if (idx > 0) return dept.slice(0, idx).trim();
  return dept;
}

export default async function CarrecsPage({ searchParams }: Props) {
  const params = await searchParams;
  const page = Math.max(1, parseInt(params.page ?? "1", 10) || 1);
  const query = params.q ?? "";

  const supabase = createServerClient();

  const { data, error } = await supabase.rpc("get_carrecs_ranking", {
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
    ...(query.length >= 2 ? { p_search: query } : {}),
  });

  if (error) console.error("Carrecs ranking error:", error.message);

  const rows = (data ?? []) as CarrecRow[];
  const totalCount = rows.length > 0 ? Number(rows[0].total_count) : 0;
  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  // Derive simple stats from the result
  const totalSalary = rows.reduce((s, r) => s + (r.salary_eur ?? 0), 0);

  return (
    <>
      <Header />
      <main className="min-h-[calc(100vh-12rem)]">
        <section className="relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-b from-background via-background/95 to-background/80" />
          <div className="relative max-w-7xl mx-auto px-4 py-10 sm:py-14">
            <Breadcrumbs items={[{ label: "Càrrecs públics" }]} />

            <h1 className="text-3xl sm:text-4xl font-heading mt-4 mb-2">
              Càrrecs públics
            </h1>
            <p className="text-foreground-muted text-sm max-w-2xl mb-8">
              Directius i alts càrrecs del sector públic de Catalunya. Ordenats per fons públics gestionats per les entitats on figuren com a directiu/a.
            </p>

            {/* Stats */}
            <div className="flex flex-wrap gap-8 sm:gap-12 mb-10">
              <div>
                <div className="text-3xl sm:text-4xl font-heading tabular-nums">
                  {totalCount.toLocaleString("ca-ES")}
                </div>
                <div className="text-xs text-foreground-subtle uppercase tracking-[0.12em] mt-1">
                  Càrrecs registrats
                </div>
              </div>
            </div>

            {/* Search */}
            <form method="GET" action="/carrecs" className="mb-8 flex gap-3 max-w-lg">
              <input
                type="text"
                name="q"
                defaultValue={query}
                placeholder="Cerca per nom..."
                className="flex-1 glass px-4 py-2.5 text-sm outline-none focus:ring-2 ring-primary/40 rounded-lg"
              />
              <button
                type="submit"
                className="px-5 py-2.5 text-sm font-medium bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors"
              >
                Cerca
              </button>
              {query && (
                <Link
                  href="/carrecs"
                  className="px-4 py-2.5 text-sm text-foreground-muted hover:text-primary transition-colors"
                >
                  Netejar
                </Link>
              )}
            </form>

            {/* Desktop table */}
            <div className="hidden sm:block glass overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="glass-subtle text-foreground-subtle uppercase tracking-[0.1em] text-left">
                    <th className="px-4 py-3 w-8">#</th>
                    <th className="px-4 py-3">Nom</th>
                    <th className="px-4 py-3">Posició</th>
                    <th className="px-4 py-3">Entitat</th>
                    <th className="px-4 py-3 text-right">Salari</th>
                    <th className="px-4 py-3 text-right">Fons gestionats</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const rank = (page - 1) * PAGE_SIZE + i + 1;
                    return (
                      <tr
                        key={row.politician_id}
                        className="border-t border-white/20 hover:bg-white/30 transition-colors"
                      >
                        <td className="px-4 py-3 text-foreground-subtle tabular-nums">
                          {rank}
                        </td>
                        <td className="px-4 py-3 font-medium">
                          <Link
                            href={`/politics/representant/${row.politician_id}`}
                            className="hover:text-primary transition-colors"
                          >
                            {displayName(row.person_name)}
                          </Link>
                        </td>
                        <td className="px-4 py-3 text-foreground-muted max-w-[200px] truncate">
                          {row.position}
                        </td>
                        <td className="px-4 py-3">
                          {row.entity_slug ? (
                            <Link
                              href={`/entitat/${row.entity_slug.toLowerCase()}`}
                              className="hover:text-primary transition-colors"
                            >
                              {row.entity_name ?? formatDepartment(row.department)}
                            </Link>
                          ) : (
                            <span className="text-foreground-subtle">
                              {formatDepartment(row.department)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {row.salary_eur
                            ? `${Math.round(row.salary_eur / 1000)}K\u00A0\u20AC`
                            : "—"}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums font-medium">
                          {row.total_public_funds_managed != null && row.total_public_funds_managed > 0
                            ? formatEuros(row.total_public_funds_managed)
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-foreground-muted">
                        {query ? `Cap resultat per "${query}"` : "No hi ha dades disponibles"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="sm:hidden space-y-2">
              {rows.map((row, i) => {
                const rank = (page - 1) * PAGE_SIZE + i + 1;
                return (
                  <div key={row.politician_id} className="glass p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-foreground-subtle text-xs mr-2">{rank}.</span>
                        <Link
                          href={`/politics/representant/${row.politician_id}`}
                          className="font-heading text-sm font-medium hover:text-primary transition-colors"
                        >
                          {displayName(row.person_name)}
                        </Link>
                        <p className="text-xs text-foreground-muted mt-0.5 truncate">
                          {row.position}
                        </p>
                        {row.entity_slug ? (
                          <Link
                            href={`/entitat/${row.entity_slug.toLowerCase()}`}
                            className="text-xs text-foreground-subtle hover:text-primary transition-colors block mt-0.5 truncate"
                          >
                            {row.entity_name ?? formatDepartment(row.department)}
                          </Link>
                        ) : (
                          <p className="text-xs text-foreground-subtle mt-0.5 truncate">
                            {formatDepartment(row.department)}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm tabular-nums font-heading font-medium">
                          {row.total_public_funds_managed != null && row.total_public_funds_managed > 0
                            ? formatEuros(row.total_public_funds_managed)
                            : "—"}
                        </div>
                        <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.08em]">
                          Fons gestionats
                        </div>
                        {row.salary_eur && (
                          <div className="text-xs text-foreground-muted mt-1 tabular-nums">
                            {Math.round(row.salary_eur / 1000)}K&nbsp;&euro;/any
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
              {rows.length === 0 && (
                <div className="glass p-8 text-center text-foreground-muted text-sm">
                  {query ? `Cap resultat per "${query}"` : "No hi ha dades disponibles"}
                </div>
              )}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-4 mt-8">
                {page > 1 && (
                  <Link
                    href={`/carrecs?page=${page - 1}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                    className="px-4 py-2 text-sm glass hover:text-primary transition-colors rounded-lg"
                  >
                    &larr; Anterior
                  </Link>
                )}
                <span className="text-xs text-foreground-muted tabular-nums">
                  Pàgina {page} de {totalPages}
                </span>
                {page < totalPages && (
                  <Link
                    href={`/carrecs?page=${page + 1}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
                    className="px-4 py-2 text-sm glass hover:text-primary transition-colors rounded-lg"
                  >
                    Següent &rarr;
                  </Link>
                )}
              </div>
            )}

            {/* Footnote */}
            <div className="mt-10 glass-subtle p-4 text-xs text-foreground-muted leading-relaxed max-w-3xl">
              <strong>Fons públics gestionats:</strong> import total de subvencions, contractes i transferències
              pressupostàries de les entitats on la persona figura com a directiu/a.
              Font: Portal de dades obertes de Catalunya (datasets 62n8-i8x7, s9xt-n979, ybgg-dgi6, ajns-4mi7).
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
