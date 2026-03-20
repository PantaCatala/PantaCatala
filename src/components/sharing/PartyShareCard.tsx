interface PartyShareCardProps {
  partyName: string;
  logoSrc: string | null;
  politicianCount: number;
  medianYears: number | null;
  medianSalary: number | null;
  totalSalaryMass: number | null;
}

function formatEuros(amount: number): string {
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `${(amount / 1_000).toFixed(0)}K`;
  return `${Math.round(amount)}`;
}

export function PartyShareCard({
  partyName,
  logoSrc,
  politicianCount,
  medianYears,
  medianSalary,
  totalSalaryMass,
}: PartyShareCardProps) {
  return (
    <div
      className="overflow-hidden"
      style={{ background: "#0C0F14" }}
    >
      {/* Top accent line */}
      <div
        className="h-[2px]"
        style={{
          background: "linear-gradient(90deg, transparent, rgba(232,52,46,0.4), rgba(255,255,255,0.25), rgba(232,52,46,0.4), transparent)",
        }}
      />

      <div className="px-6 sm:px-8 pt-6 pb-5">
        {/* Header: Logo + Party name */}
        <div className="flex items-center gap-4 mb-8">
          {logoSrc && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={logoSrc}
              alt=""
              className="h-14 w-14 sm:h-16 sm:w-16 object-contain flex-shrink-0"
            />
          )}
          <div>
            <h3
              className="text-2xl sm:text-3xl font-heading text-white leading-tight tracking-tight"
            >
              {partyName}
            </h3>
            <span
              className="text-[11px] uppercase tracking-[0.18em] mt-1 block"
              style={{ color: "#6B6B73" }}
            >
              Fitxa de dades p&uacute;bliques
            </span>
          </div>
        </div>

        {/* 4 metrics — clean, big, viral */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-6 mb-6">
          <div>
            <p
              className="text-4xl sm:text-5xl font-heading tabular-nums leading-none"
              style={{ color: "#FFFFFF" }}
            >
              {politicianCount}
            </p>
            <p
              className="text-xs sm:text-sm uppercase tracking-[0.1em] mt-1.5"
              style={{ color: "#7A7A85" }}
            >
              C&agrave;rrecs documentats
            </p>
          </div>

          <div>
            <p
              className="text-4xl sm:text-5xl font-heading tabular-nums leading-none"
              style={{ color: "#FFFFFF" }}
            >
              {medianYears != null ? medianYears.toFixed(1) : "\u2014"}
            </p>
            <p
              className="text-xs sm:text-sm uppercase tracking-[0.1em] mt-1.5"
              style={{ color: "#7A7A85" }}
            >
              Mediana anys en c&agrave;rrec
            </p>
          </div>

          <div>
            <p
              className="text-4xl sm:text-5xl font-heading tabular-nums leading-none"
              style={{ color: "#FFFFFF" }}
            >
              {medianSalary != null && medianSalary > 0 ? (
                <>
                  {formatEuros(medianSalary)}
                  <span className="text-lg sm:text-xl" style={{ color: "#7A7A85" }}> &euro;</span>
                </>
              ) : "\u2014"}
            </p>
            <p
              className="text-xs sm:text-sm uppercase tracking-[0.1em] mt-1.5"
              style={{ color: "#7A7A85" }}
            >
              Mediana salari anual
            </p>
          </div>

          <div>
            <p
              className="text-4xl sm:text-5xl font-heading tabular-nums leading-none"
              style={{ color: "#FFFFFF" }}
            >
              {totalSalaryMass != null && totalSalaryMass > 0 ? (
                <>
                  {formatEuros(totalSalaryMass)}
                  <span className="text-lg sm:text-xl" style={{ color: "#7A7A85" }}> &euro;</span>
                </>
              ) : "\u2014"}
            </p>
            <p
              className="text-xs sm:text-sm uppercase tracking-[0.1em] mt-1.5"
              style={{ color: "#7A7A85" }}
            >
              Massa salarial acumulada
            </p>
          </div>
        </div>

        {/* Footer */}
        <div
          className="pt-4 border-t flex justify-between items-end"
          style={{ borderColor: "rgba(255,255,255,0.06)" }}
        >
          <div className="flex items-center gap-2">
            <div
              className="w-5 h-5 rounded flex items-center justify-center"
              style={{ background: "#E8342E" }}
            >
              <span
                className="text-white font-bold text-[10px] leading-none"
                style={{ fontFamily: "Georgia, serif" }}
              >
                M
              </span>
            </div>
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.12em]"
              style={{ color: "#E8342E" }}
            >
              Menjometre
            </span>
          </div>
          <span className="text-[10px]" style={{ color: "#5A5A63" }}>
            menjometre.cat
          </span>
        </div>
      </div>
    </div>
  );
}
