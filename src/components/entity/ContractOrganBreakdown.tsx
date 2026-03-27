import Link from "next/link";
import { formatEurosExact } from "@/lib/utils";
import type { ContractOrganBreakdown as OrganData } from "@/types";

interface ContractOrganBreakdownProps {
  organs: OrganData[];
  totalContractAmount: number;
  totalContracts: number;
}

const DONUT_COLORS = ["#C79B20", "#4A90D9", "#50C878", "#E87461", "#9B59B6", "#95A5A6"];

export function ContractOrganBreakdown({ organs, totalContractAmount, totalContracts }: ContractOrganBreakdownProps) {
  if (organs.length === 0) return null;

  // Top 5 for donut, rest as "Altres"
  const top5 = organs.slice(0, 5);
  const restAmount = organs.slice(5).reduce((sum, o) => sum + Number(o.total_amount), 0);
  const restPct = totalContractAmount > 0 ? (restAmount / totalContractAmount) * 100 : 0;

  const donutSegments = [
    ...top5.map((o, i) => ({
      label: o.organ,
      pct: Number(o.pct),
      color: DONUT_COLORS[i],
    })),
    ...(restAmount > 0 ? [{ label: "Altres", pct: Math.round(restPct * 10) / 10, color: DONUT_COLORS[5] }] : []),
  ];

  // SVG donut using stroke-dasharray
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const circles = donutSegments.map((seg, i) => {
    const segmentLength = (seg.pct / 100) * circumference;
    const offset = circumference - cumulativeOffset;
    cumulativeOffset += segmentLength;
    return (
      <g key={seg.label} className="cursor-pointer">
        {/* Invisible wider stroke for easier hover */}
        <circle
          cx="50" cy="50" r={radius}
          fill="none"
          stroke="transparent"
          strokeWidth="16"
          strokeDasharray={`${segmentLength} ${circumference - segmentLength}`}
          strokeDashoffset={offset}
        >
          <title>{seg.label} — {seg.pct.toFixed(1)}%</title>
        </circle>
        <circle
          cx="50" cy="50" r={radius}
          fill="none"
          stroke={seg.color}
          strokeWidth="8"
          strokeDasharray={`${segmentLength} ${circumference - segmentLength}`}
          strokeDashoffset={offset}
          className="transition-all duration-700 pointer-events-none"
        />
      </g>
    );
  });

  // Concentration alert
  const top1Pct = organs[0]?.pct ?? 0;
  const top3Pct = organs.slice(0, 3).reduce((s, o) => s + Number(o.pct), 0);
  const showConcentrationAlert = top1Pct > 50 || top3Pct > 80;

  // Table: top 10
  const tableOrgans = organs.slice(0, 10);

  return (
    <div className="glass-subtle p-6 glass-in">
      <h3 className="text-lg font-heading mb-4">
        D&apos;on venen els contractes?
      </h3>

      {/* Donut + Legend — centered */}
      <div className="flex flex-col items-center mb-6">
        <div className="relative w-44 h-44 sm:w-52 sm:h-52">
          <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
            <circle
              cx="50" cy="50" r={radius}
              fill="none"
              stroke="rgba(0,0,0,0.05)"
              strokeWidth="8"
            />
            {circles}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-2xl font-heading tabular-nums">
              {totalContracts.toLocaleString("ca-ES")}
            </span>
            <span className="text-[10px] uppercase tracking-[0.15em] text-foreground-subtle">
              contractes
            </span>
          </div>
        </div>
        {/* Legend */}
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 justify-center max-w-md">
          {donutSegments.map((seg) => (
            <div key={seg.label} className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: seg.color }} />
              <span className="text-[10px] text-foreground-muted truncate max-w-28">
                {seg.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Concentration alert */}
      {showConcentrationAlert && (
        <div className="glass-subtle p-3 mb-4 border-l-4 border-l-orange-500/60">
          <p className="text-xs font-medium">
            {top1Pct > 50
              ? `1 organisme concentra el ${top1Pct.toFixed(0)}% dels contractes`
              : `3 organismes concentren el ${top3Pct.toFixed(0)}% dels contractes`}
          </p>
        </div>
      )}

      {/* Mobile: simple list */}
      <div className="sm:hidden space-y-2">
        {tableOrgans.map((o, i) => {
          const pct = Number(o.pct);
          return (
            <div key={i} className={`flex justify-between items-baseline gap-2 py-1.5 border-b border-white/20 last:border-0 ${pct > 30 ? "bg-primary/5 px-2 -mx-2 rounded" : ""}`}>
              <span className="text-xs text-foreground-muted truncate min-w-0 flex-1">
                {o.organ_slug ? (
                  <Link href={`/contractes/organ/${o.organ_slug}`} className="hover:text-primary transition-colors">
                    {o.organ}
                  </Link>
                ) : o.organ}
              </span>
              <span className="text-xs tabular-nums whitespace-nowrap">
                {formatEurosExact(Number(o.total_amount))} <span className="text-foreground-subtle">({pct.toFixed(0)}%)</span>
              </span>
            </div>
          );
        })}
      </div>

      {/* Desktop: full table */}
      <div className="hidden sm:block">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-foreground-subtle uppercase tracking-[0.1em] border-b border-white/30">
              <th className="pb-2 pr-4">Organisme</th>
              <th className="pb-2 pr-4 text-right whitespace-nowrap">Import</th>
              <th className="pb-2 pr-4 text-right whitespace-nowrap">Contr.</th>
              <th className="pb-2 w-32">% del total</th>
            </tr>
          </thead>
          <tbody>
            {tableOrgans.map((o, i) => {
              const pct = Number(o.pct);
              return (
                <tr
                  key={i}
                  className={`border-b border-white/20 last:border-0 ${pct > 30 ? "bg-primary/5" : ""}`}
                >
                  <td className="py-2 pr-4 text-foreground-muted truncate max-w-xs">
                    {o.organ_slug ? (
                      <Link href={`/contractes/organ/${o.organ_slug}`} className="hover:text-primary transition-colors">
                        {o.organ}
                      </Link>
                    ) : o.organ}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums whitespace-nowrap">
                    {formatEurosExact(Number(o.total_amount))}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums text-foreground-muted whitespace-nowrap">
                    {Number(o.contract_count).toLocaleString("ca-ES")}
                  </td>
                  <td className="py-2">
                    <div className="flex items-center gap-2">
                      <div className="h-2 flex-1 bg-black/5 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(pct, 100)}%`,
                            background: `linear-gradient(90deg, var(--color-primary), #D9A825)`,
                          }}
                        />
                      </div>
                      <span className="text-foreground-muted tabular-nums w-10 text-right">
                        {pct.toFixed(0)}%
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
