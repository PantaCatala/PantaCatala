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

        {/* Public disclaimer */}
        <div
          className="glass p-6 mb-8"
          style={{
            borderLeft: "3px solid #D9A825",
            background: "rgba(217, 168, 37, 0.06)",
          }}
        >
          <div className="flex gap-3">
            <svg
              className="w-6 h-6 shrink-0 mt-0.5"
              style={{ color: "#D9A825" }}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z"
              />
            </svg>
            <div>
              <h2 className="font-heading font-semibold text-base mb-2">
                Avís important
              </h2>
              <p className="text-foreground-muted text-sm leading-relaxed">
                Els suggeriments enviats a través d&apos;aquest formulari es publiquen com a{" "}
                <a
                  href="https://gitlab.com/menjometre/menjometre/-/issues"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-foreground transition-colors"
                >
                  issues públics a GitLab
                </a>
                , visibles per a tothom. No incloguis dades personals, noms propis ni informació sensible.
              </p>
            </div>
          </div>
        </div>

        <div className="glass p-6 mb-8">
          <FeedbackForm />
        </div>

        {/* Anonymous email alternative */}
        <div className="glass p-6">
          <div className="flex gap-3">
            <svg
              className="w-6 h-6 shrink-0 mt-0.5 text-foreground-muted"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={1.5}
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z"
              />
            </svg>
            <div>
              <h2 className="font-heading font-semibold text-base mb-2">
                Preferiu comunicar-vos de forma anònima?
              </h2>
              <p className="text-foreground-muted text-sm leading-relaxed mb-3">
                Si preferiu que el vostre missatge no sigui públic, podeu enviar-nos un correu electrònic via Protonmail.
              </p>
              <a
                href="mailto:segellfosc_dev@proton.me"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-foreground-muted/30 text-sm font-medium hover:bg-foreground/5 transition-colors"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth={1.5}
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75"
                  />
                </svg>
                segellfosc_dev@proton.me
              </a>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
