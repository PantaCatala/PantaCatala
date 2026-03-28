import type { ScoreCategory, ScoreCategoryInfo } from "@/types";

// ============================================================
// Score categories
// ============================================================

export const SCORE_CATEGORIES: ScoreCategoryInfo[] = [
  {
    key: "baix",
    label: "Low",
    labelCa: "Baix",
    color: "text-score-baix",
    bgColor: "bg-score-baix",
    min: 0,
    max: 25,
  },
  {
    key: "moderat",
    label: "Moderate",
    labelCa: "Moderat",
    color: "text-score-moderat",
    bgColor: "bg-score-moderat",
    min: 26,
    max: 50,
  },
  {
    key: "alt",
    label: "High",
    labelCa: "Alt",
    color: "text-score-alt",
    bgColor: "bg-score-alt",
    min: 51,
    max: 75,
  },
  {
    key: "molt-alt",
    label: "Very high",
    labelCa: "Molt alt",
    color: "text-score-molt-alt",
    bgColor: "bg-score-molt-alt",
    min: 76,
    max: 100,
  },
];

export function getScoreCategory(score: number): ScoreCategoryInfo {
  if (score <= 25) return SCORE_CATEGORIES[0];
  if (score <= 50) return SCORE_CATEGORIES[1];
  if (score <= 75) return SCORE_CATEGORIES[2];
  return SCORE_CATEGORIES[3];
}

// ============================================================
// Formatters
// ============================================================

export function formatEuros(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "-" : "";
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    const formatted = m >= 1_000
      ? Math.round(m).toLocaleString("ca-ES")
      : m.toFixed(2).replace(".", ",");
    return `${sign}${formatted}\u00A0M\u00A0\u20AC`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(2).replace(".", ",")}K\u00A0\u20AC`;
  }
  return `${sign}${abs.toFixed(2)}\u00A0\u20AC`;
}

export function formatEurosExact(amount: number): string {
  return new Intl.NumberFormat("ca-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/** Chart-friendly format: "1,00 M €", "12,34K €" — always 2 decimals */
export function formatEurosChart(amount: number): string {
  if (amount >= 1_000_000) {
    const m = amount / 1_000_000;
    const decimals = m >= 100 ? 0 : 2;
    const formatted = new Intl.NumberFormat("ca-ES", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(m);
    return `${formatted}\u00A0M\u00A0\u20AC`;
  }
  if (amount >= 1_000) {
    const k = amount / 1_000;
    return `${new Intl.NumberFormat("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(k)}K\u00A0\u20AC`;
  }
  if (amount === 0) return "0 \u20AC";
  return `${Math.round(amount)}\u00A0\u20AC`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat("ca-ES").format(n);
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("ca-ES", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function formatScore(score: number): string {
  return score.toFixed(1);
}

// ============================================================
// Chart helpers
// ============================================================

/** Compute round Y-axis ticks (e.g. 0, 5M, 10M, 15M instead of 0, 3.28M, 6.55M, 9.83M) */
export function niceYTicks(maxVal: number, targetSteps = 4): { ticks: number[]; niceMax: number } {
  if (maxVal <= 0) return { ticks: [0], niceMax: 0 };

  const rawStep = maxVal / targetSteps;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  let niceNum: number;
  if (normalized <= 1) niceNum = 1;
  else if (normalized <= 2) niceNum = 2;
  else if (normalized <= 2.5) niceNum = 2.5;
  else if (normalized <= 5) niceNum = 5;
  else niceNum = 10;

  const niceStep = niceNum * magnitude;
  const niceMax = Math.ceil(maxVal / niceStep) * niceStep;

  const ticks: number[] = [];
  for (let v = 0; v <= niceMax; v += niceStep) {
    ticks.push(v);
  }
  return { ticks, niceMax };
}

// ============================================================
// Helpers
// ============================================================

export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}

export function generateTrackingCode(): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // Excludes 0/O/1/I/L
  const part = () =>
    Array.from({ length: 4 }, () =>
      chars[Math.floor(Math.random() * chars.length)]
    ).join("");
  return `MNJ-${part()}-${part()}`;
}
