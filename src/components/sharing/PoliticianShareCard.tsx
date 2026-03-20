import { scoreHexColor, scoreLabel as scoreLabelFn } from "@/lib/political/score-display";

interface PoliticianShareCardProps {
  name: string;
  party: string | null;
  partyLogoSrc: string | null;
  position: string;
  score: number;
  scoreAcumulacio: number | null;
  scoreEfecteCarrec: number | null;
  yearsInOffice: number | null;
  salaryEur: number | null;
}

function formatSalary(eur: number): string {
  if (eur >= 1_000) return `${(eur / 1_000).toFixed(0)}K\u00a0EUR/any`;
  return `${Math.round(eur)}\u00a0EUR/any`;
}

export function PoliticianShareCard({
  name,
  party,
  partyLogoSrc,
  position,
  score,
  scoreAcumulacio,
  scoreEfecteCarrec,
  yearsInOffice,
  salaryEur,
}: PoliticianShareCardProps) {
  const scoreColor = scoreHexColor(score);
  const scoreLabelText = scoreLabelFn(score).toUpperCase();
  const hasScore = score > 0;

  const components: { label: string; value: number }[] = [];
  if (scoreAcumulacio != null) components.push({ label: "Trajectòria", value: scoreAcumulacio });
  if (scoreEfecteCarrec != null) components.push({ label: "Var. Patrim.", value: scoreEfecteCarrec });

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
        {/* Header: branding */}
        <div className="flex items-center gap-2 mb-6">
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

        {/* Hero score */}
        {hasScore && (
          <div className="mb-5">
            <span
              className="text-5xl sm:text-6xl font-heading font-bold tabular-nums"
              style={{ color: scoreColor }}
            >
              {score.toFixed(1)}
            </span>
            <span
              className="text-sm uppercase tracking-[0.15em] ml-2"
              style={{ color: scoreColor }}
            >
              {scoreLabelText}
            </span>
          </div>
        )}

        {/* Name */}
        <h3 className="text-xl sm:text-2xl font-heading text-white leading-tight mb-1">
          {name}
        </h3>

        {/* Party (with logo) + position */}
        <div className="flex items-center gap-1.5 mb-5">
          {partyLogoSrc && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={partyLogoSrc}
              alt=""
              className="h-5 w-5 object-contain rounded-sm flex-shrink-0"
            />
          )}
          <p className="text-sm" style={{ color: "#94949E" }}>
            {party && <span>{party} · </span>}
            {position}
          </p>
        </div>

        {/* Score components + key stats */}
        <div
          className="rounded-xl px-4 py-3 mb-5"
          style={{
            background: "rgba(255,255,255,0.05)",
            border: "1px solid rgba(255,255,255,0.08)",
          }}
        >
          {/* Component bars */}
          {components.length > 0 && (
            <div className="space-y-2 mb-3">
              {components.map(({ label, value }) => {
                const barColor = scoreHexColor(value);
                return (
                  <div key={label}>
                    <div className="flex justify-between text-xs mb-0.5">
                      <span style={{ color: "#94949E" }}>{label}</span>
                      <span className="tabular-nums font-medium" style={{ color: barColor }}>
                        {value.toFixed(0)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.08)" }}>
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.min(value, 100)}%`, backgroundColor: barColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Key stats */}
          <div className="space-y-1">
            {yearsInOffice != null && yearsInOffice > 0 && (
              <p className="text-white text-sm leading-snug">
                {yearsInOffice.toFixed(1)} anys-càrrec
                {salaryEur != null && salaryEur > 0 && (
                  <span style={{ color: "#94949E" }}> · {formatSalary(salaryEur)}</span>
                )}
              </p>
            )}
          </div>
        </div>

        {/* Footer with sources */}
        <div
          className="pt-4 border-t mt-auto"
          style={{ borderColor: "rgba(255,255,255,0.08)" }}
        >
          <div className="flex justify-between items-end">
            <div>
              <span
                className="text-[10px] uppercase tracking-[0.15em] block"
                style={{ color: "#94949E" }}
              >
                Dades p&uacute;bliques oficials
              </span>
              <span
                className="text-[9px] tracking-wide block mt-0.5"
                style={{ color: "#6B6B73" }}
              >
                Parlament &middot; BORME &middot; Portal de Transpar&egrave;ncia
              </span>
            </div>
            <span className="text-[10px]" style={{ color: "#8A8580" }}>
              menjometre.cat
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
