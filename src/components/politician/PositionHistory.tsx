interface PositionEntry {
  id: string;
  position: string | null;
  department: string | null;
  start_date: string | null;
  end_date: string | null;
  salary_eur: number | null;
  source: string;
  institution: string | null;
}

interface Props {
  positions: PositionEntry[];
  totalPublicYears: number | null;
  totalPublicYearsPctl: number | null;
  accumulatedYears: number | null;
  accumulatedYearsPctl: number | null;
  fallbackPosition: string | null;
  fallbackDepartment: string | null;
  fallbackAppointmentDate: string | null;
  fallbackCessationDate: string | null;
  fallbackSalaryEur: number | null;
  fallbackSource: string;
  peerGroup: string;
}

const SOURCE_LABELS: Record<string, string> = {
  parlament: "Parlament de Catalunya",
  "3cat": "3Cat",
  gobierto: "Direcció Pública (Gencat)",
  activitats: "Portal de Transparència",
  retribucions: "Portal de Transparència",
  wikipedia: "Wikipedia",
  wikidata: "Wikidata",
  directius_publics: "Portal de Transparència",
  historic_consellers: "Portal de Transparència (DOGC)",
  expresidents: "Portal de Transparència",
  diputacio_bcn: "Diputació de Barcelona",
  congreso: "Congrés dels Diputats",
  senado: "Senat d'Espanya",
};

/** Maps source to salary citation. Only sources with verified salary data get a citation. */
const SALARY_CITATIONS: Record<string, { short: string; full: string }> = {
  retribucions: {
    short: "Transparència CAT",
    full: "Portal de Transparència de Catalunya — dataset retribucions alts càrrecs",
  },
  directius_publics: {
    short: "Transparència CAT",
    full: "Portal de Transparència de Catalunya — dataset directius del sector públic",
  },
  parlament: {
    short: "Parlament CAT",
    full: "Parlament de Catalunya — rendes anuals dels diputats",
  },
  expresidents: {
    short: "Transparència CAT",
    full: "Portal de Transparència de Catalunya — compensacions post-cessament",
  },
  congreso: {
    short: "Escala oficial",
    full: "congreso.es/cem/regecodip — escala retributiva oficial 2026",
  },
  senado: {
    short: "Escala oficial",
    full: "newtral.es — dades verificades règim econòmic Senat 2026",
  },
  wikidata: {
    short: "Escala oficial",
    full: "Salari estàndard institucional verificat",
  },
};

function formatDate(d: string | null): string {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("ca-ES", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return d;
  }
}

function formatDuration(start: string | null, end: string | null): string | null {
  if (!start) return null;
  const s = new Date(start);
  const e = end ? new Date(end) : new Date();
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return null;
  const years = (e.getTime() - s.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  if (years < 0.1) return null;
  if (years < 1) return `${Math.round(years * 12)}m`;
  return `${years.toFixed(1)}a`;
}

function formatSalary(salary: number): string {
  if (salary >= 1_000_000) return `${(salary / 1_000_000).toFixed(2)}M EUR`;
  if (salary >= 1_000) return `${(salary / 1_000).toFixed(1)}K EUR`;
  return `${salary.toLocaleString("ca-ES")} EUR`;
}

function titleCase(s: string): string {
  if (s === s.toUpperCase() && s.length > 3) {
    return s
      .toLowerCase()
      .replace(/(^|\s|'|-)\p{L}/gu, (c) => c.toUpperCase());
  }
  return s;
}

// Source priority for dedup: prefer sources with salary and official data
const SOURCE_PRIORITY: Record<string, number> = {
  retribucions: 5,
  directius_publics: 4,
  parlament: 3,
  historic_consellers: 2,
  activitats: 1,
  gobierto: 1,
  wikipedia: 0,
  expresidents: 3,
};

/**
 * Deduplicate positions from multiple sources.
 *
 * Pass 1 — date proximity merge:
 *   - Past positions (end_date set): merge within 7 days
 *   - Current positions (end_date null): merge within 180 days
 *     Rationale: different sources record different appointment dates for
 *     the same ongoing role (e.g. gobierto vs retribucions up to 75 days apart).
 *
 * Pass 2 — parlament source relabeling:
 *   The parlament dataset stores the diputat entry date as start_date but sometimes
 *   carries the current role title (e.g. "Conseller d'Agricultura" with start 2015).
 *   If a more recent current entry exists from a higher-priority source, relabel
 *   the stale parlament entry to "Diputat/da al Parlament de Catalunya".
 */
function deduplicatePositions(positions: PositionEntry[]): PositionEntry[] {
  if (positions.length <= 1) return positions;

  const now = new Date();
  const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
  const SIX_MONTHS = 180 * 24 * 60 * 60 * 1000;

  // Sort by start_date DESC, then by source priority DESC
  const sorted = [...positions].sort((a, b) => {
    const da = a.start_date ? new Date(a.start_date).getTime() : 0;
    const db = b.start_date ? new Date(b.start_date).getTime() : 0;
    if (db !== da) return db - da;
    return (SOURCE_PRIORITY[b.source] ?? 0) - (SOURCE_PRIORITY[a.source] ?? 0);
  });

  // Pass 1: proximity-based merge
  const result: PositionEntry[] = [];

  for (const pos of sorted) {
    const posTime = pos.start_date ? new Date(pos.start_date).getTime() : 0;
    const isCurrent = !pos.end_date;

    const existing = result.find((r) => {
      const rTime = r.start_date ? new Date(r.start_date).getTime() : 0;
      const bothCurrent = isCurrent && !r.end_date;
      const window = bothCurrent ? SIX_MONTHS : SEVEN_DAYS;
      return Math.abs(posTime - rTime) <= window;
    });

    if (existing) {
      // Merge: take salary from whichever has it (prefer higher)
      if (pos.salary_eur && (!existing.salary_eur || pos.salary_eur > existing.salary_eur)) {
        existing.salary_eur = pos.salary_eur;
      }
      // Take position name from higher-priority source if existing is empty
      if (!existing.position && pos.position) {
        existing.position = pos.position;
      }
      if (!existing.department && pos.department) {
        existing.department = pos.department;
      }
    } else {
      // New unique position — clone to avoid mutating props
      result.push({ ...pos });
    }
  }

  // Pass 2: fix parlament mislabeling.
  // If a parlament entry is current, has a non-Diputat title, and its start_date is
  // >3 years ago while a more recent current entry exists from another source —
  // the parlament entry actually represents a historical Diputat period, not the
  // current executive role. Relabel it.
  const THREE_YEARS = 3 * 365.25 * 24 * 60 * 60 * 1000;
  const hasRecentCurrentNonParlament = result.some(
    (r) =>
      !r.end_date &&
      r.source !== "parlament" &&
      r.start_date &&
      now.getTime() - new Date(r.start_date).getTime() < THREE_YEARS,
  );

  if (hasRecentCurrentNonParlament) {
    for (const row of result) {
      if (
        row.source === "parlament" &&
        !row.end_date &&
        row.start_date &&
        now.getTime() - new Date(row.start_date).getTime() > THREE_YEARS &&
        row.position &&
        !row.position.toLowerCase().startsWith("diputat")
      ) {
        row.position = "Diputat/da al Parlament de Catalunya";
        row.department = null;
      }
    }
  }

  return result;
}

export default function PositionHistory({
  positions,
  totalPublicYears,
  totalPublicYearsPctl,
  accumulatedYears,
  accumulatedYearsPctl,
  fallbackPosition,
  fallbackDepartment,
  fallbackAppointmentDate,
  fallbackCessationDate,
  fallbackSalaryEur,
  fallbackSource,
  peerGroup,
}: Props) {
  const hasPositions = positions.length > 0;

  const dedupedPositions = hasPositions ? deduplicatePositions(positions) : [];

  // If positions exist but none have salary, propagate from fallback
  if (hasPositions && fallbackSalaryEur && fallbackSalaryEur > 0) {
    const anySalary = dedupedPositions.some((p) => p.salary_eur != null && p.salary_eur > 0);
    if (!anySalary && dedupedPositions.length > 0) {
      dedupedPositions[0] = { ...dedupedPositions[0], salary_eur: fallbackSalaryEur };
    }
  }

  // Build fallback row if no positions
  const rows = hasPositions
    ? dedupedPositions
    : fallbackPosition || fallbackAppointmentDate
      ? [
          {
            id: "fallback",
            position: fallbackSource === "parlament" ? "Diputat/da al Parlament de Catalunya" : fallbackPosition,
            department: fallbackDepartment,
            start_date: fallbackAppointmentDate,
            end_date: fallbackCessationDate,
            salary_eur: fallbackSalaryEur,
            source: fallbackSource,
            institution: null,
          },
        ]
      : [];

  return (
    <div className="glass p-6 glass-in" id="carrecs">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-heading">
          Trajectòria de càrrecs
          <span className="text-xs text-foreground-subtle ml-2 font-normal">
            ({rows.length} {rows.length === 1 ? "càrrec" : "càrrecs"})
          </span>
        </h3>
        {accumulatedYears != null && accumulatedYears > 0 ? (
          <span className="text-sm tabular-nums font-medium">
            {accumulatedYears.toFixed(1)} anys en càrrecs
          </span>
        ) : totalPublicYears != null && totalPublicYears > 0 ? (
          <span className="text-sm tabular-nums font-medium">
            {totalPublicYears.toFixed(1)} anys en càrrecs
          </span>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-foreground-subtle py-8 text-center">
          Cap càrrec documentat en fonts oficials
        </p>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-foreground-subtle uppercase tracking-[0.08em] border-b border-foreground/10">
                  <th className="pb-2.5 pr-3 font-medium">Càrrec</th>
                  <th className="pb-2.5 pr-3 font-medium">Inici</th>
                  <th className="pb-2.5 pr-3 font-medium">Fi</th>
                  <th className="pb-2.5 pr-3 font-medium text-right">Durada</th>
                  <th className="pb-2.5 pr-3 font-medium text-right">Retribució</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((pos, idx) => {
                  const duration = formatDuration(pos.start_date, pos.end_date);
                  return (
                  <tr
                    key={pos.id || idx}
                    className="border-b border-foreground/5 last:border-0 hover:bg-foreground/[0.02] transition-colors"
                  >
                    <td className="py-3 pr-3">
                      <span className="font-medium text-foreground">
                        {titleCase(pos.position || peerGroup)}
                      </span>
                      {pos.department && (
                        <span className="block text-foreground-muted truncate max-w-72 mt-0.5">
                          {titleCase(pos.department)}
                        </span>
                      )}
                      <span className="block text-[10px] text-foreground-subtle/60 mt-0.5">
                        {SOURCE_LABELS[pos.source] ?? pos.source}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-foreground-muted tabular-nums whitespace-nowrap">
                      {formatDate(pos.start_date)}
                    </td>
                    <td className="py-3 pr-3 tabular-nums whitespace-nowrap">
                      {pos.end_date ? (
                        <span className="text-foreground-muted">{formatDate(pos.end_date)}</span>
                      ) : (
                        <span className="text-primary/70 font-medium">Actualitat</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right tabular-nums whitespace-nowrap">
                      {duration ? (
                        <span className="font-mono font-medium text-foreground">{duration}</span>
                      ) : (
                        <span className="text-foreground-subtle">—</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right tabular-nums whitespace-nowrap">
                      {pos.salary_eur != null && pos.salary_eur > 0 ? (
                        <span className="group/sal relative">
                          <span className="font-mono">{formatSalary(pos.salary_eur)}</span>
                          {SALARY_CITATIONS[pos.source] && (
                            <>
                              <span className="block text-[8px] text-foreground-subtle/70 font-sans">
                                {SALARY_CITATIONS[pos.source].short}
                              </span>
                              <span className="absolute bottom-full right-0 mb-1 w-52 p-1.5 bg-background/95 backdrop-blur border border-foreground/10 rounded text-[9px] text-foreground-muted leading-tight opacity-0 group-hover/sal:opacity-100 pointer-events-none transition-opacity z-10 text-left font-sans">
                                {SALARY_CITATIONS[pos.source].full}
                              </span>
                            </>
                          )}
                        </span>
                      ) : pos.salary_eur === 0 ? (
                        <span className="text-foreground-muted font-mono">0 EUR</span>
                      ) : (
                        <span className="text-foreground-subtle">—</span>
                      )}
                    </td>
                    {/* Font shown inline under càrrec name */}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile stacked cards */}
          <div className="sm:hidden space-y-3">
            {rows.map((pos, idx) => (
              <div key={pos.id || idx} className="glass-subtle p-3 space-y-1.5">
                <p className="text-xs font-medium">
                  {titleCase(pos.position || peerGroup)}
                </p>
                {pos.department && (
                  <p className="text-[10px] text-foreground-muted truncate">
                    {titleCase(pos.department)}
                  </p>
                )}
                <div className="flex justify-between items-baseline">
                  <span className="text-xs text-foreground-muted tabular-nums">
                    {formatDate(pos.start_date)} — {pos.end_date ? formatDate(pos.end_date) : "Actualitat"}
                  </span>
                  <span className="text-right">
                    {pos.salary_eur != null && pos.salary_eur > 0 ? (
                      <>
                        <span className="text-sm tabular-nums font-medium">{formatSalary(pos.salary_eur)}</span>
                        {SALARY_CITATIONS[pos.source] && (
                          <span className="block text-[8px] text-foreground-subtle/70">
                            {SALARY_CITATIONS[pos.source].short}
                          </span>
                        )}
                      </>
                    ) : null}
                  </span>
                </div>
                <p className="text-[9px] text-foreground-subtle/60">
                  {SOURCE_LABELS[pos.source] ?? pos.source}
                </p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
