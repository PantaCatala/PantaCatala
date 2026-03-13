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
  if (amount >= 1_000_000_000) {
    return `${(amount / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B\u00A0\u20AC`;
  }
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1).replace(/\.0$/, "")}M\u00A0\u20AC`;
  }
  if (amount >= 1_000) {
    return `${(amount / 1_000).toFixed(1).replace(/\.0$/, "")}K\u00A0\u20AC`;
  }
  return `${amount.toFixed(2)}\u00A0\u20AC`;
}

export function formatEurosExact(amount: number): string {
  return new Intl.NumberFormat("ca-ES", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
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
