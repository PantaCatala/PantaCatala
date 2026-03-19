import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Header } from "@/components/layout/Header";
import PoliticianTable from "@/components/politics/PoliticianTable";
import PoliticianDisclaimer from "@/components/politician/PoliticianDisclaimer";
import Breadcrumbs from "@/components/Breadcrumbs";

interface Props {
  params: Promise<{ slug: string }>;
}

function scoreColor(score: number): string {
  if (score >= 80) return "#E8342E";
  if (score >= 60) return "#E05A00";
  if (score >= 40) return "#D9A825";
  if (score >= 20) return "#6B8E5A";
  return "#2D9B52";
}

function scoreLabel(score: number): string {
  if (score >= 80) return "Molt alt";
  if (score >= 60) return "Alt";
  if (score >= 40) return "Moderat";
  if (score >= 20) return "Mig-baix";
  return "Baix";
}

function formatEuros(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M EUR`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K EUR`;
  return `${Math.round(amount)} EUR`;
}

/** Known party logos in /public/parties/ */
const PARTY_LOGOS: Record<string, string> = {
  PSC: "/parties/PSC.png",
  ERC: "/parties/ERC.png",
  Junts: "/parties/Junts.png",
  PP: "/parties/PP.png",
  VOX: "/parties/VOX.png",
  Comuns: "/parties/Comuns.png",
  CUP: "/parties/CUP.png",
  Cs: "/parties/Cs.png",
  CiU: "/parties/CiU.png",
  CDC: "/parties/CDC.png",
  JxCat: "/parties/JxCat.png",
  JxSí: "/parties/JxSi.png",
  PDeCAT: "/parties/PDeCAT.png",
  CM: "/parties/CM.png",
};

const DIMENSIONS: {
  key: string;
  label: string;
  shortLabel: string;
  weight: string;
  description: string;
}[] = [
  {
    key: "idx_professionalization",
    label: "Professionalització",
    shortLabel: "Prof.",
    weight: "25%",
    description: "Mediana d'anys en càrrecs públics i percentatge de polítics professionals (≥16 anys, continuïtat >80%)",
  },
  {
    key: "idx_enrichment",
    label: "Efecte Càrrec",
    shortLabel: "Ef.Càr.",
    weight: "20%",
    description: "Salt de percentil patrimonial entre primera i última legislatura declarada pels càrrecs del partit",
  },
  {
    key: "idx_pes_institucional",
    label: "Pes Institucional",
    shortLabel: "Pes",
    weight: "25%",
    description: "Quota del partit en el volum econòmic total de retribucions de càrrecs públics (salary-weighted)",
  },
  {
    key: "idx_vinculacions",
    label: "Vinculacions",
    shortLabel: "Vinc.",
    weight: "15%",
    description: "Vincles privats amb entitats receptores de fons públics per càpita i fons controlats",
  },
  {
    key: "idx_incompletesa",
    label: "Incompletesa",
    shortLabel: "Incomp.",
    weight: "15%",
    description: "Completesa de declaracions patrimonials dels diputats del partit (font directa del Parlament)",
  },
];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const partyName = decodeURIComponent(slug);
  return {
    title: `${partyName} — Càrrecs Públics | Menjometre.cat`,
    description: `Perfil de dades públiques de ${partyName}. Professionalització, transparència patrimonial, pes institucional i vinculacions. Patrons estadístics sense judicis.`,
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
        "id, name, party, peer_group, position, department, score_total, score_acumulacio, score_efecte_carrec, score_xarxa_control, score_opacitat, score_retribucio, is_highlighted, years_in_office, salary_eur, source"
      )
      .eq("party", partyName)
      .not("score_total", "is", null)
      .order("score_total", { ascending: false, nullsFirst: false })
      .limit(200),
  ]);

  const party = partyRes.data;
  if (!party) notFound();

  const politicians = politiciansRes.data ?? [];

  const score = party.idx_menjometre ?? 0;
  const color = scoreColor(score);
  const logoSrc = PARTY_LOGOS[partyName] ?? null;

  // SVG donut
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress = (Math.min(score, 100) / 100) * circumference;

  // Dimension values
  const dimValues: Record<string, number> = {
    idx_professionalization: party.idx_professionalization ?? 0,
    idx_enrichment: party.idx_enrichment ?? 0,
    idx_pes_institucional: party.idx_pes_institucional ?? 0,
    idx_vinculacions: party.idx_vinculacions ?? 0,
    idx_incompletesa: party.idx_incompletesa ?? 0,
  };

  const pctProf = party.pct_professional_politician ?? 0;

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

          {/* === HERO: Logo + Score + Name + Dimensions + Stats === */}
          <section className="glass p-5 sm:p-6 md:p-8 glass-in mb-6 fade-up">
            <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-center sm:items-start">
              {/* Score donut */}
              {score > 0 && (
                <div className="flex-shrink-0">
                  <div className="relative w-32 h-32 sm:w-36 sm:h-36">
                    <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                      <circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(0,0,0,0.05)" strokeWidth="5" />
                      <circle
                        cx="50" cy="50" r={radius} fill="none" stroke={color} strokeWidth="5"
                        strokeLinecap="round" strokeDasharray={circumference}
                        strokeDashoffset={circumference - progress}
                        className="transition-all duration-1000 ease-out"
                        style={{ filter: `drop-shadow(0 0 6px ${color}40)` }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-3xl sm:text-4xl font-heading tabular-nums font-bold" style={{ color }}>
                        {score.toFixed(1)}
                      </span>
                      <span className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle mt-0.5">
                        {scoreLabel(score)}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Name + logo + metadata */}
              <div className="flex-1 min-w-0 text-center sm:text-left">
                <div className="flex items-center gap-3 justify-center sm:justify-start mb-1">
                  {logoSrc && (
                    <img
                      src={logoSrc}
                      alt={`Logo ${partyName}`}
                      className="h-10 sm:h-12 w-auto object-contain flex-shrink-0"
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
                <p className="text-foreground-muted text-sm mt-2">
                  {party.politician_count} càrrecs públics
                  <span className="text-foreground-subtle"> · </span>
                  Mediana {party.median_years_in_office?.toFixed(1) ?? "—"} anys
                  <span className="text-foreground-subtle"> · </span>
                  {party.pct_highlighted?.toFixed(0) ?? 0}% destacats
                </p>
              </div>
            </div>

            {/* 5 Dimension bars — compact, inside hero */}
            {score > 0 && (
              <div className="mt-5 pt-5 border-t border-white/30">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-x-5 gap-y-3">
                  {DIMENSIONS.map(({ key, shortLabel, weight, description }) => {
                    const value = dimValues[key] ?? 0;
                    return (
                      <div key={key} title={description}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-foreground-muted">
                            {shortLabel} <span className="text-foreground-subtle text-[9px]">{weight}</span>
                          </span>
                          <span className="tabular-nums font-medium" style={{ color: scoreColor(value) }}>
                            {value.toFixed(0)}
                          </span>
                        </div>
                        <div className="h-2 bg-black/5 rounded-full overflow-hidden gauge-bar">
                          <div
                            className="h-full rounded-full gauge-animate"
                            style={{ width: `${Math.min(value, 100)}%`, backgroundColor: scoreColor(value) }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Key stats row */}
            <div className="grid grid-cols-3 gap-3 mt-5 pt-5 border-t border-white/30">
              <div className="glass-subtle p-3 text-center overflow-hidden">
                <p className="text-xl sm:text-2xl tabular-nums font-heading truncate">
                  {party.median_salary > 0 ? `${(party.median_salary / 1000).toFixed(0)}K` : "—"}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
                  Mediana sou
                </p>
              </div>
              <div className="glass-subtle p-3 text-center overflow-hidden">
                <p className="text-xl sm:text-2xl tabular-nums font-heading truncate">
                  {party.total_salary_mass > 0 ? formatEuros(party.total_salary_mass) : "—"}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
                  Massa salarial
                </p>
              </div>
              <div className="glass-subtle p-3 text-center overflow-hidden">
                <p className="text-xl sm:text-2xl tabular-nums font-heading truncate">
                  {party.private_ties_per_capita > 0 ? party.private_ties_per_capita.toFixed(2) : "0"}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
                  Vincles/càpita
                </p>
              </div>
            </div>

            {/* Watermark */}
            <div className="text-right mt-3">
              <span className="text-xs tracking-[0.15em] text-foreground-subtle/60">
                menjometre.cat
              </span>
            </div>
          </section>

          {/* === DIMENSION INFO BOXES === */}
          <section className="glass p-5 sm:p-6 mb-6 fade-up fade-up-delay-1">
            <h2 className="font-heading text-xl sm:text-2xl font-semibold mb-4">
              Com es calcula?
            </h2>
            <div className="bg-foreground/[0.03] rounded-lg p-3 mb-4 text-xs text-foreground-muted leading-relaxed">
              Cada dimensió mesura un patró estadístic comparat amb els altres partits
              (percentil 0-100). Una puntuació alta no implica cap conducta irregular.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {DIMENSIONS.map(({ key, label, weight, description }) => {
                const value = dimValues[key] ?? 0;
                return (
                  <div key={key} className="glass-subtle p-3 rounded-lg">
                    <div className="flex items-baseline justify-between mb-1">
                      <span className="text-sm font-medium">{label}</span>
                      <span className="font-mono text-sm tabular-nums font-semibold" style={{ color: scoreColor(value) }}>
                        {value.toFixed(0)}
                        <span className="text-[10px] text-foreground-subtle font-normal ml-1">pes {weight}</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-foreground-subtle leading-snug">{description}</p>
                  </div>
                );
              })}
            </div>

            {/* Extra sub-metrics */}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-foreground/5 text-xs">
              <div>
                <span className="text-foreground-muted uppercase tracking-[0.08em]">Mediana anys</span>
                <div className="font-mono tabular-nums text-base mt-0.5">
                  {party.median_years_in_office?.toFixed(1) ?? "—"}
                </div>
              </div>
              <div>
                <span className="text-foreground-muted uppercase tracking-[0.08em]">Continuïtat</span>
                <div className="font-mono tabular-nums text-base mt-0.5">
                  {party.median_continuity != null ? (party.median_continuity * 100).toFixed(0) + "%" : "—"}
                </div>
              </div>
              <div>
                <span className="text-foreground-muted uppercase tracking-[0.08em]">Professionals</span>
                <div className="font-mono tabular-nums text-base mt-0.5">
                  {pctProf < 1 && pctProf > 0 ? `${pctProf.toFixed(1)}%` : `${pctProf.toFixed(0)}%`}
                </div>
              </div>
              <div>
                <span className="text-foreground-muted uppercase tracking-[0.08em]">Completesa decl.</span>
                <div className="font-mono tabular-nums text-base mt-0.5">
                  {party.median_declaration_completeness > 0
                    ? `${party.median_declaration_completeness.toFixed(0)}%`
                    : "—"}
                </div>
              </div>
            </div>
          </section>

          {/* === POLITICIAN TABLE === */}
          {politicians.length > 0 && (
            <section className="mb-6 fade-up fade-up-delay-2">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="font-heading text-xl sm:text-2xl font-semibold">
                  Càrrecs de {partyName}
                </h2>
                <span className="text-xs uppercase tracking-[0.15em] text-foreground-muted">
                  {politicians.length} càrrecs
                </span>
              </div>
              <PoliticianTable politicians={politicians} parties={[partyName]} />
            </section>
          )}

          {/* Entity link */}
          {party.entity_slug && (
            <section className="glass-subtle p-4 mb-6 fade-up fade-up-delay-2">
              <p className="text-sm text-foreground-muted">
                Veure les subvencions i contractes de{" "}
                <Link href={`/entitat/${party.entity_slug}`} className="text-primary hover:underline font-medium">
                  {partyName} al Menjometre
                </Link>
              </p>
            </section>
          )}

          {/* Disclaimer */}
          <section className="mb-8 fade-up fade-up-delay-2">
            <PoliticianDisclaimer />
          </section>
        </div>
      </main>
    </>
  );
}
