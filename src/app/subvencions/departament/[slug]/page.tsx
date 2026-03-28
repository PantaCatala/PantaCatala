import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { AggregateYearlyChart } from "@/components/charts/AggregateYearlyChart";
import { formatEuros, formatNumber } from "@/lib/utils";

export const revalidate = 3600;

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createServerClient();
  const { data } = await supabase.rpc("get_dept_detail", { p_slug: slug });
  const dept = data?.[0];
  if (!dept) return { title: "Departament no trobat" };

  return {
    title: `${dept.department} — Subvencions | Menjòmetre`,
    description: `Subvencions atorgades pel ${dept.department}. ${formatEuros(dept.total_amount)} en ${formatNumber(dept.total_grants)} subvencions a ${formatNumber(dept.entity_count)} entitats.`,
  };
}

export default async function DepartamentPage({ params }: Props) {
  const { slug } = await params;
  const supabase = createServerClient();

  const [detailResult, topResult, yearlyResult] = await Promise.all([
    supabase.rpc("get_dept_detail", { p_slug: slug }),
    supabase.rpc("get_dept_top_beneficiaris", { p_slug: slug, p_limit: 25 }),
    supabase.rpc("get_dept_yearly_amounts", { p_slug: slug }),
  ]);

  const dept = detailResult.data?.[0];
  if (!dept) notFound();

  const topEntities = (topResult.data ?? []) as Array<{
    entity_id: string;
    slug: string;
    name: string;
    cif: string | null;
    total_amount: number;
    total_grants: number;
  }>;

  const yearlyData = ((yearlyResult.data ?? []) as Array<{ year: number; total_amount: number }>).map((d) => ({
    year: Number(d.year),
    grantAmount: Number(d.total_amount),
    contractAmount: 0,
  }));

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 overflow-x-hidden">
        <Breadcrumbs items={[
          { label: "Inici", href: "/" },
          { label: "Subvencions", href: "/subvencions" },
          { label: dept.department },
        ]} />

        {/* Header */}
        <div className="glass p-4 sm:p-6 md:p-8 glass-in mt-4 mb-6">
          <p className="text-xs uppercase tracking-[0.2em] text-foreground-subtle mb-2">Departament</p>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-heading leading-tight">{dept.department}</h1>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-white/30">
            {[
              { value: formatEuros(dept.total_amount), label: "Total distribuït" },
              { value: formatNumber(dept.total_grants), label: "Subvencions" },
              { value: formatNumber(dept.entity_count), label: "Entitats beneficiàries" },
              { value: `${dept.first_year ?? "—"}–${dept.last_year ?? "—"}`, label: "Període" },
            ].map((stat) => (
              <div key={stat.label} className="glass-subtle p-2 sm:p-3 text-center">
                <p className="text-base sm:text-lg tabular-nums font-heading truncate">{stat.value}</p>
                <p className="text-[10px] sm:text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 leading-tight">{stat.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Yearly chart */}
        {yearlyData.length > 0 && (
          <div className="mb-8">
            <AggregateYearlyChart data={yearlyData} mode="grants-only" />
          </div>
        )}

        {/* Top beneficiaries */}
        <div className="glass p-4 sm:p-6 glass-in mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-heading font-semibold">Principals beneficiaris</h2>
            <Link
              href={`/explorer?tab=subvencions&department=${encodeURIComponent(dept.department)}`}
              className="glass-pill px-3 py-1.5 text-xs text-primary hover:bg-white/60 transition-colors"
            >
              Veure tots els registres →
            </Link>
          </div>

          {topEntities.length === 0 ? (
            <p className="text-sm text-foreground-muted">No hi ha dades disponibles.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-white/20">
                    <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">#</th>
                    <th className="px-3 py-2.5 text-left text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Entitat</th>
                    <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Subvencions</th>
                    <th className="px-3 py-2.5 text-right text-xs uppercase tracking-[0.1em] text-foreground-subtle font-medium">Import</th>
                  </tr>
                </thead>
                <tbody>
                  {topEntities.map((entity, i) => (
                    <tr key={entity.entity_id} className="border-b border-white/10 hover:bg-foreground/[0.02] transition-colors">
                      <td className="px-3 py-2.5 text-xs text-foreground-subtle tabular-nums">{i + 1}</td>
                      <td className="px-3 py-2.5">
                        <Link href={`/entitat/${entity.slug}`} className="text-primary font-medium hover:underline">
                          {entity.name}
                        </Link>
                        {entity.cif && (
                          <span className="block text-[10px] text-foreground-subtle tabular-nums">{entity.cif}</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-xs">{formatNumber(entity.total_grants)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-medium">{formatEuros(entity.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Source note */}
        <p className="text-[10px] text-foreground-subtle/60">
          Font: Registre d&apos;Ajuts i Subvencions de Catalunya (RAISC). Dades obertes Generalitat de Catalunya.
        </p>
      </main>

      <Footer />
    </div>
  );
}
