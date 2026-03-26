/**
 * Display-friendly title case for Catalan/Spanish names.
 * Handles particles (i, de, del, d', l'), hyphenated names, and apostrophes.
 */

const LOWERCASE_PARTICLES = new Set([
  "i", "de", "del", "dels", "y", "e",
  "la", "las", "los", "el", "les", "als",
]);

function titleCaseWord(word: string): string {
  if (!word) return word;

  // Parenthetical: "(ANJO)" → "(Anjo)"
  const parenMatch = word.match(/^\((.+)\)$/);
  if (parenMatch) return `(${titleCaseWord(parenMatch[1])})`;

  // Hyphenated: "GARCIA-LOPEZ" → "Garcia-Lopez"
  if (word.includes("-")) return word.split("-").map(titleCaseWord).join("-");

  // Apostrophe prefix: D'ALOY → d'Aloy, L'HOSPITALET → l'Hospitalet
  const apoMatch = word.match(/^([DdLlNn])[''\u2019](.+)$/);
  if (apoMatch) {
    return `${apoMatch[1].toLowerCase()}'${apoMatch[2].charAt(0).toUpperCase()}${apoMatch[2].slice(1).toLowerCase()}`;
  }

  const lower = word.toLowerCase();
  if (LOWERCASE_PARTICLES.has(lower)) return lower;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

export function toDisplayCase(name: string): string {
  if (!name) return name;
  const tokens = name.split(/(\s+)/);
  let isFirst = true;
  const result: string[] = [];

  for (const token of tokens) {
    if (/^\s+$/.test(token)) { result.push(token); continue; }
    const converted = titleCaseWord(token);
    if (isFirst) {
      if (LOWERCASE_PARTICLES.has(converted)) {
        result.push(converted.charAt(0).toUpperCase() + converted.slice(1));
      } else {
        result.push(converted);
      }
      isFirst = false;
    } else {
      result.push(converted);
    }
  }
  return result.join("");
}
