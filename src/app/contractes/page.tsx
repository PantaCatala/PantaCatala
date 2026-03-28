import { createServerClient } from "@/lib/supabase/server";
import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { ContractsRankingTable } from "@/components/ranking/ContractsRankingTable";
import { OrganRankingTable } from "@/components/ranking/OrganRankingTable";
import type { OrganRow } from "@/components/ranking/OrganRankingTable";
import { AggregateYearlyChart } from "@/components/charts/AggregateYearlyChart";
import { CategoryYearlyChart } from "@/components/ranking/CategoryYearlyChart";
import { ContractsFilterBar } from "@/components/ranking/ContractsFilterBar";
import type { Entity } from "@/types";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contractes públics — Adjudicataris",
  description: "Consulta les entitats adjudicatàries de contractes públics a Catalunya. Ordena per import, risc contractual o percentatge d'adjudicació directa.",
  openGraph: {
    title: "Contractes públics | Menjòmetre",
    description: "Consulta les entitats adjudicatàries de contractes públics a Catalunya.",
    images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Contractes públics | Menjòmetre",
    description: "Consulta les entitats adjudicatàries de contractes públics a Catalunya.",
    images: ["/opengraph-image"],
  },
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
    cpv?: string;
    vista?: string;
    semaphore?: string;
  }>;
}

async function getContractsRankingData(params: Awaited<Props["searchParams"]>) {
  const supabase = createServerClient();
  const page = parseInt(params.page ?? "1", 10);
  const sort = params.sort ?? "total_contract_amount";
  const order = "desc";
  const query = params.q ?? "";

  const COLUMNS = "id, slug, name, cif, total_contracts, total_contract_amount, total_public_funds, sole_source_count, sole_source_amount, sole_source_pct, fragmentation_risk, fragmentation_count, contract_risk_score, primary_organ, primary_contract_type, municipality, total_amount, total_grants, menjometre_score";

  let dbQuery = supabase
    .from("entities")
    .select(COLUMNS, { count: "planned" })
    .gt("total_contracts", 0)
    .gte("total_contract_amount", 1000)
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
  const ascending = false;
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
  const order = "desc";
  const ascending = false;
  const offset = (page - 1) * PAGE_SIZE;

  const rpcSort = sort === "total_contracts" ? "total_contracts" : sort === "name" ? "name" : "total_amount";

  const { data, error } = await supabase.rpc("search_contracts_entities", {
    p_organ: params.organ || null,
    p_procedure: params.procedure || null,
    p_cpv: params.cpv || null,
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

  const [{ data: organs }, { data: procedures }, { data: cpvs }] = await Promise.all([
    supabase.rpc("get_contract_organ_options"),
    supabase.rpc("get_contract_procedure_options"),
    supabase.rpc("get_cpv_options"),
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
    cpvOptions: (cpvs ?? []).map((c: { cpv_code: string; cpv_description: string | null; contract_count: number }) => ({
      cpv_code: c.cpv_code,
      cpv_description: c.cpv_description,
      contract_count: Number(c.contract_count),
    })),
  };
}

async function getOrganRankingData(params: Awaited<Props["searchParams"]>) {
  const supabase = createServerClient();
  const page = parseInt(params.page ?? "1", 10);
  const sort = params.sort ?? "total_amount";
  const order = params.order ?? "desc";
  const offset = (page - 1) * PAGE_SIZE;

  const { data, error } = await supabase.rpc("search_organ_ranking", {
    p_search: params.q || null,
    p_semaphore: params.semaphore || null,
    p_sort: sort,
    p_order: order,
    p_limit: PAGE_SIZE,
    p_offset: offset,
  });

  if (error) {
    console.error("Organ ranking error:", error);
    return { organs: [] as OrganRow[], totalCount: 0, page, totalPages: 0 };
  }

  const rows = (data ?? []) as OrganRow[];
  const totalCount = rows.length > 0 ? Number(rows[0].total_count) : 0;

  return {
    organs: rows,
    totalCount,
    page,
    totalPages: Math.ceil(totalCount / PAGE_SIZE),
  };
}

export default async function ContractesPage({ searchParams }: Props) {
  const params = await searchParams;
  const vista = params.vista ?? "beneficiaris";
  const activeType = params.type ?? "";
  const hasKeywordFilter = !!(params.organ || params.procedure || params.cpv);
  const supabase = createServerClient();

  // Map tab key to DB contract_type value
  const contractTypeMap: Record<string, string> = {
    serveis: "Serveis",
    obres: "Obres",
    subministraments: "Subministraments",
  };
  const rpcType = contractTypeMap[activeType] ?? null;

  // Conditional data fetching based on vista
  const isAtorgants = vista === "atorgants";

  const [ranking, organRanking, yearlyResult, contractsFilters, organStats] = await Promise.all([
    !isAtorgants ? (hasKeywordFilter ? getFilteredContractsRankingData(params) : getContractsRankingData(params)) : Promise.resolve({ entities: [], totalCount: 0, page: 1, totalPages: 0 }),
    isAtorgants ? getOrganRankingData(params) : Promise.resolve({ organs: [] as OrganRow[], totalCount: 0, page: 1, totalPages: 0 }),
    supabase.rpc("get_contract_yearly_totals", { p_contract_type: rpcType }),
    getContractsFilterOptions(),
    isAtorgants ? supabase.rpc("get_organ_global_stats") : Promise.resolve({ data: null }),
  ]);

  const rankingData = ranking;
  const organData = organRanking;
  const yearlyTotals = yearlyResult.data;
  const globalOrganStats = organStats.data as { total_organs: number; total_red: number; total_amber: number; total_green: number; avg_pct_menor: number; total_contract_amount: number } | null;

  // Chart data: always global or by type
  const contractYearlyData = ((yearlyTotals ?? []) as { year: number; contract_amount: number }[]).map((r) => ({
    year: Number(r.year),
    grantAmount: 0,
    contractAmount: Number(r.contract_amount),
  })).filter((d) => d.year >= 2016 && d.year <= new Date().getFullYear());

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
            {isAtorgants ? (
              <>
                {organData.totalCount.toLocaleString("ca-ES")} organismes contractants
                {globalOrganStats && (
                  <> · <span className="text-red-600 font-medium">{globalOrganStats.total_red}</span> en vermell CE</>
                )}
              </>
            ) : (
              <>
                {rankingData.totalCount.toLocaleString("ca-ES")} adjudicataris
                {hasKeywordFilter ? " coincidents" : ""} · Dades acumulades
              </>
            )}
          </p>
        </div>

        {/* Contracts Yearly Chart (always global or by type) */}
        {contractYearlyData.length > 0 && (
          <AggregateYearlyChart data={contractYearlyData} mode="contracts-only" />
        )}

        {/* Cross-links: grants + individual records explorer */}
        <div className="glass-subtle p-4 mb-6 flex flex-wrap items-center justify-between gap-3 glass-in">
          <p className="text-xs text-foreground-muted">
            Vols veure les subvencions?
          </p>
          <div className="flex items-center gap-4">
            <Link
              href="/subvencions"
              className="text-xs uppercase tracking-[0.12em] text-primary hover:text-primary-light font-semibold transition-colors"
            >
              Subvencions →
            </Link>
            <Link
              href="/explorer?tab=contractes"
              className="glass-pill px-3 py-1.5 text-xs text-primary hover:bg-white/60 transition-colors"
            >
              Cerca contractes individuals →
            </Link>
          </div>
        </div>

        {/* Unified filter bar with vista toggle */}
        <ContractsFilterBar
          organs={contractsFilters.organs}
          procedures={contractsFilters.procedures}
          cpvOptions={contractsFilters.cpvOptions ?? []}
          typeOptions={CONTRACT_TYPE_TABS}
          vista={vista}
        />

        {/* Table: switches based on active vista */}
        {isAtorgants ? (
          <OrganRankingTable
            organs={organData.organs}
            totalCount={organData.totalCount}
            currentPage={organData.page}
            totalPages={organData.totalPages}
            currentSort={params.sort ?? "total_amount"}
            currentOrder={params.order ?? "desc"}
          />
        ) : (
          <ContractsRankingTable
            entities={rankingData.entities}
            totalCount={rankingData.totalCount}
            currentPage={rankingData.page}
            totalPages={rankingData.totalPages}
            currentSort={params.sort ?? "total_contract_amount"}
            currentOrder={"desc"}
            currentQuery={params.q ?? ""}
          />
        )}
      </main>

      <Footer />
    </div>
  );
}
