import { notFound, redirect } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { EntityHeader } from "@/components/entity/EntityHeader";
import { Menjometriques } from "@/components/entity/Menjometriques";
import { AccountabilitySection } from "@/components/entity/AccountabilitySection";
// EntityContact removed — data now shown in RegistryProfile
import { RegistryProfile } from "@/components/entity/RegistryProfile";
import { DecisionMakers } from "@/components/entity/DecisionMakers";
import BormeGovernance from "@/components/entity/BormeGovernance";
import { NetworkConnections } from "@/components/entity/NetworkConnections";
import type { NetworkConnection } from "@/components/entity/NetworkConnections";
import { YearlyChart } from "@/components/entity/YearlyChart";
import { ShareButtons } from "@/components/sharing/ShareButtons";
import { ShareCard } from "@/components/sharing/ShareCard";
import { FloatingShareButton } from "@/components/sharing/FloatingShareButton";
import { GrantsSection } from "@/components/entity/GrantsSection";
import { ContractsSection } from "@/components/entity/ContractsSection";
import { ContractRiskFlags } from "@/components/entity/ContractRiskFlags";
import { formatEuros, formatEurosExact } from "@/lib/utils";
import { getBestEquivalence } from "@/lib/equivalences";
import type { Entity, Grant, Contract, EntityYearlyStats, EntityFinancialYearly, ExecutiveCompensation, BormeAdminSpan } from "@/types";
import type { Metadata } from "next";
import Link from "next/link";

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

  if (byCif) return { entity: byCif as Entity, redirectTo: null };

  // Try slug
  const { data: bySlug } = await supabase
    .from("entities")
    .select("*")
    .eq("slug", identifier)
    .single();

  if (bySlug) {
    // If entity has a CIF, redirect to CIF-based URL
    if (bySlug.cif) {
      return { entity: bySlug as Entity, redirectTo: bySlug.cif };
    }
    return { entity: bySlug as Entity, redirectTo: null };
  }

  // Try slug redirect table
  const { data: redirectRow } = await supabase
    .from("slug_redirects")
    .select("cif")
    .eq("old_slug", identifier)
    .single();

  if (redirectRow) {
    return { entity: null, redirectTo: redirectRow.cif };
  }

  return { entity: null, redirectTo: null };
}

async function getEntityData(entity: Entity, grantPage: number, contractPage: number) {
  const supabase = createServerClient();

  const grantOffset = (grantPage - 1) * GRANTS_PER_PAGE;
  const contractOffset = (contractPage - 1) * CONTRACTS_PER_PAGE;
  const entityIdentifier = entity.cif || entity.slug;

  const [
    { count: grantCount },
    { data: grants },
    { count: contractCount },
    { data: contracts },
    { data: yearlyStats },
    { data: rawConnections },
    { data: deptData },
    { data: financials },
    { data: compensations },
    { data: bormeAdmins },
  ] = await Promise.all([
    supabase
      .from("grants")
      .select("id", { count: "exact", head: true })
      .eq("entity_id", entity.id)
      .or("superseded.is.null,superseded.eq.false"),
    supabase
      .from("grants")
      .select("*")
      .eq("entity_id", entity.id)
      .or("superseded.is.null,superseded.eq.false")
      .order("grant_year", { ascending: false })
      .range(grantOffset, grantOffset + GRANTS_PER_PAGE - 1),
    entity.cif
      ? supabase.from("contracts").select("id", { count: "exact", head: true })
          .eq("cif", entity.cif).or("superseded.is.null,superseded.eq.false")
      : supabase.from("contracts").select("id", { count: "exact", head: true })
          .eq("entity_slug", entity.slug).or("superseded.is.null,superseded.eq.false"),
    entity.cif
      ? supabase.from("contracts").select("*")
          .eq("cif", entity.cif).or("superseded.is.null,superseded.eq.false")
          .order("contract_year", { ascending: false })
          .range(contractOffset, contractOffset + CONTRACTS_PER_PAGE - 1)
      : supabase.from("contracts").select("*")
          .eq("entity_slug", entity.slug).or("superseded.is.null,superseded.eq.false")
          .order("contract_year", { ascending: false })
          .range(contractOffset, contractOffset + CONTRACTS_PER_PAGE - 1),
    supabase
      .from("entity_yearly_stats")
      .select("*")
      .eq("entity_id", entity.id)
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
      .select("id, entity_id, year, revenue, grant_income, personnel_cost, grant_dependency_pct, personnel_cost_pct")
      .eq("entity_id", entity.id)
      .order("year", { ascending: true }),
    supabase.rpc("get_executive_compensations", { p_entity_id: entity.id }),
    supabase.rpc("get_borme_governance", { p_entity_id: entity.id }),
  ]);

  // Resolve related entity names for connections
  let connections: NetworkConnection[] = [];
  if (rawConnections && rawConnections.length > 0) {
    const relatedIds = rawConnections.map((c: { related_entity_id: string }) => c.related_entity_id);
    const { data: relatedEntities } = await supabase
      .from("entities")
      .select("id, slug, name, cif, menjometre_score")
      .in("id", relatedIds);

    const entityMap = new Map((relatedEntities ?? []).map((e: { id: string; slug: string; name: string; cif: string | null; menjometre_score: number }) => [e.id, e]));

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
            slug: related.cif || related.slug,
            name: related.name,
            menjometre_score: related.menjometre_score,
          },
        };
      })
      .filter(Boolean) as NetworkConnection[];
  }

  return {
    entity: entity as Entity,
    entityIdentifier,
    grants: (grants ?? []) as Grant[],
    grantCount: grantCount ?? 0,
    grantPage,
    contracts: (contracts ?? []) as Contract[],
    contractCount: contractCount ?? 0,
    contractPage,
    yearlyStats: (yearlyStats ?? []) as EntityYearlyStats[],
    connections,
    departments: (deptData ?? []).map((d: { department: string; total: number }) =>
      [d.department, Number(d.total)] as [string, number]
    ),
    financials: (financials ?? []) as EntityFinancialYearly[],
    compensations: (compensations ?? []) as ExecutiveCompensation[],
    bormeAdmins: (bormeAdmins ?? []) as BormeAdminSpan[],
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { identifier } = await params;
  const resolved = await resolveEntity(identifier);

  if (!resolved.entity) {
    return { title: "Entitat no trobada" };
  }

  const entity = resolved.entity;
  const entityId = entity.cif || entity.slug;
  const hasContracts = entity.total_contracts > 0;
  const totalLabel = hasContracts
    ? `${formatEuros(entity.total_public_funds || entity.total_amount)} en fons públics`
    : `${formatEuros(entity.total_amount)} en subvencions`;
  return {
    title: `${entity.name} | ${totalLabel}`,
    description: `${entity.name} ha rebut ${totalLabel} a Catalunya.${hasContracts ? ` (${formatEuros(entity.total_amount)} subvencions + ${formatEuros(entity.total_contract_amount)} contractes)` : ""}`,
    alternates: {
      canonical: `/entitat/${entity.cif || entity.slug}`,
    },
    openGraph: {
      title: `${entity.name} — ${totalLabel}`,
      description: `Ha rebut ${totalLabel}. Observatori independent de fons públics.`,
      images: [`/api/og?id=${entityId}`],
    },
    twitter: {
      card: "summary_large_image",
      title: `${entity.name} — ${totalLabel}`,
      description: `Ha rebut ${totalLabel}.`,
      images: [`/api/og?id=${entityId}`],
    },
  };
}

export default async function EntityPage({ params, searchParams }: Props) {
  const { identifier } = await params;
  const sp = await searchParams;
  const grantPage = Math.max(1, parseInt(String(sp.gp ?? "1"), 10) || 1);
  const contractPage = Math.max(1, parseInt(String(sp.cp ?? "1"), 10) || 1);

  const resolved = await resolveEntity(identifier);

  // Redirect old slug URLs to CIF-based URLs
  if (resolved.redirectTo && resolved.redirectTo !== identifier) {
    const params = new URLSearchParams();
    if (grantPage > 1) params.set("gp", String(grantPage));
    if (contractPage > 1) params.set("cp", String(contractPage));
    const qs = params.toString();
    redirect(`/entitat/${resolved.redirectTo}${qs ? `?${qs}` : ""}`);
  }

  if (!resolved.entity) {
    notFound();
  }

  const data = await getEntityData(resolved.entity, grantPage, contractPage);

  if (!data) {
    notFound();
  }

  const { entity, entityIdentifier, grants, grantCount, contracts, contractCount, yearlyStats, connections, departments, financials, compensations, bormeAdmins } = data;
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
  for (const comp of compensations) {
    if (comp.person_name) {
      connectedPersonNames.add(normalize(comp.person_name));
    }
  }
  for (const admin of bormeAdmins) {
    if (admin.person_name) {
      connectedPersonNames.add(normalize(admin.person_name));
    }
  }

  const hasContracts = entity.total_contracts > 0;
  const totalFunds = hasContracts ? (entity.total_public_funds || entity.total_amount) : entity.total_amount;
  const periodStart = Math.max(entity.first_grant_year ?? 2016, (entity.last_grant_year ?? 2026) - 4);
  const periodEnd = entity.last_grant_year ?? 2026;
  const periodLabel = `${periodStart}–${periodEnd}`;
  const breakdownParts = [`${formatEuros(entity.total_amount)} subvencions`];
  if (hasContracts) breakdownParts.push(`${formatEuros(entity.total_contract_amount)} contractes`);
  const shareText = `${entity.name} ha rebut ${formatEuros(totalFunds)} en fons públics (${periodLabel}).\n${breakdownParts.join(" + ")}.\n\nOn van els teus impostos?\n#Menjòmetre #TransparenciaCat`;
  const shareUrl = `https://menjometre.cat/entitat/${entityIdentifier}`;

  // Get top equivalence for share card (deterministic)
  const best = getBestEquivalence(totalFunds);
  const topEquivalence = best
    ? { count: best.count, label: best.equivalence.label }
    : undefined;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: entity.name,
    ...(entity.cif ? { identifier: entity.cif } : {}),
    url: `https://menjometre.cat/entitat/${entityIdentifier}`,
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <main className="flex-1 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* === TIER 1: Primary content — full glass cards === */}

        {/* 1. Entity Header */}
        <EntityHeader entity={entity} />

        {/* 2. Share Buttons (above the fold) */}
        <div className="flex items-center gap-3">
          <span className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">Comparteix:</span>
          <ShareButtons url={shareUrl} text={shareText} ogImageUrl={`/api/og?id=${entityIdentifier}`} />
        </div>

        {/* 3. Menjometriques (equivalencies — most shareable) */}
        <Menjometriques
          totalAmount={totalFunds}
          entityName={entity.name}
        />

        {/* === TIER 2: Secondary content — glass-subtle === */}

        {/* 6. Yearly Evolution */}
        <YearlyChart yearlyStats={yearlyStats} />

        {/* 7. Department Breakdown */}
        {departments.length > 0 && (
          <div className="glass-subtle p-6 glass-in">
            <h3 className="text-lg font-heading mb-4">
              Departaments concedents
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

        {/* 8. Accountability */}
        <AccountabilitySection entity={entity} financials={financials} />

        {/* === TIER 3: Tertiary content — minimal borders, collapsed === */}

        {/* 9a. BORME Governance (official registry data) */}
        <BormeGovernance admins={bormeAdmins} entityIdentifier={entityIdentifier} />

        {/* 9b. Decision Makers (enriched data) */}
        <DecisionMakers entity={entity} compensations={compensations} connectedPersonNames={connectedPersonNames} />

        {/* 10. Network Connections */}
        <NetworkConnections connections={connections} />

        {/* 11. Registry Profile (official Generalitat data) */}
        <RegistryProfile entity={entity} />

        {/* 12. Grants Register */}
        <GrantsSection
          grants={grants}
          grantCount={grantCount}
          grantPage={grantPage}
          totalGrantPages={totalGrantPages}
          entityIdentifier={entityIdentifier}
        />

        {/* 13. Contract Risk Flags */}
        <ContractRiskFlags entity={entity} />

        {/* 14. Contracts Register */}
        <ContractsSection
          contracts={contracts}
          contractCount={contractCount}
          contractPage={contractPage}
          totalContractPages={totalContractPages}
          entityIdentifier={entityIdentifier}
        />

        {/* 15. Share Card (visual preview at bottom) */}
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
