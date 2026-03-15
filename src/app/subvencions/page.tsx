import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { RankingTable } from "@/components/ranking/RankingTable";
import { CategoryYearlyChart } from "@/components/ranking/CategoryYearlyChart";
import { AggregateYearlyChart } from "@/components/charts/AggregateYearlyChart";
import { TaxImpactCards } from "@/components/shared/TaxImpactCards";
import { RankingOptions } from "@/components/ranking/RankingOptions";
import { GrantsFilterBar } from "@/components/ranking/GrantsFilterBar";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Entity } from "@/types";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Subvencions — Registre d'entitats beneficiàries",
  description: "Consulta les 336.000 entitats beneficiàries de subvencions públiques a Catalunya. Ordena per import, puntuació Menjòmetre o departament.",
  openGraph: { title: "Subvencions | Menjòmetre" },
};

export const revalidate = 300; // Cache ranking for 5 minutes

const PAGE_SIZE = 50;

const TYPE_LABELS: Record<string, string> = {
  fundacions: "Fundacions",
  "tercer-sector": "Tercer Sector",
  observatoris: "Observatoris",
  premsa: "Premsa",
  persones: "Persones Fisiques",
};

interface Props {
  searchParams: Promise<{
    page?: string;
    sort?: string;
    order?: string;
    q?: string;
    department?: string;
    year?: string;
    purpose?: string;
    type?: string;
    accountability?: string;
    finalitat?: string;
  }>;
}

async function getRankingData(params: Awaited<Props["searchParams"]>) {
  const supabase = createServerClient();
  const page = parseInt(params.page ?? "1", 10);
  const sort = params.sort ?? "total_amount";
  const order = params.order ?? "desc";
  const query = params.q ?? "";
  const type = params.type ?? "";
  const accountability = params.accountability === "1";

  const RANKING_COLUMNS = "id, slug, name, cif, beneficiary_type, total_amount, total_grants, total_contracts, total_contract_amount, total_public_funds, menjometre_score, municipality, accountability_ratio, in_official_registry, files_accounts, grant_dependency_pct, first_grant_year, last_grant_year, is_tercer_sector, is_observatory, is_person";

  let dbQuery = supabase
    .from("entities")
    .select(RANKING_COLUMNS, { count: "planned" })
    .gt("total_grants", 0)
    .gt("total_amount", 0)
    .eq("is_anonymized", false);

  // Person filter: "persones" tab shows only persons, all other tabs exclude persons
  if (type === "persones") {
    dbQuery = dbQuery.eq("is_person", true);
  } else {
    dbQuery = dbQuery.eq("is_person", false);
  }

  // Accountability filter
  if (accountability) {
    dbQuery = dbQuery.not("accountability_ratio", "is", null);
  }

  // Type filter
  if (type === "fundacions") {
    dbQuery = dbQuery.ilike("name", "%FUNDACI%");
  } else if (type === "tercer-sector") {
    dbQuery = dbQuery.eq("is_tercer_sector", true);
  } else if (type === "observatoris") {
    dbQuery = dbQuery.eq("is_observatory", true);
  } else if (type === "premsa") {
    dbQuery = dbQuery.eq("is_premsa", true);
  }

  // Search filter
  if (query) {
    if (query.match(/^[A-Z]\d{7}[A-Z0-9]$/i)) {
      dbQuery = dbQuery.eq("cif", query.toUpperCase());
    } else {
      dbQuery = dbQuery.ilike("name", `%${query}%`);
    }
  }

  // Sort
  const ascending = order === "asc";
  dbQuery = dbQuery.order(sort, { ascending });

  // Pagination
  const from = (page - 1) * PAGE_SIZE;
  dbQuery = dbQuery.range(from, from + PAGE_SIZE - 1);

  const { data, count, error } = await dbQuery;

  if (error) {
    console.error("Ranking query error:", error);
    return { entities: [], totalCount: 0, page, totalPages: 0 };
  }

  return {
    entities: (data ?? []) as unknown as Entity[],
    totalCount: count ?? 0,
    page,
    totalPages: Math.ceil((count ?? 0) / PAGE_SIZE),
  };
}

async function getFilteredRankingData(params: Awaited<Props["searchParams"]>) {
  const supabase = createServerClient();
  const page = parseInt(params.page ?? "1", 10);
  const sort = params.sort ?? "total_amount";
  const order = params.order ?? "desc";
  const ascending = order === "asc";
  const offset = (page - 1) * PAGE_SIZE;

  const { data, error } = await supabase.rpc("search_grants_entities", {
    p_finalitat: params.finalitat || null,
    p_department: params.department || null,
    p_sort: sort === "total_grants" ? "total_grants" : sort === "name" ? "name" : "total_amount",
    p_ascending: ascending,
    p_limit: PAGE_SIZE,
    p_offset: offset,
  });

  if (error) {
    console.error("Filtered ranking query error:", error);
    return { entities: [], totalCount: 0, page, totalPages: 0 };
  }

  const rows = data ?? [];
  const totalCount = rows.length > 0 ? Number(rows[0].total_count) : 0;

  // Map RPC result to Entity-compatible shape
  const entities = rows.map((r: Record<string, unknown>) => ({
    id: r.entity_id,
    slug: r.slug,
    name: r.name,
    cif: r.cif,
    total_amount: Number(r.matched_amount),
    total_grants: Number(r.matched_grants),
    menjometre_score: r.menjometre_score ? Number(r.menjometre_score) : null,
    municipality: r.municipality,
    beneficiary_type: r.beneficiary_type,
    accountability_ratio: r.accountability_ratio ? Number(r.accountability_ratio) : null,
  })) as unknown as Entity[];

  return {
    entities,
    totalCount,
    page,
    totalPages: Math.ceil(totalCount / PAGE_SIZE),
  };
}

async function getFilterOptions() {
  const supabase = createServerClient();

  const [{ data: departments }, { data: years }] = await Promise.all([
    supabase.rpc("get_ranking_departments"),
    supabase.from("yearly_category_mv").select("year").order("year", { ascending: false }),
  ]);

  return {
    departments: (departments ?? []).map((d: { department: string }) => d.department),
    years: (years ?? []).map((y: { year: number }) => y.year),
  };
}

async function getGrantsFilterOptions() {
  const supabase = createServerClient();

  const [{ data: finalitats }, { data: departments }] = await Promise.all([
    supabase.rpc("get_finalitat_options"),
    supabase.rpc("get_department_options"),
  ]);

  return {
    finalitats: (finalitats ?? []).map((f: { finalitat: string; grant_count: number }) => ({
      value: f.finalitat,
      label: f.finalitat,
      count: Number(f.grant_count),
    })),
    departments: (departments ?? []).map((d: { department: string; grant_count: number }) => ({
      value: d.department,
      label: d.department,
      count: Number(d.grant_count),
    })),
  };
}

const TYPE_CATEGORY_KEY: Record<string, string> = {
  fundacions: "fundacions",
  "tercer-sector": "tercer_sector",
  observatoris: "observatoris",
  premsa: "premsa",
  persones: "persones",
};

async function getCategoryYearlyData(type: string) {
  if (!type || !TYPE_CATEGORY_KEY[type]) return [];

  const supabase = createServerClient();
  const { data } = await supabase.rpc("get_yearly_by_category");
  if (!data) return [];

  const key = TYPE_CATEGORY_KEY[type];
  return (data as Record<string, unknown>[])
    .map((row) => ({
      year: Number(row.year),
      amount: Number(row[key] ?? 0),
    }))
    .filter((d) => d.year >= 2016 && d.year <= new Date().getFullYear())
    .sort((a, b) => a.year - b.year);
}

async function getFilteredYearlyData(params: Awaited<Props["searchParams"]>) {
  const supabase = createServerClient();
  const { data } = await supabase.rpc("search_grants_yearly", {
    p_finalitat: params.finalitat || null,
    p_department: params.department || null,
  });
  if (!data) return [];

  return (data as { year: number; total_amount: number }[])
    .map((r) => ({
      year: Number(r.year),
      amount: Number(r.total_amount),
    }))
    .filter((d) => d.year >= 2016 && d.year <= new Date().getFullYear())
    .sort((a, b) => a.year - b.year);
}

const TYPE_TABS = [
  { key: "", label: "Totes" },
  { key: "fundacions", label: "Fundacions" },
  { key: "tercer-sector", label: "Tercer Sector" },
  { key: "observatoris", label: "Observatoris" },
  { key: "premsa", label: "Premsa" },
  { key: "persones", label: "Persones" },
];

export default async function RankingPage({ searchParams }: Props) {
  const params = await searchParams;
  const activeTypeParam = params.type ?? "";
  const hasKeywordFilter = !!(params.finalitat || params.department);

  // Fetch data: filtered path (RPC) vs standard path (entities table)
  const [ranking, filters, grantsFilters] = await Promise.all([
    hasKeywordFilter ? getFilteredRankingData(params) : getRankingData(params),
    getFilterOptions(),
    getGrantsFilterOptions(),
  ]);

  const activeType = activeTypeParam;
  const showAccountability = params.accountability === "1";
  const typeLabel = activeType && TYPE_LABELS[activeType]
    ? TYPE_LABELS[activeType]
    : "complet";

  // Chart data: filtered or standard
  let categoryYearlyData: { year: number; amount: number }[] = [];
  let aggregateYearlyData: { year: number; grantAmount: number; contractAmount: number }[] = [];

  if (hasKeywordFilter) {
    categoryYearlyData = await getFilteredYearlyData(params);
  } else if (activeType) {
    categoryYearlyData = await getCategoryYearlyData(activeType);
  } else {
    const supabase = createServerClient();
    const { data: yearlyTotals } = await supabase.rpc("get_yearly_totals");
    aggregateYearlyData = ((yearlyTotals ?? []) as { year: number; grant_amount: number; contract_amount: number }[]).map((r) => ({
      year: Number(r.year),
      grantAmount: Number(r.grant_amount),
      contractAmount: Number(r.contract_amount),
    })).filter((d) => d.year >= 2016 && d.year <= new Date().getFullYear());
  }

  // Tax metric: last 3 complete years (excluding current year)
  const currentYear = new Date().getFullYear();
  const taxLastYear = currentYear - 1;
  const taxFirstYear = currentYear - 3;
  let taxTotal = 0;

  if (categoryYearlyData.length > 0) {
    taxTotal = categoryYearlyData
      .filter((d) => d.year >= taxFirstYear && d.year <= taxLastYear)
      .reduce((sum, d) => sum + d.amount, 0);
  } else if (aggregateYearlyData.length > 0) {
    taxTotal = aggregateYearlyData
      .filter((d) => d.year >= taxFirstYear && d.year <= taxLastYear)
      .reduce((sum, d) => sum + d.grantAmount, 0);
  }

  // Filter label for chart
  const filterLabel = params.finalitat
    ? params.finalitat
    : params.department
      ? params.department
      : TYPE_LABELS[activeType] ?? activeType;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 overflow-x-hidden">
        <Breadcrumbs items={[
          { label: "Inici", href: "/" },
          { label: "Subvencions" },
        ]} />

        <div className="mb-6 mt-4">
          <h1 className="font-heading text-2xl sm:text-3xl font-bold">
            Registre d&apos;entitats <em className="italic">{typeLabel}</em>
          </h1>
          <p className="text-foreground-muted text-sm mt-1">
            {ranking.totalCount.toLocaleString("ca-ES")} {activeType === "persones" ? "persones fisiques" : "entitats"}
            {hasKeywordFilter ? " coincidents" : ""} · Dades acumulades
          </p>
        </div>

        {/* Single filter bar: Type tabs */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="relative flex-1 sm:flex-none">
            <div className="w-full sm:w-auto overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 sm:flex-wrap scrollbar-hide">
              {TYPE_TABS.map((tab) => {
                const isActive = activeType === tab.key;
                const href = tab.key
                  ? `/subvencions?type=${tab.key}`
                  : "/subvencions";
                return (
                  <a
                    key={tab.key}
                    href={href}
                    className={`glass-pill px-3 py-1.5 text-xs uppercase tracking-[0.1em] whitespace-nowrap ${
                      isActive
                        ? "glass-pill-active"
                        : "text-foreground-muted hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </a>
                );
              })}
            </div>
            <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-background to-transparent pointer-events-none sm:hidden" />
          </div>

          {/* Options dropdown */}
          <RankingOptions
            activeType={activeType}
            params={params}
            showAccountability={showAccountability}
          />
        </div>

        {/* Keyword filters */}
        <GrantsFilterBar
          finalitats={grantsFilters.finalitats}
          departments={grantsFilters.departments}
        />

        {/* Accountability Explainer */}
        {showAccountability && (
          <div className="glass-subtle p-5 mb-6 glass-in">
            <h3 className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mb-3">
              Dades de transparència — d&apos;on provenen?
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs text-foreground-muted">
              <div className="flex gap-2">
                <span className="text-primary font-bold mt-0.5">1</span>
                <div>
                  <p className="font-medium text-foreground mb-0.5">Registre d&apos;Entitats</p>
                  <p>
                    Consulta al{" "}
                    <a href="https://analisi.transparenciacatalunya.cat/d/y6fz-g3ff" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">
                      registre oficial
                    </a>{" "}
                    de la Generalitat per verificar si l&apos;entitat esta inscrita.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <span className="text-primary font-bold mt-0.5">2</span>
                <div>
                  <p className="font-medium text-foreground mb-0.5">Comptes anuals</p>
                  <p>
                    Revisa els{" "}
                    <a href="https://analisi.transparenciacatalunya.cat/d/tjhe-8syr" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">
                      comptes anuals
                    </a>{" "}
                    dipositats al portal de transparència de Catalunya.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <span className="text-primary font-bold mt-0.5">3</span>
                <div>
                  <p className="font-medium text-foreground mb-0.5">Dependència de subvencions</p>
                  <p>
                    Calcula quin percentatge dels ingressos de l&apos;entitat provenen de subvencions públiques.
                  </p>
                </div>
              </div>
            </div>
            <p className="text-xs text-foreground-subtle mt-3 pt-3 border-t border-white/30">
              Només {ranking.totalCount.toLocaleString("ca-ES")} entitats tenen dades de transparència disponibles.
              L&apos;índex de transparència (0-100) combina registre, comptes i dependència — més alt = més transparent.
            </p>
          </div>
        )}

        {/* Category Yearly Chart (type filter or keyword filter) */}
        {categoryYearlyData.length > 0 && (
          <CategoryYearlyChart
            data={categoryYearlyData}
            label={filterLabel}
          />
        )}

        {/* Aggregate Yearly Chart for "Totes" tab (no filters) */}
        {aggregateYearlyData.length > 0 && (
          <AggregateYearlyChart data={aggregateYearlyData} mode="grants-only" />
        )}

        {/* Tax Impact — last 3 complete years, excluding current year */}
        {taxTotal > 0 && (
          <div className="mb-6">
            <TaxImpactCards
              totalAmount={taxTotal}
              firstYear={taxFirstYear}
              lastYear={taxLastYear}
              contextLabel={activeType && TYPE_LABELS[activeType] ? TYPE_LABELS[activeType].toLowerCase() : "subvencions públiques"}
              variant="compact"
            />
          </div>
        )}

        {/* Cross-link to contracts */}
        <div className="glass-subtle p-4 mb-6 flex items-center justify-between glass-in">
          <p className="text-xs text-foreground-muted">
            Vols veure els contractes públics?
          </p>
          <Link
            href="/contractes"
            className="text-xs uppercase tracking-[0.12em] text-primary hover:text-primary-light font-semibold transition-colors"
          >
            Contractes →
          </Link>
        </div>

        <RankingTable
          entities={ranking.entities}
          totalCount={ranking.totalCount}
          currentPage={ranking.page}
          totalPages={ranking.totalPages}
          currentSort={params.sort ?? "total_amount"}
          currentOrder={(params.order as "asc" | "desc") ?? "desc"}
          currentQuery={params.q ?? ""}
          departments={filters.departments}
          years={filters.years}
          showAccountability={showAccountability}
          showCompensation={false}
        />
      </main>

      <Footer />
    </div>
  );
}
