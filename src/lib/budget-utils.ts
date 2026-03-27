/**
 * Shared utilities for budget/pressupostos components.
 * Extracted to avoid duplication between server and client components.
 */

/** Normalize long department names to short display names */
export function shortDeptName(name: string): string {
  return name
    .replace("Educació i Formació Professional", "Educació")
    .replace("Particip. Ens Locals de Cat. Ing.Estat", "Ens Locals")
    .replace("Territori, Habitatge i Transició Ecol.", "Territori")
    .replace("Interior i Seguretat Pública", "Interior")
    .replace("Drets Socials i Inclusió", "Drets Socials")
    .replace("Recerca i Universitats", "Recerca i Univ.")
    .replace("Justícia i Qualitat Democràtica", "Justícia")
    .replace("Agricultura, Ramaderia, Pesca i Aliment.", "Agricultura")
    .replace("Unió Europea i Acció Exterior", "Exterior")
    .replace("Despeses de Diversos Departaments", "Diversos Dpts.")
    .replace("Empresa i Treball", "Empresa")
    .replace("Economia i Finances", "Economia")
    .replace("Igualtat i Feminisme", "Igualtat")
    .replace("Política Lingüística", "Política Ling.")
    // Historical department names
    .replace("Ensenyament", "Educació")
    .replace("Benestar Social i Família", "Drets Socials")
    .replace("Treball, Afers Socials i Famílies", "Drets Socials")
    .replace("Economia i Coneixement", "Economia");
}

/** Department colors — shared between hero, sankey, and other components */
export const DEPT_COLORS = [
  "#E8342E", "#2563EB", "#059669", "#D97706", "#7C3AED",
  "#0891B2", "#DB2777", "#65A30D", "#C2410C", "#6366F1", "#9CA3AF",
];

/** Efficiency score color by threshold */
export function scoreColor(score: number): string {
  if (score < 25) return "#059669";
  if (score < 50) return "#D97706";
  if (score < 75) return "#E8342E";
  return "#991B1B";
}
