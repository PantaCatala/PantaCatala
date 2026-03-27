"use client";

import { useState } from "react";

interface AppointedData {
  party: string;
  count: number;
  total_salary: number | null;
}

interface Props {
  data: AppointedData[];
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
  CiU: "#002E6D",
  CDC: "#002E6D",
  JxCat: "#00A6B6",
  JxSí: "#FFB81C",
  PDeCAT: "#00496E",
};

function formatPct(n: number): string {
  if (n >= 10) return `${Math.round(n)}%`;
  if (n >= 1) return `${n.toFixed(1)}%`;
  return "<1%";
}

function formatSalary(amount: number): string {
  if (amount >= 1_000_000)
    return `${(amount / 1_000_000).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} M €`;
  if (amount >= 1_000)
    return `${(amount / 1_000).toLocaleString("ca-ES", { maximumFractionDigits: 0 })} K €`;
  return `${amount.toLocaleString("ca-ES")} €`;
}

export function AppointedByPartyDonut({ data }: Props) {
  const [hovered, setHovered] = useState<string | null>(null);

  const sorted = [...data].sort((a, b) => b.count - a.count);
  const total = sorted.reduce((s, p) => s + p.count, 0);
  const totalSalary = sorted.reduce((s, p) => s + (p.total_salary ?? 0), 0);
  if (total === 0) return null;

  const size = 280;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 120;
  const innerR = 72;

  let cumAngle = -90;
  const arcs = sorted.map((p) => {
    const pct = p.count / total;
    const angle = pct * 360;
    const startAngle = cumAngle;
    cumAngle += angle;
    return { ...p, pct, startAngle, angle };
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
          <text
            x={cx}
            y={cy - 14}
            textAnchor="middle"
            className="fill-foreground"
            style={{ fontSize: "36px", fontWeight: 700, fontFamily: "var(--font-heading, Georgia, serif)" }}
          >
            {hoveredData ? hoveredData.count : total}
          </text>
          <text
            x={cx}
            y={cy + 10}
            textAnchor="middle"
            className="fill-foreground-subtle"
            style={{ fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.12em" }}
          >
            {hoveredData ? hoveredData.party : "nomenaments actius"}
          </text>
          <text
            x={cx}
            y={cy + 28}
            textAnchor="middle"
            className="fill-foreground-muted"
            style={{ fontSize: "11px", fontFamily: "var(--font-mono, monospace)" }}
          >
            {hoveredData
              ? (hoveredData.total_salary ? formatSalary(hoveredData.total_salary) : "—")
              : formatSalary(totalSalary)}
          </text>
          <text
            x={cx}
            y={cy + 42}
            textAnchor="middle"
            className="fill-foreground-subtle"
            style={{ fontSize: "9px", textTransform: "uppercase", letterSpacing: "0.1em" }}
          >
            nòmina anual
          </text>
        </svg>
      </div>

      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 min-w-0">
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
              <span className="text-sm font-medium truncate flex-1 min-w-0">
                {arc.party}
              </span>
              <span className="text-sm tabular-nums text-foreground-muted whitespace-nowrap">
                {arc.count}
                <span className="text-xs text-foreground-subtle ml-1">
                  ({formatPct(arc.pct * 100)})
                </span>
              </span>
              {arc.total_salary != null && arc.total_salary > 0 && (
                <span className="text-xs tabular-nums text-foreground-subtle whitespace-nowrap ml-2">
                  {formatSalary(arc.total_salary)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
