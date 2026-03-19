interface Props {
  opacitat: number | null;
  xarxaControl: number | null;
  efecteCarrec: number | null;
  acumulacio: number | null;
  retribucio: number | null;
  scoreTotal: number;
}

function scoreColor(score: number): string {
  if (score >= 75) return "var(--color-score-molt-alt)";
  if (score >= 50) return "var(--color-score-alt)";
  if (score >= 25) return "var(--color-score-moderat)";
  return "var(--color-score-baix)";
}

const COMPONENTS = [
  {
    key: "acumulacio" as const,
    label: "Acumulació Temporal",
    weight: "30%",
    info: "Anys acumulats en càrrecs públics. Percentil respecte tots els càrrecs amb dades. Més anys = percentil més alt.",
  },
  {
    key: "efecteCarrec" as const,
    label: "Efecte Càrrec",
    weight: "25%",
    info: "Creixement patrimonial entre declaracions vs estalvi esperat del sou. Percentil dins del grup de referència (President, Conseller, Diputat, etc.).",
  },
  {
    key: "xarxaControl" as const,
    label: "Xarxa de Control",
    weight: "30%",
    info: "Vincles privats amb empreses que reben fons públics + acumulació de càrrecs institucionals. Vincles retribuïts pesen 100%, no retribuïts 70%.",
  },
  {
    key: "opacitat" as const,
    label: "Opacitat",
    weight: "10%",
    info: "Completesa de la declaració patrimonial respecte la mediana del grup de referència. Si tots els parells tenen el mateix nivell, score 0 (el sistema és el problema, no l'individu).",
  },
  {
    key: "retribucio" as const,
    label: "Retribució Relativa",
    weight: "5%",
    info: "Sou respecte la mediana del grup de referència. Si tots cobren igual (ex: diputats amb sou fix), score 0 per a tots.",
  },
];

export default function ScoreBreakdownPolitician({
  opacitat,
  xarxaControl,
  efecteCarrec,
  acumulacio,
  retribucio,
  scoreTotal,
}: Props) {
  const scores: Record<string, number | null> = {
    acumulacio,
    efecteCarrec,
    xarxaControl,
    opacitat,
    retribucio,
  };

  return (
    <div className="glass p-5 sm:p-6">
      <div className="flex items-baseline justify-between mb-5">
        <h2 className="font-heading text-xl sm:text-2xl font-semibold">
          Desglossament
        </h2>
        <span
          className="font-mono text-2xl font-bold tabular-nums"
          style={{ color: scoreColor(scoreTotal) }}
        >
          {scoreTotal.toFixed(1)}
          <span className="text-xs text-foreground-muted font-normal ml-1">
            /100
          </span>
        </span>
      </div>

      {/* Info box */}
      <div className="bg-foreground/[0.03] rounded-lg p-3 mb-5 text-xs text-foreground-muted leading-relaxed">
        Cada component mesura un patró estadístic comparat amb el grup de
        referència (percentil 0-100). El pes indica la contribució al score
        total. Una puntuació alta en un sol component pot ser circumstancial.
      </div>

      <div className="space-y-4">
        {COMPONENTS.map(({ key, label, weight, info }) => {
          const score = scores[key];
          const hasValue = score != null;

          return (
            <div key={key}>
              {/* Label row */}
              <div className="flex items-baseline justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{label}</span>
                  <span className="text-[10px] text-foreground-subtle">
                    pes {weight}
                  </span>
                </div>
                <span
                  className="font-mono text-sm tabular-nums font-semibold"
                  style={
                    hasValue ? { color: scoreColor(score) } : undefined
                  }
                >
                  {hasValue ? score.toFixed(0) : "—"}
                </span>
              </div>

              {/* Gauge bar */}
              <div className="h-2 rounded-full bg-foreground/5 overflow-hidden">
                {hasValue && (
                  <div
                    className="h-full rounded-full gauge-animate"
                    style={{
                      width: `${score}%`,
                      backgroundColor: scoreColor(score),
                    }}
                  />
                )}
              </div>

              {/* Inline info (tooltip alternative for mobile) */}
              <p className="text-[10px] text-foreground-subtle mt-1 leading-snug">
                {info}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
