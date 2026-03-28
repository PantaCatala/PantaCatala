import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { SearchAutocomplete } from "@/components/SearchAutocomplete";
import { AggregateYearlyChart } from "@/components/charts/AggregateYearlyChart";
import { formatEuros, formatNumber, formatDate } from "@/lib/utils";
import { SANKEY_FLOWS } from "@/lib/budget-sankey-data";
import type { Entity } from "@/types";

// Full Generalitat budget execution across all tracked years (2014–2025)
const PRESSUPOSTOS_TOTAL = SANKEY_FLOWS.reduce((s, r) => s + r.total, 0);

export const revalidate = 60; // Cache homepage for 1 minute (self-heal from failed renders)

async function getStats() {
  const supabase = createServerClient();

  const [
    { data: homepageStats },
    { data: topEntities },
    { data: topScored },
    { data: topContractors },
    { data: topSoleSource },
    { data: lastSync },
    { data: yearlyTotals },
    { data: partySalaries },
  ] = await Promise.all([
    supabase.rpc("get_homepage_stats").single<{
      total_amount: number; entity_count: number; grant_count: number;
      person_count: number; person_amount: number;
      recent_amount: number; recent_grant_count: number;
      recent_first_year: number; recent_last_year: number;
      contract_amount: number; contract_count: number; contractor_count: number;
      budget_transfer_amount: number; budget_transfer_entity_count: number;
    }>(),
    supabase
      .from("entities")
      .select("id, slug, name, cif, total_amount, total_grants, total_contracts, total_public_funds, menjometre_score, municipality")
      .gt("total_amount", 0)
      .eq("is_anonymized", false)
      .eq("is_person", false)
      .order("total_amount", { ascending: false })
      .limit(5),
    supabase
      .from("entities")
      .select("id, slug, name, cif, total_amount, total_grants, total_contracts, total_public_funds, menjometre_score, municipality")
      .gt("menjometre_score", 0)
      .eq("is_anonymized", false)
      .eq("is_person", false)
      .order("menjometre_score", { ascending: false })
      .limit(5),
    supabase
      .from("entities")
      .select("id, slug, name, cif, total_contract_amount, total_contracts, sole_source_pct, municipality")
      .gt("total_contract_amount", 0)
      .eq("is_anonymized", false)
      .eq("is_person", false)
      .order("total_contract_amount", { ascending: false })
      .limit(5),
    supabase
      .from("entities")
      .select("id, slug, name, cif, total_contract_amount, total_contracts, fragmentation_risk, fragmentation_count, municipality")
      .gte("fragmentation_count", 5)
      .gte("total_contracts", 10)
      .eq("is_anonymized", false)
      .eq("is_person", false)
      .order("fragmentation_count", { ascending: false })
      .limit(5),
    supabase
      .from("data_sync_log")
      .select("completed_at")
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(1),
    supabase.rpc("get_yearly_totals"),
    supabase.from("party_scores").select("total_salary_mass").not("total_salary_mass", "is", null),
  ]);

  const politicsSalaryTotal = (partySalaries ?? [])
    .reduce((s: number, r: { total_salary_mass: number }) => s + (r.total_salary_mass ?? 0), 0);

  return {
    entityCount: Number(homepageStats?.entity_count ?? 0),
    grantCount: Number(homepageStats?.grant_count ?? 0),
    totalAmount: Number(homepageStats?.total_amount ?? 0),
    contractAmount: Number(homepageStats?.contract_amount ?? 0),
    contractCount: Number(homepageStats?.contract_count ?? 0),
    contractorCount: Number(homepageStats?.contractor_count ?? 0),
    budgetTransferAmount: Number(homepageStats?.budget_transfer_amount ?? 0),
    budgetTransferEntityCount: Number(homepageStats?.budget_transfer_entity_count ?? 0),
    personCount: Number(homepageStats?.person_count ?? 0),
    personAmount: Number(homepageStats?.person_amount ?? 0),
    recentAmount: Number(homepageStats?.recent_amount ?? 0),
    recentFirstYear: homepageStats?.recent_first_year ?? null,
    recentLastYear: homepageStats?.recent_last_year ?? null,
    topEntities: (topEntities ?? []) as Entity[],
    topScored: (topScored ?? []) as Entity[],
    topContractors: (topContractors ?? []) as Entity[],
    topFragmentation: (topSoleSource ?? []) as Entity[],
    yearlyTotals: ((yearlyTotals ?? []) as { year: number; grant_amount: number; contract_amount: number }[]).map((r) => ({
      year: Number(r.year),
      grantAmount: Number(r.grant_amount),
      contractAmount: Number(r.contract_amount),
    })).filter((d) => d.year >= 2016 && d.year <= new Date().getFullYear()),
    lastUpdated: lastSync?.[0]?.completed_at ?? null,
    politicsSalaryTotal,
  };
}

function GrantEntityRow({ entity, index, showScore }: { entity: Entity; index: number; showScore?: boolean }) {
  return (
    <Link
      href={`/entitat/${entity.slug.toLowerCase()}`}
      className="glass glass-hover flex items-center gap-4 p-4 group"
    >
      <span className="text-2xl text-foreground-subtle w-10 text-right tabular-nums font-heading">
        {String(index + 1).padStart(2, "0")}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm truncate group-hover:text-primary transition-colors">
          {entity.name}
        </p>
        <p className="text-xs text-foreground-subtle mt-0.5">
          {formatEuros(entity.total_public_funds || entity.total_amount)}
          {entity.total_grants > 0 && ` · ${entity.total_grants} subv.`}
          {entity.total_contracts > 0 && ` · ${entity.total_contracts} contr.`}
          {entity.municipality && ` · ${entity.municipality}`}
        </p>
      </div>
      {showScore && entity.menjometre_score > 0 && (
        <span className={`text-xs tabular-nums font-medium px-2.5 py-1 rounded-full ${
          entity.menjometre_score > 75 ? "bg-red-500/10 text-red-600" :
          entity.menjometre_score > 50 ? "bg-orange-500/10 text-orange-600" :
          entity.menjometre_score > 25 ? "bg-yellow-500/10 text-yellow-700" :
          "bg-green-500/10 text-green-700"
        }`}>
          {entity.menjometre_score.toFixed(1)}
        </span>
      )}
      {!showScore && (
        <span className="text-xs tabular-nums text-primary font-semibold whitespace-nowrap">
          {formatEuros(entity.total_amount)}
        </span>
      )}
    </Link>
  );
}

function ContractEntityRow({ entity, index, showFragmentation }: { entity: Entity; index: number; showFragmentation?: boolean }) {
  return (
    <Link
      href={`/entitat/${entity.slug.toLowerCase()}`}
      className="glass glass-hover flex items-center gap-4 p-4 group"
    >
      <span className="text-2xl text-foreground-subtle w-10 text-right tabular-nums font-heading">
        {String(index + 1).padStart(2, "0")}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm truncate group-hover:text-primary transition-colors">
          {entity.name}
        </p>
        <p className="text-xs text-foreground-subtle mt-0.5">
          {formatEuros(entity.total_contract_amount)} · {entity.total_contracts} contractes
          {entity.municipality && ` · ${entity.municipality}`}
        </p>
      </div>
      {showFragmentation && entity.fragmentation_count > 0 ? (
        <span className={`text-xs tabular-nums font-medium px-2.5 py-1 rounded-full ${
          entity.fragmentation_risk >= 75 ? "bg-red-500/10 text-red-600" :
          entity.fragmentation_risk >= 50 ? "bg-orange-500/10 text-orange-600" :
          "bg-yellow-500/10 text-yellow-700"
        }`}>
          {entity.fragmentation_count} frag.
        </span>
      ) : !showFragmentation ? (
        <span className="text-xs tabular-nums text-primary font-semibold whitespace-nowrap">
          {formatEuros(entity.total_contract_amount)}
        </span>
      ) : null}
    </Link>
  );
}

export default async function HomePage() {
  const stats = await getStats();

  const totalPublicFunds = stats.totalAmount + stats.contractAmount + PRESSUPOSTOS_TOTAL + (stats.politicsSalaryTotal || 0);

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "Menjòmetre",
      url: "https://menjometre.cat",
      description: "Observatori independent de subvencions i contractes públics de Catalunya",
      logo: "https://menjometre.cat/icon-512.png",
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "Menjòmetre",
      url: "https://menjometre.cat",
      potentialAction: {
        "@type": "SearchAction",
        target: "https://menjometre.cat/subvencions?q={search_term_string}",
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "Dataset",
      name: "Menjòmetre — Subvencions i contractes públics de Catalunya",
      description: "Base de dades de 19,5 milions de subvencions i 1,7 milions de contractes públics a Catalunya (2016-2026). Fonts: RAISC, BDNS, Dades Obertes de Catalunya.",
      url: "https://menjometre.cat",
      license: "https://www.gnu.org/licenses/agpl-3.0.html",
      temporalCoverage: "2016/2026",
      spatialCoverage: {
        "@type": "Place",
        name: "Catalunya, Espanya",
      },
      distribution: {
        "@type": "DataDownload",
        encodingFormat: "text/html",
        contentUrl: "https://menjometre.cat/subvencions",
      },
      creator: {
        "@type": "Organization",
        name: "Menjòmetre",
        url: "https://menjometre.cat",
      },
    },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      <main className="flex-1">
        {/* Hero — Search First */}
        <section className="py-20 sm:py-32 px-4 relative">
          <div className="max-w-3xl mx-auto relative text-center">
            <h1 className="text-4xl sm:text-6xl lg:text-7xl leading-[0.9] mb-6 font-heading fade-up fade-up-delay-1">
              On van els teus<br />
              <span className="text-primary" style={{ textShadow: "0 0 40px rgba(232,52,46,0.15)" }}>impostos?</span>
            </h1>

            <p className="text-foreground-muted text-base sm:text-lg mb-8 max-w-xl mx-auto leading-relaxed fade-up fade-up-delay-2">
              Cerca qualsevol entitat, empresa o organisme. Dades obertes i auditables.
            </p>

            {/* Inline metrics */}
            <div className="flex flex-wrap justify-center gap-x-8 gap-y-2 mb-10 fade-up fade-up-delay-3">
              <div className="text-center">
                <p className="text-xl sm:text-2xl font-heading text-primary tabular-nums">
                  {formatEuros(totalPublicFunds)}
                </p>
                <p className="text-[10px] uppercase tracking-[0.2em] text-foreground-subtle">
                  Fons públics analitzats
                </p>
              </div>
              <div className="text-center">
                <p className="text-xl sm:text-2xl font-heading text-foreground tabular-nums">
                  {formatNumber(stats.entityCount)}
                </p>
                <p className="text-[10px] uppercase tracking-[0.2em] text-foreground-subtle">
                  Entitats
                </p>
              </div>
              <div className="text-center">
                <p className="text-xl sm:text-2xl font-heading text-foreground tabular-nums">
                  2014–2026
                </p>
                <p className="text-[10px] uppercase tracking-[0.2em] text-foreground-subtle">
                  Cobertura temporal
                </p>
              </div>
            </div>

            {/* Search — Primary CTA */}
            <div className="max-w-lg mx-auto relative z-10 fade-up fade-up-delay-3">
              <SearchAutocomplete />
            </div>
          </div>
        </section>

        {/* Top 5 — Four Quadrants */}
        <section className="py-16 px-4 border-t border-border-subtle">
          <div className="max-w-5xl mx-auto">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Top Grant Amount */}
              <div>
                <div className="flex items-baseline gap-4 mb-6">
                  <h2 className="text-2xl sm:text-3xl font-heading">
                    Top <em className="italic">subvencions</em>
                  </h2>
                  <span className="text-xs uppercase tracking-[0.2em] text-primary">
                    Top 5
                  </span>
                </div>

                {stats.topEntities.length > 0 ? (
                  <div className="space-y-2">
                    {stats.topEntities.map((entity, index) => (
                      <GrantEntityRow key={entity.id} entity={entity} index={index} />
                    ))}
                  </div>
                ) : (
                  <div className="glass text-center text-foreground-muted py-12">
                    <p className="text-lg mb-2">Encara no hi ha dades</p>
                  </div>
                )}
              </div>

              {/* Top Contractors */}
              <div>
                <div className="flex items-baseline gap-4 mb-6">
                  <h2 className="text-2xl sm:text-3xl font-heading">
                    Top <em className="italic">contractistes</em>
                  </h2>
                  <span className="text-xs uppercase tracking-[0.2em] text-primary">
                    Top 5
                  </span>
                </div>

                {stats.topContractors.length > 0 ? (
                  <div className="space-y-2">
                    {stats.topContractors.map((entity, index) => (
                      <ContractEntityRow key={entity.id} entity={entity} index={index} />
                    ))}
                  </div>
                ) : (
                  <div className="glass text-center text-foreground-muted py-12">
                    <p className="text-lg mb-2">Encara no hi ha dades</p>
                  </div>
                )}
              </div>

              {/* Top Scores */}
              <div>
                <div className="flex items-baseline gap-4 mb-6">
                  <h2 className="text-2xl sm:text-3xl font-heading">
                    Score més <em className="italic">alt</em>
                  </h2>
                  <span className="text-xs uppercase tracking-[0.2em] text-primary">
                    Top 5
                  </span>
                </div>

                {stats.topScored.length > 0 ? (
                  <div className="space-y-2">
                    {stats.topScored.map((entity, index) => (
                      <GrantEntityRow key={entity.id} entity={entity} index={index} showScore />
                    ))}
                  </div>
                ) : (
                  <div className="glass text-center text-foreground-muted py-12">
                    <p className="text-lg mb-2">Encara no hi ha scores</p>
                  </div>
                )}
              </div>

              {/* Top Fragmentation */}
              <div>
                <div className="flex items-baseline gap-4 mb-6">
                  <h2 className="text-2xl sm:text-3xl font-heading">
                    Ranking de <em className="italic">fragmentació</em>
                  </h2>
                  <span className="text-xs uppercase tracking-[0.2em] text-primary">
                    Top 5
                  </span>
                </div>

                {stats.topFragmentation.length > 0 ? (
                  <div className="space-y-2">
                    {stats.topFragmentation.map((entity, index) => (
                      <ContractEntityRow key={entity.id} entity={entity} index={index} showFragmentation />
                    ))}
                  </div>
                ) : (
                  <div className="glass text-center text-foreground-muted py-12">
                    <p className="text-lg mb-2">Encara no hi ha dades</p>
                  </div>
                )}
              </div>
            </div>

            {/* CTAs */}
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/subvencions" className="inline-block bg-foreground text-white text-xs uppercase tracking-[0.15em] font-semibold px-5 py-3 rounded-xl hover:bg-primary transition-colors">
                Veure subvencions →
              </Link>
              <Link href="/contractes" className="inline-block bg-foreground text-white text-xs uppercase tracking-[0.15em] font-semibold px-5 py-3 rounded-xl hover:bg-primary transition-colors">
                Veure contractes →
              </Link>
              <Link href="/pressupostos" className="inline-block bg-foreground text-white text-xs uppercase tracking-[0.15em] font-semibold px-5 py-3 rounded-xl hover:bg-primary transition-colors">
                Veure pressupostos →
              </Link>
              <Link href="/politica" className="inline-block bg-foreground text-white text-xs uppercase tracking-[0.15em] font-semibold px-5 py-3 rounded-xl hover:bg-primary transition-colors">
                Veure política →
              </Link>
            </div>
          </div>
        </section>

        {/* Aggregate Yearly Evolution */}
        {stats.yearlyTotals.length > 0 && (
          <section className="py-8 px-4 border-t border-border-subtle">
            <div className="max-w-5xl mx-auto">
              <AggregateYearlyChart data={stats.yearlyTotals} mode="stacked" />
            </div>
          </section>
        )}

        {/* Last Updated */}
        {stats.lastUpdated && (
          <div className="text-center py-6 text-foreground-subtle text-xs uppercase tracking-[0.2em] border-t border-border-subtle">
            Última actualització: {formatDate(stats.lastUpdated)}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
