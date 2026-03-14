import { notFound } from "next/navigation";
import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { formatEuros } from "@/lib/utils";
import { parseDecisionMakers } from "@/lib/parse-decision-makers";
import type { Metadata } from "next";

export const revalidate = 3600;

interface PersonEntity {
  entity_id: string;
  entity_slug: string;
  entity_name: string;
  entity_cif: string | null;
  total_amount: number;
  total_grants: number;
  menjometre_score: number;
  total_contract_amount: number;
  total_contracts: number;
  sole_source_pct: number;
  total_public_funds: number;
  roles: string | null;
  yearly_grants: Array<{ year: number; amount: number; grants: number }>;
  yearly_financials: Array<{ year: number; revenue: number | null; personnel_cost: number | null; personnel_cost_pct: number | null }>;
  compensations: Array<{ position: string; compensation: number; date: string | null; confidence: number }>;
}

interface Props {
  params: Promise<{ name: string }>;
}

/**
 * Normalize a name to uppercase+unaccented for comparison.
 */
function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z ]/g, "")
    .trim();
}

/**
 * Find person's role and proper-case name from decision_makers string.
 */
function findPersonRole(
  decisionMakers: string | null,
  searchName: string
): { role: string; properName: string } | null {
  if (!decisionMakers) return null;
  const normalizedSearch = normalizeName(searchName);
  const dms = parseDecisionMakers(decisionMakers);
  for (const dm of dms) {
    if (normalizeName(dm.name) === normalizedSearch) {
      return { role: dm.role, properName: dm.name };
    }
  }
  return null;
}

async function getPersonProfile(personName: string): Promise<PersonEntity[]> {
  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_person_profile", { p_person_name: personName });

  if (error) {
    console.error("Person profile error:", error);
    return [];
  }

  return (data ?? []) as PersonEntity[];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { name } = await params;
  const personName = decodeURIComponent(name);
  const entities = await getPersonProfile(personName);

  if (entities.length === 0) {
    return { title: "Persona no trobada" };
  }

  // Try to find proper-case name
  const match = entities
    .map((e) => findPersonRole(e.roles, personName))
    .find((m) => m !== null);
  const displayName = match?.properName ?? personName;

  const totalPublicFunds = entities.reduce((sum, e) => sum + Number(e.total_public_funds ?? e.total_amount), 0);

  return {
    title: `${displayName} — ${entities.length} entitats, ${formatEuros(totalPublicFunds)} en fons públics`,
    description: `${displayName} apareix a ${entities.length} entitats receptores de fons públics.`,
  };
}

export default async function PersonProfilePage({ params }: Props) {
  const { name } = await params;
  const personName = decodeURIComponent(name);
  const entities = await getPersonProfile(personName);

  if (entities.length === 0) {
    notFound();
  }

  // Extract role and proper name for each entity
  const entitiesWithRoles = entities.map((entity) => {
    const match = findPersonRole(entity.roles, personName);
    return { ...entity, personRole: match?.role ?? null, properName: match?.properName ?? null };
  });

  // Use the first proper-case name found
  const displayName = entitiesWithRoles.find((e) => e.properName)?.properName ?? personName;

  const totalAmount = entities.reduce((sum, e) => sum + e.total_amount, 0);
  const totalGrants = entities.reduce((sum, e) => sum + Number(e.total_grants), 0);
  const totalContractAmount = entities.reduce((sum, e) => sum + Number(e.total_contract_amount ?? 0), 0);
  const totalPublicFunds = entities.reduce((sum, e) => sum + Number(e.total_public_funds ?? e.total_amount), 0);
  const hasContracts = totalContractAmount > 0;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1">
        {/* Hero */}
        <section className="py-12 sm:py-16 px-4">
          <div className="max-w-5xl mx-auto">
            <p className="text-xs uppercase tracking-[0.3em] text-primary mb-4 fade-up">
              <Link href="/xarxa" className="hover:text-primary-light transition-colors">
                Xarxa
              </Link>
              {" / "}Perfil de persona
            </p>
            <h1 className="text-3xl sm:text-4xl leading-[0.95] mb-4 font-heading fade-up fade-up-delay-1">
              {displayName}
            </h1>
            <p className="text-foreground-muted text-sm max-w-xl leading-relaxed fade-up fade-up-delay-2">
              Persona vinculada a {entities.length} entitat{entities.length > 1 ? "s" : ""} receptora{entities.length > 1 ? "es" : ""} de fons públics.
            </p>

            {/* Summary stats */}
            <div className={`grid ${hasContracts ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"} gap-4 mt-8 fade-up fade-up-delay-3`}>
              <div className="glass p-4">
                <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                  {entities.length}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                  Entitats
                </p>
              </div>
              <div className="glass p-4">
                <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                  {formatEuros(totalAmount)}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                  Subvencions
                </p>
              </div>
              {hasContracts && (
                <div className="glass p-4">
                  <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                    {formatEuros(totalContractAmount)}
                  </p>
                  <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                    Contractes
                  </p>
                </div>
              )}
              <div className="glass p-4">
                <p className="text-2xl sm:text-3xl tabular-nums text-primary font-heading">
                  {hasContracts ? formatEuros(totalPublicFunds) : totalGrants.toLocaleString("ca-ES")}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                  {hasContracts ? "Fons públics totals" : "Ajuts totals"}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Entity table */}
        <section className="pb-12 px-4">
          <div className="max-w-5xl mx-auto">
            <div className="glass overflow-hidden">
              <table className="w-full text-xs">
                <thead>
                  <tr className="glass-subtle text-foreground-subtle uppercase tracking-[0.1em] text-left">
                    <th className="px-4 py-3">Entitat</th>
                    <th className="px-4 py-3 hidden sm:table-cell">Càrrec</th>
                    <th className="px-4 py-3 text-right">Subvencions</th>
                    {hasContracts && <th className="px-4 py-3 text-right hidden sm:table-cell">Contractes</th>}
                    <th className="px-4 py-3 text-right hidden md:table-cell">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {entitiesWithRoles.map((entity) => {
                    const entityLink = `/entitat/${encodeURIComponent(entity.entity_slug)}`;

                    return (
                      <tr
                        key={entity.entity_id}
                        className="border-t border-white/20 hover:bg-white/30 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <Link
                            href={entityLink}
                            className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors font-medium"
                          >
                            {entity.entity_name}
                          </Link>
                          {entity.entity_cif && (
                            <span className="text-foreground-subtle ml-2 text-[10px]">
                              {entity.entity_cif}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell text-foreground-muted">
                          {entity.personRole ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground-muted">
                          {formatEuros(entity.total_amount)}
                        </td>
                        {hasContracts && (
                          <td className="px-4 py-3 text-right tabular-nums text-foreground-muted hidden sm:table-cell">
                            {Number(entity.total_contract_amount) > 0 ? formatEuros(Number(entity.total_contract_amount)) : "—"}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right tabular-nums hidden md:table-cell">
                          {entity.menjometre_score > 0 ? (
                            <span className="text-foreground-muted">
                              {entity.menjometre_score.toFixed(1)}
                            </span>
                          ) : (
                            <span className="text-foreground-subtle">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Disclaimers */}
            <div className="mt-6 space-y-2">
              <p className="text-[10px] text-foreground-subtle leading-relaxed">
                Dades declarades per les entitats al portal de transparència de Catalunya (Llei 19/2014).
              </p>
              <p className="text-[10px] text-foreground-subtle leading-relaxed">
                Persones amb el mateix nom a diferents entitats poden no ser la mateixa persona si no comparteixen CIF d&apos;entitat.
              </p>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
