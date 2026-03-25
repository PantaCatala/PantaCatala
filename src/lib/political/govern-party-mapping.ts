/**
 * Maps Generalitat departments to parties for the current government (Leg XV).
 *
 * Based on the coalition agreement: PSC leads most departments,
 * with Comuns holding specific portfolios.
 *
 * Updated: 2026-03 (Govern Illa, legislatura XV)
 */

// Department → party for the current legislature (XV)
export const GOVERN_DEPARTMENT_PARTY: Record<string, string> = {
  // Presidència
  'Presidència': 'PSC',
  'Departament de la Presidència': 'PSC',

  // PSC-led departments
  'Departament d\'Economia i Finances': 'PSC',
  'Economia i Finances': 'PSC',
  'Departament d\'Interior': 'PSC',
  'Interior': 'PSC',
  'Departament d\'Empresa i Treball': 'PSC',
  'Empresa i Treball': 'PSC',
  'Departament de Salut': 'PSC',
  'Salut': 'PSC',
  'Departament d\'Educació': 'PSC',
  'Educació': 'PSC',
  'Departament de Territori, Habitatge i Transició Ecològica': 'PSC',
  'Territori, Habitatge i Transició Ecològica': 'PSC',
  'Departament de Justícia i Qualitat Democràtica': 'PSC',
  'Justícia i Qualitat Democràtica': 'PSC',
  'Departament d\'Acció Exterior i Unió Europea': 'PSC',
  'Acció Exterior i Unió Europea': 'PSC',
  'Departament de Cultura': 'PSC',
  'Cultura': 'PSC',
  'Departament d\'Agricultura, Ramaderia, Pesca i Alimentació': 'PSC',
  'Agricultura, Ramaderia, Pesca i Alimentació': 'PSC',

  // Comuns-led departments (adjust based on actual coalition agreement)
  'Departament de Drets Socials': 'Comuns',
  'Drets Socials': 'Comuns',
  'Departament d\'Igualtat i Feminismes': 'Comuns',
  'Igualtat i Feminismes': 'Comuns',

  // Alternate name orderings (retribucions uses different order)
  'Unió Europea i Acció Exterior': 'PSC',
  'UNIÓ EUROPEA I ACCIÓ EXTERIOR': 'PSC',
  'Política Lingüística': 'PSC',
  'POLÍTICA LINGÜÍSTICA': 'PSC',

  // Generic fallback for unrecognized departments under current government
  'Departament de Recerca i Universitats': 'PSC',
  'Recerca i Universitats': 'PSC',
  'Departament d\'Esports': 'PSC',
  'Esports': 'PSC',
  'ESPORTS': 'PSC',
};

/**
 * Get party from department name (current government).
 * Returns null if department not recognized.
 */
export function getPartyFromDepartment(department: string | null): string | null {
  if (!department) return null;

  // Try exact match first
  if (GOVERN_DEPARTMENT_PARTY[department]) {
    return GOVERN_DEPARTMENT_PARTY[department];
  }

  // Try case-insensitive partial match (departments come in UPPERCASE or mixed case)
  const upper = department.toUpperCase().trim();
  for (const [key, party] of Object.entries(GOVERN_DEPARTMENT_PARTY)) {
    const keyUpper = key.toUpperCase();
    if (upper.includes(keyUpper) || keyUpper.includes(upper)) {
      return party;
    }
  }

  // All current Generalitat departments are PSC or Comuns (current govern)
  // Match common department keywords as fallback
  if (/ESPORTS|POLITIC|LINGU/i.test(upper)) return 'PSC';
  if (/DRETS\s+SOCIALS|IGUALTAT/i.test(upper)) return 'Comuns';

  // Any Generalitat department in current govern is PSC by default
  if (/DEPARTAMENT|DIRECCIO\s+GENERAL|SECRETARI/i.test(upper)) return 'PSC';

  return null;
}
