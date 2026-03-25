/**
 * Efficiency scores per department.
 * Generated: 2026-03-25
 * Formula: score = (cost_ratio / improvement - 0.5) * 50, clamped 0-100
 * ALT = DOLENT (consistent with Menjometre score)
 * All costs in EUR constants 2014 (deflated by IPC Catalunya)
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
  {
    department: "Salut",
    year_base: 2014, year_current: 2025,
    cost_nominal_base: 8895674936, cost_nominal_current: 16047079877,
    cost_real_base: 8895674936, cost_real_current: 12528950560,
    cost_ratio: 1.408, improvement: 1.074, inefficiency: 1.311,
    score: 41,
    metrics: [
      { name: "Assegurats CatSalut", value_base: 7556335, value_current: 8115895, change_pct: 7.4, direction: "up_good", ratio: 1.074 }
    ],
    summary: "Cada euro compra un 24% menys de servei que el 2014",
  },
  {
    department: "Interior",
    year_base: 2014, year_current: 2025,
    cost_nominal_base: 1121321048, cost_nominal_current: 2029934641,
    cost_real_base: 1121321048, cost_real_current: 1584895878,
    cost_ratio: 1.413, improvement: 1.192, inefficiency: 1.185,
    score: 34,
    metrics: [
      { name: "Fets penals resolts", value_base: 156098, value_current: 199016, change_pct: 27.5, direction: "up_good", ratio: 1.275 },
      { name: "Taxa resolució (%)", value_base: 30.65, value_current: 34.18, change_pct: 11.5, direction: "up_good", ratio: 1.115 }
    ],
    summary: "Cada euro compra un 16% menys de servei que el 2014",
  },
  {
    department: "CCMA (TV3)",
    year_base: 2014, year_current: 2024,
    cost_nominal_base: 250000000, cost_nominal_current: 335000000,
    cost_real_base: 250000000, cost_real_current: 269206043,
    cost_ratio: 1.077, improvement: 0.993, inefficiency: 1.084,
    score: 29,
    metrics: [
      { name: "Share audiència TV3 (%)", value_base: 14.2, value_current: 14.1, change_pct: -0.7, direction: "up_good", ratio: 0.993 }
    ],
    summary: "Cada euro compra un 8% menys de servei que el 2014",
  },
  {
    department: "Drets Socials",
    year_base: 2021, year_current: 2024,
    cost_nominal_base: 3323536926, cost_nominal_current: 3710116643,
    cost_real_base: 2993638017, cost_real_current: 2981450211,
    cost_ratio: 0.996, improvement: 1.049, inefficiency: 0.95,
    score: 22,
    metrics: [
      { name: "Persones ateses SSBS", value_base: 1000744, value_current: 1049643, change_pct: 4.9, direction: "up_good", ratio: 1.049 }
    ],
    summary: "Cada euro compra un 5% MÉS de servei que el 2021",
  }
];
