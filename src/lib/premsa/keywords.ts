/**
 * Press/media entity and grant matching definitions.
 * Single boolean tag (no sub-topics).
 */

/**
 * Normalized name fragments for known Catalan/Spanish media entities.
 * All lowercase, no diacritics.
 *
 * CAUTION: Every entry is a substring match against the full entity name.
 * Use specific-enough strings to avoid false positives on common words
 * (e.g. "diari segre" not "segre", "rba " with trailing space, etc.).
 */
export const PREMSA_ENTITY_KEYWORDS: string[] = [
  // Newspapers
  "diari ara",
  "la vanguardia",
  "el periodico",
  "el punt avui",
  "diari segre",
  "segre, s.l",
  "regio7",
  "diari de girona",
  "diari de tarragona",
  "la manyana",
  "el 9 nou",
  "el temps",
  "diari mes",
  "diari el mon",
  "el mon diari",
  "el vallenc",
  "el 3 de vuit",
  "cronica global",
  "tot sant cugat",
  // Digital
  "vilaweb",
  "naciodigital",
  "nacio digital",
  "elnacional",
  "el nacional publicacions",
  "la directa sccl",
  "critic,",
  "el critic",
  "revista critic",
  "media.cat",
  "catainfo",
  // Broadcast
  "corporacio catalana de mitjans",
  "televisio de catalunya",
  "catalunya radio",
  "beteve",
  "barcelona televisio",
  "8tv",
  "xarxa audiovisual local",
  "xarxa de comunicacio local",
  "rac1",
  "rac 1",
  "radiocat",
  "lleida televisio",
  "canal reus",
  // Agencies
  "agencia catalana de noticies",
  "europa press",
  "agencia efe",
  // Groups
  "grup godo",
  "grupo godo",
  "grup zeta",
  "prensa iberica",
  "hermes comunicacions",
  "grup flaix",
  "comunicacio 21",
  "comunicacio21",
  "rba contenidos",
  "rba revistas",
  "rba libros",
  "ediciones rba",
  "rba editores",
];

/**
 * Grant purpose keywords that indicate press/media funding.
 * All lowercase, no diacritics.
 */
export const PREMSA_PURPOSE_KEYWORDS: string[] = [
  "premsa",
  "prensa",
  "mitjans de comunicacio",
  "medios de comunicacion",
  "periodisme",
  "periodismo",
  "subvencio a mitjans",
  "ajut a mitjans",
  "pluralitat informativa",
  "foment del periodisme",
  "premsa digital",
  "premsa escrita",
  "mitjans audiovisuals",
];

/**
 * Normalize text for keyword matching:
 * lowercase, strip diacritics (NFD), remove Catalan punt volat (·)
 */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u00B7/g, "");
}

/**
 * Check if an entity name matches known press/media entities.
 */
export function isPremsaEntity(entityName: string): boolean {
  const normalized = normalizeText(entityName);
  return PREMSA_ENTITY_KEYWORDS.some((kw) => normalized.includes(kw));
}

/**
 * Check if a grant purpose text matches press/media keywords.
 */
export function isPremsaGrant(purposeText: string): boolean {
  const normalized = normalizeText(purposeText);
  return PREMSA_PURPOSE_KEYWORDS.some((kw) => normalized.includes(kw));
}
