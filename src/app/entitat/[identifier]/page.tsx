import { notFound, redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { EntityHeader } from "@/components/entity/EntityHeader";
import { HighlightStrip } from "@/components/entity/HighlightStrip";
import { Menjometriques } from "@/components/entity/Menjometriques";
import { ContractHighlights } from "@/components/entity/ContractHighlights";
import { ContractOrganBreakdown } from "@/components/entity/ContractOrganBreakdown";
import { AccountabilitySection } from "@/components/entity/AccountabilitySection";
import { RegistryProfile } from "@/components/entity/RegistryProfile";
import { DecisionMakers } from "@/components/entity/DecisionMakers";
import BormeGovernance from "@/components/entity/BormeGovernance";
import { NetworkConnections } from "@/components/entity/NetworkConnections";
import type { NetworkConnection } from "@/components/entity/NetworkConnections";
import { PoliticalConnections } from "@/components/entity/PoliticalConnections";
import type { PoliticalConnection } from "@/components/entity/PoliticalConnections";
import { YearlyChart } from "@/components/entity/YearlyChart";
import { ShareButtons } from "@/components/sharing/ShareButtons";
import { ShareCard } from "@/components/sharing/ShareCard";
import { FloatingShareButton } from "@/components/sharing/FloatingShareButton";
import { GrantsSection } from "@/components/entity/GrantsSection";
import { ContractsSection } from "@/components/entity/ContractsSection";
import { CreditsSection } from "@/components/entity/CreditsSection";
import { ConvenisSection } from "@/components/entity/ConvenisSection";
import { formatEuros, formatEurosExact } from "@/lib/utils";
import { getBestEquivalence } from "@/lib/equivalences";
import type { Entity, Grant, Contract, Conveni, BudgetTransfer, EntityYearlyStats, EntityFinancialYearly, ExecutiveCompensation, BormeAdminSpan, ContractOrganBreakdown as ContractOrganBreakdownType, EntityRank } from "@/types";
import type { Metadata } from "next";
import Link from "next/link";
import Breadcrumbs from "@/components/Breadcrumbs";

const GRANTS_PER_PAGE = 50;
const CONTRACTS_PER_PAGE = 50;

interface Props {
  params: Promise<{ identifier: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

/**
 * Resolve an entity by CIF, slug, or slug redirect.
 * Returns { entity, redirectTo } where redirectTo is set if the URL should change.
 */
async function resolveEntity(identifier: string) {
  const supabase = createServerClient();

  // Try CIF first (CIF format: letter + 7 digits + letter/digit, e.g. B12345678)
  const upperId = identifier.toUpperCase();
  const { data: byCif } = await supabase
    .from("entities")
    .select("*")
    .eq("cif", upperId)
    .single();

  // CIF found — redirect to slug-based canonical URL
  if (byCif) return { entity: byCif as Entity, redirectTo: byCif.slug };

  // Try slug (exact match first, then uppercase for lowercase URLs)
  const { data: bySlug } = await supabase
    .from("entities")
    .select("*")
    .eq("slug", identifier)
    .single();

  if (bySlug) return { entity: bySlug as Entity, redirectTo: null };

  // Try uppercase slug (handles lowercase URL → uppercase DB slug)
  const upperSlug = identifier.toUpperCase();
  if (upperSlug !== identifier) {
    const { data: byUpperSlug } = await supabase
      .from("entities")
      .select("*")
      .eq("slug", upperSlug)
      .single();

    // Found via uppercase — redirect to lowercase canonical URL
    if (byUpperSlug) return { entity: byUpperSlug as Entity, redirectTo: identifier.toLowerCase() };
  }

  // Try slug redirect table — redirect to current slug (avoids double hop)
  const { data: redirectRow } = await supabase
    .from("slug_redirects")
    .select("cif")
    .eq("old_slug", upperId)
    .single();

  if (redirectRow) {
    const { data: redirEntity } = await supabase
      .from("entities")
      .select("slug")
      .eq("cif", redirectRow.cif)
      .single();
    return { entity: null, redirectTo: redirEntity?.slug ?? redirectRow.cif };
  }

  return { entity: null, redirectTo: null };
}

interface GrantFilterParams {
  gy?: string; // year
  gq?: string; // search
  gs?: string; // sort
}

interface ContractFilterParams {
  cy?: string; // year
  ct?: string; // type
  cq?: string; // search
  cs?: string; // sort
}

/** Sanitize search input for PostgREST .or() filters — strip commas and dots that could break filter syntax */
function sanitizeSearch(input: string): string {
  return input.replace(/[,.)(\n\r.]/g, "").slice(0, 100);
}

async function getEntityData(
  entity: Entity,
  grantPage: number,
  contractPage: number,
  grantFilters: GrantFilterParams,
  contractFilters: ContractFilterParams,
) {
  const supabase = createServerClient();

  const grantOffset = (grantPage - 1) * GRANTS_PER_PAGE;
  const contractOffset = (contractPage - 1) * CONTRACTS_PER_PAGE;
  const entityIdentifier = entity.slug;

  // Build contract query with filters
  const buildContractQuery = (countOnly: boolean) => {
    let query = countOnly
      ? supabase.from("contracts").select("id", { count: "exact", head: true })
      : supabase.from("contracts").select("*");

    // Entity match
    if (entity.cif) {
      query = query.eq("cif", entity.cif);
    } else {
      query = query.eq("entity_slug", entity.slug);
    }
    query = query.not("superseded", "is", true);

    // Apply filters
    if (contractFilters.cy) {
      query = query.eq("contract_year", parseInt(contractFilters.cy, 10));
    }
    if (contractFilters.ct) {
      query = query.ilike("contract_type", `%${sanitizeSearch(contractFilters.ct)}%`);
    }
    if (contractFilters.cq) {
      const sq = sanitizeSearch(contractFilters.cq);
      query = query.or(`description.ilike.%${sq}%,organ.ilike.%${sq}%`);
    }

    if (!countOnly) {
      // Sorting
      const sort = contractFilters.cs || "date_desc";
      if (sort === "date_asc") {
        query = query.order("contract_date", { ascending: true, nullsFirst: false });
      } else if (sort === "amount_desc") {
        query = query.order("amount", { ascending: false });
      } else if (sort === "amount_asc") {
        query = query.order("amount", { ascending: true });
      } else {
        query = query.order("contract_date", { ascending: false, nullsFirst: false });
      }
      query = query.range(contractOffset, contractOffset + CONTRACTS_PER_PAGE - 1);
    }

    return query;
  };

  // Determine if filters are active (sort-only doesn't count — same total)
  const hasGrantFilters = !!(grantFilters.gy || grantFilters.gq);
  const hasContractFilters = !!(contractFilters.cy || contractFilters.ct || contractFilters.cq);

  const [
    { count: grantCountRaw },
    { data: grants },
    { count: contractCountRaw },
    { data: contracts },
    { data: yearlyStats },
    { data: rawConnections },
    { data: deptData },
    { data: financials },
    { data: compensations },
    { data: bormeAdmins },
    { data: organBreakdown },
    { data: rankData },
    { data: contractStatsData },
    { data: creditGrants },
    { data: conveniRows },
    { data: budgetTransferRows },
    { data: rawPoliticalConnections },
    { data: directiusData },
  ] = await Promise.all([
    // Grant count: use exact count only when filters are active; otherwise use precomputed
    hasGrantFilters
      ? (() => {
          let q = supabase
            .from("grants")
            .select("id", { count: "exact", head: true })
            .eq("entity_id", entity.id)
            .eq("is_credit", false)
            .not("superseded", "is", true);
          if (grantFilters.gy) q = q.eq("grant_year", parseInt(grantFilters.gy, 10));
          if (grantFilters.gq) { const sq = sanitizeSearch(grantFilters.gq); q = q.or(`department.ilike.%${sq}%,purpose.ilike.%${sq}%`); }
          return q;
        })()
      : Promise.resolve({ count: null }),
    (() => {
      let q = supabase
        .from("grants")
        .select("*")
        .eq("entity_id", entity.id)
        .eq("is_credit", false)
        .not("superseded", "is", true);
      if (grantFilters.gy) q = q.eq("grant_year", parseInt(grantFilters.gy, 10));
      if (grantFilters.gq) { const sq = sanitizeSearch(grantFilters.gq); q = q.or(`department.ilike.%${sq}%,purpose.ilike.%${sq}%`); }
      const sort = grantFilters.gs || "year_desc";
      if (sort === "year_asc") {
        q = q.order("grant_year", { ascending: true, nullsFirst: false });
      } else if (sort === "amount_desc") {
        q = q.order("amount", { ascending: false });
      } else if (sort === "amount_asc") {
        q = q.order("amount", { ascending: true });
      } else {
        q = q.order("grant_year", { ascending: false, nullsFirst: false });
      }
      q = q.range(grantOffset, grantOffset + GRANTS_PER_PAGE - 1);
      return q;
    })(),
    // Contract count: use exact count only when filters are active; otherwise use precomputed
    hasContractFilters ? buildContractQuery(true) : Promise.resolve({ count: null }),
    buildContractQuery(false),
    supabase
      .from("entity_yearly_stats")
      .select("*")
      .eq("entity_id", entity.id)
      .lte("year", new Date().getFullYear())
      .order("year", { ascending: true }),
    supabase
      .from("entity_connections")
      .select("id, connection_type, detail, strength, related_entity_id")
      .eq("entity_id", entity.id)
      .order("strength", { ascending: false })
      .limit(50),
    supabase.rpc("get_department_breakdown", { p_entity_id: entity.id }),
    supabase
      .from("entity_financials_yearly")
      .select("id, entity_id, year, revenue, grant_income, personnel_cost, grant_dependency_pct, personnel_cost_pct, source")
      .eq("entity_id", entity.id)
      .order("year", { ascending: true }),
    supabase.rpc("get_executive_compensations_grouped", { p_entity_id: entity.id }),
    supabase.rpc("get_borme_governance", { p_entity_id: entity.id }),
    supabase.rpc("get_contract_organ_breakdown", {
      p_cif: entity.cif || null,
      p_slug: entity.cif ? null : entity.slug,
    }),
    supabase.rpc("get_entity_rank", {
      p_total_public_funds: entity.total_public_funds || entity.total_amount,
    }),
    supabase.rpc("get_contract_competition_stats", {
      p_cif: entity.cif || null,
      p_slug: entity.cif ? null : entity.slug,
    }),
    // ICF credits (grants with is_credit = true)
    supabase
      .from("grants")
      .select("id, amount, grant_year, department, purpose, raisc_code, convocatoria")
      .eq("entity_id", entity.id)
      .eq("is_credit", true)
      .not("superseded", "is", true)
      .order("grant_year", { ascending: false })
      .limit(50),
    // Convenis
    supabase
      .from("convenis")
      .select("id, title, amount_total, signature_year, signatory_department, document_url")
      .eq("entity_id", entity.id)
      .order("amount_total", { ascending: false, nullsFirst: false })
      .limit(50),
    // Budget transfers
    supabase
      .from("budget_transfers")
      .select("id, fiscal_year, budget_chapter, department, budget_line, initial_budget, approved_budget, executed_amount")
      .eq("entity_id", entity.id)
      .order("fiscal_year", { ascending: false })
      .order("executed_amount", { ascending: false })
      .limit(100),
    // Political connections: politicians with BORME ties to this entity
    (() => {
      if (entity.cif) {
        return supabase
          .from("political_conflicts")
          .select(`
            id,
            politician_id,
            borme_role,
            borme_role_type,
            is_institutional,
            total_public_funds,
            date_start,
            date_end,
            politicians!inner(id, name, party, position, score_total, is_highlighted)
          `)
          .or(`entity_id.eq.${entity.id},company_nif.eq.${entity.cif}`)
          .order("total_public_funds", { ascending: false })
          .limit(50);
      }
      return supabase
        .from("political_conflicts")
        .select(`
          id,
          politician_id,
          borme_role,
          borme_role_type,
          is_institutional,
          total_public_funds,
          date_start,
          date_end,
          politicians!inner(id, name, party, position, score_total, is_highlighted)
        `)
        .eq("entity_id", entity.id)
        .order("total_public_funds", { ascending: false })
        .limit(50);
    })(),
    // Directius públics (from politician_positions, source='directius_publics')
    supabase.rpc("get_entity_directius", { p_entity_name: entity.name }),
  ]);

  // Resolve related entity names for connections
  let connections: NetworkConnection[] = [];
  if (rawConnections && rawConnections.length > 0) {
    const relatedIds = rawConnections.map((c: { related_entity_id: string }) => c.related_entity_id);
    const { data: relatedEntities } = await supabase
      .from("entities")
      .select("id, slug, name, cif, menjometre_score, total_public_funds")
      .in("id", relatedIds);

    const entityMap = new Map((relatedEntities ?? []).map((e: { id: string; slug: string; name: string; cif: string | null; menjometre_score: number; total_public_funds: number }) => [e.id, e]));

    connections = rawConnections
      .map((c: { id: string; connection_type: string; detail: string; strength: number; related_entity_id: string }) => {
        const related = entityMap.get(c.related_entity_id);
        if (!related) return null;
        return {
          id: c.id,
          connection_type: c.connection_type,
          detail: c.detail,
          strength: c.strength,
          related_entity: {
            slug: related.slug,
            name: related.name,
            menjometre_score: related.menjometre_score,
            total_public_funds: related.total_public_funds ?? 0,
          },
        };
      })
      .filter(Boolean) as NetworkConnection[];
  }

  // Parse rank data (RPC returns an array with one row)
  const rankRow = Array.isArray(rankData) && rankData.length > 0 ? rankData[0] : rankData;
  const entityRank: EntityRank | null = rankRow ? {
    rank: Number(rankRow.rank),
    total_entities: Number(rankRow.total_entities),
    percentile: Number(rankRow.percentile),
  } : null;

  // Override stale precomputed contract fields with dynamic RPC values.
  // Note: entity.total_amount (grants) remains precomputed — grants sync separately.
  // Rank badge (from get_entity_rank) also uses precomputed total_public_funds for
  // consistency with listing/ranking pages.
  const contractStats = Array.isArray(contractStatsData) && contractStatsData.length > 0
    ? contractStatsData[0]
    : contractStatsData;
  if (contractStats) {
    entity.total_contracts = Number(contractStats.total_contracts);
    entity.total_contract_amount = Number(contractStats.total_contract_amount);
    entity.sole_source_count = Number(contractStats.sole_source_count);
    entity.sole_source_pct = Number(contractStats.sole_source_pct);
    entity.fragmentation_count = Number(contractStats.fragmentation_count);
    entity.first_contract_year = contractStats.first_contract_year;
    entity.last_contract_year = contractStats.last_contract_year;
    entity.total_public_funds = entity.total_amount + entity.total_contract_amount + (entity.total_credit_amount || 0);
  }

  // Use precomputed counts when no filters; exact PostgREST count when filtered
  const finalGrantCount = hasGrantFilters ? (grantCountRaw ?? 0) : entity.total_grants;
  const finalContractCount = hasContractFilters ? (contractCountRaw ?? 0) : entity.total_contracts;

  // Transform raw political connections into PoliticalConnection[]
  const politicalConnections: PoliticalConnection[] = (rawPoliticalConnections ?? []).map(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (row: any) => {
      const pol = row.politicians;
      return {
        politician_id: pol.id,
        politician_name: pol.name,
        party: pol.party,
        position: pol.position,
        score_total: pol.score_total ? Number(pol.score_total) : null,
        is_highlighted: pol.is_highlighted ?? false,
        borme_role: row.borme_role,
        borme_role_type: row.borme_role_type,
        is_institutional: row.is_institutional ?? false,
        total_public_funds: Number(row.total_public_funds ?? 0),
        date_start: row.date_start,
        date_end: row.date_end,
      };
    }
  );

  return {
    entity: entity as Entity,
    entityIdentifier,
    grants: (grants ?? []) as Grant[],
    grantCount: finalGrantCount,
    grantPage,
    contracts: (contracts ?? []) as Contract[],
    contractCount: finalContractCount,
    contractPage,
    yearlyStats: (yearlyStats ?? []) as EntityYearlyStats[],
    connections,
    departments: (deptData ?? []).map((d: { department: string; total: number }) =>
      [d.department, Number(d.total)] as [string, number]
    ),
    financials: (financials ?? []) as EntityFinancialYearly[],
    compensations: (compensations ?? []) as ExecutiveCompensation[],
    bormeAdmins: (bormeAdmins ?? []) as BormeAdminSpan[],
    organBreakdown: (organBreakdown ?? []) as ContractOrganBreakdownType[],
    entityRank,
    creditGrants: (creditGrants ?? []) as Grant[],
    conveniRows: (conveniRows ?? []) as Conveni[],
    budgetTransferRows: (budgetTransferRows ?? []) as BudgetTransfer[],
    politicalConnections,
    directius: (directiusData ?? []) as { person_name: string; pos: string; salary_eur: number | null; dept: string }[],
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { identifier } = await params;
  const resolved = await resolveEntity(identifier);

  if (!resolved.entity) {
    return { title: "Entitat no trobada" };
  }

  const entity = resolved.entity;
  const entityId = entity.slug;
  const hasContracts = entity.total_contracts > 0;
  const totalLabel = hasContracts
    ? `${formatEuros(entity.total_public_funds || entity.total_amount)} en fons públics`
    : `${formatEuros(entity.total_amount)} en subvencions`;
  return {
    title: `${entity.name} | ${totalLabel}`,
    description: `${entity.name} ha rebut ${totalLabel} a Catalunya.${hasContracts ? ` (${formatEuros(entity.total_amount)} subvencions + ${formatEuros(entity.total_contract_amount)} contractes)` : ""}`,
    alternates: {
      canonical: `/entitat/${entity.slug.toLowerCase()}`,
    },
    openGraph: {
      title: `${entity.name} — ${totalLabel}`,
      description: `Ha rebut ${totalLabel}. Observatori independent de fons públics.`,
      images: [{ url: `/api/og?id=${entityId}`, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${entity.name} — ${totalLabel}`,
      description: `Ha rebut ${totalLabel}.`,
      images: [{ url: `/api/og?id=${entityId}`, width: 1200, height: 630 }],
    },
  };
}

export default async function EntityPage({ params, searchParams }: Props) {
  const { identifier } = await params;
  const sp = await searchParams;
  const grantPage = Math.max(1, parseInt(String(sp.gp ?? "1"), 10) || 1);
  const contractPage = Math.max(1, parseInt(String(sp.cp ?? "1"), 10) || 1);

  // Grant filter params
  const grantFilters: GrantFilterParams = {
    gy: sp.gy ? String(sp.gy) : undefined,
    gq: sp.gq ? String(sp.gq) : undefined,
    gs: sp.gs ? String(sp.gs) : undefined,
  };

  // Contract filter params
  const contractFilters: ContractFilterParams = {
    cy: sp.cy ? String(sp.cy) : undefined,
    ct: sp.ct ? String(sp.ct) : undefined,
    cq: sp.cq ? String(sp.cq) : undefined,
    cs: sp.cs ? String(sp.cs) : undefined,
  };

  // Redirect uppercase slug URLs to lowercase canonical URLs
  if (identifier !== identifier.toLowerCase() && !identifier.match(/^[A-Z]\d{7}[A-Z0-9]$/)) {
    const redirectParams = new URLSearchParams();
    if (grantPage > 1) redirectParams.set("gp", String(grantPage));
    if (contractPage > 1) redirectParams.set("cp", String(contractPage));
    for (const key of ["gy", "gq", "gs"] as const) {
      if (sp[key]) redirectParams.set(key, String(sp[key]));
    }
    for (const key of ["cy", "ct", "cq", "cs"] as const) {
      if (sp[key]) redirectParams.set(key, String(sp[key]));
    }
    const qs = redirectParams.toString();
    redirect(`/entitat/${identifier.toLowerCase()}${qs ? `?${qs}` : ""}`);
  }

  const resolved = await resolveEntity(identifier);

  // Redirect CIF URLs to slug-based canonical URLs, preserving all params
  if (resolved.redirectTo && resolved.redirectTo !== identifier) {
    const redirectParams = new URLSearchParams();
    if (grantPage > 1) redirectParams.set("gp", String(grantPage));
    if (contractPage > 1) redirectParams.set("cp", String(contractPage));
    // Preserve grant filters
    for (const key of ["gy", "gq", "gs"] as const) {
      if (sp[key]) redirectParams.set(key, String(sp[key]));
    }
    // Preserve contract filters
    for (const key of ["cy", "ct", "cq", "cs"] as const) {
      if (sp[key]) redirectParams.set(key, String(sp[key]));
    }
    const qs = redirectParams.toString();
    redirect(`/entitat/${resolved.redirectTo.toLowerCase()}${qs ? `?${qs}` : ""}`);
  }

  if (!resolved.entity) {
    notFound();
  }

  const data = await getEntityData(resolved.entity, grantPage, contractPage, grantFilters, contractFilters);

  if (!data) {
    notFound();
  }

  const { entity, entityIdentifier, grants, grantCount, contracts, contractCount, yearlyStats, connections, departments, financials, compensations, bormeAdmins, organBreakdown, entityRank, creditGrants, conveniRows, budgetTransferRows, politicalConnections, directius } = data;
  const totalGrantPages = Math.ceil(grantCount / GRANTS_PER_PAGE);
  const totalContractPages = Math.ceil(contractCount / CONTRACTS_PER_PAGE);

  // Build set of person names that have valid persona pages (appear in connections or compensations across entities)
  const connectedPersonNames = new Set<string>();
  const normalize = (s: string) => s.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]/g, "");
  for (const c of connections) {
    if (c.connection_type === "shared_person" && c.detail) {
      connectedPersonNames.add(normalize(c.detail));
    }
  }
  // Compensations no longer carry person_name (GDPR data minimization)
  for (const admin of bormeAdmins) {
    if (admin.person_name) {
      connectedPersonNames.add(normalize(admin.person_name));
    }
  }

  const hasContracts = entity.total_contracts > 0;
  const hasBudgetTransfers = (entity.total_budget_transfers || 0) > 0;
  const isBudgetDominated = hasBudgetTransfers && (entity.total_budget_transfers || 0) > 10 * ((entity.total_amount || 0) + (entity.total_contract_amount || 0));
  // totalFunds includes ALL public money: grants + contracts + budget transfers
  const totalFunds = (entity.total_amount || 0) + (entity.total_contract_amount || 0) + (entity.total_budget_transfers || 0);
  const periodStart = Math.max(entity.first_grant_year ?? 2016, (entity.last_grant_year ?? 2026) - 4);
  const periodEnd = entity.last_grant_year ?? 2026;
  const numYears = Math.max(1, periodEnd - periodStart + 1);
  const annualAmount = Math.round(totalFunds / numYears);
  const periodLabel = `${periodStart}–${periodEnd}`;
  const breakdownParts: string[] = [];
  if (hasBudgetTransfers) breakdownParts.push(`${formatEuros(entity.total_budget_transfers)} pressupostos`);
  if (entity.total_amount > 0) breakdownParts.push(`${formatEuros(entity.total_amount)} subvencions`);
  if (hasContracts) breakdownParts.push(`${formatEuros(entity.total_contract_amount)} contractes`);
  const shareText = `${entity.name} ha rebut ${formatEuros(totalFunds)} en fons públics (${periodLabel}).\n${breakdownParts.join(" + ")}.\n\nOn van els teus impostos?\n#Menjòmetre #TransparenciaCat`;
  const shareUrl = `https://menjometre.cat/entitat/${entityIdentifier.toLowerCase()}`;

  // Get top equivalence for share card (deterministic)
  const best = getBestEquivalence(totalFunds);
  const topEquivalence = best
    ? { count: best.count, label: best.equivalence.label }
    : undefined;

  // Top organ for ContractHighlights
  const topOrgan = organBreakdown.length > 0 ? organBreakdown[0] : undefined;

  // Contract year range for filters
  const contractFirstYear = entity.first_contract_year ?? entity.first_grant_year ?? 2016;
  const contractLastYear = entity.last_contract_year ?? entity.last_grant_year ?? 2026;

  // Flatten searchParams for ContractsSection
  const spFlat: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string") spFlat[k] = v;
  }

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: entity.name,
    ...(entity.cif ? { identifier: entity.cif } : {}),
    url: `https://menjometre.cat/entitat/${entity.slug.toLowerCase()}`,
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      <main className="flex-1 min-w-0 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <Breadcrumbs items={[
          { label: "Inici", href: "/" },
          { label: "Subvencions", href: "/subvencions" },
          { label: entity.name },
        ]} />

        {/* 1. Entity Header */}
        <EntityHeader entity={entity} />

        {/* 2. HighlightStrip — sole-source alert (hide for budget-dominated entities) */}
        {!isBudgetDominated && (
          <HighlightStrip entity={entity} />
        )}

        {/* 3. Menjometriques (equivalencies) */}
        <Menjometriques
          totalAmount={totalFunds}
          annualAmount={annualAmount}
          entityName={entity.name}
        />

        {/* 4. ShareButtons — after emotional peak */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">Comparteix:</span>
          <ShareButtons url={shareUrl} text={shareText} ogImageUrl={`/api/og?id=${entityIdentifier}`} />
        </div>

        {/* 5. ContractHighlights — stat callouts (hide for budget-dominated entities) */}
        {!isBudgetDominated && (
          <ContractHighlights entity={entity} topOrgan={topOrgan} />
        )}

        {/* 6. ContractOrganBreakdown — donut + table */}
        {organBreakdown.length > 0 && (
          <ContractOrganBreakdown
            organs={organBreakdown}
            totalContractAmount={entity.total_contract_amount}
            totalContracts={entity.total_contracts}
          />
        )}

        {/* 7. Yearly Evolution */}
        <YearlyChart yearlyStats={yearlyStats} />
        {entity.total_credits > 0 && (
          <div className="glass-subtle p-4 glass-in border-l-2 border-amber-500/50">
            <p className="text-xs text-foreground-muted">
              <span className="font-semibold text-amber-700">Avís:</span> Algunes entrades d&apos;aquesta entitat marcades com a <strong>Préstec</strong> corresponen a préstecs reemborsables, no a subvencions a fons perdut.
            </p>
          </div>
        )}

        {/* 8. Department Breakdown (only for grant recipients) */}
        {departments.length > 0 && grantCount > 0 && (
          <div className="glass-subtle p-6 glass-in">
            <h3 className="text-lg font-heading mb-4">
              Departaments concedents subvencions
            </h3>
            <div className="space-y-3">
              {departments.map(([dept, amount]: [string, number]) => {
                const pct = (amount / entity.total_amount) * 100;
                return (
                  <div key={dept}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-foreground-muted truncate mr-4">
                        {dept}
                      </span>
                      <span className="text-foreground-muted whitespace-nowrap tabular-nums">
                        {formatEuros(amount)} ({pct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="h-2 bg-black/5 rounded-full overflow-hidden gauge-bar">
                      <div
                        className="h-full rounded-full gauge-animate"
                        style={{
                          width: `${pct}%`,
                          background: `linear-gradient(90deg, var(--color-primary), #D9A825)`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 9. Accountability (only for grant recipients) */}
        {grantCount > 0 && (
          <AccountabilitySection entity={entity} financials={financials} />
        )}

        {/* 10. BORME Governance */}
        <BormeGovernance admins={bormeAdmins} entityIdentifier={entityIdentifier} />

        {/* 10b. Political Connections */}
        <PoliticalConnections connections={politicalConnections} />

        {/* 11. Decision Makers */}
        <DecisionMakers entity={entity} compensations={compensations} connectedPersonNames={connectedPersonNames} />

        {/* 11b. Directius públics (for budget-dominated entities) */}
        {directius.length > 0 && (
          <div className="card-dossier grain p-6">
            <h3 className="text-lg mb-1" style={{ fontFamily: "var(--font-heading)" }}>
              Alts executius
            </h3>
            <p className="text-xs text-foreground-muted mb-4">
              {directius.length} càrrecs directius · Font: Portal de dades obertes de Catalunya
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/20 text-foreground-subtle uppercase tracking-[0.1em]">
                    <th className="text-left py-2 px-2">Càrrec</th>
                    <th className="text-left py-2 px-2">Nom</th>
                    <th className="text-right py-2 px-2">Retribució anual</th>
                  </tr>
                </thead>
                <tbody>
                  {directius.map((d, i) => (
                    <tr key={i} className="border-t border-white/10">
                      <td className="py-2 px-2 text-foreground-muted">{d.pos}</td>
                      <td className="py-2 px-2 font-medium">{d.person_name}</td>
                      <td className="py-2 px-2 tabular-nums text-right whitespace-nowrap">
                        {d.salary_eur ? `${Number(d.salary_eur).toLocaleString("ca-ES", { maximumFractionDigits: 0 })} €/any` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 12. Network Connections */}
        <NetworkConnections
          connections={connections}
          centralEntity={{
            slug: entity.slug,
            name: entity.name,
            total_public_funds: entity.total_public_funds || entity.total_amount,
          }}
        />

        {/* 13. Registry Profile */}
        <RegistryProfile entity={entity} />

        {/* 14. Grants Register (only if grants exist) */}
        {grantCount > 0 && (
          <GrantsSection
            grants={grants}
            grantCount={grantCount}
            grantPage={grantPage}
            totalGrantPages={totalGrantPages}
            entityIdentifier={entityIdentifier}
            firstYear={entity.first_grant_year ?? 2016}
            lastYear={entity.last_grant_year ?? 2026}
            searchParams={spFlat}
          />
        )}

        {/* 15. Contracts Register — always open with filters */}
        <ContractsSection
          contracts={contracts}
          contractCount={contractCount}
          contractPage={contractPage}
          totalContractPages={totalContractPages}
          entityIdentifier={entityIdentifier}
          firstYear={contractFirstYear}
          lastYear={contractLastYear}
          searchParams={spFlat}
        />


        {/* 16. Credits table (ICF) — same format as subvencions.cat */}
        {creditGrants && creditGrants.length > 0 && (
          <div className="card-dossier grain p-6">
            <h3 className="text-lg mb-1" style={{ fontFamily: "var(--font-heading)" }}>
              Préstecs reemborsables
            </h3>
            <p className="text-xs text-foreground-muted mb-3">
              {entity.total_credits} préstecs · {formatEuros(entity.total_credit_amount)}
            </p>
            <div className="p-3 border-l-2 border-amber-500/50 bg-amber-50/30 mb-4">
              <p className="text-xs text-amber-800">
                Algunes entrades marcades com a <strong>Préstec</strong> corresponen a préstecs reemborsables, no a subvencions a fons perdut.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/20 text-foreground-subtle uppercase tracking-[0.1em]">
                    <th className="text-left py-2 px-2">Data</th>
                    <th className="text-left py-2 px-2">Organisme</th>
                    <th className="text-right py-2 px-2">Import</th>
                    <th className="text-left py-2 px-2">Convocatòria</th>
                  </tr>
                </thead>
                <tbody>
                  {creditGrants.map((c: { id: string; amount: number; grant_year: number | null; department: string; purpose: string | null; raisc_code: string | null; convocatoria: string | null }) => (
                    <tr key={c.id} className="border-t border-white/10">
                      <td className="py-2 px-2 tabular-nums whitespace-nowrap">{c.grant_year ?? "—"}</td>
                      <td className="py-2 px-2 text-foreground-muted">{c.department}</td>
                      <td className="py-2 px-2 tabular-nums text-right whitespace-nowrap font-medium">
                        {formatEurosExact(c.amount)}
                        <span className="ml-1.5 text-[9px] text-amber-700 bg-amber-100 px-1 py-0.5 rounded">Préstec</span>
                      </td>
                      <td className="py-2 px-2 text-foreground-muted">
                        <span className="line-clamp-2 text-[11px]">{c.convocatoria || c.purpose || c.raisc_code || "—"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-[10px] text-foreground-subtle italic">
              Dades extretes de <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Registre-d-ajuts-i-subvencions-de-Catalunya-RAISC-/s9xt-n979" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">RAISC</a> i <a href="https://www.infosubvenciones.es/bdnstrans/GE/es/concesiones" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">BDNS</a>. Poden contenir dades incompletes.
            </p>
          </div>
        )}

        {/* 16b. Convenis table */}
        {conveniRows && conveniRows.length > 0 && (
          <div className="card-dossier grain p-6">
            <h3 className="text-lg mb-1" style={{ fontFamily: "var(--font-heading)" }}>
              Convenis de col·laboració
            </h3>
            <p className="text-xs text-foreground-muted mb-4">
              {entity.total_convenis} convenis · {formatEuros(entity.total_conveni_amount)}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-white/20 text-foreground-subtle uppercase tracking-[0.1em]">
                    <th className="text-left py-2 px-2">Any</th>
                    <th className="text-right py-2 px-2">Import</th>
                    <th className="text-left py-2 px-2">Objecte</th>
                  </tr>
                </thead>
                <tbody>
                  {conveniRows.map((cv: { id: string; title: string | null; amount_total: number | null; signature_year: number | null; signatory_department: string | null; document_url: string | null }) => (
                    <tr key={cv.id} className="border-t border-white/10">
                      <td className="py-2 px-2 tabular-nums">{cv.signature_year ?? "—"}</td>
                      <td className="py-2 px-2 tabular-nums text-right">{cv.amount_total ? formatEurosExact(cv.amount_total) : "—"}</td>
                      <td className="py-2 px-2 text-foreground-muted">
                        <span className="line-clamp-2">
                          {cv.document_url ? (
                            <a href={cv.document_url} target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">{cv.title || cv.signatory_department || "—"}</a>
                          ) : (cv.title || cv.signatory_department || "—")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {entity.total_convenis > 50 && (
                <p className="mt-2 text-xs text-foreground-subtle">
                  Mostrant els 50 convenis de major import (de {entity.total_convenis} totals)
                </p>
              )}
            </div>
            <p className="mt-3 text-[10px] text-foreground-subtle italic">
              Dades extretes del <a href="https://analisi.transparenciacatalunya.cat/Sector-P-blic/Convenis-de-col-laboraci-i-cooperaci-de-la-General/exh2-diuf" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">Portal de dades obertes</a>. Acords de cooperació amb la Generalitat de Catalunya. Els convenis amb més d&apos;un participant no es sumen al còmput d&apos;imports, ja que no es disposa de les dades exactes de distribució entre participants. Poden contenir dades incompletes.
            </p>
          </div>
        )}

        {/* 16c. Budget Transfers (Pressupostos) */}
        {budgetTransferRows && budgetTransferRows.length > 0 && (() => {
          const byYear = new Map<number, { executed: number; approved: number; departments: Set<string> }>();
          for (const bt of budgetTransferRows) {
            const entry = byYear.get(bt.fiscal_year) || { executed: 0, approved: 0, departments: new Set<string>() };
            entry.executed += bt.executed_amount || 0;
            entry.approved += bt.approved_budget || 0;
            entry.departments.add(bt.department);
            byYear.set(bt.fiscal_year, entry);
          }
          const years = Array.from(byYear.entries()).sort((a, b) => b[0] - a[0]);
          const latestYear = years[0]?.[0];
          const latestAmount = years[0]?.[1].executed || 0;
          const prevAmount = years[1]?.[1].executed || 0;
          const yoyPct = prevAmount > 0 ? ((latestAmount - prevAmount) / prevAmount * 100) : 0;
          const IRPF_DECLARANTS = 4_050_000;
          const perContribuent = latestAmount / IRPF_DECLARANTS;

          return (
            <div className="card-dossier grain p-6" id="pressupostos">
              <h3 className="text-lg mb-1" style={{ fontFamily: "var(--font-heading)" }}>
                Pressupostos de la Generalitat
              </h3>
              <p className="text-xs text-foreground-muted mb-4">
                Transferències pressupostàries directes rebudes. Dades de l&apos;execució pressupostària oficial.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                <div className="glass-subtle p-3 text-center">
                  <div className="text-lg font-heading text-primary tabular-nums">
                    {latestAmount >= 1_000_000
                      ? `${(latestAmount / 1_000_000).toFixed(1).replace(".", ",")} M €`
                      : `${(latestAmount / 1_000).toFixed(0)} K €`}
                  </div>
                  <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mt-0.5">
                    Pressupost {latestYear}
                  </div>
                </div>
                <div className="glass-subtle p-3 text-center">
                  <div className="text-lg font-heading tabular-nums">
                    {perContribuent.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €
                  </div>
                  <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mt-0.5">
                    Per contribuent IRPF
                  </div>
                </div>
                <div className="glass-subtle p-3 text-center">
                  <div className={`text-lg font-heading tabular-nums ${yoyPct > 10 ? "text-red-500" : yoyPct < -10 ? "text-green-600" : ""}`}>
                    {yoyPct > 0 ? "+" : ""}{yoyPct.toFixed(1).replace(".", ",")}%
                  </div>
                  <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mt-0.5">
                    Evolució anual
                  </div>
                </div>
                <div className="glass-subtle p-3 text-center">
                  <div className="text-lg font-heading tabular-nums">{years.length}</div>
                  <div className="text-[10px] text-foreground-subtle uppercase tracking-[0.1em] mt-0.5">
                    Anys amb dades
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-white/20 text-foreground-subtle uppercase tracking-[0.1em]">
                      <th className="text-left py-2 px-2">Any</th>
                      <th className="text-right py-2 px-2">Aprovat</th>
                      <th className="text-right py-2 px-2">Executat</th>
                      <th className="text-right py-2 px-2">Execució</th>
                      <th className="text-left py-2 px-2">Departament(s)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {years.map(([year, data]) => {
                      const execPct = data.approved > 0 ? (data.executed / data.approved * 100) : 0;
                      return (
                        <tr key={year} className="border-t border-white/10">
                          <td className="py-2 px-2 tabular-nums font-medium">{year}</td>
                          <td className="py-2 px-2 tabular-nums text-right text-foreground-muted">
                            {data.approved >= 1_000_000 ? `${(data.approved / 1_000_000).toFixed(1).replace(".", ",")} M` : `${(data.approved / 1_000).toFixed(0)} K`}
                          </td>
                          <td className="py-2 px-2 tabular-nums text-right font-medium">
                            {data.executed >= 1_000_000 ? `${(data.executed / 1_000_000).toFixed(1).replace(".", ",")} M` : `${(data.executed / 1_000).toFixed(0)} K`}
                          </td>
                          <td className={`py-2 px-2 tabular-nums text-right ${execPct > 105 ? "text-red-500" : execPct < 80 ? "text-amber-600" : "text-foreground-muted"}`}>
                            {execPct.toFixed(0)}%
                          </td>
                          <td className="py-2 px-2 text-foreground-muted">{Array.from(data.departments).join(", ")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-[10px] text-foreground-subtle italic">
                Dades de l&apos;<a href="https://analisi.transparenciacatalunya.cat/resource/ajns-4mi7" target="_blank" rel="noopener noreferrer" className="underline hover:text-primary transition-colors">execució pressupostària de la Generalitat</a> (dades obertes). Imports corresponents al tancament de desembre. Cost per contribuent calculat sobre 4,05M declarants IRPF a Catalunya (AEAT 2024).
              </p>
            </div>
          );
        })()}

        {/* 17. Share Card */}
        <div className="glass-subtle p-8 glass-in">
          <div className="text-center space-y-6">
            <p className="text-lg font-heading">
              Comparteix aquesta fitxa
            </p>
            <div className="max-w-md mx-auto">
              <ShareCard
                entityName={entity.name}
                totalAmount={totalFunds}
                score={entity.menjometre_score}
                topEquivalence={topEquivalence}
              />
            </div>
            <p className="text-xs text-foreground-subtle">
              Descarrega la imatge o fes una captura de pantalla
            </p>
          </div>
        </div>
      </main>

      {/* Floating share button */}
      <FloatingShareButton url={shareUrl} text={shareText} />

      <Footer />
    </div>
  );
}
