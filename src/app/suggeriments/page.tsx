import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { FeedbackForm } from "@/components/feedback/FeedbackForm";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Feedback",
  description:
    "Envia suggeriments, reporta errors o proposa millores per a Menjòmetre.",
  robots: { index: false, follow: false },
};

export default function FeedbackPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />

      <main className="flex-1 max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="font-heading text-3xl font-bold mb-4">Feedback</h1>

        <div className="glass p-6 mb-8">
          <p className="text-foreground-muted text-sm leading-relaxed">
            Ajuda&apos;ns a millorar Menjòmetre. Pots reportar errors,
            suggerir noves funcionalitats o proposar millores. Tots els
            comentaris es revisen i es prioritzen per a implementació.
            El teu feedback ens ajuda a millorar la transparència i la fiscalització de la despesa pública.
          </p>
        </div>

        <div className="glass p-6">
          <FeedbackForm />
        </div>
      </main>

      <Footer />
    </div>
  );
}
