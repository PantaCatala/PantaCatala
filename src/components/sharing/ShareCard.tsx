import { formatEuros } from "@/lib/utils";

interface ShareCardProps {
  entityName: string;
  totalAmount: number;
  score: number;
  topEquivalence?: { count: number; label: string };
}

function getScoreColor(score: number) {
  if (score > 75) return "#E8342E";
  if (score > 50) return "#E05A00";
  if (score > 25) return "#D9A825";
  return "#2D9B52";
}

function getScoreLabel(score: number) {
  if (score > 75) return "MOLT ALT";
  if (score > 50) return "ALT";
  if (score > 25) return "MODERAT";
  return "BAIX";
}

export function ShareCard({ entityName, totalAmount, score, topEquivalence }: ShareCardProps) {
  const scoreColor = getScoreColor(score);
  const scoreLabel = getScoreLabel(score);
  const hasScore = score > 0;

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ background: "#0C0F14" }}
    >
      {/* Simulated glass border — gradient top edge */}
      <div className="h-[2px]" style={{ background: `linear-gradient(90deg, transparent, ${scoreColor}40, rgba(255,255,255,0.3), ${scoreColor}40, transparent)` }} />

      <div className="p-6 sm:p-8 h-full flex flex-col">
        {/* Header row */}
        <div className="flex items-start justify-between mb-6">
          <div className="flex items-center gap-2">
            {/* Logo mark */}
            <div className="w-7 h-7 rounded-md flex items-center justify-center" style={{ background: "#E8342E" }}>
              <span className="text-white font-bold text-sm leading-none" style={{ fontFamily: "Georgia, serif" }}>M</span>
            </div>
            <span className="text-sm font-bold uppercase tracking-[0.15em]" style={{ color: "#E8342E" }}>
              Menjòmetre
            </span>
          </div>
          {hasScore && (
            <div className="text-center px-4 py-2 rounded-xl" style={{ border: `1.5px solid ${scoreColor}` }}>
              <div className="text-2xl font-bold tabular-nums font-heading" style={{ color: scoreColor }}>
                {score.toFixed(1)}
              </div>
              <div className="text-[9px] uppercase tracking-[0.15em]" style={{ color: scoreColor }}>
                {scoreLabel}
              </div>
            </div>
          )}
        </div>

        {/* Entity name */}
        <h3 className="text-xl sm:text-2xl font-heading text-white leading-tight mb-4">
          {entityName}
        </h3>

        {/* Amount */}
        <div className="mb-4">
          <span className="text-2xl sm:text-3xl tabular-nums font-heading" style={{ color: scoreColor }}>
            {formatEuros(totalAmount)}
          </span>
          <span className="text-xs ml-2" style={{ color: "#94949E" }}>
            en subvencions públiques
          </span>
        </div>

        {/* Top equivalence if available */}
        {topEquivalence && (
          <div className="rounded-xl px-4 py-3 mb-4" style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <span className="text-white text-sm">
              Equivalent a <strong className="tabular-nums">{topEquivalence.count.toLocaleString("ca-ES")}</strong>{" "}
              {topEquivalence.label}
            </span>
          </div>
        )}

        {/* Footer */}
        <div className="pt-4 border-t mt-auto flex justify-between items-center" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
          <span className="text-[10px] uppercase tracking-[0.15em]" style={{ color: "#94949E" }}>
            On van els teus impostos?
          </span>
          <span className="text-[10px]" style={{ color: "#8A8580" }}>
            menjometre.cat
          </span>
        </div>
      </div>
    </div>
  );
}
