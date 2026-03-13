import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { GraphCanvas } from "@/components/xarxa/GraphCanvas";
import type { Metadata } from "next";
import Link from "next/link";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Graf de xarxa — Top 100 entitats",
  description:
    "Visualització de les connexions entre les 100 entitats amb més subvencions públiques a Catalunya.",
};

const TYPE_TABS = [
  { key: "", label: "Totes" },
  { key: "fundacions", label: "Fundacions" },
  { key: "tercer-sector", label: "Tercer Sector" },
  { key: "observatoris", label: "Observatoris" },
  { key: "premsa", label: "Premsa" },
  { key: "persones", label: "Persones" },
];

interface RawGraphData {
  entities: Array<{
    id: string;
    slug: string;
    name: string;
    total_amount: number;
    total_grants: number;
    menjometre_score: number;
  }>;
  connections: Array<{
    source_slug: string;
    target_slug: string;
    connection_type: string;
    detail: string;
    strength: number;
  }>;
  donors: Array<{
    name: string;
    entity_count: number;
    total_funding: number;
  }>;
  donor_edges: Array<{
    entity_slug: string;
    department: string;
    dept_amount: number;
    dept_grants: number;
  }>;
  persons: Array<{
    name: string;
    entity_count: number;
  }>;
  person_edges: Array<{
    entity_slug: string;
    person_name: string;
  }>;
}

interface Props {
  searchParams: Promise<{ type?: string }>;
}

export default async function GraphPage({ searchParams }: Props) {
  const params = await searchParams;
  const activeType = params.type ?? "";

  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_top100_graph_v2", {
    p_type: activeType || null,
  });

  if (error) {
    console.error("Graph RPC error:", error);
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-1 flex items-center justify-center">
          <div className="glass p-8 text-center">
            <p className="text-foreground-muted">
              No s&apos;han pogut carregar les dades del graf.
            </p>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const graphData = data as RawGraphData;

  const entityCount = graphData.entities.length;
  const donorCount = graphData.donors.length;
  const personCount = graphData.persons.length;
  const connectionCount =
    graphData.connections.length +
    graphData.donor_edges.length +
    graphData.person_edges.length;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1">
        <section className="py-12 sm:py-16 px-4">
          <div className="max-w-7xl mx-auto">
            <div className="flex items-center gap-3 mb-4">
              <Link
                href="/xarxa"
                className="text-xs uppercase tracking-[0.15em] text-foreground-subtle hover:text-primary transition-colors"
              >
                &larr; Xarxa
              </Link>
            </div>
            <p className="text-xs uppercase tracking-[0.3em] text-primary mb-4 fade-up">
              Mapa de relacions
            </p>
            <h1 className="text-4xl sm:text-5xl leading-[0.95] mb-4 font-heading fade-up fade-up-delay-1">
              Top 100 <em className="italic text-primary">entitats</em>
            </h1>
            <p className="text-foreground-muted text-sm max-w-xl leading-relaxed mb-6 fade-up fade-up-delay-2">
              Connexions entre les 100 entitats amb més subvencions,
              els departaments que les financen, i les persones que les
              vinculen. Fes servir la roda del ratolí per fer zoom i arrossega per moure.
            </p>

            {/* Category filter tabs */}
            <div className="flex flex-wrap items-center gap-2 mb-6 fade-up fade-up-delay-3">
              {TYPE_TABS.map((tab) => {
                const isActive = activeType === tab.key;
                const href = tab.key
                  ? `/xarxa/graph?type=${tab.key}`
                  : "/xarxa/graph";
                return (
                  <a
                    key={tab.key}
                    href={href}
                    className={`glass-pill px-3 py-1.5 text-xs uppercase tracking-[0.1em] ${
                      isActive
                        ? "glass-pill-active"
                        : "text-foreground-muted hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </a>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap gap-6 mb-8 text-xs text-foreground-muted fade-up fade-up-delay-3">
              <span className="flex items-center gap-2">
                <svg width="12" height="12">
                  <circle cx="6" cy="6" r="5" fill="#1A1A1F" fillOpacity="0.7" />
                </svg>
                Entitat ({entityCount})
              </span>
              <span className="flex items-center gap-2">
                <svg width="12" height="12">
                  <path d="M6,1 L11,6 L6,11 L1,6 Z" fill="#D9A825" fillOpacity="0.7" />
                </svg>
                Departament ({donorCount})
              </span>
              {personCount > 0 && (
                <span className="flex items-center gap-2">
                  <svg width="12" height="12">
                    <circle cx="6" cy="6" r="4" fill="#2563EB" fillOpacity="0.7" />
                  </svg>
                  Persona ({personCount})
                </span>
              )}
              <span className="text-foreground-subtle">
                {connectionCount} connexions
              </span>
            </div>

            <div className="glass p-2 sm:p-4">
              <GraphCanvas
                entities={graphData.entities}
                donors={graphData.donors}
                persons={graphData.persons}
                connections={graphData.connections}
                donor_edges={graphData.donor_edges}
                person_edges={graphData.person_edges}
              />
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
