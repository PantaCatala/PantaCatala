/**
 * Shared slugify function for entity name normalization.
 * Used by sync-raisc.ts, sync-contractes.ts, and consolidation scripts.
 * KEEP THIS AS THE SINGLE SOURCE OF TRUTH — do not duplicate.
 */
export function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    // Expand institutional abbreviations before slug generation
    .replace(/\bAJUNT\b\.?\s*/g, "AJUNTAMENT ")
    .replace(/\bAJ\b\.?\s*/g, "AJUNTAMENT ")
    .replace(/\bDIPUT\b\.?\s*/g, "DIPUTACIO ")
    .replace(/\bCONS\b\.?\s*/g, "CONSORCI ")
    .replace(/\bFUND\b\.?\s*/g, "FUNDACIO ")
    .replace(/\bUNIV\b\.?\s*/g, "UNIVERSITAT ")
    .replace(/\bINST\b\.?\s*/g, "INSTITUT ")
    .replace(/\bHOSP\b\.?\s*/g, "HOSPITAL ")
    .replace(/\bASSOC\b\.?\s*/g, "ASSOCIACIO ")
    // Normalize corporate suffixes
    .replace(/\bS\.\s*A\.\s*U\b\.?/g, "SAU")
    .replace(/\bS\.\s*A\b\.?/g, "SA")
    .replace(/\bS\.\s*L\.\s*U\b\.?/g, "SLU")
    .replace(/\bS\.\s*L\b\.?/g, "SL")
    .replace(/\bS\.\s*C\.\s*C\.\s*L\b\.?/g, "SCCL")
    .replace(/\bS\.\s*C\.\s*P\b\.?/g, "SCP")
    .replace(/\bS\.\s*C\b\.?/g, "SC")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
