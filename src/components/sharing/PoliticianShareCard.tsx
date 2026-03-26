import { scoreHexColor, scoreLabel as scoreLabelFn } from "@/lib/political/score-display";

interface PoliticianShareCardProps {
  name: string;
  party: string | null;
  partyLogoSrc: string | null;
  position: string;
  score: number;
  scoreAcumulacio: number | null;
  yearsInOffice: number | null;
  salaryEur: number | null;
}

export function PoliticianShareCard({
  name,
  party,
  position,
  score,
  yearsInOffice,
}: PoliticianShareCardProps) {
  const scoreColor = scoreHexColor(score);
  const scoreLabel = scoreLabelFn(score).toUpperCase();
  const hasScore = score > 0;

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "#0C0F14" }}>
      <div
        className="h-[2px]"
        style={{
          background: `linear-gradient(90deg, transparent, ${scoreColor}40, rgba(255,255,255,0.3), ${scoreColor}40, transparent)`,
        }}
      />

      <div className="p-6 sm:p-8 flex flex-col gap-6">
        {/* Header: logo + score badge */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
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

        {/* Name — centered, big */}
        <div className="text-center">
          <h3 className="text-2xl sm:text-3xl font-heading text-white leading-tight tracking-tight">
            {name}
          </h3>
          <p className="text-sm mt-1" style={{ color: "#8A8580" }}>
            {party ? `${party} · ` : ""}{position}
          </p>
        </div>

        {/* Primary metric: anys-càrrec */}
        {yearsInOffice != null && yearsInOffice > 0 && (
          <div className="text-center">
            <span className="text-3xl sm:text-4xl font-heading tabular-nums" style={{ color: scoreColor }}>
              {yearsInOffice.toFixed(1)}
            </span>
            <span className="text-sm ml-2" style={{ color: "#94949E" }}>
              anys-càrrec acumulats
            </span>
          </div>
        )}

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
