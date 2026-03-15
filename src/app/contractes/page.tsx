import { createServerClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { ContractsRankingTable } from "@/components/ranking/ContractsRankingTable";
import { AggregateYearlyChart } from "@/components/charts/AggregateYearlyChart";
import { CategoryYearlyChart } from "@/components/ranking/CategoryYearlyChart";
import { ContractsFilterBar } from "@/components/ranking/ContractsFilterBar";
import type { Entity } from "@/types";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contractes públics — Adjudicataris",
  description: "Consulta les entitats adjudicatàries de contractes públics a Catalunya. Ordena per import, risc contractual o percentatge d'adjudicació directa.",
  openGraph: { title: "Contractes públics | Menjòmetre" },
};

export const revalidate = 300;

const PAGE_SIZE = 50;

const CONTRACT_TYPE_TABS = [
  { key: "", label: "Totes" },
  { key: "serveis", label: "Serveis" },
  { key: "obres", label: "Obres" },
  { key: "subministraments", label: "Subministraments" },
];

interface Props {
  searchParams: Promise<{
    page?: string;
    sort?: string;
    order?: string;
    q?: string;
    period?: string;
    type?: string;
    organ?: string;
    procedure?: string;
  }>;
}

async function getContractsRankingData(params: Awaited<Props["searchParams"]>) {
  const supabase = createServerClient();
  const page = parseInt(params.page ?? "1", 10);
  const sort = params.sort ?? "total_contract_amount";
  const order = params.order ?? "desc";
  const query = params.q ?? "";

  const COLUMNS = "id, slug, name, cif, total_contracts, total_contract_amount, total_public_funds, sole_source_count, sole_source_amount, sole_source_pct, fragmentation_risk, fragmentation_count, contract_risk_score, primary_organ, primary_contract_type, municipality, total_amount, total_grants, menjometre_score";

  let dbQuery = supabase
    .from("entities")
    .select(COLUMNS, { count: "planned" })
    .gt("total_contracts", 0)
    .eq("is_anonymized", false);

  // Search filter
  if (query) {
    if (query.match(/^[A-Z]\d{7}[A-Z0-9]$/i)) {
      dbQuery = dbQuery.eq("cif", query.toUpperCase());
    } else {
      dbQuery = dbQuery.ilike("name", `%${query}%`);
    }
  }

  // Contract type filter
  const contractType = params.type ?? "";
  if (contractType === "serveis") {
    dbQuery = dbQuery.eq("primary_contract_type", "Serveis");
  } else if (contractType === "obres") {
    dbQuery = dbQuery.eq("primary_contract_type", "Obres");
  } else if (contractType === "subministraments") {
    dbQuery = dbQuery.eq("primary_contract_type", "Subministraments");
  }

  // Sort
  const ascending = order === "asc";
  dbQuery = dbQuery.order(sort, { ascending });

  // Pagination
  const from = (page - 1) * PAGE_SIZE;
  dbQuery = dbQuery.range(from, from + PAGE_SIZE - 1);

  const { data, count, error } = await dbQuery;

  if (error) {
    console.error("Contracts ranking query error:", error);
    return { entities: [], totalCount: 0, page, totalPages: 0 };
  }

  return {
    entities: (data ?? []) as unknown as Entity[],
    totalCount: count ?? 0,
    page,
    totalPages: Math.ceil((count ?? 0) / PAGE_SIZE),
  };
}

async function getFilteredContractsRankingData(params: Awaited<Props["searchParams"]>) {
  const supabase = createServerClient();
  const page = parseInt(params.page ?? "1", 10);
  const sort = params.sort ?? "total_contract_amount";
  const order = params.order ?? "desc";
  const ascending = order === "asc";
  const offset = (page - 1) * PAGE_SIZE;

  const rpcSort = sort === "total_contracts" ? "total_contracts" : sort === "name" ? "name" : "total_amount";

  const { data, error } = await supabase.rpc("search_contracts_entities", {
    p_organ: params.organ || null,
    p_procedure: params.procedure || null,
    p_sort: rpcSort,
    p_ascending: ascending,
    p_limit: PAGE_SIZE,
    p_offset: offset,
  });

  if (error) {
    console.error("Filtered contracts ranking error:", error);
    return { entities: [], totalCount: 0, page, totalPages: 0 };
  }

  const rows = data ?? [];
  const totalCount = rows.length > 0 ? Number(rows[0].total_count) : 0;

  const entities = rows.map((r: Record<string, unknown>) => ({
    id: r.entity_id,
    slug: r.slug,
    name: r.name,
    cif: r.cif,
    total_contract_amount: Number(r.matched_amount),
    total_contracts: Number(r.matched_contracts),
    municipality: r.municipality,
    primary_contract_type: r.primary_contract_type,
  })) as unknown as Entity[];

  return {
    entities,
    totalCount,
    page,
    totalPages: Math.ceil(totalCount / PAGE_SIZE),
  };
}

async function getContractsFilterOptions() {
  const supabase = createServerClient();

  const [{ data: organs }, { data: procedures }] = await Promise.all([
    supabase.rpc("get_contract_organ_options"),
    supabase.rpc("get_contract_procedure_options"),
  ]);

  return {
    organs: (organs ?? []).map((o: { organ: string; contract_count: number }) => ({
      value: o.organ,
      label: o.organ,
      count: Number(o.contract_count),
    })),
    procedures: (procedures ?? []).map((p: { procedure_type: string; contract_count: number }) => ({
      value: p.procedure_type,
      label: p.procedure_type,
      count: Number(p.contract_count),
    })),
  };
}

export default async function ContractesPage({ searchParams }: Props) {
  const params = await searchParams;
  const activeType = params.type ?? "";
  const hasKeywordFilter = !!(params.organ || params.procedure);
  const supabase = createServerClient();

  // Map tab key to DB contract_type value
  const contractTypeMap: Record<string, string> = {
    serveis: "Serveis",
    obres: "Obres",
    subministraments: "Subministraments",
  };
  const rpcType = contractTypeMap[activeType] ?? null;

  const [ranking, yearlyResult, contractsFilters] = await Promise.all([
    hasKeywordFilter ? getFilteredContractsRankingData(params) : getContractsRankingData(params),
    hasKeywordFilter
      ? supabase.rpc("search_contracts_yearly", {
          p_organ: params.organ || null,
          p_procedure: params.procedure || null,
        })
      : supabase.rpc("get_contract_yearly_totals", { p_contract_type: rpcType }),
    getContractsFilterOptions(),
  ]);

  const rankingData = ranking;
  const yearlyTotals = yearlyResult.data;

  // Build chart data based on filter mode
  let contractYearlyData: { year: number; grantAmount: number; contractAmount: number }[] = [];
  let filteredYearlyData: { year: number; amount: number }[] = [];

  if (hasKeywordFilter) {
    filteredYearlyData = ((yearlyTotals ?? []) as { year: number; total_amount: number }[])
      .map((r) => ({
        year: Number(r.year),
        amount: Number(r.total_amount),
      }))
      .filter((d) => d.year >= 2016 && d.year <= new Date().getFullYear())
      .sort((a, b) => a.year - b.year);
  } else {
    contractYearlyData = ((yearlyTotals ?? []) as { year: number; contract_amount: number }[]).map((r) => ({
      year: Number(r.year),
      grantAmount: 0,
      contractAmount: Number(r.contract_amount),
    })).filter((d) => d.year >= 2016 && d.year <= new Date().getFullYear());
  }

  const filterLabel = params.organ
    ? params.organ
    : params.procedure
      ? params.procedure
      : "";

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 overflow-x-hidden">
        <Breadcrumbs items={[
          { label: "Inici", href: "/" },
          { label: "Contractes" },
        ]} />

        <div className="mb-6 mt-4">
          <h1 className="font-heading text-2xl sm:text-3xl font-bold">
            Contractes públics
          </h1>
          <p className="text-foreground-muted text-sm mt-1">
            {rankingData.totalCount.toLocaleString("ca-ES")} adjudicataris
            {hasKeywordFilter ? " coincidents" : ""} · Dades acumulades
          </p>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="relative flex-1 sm:flex-none">
            <div className="w-full sm:w-auto overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 sm:flex-wrap scrollbar-hide">
              {CONTRACT_TYPE_TABS.map((tab) => {
                const isActive = activeType === tab.key;
                const href = tab.key
                  ? `/contractes?type=${tab.key}`
                  : "/contractes";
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
        </div>

        {/* Keyword filters */}
        <ContractsFilterBar
          organs={contractsFilters.organs}
          procedures={contractsFilters.procedures}
        />

        {/* Filtered Yearly Chart */}
        {filteredYearlyData.length > 0 && (
          <CategoryYearlyChart
            data={filteredYearlyData}
            label={filterLabel}
          />
        )}

        {/* Aggregate Contracts Chart (no keyword filter) */}
        {contractYearlyData.length > 0 && (
          <AggregateYearlyChart data={contractYearlyData} mode="contracts-only" />
        )}

        {/* Cross-link to grants */}
        <div className="glass-subtle p-4 mb-6 flex items-center justify-between glass-in">
          <p className="text-xs text-foreground-muted">
            Vols veure les subvencions?
          </p>
          <Link
            href="/subvencions"
            className="text-xs uppercase tracking-[0.12em] text-primary hover:text-primary-light font-semibold transition-colors"
          >
            Subvencions →
          </Link>
        </div>

        <ContractsRankingTable
          entities={rankingData.entities}
          totalCount={rankingData.totalCount}
          currentPage={rankingData.page}
          totalPages={rankingData.totalPages}
          currentSort={params.sort ?? "total_contract_amount"}
          currentOrder={(params.order as "asc" | "desc") ?? "desc"}
          currentQuery={params.q ?? ""}
        />
      </main>

      <Footer />
    </div>
  );
}
