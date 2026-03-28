"use client";

interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

interface HeroDonutProps {
  totalAmount: string;
  segments: DonutSegment[];
}

export function HeroDonut({ totalAmount, segments }: HeroDonutProps) {
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = 80;
  const circumference = 2 * Math.PI * radius;

  const arcs = segments.reduce<Array<DonutSegment & { dashLength: number; dashOffset: number; pct: number }>>((acc, segment) => {
    const pct = total > 0 ? segment.value / total : 0;
    const dashLength = pct * circumference;
    const prevOffset = acc.length > 0 ? acc.reduce((sum, a) => sum + a.dashLength, 0) : 0;
    acc.push({ ...segment, dashLength, dashOffset: -prevOffset, pct });
    return acc;
  }, []);

  return (
    <div className="relative w-52 h-52 sm:w-64 sm:h-64 flex-shrink-0">
      <svg viewBox="0 0 200 200" className="w-full h-full -rotate-90">
        {/* Background circle */}
        <circle
          cx="100"
          cy="100"
          r={radius}
          fill="none"
          stroke="rgba(0,0,0,0.04)"
          strokeWidth="24"
        />
        {/* Segments */}
        {arcs.map((arc, i) => (
          <circle
            key={i}
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke={arc.color}
            strokeWidth="24"
            strokeDasharray={`${arc.dashLength} ${circumference - arc.dashLength}`}
            strokeDashoffset={arc.dashOffset}
            strokeLinecap="butt"
            className="transition-all duration-1000"
            style={{ opacity: 0.85 }}
          />
        ))}
      </svg>
      {/* Center label */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl sm:text-3xl font-heading font-bold text-foreground leading-none">
          {totalAmount}
        </span>
        <span className="text-[10px] uppercase tracking-[0.2em] text-foreground-subtle mt-1">
          Subvencions
        </span>
      </div>
    </div>
  );
}
