import type { Metadata } from "next";
import { createServerClient } from "@/lib/supabase/server";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import Breadcrumbs from "@/components/Breadcrumbs";
import { ExplorerClient } from "@/components/explorer/ExplorerClient";

export const metadata: Metadata = {
  title: "Explorador de registres individuals — Menjòmetre",
  description: "Consulta i filtra les subvencions i contractes individuals. Accés directe als 19,5M de registres RAISC i 1,5M de contractes.",
  openGraph: {
    title: "Explorador de registres | Menjòmetre",
    description: "Filtra i exporta subvencions i contractes individuals a Catalunya.",
    images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
  },
};

export const revalidate = 300; // filter options change rarely

interface Props {
  searchParams: Promise<{
    tab?: "subvencions" | "contractes";
    q?: string;
    department?: string;
    finalitat?: string;
    year?: string;
    min_amount?: string;
    max_amount?: string;
    organ?: string;
    cpv?: string;
    procedure?: string;
    type?: string;
    after_year?: string;
    after_id?: string;
  }>;
}

export default async function ExplorerPage({ searchParams }: Props) {
  const params = await searchParams;
  const supabase = createServerClient();

  // Fetch filter options server-side (static, cached by revalidate)
  const [
    { data: deptOptions },
    { data: finalitatsOptions },
    { data: cpvOptions },
    { data: organOptions },
    { data: procedureOptions },
  ] = await Promise.all([
    supabase.rpc("get_department_options"),
    supabase.rpc("get_finalitat_options"),
    supabase.rpc("get_cpv_options"),
    supabase.rpc("get_contract_organ_options"),
    supabase.rpc("get_contract_procedure_options"),
  ]);

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 overflow-x-hidden">
        <Breadcrumbs items={[
          { label: "Inici", href: "/" },
          { label: "Explorador" },
        ]} />

        <div className="mb-6 mt-4">
          <h1 className="font-heading text-2xl sm:text-3xl font-bold">
            Explorador de registres
          </h1>
          <p className="text-foreground-muted text-sm mt-1">
            Consulta subvencions i contractes individuals. Filtra per entitat, departament, any, import i més.
          </p>
        </div>

        <ExplorerClient
          initialTab={(params.tab === "contractes" ? "contractes" : "subvencions") as "subvencions" | "contractes"}
          initialFilters={{
            q: params.q ?? "",
            department: params.department ?? "",
            finalitat: params.finalitat ?? "",
            year: params.year ?? "",
            min_amount: params.min_amount ?? "",
            max_amount: params.max_amount ?? "",
            organ: params.organ ?? "",
            cpv: params.cpv ?? "",
            procedure: params.procedure ?? "",
            type: params.type ?? "",
          }}
          deptOptions={(deptOptions ?? []) as { department: string; grant_count: number; total_amount: number }[]}
          finalitatsOptions={(finalitatsOptions ?? []) as { finalitat: string; grant_count: number }[]}
          cpvOptions={(cpvOptions ?? []) as { cpv_code: string; cpv_description: string | null; contract_count: number }[]}
          organOptions={(organOptions ?? []) as { organ: string; contract_count: number }[]}
          procedureOptions={(procedureOptions ?? []) as { procedure_type: string; contract_count: number }[]}
        />
      </main>

      <Footer />
    </div>
  );
}
