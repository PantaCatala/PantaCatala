import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { HeroDonut } from "@/components/HeroDonut";
import { TaxImpactCards } from "@/components/shared/TaxImpactCards";
import { formatEuros, formatNumber, formatDate } from "@/lib/utils";
import type { Entity } from "@/types";

export const revalidate = 3600; // Cache homepage for 1 hour

async function getStats() {
  const supabase = createServerClient();

  const [
    { data: homepageStats },
    { data: topEntities },
    { data: topScored },
    { data: topContractors },
    { data: topSoleSource },
    { data: lastSync },
  ] = await Promise.all([
    supabase.rpc("get_homepage_stats").single<{
      total_amount: number; entity_count: number; grant_count: number;
      person_count: number; person_amount: number;
      recent_amount: number; recent_grant_count: number;
      recent_first_year: number; recent_last_year: number;
      contract_amount: number; contract_count: number; contractor_count: number;
    }>(),
    supabase
      .from("entities")
      .select("id, slug, name, cif, total_amount, total_grants, menjometre_score, municipality")
      .gt("total_amount", 0)
      .eq("is_anonymized", false)
      .eq("is_person", false)
      .order("total_amount", { ascending: false })
      .limit(5),
    supabase
      .from("entities")
      .select("id, slug, name, cif, total_amount, total_grants, menjometre_score, municipality")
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
      .select("id, slug, name, cif, total_contract_amount, total_contracts, sole_source_pct, municipality")
      .gt("sole_source_pct", 0)
      .gte("total_contracts", 10)
      .eq("is_anonymized", false)
      .eq("is_person", false)
      .order("sole_source_pct", { ascending: false })
      .limit(5),
    supabase
      .from("data_sync_log")
      .select("completed_at")
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(1),
  ]);

  return {
    entityCount: Number(homepageStats?.entity_count ?? 0),
    grantCount: Number(homepageStats?.grant_count ?? 0),
    totalAmount: Number(homepageStats?.total_amount ?? 0),
    contractAmount: Number(homepageStats?.contract_amount ?? 0),
    contractCount: Number(homepageStats?.contract_count ?? 0),
    contractorCount: Number(homepageStats?.contractor_count ?? 0),
    personCount: Number(homepageStats?.person_count ?? 0),
    personAmount: Number(homepageStats?.person_amount ?? 0),
    recentAmount: Number(homepageStats?.recent_amount ?? 0),
    recentFirstYear: homepageStats?.recent_first_year ?? null,
    recentLastYear: homepageStats?.recent_last_year ?? null,
    topEntities: (topEntities ?? []) as Entity[],
    topScored: (topScored ?? []) as Entity[],
    topContractors: (topContractors ?? []) as Entity[],
    topSoleSource: (topSoleSource ?? []) as Entity[],
    lastUpdated: lastSync?.[0]?.completed_at ?? null,
  };
}

function GrantEntityRow({ entity, index, showScore }: { entity: Entity; index: number; showScore?: boolean }) {
  return (
    <Link
      href={`/entitat/${entity.cif || entity.slug}`}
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
          {formatEuros(entity.total_amount)} · {entity.total_grants} subvencions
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

function ContractEntityRow({ entity, index, showPct }: { entity: Entity; index: number; showPct?: boolean }) {
  return (
    <Link
      href={`/entitat/${entity.cif || entity.slug}`}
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
      {showPct && entity.sole_source_pct > 0 ? (
        <span className={`text-xs tabular-nums font-medium px-2.5 py-1 rounded-full ${
          entity.sole_source_pct >= 50 ? "bg-red-500/10 text-red-600" :
          entity.sole_source_pct >= 25 ? "bg-orange-500/10 text-orange-600" :
          "bg-yellow-500/10 text-yellow-700"
        }`}>
          {entity.sole_source_pct.toFixed(0)}%
        </span>
      ) : !showPct ? (
        <span className="text-xs tabular-nums text-primary font-semibold whitespace-nowrap">
          {formatEuros(entity.total_contract_amount)}
        </span>
      ) : null}
    </Link>
  );
}

export default async function HomePage() {
  const stats = await getStats();

  // Donut segments by score category
  const donutSegments = [
    { label: "baix", value: 60, color: "#2D9B52" },
    { label: "moderat", value: 25, color: "#D9A825" },
    { label: "alt", value: 10, color: "#E05A00" },
    { label: "molt-alt", value: 5, color: "#E8342E" },
  ];

  const totalPublicFunds = stats.totalAmount + stats.contractAmount;
  // Donut shows grants-only total since score segments are grants-only
  const donutAmountFormatted = formatEuros(stats.totalAmount);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Menjòmetre",
    url: "https://menjometre.cat",
    description: "Observatori independent de subvencions i contractes públics de Catalunya",
    logo: "https://menjometre.cat/icon-512.png",
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <main className="flex-1">
        {/* Hero */}
        <section className="py-16 sm:py-24 px-4 relative overflow-hidden">
          <div className="max-w-5xl mx-auto relative">
            <div className="flex flex-col lg:flex-row items-center gap-10 lg:gap-16">
              {/* Text side */}
              <div className="flex-1">
                <p className="text-xs uppercase tracking-[0.3em] text-primary mb-6 fade-up">
                  Observatori independent de subvencions i contractes públics
                </p>

                <h1 className="text-5xl sm:text-7xl lg:text-8xl leading-[0.9] mb-8 font-heading fade-up fade-up-delay-1">
                  On van els<br />
                  <em className="italic">teus</em><br />
                  <span className="text-primary" style={{ textShadow: "0 0 40px rgba(232,52,46,0.15)" }}>impostos?</span>
                </h1>

                <p className="text-foreground-muted text-base sm:text-lg mb-10 max-w-xl leading-relaxed fade-up fade-up-delay-2">
                  {formatEuros(stats.totalAmount)} en subvencions públiques.{" "}
                  {formatNumber(stats.entityCount)} entitats beneficiaries.{" "}
                  Dades 2016–2026, obertes i auditables. Ajuda ciutadans i periodistes a fiscalitzar la despesa pública.
                </p>

                {/* CTA */}
                <div className="flex flex-wrap gap-4 fade-up fade-up-delay-3">
                  <Link
                    href="/subvencions"
                    className="bg-foreground text-white text-xs uppercase tracking-[0.15em] font-semibold px-6 py-3 rounded-xl hover:bg-primary transition-colors"
                  >
                    Subvencions
                  </Link>
                  <Link
                    href="/contractes"
                    className="bg-foreground text-white text-xs uppercase tracking-[0.15em] font-semibold px-6 py-3 rounded-xl hover:bg-primary transition-colors"
                  >
                    Contractes
                  </Link>
                  <Link
                    href="/metodologia"
                    className="text-xs uppercase tracking-[0.15em] text-foreground-muted hover:text-primary px-6 py-3"
                  >
                    Com funciona →
                  </Link>
                </div>
              </div>

              {/* Donut side */}
              <div className="fade-up fade-up-delay-2">
                <HeroDonut
                  totalAmount={donutAmountFormatted}
                  segments={donutSegments}
                />
                {/* Legend */}
                <div className="flex flex-wrap justify-center gap-3 mt-4">
                  {donutSegments.map((s) => (
                    <span key={s.label} className="flex items-center gap-1.5 text-xs uppercase tracking-[0.1em] text-foreground-subtle">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      {s.label === "molt-alt" ? "Molt alt" : s.label.charAt(0).toUpperCase() + s.label.slice(1)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Global Stats — 4 cards */}
        <section className="py-16 px-4 border-t border-border-subtle">
          <div className="max-w-5xl mx-auto">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="glass p-6 text-center glass-in">
                <p className="text-xl sm:text-3xl md:text-4xl text-primary font-heading mb-2">
                  {formatEuros(totalPublicFunds)}
                </p>
                <p className="text-xs uppercase tracking-[0.2em] text-foreground-subtle">
                  Fons públics totals
                </p>
              </div>
              <div className="glass p-6 text-center glass-in" style={{ animationDelay: "0.1s" }}>
                <p className="text-xl sm:text-3xl md:text-4xl text-foreground font-heading mb-2">
                  {formatNumber(stats.entityCount)}
                </p>
                <p className="text-xs uppercase tracking-[0.2em] text-foreground-subtle">
                  Entitats
                </p>
              </div>
              <div className="glass p-6 text-center glass-in" style={{ animationDelay: "0.2s" }}>
                <p className="text-xl sm:text-3xl md:text-4xl text-foreground font-heading mb-2">
                  {formatEuros(stats.totalAmount)}
                </p>
                <p className="text-xs uppercase tracking-[0.2em] text-foreground-subtle">
                  Subvencions
                </p>
              </div>
              <div className="glass p-6 text-center glass-in" style={{ animationDelay: "0.3s" }}>
                <p className="text-xl sm:text-3xl md:text-4xl text-foreground font-heading mb-2">
                  {formatEuros(stats.contractAmount)}
                </p>
                <p className="text-xs uppercase tracking-[0.2em] text-foreground-subtle">
                  Contractes
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Tax Impact */}
        <section className="py-8 px-4">
          <div className="max-w-5xl mx-auto">
            <TaxImpactCards
              totalAmount={stats.totalAmount}
              calculationAmount={stats.recentAmount}
              firstYear={stats.recentFirstYear ?? undefined}
              lastYear={stats.recentLastYear ?? undefined}
              contextLabel="subvencions públiques"
              variant="full"
            />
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

              {/* Top Sole Source */}
              <div>
                <div className="flex items-baseline gap-4 mb-6">
                  <h2 className="text-2xl sm:text-3xl font-heading">
                    Més sense <em className="italic">competència</em>
                  </h2>
                  <span className="text-xs uppercase tracking-[0.2em] text-primary">
                    Top 5
                  </span>
                </div>

                {stats.topSoleSource.length > 0 ? (
                  <div className="space-y-2">
                    {stats.topSoleSource.map((entity, index) => (
                      <ContractEntityRow key={entity.id} entity={entity} index={index} showPct />
                    ))}
                  </div>
                ) : (
                  <div className="glass text-center text-foreground-muted py-12">
                    <p className="text-lg mb-2">Encara no hi ha dades</p>
                  </div>
                )}
              </div>
            </div>

            {/* Two CTAs */}
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link
                href="/subvencions"
                className="inline-block bg-foreground text-white text-xs uppercase tracking-[0.15em] font-semibold px-6 py-3 rounded-xl hover:bg-primary transition-colors"
              >
                Veure subvencions →
              </Link>
              <Link
                href="/contractes"
                className="inline-block bg-foreground text-white text-xs uppercase tracking-[0.15em] font-semibold px-6 py-3 rounded-xl hover:bg-primary transition-colors"
              >
                Veure contractes →
              </Link>
            </div>
          </div>
        </section>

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
