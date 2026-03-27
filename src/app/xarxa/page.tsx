import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { XarxaTable } from "@/components/xarxa/XarxaTable";
import { formatEuros } from "@/lib/utils";
import Link from "next/link";
import type { Metadata } from "next";

export const dynamic = "force-dynamic"; // bypass ISR cache — data comes from RPCs

export const metadata: Metadata = {
  title: "Xarxa — Connexions entre entitats",
  description:
    "Mapa de persones vinculades a múltiples entitats receptores de subvencions públiques a Catalunya.",
};

interface ContactRow {
  person_name: string;
  entity_count: number;
  total_connections: number;
  max_strength: number;
  total_amount: number;
  entity_slugs: string[];
  entity_names: string[];
  party: string | null;
  is_politician: boolean;
}

async function getComarques(): Promise<string[]> {
  const supabase = createServerClient();
  const { data } = await supabase.rpc("get_xarxa_comarques");
  return (data ?? []).map((r: { comarca: string }) => r.comarca);
}

async function getInitialContacts() {
  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_top_contacts_v4", {
    lim: 50,
    p_offset: 0,
    p_search: null,
    p_is_politician: null,
    p_party: null,
    p_source: null,
    p_min_entities: 2,
    p_comarca: null,
  });

  if (error) {
    console.error("get_top_contacts_v3 error:", error);
    return { contacts: [] as ContactRow[], totalCount: 0 };
  }

  const rows = (data ?? []) as Array<ContactRow & { total_count: number }>;
  const totalCount = rows.length > 0 ? Number(rows[0].total_count) : 0;

  return {
    contacts: rows.map((r) => ({
      person_name: r.person_name,
      entity_count: Number(r.entity_count),
      total_connections: Number(r.total_connections),
      max_strength: Number(r.max_strength),
      total_amount: Number(r.total_amount),
      entity_slugs: r.entity_slugs,
      entity_names: r.entity_names,
      party: r.party || null,
      is_politician: Boolean(r.is_politician),
    })),
    totalCount,
  };
}

async function getXarxaStats() {
  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_xarxa_stats");

  if (error) {
    console.error("get_xarxa_stats error:", error);
    return { totalPeople: 0, totalEntities: 0, totalAmount: 0 };
  }

  const row = Array.isArray(data) ? data[0] : data;
  return {
    totalPeople: Number(row?.total_people ?? 0),
    totalEntities: Number(row?.total_entities ?? 0),
    totalAmount: Number(row?.total_amount ?? 0),
  };
}

export default async function XarxaPage() {
  const [{ contacts, totalCount }, stats, comarques] = await Promise.all([
    getInitialContacts(),
    getXarxaStats(),
    getComarques(),
  ]);

  const maxEntities = contacts.length > 0 ? contacts[0].entity_count : 0;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1">
        {/* Hero — two-column: copy left, stats right */}
        <section className="pt-8 pb-6 sm:pt-10 sm:pb-8 px-4">
          <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-end sm:justify-between gap-6">
            {/* Left: title + subtitle */}
            <div className="fade-up">
              <p className="text-xs uppercase tracking-[0.3em] text-primary mb-3">
                Xarxa d&apos;entitats
              </p>
              <h1 className="text-3xl sm:text-4xl leading-[0.95] mb-3 font-heading">
                Qui és <em className="italic text-primary">qui</em>
              </h1>
              <p className="text-foreground-muted text-sm max-w-md leading-relaxed">
                Responsables compartits entre organitzacions receptores de subvencions.
              </p>
              <details className="mt-2">
                <summary className="text-[11px] text-foreground-subtle cursor-pointer hover:text-foreground-muted transition-colors select-none">
                  Sobre aquestes dades ↓
                </summary>
                <p className="text-[11px] text-foreground-subtle leading-relaxed mt-1.5 max-w-md">
                  Noms procedents dels portals de transparència de la Generalitat (alts càrrecs,
                  directors generals, eventuals) i del BORME (òrgans de govern d&apos;entitats).
                  Algunes persones poden figurar vinculades a una entitat per raó del seu càrrec electe
                  o institucional — no necessàriament per una relació personal directa. Quan hi ha coincidència
                  amb un càrrec públic documentat, s&apos;indica l&apos;etiqueta de partit.
                  La posició al llistat reflecteix l&apos;import públic associat a les entitats vinculades
                  — no implica cap valoració ni irregularitat. La llista no és exhaustiva.
                </p>
              </details>
            </div>

            {/* Right: stats + graph CTA */}
            <div className="fade-up fade-up-delay-1 shrink-0">
              <div className="flex items-baseline gap-4 sm:gap-8">
                <p className="tabular-nums">
                  <span className="text-xl sm:text-2xl font-heading leading-none">{stats.totalPeople.toLocaleString("ca-ES")}</span>
                  <span className="text-[10px] uppercase tracking-[0.15em] text-foreground-subtle ml-1">pers.</span>
                </p>
                <p className="tabular-nums">
                  <span className="text-xl sm:text-2xl font-heading leading-none">{stats.totalEntities.toLocaleString("ca-ES")}</span>
                  <span className="text-[10px] uppercase tracking-[0.15em] text-foreground-subtle ml-1">entitats</span>
                </p>
                <p className="tabular-nums">
                  <span className="text-xl sm:text-2xl font-heading leading-none text-primary">{formatEuros(stats.totalAmount)}</span>
                  <span className="text-[10px] uppercase tracking-[0.15em] text-foreground-subtle ml-1">€ fons públics</span>
                </p>
              </div>
              <Link
                href="/xarxa/graph"
                className="inline-block mt-2 sm:mt-1 text-xs text-primary hover:text-primary-light transition-colors sm:text-right w-full"
              >
                Veure graf de connexions →
              </Link>
            </div>
          </div>
        </section>

        {contacts.length > 0 ? (
          <section className="pb-12 px-4">
            <div className="max-w-5xl mx-auto">
              <XarxaTable initialContacts={contacts} totalCount={totalCount} maxEntities={maxEntities} comarques={comarques} />
            </div>
          </section>
        ) : (
          <section className="py-16 px-4">
            <div className="max-w-5xl mx-auto">
              <div className="glass text-center text-foreground-muted py-12">
                <p className="text-lg mb-2">Encara no hi ha dades de xarxa</p>
                <p className="text-sm">
                  Les connexions es generen a partir de l&apos;anàlisi de
                  responsables compartits entre entitats.
                </p>
              </div>
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
}
