import { formatEuros } from "@/lib/utils";

interface ShareCardProps {
  entityName: string;
  totalAmount: number;
  score: number;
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

export function ShareCard({ entityName, totalAmount, score }: ShareCardProps) {
  const scoreColor = getScoreColor(score);
  const scoreLabel = getScoreLabel(score);
  const hasScore = score > 0;

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "#0C0F14" }}>
      <div className="h-[2px]" style={{ background: `linear-gradient(90deg, transparent, ${scoreColor}40, rgba(255,255,255,0.3), ${scoreColor}40, transparent)` }} />

      <div className="p-6 sm:p-8 flex flex-col gap-6">
        {/* Header row: logo + score badge */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "#E8342E" }}>
              <span className="text-white font-bold text-base leading-none" style={{ fontFamily: "Georgia, serif" }}>M</span>
            </div>
            <span className="text-base font-bold uppercase tracking-[0.15em]" style={{ color: "#E8342E" }}>
              Menjòmetre
            </span>
          </div>
          {hasScore && (
            <div className="text-center px-4 py-2 rounded-xl" style={{ border: `2px solid ${scoreColor}` }}>
              <div className="text-2xl font-bold tabular-nums font-heading" style={{ color: scoreColor }}>
                {score.toFixed(1)}
              </div>
              <div className="text-[9px] uppercase tracking-[0.15em]" style={{ color: scoreColor }}>
                {scoreLabel}
              </div>
            </div>
          )}
        </div>

        {/* Entity name — centered, big */}
        <h3 className="text-2xl sm:text-3xl font-heading text-white leading-tight text-center tracking-tight">
          {entityName}
        </h3>

        {/* Primary metric: EUR amount */}
        <div className="text-center">
          <span className="text-3xl sm:text-4xl tabular-nums font-heading" style={{ color: scoreColor }}>
            {formatEuros(totalAmount)}
          </span>
          <span className="text-sm ml-2" style={{ color: "#94949E" }}>
            en fons públics
          </span>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t flex justify-between items-center" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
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
