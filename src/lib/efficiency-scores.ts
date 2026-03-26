/**
 * Efficiency scores per department.
 * Generated: 2026-03-26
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
    unit?: string;
    source_label?: string;
    source_url?: string;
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
    department: "Territori",
    year_base: 2014, year_current: 2024,
    cost_nominal_base: 1517188269, cost_nominal_current: 2504709420,
    cost_real_base: 1517188269, cost_real_current: 2012784812,
    cost_ratio: 1.327, improvement: 0.669, inefficiency: 1.982,
    score: 74,
    metrics: [
      { name: "Accessibilitat al mercat de lloguer", unit: "€/mes (cost promig lloguer)", source_label: "INCASOL / Idescat", source_url: "https://www.idescat.cat/pub/?id=aec&n=805", value_base: 441.7, value_current: 660, change_pct: 49.4, direction: "down_good", ratio: 0.669 }
    ],
    summary: "Cada euro compra un 50% menys de servei que el 2014",
  },
  {
    department: "Educació",
    year_base: 2015, year_current: 2024,
    cost_nominal_base: 4595420446, cost_nominal_current: 7698234687,
    cost_real_base: 4594501546, cost_real_current: 6186302385,
    cost_ratio: 1.346, improvement: 0.995, inefficiency: 1.353,
    score: 43,
    metrics: [
      { name: "Competències bàsiques mates", value_base: 68.1, value_current: 69.8, change_pct: 2.5, direction: "up_good", ratio: 1.025 },
      { name: "Competències bàsiques català", value_base: 76.9, value_current: 75.1, change_pct: -2.3, direction: "up_good", ratio: 0.977 },
      { name: "Competències bàsiques castellà", value_base: 76.5, value_current: 74.2, change_pct: -3, direction: "up_good", ratio: 0.97 },
      { name: "Competències bàsiques ciències", value_base: 67.2, value_current: 67.9, change_pct: 1, direction: "up_good", ratio: 1.01 },
    ],
    summary: "Cada euro compra un 26% menys de servei que el 2015",
  },
  {
    department: "Salut",
    year_base: 2018, year_current: 2023,
    cost_nominal_base: 9956285463, cost_nominal_current: 14351660736,
    cost_real_base: 9579799349, cost_real_current: 11860876641,
    cost_ratio: 1.238, improvement: 1.036, inefficiency: 1.195,
    score: 35,
    metrics: [
      { name: "Assegurats CatSalut", value_base: 7518913, value_current: 7900489, change_pct: 5.1, direction: "up_good", ratio: 1.051 },
      { name: "Dies espera cirurgia", value_base: 145, value_current: 142, change_pct: -2.1, direction: "down_good", ratio: 1.021 }
    ],
    summary: "Cada euro compra un 16% menys de servei que el 2018",
  },
  {
    department: "CCMA (TV3)",
    year_base: 2014, year_current: 2024,
    cost_nominal_base: 227573240, cost_nominal_current: 369985700,
    cost_real_base: 227573240, cost_real_current: 297320556,
    cost_ratio: 1.306, improvement: 1.087, inefficiency: 1.202,
    score: 35,
    metrics: [
      { name: "Share audiència TV3 (%)", value_base: 12.6, value_current: 13.7, change_pct: 8.7, direction: "up_good", ratio: 1.087 }
    ],
    summary: "Cada euro compra un 17% menys de servei que el 2014",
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
    department: "Recerca",
    year_base: 2021, year_current: 2022,
    cost_nominal_base: 1428013006, cost_nominal_current: 1620974594,
    cost_real_base: 1286266443, cost_real_current: 1381198529,
    cost_ratio: 1.074, improvement: 1.003, inefficiency: 1.07,
    score: 29,
    metrics: [
      { name: "Inserció laboral graduats (%)", value_base: 64, value_current: 64.2, change_pct: 0.3, direction: "up_good", ratio: 1.003 }
    ],
    summary: "Cada euro compra un 7% menys de servei que el 2021",
  },
  {
    department: "Drets Socials",
    year_base: 2021, year_current: 2024,
    cost_nominal_base: 3323536926, cost_nominal_current: 3710116643,
    cost_real_base: 2993638017, cost_real_current: 2981450211,
    cost_ratio: 0.996, improvement: 1.184, inefficiency: 0.842,
    score: 17,
    metrics: [
      { name: "Persones ateses SSBS", value_base: 1000744, value_current: 1049643, change_pct: 4.9, direction: "up_good", ratio: 1.049 },
      { name: "Beneficiaris dependència", value_base: 172604, value_current: 230499, change_pct: 33.5, direction: "up_good", ratio: 1.335 }
    ],
    summary: "Cada euro compra un 19% MÉS de servei que el 2021",
  }
];
