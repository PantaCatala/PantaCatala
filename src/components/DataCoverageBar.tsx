interface DataCoverageBarProps {
  grantCount: number;
  startYear: number;
  endYear: number;
}

export function DataCoverageBar({ grantCount, startYear, endYear }: DataCoverageBarProps) {
  const years = Array.from({ length: endYear - startYear + 1 }, (_, i) => startYear + i);
  const currentYear = new Date().getFullYear();
  const progress = ((currentYear - startYear + 1) / (endYear - startYear + 1)) * 100;

  const formatCount = (n: number) => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
    if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
    return String(n);
  };

  return (
    <div className="glass p-6 glass-in">
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] uppercase tracking-[0.2em] text-foreground-subtle">
          Cobertura temporal
        </span>
        <span className="font-mono text-xs text-foreground-muted">
          {formatCount(grantCount)} subvencions processades
        </span>
      </div>

      {/* Year bar */}
      <div className="relative">
        <div className="flex items-center gap-0">
          {years.map((year) => (
            <div key={year} className="flex-1 flex flex-col items-center">
              <div
                className={`w-full h-2 ${
                  year <= currentYear
                    ? "bg-primary/70"
                    : "bg-foreground/5"
                } ${year === startYear ? "rounded-l-full" : ""} ${
                  year === endYear ? "rounded-r-full" : ""
                }`}
              />
              <span className="text-[8px] text-foreground-subtle mt-1.5 tabular-nums hidden sm:block">
                {year}
              </span>
            </div>
          ))}
        </div>

        {/* Mobile: show only start/end years */}
        <div className="flex justify-between sm:hidden mt-1.5">
          <span className="text-[9px] text-foreground-subtle tabular-nums">{startYear}</span>
          <span className="text-[9px] text-foreground-subtle tabular-nums">{endYear}</span>
        </div>

        {/* Progress indicator */}
        <div
          className="absolute top-0 h-2 flex items-center"
          style={{ left: `${Math.min(progress, 100)}%` }}
        >
          <div className="w-3 h-3 rounded-full bg-primary border-2 border-white shadow-sm -translate-x-1/2 -translate-y-[2px]" />
        </div>
      </div>

      <div className="flex items-center gap-4 mt-3 text-[10px] text-foreground-subtle">
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-primary/70" />
          Dades disponibles
        </span>
        <span>Fonts: RAISC + BDNS</span>
      </div>
    </div>
  );
}
