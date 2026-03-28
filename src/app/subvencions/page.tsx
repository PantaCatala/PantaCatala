import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { RankingTable } from "@/components/ranking/RankingTable";
import { CategoryYearlyChart } from "@/components/ranking/CategoryYearlyChart";
import { AggregateYearlyChart } from "@/components/charts/AggregateYearlyChart";
import { TaxImpactCards } from "@/components/shared/TaxImpactCards";
import { GrantsFilterBar } from "@/components/ranking/GrantsFilterBar";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";
import type { Entity } from "@/types";
import type { Metadata } from "next";

export const revalidate = 300; // Cache ranking for 5 minutes

const PAGE_SIZE = 50;

const TYPE_LABELS: Record<string, string> = {
  fundacions: "Fundacions",
  "tercer-sector": "Tercer Sector",
  observatoris: "Observatoris",
  premsa: "Premsa",
  "partits-sindicats": "Partits & Sindicats",
  administracions: "Administracions",
  persones: "Persones Fisiques",
  "next-generation": "Next Generation EU",
  lobby: "Grups d'Interès",
};

const TYPE_DESCRIPTIONS: Record<string, string> = {
  "partits-sindicats": "Quant reben partits polítics i sindicats en subvencions? Consulta imports, evolució i detall per entitat.",
  premsa: "Subvencions públiques a mitjans de comunicació a Catalunya. Imports, evolució i detall per entitat.",
  administracions: "Subvencions públiques a administracions a Catalunya.",
  "tercer-sector": "Subvencions públiques al tercer sector a Catalunya.",
  observatoris: "Subvencions públiques a observatoris a Catalunya.",
  fundacions: "Subvencions públiques a fundacions a Catalunya.",
  persones: "Subvencions públiques a persones físiques a Catalunya.",
  "next-generation": "Entitats beneficiàries de fons Next Generation EU (PRTR) a Catalunya. Imports, evolució i detall per entitat.",
  lobby: "Entitats registrades al Registre de Grups d'Interès de Catalunya (Llei 19/2014). Subvencions i contractes rebuts en relació als fons declarats al registre.",
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams;
  const type = params.type ?? "";
  const typeLabel = TYPE_LABELS[type];
  const hasType = !!typeLabel;

  const title = hasType
    ? `${typeLabel} — Subvencions`
    : "Subvencions — Registre d'entitats beneficiàries";
  const description = hasType
    ? TYPE_DESCRIPTIONS[type] || `Subvencions públiques: ${typeLabel}. Consulta imports, evolució i detall per entitat.`
    : "Consulta les 336.000 entitats beneficiàries de subvencions públiques a Catalunya. Ordena per import, puntuació Menjòmetre o departament.";

  const ogImage = hasType
    ? `/api/og/ranking?type=${type}`
    : "/opengraph-image";

  return {
    title,
    description,
    openGraph: {
      title: hasType ? `${typeLabel} | Menjòmetre` : "Subvencions | Menjòmetre",
      description,
      images: [{ url: ogImage, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: hasType ? `${typeLabel} | Menjòmetre` : "Subvencions | Menjòmetre",
      description,
      images: [ogImage],
    },
  };
}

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
  const order = "desc";
  const query = params.q ?? "";
  const type = params.type ?? "";
  const accountability = params.accountability === "1";

  const RANKING_COLUMNS = "id, slug, name, cif, beneficiary_type, total_amount, total_grants, total_contracts, total_contract_amount, total_public_funds, menjometre_score, municipality, accountability_ratio, in_official_registry, files_accounts, grant_dependency_pct, first_grant_year, last_grant_year, is_tercer_sector, is_observatory, is_person, is_partit_sindicat, is_public_admin, is_lobby, lobby_declared_funds, lobby_declared_year";

  let dbQuery = supabase
    .from("entities")
    .select(RANKING_COLUMNS, { count: "exact" })
    .gt("total_grants", 0)
    .gte("total_amount", 1000)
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
  } else if (type === "partits-sindicats") {
    dbQuery = dbQuery.eq("is_partit_sindicat", true);
  } else if (type === "administracions") {
    dbQuery = dbQuery.eq("is_public_admin", true);
  } else if (type === "next-generation") {
    dbQuery = dbQuery.eq("is_next_generation", true);
  } else if (type === "lobby") {
    dbQuery = dbQuery.eq("is_lobby", true);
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
  const ascending = false;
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
  const order = "desc";
  const ascending = false;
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
  "partits-sindicats": "partits_sindicats",
  administracions: "administracions",
  persones: "persones",
};

async function getCategoryYearlyData(type: string) {
  if (!type || !TYPE_CATEGORY_KEY[type]) return [];

  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_yearly_by_category");
  if (error) {
    console.error("get_yearly_by_category RPC error:", error);
    return [];
  }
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

const TYPE_TABS = [
  { key: "", label: "Totes" },
  { key: "fundacions", label: "Fundacions" },
  { key: "tercer-sector", label: "Tercer Sector" },
  { key: "observatoris", label: "Observatoris" },
  { key: "premsa", label: "Premsa" },
  { key: "partits-sindicats", label: "Partits & Sindicats" },
  { key: "administracions", label: "Administracions" },
  { key: "next-generation", label: "Next Generation EU" },
  { key: "lobby", label: "Grups d'Interès" },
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

  // Chart data: always global or by type (never filtered by keywords)
  let categoryYearlyData: { year: number; amount: number }[] = [];
  let aggregateYearlyData: { year: number; grantAmount: number; contractAmount: number }[] = [];

  if (activeType) {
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
  const filterLabel = TYPE_LABELS[activeType] ?? activeType;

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
            Top 100 per Score Menjometre
          </h1>
          <p className="text-foreground-muted text-sm mt-1">
            {ranking.totalCount.toLocaleString("ca-ES")} {activeType === "persones" ? "persones fisiques" : "entitats"}
            {hasKeywordFilter ? " coincidents" : ""} · Dades acumulades
          </p>
        </div>

        {/* Category Yearly Chart (type filter) */}
        {categoryYearlyData.length > 0 && (
          <CategoryYearlyChart
            data={categoryYearlyData}
            label={filterLabel}
          />
        )}

        {/* Aggregate Yearly Chart for "Totes" (no type) */}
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
              aggregateTotal={
                categoryYearlyData.length > 0
                  ? categoryYearlyData.reduce((sum, d) => sum + d.amount, 0)
                  : aggregateYearlyData.length > 0
                    ? aggregateYearlyData.reduce((sum, d) => sum + d.grantAmount, 0)
                    : undefined
              }
              aggregateLabel={activeType && TYPE_LABELS[activeType] ? `total ${TYPE_LABELS[activeType].toLowerCase()}` : "total subvencions"}
            />
          </div>
        )}

        {/* Cross-links: contracts + individual records explorer */}
        <div className="glass-subtle p-4 mb-6 flex flex-wrap items-center justify-between gap-3 glass-in">
          <p className="text-xs text-foreground-muted">
            Vols veure els contractes públics?
          </p>
          <div className="flex items-center gap-4">
            <Link
              href="/contractes"
              className="text-xs uppercase tracking-[0.12em] text-primary hover:text-primary-light font-semibold transition-colors"
            >
              Contractes →
            </Link>
            <Link
              href="/explorer?tab=subvencions"
              className="glass-pill px-3 py-1.5 text-xs text-primary hover:bg-white/60 transition-colors"
            >
              Cerca subvencions individuals →
            </Link>
          </div>
        </div>

        {/* Unified filter bar */}
        <GrantsFilterBar
          finalitats={grantsFilters.finalitats}
          departments={grantsFilters.departments}
          typeOptions={TYPE_TABS}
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

        <RankingTable
          entities={ranking.entities}
          totalCount={ranking.totalCount}
          currentPage={ranking.page}
          totalPages={ranking.totalPages}
          currentSort={params.sort ?? "total_amount"}
          currentOrder={"desc"}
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
