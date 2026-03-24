/**
 * Shared score display utilities for the political scoring system.
 * Canonical thresholds: 80 / 60 / 40 / 20
 *
 * All score-to-color/label mappings should import from here
 * instead of defining local versions.
 */

/** Returns hex color string for inline styles and OG images */
export function scoreHexColor(score: number): string {
  if (score >= 80) return "#E8342E";
  if (score >= 60) return "#E05A00";
  if (score >= 40) return "#D9A825";
  if (score >= 20) return "#6B8E5A";
  return "#2D9B52";
}

/** Returns CSS variable reference for components using CSS custom properties */
export function scoreCssColor(score: number): string {
  if (score >= 80) return "var(--color-score-molt-alt)";
  if (score >= 60) return "var(--color-score-alt)";
  if (score >= 40) return "var(--color-score-moderat)";
  if (score >= 20) return "var(--color-score-mig-baix)";
  return "var(--color-score-baix)";
}

/** Returns Tailwind text + border classes */
export function scoreClasses(score: number): { text: string; border: string } {
  if (score >= 80) return { text: "text-score-molt-alt", border: "border-score-molt-alt" };
  if (score >= 60) return { text: "text-score-alt", border: "border-score-alt" };
  if (score >= 40) return { text: "text-score-moderat", border: "border-score-moderat" };
  if (score >= 20) return { text: "text-score-baix", border: "border-score-baix" };
  return { text: "text-score-baix", border: "border-score-baix" };
}

export function scoreLabel(score: number): string {
  if (score >= 80) return "Molt alt";
  if (score >= 60) return "Alt";
  if (score >= 40) return "Moderat";
  if (score >= 20) return "Mig-baix";
  return "Baix";
}

/**
 * Employer cost multiplier for Catalan public employees (Règim General).
 * SS contributions are capped at base màxima cotització (61,214 EUR/year 2026).
 * Below cap: salary * 1.3215. Above: salary + (61,214 * 0.3215) + solidarity surcharge.
 */
const SS_RATE = 0.3215;
const BASE_MAXIMA = 61_214;
const SOLIDARITY_RATE = 0.01; // simplified solidarity surcharge on excess

export function employerCost(salaryEur: number): number {
  if (salaryEur <= BASE_MAXIMA) {
    return salaryEur * (1 + SS_RATE);
  }
  // SS capped at base maxima + small solidarity surcharge on excess
  return salaryEur + BASE_MAXIMA * SS_RATE + (salaryEur - BASE_MAXIMA) * SOLIDARITY_RATE;
}

/** Format cost with "incl. SS" suffix */
export function formatCostTotal(salaryEur: number): string {
  const cost = employerCost(salaryEur);
  if (cost >= 1_000_000) return `${(cost / 1_000_000).toFixed(1)}M`;
  if (cost >= 1_000) return `${(cost / 1_000).toFixed(0)}K`;
  return `${Math.round(cost)}`;
}
