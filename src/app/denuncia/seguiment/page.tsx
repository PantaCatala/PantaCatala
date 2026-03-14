import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { createServerClient } from "@/lib/supabase/server";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Seguiment de denúncia",
  description: "Consulta l'estat de la teva denúncia anònima amb el codi de seguiment.",
  robots: { index: false, follow: false },
};

interface Props {
  searchParams: Promise<{ code?: string }>;
}

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  pending: { label: "Pendent de revisio", color: "text-yellow-400" },
  reviewing: { label: "En revisio", color: "text-blue-400" },
  verified: { label: "Verificada", color: "text-green-400" },
  dismissed: { label: "Desestimada", color: "text-foreground-subtle" },
};

export default async function TrackPage({ searchParams }: Props) {
  const { code } = await searchParams;

  let status: string | null = null;
  let updatedAt: string | null = null;
  let error: string | null = null;

  if (code) {
    // Use server client with service role to bypass RLS
    const supabase = createServerClient();
    const { data, error: dbError } = await supabase
      .from("whistleblower_reports")
      .select("status, updated_at")
      .eq("tracking_code", code)
      .single();

    if (dbError || !data) {
      error = "Codi no trobat. Verifica que l'has introduit correctament.";
    } else {
      status = data.status;
      updatedAt = data.updated_at;
    }
  }

  const statusInfo = status ? STATUS_LABELS[status] : null;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 max-w-lg mx-auto px-4 py-8">
        <h1 className="font-heading text-2xl font-bold mb-6">
          Seguiment de denuncia
        </h1>

        <form action="/whistleblower/track" method="get" className="flex gap-2 mb-8">
          <input
            type="text"
            name="code"
            defaultValue={code ?? ""}
            placeholder="MNJ-XXXX-XXXX"
            className="flex-1 bg-background-light border border-border rounded-lg px-4 py-2 text-foreground placeholder:text-foreground-subtle focus:outline-none focus:ring-2 focus:ring-accent text-sm font-mono"
          />
          <button
            type="submit"
            className="bg-accent hover:bg-accent-light text-white text-sm px-4 py-2 rounded-lg transition-colors"
          >
            Consultar
          </button>
        </form>

        {error && (
          <div className="bg-red-600/20 border border-red-600/30 rounded-xl p-4 text-red-400 text-sm">
            {error}
          </div>
        )}

        {statusInfo && (
          <div className="bg-background-card border border-border rounded-xl p-6">
            <p className="text-foreground-muted text-sm mb-2">Codi: <span className="font-mono">{code}</span></p>
            <p className={`text-xl font-heading font-bold ${statusInfo.color}`}>
              {statusInfo.label}
            </p>
            {updatedAt && (
              <p className="text-foreground-subtle text-xs mt-2">
                Ultima actualitzacio: {new Date(updatedAt).toLocaleDateString("ca-ES")}
              </p>
            )}
          </div>
        )}

        {!code && !error && (
          <p className="text-foreground-muted text-sm">
            Introdueix el codi de seguiment que vas rebre al enviar la teva denuncia.
          </p>
        )}
      </main>

      <Footer />
    </div>
  );
}
