"use client";

export default function PressupostosError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="max-w-7xl mx-auto px-4 py-16 text-center">
      <p className="text-foreground-muted text-sm mb-4">Error carregant les dades de pressupostos.</p>
      <button onClick={reset} className="text-xs text-primary hover:underline">
        Tornar a intentar
      </button>
    </div>
  );
}
