/** Sources included in the /politica hub — must mirror politica_sources() in SQL */
export const POLITICA_SOURCES = [
  'parlament', 'retribucions', 'activitats',
  'gobierto', 'directius_publics',
  'historic_consellers', 'wikipedia',
] as const;

/** Resolve effective_party with fallback to party, filtering out "NA" sentinel */
export function resolveParty(effective?: string | null, raw?: string | null): string | null {
  const p = effective ?? raw;
  return p && p !== "NA" ? p : null;
}
