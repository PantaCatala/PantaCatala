import { formatEuros } from "@/lib/utils";
import { ECSemaphore } from "@/components/shared/ECSemaphore";

interface OrganDetail {
  organ: string;
  organ_slug: string;
  total_contracts: number;
  total_amount: number;
  entity_count: number;
  pct_menor: number | null;
  pct_sole_bidder: number | null;
  pct_competitive: number | null;
  pct_top5: number | null;
  ec_semaphore: string;
  ec_score: number;
  yearly_data: { y: number; v: number }[] | null;
}

interface OrganFitxaHeaderProps {
  organ: OrganDetail;
}

const EC_COLORS: Record<string, string> = {
  RED: "#E8342E",
  AMBER: "#D9A825",
  GREEN: "#2D9B52",
};

const METRIC_BARS = [
  { key: "pct_menor", label: "Adj. directa", desc: "% d'import adjudicat via contracte menor o adjudicació directa" },
  { key: "pct_sole_bidder", label: "Sol licitador", desc: "% de contractes amb un únic licitador" },
  { key: "pct_top5", label: "Concentració top 5", desc: "% del volum adjudicat als 5 principals beneficiaris" },
] as const;

export function OrganFitxaHeader({ organ }: OrganFitxaHeaderProps) {
  const score = organ.ec_score ?? 0;
  const strokeColor = EC_COLORS[organ.ec_semaphore] ?? EC_COLORS.GREEN;

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress = (Math.min(score, 100) / 100) * circumference;

  // Derive period from yearly_data
  const years = organ.yearly_data?.map((d) => d.y) ?? [];
  const minYear = years.length > 0 ? Math.min(...years) : null;
  const maxYear = years.length > 0 ? Math.max(...years) : null;
  const period = minYear && maxYear ? `${minYear}–${maxYear}` : null;

  return (
    <div className="glass p-4 sm:p-6 md:p-8 glass-in overflow-hidden max-w-full">
      <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-stretch md:items-start w-full">
        {/* EC score ring */}
        <div className="flex-shrink-0 self-center md:self-start flex flex-col items-center gap-1">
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
              <span className="text-2xl font-heading tabular-nums font-semibold" style={{ color: strokeColor }}>
                {score.toFixed(0)}
              </span>
              <span className="text-[10px] uppercase tracking-[0.1em] text-foreground-subtle">
                risc EC
              </span>
            </div>
          </div>
          <p className="text-[9px] text-foreground-subtle text-center leading-tight max-w-[7rem]">
            EC Single Market<br />Scoreboard (0–100)
          </p>
        </div>

        {/* Organ info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <p className="text-xs uppercase tracking-[0.2em] text-foreground-subtle">Atorgant de contractes</p>
            <ECSemaphore value={organ.ec_semaphore} />
          </div>
          <h1 className="text-2xl sm:text-3xl font-heading font-bold leading-tight break-words tracking-tight mb-4">
            {organ.organ}
          </h1>

          {/* Main stats grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div>
              <p className="text-xs uppercase tracking-[0.12em] text-foreground-subtle font-medium">
                Total adjudicat
              </p>
              <p className="text-lg sm:text-xl font-heading font-bold tabular-nums mt-0.5">
                {formatEuros(organ.total_amount)}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.12em] text-foreground-subtle font-medium">
                Contractes
              </p>
              <p className="text-lg sm:text-xl font-heading font-bold tabular-nums mt-0.5">
                {organ.total_contracts.toLocaleString("ca-ES")}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.12em] text-foreground-subtle font-medium">
                Entitats proveïdores
              </p>
              <p className="text-lg sm:text-xl font-heading font-bold tabular-nums mt-0.5">
                {organ.entity_count.toLocaleString("ca-ES")}
              </p>
            </div>
            {period && (
              <div>
                <p className="text-xs uppercase tracking-[0.12em] text-foreground-subtle font-medium">
                  Període
                </p>
                <p className="text-lg sm:text-xl font-heading font-bold tabular-nums mt-0.5">
                  {period}
                </p>
              </div>
            )}
          </div>

          {/* EC metric bars */}
          <div className="space-y-2">
            {METRIC_BARS.map(({ key, label, desc }) => {
              const val = (organ[key as keyof OrganDetail] as number | null) ?? 0;
              const barColor = val > 20 ? "#E8342E" : val > 10 ? "#D9A825" : "#2D9B52";
              return (
                <div key={key}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-foreground-muted" title={desc}>{label}</span>
                    <span className="text-xs font-medium tabular-nums" style={{ color: barColor }}>
                      {val.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-black/5 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${Math.min(val, 100)}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                </div>
              );
            })}
            {/* pct_competitive is inverted: higher is better */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-foreground-muted" title="% de contractes amb procediment obert i 2+ licitadors — competència real">
                  Competitiu
                </span>
                <span
                  className="text-xs font-medium tabular-nums"
                  style={{
                    color: (organ.pct_competitive ?? 0) < 30 ? "#E8342E"
                      : (organ.pct_competitive ?? 0) < 50 ? "#D9A825"
                      : "#2D9B52",
                  }}
                >
                  {(organ.pct_competitive ?? 0).toFixed(1)}%
                </span>
              </div>
              <div className="h-1.5 w-full bg-black/5 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${Math.min(organ.pct_competitive ?? 0, 100)}%`,
                    backgroundColor: (organ.pct_competitive ?? 0) < 30 ? "#E8342E"
                      : (organ.pct_competitive ?? 0) < 50 ? "#D9A825"
                      : "#2D9B52",
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
