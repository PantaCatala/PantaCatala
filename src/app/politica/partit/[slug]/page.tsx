import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/layout/Header";

export const revalidate = 300; // ISR: refresh every 5 minutes
import PoliticianTable from "@/components/politics/PoliticianTable";
import PoliticianDisclaimer from "@/components/politician/PoliticianDisclaimer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { PARTY_LOGOS } from "@/lib/political/party-entity-mapping";
import { POLITICA_SOURCES } from "@/lib/political/sources";
import { employerCost } from "@/lib/political/score-display";
import { PartyShareCard } from "@/components/sharing/PartyShareCard";
import { ShareButtons } from "@/components/sharing/ShareButtons";
import { SANKEY_FLOWS } from "@/lib/budget-sankey-data";
import { getAppointingParty } from "@/lib/political/govern-department-party-history";
import { PARTY_COLORS } from "@/lib/political/party-colors";

interface Props {
  params: Promise<{ slug: string }>;
}

function formatEuros(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M €`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K €`;
  return `${Math.round(amount)} €`;
}

function fmtBudget(amount: number): string {
  if (amount >= 1_000_000_000) return `${(amount / 1_000_000_000).toFixed(1)}B €`;
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(0)}M €`;
  return `${(amount / 1_000).toFixed(0)}K €`;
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

  const [partyRes, politiciansRes] = await Promise.all([
    supabase
      .from("party_scores")
      .select("*")
      .eq("party", partyName)
      .single(),
    supabase
      .from("politicians")
      .select(
        "id, name, name_normalized, party, effective_party, peer_group, position, department, score_total, years_in_office, accumulated_years, salary_eur, source, is_active, pctl_rank"
      )
      .eq("effective_party", partyName)
      .in("source", [...POLITICA_SOURCES])
      .eq("is_active", true)
      .not("score_total", "is", null)
      .order("years_in_office", { ascending: false, nullsFirst: false })
      .limit(1000),
  ]);

  const party = partyRes.data;
  if (!party) notFound();

  const politicians = politiciansRes.data ?? [];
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
  for (const p of politicians) {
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
  const totalRoles = politicians.length;
  const totalSalaryFromRoles = roleDistribution.reduce((s, r) => s + r.salaryMass, 0);

  // Budget attributed to this party from SANKEY_FLOWS (full Generalitat budget, by year)
  const partyColor = PARTY_COLORS[partyName] ?? "#6B7280";
  const sankeyYears = [...new Set(SANKEY_FLOWS.map(f => f.year))].sort((a, b) => b - a);
  const partyBudgetYears: { year: number; total: number; departments: { name: string; total: number }[] }[] = [];
  for (const year of sankeyYears) {
    const flows = SANKEY_FLOWS.filter(f => f.year === year);
    const deptTotals = new Map<string, number>();
    for (const f of flows) {
      const attrParty = getAppointingParty(f.department, `${year}-12-31`);
      if (attrParty === partyName) {
        deptTotals.set(f.department, (deptTotals.get(f.department) ?? 0) + f.total);
      }
    }
    if (deptTotals.size > 0) {
      const total = [...deptTotals.values()].reduce((s, v) => s + v, 0);
      const departments = [...deptTotals.entries()].sort((a, b) => b[1] - a[1]).map(([name, t]) => ({ name, total: t }));
      partyBudgetYears.push({ year, total, departments });
    }
  }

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
                { label: "Política", href: "/politica" },
                { label: partyName },
              ]}
            />
          </section>

          {/* === HERO: Dark bg, viral-optimized for screenshot sharing === */}
          <section className="rounded-2xl overflow-hidden mb-6 fade-up" style={{ backgroundColor: "#0C0F14" }}>
            {/* Brand header */}
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <div className="flex items-center gap-1.5">
                <span
                  className="inline-flex items-center justify-center w-5 h-5 rounded-sm text-white font-serif text-xs font-bold"
                  style={{ backgroundColor: "#E8342E" }}
                >
                  M
                </span>
                <span className="text-[10px] uppercase tracking-[0.12em] font-semibold" style={{ color: "#E8342E" }}>
                  Menjometre
                </span>
              </div>
              <span className="text-[10px] tracking-[0.1em]" style={{ color: "#5A5A63" }}>
                menjometre.cat
              </span>
            </div>

            {/* Gradient accent line */}
            <div className="h-[2px]" style={{ background: "linear-gradient(90deg, #E8342E 0%, #E8342E40 50%, transparent 100%)" }} />

            <div className="px-5 pt-5 pb-4">
              {/* Party identity */}
              <div className="flex items-center gap-3 mb-4">
                {logoSrc && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={logoSrc}
                    alt=""
                    className="h-12 w-12 object-contain flex-shrink-0"
                  />
                )}
                <div>
                  <h1 className="text-2xl sm:text-3xl font-heading text-white leading-tight">
                    {partyName}
                  </h1>
                  <span className="text-[10px] uppercase tracking-[0.15em]" style={{ color: "#6B6B73" }}>
                    Fitxa de partit
                  </span>
                </div>
              </div>

              {/* DOMINANT: Average years in office */}
              <div className="text-center mb-4">
                <p className="text-7xl sm:text-8xl font-heading font-bold tabular-nums text-white leading-none">
                  {party.avg_years_in_office?.toFixed(1) ?? "—"}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] mt-1.5" style={{ color: "#7A7A85" }}>
                  Anys-Càrrec Promig
                </p>
                <p className="text-sm font-medium mt-1" style={{ color: "#E8342E" }}>
                  {politicians.length} càrrecs a sou públic
                </p>
              </div>

              {/* Secondary stats: salary */}
              <div className="flex gap-3">
                <div className="flex-1 rounded-lg p-3 text-center" style={{ backgroundColor: "#1A1D24" }}>
                  <p className="text-2xl font-heading tabular-nums text-white">
                    {party.median_salary != null && party.median_salary > 0 ? formatEuros(party.median_salary) : "—"}
                  </p>
                  <p className="text-[10px] uppercase tracking-[0.1em] mt-0.5" style={{ color: "#7A7A85" }}>
                    Sou mitjà
                  </p>
                </div>
                <div className="flex-1 rounded-lg p-3 text-center" style={{ backgroundColor: "#1A1D24" }}>
                  <p className="text-2xl font-heading tabular-nums text-white">
                    {party.total_salary_mass != null && party.total_salary_mass > 0 ? formatEuros(party.total_salary_mass) : "—"}
                  </p>
                  <p className="text-[10px] uppercase tracking-[0.1em] mt-0.5" style={{ color: "#7A7A85" }}>
                    Massa salarial
                  </p>
                </div>
              </div>
            </div>

            {/* Footer: sources */}
            <div className="flex items-center justify-between px-5 pb-4">
              <span className="text-[10px]" style={{ color: "#5A5A63" }}>
                Fonts: Parlament · Transparència · DOGC
              </span>
              <span className="text-[10px] tracking-[0.12em]" style={{ color: "#3A3A43" }}>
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
                {totalSalaryFromRoles > 0 && ` · ${formatEuros(totalSalaryFromRoles)} massa salarial documentada`}
              </p>
              <p className="text-[10px] text-foreground-subtle/70 mt-1.5 leading-relaxed">
                Fonts: Parlament de Catalunya, Portal de Transparència (retribucions, activitats, directius sector públic, històric consellers), Gobierto Direcció Pública, DOGC.
              </p>
            </section>
          )}

          {/* === PRESSUPOST GESTIONAT === */}
          {partyBudgetYears.length > 0 && (
            <section className="glass-subtle p-5 sm:p-6 mb-6 fade-up fade-up-delay-1">
              <h2 className="font-heading text-lg sm:text-xl font-semibold mb-1">
                Pressupost gestionat
              </h2>
              <p className="text-xs text-foreground-muted mb-4">
                Import del pressupost executat de la Generalitat atribuït a departaments controlats per {partyName}, per any.
              </p>
              <div className="space-y-3">
                {partyBudgetYears.slice(0, 5).map(({ year, total, departments }) => {
                  const allYearTotal = SANKEY_FLOWS.filter(f => f.year === year).reduce((s, f) => s + f.total, 0);
                  const pct = allYearTotal > 0 ? (total / allYearTotal) * 100 : 0;
                  return (
                    <div key={year}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-medium">{year}</span>
                        <span className="tabular-nums text-sm font-heading font-semibold">{fmtBudget(total)}</span>
                      </div>
                      <div className="w-full h-2 bg-black/[0.06] rounded-full overflow-hidden mb-1">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.max(pct, 0.5)}%`, backgroundColor: partyColor }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-foreground-subtle">
                        <span>{departments.slice(0, 3).map(d => d.name).join(" · ")}{departments.length > 3 ? ` +${departments.length - 3}` : ""}</span>
                        <span className="tabular-nums">{pct.toFixed(0)}% del pressupost</span>
                      </div>
                    </div>
                  );
                })}
              </div>
              {partyBudgetYears.length > 5 && (
                <p className="text-[10px] text-foreground-subtle mt-3">
                  Mostrant 5 dels {partyBudgetYears.length} anys amb dades
                </p>
              )}
              <p className="text-[10px] text-foreground-subtle/70 mt-3 leading-relaxed">
                Font: Execució pressupostària de la Generalitat (SODA ajns-4mi7). Atribució per departament segons govern vigent.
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
              avgYears={party.avg_years_in_office}
              medianSalary={party.median_salary}
              totalSalaryMass={party.total_salary_mass}
            />
            <div className="mt-3">
              <ShareButtons
                url={`https://menjometre.cat/politica/partit/${encodeURIComponent(partyName)}`}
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
