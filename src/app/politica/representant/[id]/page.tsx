import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import HeroPolitician from "@/components/politician/HeroPolitician";

function displayName(name: string): string {
  if (name !== name.toUpperCase() || name.length <= 3) return name;
  return name
    .toLowerCase()
    .replace(/(^|\s|'|-)\p{L}/gu, (c) => c.toUpperCase())
    .replace(/\b(De|Del|Dels|La|Les|El|Els|D|L|I)\b/g, (m) => m.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase());
}
import PatrimonyTimeline from "@/components/politician/PatrimonyTimeline";
import BusinessTies from "@/components/politician/BusinessTies";
import ScoreBreakdownPolitician from "@/components/politician/ScoreBreakdownPolitician";
import PositionHistory from "@/components/politician/PositionHistory";
import PoliticianDisclaimer from "@/components/politician/PoliticianDisclaimer";
import { PoliticianShareCard } from "@/components/sharing/PoliticianShareCard";
import { ShareButtons } from "@/components/sharing/ShareButtons";
import { FloatingShareButton } from "@/components/sharing/FloatingShareButton";
import Breadcrumbs from "@/components/Breadcrumbs";
import { Header } from "@/components/layout/Header";
import { PARTY_LOGOS } from "@/lib/political/party-entity-mapping";

interface Props {
  params: Promise<{ id: string }>;
}

function formatEurosNarrative(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    return `${(abs / 1_000_000).toFixed(2).replace(".", ",")}M EUR`;
  }
  if (abs >= 1_000) {
    return `${Math.round(abs / 1000)}K EUR`;
  }
  return `${Math.round(abs)} EUR`;
}

interface EfecteData {
  change_eur: number | null;
  earliest_net: number | null;
  latest_net: number | null;
}

interface NarrativeInput {
  yearsInOffice: number | null;
  conflictCount: number;
  salaryEur: number | null;
}

function buildNarrative(input: NarrativeInput, efecte: EfecteData | null): string {
  const parts: string[] = [];

  // Years in office — core "menjometre" concept
  if (input.yearsInOffice != null && input.yearsInOffice > 5) {
    parts.push(`${input.yearsInOffice.toFixed(0)} anys-càrrec`);
  }

  // Patrimony change (if available)
  if (efecte?.change_eur != null && efecte.change_eur !== 0) {
    const sign = efecte.change_eur > 0 ? "+" : "-";
    const amount = formatEurosNarrative(efecte.change_eur);
    parts.push(`Patrimoni ${sign}${amount} durant el mandat`);
  }

  // BORME ties (if any)
  if (input.conflictCount > 0) {
    parts.push(
      `${input.conflictCount} vincle${input.conflictCount > 1 ? "s" : ""} empresarial${input.conflictCount > 1 ? "s" : ""}`
    );
  }

  return parts.join(" \u00b7 ");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const supabase = createServerClient();
  const { data } = await supabase
    .from("politicians")
    .select("name, party, effective_party, peer_group")
    .eq("id", id)
    .single();

  if (!data) return { title: "Polític no trobat — Menjometre.cat" };

  const partyLabel = (data.effective_party ?? data.party) && (data.effective_party ?? data.party) !== "NA" ? ` (${data.effective_party ?? data.party})` : "";
  const cleanName = displayName(data.name);
  const title = `${cleanName}${partyLabel} — Càrrecs Públics | Menjometre.cat`;
  const description = `Perfil de dades públiques de ${cleanName}${partyLabel}. Puntuació, patrimoni, vinculacions i trajectòria basats en dades públiques oficials.`;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      images: [{ url: `/api/og/politician?id=${id}`, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [{ url: `/api/og/politician?id=${id}`, width: 1200, height: 630 }],
    },
  };
}

export default async function PoliticianPage({ params }: Props) {
  const { id } = await params;
  const supabase = createServerClient();

  // Fetch all data in parallel
  const [politicianRes, declarationsRes, conflictsRes, efecteRes, positionsRes] =
    await Promise.all([
      supabase.from("politicians").select("id, name, party, effective_party, party_history, peer_group, position, department, appointment_date, cessation_date, score_total, score_opacitat, score_xarxa_control, score_efecte_carrec, score_acumulacio, score_retribucio, is_highlighted, years_in_office, salary_eur, score_components, source, updated_at, total_public_years, total_public_years_pctl, accumulated_years, accumulated_years_pctl, is_active, pctl_rank, borme_company_count").eq("id", id).single(),
      supabase
        .from("political_declarations")
        .select("*")
        .eq("politician_id", id)
        .order("legislature", { ascending: true }),
      supabase
        .from("political_conflicts")
        .select("*")
        .eq("politician_id", id)
        .order("total_public_funds", { ascending: false, nullsFirst: false }),
      supabase
        .from("political_efecte_carrec")
        .select("*")
        .eq("politician_id", id)
        .maybeSingle(),
      supabase
        .from("politician_positions")
        .select("id, position, department, start_date, end_date, salary_eur, source, institution")
        .eq("politician_id", id)
        .order("start_date", { ascending: false }),
    ]);

  const politician = politicianRes.data;
  if (!politician) notFound();

  const rawDeclarations = declarationsRes.data ?? [];
  const rawConflicts = conflictsRes.data ?? [];

  // Deduplicate declarations by legislature — keep best source per legislature
  // Priority: live > wayback > 3cat (live has most detailed/accurate data)
  const SOURCE_PRIORITY: Record<string, number> = { live: 3, wayback: 2, "3cat": 1 };
  const declByLeg = new Map<number, typeof rawDeclarations[0]>();
  for (const d of rawDeclarations) {
    const existing = declByLeg.get(d.legislature);
    const dPrio = SOURCE_PRIORITY[d.source] ?? 0;
    const existPrio = existing ? (SOURCE_PRIORITY[existing.source] ?? 0) : -1;
    if (!existing || dPrio > existPrio) {
      declByLeg.set(d.legislature, d);
    }
  }
  const declarations = [...declByLeg.values()].sort((a, b) => a.legislature - b.legislature);
  const positions = positionsRes.data ?? [];
  const efecte = efecteRes.data;

  // Resolve entity slugs for conflicts (no FK exists, so look up separately)
  let conflicts = rawConflicts;
  const entityIds = [...new Set(rawConflicts.map(c => c.entity_id).filter(Boolean))];
  if (entityIds.length > 0) {
    const { data: entitySlugs } = await supabase
      .from("entities")
      .select("id, slug")
      .in("id", entityIds);
    const slugMap = new Map((entitySlugs ?? []).map(e => [e.id, e.slug]));
    conflicts = rawConflicts.map(c => ({
      ...c,
      entities: c.entity_id && slugMap.has(c.entity_id) ? { slug: slugMap.get(c.entity_id)! } : null,
    }));
  }

  const partyLabel = (politician.effective_party ?? politician.party) && (politician.effective_party ?? politician.party) !== "NA" ? (politician.effective_party ?? politician.party) : null;
  const shareText = `${politician.name}${partyLabel ? ` (${partyLabel})` : ""} — perfil de dades públiques al Menjometre.\n#Menjometre #TransparènciaCat`;
  const shareUrl = `https://menjometre.cat/politica/representant/${politician.id}`;
  const ogImageUrl = `/api/og/politician?id=${politician.id}`;

  const isDiputat = ['parlament', '3cat'].includes(politician.source) || politician.peer_group === 'Diputat';
  const hasEfecteData = efecte != null && efecte.change_eur != null;

  // Build narrative line — prefer total_public_years (merged intervals) over years_in_office
  const narrativeYears = politician.total_public_years ?? politician.years_in_office;
  const narrative = buildNarrative(
    {
      yearsInOffice: narrativeYears,
      conflictCount: conflicts.length,
      salaryEur: politician.salary_eur,
    },
    efecte ? { change_eur: efecte.change_eur, earliest_net: efecte.earliest_net, latest_net: efecte.latest_net } : null
  );

  // Format updated_at for "last updated" display
  const updatedAt = politician.updated_at
    ? new Date(politician.updated_at).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" })
    : null;

  const hasPatrimony = declarations.length >= 2;
  const hasScore = politician.score_total != null;

  return (
    <>
      <Header />
      <main className="min-h-screen">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {/* Breadcrumbs */}
        <section className="mb-4 fade-up">
          <Breadcrumbs items={[
            { label: "Inici", href: "/" },
            { label: "Política", href: "/politica" },
            ...(partyLabel ? [{ label: partyLabel, href: `/politica/partit/${encodeURIComponent(partyLabel)}` }] : []),
            { label: politician.name },
          ]} />
        </section>

        {/* 1. Hero — shareable screenshot section */}
        <section className="mb-6 fade-up">
          <HeroPolitician
            name={politician.name}
            party={politician.party}
            partyHistory={politician.party_history ?? null}
            partyLogoSrc={partyLabel ? (PARTY_LOGOS[partyLabel] ?? null) : null}
            peerGroup={politician.peer_group}
            position={politician.position}
            department={politician.department}
            appointmentDate={politician.appointment_date}
            cessationDate={politician.cessation_date}
            scoreTotal={politician.score_total}
            scoreOpacitat={politician.score_opacitat}
            scoreXarxaControl={politician.score_xarxa_control}
            scoreEfecteCarrec={(isDiputat || hasEfecteData) ? politician.score_efecte_carrec : null}
            scoreAcumulacio={politician.score_acumulacio}
            scoreRetribucio={politician.score_retribucio}
            isHighlighted={politician.is_highlighted}
            yearsInOffice={politician.total_public_years ?? politician.years_in_office}
            salaryEur={politician.salary_eur}
            scoreComponents={politician.score_components ?? 0}
            source={politician.source}
            conflictCount={conflicts.length}
            declarationCount={declarations.length}
            narrative={narrative}
            accumulatedYears={politician.accumulated_years ?? politician.total_public_years ?? politician.years_in_office}
            pctlRank={politician.accumulated_years_pctl != null ? Math.round(politician.accumulated_years_pctl) : null}
            bormeCompanyCount={conflicts.filter((c: { is_institutional?: boolean }) => !c.is_institutional).length}
          />
        </section>

        {/* 2. El Patrimoni — juicy content first */}
        {hasPatrimony && (
          <section className="mb-6 fade-up fade-up-delay-1">
            <PatrimonyTimeline
              declarations={declarations}
              efecte={efecte}
            />
          </section>
        )}

        {/* 3. Score breakdown — 2 scored components */}
        {hasScore && (
          <section className="mb-6 fade-up fade-up-delay-2">
            <ScoreBreakdownPolitician
              opacitat={politician.score_opacitat}
              xarxaControl={politician.score_xarxa_control}
              efecteCarrec={politician.score_efecte_carrec}
              acumulacio={politician.score_acumulacio}
              retribucio={politician.score_retribucio}
              scoreTotal={politician.score_total}
              yearsInOffice={politician.total_public_years ?? politician.years_in_office}
              peerGroup={politician.peer_group ?? "Càrrec públic"}
              isDiputat={isDiputat}
              efecteData={efecte ? {
                earliestNet: efecte.earliest_net,
                latestNet: efecte.latest_net,
                changeEur: efecte.change_eur,
                earliestLegislature: efecte.earliest_legislature,
                latestLegislature: efecte.latest_legislature,
                changePct: efecte.change_pct,
                estimatedSalaryTotal: efecte.estimated_salary_total,
                efecteRatio: efecte.efecte_ratio,
              } : null}
              conflictSummary={(() => {
                const priv = conflicts.filter(c => !c.is_institutional);
                const top = priv[0]; // already sorted by total_public_funds DESC
                return {
                  privateTies: priv.length,
                  institutionalTies: conflicts.filter(c => c.is_institutional).length,
                  topCompanyName: top?.company_name ?? null,
                  topCompanyFunds: top?.total_public_funds ?? null,
                };
              })()}
              declarationCategories={declarations.length > 0 ? (() => {
                const d = declarations[declarations.length - 1];
                const hasRealEstate = (d.real_estate_count > 0 || d.real_estate_total > 0);
                const hasFinancial = d.financial_assets_total > 0;
                const hasVehicles = d.vehicles_count > 0;
                const hasDebtInfo = d.debts_total > 0 || d.total_patrimony_net < d.total_assets;
                return {
                  hasRealEstate,
                  hasFinancial,
                  hasVehicles,
                  hasDebtInfo,
                  totalFilled: [hasRealEstate, hasFinancial, hasVehicles, hasDebtInfo].filter(Boolean).length,
                };
              })() : null}
              politicianName={politician.name}
            />
          </section>
        )}

        {/* 4. Trajectòria de càrrecs */}
        <section className="mb-6 fade-up fade-up-delay-2">
          <PositionHistory
            positions={positions}
            totalPublicYears={politician.total_public_years}
            totalPublicYearsPctl={politician.total_public_years_pctl}
            accumulatedYears={politician.accumulated_years}
            accumulatedYearsPctl={politician.accumulated_years_pctl}
            fallbackPosition={politician.position}
            fallbackDepartment={politician.department}
            fallbackAppointmentDate={politician.appointment_date}
            fallbackCessationDate={politician.cessation_date}
            fallbackSalaryEur={politician.salary_eur}
            fallbackSource={politician.source}
            peerGroup={politician.peer_group ?? "Carrec public"}
          />
        </section>

        {/* 5. Vincles Empresarials — always visible */}
        <section className="mb-6 fade-up fade-up-delay-2">
          <BusinessTies conflicts={conflicts} />
        </section>

        {/* 6. Social share card */}
        {hasScore && (
          <section className="mb-6 fade-up fade-up-delay-2">
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="font-heading text-xl sm:text-2xl font-semibold">
                Comparteix
              </h2>
            </div>
            <PoliticianShareCard
              name={politician.name}
              party={partyLabel}
              partyLogoSrc={partyLabel ? (PARTY_LOGOS[partyLabel] ?? null) : null}
              position={politician.source === "parlament" ? "Diputat/da" : politician.position ?? politician.peer_group}
              score={politician.score_total ?? 0}
              scoreAcumulacio={politician.score_acumulacio}
              scoreEfecteCarrec={(isDiputat || hasEfecteData) ? politician.score_efecte_carrec : null}
              yearsInOffice={politician.total_public_years ?? politician.years_in_office}
              salaryEur={politician.salary_eur}
            />
            <div className="mt-3">
              <ShareButtons url={shareUrl} text={shareText} ogImageUrl={ogImageUrl} />
            </div>
          </section>
        )}

        {/* 7. Disclaimer — always last */}
        <section className="mb-8 fade-up fade-up-delay-2">
          <PoliticianDisclaimer />
        </section>

        {/* Last updated timestamp */}
        {updatedAt && (
          <p className="text-xs text-foreground-subtle text-center">
            Darrera actualització: {updatedAt}
          </p>
        )}
      </div>

      {/* Floating share button */}
      <FloatingShareButton url={shareUrl} text={shareText} />
    </main>
    </>
  );
}
