import { Tooltip } from "@/components/ui/Tooltip";

interface Props {
  name: string;
  party: string | null;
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
}

function getScoreColor(score: number) {
  if (score > 75) return "text-score-molt-alt border-score-molt-alt";
  if (score > 50) return "text-score-alt border-score-alt";
  if (score > 25) return "text-score-moderat border-score-moderat";
  return "text-score-baix border-score-baix";
}

function getScoreLabel(score: number) {
  if (score > 75) return "Molt alt";
  if (score > 50) return "Alt";
  if (score > 25) return "Moderat";
  return "Baix";
}

function getScoreStrokeColor(score: number) {
  if (score > 75) return "#E8342E";
  if (score > 50) return "#E05A00";
  if (score > 25) return "#D9A825";
  return "#2D9B52";
}

function getBarColor(value: number) {
  if (value > 75) return "#E8342E";
  if (value > 50) return "#E05A00";
  if (value > 25) return "#D9A825";
  return "#2D9B52";
}

function formatPosition(source: string, position: string | null, peerGroup: string): string {
  if (source === "parlament") return "Diputat/da al Parlament de Catalunya";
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
    description: "Variació patrimonial entre legislatures vs estalvi esperat del sou.",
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
  {
    key: "retribucio",
    label: "Retribució",
    description: "Sou respecte la mediana del grup de referència (entre iguals).",
    propKey: "scoreRetribucio",
  },
];

export default function HeroPolitician(props: Props) {
  const {
    name, party, peerGroup, position, department,
    appointmentDate, cessationDate, scoreTotal,
    scoreOpacitat, scoreXarxaControl, scoreEfecteCarrec,
    scoreAcumulacio, scoreRetribucio,
    isHighlighted, yearsInOffice, salaryEur, scoreComponents,
    source, conflictCount, declarationCount,
  } = props;

  const score = scoreTotal ?? 0;
  const strokeColor = getScoreStrokeColor(score);
  const scoreClasses = getScoreColor(score);
  const positionText = formatPosition(source, position, peerGroup);
  const startDate = formatDate(appointmentDate);
  const endDate = formatDate(cessationDate);
  const isCurrent = !cessationDate;

  // SVG donut gauge
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress = (Math.min(score, 100) / 100) * circumference;

  const scores: Record<string, number | null> = {
    scoreAcumulacio, scoreEfecteCarrec, scoreXarxaControl,
    scoreOpacitat, scoreRetribucio,
  };

  return (
    <div className="glass p-4 sm:p-6 md:p-8 glass-in overflow-hidden max-w-full">
      <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-stretch md:items-start w-full">
        {/* Score gauge — left */}
        {score > 0 && (
          <div className="flex-shrink-0 self-center md:self-start">
            <div className="relative w-28 h-28">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50" cy="50" r={radius}
                  fill="none"
                  stroke="rgba(0,0,0,0.05)"
                  strokeWidth="6"
                />
                <circle
                  cx="50" cy="50" r={radius}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference - progress}
                  className="transition-all duration-1000 ease-out"
                  style={{ filter: `drop-shadow(0 0 4px ${strokeColor}40)` }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className={`text-2xl font-heading tabular-nums font-semibold ${scoreClasses.split(" ")[0]}`}>
                  {score.toFixed(1)}
                </span>
                <span className="text-xs uppercase tracking-[0.1em] text-foreground-subtle">
                  {getScoreLabel(score)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Politician info — center */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span className="text-xs uppercase tracking-[0.2em] text-foreground-subtle">
              Fitxa pública
            </span>
            {isHighlighted && (
              <span className="text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                Destacat
              </span>
            )}
          </div>
          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-heading leading-tight break-words">
            {name}
          </h1>
          <p className="text-foreground-muted text-xs mt-2">
            {party && party !== "NA" && <span>{party}</span>}
            {party && party !== "NA" && <span> · </span>}
            {peerGroup}
            {department && <span> · {department}</span>}
          </p>
          {(startDate || endDate) && (
            <p className="text-foreground-subtle text-[10px] mt-1">
              {isCurrent && startDate && `En el càrrec des de ${startDate}`}
              {!isCurrent && startDate && endDate && `${startDate} — ${endDate}`}
            </p>
          )}
        </div>

        {/* Score breakdown — right column on desktop */}
        {score > 0 && (
          <div className="w-full md:w-64 lg:w-72 border-t md:border-t-0 md:border-l border-white/30 pt-4 md:pt-0 md:pl-6 mt-2 md:mt-0 overflow-hidden">
            <div className="space-y-2">
              {SCORE_METRICS.map(({ key, label, description, propKey }) => {
                const value = scores[propKey];
                const hasValue = value != null;
                const displayValue = hasValue ? value : 0;

                return (
                  <div key={key}>
                    <div className="flex justify-between text-xs mb-0.5">
                      <Tooltip label={label} description={description} />
                      <span className="tabular-nums">
                        {hasValue ? displayValue.toFixed(1) : "—"}
                      </span>
                    </div>
                    <div className="h-2 bg-black/5 rounded-full overflow-hidden gauge-bar">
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
            </div>
            <div className="mt-3 pt-3 border-t border-white/20">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle mr-1">Dades</span>
                {Array.from({ length: 5 }, (_, i) => {
                  const componentValues = [scoreAcumulacio, scoreEfecteCarrec, scoreXarxaControl, scoreOpacitat, scoreRetribucio];
                  const hasDatum = componentValues[i] != null;
                  return (
                    <span
                      key={i}
                      className={`w-2 h-2 rounded-full ${hasDatum ? "bg-primary" : "bg-foreground-subtle/20"}`}
                    />
                  );
                })}
                <span className="text-[10px] text-foreground-subtle ml-1">{scoreComponents}/5</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 mt-6 pt-6 border-t border-white/30">
        <div className="glass-subtle p-2 sm:p-3 text-center overflow-hidden">
          <p className="text-base sm:text-lg tabular-nums font-heading truncate">
            {positionText}
          </p>
          <p className="text-[10px] sm:text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
            Càrrec
          </p>
        </div>
        <div className="glass-subtle p-2 sm:p-3 text-center overflow-hidden">
          <p className="text-base sm:text-lg tabular-nums font-heading truncate">
            {yearsInOffice != null ? `${yearsInOffice.toFixed(1)} anys` : "—"}
          </p>
          <p className="text-[10px] sm:text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
            Temps en càrrec
          </p>
        </div>
        <div className="glass-subtle p-2 sm:p-3 text-center overflow-hidden">
          <p className="text-base sm:text-lg tabular-nums font-heading truncate">
            {salaryEur ? `${(salaryEur / 1000).toFixed(0)}K EUR` : "—"}
          </p>
          <p className="text-[10px] sm:text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
            Retribució
          </p>
        </div>
        <div className="glass-subtle p-2 sm:p-3 text-center overflow-hidden">
          <p className="text-base sm:text-lg tabular-nums font-heading truncate">
            {declarationCount}
          </p>
          <p className="text-[10px] sm:text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
            Declaracions
          </p>
        </div>
        <div className="glass-subtle p-2 sm:p-3 text-center overflow-hidden">
          <p className="text-base sm:text-lg tabular-nums font-heading truncate">
            {conflictCount}
          </p>
          <p className="text-[10px] sm:text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5 truncate">
            Vincles BORME
          </p>
        </div>
      </div>

      {/* Watermark for screenshots */}
      <div className="text-right mt-2">
        <span className="text-[10px] uppercase tracking-[0.2em] text-foreground-subtle/50">
          mamellometre.cat
        </span>
      </div>
    </div>
  );
}
