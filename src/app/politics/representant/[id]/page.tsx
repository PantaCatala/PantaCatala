import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import HeroPolitician from "@/components/politician/HeroPolitician";
import PeerComparison from "@/components/politician/PeerComparison";
import PatrimonyTimeline from "@/components/politician/PatrimonyTimeline";
import BusinessTies from "@/components/politician/BusinessTies";
import ScoreBreakdownPolitician from "@/components/politician/ScoreBreakdownPolitician";
import PoliticianDisclaimer from "@/components/politician/PoliticianDisclaimer";
import { ShareButtons } from "@/components/sharing/ShareButtons";
import { FloatingShareButton } from "@/components/sharing/FloatingShareButton";
import Breadcrumbs from "@/components/Breadcrumbs";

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
  scoreOpacitat: number | null;
  salaryEur: number | null;
}

function buildNarrative(input: NarrativeInput, efecte: EfecteData | null): string {
  const parts: string[] = [];

  // Patrimony change (if available) — most impactful
  if (efecte?.change_eur != null && efecte.change_eur !== 0) {
    const sign = efecte.change_eur > 0 ? "+" : "-";
    const amount = formatEurosNarrative(efecte.change_eur);
    parts.push(`Patrimoni ${sign}${amount} durant el mandat`);
  }

  // Years in office (if significant)
  if (input.yearsInOffice != null && input.yearsInOffice > 5) {
    parts.push(`${input.yearsInOffice.toFixed(0)} anys en carrecs publics`);
  }

  // BORME ties (if any)
  if (input.conflictCount > 0) {
    parts.push(
      `${input.conflictCount} vincle${input.conflictCount > 1 ? "s" : ""} empresarial${input.conflictCount > 1 ? "s" : ""} amb fons publics`
    );
  }

  // High opacity
  if (input.scoreOpacitat != null && input.scoreOpacitat >= 80) {
    parts.push("Declaracio patrimonial incompleta");
  }

  return parts.join(" \u00b7 ");
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const supabase = createServerClient();
  const { data } = await supabase
    .from("politicians")
    .select("name, party, peer_group")
    .eq("id", id)
    .single();

  if (!data) return { title: "Politic no trobat — Menjometre.cat" };

  const partyLabel = data.party && data.party !== "NA" ? ` (${data.party})` : "";
  const title = `${data.name}${partyLabel} — Mamellometre | Menjometre.cat`;
  const description = `Perfil de ${data.name}${partyLabel} al Mamellometre. Puntuacio, patrimoni, vinculacions i trajectoria basats en dades publiques oficials.`;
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
  const [politicianRes, declarationsRes, conflictsRes, efecteRes] =
    await Promise.all([
      supabase.from("politicians").select("*").eq("id", id).single(),
      supabase
        .from("political_declarations")
        .select("*")
        .eq("politician_id", id)
        .order("legislature", { ascending: true }),
      supabase
        .from("political_conflicts")
        .select("*, entities!political_conflicts_entity_id_fkey(slug)")
        .eq("politician_id", id)
        .order("total_public_funds", { ascending: false, nullsFirst: false }),
      supabase
        .from("political_efecte_carrec")
        .select("*")
        .eq("politician_id", id)
        .maybeSingle(),
    ]);

  const politician = politicianRes.data;
  if (!politician) notFound();

  const declarations = declarationsRes.data ?? [];
  const conflicts = conflictsRes.data ?? [];
  const efecte = efecteRes.data;

  // Filter to same peer group for percentile
  const peerGroupScoresRes = await supabase
    .from("politicians")
    .select("score_total")
    .eq("peer_group", politician.peer_group)
    .not("score_total", "is", null);

  const peerScores = (peerGroupScoresRes.data ?? []).map(
    (r: { score_total: number }) => r.score_total
  );

  // Build histogram buckets — adaptive range based on actual data
  const scoreMin = peerScores.length > 0 ? Math.floor(Math.min(...peerScores) / 5) * 5 : 0;
  const scoreMax = peerScores.length > 0 ? Math.ceil(Math.max(...peerScores, politician.score_total ?? 0) / 5) * 5 : 100;
  const range = Math.max(scoreMax - scoreMin, 10);
  const bucketSize = Math.max(Math.ceil(range / 10), 1);
  const numBuckets = Math.ceil(range / bucketSize);
  const buckets = Array.from({ length: numBuckets }, (_, i) => ({
    min: scoreMin + i * bucketSize,
    max: scoreMin + (i + 1) * bucketSize,
    count: 0,
  }));
  for (const s of peerScores) {
    const idx = Math.min(numBuckets - 1, Math.floor((s - scoreMin) / bucketSize));
    buckets[idx].count++;
  }

  const peerMedian =
    peerScores.length > 0
      ? [...peerScores].sort((a: number, b: number) => a - b)[
          Math.floor(peerScores.length / 2)
        ]
      : 0;
  const peerAvg =
    peerScores.length > 0
      ? peerScores.reduce((s: number, v: number) => s + v, 0) / peerScores.length
      : 0;
  const peerPercentile =
    politician.score_total != null && peerScores.length > 0
      ? (peerScores.filter((s: number) => s < politician.score_total).length /
          peerScores.length) *
        100
      : null;

  const partyLabel = politician.party && politician.party !== "NA" ? politician.party : null;
  const shareText = `${politician.name}${partyLabel ? ` (${partyLabel})` : ""} te un score de ${politician.score_total?.toFixed(1) ?? "\u2014"} al Mamellometre.\n#Mamellometre #TransparenciaCat`;
  const shareUrl = `https://mamellometre.cat/politics/representant/${politician.id}`;
  const ogImageUrl = `/api/og/politician?id=${politician.id}`;

  // Build narrative line
  const narrative = buildNarrative(
    {
      yearsInOffice: politician.years_in_office,
      conflictCount: conflicts.length,
      scoreOpacitat: politician.score_opacitat,
      salaryEur: politician.salary_eur,
    },
    efecte ? { change_eur: efecte.change_eur, earliest_net: efecte.earliest_net, latest_net: efecte.latest_net } : null
  );

  // Format updated_at for "last updated" display
  const updatedAt = politician.updated_at
    ? new Date(politician.updated_at).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" })
    : null;

  const hasPatrimony = declarations.length >= 2;
  const hasBusinessTies = conflicts.length > 0;
  const hasScore = politician.score_total != null;
  const hasPeerComparison = peerScores.length >= 5 && hasScore;

  return (
    <main className="min-h-screen">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {/* Breadcrumbs */}
        <section className="mb-4 fade-up">
          <Breadcrumbs items={[
            { label: "Inici", href: "/" },
            { label: "Partits", href: "/politics" },
            ...(partyLabel ? [{ label: partyLabel, href: `/politics?party=${encodeURIComponent(partyLabel)}` }] : []),
            { label: politician.name },
          ]} />
        </section>

        {/* 1. Hero — shareable screenshot section */}
        <section className="mb-6 fade-up">
          <HeroPolitician
            name={politician.name}
            party={politician.party}
            peerGroup={politician.peer_group}
            position={politician.position}
            department={politician.department}
            appointmentDate={politician.appointment_date}
            cessationDate={politician.cessation_date}
            scoreTotal={politician.score_total}
            scoreOpacitat={politician.score_opacitat}
            scoreXarxaControl={politician.score_xarxa_control}
            scoreEfecteCarrec={politician.score_efecte_carrec}
            scoreAcumulacio={politician.score_acumulacio}
            scoreRetribucio={politician.score_retribucio}
            isHighlighted={politician.is_highlighted}
            yearsInOffice={politician.years_in_office}
            salaryEur={politician.salary_eur}
            scoreComponents={politician.score_components ?? 0}
            source={politician.source}
            conflictCount={conflicts.length}
            declarationCount={declarations.length}
            narrative={narrative}
          />
        </section>

        {/* Share buttons */}
        <section className="mb-6 fade-up fade-up-delay-1">
          <div className="flex items-center gap-3">
            <span className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">Comparteix:</span>
            <ShareButtons url={shareUrl} text={shareText} ogImageUrl={ogImageUrl} />
          </div>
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

        {/* 3. Vincles Privats — also juicy */}
        {hasBusinessTies && (
          <section className="mb-6 fade-up fade-up-delay-2">
            <BusinessTies conflicts={conflicts} />
          </section>
        )}

        {/* 4. Score breakdown — detailed 5-component analysis */}
        {hasScore && (
          <section className="mb-6 fade-up fade-up-delay-2">
            <ScoreBreakdownPolitician
              opacitat={politician.score_opacitat}
              xarxaControl={politician.score_xarxa_control}
              efecteCarrec={politician.score_efecte_carrec}
              acumulacio={politician.score_acumulacio}
              retribucio={politician.score_retribucio}
              scoreTotal={politician.score_total}
            />
          </section>
        )}

        {/* 5. Comparativa — last, collapsed on mobile */}
        {hasPeerComparison && (
          <section className="mb-6 fade-up fade-up-delay-2">
            <PeerComparison
              politicianScore={politician.score_total}
              peerGroup={politician.peer_group}
              buckets={buckets}
              peerCount={peerScores.length}
              peerMedian={peerMedian}
              peerAvg={peerAvg}
              peerPercentile={peerPercentile}
            />
          </section>
        )}

        {/* 6. Disclaimer — always last */}
        <section className="mb-8 fade-up fade-up-delay-2">
          <PoliticianDisclaimer />
        </section>

        {/* Last updated timestamp */}
        {updatedAt && (
          <p className="text-xs text-foreground-subtle text-center">
            Darrera actualitzacio: {updatedAt}
          </p>
        )}
      </div>

      {/* Floating share button */}
      <FloatingShareButton url={shareUrl} text={shareText} />
    </main>
  );
}
