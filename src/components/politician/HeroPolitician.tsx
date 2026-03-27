import { scoreHexColor, formatCostTotal } from "@/lib/political/score-display";

const SALARY_SOURCE_LABELS: Record<string, string> = {
  retribucions: "Transparència CAT",
  directius_publics: "Transparència CAT",
  parlament: "Parlament CAT",
  congreso: "congreso.es",
  senado: "senado.es",
  expresidents: "Transparència CAT",
};

/** Convert ALL CAPS names to Title Case, preserving Catalan particles */
function displayName(name: string): string {
  if (name !== name.toUpperCase() || name.length <= 3) return name;
  return name
    .toLowerCase()
    .replace(/(^|\s|'|-)\p{L}/gu, (c) => c.toUpperCase())
    .replace(/\b(De|Del|Dels|La|Les|El|Els|D|L|I)\b/g, (m) => m.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase());
}

interface PartyHistoryEntry {
  party: string;
  source: string;
}

interface Props {
  name: string;
  party: string | null;
  partyHistory: PartyHistoryEntry[] | null;
  partyLogoSrc: string | null;
  peerGroup: string;
  position: string | null;
  department: string | null;
  appointmentDate: string | null;
  cessationDate: string | null;
  scoreTotal: number | null;
  scoreOpacitat: number | null;
  scoreXarxaControl: number | null;
  scoreEfecteCarrec: number | null;
  scoreAcumulacio: number | null;
  scoreRetribucio: number | null;
  isHighlighted: boolean;
  yearsInOffice: number | null;
  salaryEur: number | null;
  scoreComponents: number;
  source: string;
  conflictCount: number;
  declarationCount: number;
  narrative: string;
  accumulatedYears?: number | null;
  pctlRank?: number | null;
  bormeCompanyCount?: number;
}

function formatPartyHistory(party: string | null, history: PartyHistoryEntry[] | null): string | null {
  if (!history || history.length <= 1) {
    return party && party !== "NA" ? party : null;
  }
  const SOURCE_ORDER: Record<string, number> = {
    wikipedia: 1, parlament: 2, "3cat": 3, gobierto: 4, activitats: 5, retribucions: 6,
  };
  const sorted = [...history]
    .filter((h) => h.party && h.party !== "NA")
    .sort((a, b) => (SOURCE_ORDER[a.source] ?? 99) - (SOURCE_ORDER[b.source] ?? 99));
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const h of sorted) {
    if (!seen.has(h.party)) {
      seen.add(h.party);
      unique.push(h.party);
    }
  }
  if (unique.length === 0) return party && party !== "NA" ? party : null;
  if (unique.length === 1) return unique[0];
  return unique.join(" \u203A ");
}

function formatPosition(source: string, position: string | null, peerGroup: string): string {
  if (source === "parlament") return "Diputat/da";
  if (position) return position;
  return peerGroup;
}

function formatDate(d: string | null): string | null {
  if (!d) return null;
  try {
    return new Date(d).toLocaleDateString("ca-ES", { month: "short", year: "numeric" });
  } catch {
    return d;
  }
}

export default function HeroPolitician(props: Props) {
  const {
    name, party, partyHistory, partyLogoSrc, peerGroup, position,
    appointmentDate, cessationDate, yearsInOffice, salaryEur,
    source, conflictCount, bormeCompanyCount,
    accumulatedYears, pctlRank,
  } = props;

  const partyLabel = formatPartyHistory(party, partyHistory);
  const positionText = formatPosition(source, position, peerGroup);
  const startDate = formatDate(appointmentDate);
  const endDate = formatDate(cessationDate);
  const isCurrent = !cessationDate;

  // Dominant number: accumulated years (fallback to yearsInOffice)
  const years = accumulatedYears ?? yearsInOffice;
  const percentile = pctlRank;
  const bormeCount = bormeCompanyCount ?? conflictCount;

  return (
    <div className="rounded-2xl overflow-hidden" style={{ backgroundColor: "#0C0F14" }}>
      {/* Brand header */}
      <div className="flex items-center justify-between px-5 pt-4 pb-2">
        <div className="flex items-center gap-1.5">
          <span
            className="inline-flex items-center justify-center w-5 h-5 rounded-sm text-white font-serif text-xs font-bold"
            style={{ backgroundColor: "#E8342E" }}
          >
            M
          </span>
          <span className="text-[10px] uppercase tracking-[0.12em] font-semibold" style={{ color: "#E8342E" }}>
            Menjometre
          </span>
        </div>
        <span className="text-[10px] tracking-[0.1em]" style={{ color: "#5A5A63" }}>
          menjometre.cat
        </span>
      </div>

      {/* Gradient accent line */}
      <div className="h-[2px]" style={{ background: "linear-gradient(90deg, #E8342E 0%, #E8342E40 50%, transparent 100%)" }} />

      {/* Main content */}
      <div className="px-5 pt-5 pb-4">
        {/* DOMINANT: Years number */}
        {years != null && years > 0 ? (
          <div className="text-center mb-4">
            <p className="text-7xl sm:text-8xl font-heading font-bold tabular-nums text-white leading-none">
              {years.toFixed(1)}
            </p>
            <p className="text-xs uppercase tracking-[0.15em] mt-1.5" style={{ color: "#7A7A85" }}>
              Anys-Càrrec
            </p>
            <p className="text-[10px] mt-1" style={{ color: "#5A5A65" }}>
              Temps acumulat en càrrecs públics retribuïts
            </p>
            {percentile != null && percentile > 0 && (
              <p className="text-sm font-medium mt-1" style={{ color: "#E8342E" }}>
                Més que el {percentile}% dels càrrecs
              </p>
            )}
          </div>
        ) : salaryEur ? (
          /* Fallback: salary as dominant if no years */
          <div className="text-center mb-4">
            <p className="text-6xl sm:text-7xl font-heading font-bold tabular-nums text-white leading-none">
              {formatCostTotal(salaryEur)}
            </p>
            <p className="text-xs uppercase tracking-[0.15em] mt-1.5" style={{ color: "#7A7A85" }}>
              Cost total anual
            </p>
          </div>
        ) : null}

        {/* Name + party + position */}
        <div className="text-center sm:text-left">
          <h1 className="text-2xl sm:text-3xl font-heading text-white leading-tight break-words">
            {displayName(name)}
          </h1>
          <p className="text-sm mt-1.5 flex items-center gap-1.5 justify-center sm:justify-start" style={{ color: "#A0A0AA" }}>
            {partyLogoSrc && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={partyLogoSrc}
                alt=""
                className="h-5 w-5 object-contain rounded-sm flex-shrink-0"
              />
            )}
            {partyLabel && <span>{partyLabel}</span>}
            {partyLabel && <span className="mx-0.5">·</span>}
            <span>{positionText}</span>
          </p>
          {(startDate || endDate) && (
            <p className="text-xs mt-1" style={{ color: "#6B6B73" }}>
              {isCurrent && startDate && `En el càrrec des de ${startDate}`}
              {!isCurrent && startDate && endDate && `${startDate} — ${endDate}`}
              {!isCurrent && !endDate && startDate && `Des de ${startDate} (cessat)`}
            </p>
          )}
        </div>

        {/* Secondary stats: salary + BORME ties */}
        {(salaryEur || bormeCount > 0) && (
          <div className="flex gap-3 mt-5">
            {salaryEur && years != null && (
              <div className="flex-1 rounded-lg p-3 text-center" style={{ backgroundColor: "#1A1D24" }}>
                <p className="text-2xl font-heading tabular-nums text-white">
                  {(salaryEur / 1000).toFixed(0)}K €
                </p>
                <p className="text-[10px] uppercase tracking-[0.1em] mt-0.5" style={{ color: "#7A7A85" }}>
                  Cost anual
                </p>
                {SALARY_SOURCE_LABELS[source] && (
                  <p className="text-[8px] mt-0.5" style={{ color: "#4A4A53" }}>
                    Font: {SALARY_SOURCE_LABELS[source]}
                  </p>
                )}
              </div>
            )}
            {bormeCount > 0 && (
              <div className="flex-1 rounded-lg p-3 text-center" style={{ backgroundColor: "#1A1D24" }}>
                <p className="text-2xl font-heading tabular-nums text-white">
                  {bormeCount}
                </p>
                <p className="text-[10px] uppercase tracking-[0.1em] mt-0.5" style={{ color: "#7A7A85" }}>
                  Empreses vinculades
                </p>
                <p className="text-[8px] mt-0.5" style={{ color: "#4A4A53" }}>
                  Font: Registre Mercantil
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer: sources */}
      <div className="flex items-center justify-between px-5 pb-4">
        <span className="text-[10px]" style={{ color: "#5A5A63" }}>
          Fonts: Parlament · Transparència · DOGC
        </span>
        <span className="text-[10px] tracking-[0.12em]" style={{ color: "#3A3A43" }}>
          menjometre.cat
        </span>
      </div>
    </div>
  );
}
