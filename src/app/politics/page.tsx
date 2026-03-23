import { createServerClient } from "@/lib/supabase/server";
import { Metadata } from "next";
import { Header } from "@/components/layout/Header";
import Breadcrumbs from "@/components/Breadcrumbs";
import PartyRanking from "@/components/politics/PartyRanking";
import { PartyChart } from "@/components/politics/PartyChart";
import PoliticianTable from "@/components/politics/PoliticianTable";
import { AppointeesTimeline } from "@/components/politics/AppointeesTimeline";

export const revalidate = 300; // ISR: refresh every 5 minutes

export const metadata: Metadata = {
  title: "Partits Polítics — Càrrecs Públics | Menjometre.cat",
  description:
    "Dades agregades dels partits polítics catalans: càrrecs públics, anys en càrrec, retribucions i massa salarial.",
};

interface PartyScore {
  id: string;
  party: string;
  entity_slug: string | null;
  politician_count: number;
  avg_years_in_office: number;
  median_salary: number;
  total_salary_mass: number;
  active_count: number;
}

interface Politician {
  id: string;
  name: string;
  party: string;
  peer_group: string;
  position: string | null;
  department: string | null;
  score_total: number;
  years_in_office: number | null;
  salary_eur: number | null;
  source: string;
}

export default async function PoliticsPage() {
  const supabase = createServerClient();

  const [partiesRes, politiciansRes, timelineRes] = await Promise.all([
    supabase
      .from("party_scores")
      .select("id, party, entity_slug, politician_count, avg_years_in_office, median_salary, total_salary_mass, active_count")
      .order("total_salary_mass", { ascending: false, nullsFirst: false }),
    supabase
      .from("politicians")
      .select(
        "id, name, party, peer_group, position, department, score_total, years_in_office, accumulated_years, salary_eur, source"
      )
      .not("score_total", "is", null)
      .order("years_in_office", { ascending: false, nullsFirst: false })
      .limit(200),
    supabase.rpc("appointees_by_year_and_govern"),
  ]);

  const parties: PartyScore[] = partiesRes.data ?? [];
  const politicians: Politician[] = politiciansRes.data ?? [];
  const partyNames = [...parties].sort((a, b) => b.active_count - a.active_count).map((p) => p.party);
  const timelineData = (timelineRes.data ?? []) as { year: number; govern: string; count: number }[];
  const totalPoliticians = parties.reduce((s, p) => s + p.politician_count, 0);

  return (
    <>
      <Header />
      <main className="min-h-screen">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Breadcrumbs + Title */}
        <div className="fade-up">
          <Breadcrumbs items={[{ label: "Inici", href: "/" }, { label: "Partits" }]} />

          <header className="mb-8">
            <h1 className="font-heading text-3xl sm:text-4xl font-bold">
              Partits polítics
            </h1>
            <p className="text-foreground-muted mt-1">
              {totalPoliticians} càrrecs públics documentats
            </p>
          </header>
        </div>

        {/* Party Chart */}
        <section className="glass p-5 sm:p-6 glass-in mb-8 fade-up fade-up-delay-1">
          <div className="flex items-center justify-between mb-1">
            <h2 className="font-heading text-lg sm:text-xl font-semibold">
              Nòmina pública per partit
            </h2>
          </div>
          <p className="text-xs text-foreground-subtle mb-4">
            Diputats, alts càrrecs, directors generals i eventuals amb retribució pública documentada. Fonts: Parlament, Portal de Transparència, Gobierto.
          </p>
          <PartyChart parties={parties} />
        </section>

        {/* Party Rankings */}
        <section className="glass p-5 sm:p-6 glass-in mb-8 fade-up fade-up-delay-1">
          <div className="flex items-center justify-between mb-1">
            <h2 className="font-heading text-lg sm:text-xl font-semibold">
              Rànquing de partits
            </h2>
          </div>
          <p className="text-xs text-foreground-subtle mb-4">
            Ordenats per massa salarial total documentada.
          </p>
          <PartyRanking parties={parties} />
        </section>

        {/* Appointees Timeline */}
        {timelineData.length > 0 && (
          <section className="glass p-5 sm:p-6 glass-in mb-8 fade-up fade-up-delay-2">
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-heading text-lg sm:text-xl font-semibold">
                Nomenaments per any i govern
              </h2>
            </div>
            <p className="text-xs text-foreground-subtle mb-4">
              Persones nomenades per any. Color = govern que va fer el nomenament (franja lateral = soci de coalició). Deduplicat: cada persona compta una sola vegada per any.
            </p>
            <AppointeesTimeline data={timelineData} />
          </section>
        )}

        {/* Top Politicians */}
        <section className="glass p-5 sm:p-6 glass-in mb-8 fade-up fade-up-delay-2">
          <div className="flex items-center justify-between mb-1">
            <h2 className="font-heading text-lg sm:text-xl font-semibold">
              Càrrecs destacats
            </h2>
            <span className="text-xs uppercase tracking-[0.15em] text-foreground-muted">
              Per anys-càrrec
            </span>
          </div>
          <p className="text-xs text-foreground-subtle mb-4">
            Dades: Parlament, Portal de Transparència, Gobierto, DOGC. Ordenat per anys acumulats.
          </p>
          <PoliticianTable politicians={politicians} parties={partyNames} initialSort="years_in_office" />
        </section>
        {/* Sources & Disclaimer */}
        <section className="glass-subtle p-5 sm:p-6 mb-8 fade-up fade-up-delay-2">
          <h3 className="font-heading text-sm font-semibold mb-3">Fonts de dades oficials</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-foreground-muted">
            <a href="https://www.parlament.cat" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
              Parlament de Catalunya — diputats i retribucions
            </a>
            <a href="https://analisi.transparenciacatalunya.cat/dataset/x9au-abcn" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
              Portal de Transparència — retribucions alts càrrecs
            </a>
            <a href="https://analisi.transparenciacatalunya.cat/dataset/vdss-2ppz" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
              Portal de Transparència — activitats alts càrrecs
            </a>
            <a href="https://analisi.transparenciacatalunya.cat/dataset/62n8-i8x7" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
              Portal de Transparència — directius sector públic
            </a>
            <a href="https://analisi.transparenciacatalunya.cat/dataset/ej77-hz8x" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
              Portal de Transparència — històric presidents i consellers
            </a>
            <a href="https://direcciopublica.transparencia.gencat.cat" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
              Direcció Pública — Generalitat de Catalunya
            </a>
            <a href="https://analisi.transparenciacatalunya.cat/dataset/rhe4-23ak" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
              Portal de Transparència — compensació expresidents
            </a>
            <a href="https://dogc.gencat.cat" target="_blank" rel="noopener noreferrer" className="hover:text-primary transition-colors">
              DOGC — Diari Oficial de la Generalitat de Catalunya
            </a>
          </div>
          <p className="text-[10px] text-foreground-subtle mt-4 leading-relaxed">
            Totes les dades provenen de fonts públiques oficials i registres de transparència.
            Les retribucions corresponen a la retribució bruta anual prevista del darrer càrrec documentat.
            La mètrica &quot;anys&quot; és el total agregat de la durada de cada càrrec (càrrecs simultanis sumen).
            Menjometre no emet judicis de valor — només presenta dades públiques de forma estructurada.
          </p>
        </section>
      </div>
    </main>
    </>
  );
}
