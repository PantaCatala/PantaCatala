/**
 * Political parties, parliamentary groups, and trade unions matching definitions.
 * Single boolean tag (no sub-topics).
 */

import { normalizeText } from "../premsa/keywords";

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
];

/**
 * Check if an entity name matches known political parties or trade unions.
 */
export function isPartitSindicat(entityName: string): boolean {
  const normalized = normalizeText(entityName);

  // Check exclusions first
  if (PARTIT_SINDICAT_EXCLUSION_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return false;
  }

  return PARTIT_SINDICAT_ENTITY_KEYWORDS.some((kw) => normalized.includes(kw));
}
