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
      </main>
      <Footer />
    </>
  );
}
