import { Tooltip } from "@/components/ui/Tooltip";

interface PartyHistoryEntry {
  party: string;
  source: string;
}

interface Props {
  name: string;
  party: string | null;
  partyHistory: PartyHistoryEntry[] | null;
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
}

/**
 * Build a party label from party_history: "CiU > JxCat" for multi-party politicians.
 * Deduplicates and orders by source priority.
 */
function formatPartyHistory(party: string | null, history: PartyHistoryEntry[] | null): string | null {
  if (!history || history.length <= 1) {
    return party && party !== "NA" ? party : null;
  }
  // Deduplicate party names while preserving order
  const SOURCE_ORDER: Record<string, number> = {
    wikipedia: 1, // oldest affiliations
    parlament: 2,
    "3cat": 3,
    gobierto: 4,
    activitats: 5,
    retribucions: 6, // most recent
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
  return unique.join(" \u203A "); // › separator for party progression
}

function getScoreColor(score: number) {
  if (score >= 80) return "text-score-molt-alt border-score-molt-alt";
  if (score >= 60) return "text-score-alt border-score-alt";
  if (score >= 40) return "text-score-moderat border-score-moderat";
  if (score >= 20) return "text-score-baix border-score-baix";
  return "text-score-baix border-score-baix";
}

function getScoreLabel(score: number) {
  if (score >= 80) return "Molt alt";
  if (score >= 60) return "Alt";
  if (score >= 40) return "Moderat";
  if (score >= 20) return "Mig-baix";
  return "Baix";
}

function getScoreStrokeColor(score: number) {
  if (score >= 80) return "#E8342E";
  if (score >= 60) return "#E05A00";
  if (score >= 40) return "#D9A825";
  if (score >= 20) return "#6B8E5A";
  return "#2D9B52";
}

function getBarColor(value: number) {
  if (value >= 80) return "#E8342E";
  if (value >= 60) return "#E05A00";
  if (value >= 40) return "#D9A825";
  if (value >= 20) return "#6B8E5A";
  return "#2D9B52";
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

const SCORE_METRICS: { key: string; label: string; description: string; propKey: string }[] = [
  {
    key: "acumulacio",
    label: "Acumulació",
    description: "Anys en càrrecs públics. Percentil respecte tots els càrrecs amb dades.",
    propKey: "scoreAcumulacio",
  },
  {
    key: "efecte_carrec",
    label: "Efecte Càrrec",
    description: "Salt de percentil patrimonial entre primera i última legislatura declarada.",
    propKey: "scoreEfecteCarrec",
  },
  {
    key: "xarxa_control",
    label: "Xarxa de Control",
    description: "Vincles privats amb entitats receptores de fons públics + acumulació institucional.",
    propKey: "scoreXarxaControl",
  },
  {
    key: "opacitat",
    label: "Opacitat",
    description: "Completesa de la declaració patrimonial respecte el grup de referència.",
    propKey: "scoreOpacitat",
  },
];

export default function HeroPolitician(props: Props) {
  const {
    name, party, partyHistory, peerGroup, position,
    appointmentDate, cessationDate, scoreTotal,
    scoreOpacitat, scoreXarxaControl, scoreEfecteCarrec,
    scoreAcumulacio, scoreRetribucio,
    isHighlighted, yearsInOffice, salaryEur, scoreComponents,
    source, narrative,
  } = props;

  const partyLabel = formatPartyHistory(party, partyHistory);

  const score = scoreTotal ?? 0;
  const strokeColor = getScoreStrokeColor(score);
  const scoreClasses = getScoreColor(score);
  const positionText = formatPosition(source, position, peerGroup);
  const startDate = formatDate(appointmentDate);
  const endDate = formatDate(cessationDate);
  const isCurrent = !cessationDate;

  // SVG donut gauge — BIGGER
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress = (Math.min(score, 100) / 100) * circumference;

  const scores: Record<string, number | null> = {
    scoreAcumulacio, scoreEfecteCarrec, scoreXarxaControl,
    scoreOpacitat, scoreRetribucio,
  };

  return (
    <div className="glass p-5 sm:p-6 md:p-8 glass-in max-w-full">
      {/* Top row: Score donut + Name + Metadata */}
      <div className="flex flex-col sm:flex-row gap-5 sm:gap-6 items-center sm:items-start">
        {/* Score gauge — BIGGER (w-36) */}
        {score > 0 && (
          <div className="flex-shrink-0">
            <div className="relative w-36 h-36">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50" cy="50" r={radius}
                  fill="none"
                  stroke="rgba(0,0,0,0.05)"
                  strokeWidth="5"
                />
                <circle
                  cx="50" cy="50" r={radius}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference - progress}
                  className="transition-all duration-1000 ease-out"
                  style={{ filter: `drop-shadow(0 0 6px ${strokeColor}40)` }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-4xl font-heading tabular-nums font-bold ${scoreClasses.split(" ")[0]}`}>
                  {score.toFixed(1)}
                </span>
                <span className="text-xs uppercase tracking-[0.1em] text-foreground-subtle mt-0.5">
                  {getScoreLabel(score)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Name + metadata */}
        <div className="flex-1 min-w-0 text-center sm:text-left">
          <div className="flex items-center gap-2 mb-1 flex-wrap justify-center sm:justify-start">
            <span className="text-xs uppercase tracking-[0.2em] text-foreground-subtle">
              Fitxa pública
            </span>
            {isHighlighted && (
              <span className="text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                Destacat
              </span>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-heading leading-tight break-words">
            {name}
          </h1>
          <p className="text-foreground-muted text-sm mt-2">
            {partyLabel && <span>{partyLabel}</span>}
            {partyLabel && <span> · </span>}
            {positionText}
          </p>
          {(startDate || endDate) && (
            <p className="text-foreground-subtle text-xs mt-1">
              {isCurrent && startDate && `En el càrrec des de ${startDate}`}
              {!isCurrent && startDate && endDate && `${startDate} — ${endDate}`}
            </p>
          )}

          {/* THE NARRATIVE LINE — viral element */}
          {narrative && (
            <p className="text-sm font-medium mt-3 leading-snug text-foreground">
              {narrative}
            </p>
          )}
        </div>
      </div>

      {/* Score breakdown bars — BIGGER */}
      {score > 0 && (
        <div className="mt-6 pt-5 border-t border-white/30">
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3">
            {SCORE_METRICS.map(({ key, label, description, propKey }) => {
              const value = scores[propKey];
              const hasValue = value != null;
              const displayValue = hasValue ? value : 0;

              return (
                <div key={key}>
                  <div className="flex justify-between text-sm mb-1">
                    <Tooltip label={label} description={description} />
                    <span className="tabular-nums font-medium">
                      {hasValue ? displayValue.toFixed(1) : "—"}
                    </span>
                  </div>
                  <div className="h-3 bg-black/5 rounded-full overflow-hidden gauge-bar">
                    {hasValue && (
                      <div
                        className="h-full rounded-full gauge-animate"
                        style={{
                          width: `${Math.min(displayValue, 100)}%`,
                          backgroundColor: getBarColor(displayValue),
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {/* Data completeness indicator */}
            <div className="flex items-center gap-2 self-end">
              <span className="text-xs uppercase tracking-[0.1em] text-foreground-subtle">Dades</span>
              <div className="flex items-center gap-1">
                {Array.from({ length: 4 }, (_, i) => {
                  const componentValues = [scoreAcumulacio, scoreEfecteCarrec, scoreXarxaControl, scoreOpacitat];
                  const hasDatum = componentValues[i] != null;
                  return (
                    <span
                      key={i}
                      className={`w-2.5 h-2.5 rounded-full ${hasDatum ? "bg-primary" : "bg-foreground-subtle/20"}`}
                    />
                  );
                })}
              </div>
              <span className="text-xs text-foreground-subtle">{scoreComponents}/4</span>
            </div>
          </div>
        </div>
      )}

      {/* Stats row — 3 KEY numbers, BIGGER */}
      <div className="grid grid-cols-3 gap-3 mt-5 pt-5 border-t border-white/30">
        <div className="glass-subtle p-3 text-center overflow-hidden">
          <p className="text-xl sm:text-2xl tabular-nums font-heading truncate">
            {yearsInOffice != null ? `${yearsInOffice.toFixed(1)}` : "—"}
          </p>
          <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
            Anys en càrrec
          </p>
        </div>
        <div className="glass-subtle p-3 text-center overflow-hidden">
          <p className="text-xl sm:text-2xl tabular-nums font-heading truncate">
            {salaryEur ? `${(salaryEur / 1000).toFixed(0)}K` : "—"}
          </p>
          <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
            Retribució (EUR)
          </p>
        </div>
        <div className="glass-subtle p-3 text-center overflow-hidden">
          <p className="text-sm sm:text-base tabular-nums font-heading truncate" title={positionText}>
            {positionText}
          </p>
          <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
            Càrrec
          </p>
        </div>
      </div>

      {/* Watermark for screenshots */}
      <div className="text-right mt-3">
        <span className="text-xs tracking-[0.15em] text-foreground-subtle/60">
          menjometre.cat
        </span>
      </div>
    </div>
  );
}
