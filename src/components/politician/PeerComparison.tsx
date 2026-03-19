interface Bucket {
  min: number;
  max: number;
  count: number;
}

interface Props {
  politicianScore: number;
  peerGroup: string;
  buckets: Bucket[];
  peerCount: number;
  peerMedian: number;
  peerAvg: number;
  peerPercentile: number | null;
}

function scoreColor(score: number): string {
  if (score >= 75) return "var(--color-score-molt-alt)";
  if (score >= 50) return "var(--color-score-alt)";
  if (score >= 25) return "var(--color-score-moderat)";
  return "var(--color-score-baix)";
}

const PEER_GROUP_PLURAL: Record<string, string> = {
  President: "presidents",
  Conseller: "consellers/es",
  "Secretari General": "secretaris/àries generals",
  "Director General": "directors/es generals",
  Diputat: "diputats/des",
  "Regidor/Alcalde": "regidors/es i alcaldes/esses",
  "Altres alts càrrecs": "alts càrrecs",
};

export default function PeerComparison({
  politicianScore,
  peerGroup,
  buckets,
  peerCount,
  peerMedian,
  peerAvg,
  peerPercentile,
}: Props) {
  const maxCount = Math.max(...buckets.map((b) => b.count), 1);
  const pluralGroup = PEER_GROUP_PLURAL[peerGroup] || peerGroup.toLowerCase();

  // SVG dimensions
  const width = 320;
  const height = 120;
  const barWidth = width / buckets.length - 4;
  const padding = 2;

  // Which bucket contains this politician's score
  const politicianBucket = buckets.findIndex(
    (b) => politicianScore >= b.min && politicianScore < b.max
  );
  // If score equals max of last bucket, put in last bucket
  const effectiveBucket = politicianBucket >= 0 ? politicianBucket : buckets.length - 1;

  return (
    <div className="glass p-5 sm:p-6">
      <h2 className="font-heading text-xl sm:text-2xl font-semibold mb-1">
        Comparativa
      </h2>
      <p className="text-xs text-foreground-muted mb-4">
        On se situa respecte els {peerCount} {pluralGroup} amb dades disponibles
      </p>

      {/* Histogram */}
      <svg
        viewBox={`0 0 ${width} ${height + 20}`}
        className="w-full max-w-sm mx-auto"
        aria-label={`Distribució de puntuacions entre ${pluralGroup}`}
      >
        {buckets.map((b, i) => {
          const barHeight = maxCount > 0 ? (b.count / maxCount) * height : 0;
          const x = i * (barWidth + 4) + padding;
          const y = height - barHeight;
          const isHighlighted = i === effectiveBucket;

          return (
            <g key={i}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx={3}
                fill={isHighlighted ? scoreColor(politicianScore) : "rgba(0,0,0,0.06)"}
                opacity={isHighlighted ? 0.8 : 1}
              />
              {isHighlighted && (
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx={3}
                  fill="none"
                  stroke={scoreColor(politicianScore)}
                  strokeWidth={2}
                />
              )}
            </g>
          );
        })}

        {/* Score marker line */}
        {politicianScore != null && buckets.length > 0 && (() => {
          const rangeMin = buckets[0].min;
          const rangeMax = buckets[buckets.length - 1].max;
          const range = rangeMax - rangeMin;
          const xPos = range > 0 ? ((politicianScore - rangeMin) / range) * width : width / 2;
          return (
            <line
              x1={xPos}
              y1={0}
              x2={xPos}
              y2={height}
              stroke={scoreColor(politicianScore)}
              strokeWidth={1.5}
              strokeDasharray="3,3"
              opacity={0.7}
            />
          );
        })()}

        {/* X-axis labels — adaptive to actual range */}
        {buckets.length > 0 && (() => {
          const rangeMin = buckets[0].min;
          const rangeMax = buckets[buckets.length - 1].max;
          const step = Math.max(Math.round((rangeMax - rangeMin) / 4), 1);
          const labels: number[] = [];
          for (let v = rangeMin; v <= rangeMax; v += step) labels.push(v);
          if (labels[labels.length - 1] !== rangeMax) labels.push(rangeMax);
          return labels.map((v) => (
            <text
              key={v}
              x={((v - rangeMin) / (rangeMax - rangeMin)) * width}
              y={height + 14}
              textAnchor="middle"
              fontSize={9}
              fill="var(--color-foreground-subtle)"
              fontFamily="var(--font-mono)"
            >
              {v}
            </text>
          ));
        })()}
      </svg>

      {/* Stats row */}
      <div className="flex flex-wrap gap-3 mt-4 justify-center">
        {peerPercentile != null && (
          <span className="text-xs font-mono bg-foreground/[0.04] rounded-lg px-3 py-1.5">
            <span className="font-semibold" style={{ color: scoreColor(politicianScore) }}>
              Percentil {peerPercentile.toFixed(0)}
            </span>
          </span>
        )}
        <span className="text-xs font-mono bg-foreground/[0.04] rounded-lg px-3 py-1.5 text-foreground-muted">
          Mitjana {peerAvg.toFixed(1)}
        </span>
        <span className="text-xs font-mono bg-foreground/[0.04] rounded-lg px-3 py-1.5 text-foreground-muted">
          Mediana {peerMedian.toFixed(1)}
        </span>
      </div>

      {/* Info box */}
      <div className="bg-foreground/[0.03] rounded-lg p-3 mt-4 text-[10px] text-foreground-subtle leading-relaxed">
        El grup de referència ({pluralGroup}) s&apos;utilitza per comparar entre iguals.
        El percentil indica el % de parells amb puntuació inferior. Un percentil alt no
        implica cap irregularitat — indica que el patró estadístic destaca respecte els parells.
      </div>
    </div>
  );
}
