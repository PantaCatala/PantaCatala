interface ScoreComponents {
  acumulacio: number | null;
  efecteCarrec: number | null;
  xarxaControl: number | null;
  opacitat: number | null;
}

interface PoliticianShareCardProps {
  name: string;
  party: string | null;
  position: string;
  score: number;
  yearsInOffice: number | null;
  narrative: string;
  scoreComponents: ScoreComponents;
}

function getScoreColor(score: number) {
  if (score >= 80) return "#E8342E";
  if (score >= 60) return "#E05A00";
  if (score >= 40) return "#D9A825";
  if (score >= 20) return "#6B8E5A";
  return "#2D9B52";
}

function getScoreLabel(score: number) {
  if (score >= 80) return "MOLT ALT";
  if (score >= 60) return "ALT";
  if (score >= 40) return "MODERAT";
  if (score >= 20) return "MIG-BAIX";
  return "BAIX";
}

const COMPONENTS: { key: keyof ScoreComponents; label: string }[] = [
  { key: "acumulacio", label: "Acum." },
  { key: "efecteCarrec", label: "Ef.Càrr." },
  { key: "xarxaControl", label: "Xarxa" },
  { key: "opacitat", label: "Opac." },
];

export function PoliticianShareCard({
  name,
  party,
  position,
  score,
  yearsInOffice,
  narrative,
  scoreComponents,
}: PoliticianShareCardProps) {
  const scoreColor = getScoreColor(score);
  const scoreLabel = getScoreLabel(score);
  const hasScore = score > 0;

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ background: "#0C0F14" }}
    >
      {/* Glass border */}
      <div
        className="h-[2px]"
        style={{
          background: `linear-gradient(90deg, transparent, ${scoreColor}40, rgba(255,255,255,0.3), ${scoreColor}40, transparent)`,
        }}
      />

      <div className="p-6 sm:p-8 flex flex-col">
        {/* Header: branding + score badge */}
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-2">
            <div
              className="w-7 h-7 rounded-md flex items-center justify-center"
              style={{ background: "#E8342E" }}
            >
              <span
                className="text-white font-bold text-sm leading-none"
                style={{ fontFamily: "Georgia, serif" }}
              >
                M
              </span>
            </div>
            <span
              className="text-sm font-bold uppercase tracking-[0.15em]"
              style={{ color: "#E8342E" }}
            >
              Menjometre
            </span>
          </div>
          {hasScore && (
            <div
              className="text-center px-4 py-2 rounded-xl"
              style={{ border: `1.5px solid ${scoreColor}` }}
            >
              <div
                className="text-2xl font-bold tabular-nums font-heading"
                style={{ color: scoreColor }}
              >
                {score.toFixed(1)}
              </div>
              <div
                className="text-[9px] uppercase tracking-[0.15em]"
                style={{ color: scoreColor }}
              >
                {scoreLabel}
              </div>
            </div>
          )}
        </div>

        {/* Name + metadata */}
        <h3 className="text-xl sm:text-2xl font-heading text-white leading-tight mb-1">
          {name}
        </h3>
        <p className="text-sm mb-4" style={{ color: "#94949E" }}>
          {party && <span>{party} · </span>}
          {position}
          {yearsInOffice != null && (
            <span> · {yearsInOffice.toFixed(1)} anys</span>
          )}
        </p>

        {/* Narrative */}
        {narrative && (
          <div
            className="rounded-xl px-4 py-3 mb-5"
            style={{
              background: "rgba(255,255,255,0.05)",
              border: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            <p className="text-white text-sm leading-snug">{narrative}</p>
          </div>
        )}

        {/* Component bars */}
        {hasScore && (
          <div className="grid grid-cols-4 gap-3 mb-5">
            {COMPONENTS.map(({ key, label }) => {
              const value = scoreComponents[key];
              const hasValue = value != null;
              return (
                <div key={key}>
                  <div className="flex justify-between items-baseline mb-1">
                    <span
                      className="text-[10px] uppercase tracking-wider"
                      style={{ color: "#94949E" }}
                    >
                      {label}
                    </span>
                    <span
                      className="text-xs font-mono tabular-nums font-semibold"
                      style={{
                        color: hasValue ? getScoreColor(value) : "#555",
                      }}
                    >
                      {hasValue ? value.toFixed(0) : "\u2014"}
                    </span>
                  </div>
                  <div
                    className="h-1.5 rounded-full overflow-hidden"
                    style={{ background: "rgba(255,255,255,0.08)" }}
                  >
                    {hasValue && (
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(value, 100)}%`,
                          backgroundColor: getScoreColor(value),
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div
          className="pt-4 border-t mt-auto flex justify-between items-center"
          style={{ borderColor: "rgba(255,255,255,0.08)" }}
        >
          <span
            className="text-[10px] uppercase tracking-[0.15em]"
            style={{ color: "#94949E" }}
          >
            Fitxa p&uacute;blica de c&agrave;rrec electe
          </span>
          <span className="text-[10px]" style={{ color: "#8A8580" }}>
            menjometre.cat
          </span>
        </div>
      </div>
    </div>
  );
}
