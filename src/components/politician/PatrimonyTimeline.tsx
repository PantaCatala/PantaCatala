interface Declaration {
  legislature: number;
  declaration_date: string | null;
  real_estate_total: number;
  financial_assets_total: number;
  debts_total: number;
  total_assets: number;
  total_patrimony_net: number;
}

interface EfecteCarrec {
  earliest_net: number;
  latest_net: number;
  change_eur: number;
  change_pct: number | null;
  efecte_ratio: number | null;
}

interface Props {
  declarations: Declaration[];
  efecte: EfecteCarrec | null;
}

function formatEUR(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M EUR`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(0)}K EUR`;
  return `${n.toFixed(0)} EUR`;
}

function scoreColor(score: number): string {
  if (score >= 75) return "var(--color-score-molt-alt)";
  if (score >= 50) return "var(--color-score-alt)";
  if (score >= 25) return "var(--color-score-moderat)";
  return "var(--color-score-baix)";
}

const LEG_NAMES: Record<number, string> = {
  6: "VI", 7: "VII", 8: "VIII", 9: "IX", 10: "X",
  11: "XI", 12: "XII", 13: "XIII", 14: "XIV", 15: "XV",
};

export default function PatrimonyTimeline({ declarations, efecte }: Props) {
  if (declarations.length < 2) return null;

  // Chart dimensions
  const width = 320;
  const height = 180;
  const marginTop = 10;
  const marginBottom = 30;
  const marginLeft = 50;
  const marginRight = 10;
  const chartW = width - marginLeft - marginRight;
  const chartH = height - marginTop - marginBottom;

  // Data
  const nets = declarations.map((d) => d.total_patrimony_net);
  const assets = declarations.map((d) => d.total_assets);
  const debts = declarations.map((d) => d.debts_total);

  const maxVal = Math.max(...assets, ...nets, 1);
  const minVal = Math.min(...nets.map((n) => -Math.abs(0)), 0); // Always include 0
  const range = maxVal - minVal || 1;

  const barGroupWidth = chartW / declarations.length;
  const barWidth = Math.min(barGroupWidth * 0.6, 40);

  function yScale(v: number): number {
    return marginTop + chartH - ((v - minVal) / range) * chartH;
  }

  const zeroY = yScale(0);

  // Y-axis ticks
  const ticks: number[] = [];
  const step = Math.pow(10, Math.floor(Math.log10(maxVal / 3)));
  for (let t = 0; t <= maxVal; t += step) ticks.push(t);

  return (
    <div className="glass p-5 sm:p-6">
      <h2 className="font-heading text-xl sm:text-2xl font-semibold mb-1">
        Evolució patrimonial
      </h2>
      <p className="text-xs text-foreground-muted mb-4">
        Patrimoni net declarat per legislatura. Font: Parlament de Catalunya.
      </p>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-sm mx-auto"
        aria-label="Evolució patrimonial per legislatura"
      >
        {/* Y-axis ticks */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={marginLeft}
              y1={yScale(t)}
              x2={width - marginRight}
              y2={yScale(t)}
              stroke="rgba(0,0,0,0.05)"
              strokeWidth={0.5}
            />
            <text
              x={marginLeft - 4}
              y={yScale(t)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize={8}
              fill="var(--color-foreground-subtle)"
              fontFamily="var(--font-mono)"
            >
              {formatEUR(t)}
            </text>
          </g>
        ))}

        {/* Zero line */}
        <line
          x1={marginLeft}
          y1={zeroY}
          x2={width - marginRight}
          y2={zeroY}
          stroke="rgba(0,0,0,0.1)"
          strokeWidth={0.5}
        />

        {/* Bars + net line */}
        {declarations.map((d, i) => {
          const cx = marginLeft + i * barGroupWidth + barGroupWidth / 2;
          const assetH = (d.total_assets / range) * chartH;
          const debtH = (d.debts_total / range) * chartH;

          return (
            <g key={i}>
              {/* Assets bar */}
              <rect
                x={cx - barWidth / 2}
                y={zeroY - assetH}
                width={barWidth}
                height={assetH}
                rx={3}
                fill="#4A90D9"
                opacity={0.6}
              />
              {/* Debts bar (below zero) */}
              {d.debts_total > 0 && (
                <rect
                  x={cx - barWidth / 2}
                  y={zeroY}
                  width={barWidth}
                  height={debtH}
                  rx={3}
                  fill="#D97A7A"
                  opacity={0.5}
                />
              )}
              {/* X-axis label */}
              <text
                x={cx}
                y={height - 6}
                textAnchor="middle"
                fontSize={9}
                fill="var(--color-foreground-muted)"
                fontFamily="var(--font-mono)"
              >
                {LEG_NAMES[d.legislature] || d.legislature}
              </text>
            </g>
          );
        })}

        {/* Net patrimony line */}
        <polyline
          fill="none"
          stroke="var(--color-foreground)"
          strokeWidth={1.5}
          strokeLinejoin="round"
          points={declarations
            .map((d, i) => {
              const cx = marginLeft + i * barGroupWidth + barGroupWidth / 2;
              return `${cx},${yScale(d.total_patrimony_net)}`;
            })
            .join(" ")}
        />
        {/* Dots on the line */}
        {declarations.map((d, i) => {
          const cx = marginLeft + i * barGroupWidth + barGroupWidth / 2;
          return (
            <circle
              key={i}
              cx={cx}
              cy={yScale(d.total_patrimony_net)}
              r={3}
              fill="var(--color-foreground)"
            />
          );
        })}
      </svg>

      {/* Legend */}
      <div className="flex justify-center gap-4 mt-2 text-[10px] text-foreground-muted">
        <span className="flex items-center gap-1">
          <span className="w-3 h-2 rounded-sm bg-[#4A90D9]/60 inline-block" />
          Actius
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-2 rounded-sm bg-[#D97A7A]/50 inline-block" />
          Deutes
        </span>
        <span className="flex items-center gap-1">
          <span className="w-3 h-1 bg-foreground inline-block" />
          Net
        </span>
      </div>

      {/* Efecte càrrec summary */}
      {efecte && (
        <div className="mt-4 pt-4 border-t border-foreground/5">
          <div className="flex items-baseline gap-3 flex-wrap">
            <span className="text-sm text-foreground-muted">
              Variació patrimonial:
            </span>
            <span
              className="font-mono text-lg font-bold tabular-nums"
              style={{
                color:
                  efecte.change_eur <= 0
                    ? "var(--color-score-baix)"
                    : efecte.efecte_ratio != null
                      ? scoreColor(
                          efecte.efecte_ratio < 1
                            ? 0
                            : efecte.efecte_ratio < 2
                              ? 20
                              : efecte.efecte_ratio < 5
                                ? 50
                                : 80
                        )
                      : undefined,
              }}
            >
              {efecte.change_eur >= 0 ? "+" : ""}
              {formatEUR(efecte.change_eur)}
            </span>
            {efecte.change_pct != null && (
              <span className="text-xs text-foreground-subtle font-mono">
                ({efecte.change_pct >= 0 ? "+" : ""}
                {efecte.change_pct.toFixed(1)}%)
              </span>
            )}
          </div>
          {efecte.efecte_ratio != null && (
            <p className="text-[10px] text-foreground-subtle mt-1">
              Ratio efecte càrrec: {efecte.efecte_ratio.toFixed(2)} (variació
              patrimonial / estalvi esperat del sou)
            </p>
          )}
        </div>
      )}

      {/* Info box */}
      <div className="bg-foreground/[0.03] rounded-lg p-3 mt-4 text-[10px] text-foreground-subtle leading-relaxed">
        Dades de les declaracions de béns publicades pel Parlament de Catalunya.
        Els actius inclouen immobles (valor cadastral) i capital mobiliari. Els deutes
        inclouen préstecs hipotecaris i altres crèdits. El valor net = actius − deutes.
      </div>
    </div>
  );
}
