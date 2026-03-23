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
};

type Metric = "massa" | "carrecs";

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}

export function PartyChart({ parties }: Props) {
  const [metric, setMetric] = useState<Metric>("massa");

  // Only active parties
  const active = parties.filter((p) => p.active_count > 0);
  if (active.length === 0) return null;

  // Sort by selected metric
  const sorted = [...active].sort((a, b) =>
    metric === "massa"
      ? b.total_salary_mass - a.total_salary_mass
      : b.active_count - a.active_count
  );

  const getValue = (p: PartyData) =>
    metric === "massa" ? p.total_salary_mass : p.active_count;

  const maxValue = Math.max(...sorted.map(getValue));
  const barCount = sorted.length;

  // SVG dimensions
  const svgWidth = 600;
  const svgHeight = 280;
  const paddingLeft = 10;
  const paddingRight = 10;
  const paddingTop = 30;
  const paddingBottom = 45;
  const chartWidth = svgWidth - paddingLeft - paddingRight;
  const chartHeight = svgHeight - paddingTop - paddingBottom;
  const barGap = Math.max(8, chartWidth / barCount * 0.25);
  const barWidth = (chartWidth - barGap * (barCount + 1)) / barCount;

  return (
    <div>
      <div className="flex items-center justify-end mb-3">
        <div className="flex gap-1">
          <button
            onClick={() => setMetric("massa")}
            className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
              metric === "massa"
                ? "bg-foreground/10 text-foreground font-medium"
                : "text-foreground-muted hover:bg-foreground/5"
            }`}
          >
            Massa salarial
          </button>
          <button
            onClick={() => setMetric("carrecs")}
            className={`px-2.5 py-1 text-[11px] rounded transition-colors cursor-pointer ${
              metric === "carrecs"
                ? "bg-foreground/10 text-foreground font-medium"
                : "text-foreground-muted hover:bg-foreground/5"
            }`}
          >
            Càrrecs actius
          </button>
        </div>
      </div>
      <svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="w-full h-auto"
        role="img"
        aria-label="Distribució per partit"
      >
        {/* Gradient definitions per party */}
        <defs>
          {sorted.map((p) => {
            const color = PARTY_COLORS[p.party] || "#6B7280";
            return (
              <linearGradient
                key={`grad-${p.party}`}
                id={`partyGrad-${p.party}`}
                x1="0"
                y1="1"
                x2="0"
                y2="0"
              >
                <stop offset="0%" stopColor={color} stopOpacity="0.3" />
                <stop offset="100%" stopColor={color} stopOpacity="0.85" />
              </linearGradient>
            );
          })}
        </defs>

        {/* Bars */}
        {sorted.map((p, i) => {
          const value = getValue(p);
          const barHeight =
            maxValue > 0 ? (value / maxValue) * chartHeight : 0;
          const x = paddingLeft + barGap + i * (barWidth + barGap);
          const yBase = paddingTop + chartHeight;

          return (
            <g key={p.party}>
              <rect
                x={x}
                y={yBase - barHeight}
                width={barWidth}
                height={Math.max(barHeight, 2)}
                fill={`url(#partyGrad-${p.party})`}
                rx={3}
              />
              {/* Value label above bar */}
              <text
                x={x + barWidth / 2}
                y={yBase - barHeight - 6}
                textAnchor="middle"
                className="fill-foreground-muted"
                style={{
                  fontSize: "11px",
                  fontFamily: "var(--font-mono, monospace)",
                }}
              >
                {metric === "massa"
                  ? formatEurosChart(value)
                  : formatCompact(value)}
              </text>
              {/* Party label */}
              <text
                x={x + barWidth / 2}
                y={paddingTop + chartHeight + 18}
                textAnchor="middle"
                className="fill-foreground-subtle"
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                }}
              >
                {p.party}
              </text>
              {/* Secondary stat below */}
              <text
                x={x + barWidth / 2}
                y={paddingTop + chartHeight + 32}
                textAnchor="middle"
                className="fill-foreground-subtle"
                style={{
                  fontSize: "9px",
                  fontFamily: "var(--font-mono, monospace)",
                }}
              >
                {metric === "massa"
                  ? `${p.active_count} càrrecs`
                  : formatEurosChart(p.total_salary_mass)}
              </text>
            </g>
          );
        })}

        {/* Baseline */}
        <line
          x1={paddingLeft}
          y1={paddingTop + chartHeight}
          x2={svgWidth - paddingRight}
          y2={paddingTop + chartHeight}
          stroke="rgba(0,0,0,0.08)"
          strokeWidth={1}
        />
      </svg>
    </div>
  );
}

export { PARTY_COLORS };
