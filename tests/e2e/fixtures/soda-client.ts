/**
 * SODA API client for cross-verifying portal data against source APIs.
 * Used only in data-accuracy.spec.ts tests.
 */

const RAISC_BASE = "https://analisi.transparenciacatalunya.cat/resource/s9xt-n979.json";
const CONTRACTES_BASE = "https://analisi.transparenciacatalunya.cat/resource/ybgg-dgi6.json";

interface AggregateResult {
  total: number;
  count: number;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA API ${res.status}: ${url}`);
  return res.json() as Promise<T>;
}

/**
 * Get total grant amount and count from RAISC SODA API for a given CIF.
 * Uses SoQL $query parameter for SUM/COUNT aggregation.
 */
export async function getGrantTotalByCif(cif: string): Promise<AggregateResult> {
  const query = encodeURIComponent(
    `SELECT SUM(import_subvenci_pr_stec_ajut::number) AS total, COUNT(*) AS count WHERE cif_beneficiari='${cif}'`
  );
  const url = `${RAISC_BASE}?$query=${query}`;
  const data = await fetchJson<Array<{ total: string; count: string }>>(url);
  if (!data.length) return { total: 0, count: 0 };
  return {
    total: parseFloat(data[0].total) || 0,
    count: parseInt(data[0].count) || 0,
  };
}

/**
 * Get total contract amount (excl. VAT) and count from Contractes.cat SODA API.
 */
export async function getContractTotalByCif(cif: string): Promise<AggregateResult> {
  const query = encodeURIComponent(
    `SELECT SUM(import_adjudicacio_sense::number) AS total, COUNT(*) AS count WHERE identificacio_adjudicatari='${cif}'`
  );
  const url = `${CONTRACTES_BASE}?$query=${query}`;
  const data = await fetchJson<Array<{ total: string; count: string }>>(url);
  if (!data.length) return { total: 0, count: 0 };
  return {
    total: parseFloat(data[0].total) || 0,
    count: parseInt(data[0].count) || 0,
  };
}

/**
 * Get individual grant records from RAISC SODA API.
 */
export async function getGrantsByYear(
  cif: string,
  year: number,
  limit = 10
): Promise<Array<{ import_subvenci_pr_stec_ajut: string; any_de_la_convocat_ria: string; departament_o_entitat_local_d_adscripci_: string }>> {
  const query = encodeURIComponent(
    `SELECT import_subvenci_pr_stec_ajut, any_de_la_convocat_ria, departament_o_entitat_local_d_adscripci_ WHERE cif_beneficiari='${cif}' AND any_de_la_convocat_ria='${year}' ORDER BY import_subvenci_pr_stec_ajut DESC LIMIT ${limit}`
  );
  return fetchJson(`${RAISC_BASE}?$query=${query}`);
}

/**
 * Get most recent grants for a CIF from RAISC SODA API.
 */
export async function getRecentGrants(
  cif: string,
  limit = 3
): Promise<Array<{ import_subvenci_pr_stec_ajut: string; any_de_la_convocat_ria: string; departament_o_entitat_local_d_adscripci_: string }>> {
  const query = encodeURIComponent(
    `SELECT import_subvenci_pr_stec_ajut, any_de_la_convocat_ria, departament_o_entitat_local_d_adscripci_ WHERE cif_beneficiari='${cif}' ORDER BY any_de_la_convocat_ria DESC, import_subvenci_pr_stec_ajut DESC LIMIT ${limit}`
  );
  return fetchJson(`${RAISC_BASE}?$query=${query}`);
}

/**
 * Get individual contract records from Contractes.cat SODA API.
 */
export async function getContractsByYear(
  cif: string,
  year: number,
  limit = 10
): Promise<Array<{ import_adjudicacio_sense: string; any: string; organ_de_contractacio: string }>> {
  const query = encodeURIComponent(
    `SELECT import_adjudicacio_sense, any, organ_de_contractacio WHERE identificacio_adjudicatari='${cif}' AND any='${year}' ORDER BY import_adjudicacio_sense DESC LIMIT ${limit}`
  );
  return fetchJson(`${CONTRACTES_BASE}?$query=${query}`);
}

/**
 * Parse a EUR amount string from the portal (e.g., "1.234.567,89 €" or "1,2 B €").
 * Returns the numeric value in euros.
 */
export function parsePortalAmount(text: string): number {
  const cleaned = text.replace(/[€\s]/g, "").trim();

  // Handle billions suffix: "3,29 B" or "3,29B"
  const billionMatch = cleaned.match(/^([\d,.]+)\s*B$/i);
  if (billionMatch) {
    return parseFloat(billionMatch[1].replace(/\./g, "").replace(",", ".")) * 1_000_000_000;
  }

  // Handle millions suffix: "340 M" or "340M" or "1.500M"
  const millionMatch = cleaned.match(/^([\d,.]+)\s*M$/i);
  if (millionMatch) {
    return parseFloat(millionMatch[1].replace(/\./g, "").replace(",", ".")) * 1_000_000;
  }

  // Handle thousands suffix: "5,3K" or "340K"
  const thousandMatch = cleaned.match(/^([\d,.]+)\s*K$/i);
  if (thousandMatch) {
    return parseFloat(thousandMatch[1].replace(/\./g, "").replace(",", ".")) * 1_000;
  }

  // Standard format: "1.234.567,89"
  return parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
}
