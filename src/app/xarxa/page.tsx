import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { XarxaTable } from "@/components/xarxa/XarxaTable";
import { formatEuros } from "@/lib/utils";
import Link from "next/link";
import type { Metadata } from "next";

export const revalidate = 3600; // 1h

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
}

async function getTopContacts() {
  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_top_contacts", { lim: 50 });

  if (error) {
    console.error("Top contacts query error:", error);
    return [];
  }

  return (data ?? []) as ContactRow[];
}

export default async function XarxaPage() {
  const contacts = await getTopContacts();

  const totalPeople = contacts.length;
  const totalLinkedEntities = new Set(contacts.flatMap((c) => c.entity_slugs)).size;
  const totalLinkedAmount = contacts.reduce((sum, c) => sum + c.total_amount, 0);
  const maxEntities = contacts.length > 0 ? contacts[0].entity_count : 0;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1">
        {/* Hero */}
        <section className="py-12 sm:py-16 px-4">
          <div className="max-w-5xl mx-auto">
            <p className="text-xs uppercase tracking-[0.3em] text-primary mb-4 fade-up">
              Xarxa d&apos;entitats
            </p>
            <h1 className="text-4xl sm:text-5xl leading-[0.95] mb-4 font-heading fade-up fade-up-delay-1">
              Qui és <em className="italic text-primary">qui</em>
            </h1>
            <p className="text-foreground-muted text-sm max-w-xl leading-relaxed fade-up fade-up-delay-2">
              Persones vinculades a més d&apos;una entitat receptora de subvencions.
              Aquesta anàlisi identifica responsables compartits entre
              organitzacions per a facilitar la comprensió del mapa de relacions.
            </p>

            <Link
              href="/xarxa/graph"
              className="inline-flex items-center gap-2 mt-6 text-sm text-primary hover:text-primary-light transition-colors fade-up fade-up-delay-3"
            >
              Veure el graf de connexions &rarr;
            </Link>

            {/* Summary stats */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-8 fade-up fade-up-delay-3">
              <div className="glass p-4">
                <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                  {totalPeople}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                  Persones identificades
                </p>
              </div>
              <div className="glass p-4">
                <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                  {totalLinkedEntities}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                  Entitats vinculades
                </p>
              </div>
              <div className="glass p-4">
                <p className="text-2xl sm:text-3xl tabular-nums text-primary font-heading">
                  {formatEuros(totalLinkedAmount)}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                  Subvencions associades
                </p>
              </div>
            </div>
          </div>
        </section>

        {contacts.length > 0 ? (
          <section className="pb-12 px-4">
            <div className="max-w-5xl mx-auto">
              <XarxaTable contacts={contacts} maxEntities={maxEntities} />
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
