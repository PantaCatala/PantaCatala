import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { formatNumber } from "@/lib/utils";
import { PartyChart } from "@/components/politics/PartyChart";
import PartyRanking from "@/components/politics/PartyRanking";
import { AppointeesTimeline } from "@/components/politics/AppointeesTimeline";
import { AppointedByPartyDonut } from "@/components/politics/AppointedByPartyDonut";
import CarrecsView from "@/components/politics/CarrecsView";
import { PersonalEventualSection } from "@/components/politics/PersonalEventualSection";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Política — Càrrecs públics i partits a Catalunya",
  description:
    "Càrrecs públics documentats a Catalunya. Retribucions, nomenaments i vincles per partit.",
};

export default async function PoliticaPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const vista = (params.vista as string) ?? "partits";

  const supabase = createServerClient();

  // Always fetch hub stats
  const { data: statsData } = await supabase.rpc("get_politica_hub_stats");
  const stats = statsData?.[0] ?? {
    total_carrecs: 0,
    total_partits: 0,
    nomina_total_m: 0,
    anys_mitja: 0,
  };

  // Conditional data fetching per tab
  let partits = null;
  let partyScores = null;
  let appointees = null;
  let appointedByParty = null;
  let carrecs = null;
  let carrecsTotal = 0;
  let partyNames: string[] = [];
  let personalEventual: {
    departament: string;
    total_places: number;
    places_amb_nom: number;
    cost_estimat_eur: number;
  }[] = [];

  if (vista === "eventual") {
    const { data } = await supabase.rpc("get_personal_eventual_by_dept", {
      p_year: null,
    });
    personalEventual = (data ?? []) as typeof personalEventual;
  } else if (vista === "partits") {
    // Fetch party data
    const [partitsRes, scoresRes, appointeesRes, appointedRes] = await Promise.all([
      supabase.rpc("get_politica_partits"),
      supabase
        .from("party_scores")
        .select(
          "party, entity_slug, politician_count, active_count, median_salary, total_salary_mass, avg_years_in_office",
        )
        .order("total_salary_mass", { ascending: false }),
      supabase.rpc("appointees_by_year_and_govern"),
      supabase.rpc("get_politica_active_appointed_by_party"),
    ]);
    partits = partitsRes.data ?? [];
    partyScores = scoresRes.data ?? [];
    appointees = appointeesRes.data ?? [];
    appointedByParty = appointedRes.data ?? [];
  } else {
    // Fetch carrecs data — respect SSR filters from URL params
    const q = (params.q as string) || null;
    const tipus = (params.tipus as string) || null;
    const partit = (params.partit as string) || null;
    const sort = (params.sort as string) || "salary";
    const dept = (params.dept as string) || null;
    const page = Math.max(1, parseInt(String(params.page ?? "1"), 10));

    const [carrecsRes, partitsRes] = await Promise.all([
      supabase.rpc("get_politica_carrecs", {
        p_limit: 50,
        p_offset: (page - 1) * 50,
        p_search: q,
        p_tipus: tipus,
        p_partit: partit,
        p_sort: sort,
        p_dept: dept,
        p_only_active: false,
      }),
      supabase.rpc("get_politica_partits"),
    ]);
    const rows = carrecsRes.data ?? [];
    carrecs = rows;
    carrecsTotal = rows.length > 0 ? Number(rows[0].total_count) : 0;
    // Get party names for filter dropdown
    partyNames = (partitsRes.data ?? [])
      .filter((p: { party: string; total_count: number }) => p.total_count >= 10)
      .map((p: { party: string }) => p.party);
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Breadcrumb — guideline 2.2 */}
        <Breadcrumbs
          items={[{ label: "Inici", href: "/" }, { label: "Política" }]}
        />

        {/* Hero — guideline 2.3A */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between mt-4 mb-8">
          <div>
            <h1 className="font-heading text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Política i càrrecs públics
            </h1>
            <p className="text-sm sm:text-base text-foreground-muted mt-1 max-w-xl">
              Retribucions, nomenaments i vincles de càrrecs públics a
              Catalunya.
            </p>
          </div>
          <div className="flex flex-wrap gap-6 sm:gap-10 mt-4 sm:mt-0">
            <div>
              <span className="text-2xl sm:text-3xl font-heading tabular-nums text-foreground">
                {formatNumber(stats.total_carrecs)}
              </span>
              <span className="block text-xs uppercase tracking-[0.12em] text-foreground-subtle mt-0.5">
                Càrrecs
              </span>
            </div>
            <div>
              <span className="text-2xl sm:text-3xl font-heading tabular-nums text-foreground">
                {stats.total_partits}
              </span>
              <span className="block text-xs uppercase tracking-[0.12em] text-foreground-subtle mt-0.5">
                Partits al Parlament
              </span>
            </div>
            <div>
              <span className="text-2xl sm:text-3xl font-heading tabular-nums text-primary">
                {stats.nomina_total_m} M €
              </span>
              <span className="block text-xs uppercase tracking-[0.12em] text-foreground-subtle mt-0.5">
                Nòmina agregada
              </span>
            </div>
            <div>
              <span className="text-2xl sm:text-3xl font-heading tabular-nums text-foreground">
                {Number(stats.anys_mitja).toFixed(1)}
              </span>
              <span className="block text-xs uppercase tracking-[0.12em] text-foreground-subtle mt-0.5">
                Anys-càrrec (mitjana)
              </span>
            </div>
          </div>
        </div>

        {/* Tabs — link-based for SSR + URL sharing */}
        <div className="flex gap-1 mb-8">
          <a
            href="/politica"
            className={`px-4 py-2 text-sm font-medium rounded-full transition-colors ${
              vista === "partits"
                ? "bg-primary text-white"
                : "glass-pill text-foreground-muted hover:text-primary"
            }`}
          >
            Per partit
          </a>
          <a
            href="/politica?vista=carrecs"
            className={`px-4 py-2 text-sm font-medium rounded-full transition-colors ${
              vista === "carrecs"
                ? "bg-primary text-white"
                : "glass-pill text-foreground-muted hover:text-primary"
            }`}
          >
            Per càrrec
          </a>
          <a
            href="/politica?vista=eventual"
            className={`px-4 py-2 text-sm font-medium rounded-full transition-colors ${
              vista === "eventual"
                ? "bg-primary text-white"
                : "glass-pill text-foreground-muted hover:text-primary"
            }`}
          >
            Personal eventual
          </a>
        </div>

        {/* Tab content */}
        {vista === "partits" && partyScores && appointees ? (
          <>
            {/* Chart — guideline 2.5 */}
            <section className="glass rounded-xl p-6 mb-8">
              <h2 className="text-lg font-heading font-semibold mb-1">
                Nòmina pública per partit
              </h2>
              <p className="text-xs text-foreground-subtle mb-4">
                Electes, alts càrrecs i directius amb retribució documentada.
                Fonts: Parlament, Portal de Transparència, Gobierto.
              </p>
              <PartyChart parties={partyScores} />
            </section>

            {/* Party ranking — guideline 2.7 */}
            <section className="mb-8">
              <h2 className="text-lg font-heading font-semibold mb-4">
                Rànquing de partits
              </h2>
              <p className="text-xs text-foreground-subtle mb-4">
                Ordenat per massa salarial total documentada.
              </p>
              <PartyRanking parties={partyScores} />
            </section>

            {/* Appointed by party donut */}
            {appointedByParty && appointedByParty.length > 0 && (
              <section className="glass rounded-xl p-6 mb-8">
                <h2 className="text-lg font-heading font-semibold mb-1">
                  Nomenaments actius per partit
                </h2>
                <p className="text-xs text-foreground-subtle mb-4">
                  Càrrecs de confiança, directius i alts càrrecs en actiu,
                  agrupats pel partit que els va nomenar. Exclou electes.
                </p>
                <AppointedByPartyDonut data={appointedByParty} />
              </section>
            )}

            {/* Timeline */}
            <section className="glass rounded-xl p-6 mb-8">
              <h2 className="text-lg font-heading font-semibold mb-1">
                Nomenaments per govern (2016–2026)
              </h2>
              <p className="text-xs text-foreground-subtle mb-4">
                Nomenaments documentats per any i govern, des de l'inici del 14è Parlament. Inclou alts càrrecs de confiança, secretaris generals, directors generals i comissionats designats per acord de govern o decret. Exclou càrrecs electes (parlamentaris, diputació), expresidents i fonts no oficials.{" "}
                <a href="#fonts" className="underline hover:text-foreground-muted transition-colors">Fonts</a>
              </p>
              <AppointeesTimeline data={appointees} />
            </section>
          </>
        ) : vista === "carrecs" && carrecs ? (
          <CarrecsView
            initialData={carrecs}
            initialTotal={carrecsTotal}
            parties={partyNames}
          />
        ) : vista === "eventual" ? (
          <section>
            <h2 className="text-lg font-heading font-semibold mb-1">
              Llocs de treball de personal eventual
            </h2>
            <p className="text-xs text-foreground-subtle mb-6">
              Places de confiança política autoritzades per departament. No
              inclou noms individuals. Art. 12 TREBEP — cessen amb el govern
              que els nomena.
            </p>
            <PersonalEventualSection data={personalEventual} />
          </section>
        ) : null}

        {/* Sources — guideline 2.14 */}
        <div id="fonts" className="text-xs text-foreground-subtle mt-8 pt-4 border-t border-foreground/5">
          <p>
            Font: Parlament de Catalunya, Dades Obertes de Catalunya
            (Transparència), Gobierto (Direcció Pública), DOGC (Acords del
            Govern), SODA (Electes locals nm3n-3vbj, Personal eventual
            pgq8-2pgt).
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
