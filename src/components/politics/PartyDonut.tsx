"use client";

import { useState } from "react";

interface PartyData {
  party: string;
  politician_count: number;
  active_count: number;
}

interface Props {
  parties: PartyData[];
}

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
  "JxSí": "#FFB81C",
  PDeCAT: "#00496E",
};

function formatPct(n: number): string {
  if (n >= 10) return `${Math.round(n)}%`;
  if (n >= 1) return `${n.toFixed(1)}%`;
  return "<1%";
}

export function PartyDonut({ parties }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);

  // Only active (current legislature) politicians
  const sorted = [...parties]
    .filter((p) => p.active_count > 0)
    .sort((a, b) => b.active_count - a.active_count);

  const total = sorted.reduce((s, p) => s + p.active_count, 0);
  if (total === 0) return null;

  // SVG donut — larger
  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 120;
  const innerR = 72;

  // Build arcs
  let cumAngle = -90;
  const arcs = sorted.map((p) => {
    const count = p.active_count;
    const pct = count / total;
    const angle = pct * 360;
    const startAngle = cumAngle;
    cumAngle += angle;
    return { ...p, count, pct, startAngle, angle };
  });

  function polarToCartesian(angle: number, r: number) {
    const rad = (angle * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function arcPath(startAngle: number, endAngle: number, outer: number, inner: number) {
    const s1 = polarToCartesian(startAngle, outer);
    const e1 = polarToCartesian(endAngle, outer);
    const s2 = polarToCartesian(endAngle, inner);
    const e2 = polarToCartesian(startAngle, inner);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;
    return `M ${s1.x} ${s1.y} A ${outer} ${outer} 0 ${largeArc} 1 ${e1.x} ${e1.y} L ${s2.x} ${s2.y} A ${inner} ${inner} 0 ${largeArc} 0 ${e2.x} ${e2.y} Z`;
  }

  const hoveredData = hovered ? arcs.find((a) => a.party === hovered) : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-8">
      {/* Donut SVG */}
      <div className="flex-shrink-0">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="drop-shadow-sm"
        >
          {arcs.map((arc) => {
            const color = PARTY_COLORS[arc.party] || "#9CA3AF";
            const isHovered = hovered === arc.party;
            const gap = 0.8;
            const d = arcPath(
              arc.startAngle + gap,
              arc.startAngle + arc.angle - gap,
              isHovered ? outerR + 5 : outerR,
              innerR
            );
            return (
              <path
                key={arc.party}
                d={d}
                fill={color}
                opacity={hovered && !isHovered ? 0.3 : 0.85}
                stroke="white"
                strokeWidth={1.5}
                className="transition-all duration-200 cursor-pointer"
                onMouseEnter={() => setHovered(arc.party)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
          {/* Center text */}
          <text
            x={cx}
            y={cy - 8}
            textAnchor="middle"
            className="fill-foreground"
            style={{ fontSize: "36px", fontWeight: 700, fontFamily: "var(--font-heading, Georgia, serif)" }}
          >
            {hoveredData ? hoveredData.count : total}
          </text>
          <text
            x={cx}
            y={cy + 16}
            textAnchor="middle"
            className="fill-foreground-subtle"
            style={{ fontSize: "12px", textTransform: "uppercase", letterSpacing: "0.12em" }}
          >
            {hoveredData ? hoveredData.party : "càrrecs actius"}
          </text>
        </svg>
      </div>

      {/* Legend */}
      <div className="flex-1 grid grid-cols-2 gap-x-6 gap-y-2 min-w-0">
        {arcs.map((arc) => {
          const color = PARTY_COLORS[arc.party] || "#9CA3AF";
          const isHovered = hovered === arc.party;
          return (
            <div
              key={arc.party}
              className={`flex items-center gap-2.5 py-1.5 px-2 rounded cursor-pointer transition-colors ${
                isHovered ? "bg-foreground/5" : ""
              }`}
              onMouseEnter={() => setHovered(arc.party)}
              onMouseLeave={() => setHovered(null)}
            >
              <span
                className="w-3.5 h-3.5 rounded-sm flex-shrink-0"
                style={{ backgroundColor: color, opacity: 0.85 }}
              />
              <span className="text-sm font-medium truncate">
                {arc.party}
              </span>
              <span className="text-sm tabular-nums text-foreground-muted ml-auto whitespace-nowrap">
                {arc.count}
                <span className="text-xs text-foreground-subtle ml-1">
                  ({formatPct(arc.pct * 100)})
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
