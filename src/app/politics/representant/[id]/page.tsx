import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import HeroPolitician from "@/components/politician/HeroPolitician";
import PeerComparison from "@/components/politician/PeerComparison";
import PatrimonyTimeline from "@/components/politician/PatrimonyTimeline";
import BusinessTies from "@/components/politician/BusinessTies";
import PoliticianDisclaimer from "@/components/politician/PoliticianDisclaimer";
import { ShareButtons } from "@/components/sharing/ShareButtons";
import { FloatingShareButton } from "@/components/sharing/FloatingShareButton";
import Breadcrumbs from "@/components/Breadcrumbs";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

interface Props {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const supabase = createServerClient();
  const { data } = await supabase
    .from("politicians")
    .select("name, party, peer_group")
    .eq("id", id)
    .single();

  if (!data) return { title: "Polític no trobat — Menjometre.cat" };

  const partyLabel = data.party && data.party !== "NA" ? ` (${data.party})` : "";
  const title = `${data.name}${partyLabel} — Mamellometre | Menjometre.cat`;
  const description = `Perfil de ${data.name}${partyLabel} al Mamellometre. Puntuació, patrimoni, vinculacions i trajectòria basats en dades públiques oficials.`;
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
  const [politicianRes, declarationsRes, conflictsRes, efecteRes, peersRes] =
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
      // Peer distribution: get all scores in same peer group
      supabase
        .from("politicians")
        .select("score_total")
        .not("score_total", "is", null),
    ]);

  const politician = politicianRes.data;
  if (!politician) notFound();

  const declarations = declarationsRes.data ?? [];
  const conflicts = conflictsRes.data ?? [];
  const efecte = efecteRes.data;

  // Compute peer stats from same peer_group
  const allPeerScores = (peersRes.data ?? [])
    .map((r: { score_total: number }) => r.score_total)
    .filter((s: number) => s != null);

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
  // Instead of fixed 0-100, use the actual min-max range of peer scores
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
      ? [...peerScores].sort((a, b) => a - b)[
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
  const shareText = `${politician.name}${partyLabel ? ` (${partyLabel})` : ""} te un score de ${politician.score_total?.toFixed(1) ?? "—"} al Mamellometre.\n#Mamellometre #TransparenciaCat`;
  const shareUrl = `https://mamellometre.cat/politics/representant/${politician.id}`;
  const ogImageUrl = `/api/og/politician?id=${politician.id}`;

  // Format updated_at for "last updated" display
  const updatedAt = politician.updated_at
    ? new Date(politician.updated_at).toLocaleDateString("ca-ES", { day: "2-digit", month: "2-digit", year: "numeric" })
    : null;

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

        {/* Hero — shareable screenshot section */}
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
          />
        </section>

        {/* Score info box — explains what the components mean */}
        {politician.score_total != null && (
          <section className="mb-6 fade-up fade-up-delay-1">
            <div className="glass p-4 sm:p-5">
              <p className="text-xs text-foreground-muted leading-relaxed">
                Cada component (0-100) mesura un patró estadístic comparat amb el
                grup de referència ({politician.peer_group}). El score total combina els
                components disponibles ({politician.score_components ?? 0}/5) amb pesos
                desiguals: Acumulació 30%, Xarxa de Control 30%, Efecte Càrrec 25%, Opacitat 10%, Retribució 5%.
                {(politician.score_components ?? 0) < 5 && (
                  <span className="font-medium"> Amb menys de 5 components, s&apos;aplica un factor de confiança que modera el score total.</span>
                )}
              </p>
            </div>
          </section>
        )}

        {/* Share buttons */}
        <section className="mb-6 fade-up fade-up-delay-1">
          <div className="flex items-center gap-3">
            <span className="text-xs text-foreground-subtle uppercase tracking-[0.1em]">Comparteix:</span>
            <ShareButtons url={shareUrl} text={shareText} ogImageUrl={ogImageUrl} />
          </div>
        </section>

        {/* Peer Comparison */}
        {peerScores.length >= 5 && politician.score_total != null && (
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

        {/* Patrimony Timeline */}
        {declarations.length >= 2 && (
          <section className="mb-6 fade-up fade-up-delay-2">
            <PatrimonyTimeline
              declarations={declarations}
              efecte={efecte}
            />
          </section>
        )}

        {/* Business Ties */}
        {conflicts.length > 0 && (
          <section className="mb-6 fade-up fade-up-delay-2">
            <BusinessTies conflicts={conflicts} />
          </section>
        )}

        {/* Disclaimer */}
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
