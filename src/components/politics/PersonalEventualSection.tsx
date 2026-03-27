"use client";

interface PersonalEventualDept {
  departament: string;
  total_places: number;
  places_amb_nom: number;
  cost_estimat_eur: number;
}

function formatEuros(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M €`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K €`;
  return `${Math.round(amount)} €`;
}

function DeptRow({
  d,
  rank,
}: {
  d: PersonalEventualDept;
  rank: number;
}) {
  const pctNom =
    d.total_places > 0
      ? Math.round((d.places_amb_nom / d.total_places) * 100)
      : 0;

  // Shorten long department names for display
  // Also normalize "I" conjunction to lowercase "i" (SODA data uses Title Case)
  const label = d.departament
    .replace(/^Departament d[e']?\s+/i, "")
    .replace(/^Departament de la\s+/i, "")
    .replace(/^Departament del\s+/i, "")
    .replace(/\bI\b/g, "i");

  return (
    <div className="glass glass-hover p-4 sm:p-5 transition-all duration-200">
      <div className="flex items-start gap-3">
        <span className="font-mono text-xl font-bold text-foreground-subtle/50 w-6 text-right tabular-nums flex-shrink-0 mt-0.5">
          {rank}
        </span>
        <div className="flex-1 min-w-0">
          <span
            className="font-heading text-base font-semibold leading-snug block"
            title={d.departament}
          >
            {label}
          </span>
          <p className="text-sm text-foreground-muted mt-0.5">
            {d.total_places} places de confiança
            <span className="text-foreground-subtle"> · </span>
            cost estimat {formatEuros(d.cost_estimat_eur)}
            {d.places_amb_nom > 0 && (
              <>
                <span className="text-foreground-subtle"> · </span>
                {d.places_amb_nom}/{d.total_places} amb nom identificat (
                {pctNom}%)
              </>
            )}
          </p>
        </div>
        <div className="text-right flex-shrink-0">
          <span className="font-heading text-xl font-bold tabular-nums text-foreground">
            {d.total_places}
          </span>
          <span className="block text-xs text-foreground-subtle">places</span>
        </div>
      </div>
    </div>
  );
}

export function PersonalEventualSection({
  data,
}: {
  data: PersonalEventualDept[];
}) {
  if (data.length === 0) {
    return (
      <div className="glass rounded-xl p-8 text-center text-foreground-muted text-sm">
        No hi ha dades de personal eventual disponibles.
      </div>
    );
  }

  const totalPlaces = data.reduce((s, d) => s + d.total_places, 0);
  const totalCost = data.reduce((s, d) => s + d.cost_estimat_eur, 0);
  const totalNom = data.reduce((s, d) => s + d.places_amb_nom, 0);

  return (
    <div>
      {/* Summary stats */}
      <div className="flex flex-wrap gap-6 sm:gap-10 mb-6">
        <div>
          <span className="text-2xl font-heading font-bold tabular-nums">
            {totalPlaces}
          </span>
          <span className="block text-xs uppercase tracking-[0.12em] text-foreground-subtle mt-0.5">
            Places autoritzades
          </span>
        </div>
        <div>
          <span className="text-2xl font-heading font-bold tabular-nums text-primary">
            {formatEuros(totalCost)}
          </span>
          <span className="block text-xs uppercase tracking-[0.12em] text-foreground-subtle mt-0.5">
            Cost estimat anual
          </span>
        </div>
        <div>
          <span className="text-2xl font-heading font-bold tabular-nums">
            {data.length}
          </span>
          <span className="block text-xs uppercase tracking-[0.12em] text-foreground-subtle mt-0.5">
            Departaments
          </span>
        </div>
        {totalNom > 0 && (
          <div>
            <span className="text-2xl font-heading font-bold tabular-nums">
              {totalNom}/{totalPlaces}
            </span>
            <span className="block text-xs uppercase tracking-[0.12em] text-foreground-subtle mt-0.5">
              Amb nom identificat
            </span>
          </div>
        )}
      </div>

      {/* Per-department list */}
      <div className="flex flex-col gap-3">
        {data.map((d, i) => (
          <DeptRow key={d.departament} d={d} rank={i + 1} />
        ))}
      </div>

      <p className="text-xs text-foreground-subtle mt-4">
        Retribucions bàsiques estimades (sou de grup + complement específic).
        No inclou complement de destinació ni cotitzacions socials (~30% addicional).
        Font: Portal de Transparència de Catalunya (pgq8-2pgt, desembre 2025).
      </p>
    </div>
  );
}
