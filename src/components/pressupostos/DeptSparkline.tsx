interface Props {
  values: number[];
  color?: string;
  width?: number;
  height?: number;
}

export function DeptSparkline({ values, color = "#E8342E", width = 60, height = 20 }: Props) {
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const padY = 2;
  const usableH = height - padY * 2;

  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = padY + usableH - ((v - min) / range) * usableH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  const lastX = width;
  const lastY = padY + usableH - ((values[values.length - 1] - min) / range) * usableH;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="flex-shrink-0">
      <polyline
        points={points}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.6}
      />
      <circle cx={lastX} cy={lastY} r="2" fill={color} opacity={0.8} />
    </svg>
  );
}
