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
                  Noms procedents dels portals de transparència de la Generalitat i del BORME.
                  La posició al llistat reflecteix el nombre de relacions identificades — no
                  implica cap valoració ni irregularitat. La llista no és representativa
                  de l&apos;univers total de relacions.
                </p>
              </details>
            </div>

            {/* Right: stats + graph CTA */}
            <div className="fade-up fade-up-delay-1 shrink-0">
              <div className="flex items-baseline gap-4 sm:gap-8">
                <p className="tabular-nums">
                  <span className="text-xl sm:text-2xl font-heading leading-none">{totalPeople}</span>
                  <span className="text-[10px] uppercase tracking-[0.15em] text-foreground-subtle ml-1">pers.</span>
                </p>
                <p className="tabular-nums">
                  <span className="text-xl sm:text-2xl font-heading leading-none">{totalLinkedEntities}</span>
                  <span className="text-[10px] uppercase tracking-[0.15em] text-foreground-subtle ml-1">entitats</span>
                </p>
                <p className="tabular-nums">
                  <span className="text-xl sm:text-2xl font-heading leading-none text-primary">{formatEuros(totalLinkedAmount)}</span>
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
