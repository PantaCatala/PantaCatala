/**
 * Political parties, parliamentary groups, and trade unions matching definitions.
 * Single boolean tag (no sub-topics).
 */

import { normalizeText } from "../premsa/keywords";

/**
 * Known CIF codes for political parties and trade unions.
 * CIF-based matching is authoritative — no false positives.
 */
export const PARTIT_SINDICAT_CIFS: string[] = [
  // CCOO family
  "G08496606", // CONF.SIND.COM.OB.NAC.CATALUNYA (CCOO principal)
  "G61538187", // Fundacio Pau i Solidaritat CCOO
  "G60130879", // Fundacio Cipriano Garcia CCOO
  // UGT family
  "G08496622", // UNIO GRAL.TREBALLADORS CATALUNYA
  "G78085149", // Federacion Empleados Serv. Publicos UGT
  "G61934782", // Avalot Joves UGT
  "G59936336", // Fundacio Josep Comaposada
];

/**
 * Normalized name fragments for known Catalan/Spanish political parties,
 * parliamentary groups, and labor unions.
 * All lowercase, no diacritics.
 *
 * CAUTION: Every entry is a substring match against the full entity name.
 * Use specific-enough strings to avoid false positives.
 */
export const PARTIT_SINDICAT_ENTITY_KEYWORDS: string[] = [
  // Political parties
  "part soc catalunya psc",
  "junts per catalunya",
  "junts+",
  "candidatura d'unitat popular",
  "esquerra republicana de catalunya",
  "esquerra republ", // ERC abbreviated in DB
  "ciutadans partido",
  "gp ciutadans",
  "en comu podem",
  "catalunya en comu",
  "podemos",
  "partit democrata europeu",
  "solidaritat catalana",
  "unitat aran",
  "partido popular",
  "partit popular",
  "vox",
  "convergencia democratica",
  "unio democratica de catalunya",
  "pdecat",
  "iniciativa per catalunya",

  // Parliamentary / municipal groups
  "grup politic",
  "grup municipal",

  // Labor unions
  "comision obrera",
  "comissio obrera",
  "ccoo",
  "unio general de treballadors",
  "avalot joves ugt",
  "intersindical",
  "confederacio general del treball",
  "conf. treballadors auton",
  "sindicat adm.catalunya",
  "sindicat professional de seguretat",
  "sindicat de periodistes",
  "sindicato enfermeria",
  "sindicat del taxi",
  "sindicat de la imatge",
  "unio sindical de treballadors",
  "federacion de empleadas y empleados de los serv",
  "fundacio pau i solidaritat de ccoo",
  "sindical obrera", // USOC
  "adn sindical", // ADN Sindical
  "alternativa sindical", // ASINPRE
  "representacio obrera", // Plataforma
  "serveis publics ugt", // Federacio UGT
  "sindicat de llogaters", // Sindicat de Llogaters
  "sindicalistes solidaris", // Fundacio Comaposada
  "sindicat d'estudiants", // Sindicat d'Estudiants
  "sindicat estudiants", // variant without apostrophe
];

/**
 * Exclusion keywords — if any appear in the normalized name,
 * skip even if a match keyword hit (irrigation unions, restaurants, etc.).
 */
export const PARTIT_SINDICAT_EXCLUSION_KEYWORDS: string[] = [
  "sindicat de reg",
  "sindicat agricol",
  "sindicat de la sequia",
  "cafe el sindicat",
  "bar restaurant",
  "sindicat de montgai",
  "viatgem junts",
  "juntskiwi",
  "conjunts",
  "avancem junts",
  "compartits",
  "soccoopl",
  // VOX false positives
  "voxel",
  "corvox",
  "revox",
  "vox populi",
  "devox",
  "equivox",
  "cor voxalba", // cor musical
  "demvox",
  "libervox",
  "linguavox",
  "viavox",
  "sigmavox",
  "voxnest",
  "voxprima",
  "vox coaching",
  "vox pop collective",
  // Seccions sindicals (internal union branches, not unions)
  "seccio sindical",
];

/**
 * Check if an entity name (and optionally CIF) matches known political
 * parties or trade unions.
 */
export function isPartitSindicat(
  entityName: string,
  cif?: string | null,
): boolean {
  // CIF match is authoritative
  if (cif && PARTIT_SINDICAT_CIFS.includes(cif)) return true;

  const normalized = normalizeText(entityName);

  // Check exclusions first
  if (
    PARTIT_SINDICAT_EXCLUSION_KEYWORDS.some((kw) => normalized.includes(kw))
  ) {
    return false;
  }

  return PARTIT_SINDICAT_ENTITY_KEYWORDS.some((kw) => normalized.includes(kw));
}
