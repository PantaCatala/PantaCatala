import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { Header } from "@/components/layout/Header";
import PartyRanking from "@/components/politics/PartyRanking";
import PoliticianTable from "@/components/politics/PoliticianTable";

export const metadata: Metadata = {
  title: "Índex dels Partits — Càrrecs Públics | Menjometre.cat",
  description:
    "Índex de professionalització, transparència patrimonial i vinculacions dels partits polítics catalans. Dades obertes, patrons estadístics, sense judicis.",
};

interface PartyScore {
  id: string;
  party: string;
  entity_slug: string | null;
  politician_count: number;
  idx_professionalization: number;
  idx_enrichment: number;
  idx_influence: number;
  idx_opacity: number;
  idx_pes_institucional: number;
  idx_vinculacions: number;
  idx_incompletesa: number;
  idx_menjometre: number;
  median_years_in_office: number;
  pct_professional_politician: number;
  median_continuity: number;
  median_efecte_ratio: number;
  pct_enrichment_outlier: number;
  private_ties_per_capita: number;
  institutional_seats_per_capita: number;
  controlled_funds_per_capita: number;
  median_declaration_completeness: number;
  pct_incomplete_declaration: number;
  median_salary: number;
  total_salary_mass: number;
  pct_highlighted: number;
}

interface Politician {
  id: string;
  name: string;
  party: string;
  peer_group: string;
  position: string | null;
  department: string | null;
  score_total: number;
  score_acumulacio: number | null;
  score_efecte_carrec: number | null;
  score_xarxa_control: number | null;
  score_opacitat: number | null;
  score_retribucio: number | null;
  is_highlighted: boolean;
  years_in_office: number | null;
  salary_eur: number | null;
  source: string;
}

export default async function PoliticsPage() {
  const supabase = createServerClient();

  const [partiesRes, politiciansRes] = await Promise.all([
    supabase
      .from("party_scores")
      .select("*")
      .order("idx_menjometre", { ascending: false, nullsFirst: false }),
    supabase
      .from("politicians")
      .select(
        "id, name, party, peer_group, position, department, score_total, score_acumulacio, score_efecte_carrec, score_xarxa_control, score_opacitat, score_retribucio, is_highlighted, years_in_office, salary_eur, source"
      )
      .not("score_total", "is", null)
      .order("score_total", { ascending: false, nullsFirst: false })
      .limit(50),
  ]);

  const parties: PartyScore[] = partiesRes.data ?? [];
  const politicians: Politician[] = politiciansRes.data ?? [];
  // Build unique party list from party_scores (complete) rather than limited politician query
  const partyNames = parties.map((p) => p.party).sort();

  return (
    <>
      <Header />
      <main className="min-h-screen">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Hero */}
        <header className="text-center mb-12 fade-up">
          <p className="text-xs uppercase tracking-[0.2em] text-foreground-muted mb-3">
            Càrrecs Públics
          </p>
          <h1 className="font-heading text-4xl sm:text-5xl lg:text-6xl font-bold leading-[0.9] mb-4">
            Índex dels{" "}
            <span className="text-primary">Partits</span>
          </h1>
          <p className="text-foreground-muted max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
            Patrons estadístics agregats sobre professionalització, transparència
            patrimonial i xarxes d&apos;influència institucional.
            No implica conducta irregular de cap partit ni dels seus representants.
          </p>
        </header>

        {/* Party Rankings */}
        <section className="mb-16 fade-up fade-up-delay-1">
          <PartyRanking parties={parties} />
        </section>

        {/* Top Politicians */}
        <section className="fade-up fade-up-delay-2">
          <div className="flex items-baseline justify-between mb-6">
            <h2 className="font-heading text-2xl sm:text-3xl font-semibold">
              Càrrecs destacats
            </h2>
            <span className="text-xs uppercase tracking-[0.15em] text-foreground-muted">
              Per score total
            </span>
          </div>
          <PoliticianTable politicians={politicians} parties={partyNames} />
        </section>
      </div>
    </main>
    </>
  );
}
