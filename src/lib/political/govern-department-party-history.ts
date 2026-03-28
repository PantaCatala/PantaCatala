/**
 * Historical department→party mappings for each Catalan government.
 *
 * Used to determine which coalition partner was responsible for appointing
 * someone based on: (1) which government was in power (from start_date),
 * and (2) which department the person was assigned to.
 *
 * Sources: Official government composition announcements, coalition agreements.
 * Each government's department names matched against what appears in our data
 * (retribucions, activitats, directius_publics datasets).
 *
 * NOTE: Department names changed between governments. We use keyword matching.
 */

export interface GovernDeptMapping {
  /** Government name (matches governments.name in DB) */
  govern: string;
  /** Start date of this government */
  startDate: string;
  /** End date (null = current) */
  endDate: string | null;
  /** Keywords in department name → party. Checked in order, first match wins.
   * party: null = institutional/independent body, no party attribution. */
  rules: Array<{ keywords: string[]; party: string | null }>;
  /** Default party if no rule matches (majority coalition partner) */
  defaultParty: string;
}

/**
 * Govern Illa (2024-08-12 → present)
 * PSC + Comuns coalition
 * PSC: 12 departments, Comuns: 2 (Drets Socials, Igualtat)
 * Source: govern.cat/salapremsa, coalition agreement 2024
 */
const ILLA: GovernDeptMapping = {
  govern: 'Illa (PSC-Comuns)',
  startDate: '2024-08-10', // Illa sworn in 10 Aug, government formally constituted 12 Aug
  endDate: null,
  rules: [
    // Institutional/independent bodies — no party attribution
    // ATM: multi-admin body (Generalitat + diputacions + AMB), not a department
    { keywords: ['AUTORITAT DEL TRANSPORT', ' ATM'], party: null },
    // Parliamentary oversight bodies
    { keywords: ['SINDICATURA DE COMPTES'], party: null },
    { keywords: ['PROTECCIO DE DADES', 'ACPD'], party: null },
    { keywords: ['MEMORIAL DEMOCRATIC'], party: null },
    // CCMA: board appointed by Parliament (supermajority), not by the government
    { keywords: ['CCMA', 'CORPORACIO CATALANA DE MITJANS'], party: null },
    // Comuns departments
    { keywords: ['DRETS SOCIALS', 'INCLUSIO'], party: 'Comuns' },
    { keywords: ['IGUALTAT', 'FEMINISM'], party: 'Comuns' },
  ],
  defaultParty: 'PSC',
};

/**
 * Govern Aragonès Phase 2: ERC governing ALONE (2022-10-07 → 2024-08-11)
 * After Junts left the coalition on 2022-10-07, ERC controlled ALL departments.
 * New consellers appointed by Aragonès to replace Junts ministers.
 * ALL appointments in this period are ERC's responsibility.
 * Source: elpuntavui.cat, govern.cat (Oct 2022 reshuffle)
 */
const ARAGONES_SOLO: GovernDeptMapping = {
  govern: 'Aragonès (ERC-Junts)',
  startDate: '2022-10-07',
  endDate: '2024-08-09', // Day before Illa's inauguration
  rules: [],
  defaultParty: 'ERC',
};

/**
 * Govern Aragonès Phase 1: ERC + Junts coalition (2021-05-26 → 2022-10-06)
 * 7 departments each.
 * ERC: Presidència, Interior, Educació, Empresa i Treball, Feminismes,
 *      Acció Climàtica i Agricultura, Cultura
 * Junts: Vicepresidència, Economia, Salut, Recerca, Drets Socials,
 *        Acció Exterior, Polítiques Digitals i Territori, Justícia
 * Source: elnacional.cat/ca/politica/acord-erc-junts-conselleries, 3cat.cat/324
 */
const ARAGONES_COALITION: GovernDeptMapping = {
  govern: 'Aragonès (ERC-Junts)',
  startDate: '2021-05-26',
  endDate: '2022-10-06',
  rules: [
    // Junts departments
    { keywords: ['ECONOMIA', 'FINANCES', 'HISENDA'], party: 'Junts' },
    { keywords: ['SALUT'], party: 'Junts' },
    { keywords: ['RECERCA', 'UNIVERSITAT'], party: 'Junts' },
    { keywords: ['DRETS SOCIALS'], party: 'Junts' },
    { keywords: ['ACCIO EXTERIOR', 'EXTERIORS', 'TRANSPARENCIA'], party: 'Junts' },
    { keywords: ['DIGITAL', 'TERRITORI', 'INFRAESTRUCTUR'], party: 'Junts' },
    { keywords: ['JUSTICIA'], party: 'Junts' },
    // ERC departments
    { keywords: ['INTERIOR', 'SEGURETAT'], party: 'ERC' },
    { keywords: ['EDUCACIO', 'FORMACIO'], party: 'ERC' },
    { keywords: ['EMPRESA', 'TREBALL'], party: 'ERC' },
    { keywords: ['FEMINISM', 'IGUALTAT'], party: 'ERC' },
    { keywords: ['CLIMA', 'AGRICULTURA', 'ALIMENTACIO'], party: 'ERC' },
    { keywords: ['CULTURA'], party: 'ERC' },
    { keywords: ['PRESIDENCIA'], party: 'ERC' },
  ],
  defaultParty: 'ERC',
};

/**
 * Govern Torra (2018-05-29 → 2021-05-25)
 * JxCat + ERC coalition
 * JxCat: Presidència, Interior, Salut, Territori, Empresa, Cultura, Drets Socials
 * ERC: Vicepresidència/Economia, Educació, Acció Exterior, Justícia, Agricultura
 * Source: Various news sources, official government composition
 */
const TORRA: GovernDeptMapping = {
  govern: 'Torra (JxCat-ERC)',
  startDate: '2018-05-29',
  endDate: '2021-05-25',
  rules: [
    // ERC departments
    { keywords: ['ECONOMIA', 'FINANCES', 'HISENDA'], party: 'ERC' },
    { keywords: ['EDUCACIO'], party: 'ERC' },
    { keywords: ['ACCIO EXTERIOR', 'EXTERIORS'], party: 'ERC' },
    { keywords: ['JUSTICIA'], party: 'ERC' },
    { keywords: ['AGRICULTURA', 'ALIMENTACIO'], party: 'ERC' },
    // JxCat departments
    { keywords: ['PRESIDENCIA'], party: 'JxCat' },
    { keywords: ['INTERIOR', 'SEGURETAT'], party: 'JxCat' },
    { keywords: ['SALUT'], party: 'JxCat' },
    { keywords: ['TERRITORI', 'HABITATGE', 'SOSTENIBILITAT'], party: 'JxCat' },
    { keywords: ['EMPRESA', 'TREBALL', 'COMERC'], party: 'JxCat' },
    { keywords: ['CULTURA'], party: 'JxCat' },
    { keywords: ['DRETS SOCIALS'], party: 'JxCat' },
    { keywords: ['DIGITAL', 'POLITIC'], party: 'JxCat' },
  ],
  defaultParty: 'JxCat',
};

/**
 * Govern Puigdemont (2016-01-14 → 2018-05-28)
 * JxSí coalition (CDC + ERC)
 * CDC: 7 departments + Presidència
 * ERC: 5 departments + Vicepresidència
 * Source: elpuntavui.cat/2016/01/govern-puigdemont
 */
const PUIGDEMONT: GovernDeptMapping = {
  govern: 'Puigdemont (JxSí)',
  startDate: '2016-01-14',
  endDate: '2018-05-28',
  rules: [
    // ERC departments
    { keywords: ['ECONOMIA', 'FINANCES', 'HISENDA'], party: 'ERC' },
    { keywords: ['ENSENYAMENT', 'EDUCACIO'], party: 'ERC' },
    { keywords: ['AGRICULTURA'], party: 'ERC' },
    { keywords: ['TREBALL', 'SOCIAL'], party: 'ERC' },
    { keywords: ['EXTERIORS', 'EXTERIOR'], party: 'ERC' },
    // CDC departments
    { keywords: ['PRESIDENCIA'], party: 'CDC' },
    { keywords: ['INTERIOR'], party: 'CDC' },
    { keywords: ['SALUT'], party: 'CDC' },
    { keywords: ['TERRITORI', 'SOSTENIBILITAT'], party: 'CDC' },
    { keywords: ['EMPRESA', 'CONEIXEMENT'], party: 'CDC' },
    { keywords: ['CULTURA'], party: 'CDC' },
    { keywords: ['GOVERNACIO'], party: 'CDC' },
    { keywords: ['JUSTICIA'], party: 'CDC' },
  ],
  defaultParty: 'CDC',
};

/**
 * Govern Mas II (2012-12-24 → 2016-01-13)
 * CiU (sole governing party)
 */
const MAS: GovernDeptMapping = {
  govern: 'Mas II (CiU)',
  startDate: '2012-12-24',
  endDate: '2016-01-13',
  rules: [],
  defaultParty: 'CiU',
};

/** All government mappings, ordered most recent first.
 * IMPORTANT: ARAGONES_SOLO must come before ARAGONES_COALITION
 * because we match by date range and the more specific (post-breakup) period
 * must be checked first. */
export const GOVERN_HISTORY: GovernDeptMapping[] = [
  ILLA, ARAGONES_SOLO, ARAGONES_COALITION, TORRA, PUIGDEMONT, MAS
];

/**
 * Given a department name and a date, determine which party controlled
 * that department at that time.
 *
 * Returns the party name or null if the date falls outside known governments.
 */
export function getAppointingParty(
  department: string | null,
  date: string | Date | null
): string | null {
  if (!date) return null;

  const d = typeof date === 'string' ? date : date.toISOString().substring(0, 10);

  // Find the governing period
  const govern = GOVERN_HISTORY.find(
    (g) => d >= g.startDate && (g.endDate === null || d <= g.endDate)
  );
  if (!govern) return null;

  if (!department) return govern.defaultParty;

  // Normalize department for matching
  const upper = department
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip diacritics
    .replace(/[^A-Z\s]/g, ' ');

  // Try rules in order; party: null means institutional/non-attributed body
  for (const rule of govern.rules) {
    for (const kw of rule.keywords) {
      if (upper.includes(kw)) {
        return rule.party; // may be null for institutional bodies
      }
    }
  }

  return govern.defaultParty;
}
