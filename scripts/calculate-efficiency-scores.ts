/**
 * Calculates efficiency scores per department.
 * Reads: efficiency-data.ts (metrics), budget-sankey-data.ts (costs), ipc-deflators.ts, ccma-metrics.ts
 * Writes: src/lib/efficiency-scores.ts
 *
 * Score: 0-100, ALT = DOLENT (consistent with Menjometre score)
 * Formula: ineficiencia = cost_ratio / improvement, normalized to 0-100
 *
 * Usage: npx tsx scripts/calculate-efficiency-scores.ts [--dry-run]
 */

import { EFFICIENCY_METRICS } from "../src/lib/efficiency-data";
import { SANKEY_FLOWS } from "../src/lib/budget-sankey-data";
import { IPC_DEFLATORS, deflate } from "../src/lib/ipc-deflators";
import { CCMA_METRICS } from "../src/lib/ccma-metrics";

const OUTPUT_FILE = "src/lib/efficiency-scores.ts";

// ── Department budget extraction ──────────────────────────────────────

function getDeptBudgetByYear(deptMatch: string): Map<number, number> {
  const byYear = new Map<number, number>();
  for (const f of SANKEY_FLOWS) {
    if (f.department.includes(deptMatch)) {
      byYear.set(f.year, (byYear.get(f.year) ?? 0) + f.total);
    }
  }
  return byYear;
}

// ── Score calculation ─────────────────────────────────────────────────

interface DeptScore {
  department: string;
  year_base: number;
  year_current: number;
  cost_nominal_base: number;
  cost_nominal_current: number;
  cost_real_base: number;
  cost_real_current: number;
  cost_ratio: number;
  improvement: number;
  inefficiency: number;
  score: number;
  metrics: {
    name: string;
    value_base: number;
    value_current: number;
    change_pct: number;
    direction: "up_good" | "down_good";
    ratio: number;
  }[];
  summary: string;
}

function geometricMean(values: number[]): number {
  if (values.length === 0) return 1;
  const product = values.reduce((p, v) => p * Math.max(v, 0.01), 1);
  return Math.pow(product, 1 / values.length);
}

function calculateDeptScore(
  department: string,
  budgets: Map<number, number>,
  metrics: { name: string; values: Map<number, number>; direction: "up_good" | "down_good" }[],
  forceBaseYear?: number,
): DeptScore | null {
  // Find common year range
  const budgetYears = [...budgets.keys()].sort();
  const metricYears = metrics.flatMap(m => [...m.values.keys()]);
  const allYears = [...new Set([...budgetYears, ...metricYears])].sort();

  if (allYears.length < 2) return null;

  // Find base and current year where budget + ALL metrics have data
  // This ensures we always compare apples-to-apples across all metrics
  let yearBase = forceBaseYear ?? 0, yearCurrent = 0;
  for (const y of allYears) {
    if (budgets.has(y) && metrics.every(m => m.values.has(y))) {
      if (!yearBase) yearBase = y;
      yearCurrent = y;
    }
  }
  // Fallback: if no year has ALL metrics, use years where at least 1 metric exists
  if (!yearBase || yearBase === yearCurrent) {
    yearBase = 0; yearCurrent = 0;
    for (const y of allYears) {
      if (budgets.has(y) && metrics.some(m => m.values.has(y))) {
        if (!yearBase) yearBase = y;
        yearCurrent = y;
      }
    }
  }
  if (!yearBase || yearBase === yearCurrent) return null;

  const costNomBase = budgets.get(yearBase)!;
  const costNomCurrent = budgets.get(yearCurrent)!;
  const costRealBase = deflate(costNomBase, yearBase);
  const costRealCurrent = deflate(costNomCurrent, yearCurrent);
  const costRatio = costRealCurrent / costRealBase;

  // Calculate metric ratios
  const metricResults: DeptScore["metrics"] = [];
  const ratios: number[] = [];

  for (const m of metrics) {
    const vBase = m.values.get(yearBase);
    const vCurrent = m.values.get(yearCurrent);
    if (vBase == null || vCurrent == null || vBase === 0) continue;

    let ratio: number;
    if (m.direction === "up_good") {
      ratio = vCurrent / vBase;
    } else {
      ratio = vBase / vCurrent; // inverted: lower is better
    }

    const changePct = (vCurrent / vBase - 1) * 100;

    metricResults.push({
      name: m.name,
      value_base: Math.round(vBase * 100) / 100,
      value_current: Math.round(vCurrent * 100) / 100,
      change_pct: Math.round(changePct * 10) / 10,
      direction: m.direction,
      ratio: Math.round(ratio * 1000) / 1000,
    });

    ratios.push(ratio);
  }

  if (ratios.length === 0) return null;

  const improvement = geometricMean(ratios);
  const inefficiency = costRatio / improvement;

  // Normalize to 0-100 (ALT = DOLENT)
  // inefficiency 0.5 → 0, 1.0 → 25, 1.5 → 50, 2.0 → 75, 2.5 → 100
  const score = Math.max(0, Math.min(100, Math.round((inefficiency - 0.5) * 50)));

  const costChangePct = Math.round((costRatio - 1) * 100);
  const improvementPct = Math.round((improvement - 1) * 100);
  const euroChange = Math.round((1 - 1 / inefficiency) * 100);

  let summary: string;
  if (euroChange > 0) {
    summary = `Cada euro compra un ${euroChange}% menys de servei que el ${yearBase}`;
  } else if (euroChange < 0) {
    summary = `Cada euro compra un ${Math.abs(euroChange)}% MÉS de servei que el ${yearBase}`;
  } else {
    summary = `El servei es manté proporcional al cost des del ${yearBase}`;
  }

  return {
    department,
    year_base: yearBase,
    year_current: yearCurrent,
    cost_nominal_base: Math.round(costNomBase),
    cost_nominal_current: Math.round(costNomCurrent),
    cost_real_base: Math.round(costRealBase),
    cost_real_current: Math.round(costRealCurrent),
    cost_ratio: Math.round(costRatio * 1000) / 1000,
    improvement: Math.round(improvement * 1000) / 1000,
    inefficiency: Math.round(inefficiency * 1000) / 1000,
    score,
    metrics: metricResults,
    summary,
  };
}

// ── Main ──────────────────────────────────────────────────────────────

function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log("=== Efficiency Score Calculator ===\n");

  const scores: DeptScore[] = [];

  // --- SALUT ---
  const salutBudgets = getDeptBudgetByYear("Salut");
  const salutMetrics = [
    {
      name: "Assegurats CatSalut",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Salut" && m.metric_name === "Assegurats CatSalut")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
    {
      name: "Dies espera cirurgia",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Salut" && m.metric_name === "Dies espera cirurgia")
        .map(m => [m.year, m.metric_value])),
      direction: "down_good" as const,
    },
  ];
  // Base year auto-selected: earliest year where ALL metrics + budget have data
  const salutScore = calculateDeptScore("Salut", salutBudgets, salutMetrics);
  if (salutScore) scores.push(salutScore);

  // --- INTERIOR ---
  const interiorBudgets = getDeptBudgetByYear("Interior");
  const interiorMetrics = [
    {
      name: "Fets penals resolts",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Interior" && m.metric_name === "Fets penals resolts")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
    {
      name: "Taxa resolució (%)",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Interior" && m.metric_name === "Taxa resolució (%)")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
  ];
  const interiorScore = calculateDeptScore("Interior", interiorBudgets, interiorMetrics);
  if (interiorScore) scores.push(interiorScore);

  // --- DRETS SOCIALS ---
  const socialBudgets = getDeptBudgetByYear("Drets Socials");
  // Also check historical name
  const socialBudgets2 = getDeptBudgetByYear("Benestar Social");
  for (const [y, v] of socialBudgets2) {
    if (!socialBudgets.has(y)) socialBudgets.set(y, v);
  }
  const socialMetrics = [
    {
      name: "Persones ateses SSBS",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Drets Socials" && m.metric_name === "Persones ateses SSBS")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
    {
      name: "Beneficiaris dependència",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Drets Socials" && m.metric_name === "Beneficiaris dependència")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
  ];
  const socialScore = calculateDeptScore("Drets Socials", socialBudgets, socialMetrics);
  if (socialScore) scores.push(socialScore);

  // --- CCMA ---
  const ccmaBudgets = new Map(CCMA_METRICS.map(m => [m.year, m.pressupost_nominal]));
  const ccmaMetrics = [{
    name: "Share audiència TV3 (%)",
    values: new Map(CCMA_METRICS.map(m => [m.year, m.share_tv3])),
    direction: "up_good" as const,
  }];
  const ccmaScore = calculateDeptScore("CCMA (TV3)", ccmaBudgets, ccmaMetrics);
  if (ccmaScore) scores.push(ccmaScore);

  // --- EDUCACIÓ ---
  const educacioBudgets = getDeptBudgetByYear("Educació");
  const educacioBudgets2 = getDeptBudgetByYear("Ensenyament");
  for (const [y, v] of educacioBudgets2) {
    if (!educacioBudgets.has(y)) educacioBudgets.set(y, v);
  }
  const educacioMetrics = [
    {
      name: "Competències bàsiques mates",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Educació" && m.metric_name === "Competències bàsiques mates")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
    {
      name: "Competències bàsiques català",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Educació" && m.metric_name === "Competències bàsiques català")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
    {
      name: "Competències bàsiques castellà",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Educació" && m.metric_name === "Competències bàsiques castellà")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
    {
      name: "Competències bàsiques ciències",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Educació" && m.metric_name === "Competències bàsiques ciències")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
    {
      name: "Abandonament escolar (%)",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Educació" && m.metric_name === "Abandonament escolar (%)")
        .map(m => [m.year, m.metric_value])),
      direction: "down_good" as const,
    },
  ];
  const educacioScore = calculateDeptScore("Educació", educacioBudgets, educacioMetrics);
  if (educacioScore) scores.push(educacioScore);

  // --- TERRITORI ---
  const territoriBudgets = getDeptBudgetByYear("Territori");
  const territoriBudgets2 = getDeptBudgetByYear("Sostenibilitat");
  for (const [y, v] of territoriBudgets2) {
    if (!territoriBudgets.has(y)) territoriBudgets.set(y, v);
  }
  const territoriMetrics = [
    {
      name: "Preu lloguer mitjà (€)",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Territori" && m.metric_name === "Preu lloguer mitjà (€)")
        .map(m => [m.year, m.metric_value])),
      direction: "down_good" as const,
    },
    // HPO acabats and FGC passatgers removed — HPO's +100% was masking
    // the housing crisis (lloguer +50%). The rental price is the outcome
    // metric that directly impacts citizens.
  ];
  const territoriScore = calculateDeptScore("Territori", territoriBudgets, territoriMetrics);
  if (territoriScore) scores.push(territoriScore);

  // --- RECERCA ---
  const recercaBudgets = getDeptBudgetByYear("Recerca");
  const recercaMetrics = [
    {
      name: "Inserció laboral graduats (%)",
      values: new Map(EFFICIENCY_METRICS
        .filter(m => m.department === "Recerca" && m.metric_name === "Inserció laboral graduats (%)")
        .map(m => [m.year, m.metric_value])),
      direction: "up_good" as const,
    },
  ];
  const recercaScore = calculateDeptScore("Recerca", recercaBudgets, recercaMetrics);
  if (recercaScore) scores.push(recercaScore);

  // Sort by score descending (worst first, since ALT=DOLENT)
  scores.sort((a, b) => b.score - a.score);

  // Print summary
  console.log("Results:\n");
  for (const s of scores) {
    console.log(`  ${s.department.padEnd(20)} Score: ${String(s.score).padStart(3)}/100  cost_ratio: ${s.cost_ratio.toFixed(2)}  improvement: ${s.improvement.toFixed(2)}  ${s.summary}`);
    for (const m of s.metrics) {
      const arrow = m.change_pct >= 0 ? "↑" : "↓";
      console.log(`    ${m.name.padEnd(25)} ${m.value_base} → ${m.value_current}  ${arrow}${Math.abs(m.change_pct)}%`);
    }
  }

  // Generate TypeScript
  const esc = (s: string) => s.replace(/"/g, '\\"');
  const lines = scores.map(s => {
    const metricsStr = s.metrics.map(m =>
      `      { name: "${esc(m.name)}", value_base: ${m.value_base}, value_current: ${m.value_current}, change_pct: ${m.change_pct}, direction: "${m.direction}", ratio: ${m.ratio} }`
    ).join(",\n");

    return `  {
    department: "${esc(s.department)}",
    year_base: ${s.year_base}, year_current: ${s.year_current},
    cost_nominal_base: ${s.cost_nominal_base}, cost_nominal_current: ${s.cost_nominal_current},
    cost_real_base: ${s.cost_real_base}, cost_real_current: ${s.cost_real_current},
    cost_ratio: ${s.cost_ratio}, improvement: ${s.improvement}, inefficiency: ${s.inefficiency},
    score: ${s.score},
    metrics: [
${metricsStr}
    ],
    summary: "${esc(s.summary)}",
  }`;
  });

  const ts = `/**
 * Efficiency scores per department.
 * Generated: ${new Date().toISOString().split("T")[0]}
 * Formula: score = (cost_ratio / improvement - 0.5) * 50, clamped 0-100
 * ALT = DOLENT (consistent with Menjometre score)
 * All costs in EUR constants ${scores[0]?.year_base ?? 2014} (deflated by IPC Catalunya)
 *
 * DO NOT EDIT MANUALLY — regenerate with: npx tsx scripts/calculate-efficiency-scores.ts
 */

export interface DeptEfficiencyScore {
  department: string;
  year_base: number;
  year_current: number;
  cost_nominal_base: number;
  cost_nominal_current: number;
  cost_real_base: number;
  cost_real_current: number;
  cost_ratio: number;
  improvement: number;
  inefficiency: number;
  score: number;
  metrics: {
    name: string;
    value_base: number;
    value_current: number;
    change_pct: number;
    direction: "up_good" | "down_good";
    ratio: number;
  }[];
  summary: string;
}

export const DEPT_SCORES: DeptEfficiencyScore[] = [
${lines.join(",\n")}
];
`;

  if (isDryRun) {
    console.log("\n--- DRY RUN ---\n");
    console.log(ts.substring(0, 3000));
  } else {
    const { writeFileSync } = require("fs");
    writeFileSync(OUTPUT_FILE, ts, "utf-8");
    console.log(`\nWritten ${OUTPUT_FILE} (${ts.length} chars)`);
  }
}

main();
