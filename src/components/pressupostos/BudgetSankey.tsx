"use client";

import { useState } from "react";
import { formatEuros } from "@/lib/utils";
import type { SankeyFlowRow } from "@/lib/budget-sankey-data";

// ── Constants (inlined per code-simplicity review) ────────────────────

const CHAPTER_COLORS: Record<string, string> = {
  "Transferències corrents": "#E8342E",
  "Amortització del deute": "#6B7280",
  "Personal": "#2563EB",
  "Béns i serveis": "#059669",
  "Inversions": "#D97706",
  "Interessos del deute": "#9CA3AF",
  "Actius financers": "#A78BFA",
  "Fons de contingència": "#D1D5DB",
};

const CHAPTER_ORDER = [
  "Transferències corrents",
  "Amortització del deute",
  "Personal",
  "Béns i serveis",
  "Inversions",
  "Interessos del deute",
  "Actius financers",
];

const TOP_N_DEPTS = 10;

// ── Types ─────────────────────────────────────────────────────────────

interface ChapterNode {
  name: string;
  total: number;
  color: string;
  y: number;
  h: number;
}

interface DeptNode {
  name: string;
  total: number;
  y: number;
  h: number;
  isPassThrough: boolean;
}

interface Flow {
  chapterIdx: number;
  deptIdx: number;
  value: number;
  color: string;
  sourceY: number;
  sourceH: number;
  targetY: number;
  targetH: number;
}

interface Props {
  flows: SankeyFlowRow[];
  selectedYear: number;
}

// ── Helpers ───────────────────────────────────────────────────────────

function shortDeptName(name: string): string {
  return name
    .replace("Educació i Formació Professional", "Educació")
    .replace("Particip. Ens Locals de Cat. Ing.Estat", "Ens Locals*")
    .replace("Territori, Habitatge i Transició Ecol.", "Territori")
    .replace("Interior i Seguretat Pública", "Interior")
    .replace("Recerca i Universitats", "Recerca")
    .replace("Justícia i Qualitat Democràtica", "Justícia")
    .replace("Agricultura, Ramaderia, Pesca i Aliment.", "Agricultura")
    .replace("Unió Europea i Acció Exterior", "Exterior")
    .replace("Despeses de Diversos Departaments", "Diversos Dpts.")
    .replace("Empresa i Treball", "Empresa")
    .replace("Drets Socials i Inclusió", "Drets Socials")
    .replace("Economia i Finances", "Economia")
    .replace("Igualtat i Feminisme", "Igualtat")
    .replace("Política Lingüística", "Política Ling.")
    // Historical department names
    .replace("Ensenyament", "Educació")
    .replace("Benestar Social i Família", "Drets Socials")
    .replace("Treball, Afers Socials i Famílies", "Drets Socials")
    .replace("Economia i Coneixement", "Economia");
}

function fmtBillions(n: number): string {
  const m = n / 1e6;
  if (m >= 1000) return `${(m / 1000).toFixed(1).replace(".", ",")}K M €`;
  if (m >= 100) return `${Math.round(m).toLocaleString("ca-ES")} M €`;
  if (m >= 1) return `${m.toFixed(0)} M €`;
  return `${m.toFixed(1).replace(".", ",")} M €`;
}

// ── Component ─────────────────────────────────────────────────────────

export function BudgetSankey({ flows, selectedYear }: Props) {
  const [hoveredChapter, setHoveredChapter] = useState<string | null>(null);
  const [hoveredDept, setHoveredDept] = useState<string | null>(null);

  // ── Data processing ───────────────────────────────────────────────

  // Aggregate by chapter group
  const chapterTotals = new Map<string, number>();
  for (const f of flows) {
    chapterTotals.set(f.chapter_group, (chapterTotals.get(f.chapter_group) ?? 0) + f.total);
  }

  // Aggregate by department
  const deptTotals = new Map<string, number>();
  for (const f of flows) {
    const name = shortDeptName(f.department);
    deptTotals.set(name, (deptTotals.get(name) ?? 0) + f.total);
  }

  // Sort departments, top N + Altres
  const sortedDepts = [...deptTotals.entries()].sort((a, b) => b[1] - a[1]);
  const topDepts = sortedDepts.slice(0, TOP_N_DEPTS);
  const otherDepts = sortedDepts.slice(TOP_N_DEPTS);
  const othersTotal = otherDepts.reduce((s, [, v]) => s + v, 0);
  if (othersTotal > 0) {
    topDepts.push([`Altres (${otherDepts.length})`, othersTotal]);
  }

  // Filter chapters to ordered list
  const chapters = CHAPTER_ORDER
    .filter(ch => (chapterTotals.get(ch) ?? 0) > 0)
    .map(ch => ({ name: ch, total: chapterTotals.get(ch)!, color: CHAPTER_COLORS[ch] ?? "#9CA3AF" }));

  const grandTotal = chapters.reduce((s, ch) => s + ch.total, 0);
  if (grandTotal === 0) return null;

  // ── SVG layout (desktop) ──────────────────────────────────────────

  const svgW = 800, svgH = 480;
  const nodeW = 14;
  const leftX = 0, rightX = svgW - nodeW;
  const labelLeftX = nodeW + 6;
  const labelRightX = rightX - 6;
  const gap = 6;
  const usableH = svgH - gap * (Math.max(chapters.length, topDepts.length) - 1);

  // Position chapter nodes (left)
  let cumY = 0;
  const chapterNodes: ChapterNode[] = chapters.map(ch => {
    const h = Math.max((ch.total / grandTotal) * usableH, 3);
    const node: ChapterNode = { ...ch, y: cumY, h };
    cumY += h + gap;
    return node;
  });

  // Position department nodes (right)
  cumY = 0;
  const deptNodes: DeptNode[] = topDepts.map(([name, total]) => {
    const h = Math.max((total / grandTotal) * usableH, 3);
    const isPassThrough = name.includes("Ens Locals");
    const node: DeptNode = { name, total, y: cumY, h, isPassThrough };
    cumY += h + gap;
    return node;
  });

  // Build flows: for each (chapter, dept) pair
  const flowPairs: Flow[] = [];

  // Track cumulative offsets for source and target
  const chapterOffsets = new Map<string, number>();
  const deptOffsets = new Map<string, number>();
  for (const ch of chapterNodes) chapterOffsets.set(ch.name, ch.y);
  for (const d of deptNodes) deptOffsets.set(d.name, d.y);

  // Aggregate flow values by (chapter, shortDept)
  const flowMap = new Map<string, number>();
  for (const f of flows) {
    const chGroup = f.chapter_group;
    const dept = shortDeptName(f.department);
    // Map departments beyond top N to "Altres"
    const finalDept = topDepts.some(([n]) => n === dept) ? dept : `Altres (${otherDepts.length})`;
    const key = `${chGroup}|${finalDept}`;
    flowMap.set(key, (flowMap.get(key) ?? 0) + f.total);
  }

  for (const ch of chapterNodes) {
    for (const d of deptNodes) {
      const value = flowMap.get(`${ch.name}|${d.name}`) ?? 0;
      if (value <= 0) continue;
      const sourceY = chapterOffsets.get(ch.name)!;
      const sourceH = (value / grandTotal) * usableH;
      const targetY = deptOffsets.get(d.name)!;
      const targetH = sourceH;

      flowPairs.push({
        chapterIdx: chapterNodes.indexOf(ch),
        deptIdx: deptNodes.indexOf(d),
        value,
        color: ch.color,
        sourceY,
        sourceH,
        targetY,
        targetH,
      });

      chapterOffsets.set(ch.name, sourceY + sourceH);
      deptOffsets.set(d.name, targetY + targetH);
    }
  }

  // ── Hover logic ───────────────────────────────────────────────────

  const isFlowHighlighted = (f: Flow) => {
    if (!hoveredChapter && !hoveredDept) return true;
    if (hoveredChapter) return chapterNodes[f.chapterIdx].name === hoveredChapter;
    if (hoveredDept) return deptNodes[f.deptIdx].name === hoveredDept;
    return true;
  };

  const isNodeHighlighted = (name: string, side: "left" | "right") => {
    if (!hoveredChapter && !hoveredDept) return true;
    if (side === "left") return hoveredChapter === name || (hoveredDept && flowPairs.some(f => deptNodes[f.deptIdx].name === hoveredDept && chapterNodes[f.chapterIdx].name === name));
    return hoveredDept === name || (hoveredChapter && flowPairs.some(f => chapterNodes[f.chapterIdx].name === hoveredChapter && deptNodes[f.deptIdx].name === name));
  };

  // ── Render ────────────────────────────────────────────────────────

  const hasHover = hoveredChapter !== null || hoveredDept !== null;

  return (
    <div className="glass p-5 sm:p-6" data-testid="budget-sankey">
      <h2 className="text-base font-heading mb-1">On van els diners?</h2>
      <p className="text-xs text-foreground-muted mb-4">
        Pressupost executat {selectedYear} · {formatEuros(grandTotal)} (capítols 1-7, despesa no financera)
      </p>

      {/* Desktop Sankey */}
      <div className="hidden sm:block">
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto" role="img" aria-label={`Sankey diagram del pressupost ${selectedYear}`}>
          {/* Flow bands */}
          {flowPairs.map((f, i) => {
            const x0 = leftX + nodeW;
            const x1 = rightX;
            const cx = (x0 + x1) / 2;
            const y0top = f.sourceY;
            const y0bot = f.sourceY + f.sourceH;
            const y1top = f.targetY;
            const y1bot = f.targetY + f.targetH;
            const d = `M ${x0} ${y0top} C ${cx} ${y0top}, ${cx} ${y1top}, ${x1} ${y1top} L ${x1} ${y1bot} C ${cx} ${y1bot}, ${cx} ${y0bot}, ${x0} ${y0bot} Z`;
            const highlighted = isFlowHighlighted(f);
            return (
              <path
                key={i}
                d={d}
                fill={f.color}
                opacity={hasHover ? (highlighted ? 0.5 : 0.05) : 0.3}
                className="transition-opacity duration-150"
              />
            );
          })}

          {/* Left nodes (chapters) */}
          {chapterNodes.map((ch) => {
            const highlighted = isNodeHighlighted(ch.name, "left");
            return (
              <g
                key={ch.name}
                onMouseEnter={() => setHoveredChapter(ch.name)}
                onMouseLeave={() => setHoveredChapter(null)}
                className="cursor-pointer"
              >
                <rect
                  x={leftX} y={ch.y} width={nodeW} height={ch.h}
                  fill={ch.color}
                  opacity={hasHover ? (highlighted ? 0.9 : 0.15) : 0.8}
                  rx={2}
                  className="transition-opacity duration-150"
                />
                <text
                  x={labelLeftX} y={ch.y + ch.h / 2}
                  dominantBaseline="central"
                  className="fill-foreground-muted"
                  style={{ fontSize: "10px" }}
                  opacity={hasHover ? (highlighted ? 1 : 0.3) : 1}
                >
                  {ch.name}
                </text>
                <text
                  x={labelLeftX} y={ch.y + ch.h / 2 + 13}
                  dominantBaseline="central"
                  className="fill-foreground-subtle"
                  style={{ fontSize: "9px", fontFamily: "var(--font-mono, monospace)" }}
                  opacity={hasHover ? (highlighted ? 1 : 0.3) : 1}
                >
                  {fmtBillions(ch.total)} ({Math.round(ch.total / grandTotal * 100)}%)
                </text>
              </g>
            );
          })}

          {/* Right nodes (departments) */}
          {deptNodes.map((d) => {
            const highlighted = isNodeHighlighted(d.name, "right");
            return (
              <g
                key={d.name}
                onMouseEnter={() => setHoveredDept(d.name)}
                onMouseLeave={() => setHoveredDept(null)}
                className="cursor-pointer"
              >
                <rect
                  x={rightX} y={d.y} width={nodeW} height={d.h}
                  fill="#6B7280"
                  opacity={hasHover ? (highlighted ? 0.9 : 0.15) : 0.6}
                  rx={2}
                  className="transition-opacity duration-150"
                />
                <text
                  x={labelRightX} y={d.y + d.h / 2}
                  textAnchor="end"
                  dominantBaseline="central"
                  className="fill-foreground-muted"
                  style={{ fontSize: "10px" }}
                  opacity={hasHover ? (highlighted ? 1 : 0.3) : 1}
                >
                  {d.name}
                </text>
                <text
                  x={labelRightX} y={d.y + d.h / 2 + 13}
                  textAnchor="end"
                  dominantBaseline="central"
                  className="fill-foreground-subtle"
                  style={{ fontSize: "9px", fontFamily: "var(--font-mono, monospace)" }}
                  opacity={hasHover ? (highlighted ? 1 : 0.3) : 1}
                >
                  {fmtBillions(d.total)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Mobile: simplified sorted list */}
      <div className="sm:hidden space-y-2">
        {topDepts.map(([name, total]) => {
          const pct = Math.round(total / grandTotal * 100);
          const isEnsLocals = name.includes("Ens Locals");
          return (
            <div key={name} className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex justify-between items-baseline gap-2">
                  <span className={`text-xs truncate ${isEnsLocals ? "text-foreground-subtle" : "text-foreground-muted"}`}>
                    {name}
                  </span>
                  <span className="text-xs tabular-nums text-foreground-subtle flex-shrink-0">
                    {fmtBillions(total)}
                  </span>
                </div>
                <div className="h-1.5 bg-foreground/5 rounded-full mt-1 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: isEnsLocals ? "#9CA3AF" : "#E8342E",
                      opacity: isEnsLocals ? 0.4 : 0.7,
                    }}
                  />
                </div>
              </div>
              <span className="text-[10px] tabular-nums text-foreground-subtle w-7 text-right flex-shrink-0">
                {pct}%
              </span>
            </div>
          );
        })}
      </div>

      {/* Footnote */}
      <p className="text-[10px] text-foreground-subtle mt-4">
        * Ens Locals: participació dels ajuntaments i diputacions en els tributs de l&apos;Estat. La Generalitat fa de pont administratiu.
      </p>
    </div>
  );
}
