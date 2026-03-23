import { scoreHexColor, employerCost } from "@/lib/political/score-display";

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

function formatK(eur: number): string {
  if (eur >= 1_000_000) return `${(eur / 1_000_000).toFixed(1)}M`;
  if (eur >= 1_000) return `${(eur / 1_000).toFixed(0)}K`;
  return `${Math.round(eur)}`;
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
  const hasScore = score > 0;
  const costReal = salaryEur ? employerCost(salaryEur) : null;

  // Build explanation
  const components: string[] = [];
  if (scoreAcumulacio != null && yearsInOffice != null) {
    components.push(`${Math.round(yearsInOffice)} anys en càrrecs públics`);
  }
  if (scoreEfecteCarrec != null) {
    components.push("variació patrimonial");
  }

  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ background: "#0C0F14" }}
    >
      <div
        className="h-[2px]"
        style={{
          background: "linear-gradient(90deg, transparent, rgba(232,52,46,0.4), rgba(255,255,255,0.25), rgba(232,52,46,0.4), transparent)",
        }}
      />

      <div className="px-6 sm:px-8 pt-6 pb-6">
        {/* Row 1: Branding + Score */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{ background: "#E8342E" }}
            >
              <span
                className="text-white font-bold text-base leading-none"
                style={{ fontFamily: "Georgia, serif" }}
              >
                M
              </span>
            </div>
            <span
              className="text-base font-bold uppercase tracking-[0.12em]"
              style={{ color: "#E8342E" }}
            >
              Menjometre
            </span>
          </div>

          {/* Score circle — BIGGER */}
          {hasScore && (
            <div
              className="flex items-center justify-center rounded-full flex-shrink-0"
              style={{
                width: 72,
                height: 72,
                border: `3.5px solid ${scoreColor}`,
                background: `${scoreColor}12`,
              }}
            >
              <span
                className="text-2xl font-heading font-bold tabular-nums leading-none"
                style={{ color: scoreColor }}
              >
                {score.toFixed(1)}
              </span>
            </div>
          )}
        </div>

        {/* Name — BIGGER */}
        <h3
          className="text-3xl sm:text-4xl font-heading leading-tight mb-2"
          style={{ color: "#FFFFFF" }}
        >
          {name}
        </h3>

        {/* Party + position — BIGGER */}
        <div className="flex items-center gap-2 mb-7">
          {partyLogoSrc && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={partyLogoSrc}
              alt=""
              className="h-6 w-6 object-contain rounded-sm flex-shrink-0"
            />
          )}
          <p className="text-base" style={{ color: "#B0B0BA" }}>
            {party && <span>{party} &middot; </span>}
            {position}
          </p>
        </div>

        {/* Key numbers — MUCH BIGGER */}
        <div className="grid grid-cols-2 gap-5 mb-5">
          {yearsInOffice != null && yearsInOffice > 0 && (
            <div>
              <p
                className="text-6xl sm:text-7xl font-heading tabular-nums leading-none font-bold"
                style={{ color: "#FFFFFF" }}
              >
                {yearsInOffice.toFixed(1)}
              </p>
              <p
                className="text-base uppercase tracking-[0.06em] mt-2 font-medium"
                style={{ color: "#A0A0AA" }}
              >
                Anys en c&agrave;rrecs
              </p>
            </div>
          )}
          {costReal != null && (
            <div>
              <p
                className="text-6xl sm:text-7xl font-heading tabular-nums leading-none font-bold"
                style={{ color: "#FFFFFF" }}
              >
                {formatK(costReal)}
                <span className="text-3xl" style={{ color: "#A0A0AA" }}>&euro;</span>
              </p>
              <p
                className="text-base uppercase tracking-[0.06em] mt-2 font-medium"
                style={{ color: "#A0A0AA" }}
              >
                Retribució total anual
              </p>
              <p className="text-sm mt-0.5" style={{ color: "#6B6B73" }}>
                {formatK(salaryEur!)} brut + Seguretat Social
              </p>
            </div>
          )}
        </div>

        {/* Score explanation — BIGGER */}
        {hasScore && (
          <p className="text-sm leading-relaxed mb-5" style={{ color: "#8A8A94" }}>
            Puntuaci&oacute; {score.toFixed(1)}/100.
            {components.length > 0 && ` Calculat a partir de: ${components.join(" i ")}.`}
          </p>
        )}

        {/* Footer */}
        <div
          className="pt-4 border-t flex justify-between items-end"
          style={{ borderColor: "rgba(255,255,255,0.1)" }}
        >
          <div>
            <span
              className="text-xs uppercase tracking-[0.12em] block"
              style={{ color: "#9A9AA4" }}
            >
              Dades p&uacute;bliques oficials
            </span>
            <span
              className="text-[11px] tracking-wide block mt-0.5"
              style={{ color: "#6B6B73" }}
            >
              Parlament &middot; Portal de Transpar&egrave;ncia &middot; DOGC
            </span>
          </div>
          <span className="text-xs" style={{ color: "#5A5A63" }}>
            menjometre.cat
          </span>
        </div>
      </div>
    </div>
  );
}
