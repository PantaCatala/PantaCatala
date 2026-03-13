import { SupernodeBadge } from "@/components/entity/SupernodeBadge";
import { ScoreBreakdown } from "@/components/entity/ScoreBreakdown";
import { formatEuros, formatNumber } from "@/lib/utils";
import type { Entity } from "@/types";

interface EntityHeaderProps {
  entity: Entity;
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

export function EntityHeader({ entity }: EntityHeaderProps) {
  const score = entity.menjometre_score ?? 0;
  const strokeColor = getScoreStrokeColor(score);
  const scoreClasses = getScoreColor(score);

  // SVG donut gauge
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const progress = (Math.min(score, 100) / 100) * circumference;

  return (
    <div className="glass p-6 sm:p-8 glass-in">
      <div className="flex flex-col md:flex-row gap-6 md:gap-8 items-start">
        {/* Score gauge */}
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

        {/* Entity info */}
        <div className="flex-1 min-w-0">
          <p className="text-xs uppercase tracking-[0.2em] text-foreground-subtle mb-2">
            Fitxa pública
          </p>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-heading leading-tight">
            {entity.name}
            {entity.is_supernode && (
              <span className="ml-2 align-middle inline-block">
                <SupernodeBadge isSupernodeValue={entity.is_supernode} />
              </span>
            )}
          </h1>
          <p className="text-foreground-muted text-xs mt-2">
            {entity.cif && <span className="tabular-nums">CIF: {entity.cif}</span>}
            {entity.registry_tipus_entitat && (
              <span> · {entity.registry_tipus_entitat}</span>
            )}
            {!entity.registry_tipus_entitat && entity.beneficiary_type && (
              <span> · {entity.beneficiary_type}</span>
            )}
            {entity.classification_general && (
              <span> · {entity.classification_general}</span>
            )}
          </p>
        </div>

        {/* Score breakdown — right column on desktop */}
        {score > 0 && (
          <div className="w-full md:w-64 lg:w-72 border-t md:border-t-0 md:border-l border-white/30 pt-4 md:pt-0 md:pl-6 mt-2 md:mt-0">
            <ScoreBreakdown entity={entity} />
          </div>
        )}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-white/30">
        {[
          { value: formatEuros(entity.total_amount), label: "Total rebut" },
          { value: formatNumber(entity.total_grants), label: "Subvencions" },
          { value: String(entity.first_grant_year ?? "-"), label: "Primer any" },
          { value: String(entity.last_grant_year ?? "-"), label: "Últim any" },
        ].map((stat) => (
          <div key={stat.label} className="glass-subtle p-3 text-center">
            <p className="text-lg tabular-nums font-heading">
              {stat.value}
            </p>
            <p className="text-xs uppercase tracking-[0.15em] text-foreground-subtle mt-0.5">{stat.label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
