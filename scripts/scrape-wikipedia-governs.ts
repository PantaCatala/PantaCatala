/**
 * scrape-wikipedia-governs.ts
 *
 * Scrapes Wikipedia pages for historical Catalan governments to extract
 * politicians (consellers, secretaris generals, directors generals).
 *
 * Uses the MediaWiki API to fetch parsed HTML, then extracts structured
 * data from tables and lists.
 *
 * Usage:
 *   npx tsx scripts/scrape-wikipedia-governs.ts
 *   npx tsx scripts/scrape-wikipedia-governs.ts --govern=2021-2024  # single govern
 *   npx tsx scripts/scrape-wikipedia-governs.ts --dry-run           # don't write file
 *   npx tsx scripts/scrape-wikipedia-governs.ts --skip-cache        # re-fetch even if cached
 */

import { writeFileSync, readFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const SKIP_CACHE = args.includes("--skip-cache");
const governFlag = args.find((a) => a.startsWith("--govern="));
const ONLY_GOVERN = governFlag ? governFlag.split("=")[1] : null;

const OUT_DIR = join(process.cwd(), "internal", "raw-political-data");
const RAW_DIR = join(OUT_DIR, "wikipedia_governs_raw");
const OUT_FILE = join(OUT_DIR, "wikipedia_governs.json");

// ---------------------------------------------------------------------------
// Govern definitions
// ---------------------------------------------------------------------------
interface GovernDef {
  page: string;
  years: string;
  legislature: number;
  party: string;
  coalition: string[];
  president: string;
}

const GOVERNS: GovernDef[] = [
  {
    page: "Govern_de_Catalunya_2024-2028",
    years: "2024-2028",
    legislature: 15,
    party: "PSC",
    coalition: ["PSC", "Comuns"],
    president: "Salvador Illa",
  },
  {
    page: "Govern_de_Catalunya_2021-2024",
    years: "2021-2024",
    legislature: 14,
    party: "ERC",
    coalition: ["ERC", "Junts"],
    president: "Pere Aragonès",
  },
  {
    page: "Govern_de_Catalunya_2018-2021",
    years: "2018-2021",
    legislature: 13,
    party: "JxCat",
    coalition: ["JxCat", "ERC"],
    president: "Quim Torra",
  },
  {
    page: "Govern_de_Catalunya_2016-2017",
    years: "2016-2017",
    legislature: 11,
    party: "JxSí",
    coalition: ["CDC", "ERC"],
    president: "Carles Puigdemont",
  },
  {
    page: "Govern_de_Catalunya_2012-2016",
    years: "2012-2016",
    legislature: 10,
    party: "CiU",
    coalition: ["CiU"],
    president: "Artur Mas",
  },
  {
    page: "Govern_de_Catalunya_2010-2012",
    years: "2010-2012",
    legislature: 9,
    party: "CiU",
    coalition: ["CiU"],
    president: "Artur Mas",
  },
  {
    page: "Govern_de_Catalunya_2006-2010",
    years: "2006-2010",
    legislature: 8,
    party: "PSC",
    coalition: ["PSC", "ERC", "ICV"],
    president: "José Montilla",
  },
];

// ---------------------------------------------------------------------------
// Department → Party mapping for coalition governments
// ---------------------------------------------------------------------------
// Keywords in department names mapped to coalition partner parties.
// Checked in order; first match wins.
const GOVERN_DEPARTMENT_PARTIES: Record<string, Array<[RegExp, string]>> = {
  "2006-2010": [
    // ERC departments
    [/Governació|Administracions\s+Públiques/i, "ERC"],
    [/Innovació/i, "ERC"],
    [/Universitats|Recerca/i, "ERC"],
    [/Política\s+Territorial|Obres\s+Públiques/i, "ERC"],
    [/Agricultura|Alimentació|Acció\s+Rural/i, "ERC"],
    // ICV departments
    [/Medi\s+Ambient/i, "ICV"],
    [/Habitatge/i, "ICV"],
    [/Relacions\s+Institucionals|Participació/i, "ICV"],
    [/Acció\s+Social|Ciutadania/i, "ICV"],
    // PSC departments (everything else, including):
    [/Presid[eè]ncia/i, "PSC"],
    [/Interior/i, "PSC"],
    [/Economi|Finances/i, "PSC"],
    [/Educació/i, "PSC"],
    [/Salut/i, "PSC"],
    [/Just[ií]cia/i, "PSC"],
    [/Treball|Indústria/i, "PSC"],
    [/Cultura|Mitjans/i, "PSC"],
    [/Comer[çc]/i, "PSC"],
    [/Turisme/i, "PSC"],
  ],
  "2018-2021": [
    // ERC departments
    [/Treball|Afers\s+Socials|Famílies/i, "ERC"],
    [/Territori|Sostenibilitat/i, "ERC"],
    [/Agricultura|Ramaderia|Pesca|Alimentació/i, "ERC"],
    [/Acció\s+Exterior|Transparència/i, "ERC"],
    [/Interior/i, "ERC"],
    [/Salut/i, "ERC"],
    // JxCat departments
    [/Presid[eè]ncia/i, "JxCat"],
    [/Economi|Finances|Hisenda/i, "JxCat"],
    [/Empresa|Coneixement/i, "JxCat"],
    [/Educació/i, "JxCat"],
    [/Just[ií]cia/i, "JxCat"],
    [/Cultura/i, "JxCat"],
    [/Polítiques\s+Digitals|Administració\s+Pública/i, "JxCat"],
  ],
  "2021-2024": [
    // Junts departments
    [/Economi|Hisenda/i, "Junts"],
    [/Empresa|Treball/i, "Junts"],
    [/Polítiques\s+Digitals|Territori/i, "Junts"],
    [/Recerca|Universitats/i, "Junts"],
    [/Acció\s+Exterior/i, "Junts"],
    [/Drets\s+Socials/i, "Junts"],
    // ERC departments
    [/Presid[eè]ncia/i, "ERC"],
    [/Interior/i, "ERC"],
    [/Salut/i, "ERC"],
    [/Educació/i, "ERC"],
    [/Cultura/i, "ERC"],
    [/Igualtat|Feminismes/i, "ERC"],
    [/Just[ií]cia/i, "ERC"],
    [/Acció\s+Climàtica|Alimentació|Agenda\s+Rural/i, "ERC"],
  ],
  "2024-2028": [
    // Comuns departments
    [/Territori|Habitatge|Transició\s+Ecològica/i, "Comuns"],
    [/Igualtat|Feminismes/i, "Comuns"],
    // PSC departments (everything else)
    [/Presid[eè]ncia/i, "PSC"],
    [/Interior/i, "PSC"],
    [/Economi|Finances|Hisenda/i, "PSC"],
    [/Educació/i, "PSC"],
    [/Salut/i, "PSC"],
    [/Just[ií]cia/i, "PSC"],
    [/Empresa|Treball/i, "PSC"],
    [/Cultura/i, "PSC"],
    [/Recerca|Universitats/i, "PSC"],
    [/Acció\s+Exterior/i, "PSC"],
    [/Drets\s+Socials/i, "PSC"],
    [/Agricultura/i, "PSC"],
    [/Acció\s+Climàtica/i, "PSC"],
  ],
};

// ---------------------------------------------------------------------------
// Output interface
// ---------------------------------------------------------------------------
interface WikipediaGovernEntry {
  name: string;
  name_normalized: string;
  position: string;
  department: string | null;
  party: string;
  govern: string;
  legislature: number;
  appointment_start: string | null;
  appointment_end: string | null;
  source_url: string;
  president: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strip HTML tags, decode common entities, and trim whitespace.
 */
function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#160;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Extract text content from an HTML cell, following links if present.
 * Returns the visible text (stripping tags).
 */
function cellText(html: string): string {
  return stripHtml(html);
}

/**
 * Try to extract a date in YYYY-MM-DD format from text.
 * Handles patterns like "12 d'agost de 2021", "12 de gener de 2021", "2021-08-12".
 */
function extractDate(text: string): string | null {
  // ISO format
  const iso = text.match(/(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];

  // Catalan date: "12 de gener de 2021" or "12 d'agost de 2021"
  const catMonths: Record<string, string> = {
    gener: "01",
    febrer: "02",
    març: "03",
    abril: "04",
    maig: "05",
    juny: "06",
    juliol: "07",
    agost: "08",
    setembre: "09",
    octubre: "10",
    novembre: "11",
    desembre: "12",
  };
  const catMatch = text.match(
    /(\d{1,2})\s+(?:de\s+|d['']\s*)(\w+)\s+(?:de\s+)?(\d{4})/i
  );
  if (catMatch) {
    const day = catMatch[1].padStart(2, "0");
    const monthStr = catMatch[2].toLowerCase();
    const month = catMonths[monthStr];
    if (month) return `${catMatch[3]}-${month}-${day}`;
  }

  // Spanish date
  const esMonths: Record<string, string> = {
    enero: "01",
    febrero: "02",
    marzo: "03",
    abril: "04",
    mayo: "05",
    junio: "06",
    julio: "07",
    agosto: "08",
    septiembre: "09",
    octubre: "10",
    noviembre: "11",
    diciembre: "12",
  };
  const esMatch = text.match(
    /(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})/i
  );
  if (esMatch) {
    const day = esMatch[1].padStart(2, "0");
    const monthStr = esMatch[2].toLowerCase();
    const month = esMonths[monthStr];
    if (month) return `${esMatch[3]}-${month}-${day}`;
  }

  return null;
}

/**
 * Determine the party for a person given their department and govern year.
 */
function getPartyForDepartment(
  department: string | null,
  govern: GovernDef
): string {
  if (!department) return govern.party;

  const rules = GOVERN_DEPARTMENT_PARTIES[govern.years];
  if (rules) {
    for (const [pattern, party] of rules) {
      if (pattern.test(department)) return party;
    }
  }

  // Default to main govern party
  return govern.party;
}

/**
 * Extract all <table> elements from HTML as arrays of rows, each row an array of cell HTML.
 */
function extractTables(
  html: string
): Array<{ headers: string[]; rows: string[][] }> {
  const tables: Array<{ headers: string[]; rows: string[][] }> = [];

  // Match each <table ...>...</table> (non-greedy, but tables can be nested)
  // Use a simple approach: find <table and its matching </table>
  const tableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let tableMatch;

  while ((tableMatch = tableRegex.exec(html)) !== null) {
    const tableHtml = tableMatch[1];

    // Extract rows
    const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rowMatch;
    const allRows: string[][] = [];

    while ((rowMatch = rowRegex.exec(tableHtml)) !== null) {
      const rowHtml = rowMatch[1];
      const cells: string[] = [];
      const cellRegex = /<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi;
      let cellMatch;

      while ((cellMatch = cellRegex.exec(rowHtml)) !== null) {
        cells.push(cellMatch[1]);
      }

      if (cells.length > 0) {
        allRows.push(cells);
      }
    }

    if (allRows.length > 0) {
      // First row with <th> is headers
      const headers = allRows[0].map(cellText);
      tables.push({
        headers,
        rows: allRows.slice(1).map((r) => r.map(cellText)),
      });
    }
  }

  return tables;
}

/**
 * Try to extract a party acronym from cell text or HTML.
 * Looks for common party patterns in links or text.
 */
function extractPartyFromCell(cellHtml: string): string | null {
  const text = stripHtml(cellHtml);

  const partyPatterns: Array<[RegExp, string]> = [
    // Multi-word patterns first (more specific)
    [/\bJunts\s+pel\s+S[ií]\b/i, "JxSí"],
    [/\bJxS[ií]\b/i, "JxSí"],
    [/\bEn\s+Com[úu]\b/i, "Comuns"],
    [/\bConverg[eè]ncia\s+i\s+Uni[oó]/i, "CiU"],
    [/\bConverg[eè]ncia\s+Democr[àa]tica/i, "CDC"],
    [/\bUni[oó]\s+Democr[àa]tica/i, "UDC"],
    [/\bEsquerra\s+Republicana/i, "ERC"],
    [/\bPartit\s+dels?\s+Socialistes/i, "PSC"],
    [/\bIniciativa\s+per\s+Catalunya/i, "ICV"],
    [/\bJunts\s+per\s+Catalunya/i, "JxCat"],
    // Acronyms
    [/\bPSC\b/, "PSC"],
    [/\bERC\b/, "ERC"],
    [/\bJxCat\b/i, "JxCat"],
    [/\bPDeCAT\b/i, "PDeCAT"],
    [/\bCiU\b/, "CiU"],
    [/\bCDC\b/, "CDC"],
    [/\bUDC\b/, "UDC"],
    [/\bICV\b/, "ICV"],
    [/\bComuns\b/i, "Comuns"],
    [/\bCUP\b/, "CUP"],
    [/\bPPC\b/, "PPC"],
    [/\bCs\b|Ciutadans/, "Cs"],
    // Generic "Junts" last (only matches standalone, not "Junts pel Sí")
    [/\bJunts\b(?!\s+pel)/i, "Junts"],
  ];

  for (const [pattern, party] of partyPatterns) {
    if (pattern.test(text)) return party;
  }

  // Also check the raw HTML for links containing party names
  const linkHref = cellHtml.match(/href="[^"]*\/wiki\/([^"]+)"/);
  if (linkHref) {
    const linkTarget = decodeURIComponent(linkHref[1]);
    for (const [pattern, party] of partyPatterns) {
      if (pattern.test(linkTarget)) return party;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Wikipedia API fetch
// ---------------------------------------------------------------------------
async function fetchWikipediaPage(
  pageName: string
): Promise<string> {
  // Check cache first
  const cacheFile = join(RAW_DIR, `${pageName}.html`);
  if (!SKIP_CACHE && existsSync(cacheFile)) {
    console.log(`  Using cached HTML for ${pageName}`);
    return readFileSync(cacheFile, "utf-8");
  }

  const url = `https://ca.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(pageName)}&prop=text&format=json&formatversion=2&redirects=1`;

  console.log(`  Fetching ${pageName} from Wikipedia API...`);
  const res = await fetch(url);

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${pageName}`);
  }

  const json = (await res.json()) as any;

  if (json.error) {
    throw new Error(`Wikipedia API error: ${json.error.info}`);
  }

  const html = json.parse?.text;
  if (!html) {
    throw new Error(`No text in response for ${pageName}`);
  }

  // Save raw HTML for debugging
  if (!DRY_RUN) {
    mkdirSync(RAW_DIR, { recursive: true });
    writeFileSync(cacheFile, html, "utf-8");
    console.log(`  Saved raw HTML to ${cacheFile}`);
  }

  return html;
}

// ---------------------------------------------------------------------------
// Extraction logic
// ---------------------------------------------------------------------------

/**
 * Detect if a name looks like a real person name (not a department/role).
 */
function looksLikeName(text: string): boolean {
  if (!text || text.length < 3) return false;
  // Should contain at least 2 words
  const words = text.trim().split(/\s+/);
  if (words.length < 2) return false;
  // Should not contain common non-name patterns (departments, roles, institutions)
  if (
    /departament|conselleri[a]|secretaria|direcció|^general$|^i$|economia|finances|interior|educació|salut|just[ií]cia|cultura|territori|treball|agricultura|habitatge|medi\s+ambient|universitat|benestar|empresa|govern|presidència|president\b|conseller[a]?\b|vicepresident|director[a]?\s+general|secretari[a]?\s+general|àrea|seguretat|sostenibilitat|transició|igualtat|recerca|acció|drets|polítiques|relacions|administra|ensenyament/i.test(
      text
    )
  ) {
    return false;
  }
  // Should start with uppercase
  if (!/^[A-ZÀÁÈÉÍÒÓÚÜÏÇ]/.test(text)) return false;
  // Names should have at least one lowercase letter after first char
  if (!/[a-zàáèéíòóúüïçñ]/.test(text)) return false;
  return true;
}

/**
 * Clean up a position string.
 */
function cleanPosition(pos: string): string {
  return pos
    .replace(/\s+/g, " ")
    .replace(/^\d+[.)\s]+/, "") // Remove numbering
    .trim();
}

/**
 * Try to classify a position into a standard category.
 */
function classifyPosition(pos: string): string {
  const lower = pos.toLowerCase();
  if (/president/i.test(lower)) return "President";
  if (/vicepresident/i.test(lower)) return "Vicepresident/a";
  if (/conseller/i.test(lower)) return "Conseller/a";
  if (/secretari.*general/i.test(lower)) return "Secretari/a General";
  if (/director.*general/i.test(lower)) return "Director/a General";
  if (/portaveu/i.test(lower)) return "Portaveu";
  return pos;
}

/**
 * Parse a govern page to extract members.
 * Strategy:
 * 1. Look for tables with name/position/department columns
 * 2. Look for structured lists under section headings
 * 3. Fall back to simpler heuristics
 */
function parseGovernPage(
  html: string,
  govern: GovernDef
): WikipediaGovernEntry[] {
  const entries: WikipediaGovernEntry[] = [];
  const seen = new Set<string>(); // Avoid dupes by normalized name + position

  const sourceUrl = `https://ca.wikipedia.org/wiki/${govern.page}`;

  function addEntry(
    name: string,
    position: string,
    department: string | null,
    party: string | null,
    startDate: string | null = null,
    endDate: string | null = null
  ): void {
    // Strip party annotations in parentheses from name, e.g. "Joan Saura (ICV-EUiA)"
    // But first, try to extract party from the parenthetical if we don't have one
    const parenMatch = name.match(/\s*\(([^)]+)\)\s*$/);
    if (parenMatch && !party) {
      party = extractPartyFromCell(parenMatch[1]);
    }
    // Remove all trailing parentheticals from the name
    let cleanName = name.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
    // Also strip footnote references like [1], [2]
    cleanName = cleanName.replace(/\s*\[\d+\]\s*/g, "").trim();
    if (!looksLikeName(cleanName)) return;

    const nameNorm = normalizeName(cleanName);
    const key = `${nameNorm}::${position}`;
    if (seen.has(key)) return;
    seen.add(key);

    const resolvedParty =
      party || getPartyForDepartment(department, govern);

    entries.push({
      name: cleanName,
      name_normalized: nameNorm,
      position,
      department,
      party: resolvedParty,
      govern: govern.years,
      legislature: govern.legislature,
      appointment_start: startDate,
      appointment_end: endDate,
      source_url: sourceUrl,
      president: govern.president,
    });
  }

  // Always add the president
  addEntry(govern.president, "President", "Presidència", govern.party);

  // -------------------------------------------------------------------
  // Strategy 1: Structured list items with inline role descriptions
  // -------------------------------------------------------------------
  // Pattern: "Name (Party), role description"
  // e.g. "Joana Ortega i Alemany (UDC), vicepresidenta del Govern i consellera de..."
  // This is the most common format across all govern pages.
  const allListItems: string[] = [];
  const liRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
  let liGlobal;
  while ((liGlobal = liRegex.exec(html)) !== null) {
    allListItems.push(liGlobal[1]);
  }

  for (const liHtml of allListItems) {
    const liText = stripHtml(liHtml);

    // Match pattern: "Name (Party), role de Department"
    // or "Name (Party), role"
    const structuredMatch = liText.match(
      /^([A-ZÀÁÈÉÍÒÓÚÜÏÇ][a-zàáèéíòóúüïçñ·]+(?:\s+(?:de\s+(?:la\s+|les\s+)?|i\s+|d['']\s*|-)?[A-ZÀÁÈÉÍÒÓÚÜÏÇA-Zàáèéíòóúüïçñ·][a-zàáèéíòóúüïçñ·]*)*)\s*(?:\(([^)]+)\))?\s*,\s*(.+)/
    );

    if (structuredMatch) {
      const name = structuredMatch[1].trim();
      if (!looksLikeName(name)) continue;

      const partyText = structuredMatch[2] || null;
      const roleDesc = structuredMatch[3].trim();

      const party = partyText ? extractPartyFromCell(partyText) : null;

      // Parse role and department from description
      let position = "Conseller/a";
      let department: string | null = null;

      if (/president(?:a)?\s+de\s+la\s+Generalitat/i.test(roleDesc)) {
        continue; // President already added
      } else if (/vicepresident/i.test(roleDesc)) {
        position = "Vicepresident/a";
        // May also be conseller — extract department
        const deptMatch = roleDesc.match(
          /conseller(?:a)?\s+(?:de\s+|d['']\s*)([\wÀ-ÿ\s,'']+?)(?:\.|$)/i
        );
        if (deptMatch) department = deptMatch[1].trim();
      } else if (/secretari.*del\s+govern/i.test(roleDesc)) {
        position = "Secretari/a del Govern";
      } else if (/secretari.*general/i.test(roleDesc)) {
        position = "Secretari/a General";
      } else if (/director.*general/i.test(roleDesc)) {
        position = "Director/a General";
      } else if (/conseller/i.test(roleDesc)) {
        position = "Conseller/a";
        const deptMatch = roleDesc.match(
          /conseller(?:a)?\s+(?:de\s+|d['']\s*)([\wÀ-ÿ\s,'']+?)(?:\.|$)/i
        );
        if (deptMatch) department = deptMatch[1].trim();
      } else if (/portaveu/i.test(roleDesc)) {
        position = "Portaveu";
      }

      // Extract dates
      const startDate = extractDate(roleDesc);

      addEntry(name, position, department, party, startDate, null);
    }
  }

  // -------------------------------------------------------------------
  // Strategy 2: Parse tables (header-aware + rowspan-tolerant)
  // -------------------------------------------------------------------
  const rawTableRegex = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let rawTableMatch;

  while ((rawTableMatch = rawTableRegex.exec(html)) !== null) {
    const tableHtml = rawTableMatch[1];

    // Check if this table has relevant headers
    const headerRow = tableHtml.match(/<tr[^>]*>([\s\S]*?)<\/tr>/i);
    if (!headerRow) continue;

    const headerCells = headerRow[1].match(/<th[^>]*>([\s\S]*?)<\/th>/gi);
    if (!headerCells) continue;

    const headers = headerCells.map((c) => stripHtml(c).toLowerCase());

    // Is this a conseller/secretari table?
    const hasConsellerHeader = headers.some((h) =>
      /conseller|titular|nom/i.test(h)
    );
    const hasSecretariHeader = headers.some((h) =>
      /secretari/i.test(h)
    );
    const hasPartyHeader = headers.some((h) =>
      /partit|coalició|formació/i.test(h)
    );

    if (!hasConsellerHeader && !hasSecretariHeader && !hasPartyHeader) continue;

    // Determine default position from headers
    let tablePosition = "Conseller/a";
    if (hasSecretariHeader && !hasConsellerHeader) {
      tablePosition = "Secretari/a General";
    }

    // Map column indices by header type
    const nameColIdx = headers.findIndex((h) =>
      /conseller|titular|nom|secretari/i.test(h)
    );
    const deptColIdx = headers.findIndex((h) =>
      /departament|àrea|càrrec/i.test(h)
    );
    const partyColIdx = headers.findIndex((h) =>
      /partit|coalició|formació/i.test(h)
    );
    const dateColIdx = headers.findIndex((h) =>
      /cronologia|dates|període/i.test(h)
    );

    // Extract all data rows (skip header row)
    const allRows = tableHtml.match(/<tr[^>]*>([\s\S]*?)<\/tr>/gi);
    if (!allRows || allRows.length < 2) continue;

    // Track context from rowspans (for merged cells that span multiple rows)
    let lastDeptFromRowspan: string | null = null;
    let lastAreaFromRowspan: string | null = null;

    for (let ri = 1; ri < allRows.length; ri++) {
      const rowHtml = allRows[ri];
      const cellMatches = [
        ...rowHtml.matchAll(/<t[hd]([^>]*)>([\s\S]*?)<\/t[hd]>/gi),
      ];

      const cellTexts = cellMatches.map((m) => stripHtml(m[2]));
      const cellAttrs = cellMatches.map((m) => m[1]);

      // Determine the actual number of columns this row spans
      // Fewer cells than headers means some cells are covered by rowspan from above
      const headerCount = headers.length;
      const cellCount = cellTexts.length;
      const missingCols = headerCount - cellCount;

      // When we have the right column count, use positional mapping directly
      if (cellCount >= headerCount && nameColIdx >= 0) {
        const name = cellTexts[nameColIdx];
        if (name && looksLikeName(name)) {
          const dept = deptColIdx >= 0 ? cellTexts[deptColIdx] : null;
          const partyText = partyColIdx >= 0 ? cellTexts[partyColIdx] : null;
          const party = partyText ? extractPartyFromCell(partyText) : null;
          const dateText = dateColIdx >= 0 ? cellTexts[dateColIdx] : null;
          const startDate = dateText ? extractDate(dateText) : null;

          // Update rowspan context
          if (dept) {
            if (/[Àà]rea/i.test(dept)) lastAreaFromRowspan = dept;
            else lastDeptFromRowspan = dept;
          }

          addEntry(name, tablePosition, dept || null, party, startDate, null);
          continue;
        }
      }

      // For rows with fewer cells (due to rowspan), scan for names heuristically
      // and use positional context from rowspans
      let nameCell: string | null = null;
      let partyCell: string | null = null;
      let deptCell: string | null = null;
      let dateCell: string | null = null;

      for (let ci = 0; ci < cellTexts.length; ci++) {
        const ct = cellTexts[ci];
        if (!ct || ct.length < 3) continue;

        if (looksLikeName(ct) && !nameCell) {
          nameCell = ct;
        } else if (
          /Junts|JxCat|ERC|PSC|CiU|CDC|UDC|ICV|PDeCAT|Independent/i.test(ct) &&
          !partyCell
        ) {
          partyCell = ct;
        } else if (/\d{4}/.test(ct) && /gener|febrer|març|abril|maig|juny|juliol|agost|setembre|octubre|novembre|desembre/i.test(ct) && !dateCell) {
          dateCell = ct;
        }
      }

      // Update context from cells that look like departments/areas
      for (const ct of cellTexts) {
        if (/[Àà]rea\s+d/i.test(ct)) lastAreaFromRowspan = ct;
        if (/[Dd]epartament\s+d|[Cc]onseller(?:a)?\s+d/i.test(ct)) lastDeptFromRowspan = ct;
      }

      if (!nameCell) continue;

      const party = partyCell ? extractPartyFromCell(partyCell) : null;
      const dept = deptCell || lastDeptFromRowspan || lastAreaFromRowspan || null;
      const startDate = dateCell ? extractDate(dateCell) : null;

      addEntry(nameCell, tablePosition, dept, party, startDate, null);
    }
  }

  // -------------------------------------------------------------------
  // Strategy 3: Parse structured sections (h2/h3 headings + lists)
  // -------------------------------------------------------------------
  const sectionRegex =
    /<h([23])[^>]*>.*?<span[^>]*class="mw-headline"[^>]*id="([^"]*)"[^>]*>([^<]*)<\/span>.*?<\/h\1>/gi;
  const sections: Array<{
    level: number;
    id: string;
    title: string;
    startIdx: number;
  }> = [];
  let secMatch;

  while ((secMatch = sectionRegex.exec(html)) !== null) {
    sections.push({
      level: parseInt(secMatch[1]),
      id: secMatch[2],
      title: stripHtml(secMatch[3]),
      startIdx: secMatch.index + secMatch[0].length,
    });
  }

  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const nextIdx =
      i + 1 < sections.length ? sections[i + 1].startIdx : html.length;
    const sectionHtml = html.slice(sec.startIdx, nextIdx);
    const titleLower = sec.title.toLowerCase();

    let defaultPosition: string | null = null;
    let defaultDept: string | null = null;

    if (/conseller/i.test(titleLower)) {
      defaultPosition = "Conseller/a";
    } else if (/secretari.*general/i.test(titleLower)) {
      defaultPosition = "Secretari/a General";
    } else if (/director.*general/i.test(titleLower)) {
      defaultPosition = "Director/a General";
    } else if (/vicepresident/i.test(titleLower)) {
      defaultPosition = "Vicepresident/a";
    } else if (/composició|membres|govern/i.test(titleLower)) {
      defaultPosition = "Conseller/a";
    } else if (
      /departament|presid[eè]ncia|interior|economi|educació|salut|just[ií]cia|cultura|territori|treball|agricultura/i.test(
        titleLower
      )
    ) {
      defaultDept = sec.title;
    }

    if (!defaultPosition && !defaultDept) continue;

    // Extract names from list items in this section
    const sectionLiRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
    let sliMatch;

    while ((sliMatch = sectionLiRegex.exec(sectionHtml)) !== null) {
      const liText = stripHtml(sliMatch[1]);

      const nameMatch = liText.match(
        /^([A-ZÀÁÈÉÍÒÓÚÜÏÇ][a-zàáèéíòóúüïçñ·]+(?:\s+(?:de\s+(?:la\s+)?|i\s+|d['']\s*|-)?[A-ZÀÁÈÉÍÒÓÚÜÏÇ][a-zàáèéíòóúüïçñ·]*)*)/
      );

      if (nameMatch) {
        const name = nameMatch[1];
        if (!looksLikeName(name)) continue;

        const partyInParen = liText.match(/\(([^)]+)\)/);
        let party: string | null = null;
        if (partyInParen) {
          party = extractPartyFromCell(partyInParen[1]);
        }

        const rest = liText.slice(nameMatch[0].length).trim();
        let pos = defaultPosition || "Membre";
        let dept = defaultDept || null;

        if (/conseller/i.test(rest)) {
          pos = "Conseller/a";
          const deptMatch = rest.match(
            /conseller(?:a)?\s+(?:de\s+|d['']\s*)(.*?)(?:\(|,|$)/i
          );
          if (deptMatch) dept = deptMatch[1].trim();
        } else if (/secretari.*general/i.test(rest)) {
          pos = "Secretari/a General";
        } else if (/director.*general/i.test(rest)) {
          pos = "Director/a General";
        } else if (/vicepresident/i.test(rest)) {
          pos = "Vicepresident/a";
        }

        const startDate = extractDate(rest);
        addEntry(name, pos, dept, party, startDate, null);
      }
    }
  }

  return entries;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("=== Wikipedia Governs Scraper ===");
  console.log(`  Mode: ${DRY_RUN ? "DRY RUN" : "LIVE"}`);
  if (ONLY_GOVERN) console.log(`  Only govern: ${ONLY_GOVERN}`);
  console.log();

  // Ensure output directories exist
  if (!DRY_RUN) {
    mkdirSync(OUT_DIR, { recursive: true });
    mkdirSync(RAW_DIR, { recursive: true });
  }

  const governsToProcess = ONLY_GOVERN
    ? GOVERNS.filter((g) => g.years === ONLY_GOVERN)
    : GOVERNS;

  if (governsToProcess.length === 0) {
    console.error(`No govern found for "${ONLY_GOVERN}"`);
    console.error(
      `Available: ${GOVERNS.map((g) => g.years).join(", ")}`
    );
    process.exit(1);
  }

  const allEntries: WikipediaGovernEntry[] = [];
  const stats: Array<{ govern: string; entries: number; error?: string }> = [];

  for (const govern of governsToProcess) {
    console.log(
      `\n--- Govern ${govern.years} (Leg. ${govern.legislature}, ${govern.president}) ---`
    );

    try {
      const html = await fetchWikipediaPage(govern.page);
      const entries = parseGovernPage(html, govern);

      console.log(`  Extracted ${entries.length} entries:`);

      // Log breakdown by position
      const byPos = new Map<string, number>();
      for (const e of entries) {
        byPos.set(e.position, (byPos.get(e.position) || 0) + 1);
      }
      for (const [pos, count] of byPos) {
        console.log(`    ${pos}: ${count}`);
      }

      // Log breakdown by party
      const byParty = new Map<string, number>();
      for (const e of entries) {
        byParty.set(e.party, (byParty.get(e.party) || 0) + 1);
      }
      console.log(
        `  Parties: ${[...byParty.entries()]
          .map(([p, c]) => `${p}(${c})`)
          .join(", ")}`
      );

      allEntries.push(...entries);
      stats.push({ govern: govern.years, entries: entries.length });
    } catch (err: any) {
      console.error(`  ERROR: ${err.message}`);
      stats.push({ govern: govern.years, entries: 0, error: err.message });
    }

    // Rate limit between requests
    if (govern !== governsToProcess[governsToProcess.length - 1]) {
      console.log("  Waiting 1s before next request...");
      await sleep(1000);
    }
  }

  // -------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------
  console.log("\n\n=== SUMMARY ===");
  console.log(`Total entries: ${allEntries.length}`);
  for (const s of stats) {
    const status = s.error ? ` (ERROR: ${s.error})` : "";
    console.log(`  ${s.govern}: ${s.entries} entries${status}`);
  }

  // Global breakdown
  const globalByPos = new Map<string, number>();
  for (const e of allEntries) {
    globalByPos.set(e.position, (globalByPos.get(e.position) || 0) + 1);
  }
  console.log("\nBy position:");
  for (const [pos, count] of [...globalByPos.entries()].sort(
    (a, b) => b[1] - a[1]
  )) {
    console.log(`  ${pos}: ${count}`);
  }

  const globalByParty = new Map<string, number>();
  for (const e of allEntries) {
    globalByParty.set(e.party, (globalByParty.get(e.party) || 0) + 1);
  }
  console.log("\nBy party:");
  for (const [party, count] of [...globalByParty.entries()].sort(
    (a, b) => b[1] - a[1]
  )) {
    console.log(`  ${party}: ${count}`);
  }

  // Unique people
  const uniqueNames = new Set(allEntries.map((e) => e.name_normalized));
  console.log(`\nUnique people: ${uniqueNames.size}`);

  // -------------------------------------------------------------------
  // Write output
  // -------------------------------------------------------------------
  if (!DRY_RUN) {
    writeFileSync(OUT_FILE, JSON.stringify(allEntries, null, 2), "utf-8");
    console.log(`\nOutput written to ${OUT_FILE}`);
  } else {
    console.log("\n[DRY RUN] No files written.");
    // Print first few entries as sample
    console.log("\nSample entries:");
    for (const e of allEntries.slice(0, 5)) {
      console.log(
        `  ${e.name} | ${e.position} | ${e.department || "-"} | ${e.party} | ${e.govern}`
      );
    }
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
