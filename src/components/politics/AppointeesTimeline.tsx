"use client";

interface YearGovernData {
  year: number;
  govern: string;
  count: number;
}

interface Props {
  data: YearGovernData[];
}

/** Each govern: main color (president's party) + optional accent (coalition partner) */
const GOVERN_STYLE: Record<string, { main: string; accent?: string; label: string }> = {
  "Mas (CiU)":                  { main: "#1a3a6b", label: "Mas (CiU)" },
  "Puigdemont (JxSí)":          { main: "#2a7a7a", accent: "#c49000", label: "Puigdemont (JxSí)" },
  "Torra/Aragonès (JxCat-ERC)": { main: "#2a7a7a", accent: "#c49000", label: "Torra/Aragonès (JxCat-ERC)" },
  "Aragonès (ERC-Junts)":       { main: "#d4960a", accent: "#00a69a", label: "Aragonès (ERC-Junts)" },
  "Illa (PSC-Comuns)":          { main: "#d42020", accent: "#7a2a7a", label: "Illa (PSC-Comuns)" },
};

export function AppointeesTimeline({ data }: Props) {
  const years = [...new Set(data.map((d) => d.year))].sort();
  if (years.length === 0) return null;

  // Merge segments per year — transition years get stacked
  const yearBars = years.map((year) => {
    const segments = data
      .filter((d) => d.year === year)
      .sort((a, b) => b.count - a.count);
    const total = segments.reduce((s, d) => s + d.count, 0);
    return { year, segments, total };
  });

  const maxTotal = Math.max(...yearBars.map((y) => y.total));

  const svgWidth = 700;
  const svgHeight = 280;
  const padL = 45;
  const padR = 10;
  const padT = 28;
  const padB = 35;
  const chartW = svgWidth - padL - padR;
  const chartH = svgHeight - padT - padB;
  const barGap = 10;
  const barWidth = (chartW - barGap * (years.length + 1)) / years.length;

  // Y ticks
  const step = Math.ceil(maxTotal / 4 / 100) * 100 || 50;
  const yTicks: number[] = [];
  for (let t = 0; t <= maxTotal + step; t += step) yTicks.push(t);
  const yMax = yTicks[yTicks.length - 1];

  const governOrder = [
    "Mas (CiU)",
    "Puigdemont (JxSí)",
    "Torra/Aragonès (JxCat-ERC)",
    "Aragonès (ERC-Junts)",
    "Illa (PSC-Comuns)",
  ];
  const activeGoverns = governOrder.filter((g) =>
    data.some((d) => d.govern === g)
  );

  return (
    <div>
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto"
        role="img"
        aria-label="Nomenaments per any i govern"
      >
        <defs>
          {Object.entries(GOVERN_STYLE).map(([govern, style]) => {
            const id = `gov-${govern.replace(/[^a-zA-Z0-9]/g, "")}`;
            return (
              <linearGradient key={id} id={id} x1="0" y1="1" x2="0" y2="0">
                <stop offset="0%" stopColor={style.main} stopOpacity="0.55" />
                <stop offset="100%" stopColor={style.main} stopOpacity="0.95" />
              </linearGradient>
            );
          })}
        </defs>

        {/* Y-axis */}
        {yTicks.map((tick) => {
          const y = padT + chartH - (tick / yMax) * chartH;
          return (
            <g key={tick}>
              <line
                x1={padL} y1={y} x2={svgWidth - padR} y2={y}
                stroke="rgba(0,0,0,0.06)" strokeDasharray="4,4"
              />
              <text
                x={padL - 6} y={y + 4} textAnchor="end"
                className="fill-foreground-subtle"
                style={{ fontSize: "10px", fontFamily: "var(--font-mono, monospace)" }}
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {yearBars.map((yb, i) => {
          const x = padL + barGap + i * (barWidth + barGap);
          const yBase = padT + chartH;
          let yOffset = 0;

          return (
            <g key={yb.year}>
              {yb.segments.map((seg) => {
                const style = GOVERN_STYLE[seg.govern] || { main: "#9CA3AF", label: seg.govern };
                const gradId = `gov-${seg.govern.replace(/[^a-zA-Z0-9]/g, "")}`;
                const segH = yMax > 0 ? (seg.count / yMax) * chartH : 0;
                const segY = yBase - yOffset - segH;
                yOffset += segH;

                return (
                  <g key={seg.govern}>
                    {/* Main bar */}
                    <rect
                      x={x} y={segY} width={barWidth}
                      height={Math.max(segH, 2)}
                      fill={`url(#${gradId})`}
                      rx={2}
                    >
                      <title>{`${yb.year} · ${seg.govern}: ${seg.count} càrrecs`}</title>
                    </rect>
                    {/* Coalition accent stripe on right edge */}
                    {style.accent && (
                      <rect
                        x={x + barWidth - 4} y={segY}
                        width={4} height={Math.max(segH, 2)}
                        fill={style.accent} opacity="0.9"
                        rx={1}
                      />
                    )}
                  </g>
                );
              })}

              {/* Total label */}
              <text
                x={x + barWidth / 2}
                y={yBase - (yb.total / yMax) * chartH - 6}
                textAnchor="middle" className="fill-foreground-muted"
                style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)", fontWeight: 600 }}
              >
                {yb.total}
              </text>
              {/* Year label */}
              <text
                x={x + barWidth / 2} y={padT + chartH + 18}
                textAnchor="middle" className="fill-foreground-subtle"
                style={{ fontSize: "12px" }}
              >
                {yb.year}
              </text>
            </g>
          );
        })}

        <line
          x1={padL} y1={padT + chartH}
          x2={svgWidth - padR} y2={padT + chartH}
          stroke="rgba(0,0,0,0.1)"
        />
      </svg>

      {/* Legend */}
      <div className="flex flex-wrap gap-x-5 gap-y-2 mt-4 justify-center">
        {activeGoverns.map((govern) => {
          const style = GOVERN_STYLE[govern] || { main: "#9CA3AF", label: govern };
          return (
            <div key={govern} className="flex items-center gap-2">
              <span className="w-5 h-3.5 rounded-sm flex-shrink-0 flex overflow-hidden">
                <span
                  className="h-full"
                  style={{ backgroundColor: style.main, opacity: 0.8, width: style.accent ? "75%" : "100%" }}
                />
                {style.accent && (
                  <span
                    className="h-full"
                    style={{ backgroundColor: style.accent, opacity: 0.85, width: "25%" }}
                  />
                )}
              </span>
              <span className="text-xs text-foreground-muted">{style.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
