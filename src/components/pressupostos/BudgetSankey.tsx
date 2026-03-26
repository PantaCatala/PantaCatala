"use client";

import { useState } from "react";
import { formatEuros } from "@/lib/utils";
import { MobileBudgetAccordion } from "./MobileBudgetAccordion";
import type { SankeyFlowRow } from "@/lib/budget-sankey-data";
import type { DeptEfficiencyScore } from "@/lib/efficiency-scores";
import { shortDeptName, DEPT_COLORS, scoreColor } from "@/lib/budget-utils";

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

// DEPT_COLORS imported from @/lib/budget-utils

const TOP_N_DEPTS = 10;

interface ChapterNode { name: string; total: number; color: string; y: number; h: number; }
interface DeptNode { name: string; total: number; y: number; h: number; }
interface Flow { chapterIdx: number; deptIdx: number; value: number; color: string; sourceY: number; sourceH: number; targetY: number; targetH: number; }

interface Props {
  flows: SankeyFlowRow[];
  sparklines: Record<string, number[]>; // pre-computed server-side, not allFlows
  selectedYear: number;
  efficiencyScores?: DeptEfficiencyScore[];
}

// shortDeptName imported from @/lib/budget-utils
// Note: Sankey adds "*" to "Ens Locals" in the display, not in shortDeptName

function fmtBillions(n: number): string {
  const m = n / 1e6;
  if (m >= 1000) return `${(m / 1000).toFixed(1).replace(".", ",")}K M €`;
  if (m >= 100) return `${Math.round(m).toLocaleString("ca-ES")} M €`;
  if (m >= 1) return `${m.toFixed(0)} M €`;
  return `${m.toFixed(1).replace(".", ",")} M €`;
}

// scoreColor imported from @/lib/budget-utils

export function BudgetSankey({ flows, sparklines, selectedYear, efficiencyScores = [] }: Props) {
  const [hoveredChapter, setHoveredChapter] = useState<string | null>(null);
  const [hoveredDept, setHoveredDept] = useState<string | null>(null);

  const chapterTotals = new Map<string, number>();
  for (const f of flows) chapterTotals.set(f.chapter_group, (chapterTotals.get(f.chapter_group) ?? 0) + f.total);

  const deptTotals = new Map<string, number>();
  for (const f of flows) { const name = shortDeptName(f.department); deptTotals.set(name, (deptTotals.get(name) ?? 0) + f.total); }

  const sortedDepts = [...deptTotals.entries()].sort((a, b) => b[1] - a[1]);
  const topDepts = sortedDepts.slice(0, TOP_N_DEPTS);
  const otherDepts = sortedDepts.slice(TOP_N_DEPTS);
  const othersTotal = otherDepts.reduce((s, [, v]) => s + v, 0);
  if (othersTotal > 0) topDepts.push([`Altres (${otherDepts.length})`, othersTotal]);

  const chapters = CHAPTER_ORDER.filter(ch => (chapterTotals.get(ch) ?? 0) > 0).map(ch => ({ name: ch, total: chapterTotals.get(ch)!, color: CHAPTER_COLORS[ch] ?? "#9CA3AF" }));
  const grandTotal = chapters.reduce((s, ch) => s + ch.total, 0);
  if (grandTotal === 0) return null;

  const effMap = new Map<string, DeptEfficiencyScore>();
  for (const s of efficiencyScores) { effMap.set(s.department, s); if (s.department === "CCMA (TV3)") effMap.set("CCMA", s); }

  // Chapter breakdown per dept for mobile
  const flowAgg = new Map<string, Map<string, number>>();
  for (const f of flows) {
    const dept = shortDeptName(f.department);
    const finalDept = topDepts.some(([n]) => n === dept) ? dept : `Altres (${otherDepts.length})`;
    if (!flowAgg.has(finalDept)) flowAgg.set(finalDept, new Map());
    const m = flowAgg.get(finalDept)!;
    m.set(f.chapter_group, (m.get(f.chapter_group) ?? 0) + f.total);
  }

  const mobileDepts = topDepts.map(([name, total], i) => ({
    name, total,
    pct: Math.round(total / grandTotal * 100),
    color: DEPT_COLORS[i] ?? "#9CA3AF",
    sparklineValues: sparklines[name.replace("*", "")] ?? [],
    chapters: [...(flowAgg.get(name) ?? new Map()).entries()].map(([n, t]) => ({ name: n, total: t })),
    efficiencyScore: effMap.get(name.replace("*", "").replace("Ens Locals", "")),
  }));

  // SVG layout
  const svgW = 800, svgH = 480, nodeW = 14;
  const leftX = 0, rightX = svgW - nodeW;
  const labelLeftX = nodeW + 6, labelRightX = rightX - 6;
  const gap = 6;
  const usableH = svgH - gap * (Math.max(chapters.length, topDepts.length) - 1);

  let cumY = 0;
  const chapterNodes: ChapterNode[] = chapters.map(ch => { const h = Math.max((ch.total / grandTotal) * usableH, 3); const node = { ...ch, y: cumY, h }; cumY += h + gap; return node; });
  cumY = 0;
  const deptNodes: DeptNode[] = topDepts.map(([name, total]) => { const h = Math.max((total / grandTotal) * usableH, 3); const node = { name, total, y: cumY, h }; cumY += h + gap; return node; });

  const flowPairs: Flow[] = [];
  const chapterOffsets = new Map(chapterNodes.map(ch => [ch.name, ch.y]));
  const deptOffsets = new Map(deptNodes.map(d => [d.name, d.y]));
  const flowMap = new Map<string, number>();
  for (const f of flows) {
    const dept = shortDeptName(f.department);
    const finalDept = topDepts.some(([n]) => n === dept) ? dept : `Altres (${otherDepts.length})`;
    const key = `${f.chapter_group}|${finalDept}`;
    flowMap.set(key, (flowMap.get(key) ?? 0) + f.total);
  }
  for (const ch of chapterNodes) {
    for (const d of deptNodes) {
      const value = flowMap.get(`${ch.name}|${d.name}`) ?? 0;
      if (value <= 0) continue;
      const sourceY = chapterOffsets.get(ch.name)!;
      const sourceH = (value / grandTotal) * usableH;
      const targetY = deptOffsets.get(d.name)!;
      flowPairs.push({ chapterIdx: chapterNodes.indexOf(ch), deptIdx: deptNodes.indexOf(d), value, color: ch.color, sourceY, sourceH, targetY, targetH: sourceH });
      chapterOffsets.set(ch.name, sourceY + sourceH);
      deptOffsets.set(d.name, targetY + sourceH);
    }
  }

  const isFlowHighlighted = (f: Flow) => { if (!hoveredChapter && !hoveredDept) return true; if (hoveredChapter) return chapterNodes[f.chapterIdx].name === hoveredChapter; if (hoveredDept) return deptNodes[f.deptIdx].name === hoveredDept; return true; };
  const isNodeHighlighted = (name: string, side: "left" | "right") => { if (!hoveredChapter && !hoveredDept) return true; if (side === "left") return hoveredChapter === name || (hoveredDept && flowPairs.some(f => deptNodes[f.deptIdx].name === hoveredDept && chapterNodes[f.chapterIdx].name === name)); return hoveredDept === name || (hoveredChapter && flowPairs.some(f => chapterNodes[f.chapterIdx].name === hoveredChapter && deptNodes[f.deptIdx].name === name)); };
  const hasHover = hoveredChapter !== null || hoveredDept !== null;

  return (
    <div data-testid="budget-sankey">
      {/* Desktop */}
      <div className="hidden sm:block">
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto" role="img" aria-label={`Sankey diagram del pressupost ${selectedYear}`}>
          {flowPairs.map((f, i) => {
            const x0 = leftX + nodeW, x1 = rightX, cx = (x0 + x1) / 2;
            const d = `M ${x0} ${f.sourceY} C ${cx} ${f.sourceY}, ${cx} ${f.targetY}, ${x1} ${f.targetY} L ${x1} ${f.targetY + f.targetH} C ${cx} ${f.targetY + f.targetH}, ${cx} ${f.sourceY + f.sourceH}, ${x0} ${f.sourceY + f.sourceH} Z`;
            return <path key={i} d={d} fill={f.color} opacity={hasHover ? (isFlowHighlighted(f) ? 0.5 : 0.05) : 0.3} className="transition-opacity duration-150" />;
          })}
          {chapterNodes.map((ch) => {
            const hl = isNodeHighlighted(ch.name, "left");
            return (
              <g key={ch.name} onMouseEnter={() => setHoveredChapter(ch.name)} onMouseLeave={() => setHoveredChapter(null)} className="cursor-pointer">
                <rect x={leftX} y={ch.y} width={nodeW} height={ch.h} fill={ch.color} opacity={hasHover ? (hl ? 0.9 : 0.15) : 0.8} rx={2} className="transition-opacity duration-150" />
                <text x={labelLeftX} y={ch.y + ch.h / 2} dominantBaseline="central" className="fill-foreground-muted" style={{ fontSize: "11px" }} opacity={hasHover ? (hl ? 1 : 0.3) : 1}>{ch.name}</text>
                <text x={labelLeftX} y={ch.y + ch.h / 2 + 14} dominantBaseline="central" className="fill-foreground-subtle" style={{ fontSize: "9px", fontFamily: "var(--font-mono, monospace)" }} opacity={hasHover ? (hl ? 1 : 0.3) : 1}>{fmtBillions(ch.total)} ({Math.round(ch.total / grandTotal * 100)}%)</text>
              </g>
            );
          })}
          {deptNodes.map((d, i) => {
            const hl = isNodeHighlighted(d.name, "right");
            const eff = effMap.get(d.name.replace("*", ""));
            return (
              <g key={d.name} onMouseEnter={() => setHoveredDept(d.name)} onMouseLeave={() => setHoveredDept(null)} className="cursor-pointer">
                <rect x={rightX} y={d.y} width={nodeW} height={d.h} fill={DEPT_COLORS[i] ?? "#6B7280"} opacity={hasHover ? (hl ? 0.9 : 0.15) : 0.6} rx={2} className="transition-opacity duration-150" />
                <text x={labelRightX} y={d.y + d.h / 2} textAnchor="end" dominantBaseline="central" className="fill-foreground-muted" style={{ fontSize: "11px" }} opacity={hasHover ? (hl ? 1 : 0.3) : 1}>{d.name}</text>
                <text x={labelRightX} y={d.y + d.h / 2 + 14} textAnchor="end" dominantBaseline="central" className="fill-foreground-subtle" style={{ fontSize: "9px", fontFamily: "var(--font-mono, monospace)" }} opacity={hasHover ? (hl ? 1 : 0.3) : 1}>{fmtBillions(d.total)}</text>
                {eff && d.h >= 20 && (
                  <g opacity={hasHover ? (hl ? 1 : 0.3) : 0.85}>
                    <circle cx={rightX + nodeW + 10} cy={d.y + d.h / 2} r={6} fill={scoreColor(eff.score)} opacity={0.2} />
                    <circle cx={rightX + nodeW + 10} cy={d.y + d.h / 2} r={3} fill={scoreColor(eff.score)} />
                  </g>
                )}
              </g>
            );
          })}
        </svg>
        {efficiencyScores.length > 0 && (
          <div className="flex items-center gap-4 mt-2 text-[10px] text-foreground-subtle">
            <span>Eficiència:</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: "#059669" }} /> Eficient</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: "#D97706" }} /> Proporcional</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: "#E8342E" }} /> Ineficient</span>
          </div>
        )}
      </div>
      {/* Mobile */}
      <div className="sm:hidden">
        <MobileBudgetAccordion departments={mobileDepts} grandTotal={grandTotal} selectedYear={selectedYear} />
      </div>
    </div>
  );
}
