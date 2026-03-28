import { notFound } from "next/navigation";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { OrganFitxaHeader } from "@/components/organ/OrganFitxaHeader";
import { OrganTopBeneficiarisTable } from "@/components/organ/OrganTopBeneficiarisTable";
import { OrganYearlyChart } from "@/components/organ/OrganYearlyChart";
import type { Metadata } from "next";
import { formatEuros } from "@/lib/utils";

export const revalidate = 3600;

interface Props {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createServerClient();
  const { data } = await supabase.rpc("get_organ_detail", { p_slug: slug });
  const organ = Array.isArray(data) ? data[0] : data;
  if (!organ) return { title: "Organisme no trobat" };

  return {
    title: `${organ.organ} — Fitxa atorgant | Menjometre`,
    description: `${organ.organ} ha adjudicat ${formatEuros(organ.total_amount)} en ${organ.total_contracts.toLocaleString("ca-ES")} contractes. Semàfor EC: ${organ.ec_semaphore}.`,
  };
}

export default async function OrganFitxaPage({ params }: Props) {
  const { slug } = await params;
  const supabase = createServerClient();

  const [detailResult, beneficiarisResult, yearlyResult] = await Promise.all([
    supabase.rpc("get_organ_detail", { p_slug: slug }),
    supabase.rpc("get_organ_top_beneficiaris", { p_slug: slug, p_limit: 25 }),
    supabase.rpc("get_organ_yearly_amounts", { p_slug: slug }),
  ]);

  const organ = Array.isArray(detailResult.data) ? detailResult.data[0] : detailResult.data;
  if (!organ) notFound();

  const beneficiaris = beneficiarisResult.data ?? [];
  const yearlyData = yearlyResult.data ?? [];

  return (
    <>
      <Header />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="mb-4">
          <Breadcrumbs
            items={[
              { label: "Inici", href: "/" },
              { label: "Contractes", href: "/contractes?vista=atorgants" },
              { label: organ.organ },
            ]}
          />
        </div>

        <OrganFitxaHeader organ={organ} />

        {yearlyData.length > 0 && (
          <div className="mt-6 sm:mt-8">
            <OrganYearlyChart data={yearlyData} ecSemaphore={organ.ec_semaphore} />
          </div>
        )}

        {beneficiaris.length > 0 && (
          <div className="mt-6 sm:mt-8">
            <OrganTopBeneficiarisTable beneficiaris={beneficiaris} organName={organ.organ} />
          </div>
        )}

        {/* Methodology context box */}
        <div className="mt-8 glass-subtle p-4 sm:p-6 rounded-xl space-y-4 text-xs text-foreground-muted leading-relaxed">
          <div>
            <p className="font-medium text-foreground text-sm mb-2">Sobre les mètriques</p>
            <p>
              Les mètriques d&apos;aquest organisme es calculen a partir del registre públic de contractació de la{" "}
              <a href="https://contractaciopublica.gencat.cat" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">
                Generalitat de Catalunya (PSCP)
              </a>{" "}
              i s&apos;avaluen seguint el{" "}
              <a href="https://single-market-scoreboard.ec.europa.eu/business-framework-conditions/public-procurement_en" target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary-light underline underline-offset-2">
                EC Single Market Scoreboard
              </a>
              , el marc de referència internacional de la Comissió Europea per mesurar la competitivitat en contractació pública.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <p className="font-medium text-foreground mb-1.5">Indicadors</p>
              <ul className="space-y-1">
                <li><strong className="text-foreground">Adj. directa</strong> — % de l&apos;import adjudicat via contracte menor o adjudicació directa, sense concurs públic</li>
                <li><strong className="text-foreground">Sol licitador</strong> — % de contractes on només s&apos;ha presentat 1 empresa (competència formal sense competidors reals)</li>
                <li><strong className="text-foreground">Competitiu</strong> — % de contractes amb procediment obert i 2 o més licitadors (competència real de mercat)</li>
                <li><strong className="text-foreground">Concentració top 5</strong> — % del volum total adjudicat a les 5 principals empreses beneficiàries</li>
              </ul>
            </div>
            <div>
              <p className="font-medium text-foreground mb-1.5">Semàfor EC</p>
              <ul className="space-y-1">
                <li>🟢 <strong className="text-green-700">Verd</strong> — &lt;10% adj. directa i &lt;10% sol licitador (dins l&apos;estàndard europeu)</li>
                <li>🟡 <strong className="text-amber-600">Taronja</strong> — 10–20% (per sobre de la mitjana europea)</li>
                <li>🔴 <strong className="text-red-600">Vermell</strong> — &gt;20% (supera el llindar crític de la CE)</li>
              </ul>
              <p className="mt-2 text-[10px]">
                Puntuació de risc EC: 0–100, on 100 = risc màxim (100% adjudicació directa).
                Combina adj. directa, sol licitador i concentració top 5.
              </p>
            </div>
          </div>
          <p className="text-[10px] border-t border-black/5 pt-3">
            Dades actualitzades periòdicament a partir del registre públic PSCP. Els imports no inclouen IVA.{" "}
            <a href="/metodologia" className="text-primary hover:text-primary-light underline underline-offset-2">
              Metodologia completa →
            </a>
          </p>
        </div>
      </main>
      <Footer />
    </>
  );
}
