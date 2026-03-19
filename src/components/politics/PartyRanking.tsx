"use client";

import { useState } from "react";

interface PartyScore {
  party: string;
  entity_slug: string | null;
  politician_count: number;
  idx_professionalization: number;
  idx_enrichment: number;
  idx_influence: number;
  idx_opacity: number;
  idx_menjometre: number;
  median_years_in_office: number;
  pct_professional_politician: number;
  median_efecte_ratio: number;
  pct_enrichment_outlier: number;
  private_ties_per_capita: number;
  institutional_seats_per_capita: number;
  median_declaration_completeness: number;
  pct_highlighted: number;
  median_salary: number;
  total_salary_mass: number;
}

const DIMENSION_LABELS: Record<string, { label: string; description: string }> = {
  idx_professionalization: {
    label: "Professionalització",
    description: "Mediana d'anys en càrrecs públics i % de polítics professionals",
  },
  idx_enrichment: {
    label: "Enriquiment",
    description: "Creixement patrimonial dels càrrecs vs estalvi esperat",
  },
  idx_influence: {
    label: "Influència",
    description: "Vincles privats i càrrecs institucionals per càpita",
  },
  idx_opacity: {
    label: "Opacitat",
    description: "Completesa de les declaracions patrimonials",
  },
};

function scoreColor(score: number): string {
  if (score >= 75) return "var(--color-score-molt-alt)";
  if (score >= 50) return "var(--color-score-alt)";
  if (score >= 25) return "var(--color-score-moderat)";
  return "var(--color-score-baix)";
}

function scoreBg(score: number): string {
  if (score >= 75) return "bg-[var(--color-score-molt-alt)]/10";
  if (score >= 50) return "bg-[var(--color-score-alt)]/10";
  if (score >= 25) return "bg-[var(--color-score-moderat)]/10";
  return "bg-[var(--color-score-baix)]/10";
}

function scoreLabel(score: number): string {
  if (score >= 75) return "Molt Alt";
  if (score >= 50) return "Alt";
  if (score >= 25) return "Moderat";
  return "Baix";
}

// Simple SVG radar chart
function RadarChart({
  parties,
  selectedParty,
}: {
  parties: PartyScore[];
  selectedParty: string | null;
}) {
  const dims = ["idx_professionalization", "idx_enrichment", "idx_influence", "idx_opacity"] as const;
  const labels = ["Prof.", "Enriq.", "Influ.", "Opac."];
  const cx = 140;
  const cy = 140;
  const r = 100;
  const rings = [25, 50, 75, 100];

  function pointOnAxis(axisIdx: number, value: number): [number, number] {
    const angle = (Math.PI * 2 * axisIdx) / dims.length - Math.PI / 2;
    const dist = (value / 100) * r;
    return [cx + dist * Math.cos(angle), cy + dist * Math.sin(angle)];
  }

  function polygonPoints(party: PartyScore): string {
    return dims
      .map((d, i) => {
        const val = party[d] ?? 0;
        const [x, y] = pointOnAxis(i, val);
        return `${x},${y}`;
      })
      .join(" ");
  }

  const PARTY_COLORS: Record<string, string> = {
    PSC: "#E8342E",
    Junts: "#00B2A9",
    ERC: "#FFB81C",
    PP: "#0055A4",
    VOX: "#63BE21",
    Comuns: "#6B2D8B",
    CUP: "#FFED00",
  };

  return (
    <svg viewBox="0 0 280 280" className="w-full max-w-[320px] mx-auto">
      {/* Grid rings */}
      {rings.map((ring) => (
        <polygon
          key={ring}
          points={dims.map((_, i) => pointOnAxis(i, ring).join(",")).join(" ")}
          fill="none"
          stroke="rgba(0,0,0,0.06)"
          strokeWidth={ring === 50 ? 0.8 : 0.4}
        />
      ))}
      {/* Axes */}
      {dims.map((_, i) => {
        const [x, y] = pointOnAxis(i, 100);
        return (
          <line
            key={i}
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke="rgba(0,0,0,0.08)"
            strokeWidth={0.4}
          />
        );
      })}
      {/* Axis labels */}
      {labels.map((label, i) => {
        const [x, y] = pointOnAxis(i, 115);
        return (
          <text
            key={i}
            x={x}
            y={y}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-foreground-muted"
            fontSize={9}
            fontWeight={500}
          >
            {label}
          </text>
        );
      })}
      {/* Party polygons */}
      {parties.map((p) => {
        const isSelected = selectedParty === p.party;
        const isAnySelected = selectedParty !== null;
        const color = PARTY_COLORS[p.party] ?? "#999";
        const opacity = isAnySelected ? (isSelected ? 0.35 : 0.05) : 0.15;
        const strokeOpacity = isAnySelected ? (isSelected ? 1 : 0.1) : 0.6;
        return (
          <polygon
            key={p.party}
            points={polygonPoints(p)}
            fill={color}
            fillOpacity={opacity}
            stroke={color}
            strokeOpacity={strokeOpacity}
            strokeWidth={isSelected ? 2 : 1}
            className="transition-all duration-300"
          />
        );
      })}
    </svg>
  );
}

export default function PartyRanking({ parties }: { parties: PartyScore[] }) {
  const [selectedParty, setSelectedParty] = useState<string | null>(null);
  const [expandedParty, setExpandedParty] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      {/* Radar Chart */}
      <div className="glass p-6 lg:col-span-1">
        <h3 className="text-xs uppercase tracking-[0.15em] text-foreground-muted mb-4">
          Perfil comparatiu
        </h3>
        <RadarChart parties={parties} selectedParty={selectedParty} />
        <div className="flex flex-wrap gap-2 mt-4 justify-center">
          {parties.map((p) => (
            <button
              key={p.party}
              onClick={() =>
                setSelectedParty(selectedParty === p.party ? null : p.party)
              }
              className={`text-xs px-2.5 py-1 rounded-full transition-all duration-200 ${
                selectedParty === p.party
                  ? "glass-pill-active"
                  : "glass-pill hover:bg-foreground/5"
              }`}
            >
              {p.party}
            </button>
          ))}
        </div>
      </div>

      {/* Party Cards */}
      <div className="lg:col-span-2 space-y-3">
        {parties.map((p, idx) => (
          <div
            key={p.party}
            className={`glass glass-hover p-4 sm:p-5 cursor-pointer transition-all duration-200 ${
              selectedParty === p.party ? "ring-2 ring-primary/30" : ""
            }`}
            onClick={() => {
              setSelectedParty(selectedParty === p.party ? null : p.party);
              setExpandedParty(expandedParty === p.party ? null : p.party);
            }}
            onMouseEnter={() => setSelectedParty(p.party)}
            onMouseLeave={() => setSelectedParty(null)}
          >
            <div className="flex items-center gap-4">
              {/* Rank */}
              <span className="font-mono text-2xl font-bold text-foreground-subtle w-8 text-right tabular-nums">
                {idx + 1}
              </span>

              {/* Score */}
              <div
                className={`w-14 h-14 rounded-xl flex flex-col items-center justify-center ${scoreBg(p.idx_menjometre)}`}
              >
                <span
                  className="font-mono text-lg font-bold tabular-nums"
                  style={{ color: scoreColor(p.idx_menjometre) }}
                >
                  {p.idx_menjometre.toFixed(0)}
                </span>
                <span className="text-[8px] uppercase tracking-wider text-foreground-muted">
                  {scoreLabel(p.idx_menjometre)}
                </span>
              </div>

              {/* Party name + meta */}
              <div className="flex-1 min-w-0">
                <h3 className="font-heading text-lg font-semibold truncate">
                  {p.party}
                </h3>
                <div className="flex items-center gap-3 text-xs text-foreground-muted">
                  <span>N={p.politician_count}</span>
                  <span className="text-foreground-subtle">·</span>
                  <span>{p.pct_highlighted.toFixed(0)}% destacats</span>
                  <span className="text-foreground-subtle">·</span>
                  <span>Mediana {p.median_years_in_office.toFixed(1)} anys</span>
                </div>
              </div>

              {/* Dimension bars */}
              <div className="hidden sm:flex items-center gap-1.5">
                {(
                  [
                    "idx_professionalization",
                    "idx_enrichment",
                    "idx_influence",
                    "idx_opacity",
                  ] as const
                ).map((dim) => (
                  <div key={dim} className="w-12">
                    <div className="text-[7px] uppercase tracking-wider text-foreground-subtle text-center mb-0.5">
                      {DIMENSION_LABELS[dim].label.slice(0, 4)}.
                    </div>
                    <div className="h-1.5 rounded-full bg-foreground/5 overflow-hidden">
                      <div
                        className="h-full rounded-full gauge-animate"
                        style={{
                          width: `${p[dim]}%`,
                          backgroundColor: scoreColor(p[dim]),
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Expanded detail */}
            {expandedParty === p.party && (
              <div className="mt-4 pt-4 border-t border-foreground/5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                {(
                  [
                    "idx_professionalization",
                    "idx_enrichment",
                    "idx_influence",
                    "idx_opacity",
                  ] as const
                ).map((dim) => (
                  <div key={dim}>
                    <div className="text-foreground-muted uppercase tracking-[0.1em] mb-1">
                      {DIMENSION_LABELS[dim].label}
                    </div>
                    <div
                      className="font-mono text-xl font-bold tabular-nums"
                      style={{ color: scoreColor(p[dim]) }}
                    >
                      {p[dim].toFixed(0)}
                    </div>
                    <div className="text-foreground-subtle mt-0.5">
                      {DIMENSION_LABELS[dim].description}
                    </div>
                  </div>
                ))}
                <div className="col-span-2 sm:col-span-4 grid grid-cols-3 gap-3 mt-2 pt-2 border-t border-foreground/5">
                  <div>
                    <span className="text-foreground-muted">Mediana sou</span>
                    <div className="font-mono tabular-nums">
                      {p.median_salary > 0
                        ? `${(p.median_salary / 1000).toFixed(0)}K EUR`
                        : "—"}
                    </div>
                  </div>
                  <div>
                    <span className="text-foreground-muted">Efecte càrrec</span>
                    <div className="font-mono tabular-nums">
                      {p.median_efecte_ratio > 0
                        ? `×${p.median_efecte_ratio.toFixed(1)}`
                        : "—"}
                    </div>
                  </div>
                  <div>
                    <span className="text-foreground-muted">Vincles/càpita</span>
                    <div className="font-mono tabular-nums">
                      {p.private_ties_per_capita.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
