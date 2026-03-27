"use client";

import { useState } from "react";
import { formatEurosChart } from "@/lib/utils";

interface PartyData {
  party: string;
  politician_count: number;
  active_count: number;
  median_salary: number;
  total_salary_mass: number;
}

interface Props {
  parties: PartyData[];
}

/** Canonical party brand colors (from logo dominant hues) */
const PARTY_COLORS: Record<string, string> = {
  PSC: "#E30613",
  ERC: "#FFB81C",
  Junts: "#00B4AA",
  PP: "#1D4F91",
  VOX: "#63BE21",
  Comuns: "#8B2F8B",
  CUP: "#FFD700",
  Cs: "#EB6109",
  CM: "#6B7280",
  CiU: "#002E6D",
  CDC: "#002E6D",
  JxCat: "#00A6B6",
  JxSí: "#FFB81C",
  PDeCAT: "#00496E",
  "Aliança Catalana": "#A0522D",
};

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M €`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K €`;
  return `${n} €`;
}

interface DonutProps {
  title: string;
  data: { party: string; value: number }[];
  formatValue: (n: number) => string;
  total: string;
  totalLabel: string;
}

function DonutChart({ title, data, formatValue, total, totalLabel }: DonutProps) {
  const [hovered, setHovered] = useState<string | null>(null);
  const size = 240;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 100;
  const innerR = 62;
  const totalValue = data.reduce((s, d) => s + d.value, 0);

  // Build arc segments
  const segments: { party: string; color: string; startAngle: number; endAngle: number; pct: number; value: number }[] = [];
  let currentAngle = -Math.PI / 2; // start at top

  for (const d of data) {
    const pct = totalValue > 0 ? d.value / totalValue : 0;
    const sweep = pct * Math.PI * 2;
    segments.push({
      party: d.party,
      color: PARTY_COLORS[d.party] || "#6B7280",
      startAngle: currentAngle,
      endAngle: currentAngle + sweep,
      pct,
      value: d.value,
    });
    currentAngle += sweep;
  }

  function arcPath(startAngle: number, endAngle: number, r1: number, r2: number): string {
    // Clamp sweep to avoid full-circle rendering issues
    const sweep = endAngle - startAngle;
    const large = sweep > Math.PI ? 1 : 0;

    const x1 = cx + r2 * Math.cos(startAngle);
    const y1 = cy + r2 * Math.sin(startAngle);
    const x2 = cx + r2 * Math.cos(endAngle);
    const y2 = cy + r2 * Math.sin(endAngle);
    const x3 = cx + r1 * Math.cos(endAngle);
    const y3 = cy + r1 * Math.sin(endAngle);
    const x4 = cx + r1 * Math.cos(startAngle);
    const y4 = cy + r1 * Math.sin(startAngle);

    return [
      `M ${x1} ${y1}`,
      `A ${r2} ${r2} 0 ${large} 1 ${x2} ${y2}`,
      `L ${x3} ${y3}`,
      `A ${r1} ${r1} 0 ${large} 0 ${x4} ${y4}`,
      "Z",
    ].join(" ");
  }

  // Only show legend for top 6 + "Altres"
  // Show all parties individually (current legislature has only 8)
  const legendItems = data;
  const othersValue = 0;

  return (
    <div className="flex-1 min-w-0">
      <p className="text-xs uppercase tracking-[0.08em] text-foreground-muted mb-4 text-center">
        {title}
      </p>
      <div className="flex flex-col items-center">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="w-full max-w-[300px] h-auto"
          role="img"
          aria-label={title}
        >
          {segments.map((seg) => {
            if (seg.pct < 0.003) return null; // skip tiny slices
            const isHovered = hovered === seg.party;
            const gap = 0.008;
            const start = seg.startAngle + gap;
            const end = seg.endAngle - gap;
            if (end <= start) return null;
            return (
              <path
                key={seg.party}
                d={arcPath(start, end, innerR, isHovered ? outerR + 6 : outerR)}
                fill={seg.color}
                opacity={hovered && !isHovered ? 0.3 : 0.85}
                className="transition-all duration-150 cursor-pointer"
                onMouseEnter={() => setHovered(seg.party)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
          {/* Center text — shows hovered party or totals */}
          {hovered ? (() => {
            const seg = segments.find(s => s.party === hovered);
            return seg ? (
              <>
                <text x={cx} y={cy - 8} textAnchor="middle" className="fill-foreground"
                  style={{ fontSize: "13px", fontWeight: 700, fontFamily: "var(--font-heading, serif)" }}>
                  {seg.party}
                </text>
                <text x={cx} y={cy + 10} textAnchor="middle" className="fill-foreground"
                  style={{ fontSize: "14px", fontWeight: 700, fontFamily: "var(--font-heading, serif)" }}>
                  {formatValue(seg.value)}
                </text>
                <text x={cx} y={cy + 24} textAnchor="middle" className="fill-foreground-muted"
                  style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {(seg.pct * 100).toFixed(0)}%
                </text>
              </>
            ) : null;
          })() : (
            <>
              <text x={cx} y={cy - 6} textAnchor="middle" className="fill-foreground"
                style={{ fontSize: "20px", fontWeight: 700, fontFamily: "var(--font-heading, serif)" }}>
                {total}
              </text>
              <text x={cx} y={cy + 12} textAnchor="middle" className="fill-foreground-muted"
                style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                {totalLabel}
              </text>
            </>
          )}
        </svg>

        {/* Legend */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 mt-4 w-full max-w-[260px]">
          {legendItems.map((d) => (
            <div
              key={d.party}
              className={`flex items-center gap-1.5 min-w-0 px-1.5 py-1 rounded cursor-pointer transition-colors ${hovered === d.party ? "bg-foreground/[0.06]" : ""}`}
              onMouseEnter={() => setHovered(d.party)}
              onMouseLeave={() => setHovered(null)}
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: PARTY_COLORS[d.party] || "#6B7280" }}
              />
              <span className={`text-[11px] truncate transition-colors ${hovered === d.party ? "text-foreground font-medium" : "text-foreground-subtle"}`}>
                {d.party}
              </span>
              <span className="text-[10px] text-foreground-muted ml-auto tabular-nums shrink-0">
                {(totalValue > 0 ? (d.value / totalValue) * 100 : 0).toFixed(0)}%
              </span>
            </div>
          ))}
          {othersValue > 0 && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0 bg-foreground/20" />
              <span className="text-[11px] text-foreground-subtle">Altres</span>
              <span className="text-[10px] text-foreground-muted ml-auto tabular-nums shrink-0">
                {(totalValue > 0 ? (othersValue / totalValue) * 100 : 0).toFixed(0)}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PartyChart({ parties }: Props) {
  // Only current-legislature parties (active_count >= 2 filters out historical 1-member remnants)
  const active = parties.filter((p) => p.active_count >= 2);
  if (active.length === 0) return null;

  const bySalary = [...active].sort((a, b) => b.total_salary_mass - a.total_salary_mass);
  const byCount = [...active].sort((a, b) => b.active_count - a.active_count);

  const totalSalary = active.reduce((s, p) => s + p.total_salary_mass, 0);
  const totalCarrecs = active.reduce((s, p) => s + p.active_count, 0);

  // Compute overall median salary from all parties with salary data
  const salaries = active.filter((p) => p.median_salary > 0).map((p) => p.median_salary);
  const sortedSalaries = [...salaries].sort((a, b) => a - b);
  const overallMedian = sortedSalaries.length > 0
    ? sortedSalaries[Math.floor(sortedSalaries.length / 2)]
    : 0;

  // Average years across active parties (weighted by active_count)
  const totalPoliticians = active.reduce((s, p) => s + p.politician_count, 0);

  return (
    <div>
      <div className="flex flex-col sm:flex-row gap-6 sm:gap-10">
        <DonutChart
          title="Nòmina per partit"
          data={bySalary.map((p) => ({ party: p.party, value: p.total_salary_mass }))}
          formatValue={formatCompact}
          total={formatCompact(totalSalary)}
          totalLabel="total documentat"
        />
        <DonutChart
          title="Càrrecs retribuïts per partit"
          data={byCount.map((p) => ({ party: p.party, value: p.active_count }))}
          formatValue={(n) => `${n}`}
          total={String(totalCarrecs)}
          totalLabel="càrrecs retribuïts"
        />
      </div>

      {/* Summary stat boxes */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6">
        <div className="bg-foreground/[0.03] rounded-lg p-3 text-center">
          <p className="text-lg font-heading font-bold tabular-nums">{formatCompact(totalSalary)}</p>
          <p className="text-[10px] uppercase tracking-[0.06em] text-foreground-muted mt-0.5">Nòmina pública agregada</p>
        </div>
        <div className="bg-foreground/[0.03] rounded-lg p-3 text-center">
          <p className="text-lg font-heading font-bold tabular-nums">{totalCarrecs}</p>
          <p className="text-[10px] uppercase tracking-[0.06em] text-foreground-muted mt-0.5">Càrrecs amb retribució documentada</p>
        </div>
        <div className="bg-foreground/[0.03] rounded-lg p-3 text-center">
          <p className="text-lg font-heading font-bold tabular-nums">{overallMedian > 0 ? formatCompact(overallMedian) : "—"}</p>
          <p className="text-[10px] uppercase tracking-[0.06em] text-foreground-muted mt-0.5">Promig retribució anual</p>
        </div>
        <div className="bg-foreground/[0.03] rounded-lg p-3 text-center">
          <p className="text-lg font-heading font-bold tabular-nums">{active.length}</p>
          <p className="text-[10px] uppercase tracking-[0.06em] text-foreground-muted mt-0.5">Partits al Parlament</p>
        </div>
      </div>

      {/* Info box */}
      <div className="bg-foreground/[0.03] rounded-lg p-3 mt-3 text-[10px] text-foreground-subtle leading-relaxed">
        Sou anual documentat dels {totalCarrecs} càrrecs públics actius repartits entre {active.length} partits
        ({totalPoliticians} càrrecs totals documentats, incloent històrics).
        Inclou diputats, alts càrrecs, directors generals i eventuals.
        Fonts: Parlament de Catalunya, Portal de Transparència, Gobierto.
      </div>
    </div>
  );
}

export { PARTY_COLORS };
