import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import HeroPolitician from "@/components/politician/HeroPolitician";
import PatrimonyTimeline from "@/components/politician/PatrimonyTimeline";
import BusinessTies from "@/components/politician/BusinessTies";
import ScoreBreakdownPolitician from "@/components/politician/ScoreBreakdownPolitician";
import PoliticianDisclaimer from "@/components/politician/PoliticianDisclaimer";
import { PoliticianShareCard } from "@/components/sharing/PoliticianShareCard";
import { ShareButtons } from "@/components/sharing/ShareButtons";
import { FloatingShareButton } from "@/components/sharing/FloatingShareButton";
import Breadcrumbs from "@/components/Breadcrumbs";
import { Header } from "@/components/layout/Header";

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
    parts.push(`${input.yearsInOffice.toFixed(0)} anys en càrrecs públics`);
  }

  // BORME ties (if any)
  if (input.conflictCount > 0) {
    parts.push(
      `${input.conflictCount} vincle${input.conflictCount > 1 ? "s" : ""} empresarial${input.conflictCount > 1 ? "s" : ""} amb fons públics`
    );
  }

  // High opacity
  if (input.scoreOpacitat != null && input.scoreOpacitat >= 80) {
    parts.push("Declaració patrimonial incompleta");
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

  if (!data) return { title: "Polític no trobat — Menjometre.cat" };

  const partyLabel = data.party && data.party !== "NA" ? ` (${data.party})` : "";
  const title = `${data.name}${partyLabel} — Càrrecs Públics | Menjometre.cat`;
  const description = `Perfil de dades públiques de ${data.name}${partyLabel}. Puntuació, patrimoni, vinculacions i trajectòria basats en dades públiques oficials.`;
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

  const partyLabel = politician.party && politician.party !== "NA" ? politician.party : null;
  const shareText = `${politician.name}${partyLabel ? ` (${partyLabel})` : ""} — perfil de dades públiques al Menjometre.\n#Menjometre #TransparènciaCat`;
  const shareUrl = `https://menjometre.cat/politics/representant/${politician.id}`;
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

  return (
    <>
      <Header />
      <main className="min-h-screen">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {/* Breadcrumbs */}
        <section className="mb-4 fade-up">
          <Breadcrumbs items={[
            { label: "Inici", href: "/" },
            { label: "Partits", href: "/politics" },
            ...(partyLabel ? [{ label: partyLabel, href: `/politics/partit/${encodeURIComponent(partyLabel)}` }] : []),
            { label: politician.name },
          ]} />
        </section>

        {/* 1. Hero — shareable screenshot section */}
        <section className="mb-6 fade-up">
          <HeroPolitician
            name={politician.name}
            party={politician.party}
            partyHistory={politician.party_history ?? null}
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

        {/* 5. Social share card */}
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
              position={politician.source === "parlament" ? "Diputat/da" : politician.position ?? politician.peer_group}
              score={politician.score_total ?? 0}
              yearsInOffice={politician.years_in_office}
              narrative={narrative}
              scoreComponents={{
                acumulacio: politician.score_acumulacio,
                efecteCarrec: politician.score_efecte_carrec,
                xarxaControl: politician.score_xarxa_control,
                opacitat: politician.score_opacitat,
              }}
            />
            <div className="mt-3">
              <ShareButtons url={shareUrl} text={shareText} ogImageUrl={ogImageUrl} />
            </div>
          </section>
        )}

        {/* 6. Disclaimer — always last */}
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
