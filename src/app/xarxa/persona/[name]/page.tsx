import { notFound } from "next/navigation";
import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { formatEuros, formatEurosChart } from "@/lib/utils";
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
  role_source: string | null;
  person_display_name: string | null;
  yearly_grants: Array<{ year: number; amount: number; grants: number }>;
  yearly_financials: Array<{ year: number; revenue: number | null; personnel_cost: number | null; personnel_cost_pct: number | null }>;
  compensations: Array<{ position: string; compensation: number; date: string | null; confidence: number }>;
}

interface BormeRole {
  company_nif: string;
  company_name: string;
  entity_slug: string | null;
  entity_total_public_funds: number | null;
  relation_type: string;
  date_start: string | null;
  date_end: string | null;
  is_active: boolean;
}

interface Props {
  params: Promise<{ name: string }>;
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

async function getBormeRoles(personName: string): Promise<BormeRole[]> {
  const supabase = createServerClient();
  const { data, error } = await supabase.rpc("get_borme_person_roles", { p_person_name: personName });

  if (error) {
    // Table may not exist yet — don't crash
    console.error("BORME roles error:", error);
    return [];
  }

  return (data ?? []) as BormeRole[];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { name } = await params;
  const personName = decodeURIComponent(name);
  const entities = await getPersonProfile(personName);

  if (entities.length === 0) {
    return { title: "Persona no trobada" };
  }

  const displayName = entities[0]?.person_display_name ?? personName;

  const totalPublicFunds = entities.reduce((sum, e) => sum + Number(e.total_public_funds ?? e.total_amount), 0);

  return {
    title: `${displayName} — ${entities.length} entitats, ${formatEuros(totalPublicFunds)} en fons públics`,
    description: `${displayName} apareix a ${entities.length} entitats receptores de fons públics.`,
  };
}

export default async function PersonProfilePage({ params }: Props) {
  const { name } = await params;
  const personName = decodeURIComponent(name);
  const supabase = createServerClient();
  const [entities, bormeRoles, politicianResult] = await Promise.all([
    getPersonProfile(personName),
    getBormeRoles(personName),
    supabase.from("politicians").select("id, party, name").ilike("name_normalized", `%${personName.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]/g, "%")}%`).limit(1).maybeSingle(),
  ]);
  const politician = politicianResult.data;

  if (entities.length === 0 && bormeRoles.length === 0) {
    notFound();
  }

  // RPC returns roles as a direct string (best role) and person_display_name
  const entitiesWithRoles = entities.map((entity) => ({
    ...entity,
    personRole: entity.roles,
  }));

  const displayName = entities[0]?.person_display_name ?? personName;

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
              Persona vinculada a {entities.length} entitat{entities.length > 1 ? "s" : ""} receptor{entities.length > 1 ? "es" : "a"} de subvencions i contractes públics.
            </p>
            {politician && (
              <p className="text-xs uppercase tracking-[0.15em] mt-3 fade-up fade-up-delay-2">
                <span className="inline-flex items-center gap-1.5 border border-foreground-subtle/30 text-foreground-muted px-2.5 py-1 rounded-sm">
                  Càrrec electe · {politician.party}
                </span>
              </p>
            )}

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
                  {formatEurosChart(totalAmount)}
                </p>
                <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                  Subvencions
                </p>
              </div>
              {hasContracts && (
                <div className="glass p-4">
                  <p className="text-2xl sm:text-3xl tabular-nums font-heading">
                    {formatEurosChart(totalContractAmount)}
                  </p>
                  <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-1">
                    Contractes
                  </p>
                </div>
              )}
              <div className="glass p-4">
                <p className="text-2xl sm:text-3xl tabular-nums text-primary font-heading">
                  {hasContracts ? formatEurosChart(totalPublicFunds) : totalGrants.toLocaleString("ca-ES")}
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
                    const entityLink = `/entitat/${encodeURIComponent((entity.entity_cif || entity.entity_slug).toLowerCase())}`;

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
                          {entity.role_source && (
                            <span className="text-[9px] text-foreground-subtle/50 ml-1.5">
                              {entity.role_source === "electes_locals" ? (
                                <a href="https://analisi.transparenciacatalunya.cat/d/nm3n-3vbj" target="_blank" rel="noopener" className="hover:text-primary/60">Electes ↗</a>
                              ) : entity.role_source === "borme" ? "BORME" : entity.role_source === "decision_makers" ? "RAISC" : entity.role_source === "executive_compensations" ? "Transp." : ""}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-foreground-muted">
                          {formatEurosChart(entity.total_amount)}
                        </td>
                        {hasContracts && (
                          <td className="px-4 py-3 text-right tabular-nums text-foreground-muted hidden sm:table-cell">
                            {Number(entity.total_contract_amount) > 0 ? formatEurosChart(Number(entity.total_contract_amount)) : "—"}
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

            {/* BORME roles */}
            {bormeRoles.length > 0 && (
              <div className="mt-8">
                <h2 className="text-lg font-heading mb-4 flex items-center gap-2">
                  Càrrecs al Registre Mercantil (BORME)
                  <span className="text-xs font-normal px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                    {bormeRoles.length}
                  </span>
                </h2>
                <div className="glass overflow-hidden">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="glass-subtle text-foreground-subtle uppercase tracking-[0.1em] text-left">
                        <th className="px-4 py-3">Empresa</th>
                        <th className="px-4 py-3">Càrrec</th>
                        <th className="px-4 py-3 hidden sm:table-cell">Inici</th>
                        <th className="px-4 py-3 hidden sm:table-cell">Fi</th>
                        <th className="px-4 py-3 text-right hidden md:table-cell">Fons públics</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bormeRoles.map((role, idx) => (
                        <tr
                          key={`${role.company_nif}-${role.relation_type}-${idx}`}
                          className="border-t border-white/20 hover:bg-white/30 transition-colors"
                        >
                          <td className="px-4 py-3">
                            {role.entity_slug ? (
                              <Link
                                href={`/entitat/${encodeURIComponent(role.entity_slug.toLowerCase())}`}
                                className="text-primary hover:text-primary-light underline underline-offset-2 transition-colors font-medium"
                              >
                                {role.company_name}
                              </Link>
                            ) : (
                              <span>{role.company_name}</span>
                            )}
                            <span className="text-foreground-subtle ml-2 text-[10px]">
                              {role.company_nif}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-foreground-muted">
                            <span className="flex items-center gap-1.5">
                              {role.is_active && (
                                <span className="w-1.5 h-1.5 rounded-full bg-green-500 shrink-0" />
                              )}
                              {role.relation_type}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-foreground-muted tabular-nums hidden sm:table-cell">
                            {role.date_start ? new Date(role.date_start).toLocaleDateString("ca-ES") : "—"}
                          </td>
                          <td className="px-4 py-3 text-foreground-muted tabular-nums hidden sm:table-cell">
                            {role.date_end ? new Date(role.date_end).toLocaleDateString("ca-ES") : (
                              <span className="text-green-600 text-[10px] uppercase tracking-wider">Actiu</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-foreground-muted hidden md:table-cell">
                            {role.entity_total_public_funds && Number(role.entity_total_public_funds) > 0
                              ? formatEurosChart(Number(role.entity_total_public_funds))
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Disclaimers */}
            <div className="mt-6 space-y-2">
              <p className="text-[10px] text-foreground-subtle leading-relaxed">
                Dades procedents de registres públics i obligacions de transparència
                (Llei 19/2014 de transparència, BORME). Publicades en exercici del dret
                a la informació i fiscalització de la despesa pública (RGPD Art. 6.1.e).
                Més informació a l&apos;<a href="/avis-legal" className="text-primary hover:text-primary-light underline underline-offset-2">avís legal</a>.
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
