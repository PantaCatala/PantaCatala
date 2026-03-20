import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/layout/Header";
import PoliticianTable from "@/components/politics/PoliticianTable";
import PoliticianDisclaimer from "@/components/politician/PoliticianDisclaimer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { PARTY_LOGOS } from "@/lib/political/party-entity-mapping";
import { employerCost } from "@/lib/political/score-display";
import { PartyShareCard } from "@/components/sharing/PartyShareCard";
import { ShareButtons } from "@/components/sharing/ShareButtons";

interface Props {
  params: Promise<{ slug: string }>;
}

function formatEuros(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M €`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K €`;
  return `${Math.round(amount)} €`;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const partyName = decodeURIComponent(slug);
  return {
    title: `${partyName} — Càrrecs Públics | Menjometre.cat`,
    description: `Perfil de dades públiques de ${partyName}. Càrrecs públics, anys en càrrec, retribucions i massa salarial.`,
  };
}

export default async function PartyDetailPage({ params }: Props) {
  const { slug } = await params;
  const partyName = decodeURIComponent(slug);

  const supabase = createServerClient();

  const [partyRes, politiciansRes, allPartyPoliticiansRes] = await Promise.all([
    supabase
      .from("party_scores")
      .select("*")
      .eq("party", partyName)
      .single(),
    supabase
      .from("politicians")
      .select(
        "id, name, name_normalized, party, peer_group, position, department, score_total, years_in_office, accumulated_years, salary_eur, source"
      )
      .eq("party", partyName)
      .not("score_total", "is", null)
      .order("years_in_office", { ascending: false, nullsFirst: false })
      .limit(1000),
    // All politicians (including unscored) for role distribution
    supabase
      .from("politicians")
      .select("peer_group, source, salary_eur")
      .eq("party", partyName)
      .limit(2000),
  ]);

  const party = partyRes.data;
  if (!party) notFound();

  const politicians = politiciansRes.data ?? [];
  const allPartyPoliticians = allPartyPoliticiansRes.data ?? [];
  const logoSrc = PARTY_LOGOS[partyName] ?? null;

  // Role distribution
  const ROLE_ORDER = [
    "President",
    "Conseller",
    "Secretari General",
    "Director General",
    "Directiu sector públic",
    "Diputat",
    "Regidor/Alcalde",
    "Altres alts càrrecs",
  ];
  const ROLE_LABELS: Record<string, string> = {
    President: "Presidents",
    Conseller: "Consellers/es",
    "Secretari General": "Secretaris/àries Generals",
    "Director General": "Directors/es Generals",
    "Directiu sector públic": "Directius del sector públic",
    Diputat: "Diputats/des",
    "Regidor/Alcalde": "Regidors/es i Alcaldes/esses",
    "Altres alts càrrecs": "Altres alts càrrecs",
  };
  const roleCounts = new Map<string, { count: number; salaryMass: number }>();
  for (const p of allPartyPoliticians) {
    const role = p.peer_group || "Altres alts càrrecs";
    const existing = roleCounts.get(role) || { count: 0, salaryMass: 0 };
    existing.count += 1;
    existing.salaryMass += p.salary_eur ?? 0;
    roleCounts.set(role, existing);
  }
  const roleDistributionUnsorted = ROLE_ORDER
    .filter((r) => roleCounts.has(r))
    .map((r) => ({ role: r, label: ROLE_LABELS[r] || r, count: roleCounts.get(r)!.count, salaryMass: roleCounts.get(r)!.salaryMass }));
  // Add any roles not in ROLE_ORDER
  for (const [role, data] of roleCounts) {
    if (!ROLE_ORDER.includes(role)) {
      roleDistributionUnsorted.push({ role, label: role, count: data.count, salaryMass: data.salaryMass });
    }
  }
  // Sort by salary mass descending (most expensive roles first)
  const roleDistribution = roleDistributionUnsorted.sort((a, b) => b.salaryMass - a.salaryMass);
  const totalRoles = allPartyPoliticians.length;
  const totalSalaryFromRoles = roleDistribution.reduce((s, r) => s + r.salaryMass, 0);

  return (
    <>
      <Header />
      <main className="min-h-screen">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
          {/* Breadcrumbs */}
          <section className="mb-4 fade-up">
            <Breadcrumbs
              items={[
                { label: "Inici", href: "/" },
                { label: "Partits", href: "/politics" },
                { label: partyName },
              ]}
            />
          </section>

          {/* === HERO: Logo + Name + Subtitle === */}
          <section className="glass p-5 sm:p-6 md:p-8 glass-in mb-6 fade-up">
            <div className="flex items-center gap-3 justify-center sm:justify-start mb-1">
              {logoSrc && (
                <img
                  src={logoSrc}
                  alt={`Logo ${partyName}`}
                  className="h-14 sm:h-16 w-auto object-contain flex-shrink-0"
                />
              )}
              <div>
                <span className="text-xs uppercase tracking-[0.2em] text-foreground-subtle">
                  Fitxa de partit
                </span>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-heading leading-tight">
                  {partyName}
                </h1>
              </div>
            </div>

            {/* 4 metric cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-white/30">
              <div className="glass-subtle p-3 text-center">
                <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                  {party.politician_count}
                </p>
                <p className="text-xs uppercase tracking-[0.08em] text-foreground-muted mt-1">
                  Càrrecs
                </p>
              </div>
              <div className="glass-subtle p-3 text-center">
                <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                  {party.median_years_in_office?.toFixed(1) ?? "—"}
                </p>
                <p className="text-xs uppercase tracking-[0.08em] text-foreground-muted mt-1">
                  Anys mediana
                </p>
              </div>
              <div className="glass-subtle p-3 text-center">
                <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                  {party.median_salary != null && party.median_salary > 0 ? formatEuros(party.median_salary) : "—"}
                </p>
                <p className="text-xs uppercase tracking-[0.08em] text-foreground-muted mt-1">
                  Sou medià
                </p>
              </div>
              <div className="glass-subtle p-3 text-center">
                <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                  {party.total_salary_mass != null && party.total_salary_mass > 0 ? formatEuros(employerCost(party.total_salary_mass)) : "—"}
                </p>
                <p className="text-xs uppercase tracking-[0.08em] text-foreground-muted mt-1">
                  Cost real anual
                </p>
                {party.total_salary_mass > 0 && (
                  <p className="text-[9px] text-foreground-subtle mt-0.5">
                    {formatEuros(party.total_salary_mass)} salari + SS
                  </p>
                )}
              </div>
            </div>

            {/* Active/historic context + watermark */}
            <div className="flex items-center justify-between mt-3">
              <span className="text-[10px] sm:text-xs text-foreground-subtle/80">
                {party.active_count > 0
                  ? `${party.active_count} actius · ${party.politician_count - party.active_count} històrics`
                  : "Tots els càrrecs són històrics"}
              </span>
              <span className="text-xs tracking-[0.15em] text-foreground-subtle/60">
                menjometre.cat
              </span>
            </div>
          </section>

          {/* === ROLE DISTRIBUTION === */}
          {roleDistribution.length > 0 && (
            <section className="glass-subtle p-5 sm:p-6 mb-6 fade-up fade-up-delay-1">
              <h2 className="font-heading text-lg sm:text-xl font-semibold mb-4">
                Distribució per tipus de càrrec
              </h2>
              {/* Column headers */}
              <div className="flex items-center gap-3 mb-2 pb-1 border-b border-white/20">
                <div className="flex-1 min-w-0">
                  <span className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle">Tipus de càrrec</span>
                </div>
                <span className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle w-16 text-right">Càrrecs</span>
                <span className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle w-16 text-right hidden sm:block">Sou anual</span>
              </div>
              <div className="space-y-2">
                {roleDistribution.map(({ role, label, count, salaryMass }) => {
                  const maxSalary = roleDistribution[0]?.salaryMass || 1;
                  const barPct = maxSalary > 0 ? (salaryMass / maxSalary) * 100 : 0;
                  const pct = totalRoles > 0 ? (count / totalRoles) * 100 : 0;
                  return (
                    <div key={role} className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-sm text-foreground-muted truncate">{label}</span>
                          <div className="flex-1 h-1.5 bg-white/30 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary/60 rounded-full"
                              style={{ width: `${Math.max(barPct, 1)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <span className="text-xs tabular-nums font-medium whitespace-nowrap w-16 text-right">
                        {count}
                        <span className="text-foreground-subtle ml-0.5">({pct.toFixed(0)}%)</span>
                      </span>
                      <span className="text-xs tabular-nums whitespace-nowrap w-16 text-right hidden sm:block">
                        {salaryMass > 0 ? formatEuros(salaryMass) : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-foreground-subtle mt-3">
                {roleDistribution.length} tipus de càrrec · {totalRoles} càrrecs totals
                {totalSalaryFromRoles > 0 && ` · ${formatEuros(employerCost(totalSalaryFromRoles))} cost real anual (incl. SS)`}
              </p>
              <p className="text-[10px] text-foreground-subtle/70 mt-1.5 leading-relaxed">
                Fonts: Parlament de Catalunya, Portal de Transparència (retribucions, activitats, directius sector públic, històric consellers), Gobierto Direcció Pública, DOGC.
              </p>
            </section>
          )}

          {/* === POLITICIAN TABLE === */}
          {politicians.length > 0 && (
            <section className="mb-6 fade-up fade-up-delay-1">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="font-heading text-xl sm:text-2xl font-semibold">
                  Càrrecs de {partyName}
                </h2>
                <span className="text-xs uppercase tracking-[0.15em] text-foreground-muted">
                  {politicians.length} càrrecs
                </span>
              </div>
              <PoliticianTable politicians={politicians} parties={[partyName]} initialSort="years_in_office" />
            </section>
          )}

          {/* Entity link */}
          {party.entity_slug && (
            <section className="glass-subtle p-4 mb-6 fade-up fade-up-delay-1">
              <p className="text-sm text-foreground-muted">
                Veure les subvencions i contractes de{" "}
                <Link
                  href={`/entitat/${party.entity_slug.toLowerCase()}`}
                  className="text-primary hover:underline font-medium"
                >
                  {partyName} al Menjometre
                </Link>
              </p>
            </section>
          )}

          {/* Share section */}
          <section className="mb-6 fade-up fade-up-delay-1">
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="font-heading text-xl sm:text-2xl font-semibold">
                Comparteix
              </h2>
            </div>
            <PartyShareCard
              partyName={partyName}
              logoSrc={logoSrc}
              politicianCount={party.politician_count}
              medianYears={party.median_years_in_office}
              medianSalary={party.median_salary}
              totalSalaryMass={party.total_salary_mass}
            />
            <div className="mt-3">
              <ShareButtons
                url={`https://menjometre.cat/politics/partit/${encodeURIComponent(partyName)}`}
                text={`${partyName} — perfil de dades públiques al Menjometre.\n#Menjometre #TransparènciaCat`}
              />
            </div>
          </section>

          {/* Disclaimer */}
          <section className="mb-8 fade-up fade-up-delay-1">
            <PoliticianDisclaimer />
          </section>
        </div>
      </main>
    </>
  );
}
