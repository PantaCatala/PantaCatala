/**
 * Inline sparkline — pure SVG, server-compatible (zero JS hydration cost).
 * Shows trend of % contracte menor over years.
 * Color: amber-to-red (accessible for colorblind users).
 */
export function Sparkline({ data, width = 72, height = 24 }: {
  data: { y: number; v: number }[];
  width?: number;
  height?: number;
}) {
  if (!data || data.length < 2) return <span className="text-foreground-subtle text-xs">—</span>;

  const values = data.map(d => d.v);
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const pad = 2;

  const points = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (v - min) / range) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  // Color based on trend direction (last vs first): red if worsening, amber if stable
  const trend = values[values.length - 1] - values[0];
  const color = trend > 10 ? "#E8342E" : trend > 0 ? "#D9A825" : "#2D9B52";

  const lastVal = values[values.length - 1];
  const firstVal = values[0];
  const label = `${data[0].y}–${data[data.length - 1].y}: ${firstVal}% → ${lastVal}%`;

  return (
    <svg
      width={width} height={height} viewBox={`0 0 ${width} ${height}`}
      className="inline-block"
      role="img" aria-label={label}
    >
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx={pad + ((values.length - 1) / (values.length - 1)) * (width - pad * 2)}
        cy={pad + (1 - (lastVal - min) / range) * (height - pad * 2)}
        r="2" fill={color}
      />
    </svg>
  );
}
