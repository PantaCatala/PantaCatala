/**
 * Maps party acronyms to entity slugs in the DB.
 *
 * IMPORTANT: Parliamentary group names != entity names in DB.
 * This mapping must be maintained manually as parties change names
 * or new parties appear.
 *
 * To find entity slugs for parties:
 *   SELECT slug, name FROM entities WHERE is_partit_sindicat = true ORDER BY name;
 */

export const PARTY_ENTITY_SLUG: Record<string, string> = {
  // Verified against: SELECT slug, name FROM entities WHERE is_partit_sindicat = true;
  'PSC': 'PART-SOC-CATALUNYA-PSC-PSOE',
  'Junts': 'JUNTS-PER-CATALUNYA',
  'ERC': 'ESQUERRA-REPUBLICANA-DE-CATALUNYA',
  'PP': 'PARTIDO-POPULAR-DE-CATALUNYA',
  'VOX': 'VOX',
  'Comuns': 'CATALUNYA-EN-COMU',
  'CUP': 'CANDIDATURA-D-UNITAT-POPULAR',
  'Aliança Catalana': 'ALIANCA-CATALANA',
  'Cs': 'CIUTADANS-PARTIDO-DE-LA-CIUDADANIA',
  'Mixt': '', // Mixed group — no single entity

  // Historical parties
  'CiU': '',   // Dissolved — no entity in DB
  'CDC': '',   // Dissolved — no entity in DB
  'ICV': '',   // Dissolved — no entity in DB
  'PDeCAT': 'PARTIT-DEMOCRATA-EUROPEU-CATALA',
};

/** Known party logos in /public/parties/ */
export const PARTY_LOGOS: Record<string, string> = {
  PSC: "/parties/PSC.png",
  ERC: "/parties/ERC.png",
  Junts: "/parties/Junts.png",
  PP: "/parties/PP.png",
  VOX: "/parties/VOX.png",
  Comuns: "/parties/Comuns.png",
  CUP: "/parties/CUP.png",
  Cs: "/parties/Cs.png",
  CiU: "/parties/CiU.png",
  CDC: "/parties/CDC.png",
  JxCat: "/parties/JxCat.png",
  "JxSí": "/parties/JxSi.png",
  PDeCAT: "/parties/PDeCAT.png",
  CM: "/parties/CM.png",
};

/**
 * Peer group classification for scoring.
 * Maps politician positions/roles to peer group names.
 */
export const PEER_GROUPS: Record<string, string> = {
  // President
  'President': 'President',
  'President de la Generalitat': 'President',

  // Conseller/a
  'Conseller/a': 'Conseller',
  'Consellera': 'Conseller',
  'Conseller': 'Conseller',

  // Secretari/a General
  'Secretari/ària general': 'Secretari General',
  'Secretari General': 'Secretari General',
  'Secretària General': 'Secretari General',

  // Director/a General
  'Director/a general': 'Director General',
  'Director General': 'Director General',
  'Directora General': 'Director General',

  // Diputat/da
  'Diputat/da': 'Diputat',
  'Diputat': 'Diputat',
  'Diputada': 'Diputat',
};

/**
 * Get peer group for a politician based on position/source.
 */
export function getPeerGroup(position: string | null, source: string): string {
  if (source === 'parlament') return 'Diputat';

  if (!position) return 'Altres alts càrrecs';

  // Exact match
  if (PEER_GROUPS[position]) return PEER_GROUPS[position];

  // Partial match
  const upper = position.toUpperCase();
  if (upper.includes('PRESIDENT') && !upper.includes('VICE')) return 'President';
  if (upper.includes('CONSELLER')) return 'Conseller';
  if (upper.includes('SECRETARI') && upper.includes('GENERAL')) return 'Secretari General';
  if (upper.includes('DIRECTOR') && upper.includes('GENERAL')) return 'Director General';
  if (upper.includes('DIPUTAT') || upper.includes('DIPUTADA')) return 'Diputat';
  if (upper.includes('REGIDOR') || upper.includes('ALCALD')) return 'Regidor/Alcalde';

  return 'Altres alts càrrecs';
}
