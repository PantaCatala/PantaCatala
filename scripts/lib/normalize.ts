/**
 * Canonical name normalization for matching across datasets.
 *
 * - Uppercase + strip diacritics
 * - Keep A-Z and digits
 * - Remove Catalan conjunction "I" as a standalone word
 * - Collapse whitespace
 */
export function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, " ")
    .replace(/\bI\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
