import Link from "next/link";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <main className="flex-1 flex items-center justify-center px-4">
        <div className="glass p-12 text-center max-w-md">
          <h1 className="font-heading text-6xl font-bold text-primary mb-4">
            404
          </h1>
          <p className="text-foreground-muted text-lg mb-6">
            Aquesta pagina no existeix
          </p>
          <Link
            href="/"
            className="glass-pill px-6 py-2.5 text-primary hover:bg-white/70 inline-block text-sm font-medium"
          >
            Tornar a l&apos;inici
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
