/**
 * import-political-data.ts
 *
 * Imports scraped political data into the local Supabase database.
 * Uses docker exec psql for all DB operations (no PostgREST).
 *
 * Usage:
 *   npx tsx scripts/import-political-data.ts              # full import
 *   npx tsx scripts/import-political-data.ts --dry-run    # print SQL only
 *   npx tsx scripts/import-political-data.ts --step=1     # run only step 1
 *   npx tsx scripts/import-political-data.ts --step=2     # run only step 2
 *   npx tsx scripts/import-political-data.ts --step=3     # run only step 3
 *   npx tsx scripts/import-political-data.ts --step=4     # run only step 4
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const stepFlag = args.find((a) => a.startsWith("--step="));
const ONLY_STEP = stepFlag ? parseInt(stepFlag.split("=")[1], 10) : null;

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function runSQL(sql: string): string {
  if (DRY_RUN) {
    const preview = sql.length > 200 ? sql.slice(0, 200) + "..." : sql;
    console.log(`[DRY-RUN] ${preview}`);
    return "";
  }
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 60000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr || e.message}`);
    throw e;
  }
}

/**
 * Shell-quote a string for passing to docker exec.
 * We use $'...' syntax which handles single quotes via \'.
 */
function shellQuote(s: string): string {
  // Escape backslashes first, then single quotes
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
}

function escapeSQL(s: string | null | undefined): string {
  if (s == null) return "";
  return s.replace(/'/g, "''");
}

function sqlStr(s: string | null | undefined): string {
  if (s == null || s === "") return "NULL";
  return `'${escapeSQL(s)}'`;
}

function sqlNum(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return "NULL";
  return String(n);
}

function sqlDate(s: string | null | undefined): string {
  if (!s || s === "NA") return "NULL";
  // Handle DD/MM/YYYY or D/M/YYYY
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const day = m[1].padStart(2, "0");
    const month = m[2].padStart(2, "0");
    return `'${m[3]}-${month}-${day}'`;
  }
  // Handle ISO format 2024-08-12T00:00:00.000
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return `'${iso[1]}'`;
  return "NULL";
}

function loadJSON(filename: string): any {
  const p = path.join(DATA_DIR, filename);
  if (!fs.existsSync(p)) {
    console.log(`  File not found: ${filename} — skipping`);
    return null;
  }
  const data = JSON.parse(fs.readFileSync(p, "utf-8"));
  if (Array.isArray(data) && data.length === 0) {
    console.log(`  File empty: ${filename} — skipping`);
    return null;
  }
  return data;
}

/**
 * Strip Catalan parliamentary honorific prefixes from deputy names.
 * e.g. "I. Sr. Eugeni Villalbí i Godes" → "Eugeni Villalbí i Godes"
 */
function stripHonorifics(name: string): string {
  return name
    .replace(/^(M\.\s*H\.|H\.|Il·lm[a]?\.|Excm\.)\s*/i, "")
    .replace(/^Sr[a]?\.\s*/i, "")
    .replace(/^I\.\s*Sr[a]?\.\s*/i, "")
    .trim();
}

/**
 * Parse "COGNOMS,NOM" format from retribucions into "NOM COGNOMS".
 */
function parseRetribucionsName(cognomsNom: string): string {
  const parts = cognomsNom.split(",").map((s) => s.trim());
  if (parts.length >= 2) {
    // "ORDEIG MOLIST,ÓSCAR" → "ÓSCAR ORDEIG MOLIST"
    return `${parts.slice(1).join(" ")} ${parts[0]}`;
  }
  return cognomsNom;
}

/**
 * Build full name from activitats fields.
 */
function buildActivitatsName(row: any): string {
  const parts: string[] = [];
  if (row.nom) parts.push(row.nom);
  if (row.primer_cognom) parts.push(row.primer_cognom);
  if (row.segon_cognom) parts.push(row.segon_cognom);
  return parts.join(" ");
}

// Import party resolution helpers
import { getAppointingParty } from "../src/lib/political/govern-department-party-history";
import { isPublicCompany } from "../src/lib/political/public-companies";
import { getPeerGroup } from "../src/lib/political/party-entity-mapping";

/**
 * Classify BORME role into institutional / private / unknown.
 */
function classifyBormeRole(role: string): string {
  const r = role.toUpperCase().trim();
  // Private: sole admin, sole authorized, solidarity admin
  if (
    r.includes("ADM.UNICO") ||
    r.includes("APODERAD.SOL") ||
    r.includes("APO.MAN.SOLI") ||
    r.includes("ADM. SOLID") ||
    r.includes("ADM.SOLID") ||
    r.includes("LIQUIDADOR")
  ) {
    return "private";
  }
  // Institutional: board member roles
  if (
    r.includes("CONSEJERO") ||
    r.includes("CONSELLER") ||
    r.includes("VOCAL") ||
    r.includes("PRESIDENTE") ||
    r.includes("SECRETARIO") ||
    r.includes("VICEPRESIDENTE") ||
    r.includes("REPRESENTANTE")
  ) {
    return "institutional";
  }
  return "unknown";
}

/**
 * Classify a BORME tie as institutional considering both role and company type.
 * Returns true if the tie is institutional (not a real conflict of interest).
 */
function isInstitutionalTie(role: string, companyNif: string | null, companyName: string): boolean {
  const roleType = classifyBormeRole(role);

  // If the company is public, most roles are institutional
  if (isPublicCompany(companyNif, companyName)) {
    // Even private-type roles in public companies are institutional
    // (e.g., a politician might be "ADM.UNICO" of a public company by appointment)
    return true;
  }

  // For private companies, only institutional-type roles could be institutional
  // But if it's a private company, it's NOT institutional regardless of role type
  if (roleType === 'private') return false;

  // Unknown roles in non-public companies → not institutional (benefit of doubt for data, not for tie)
  return false;
}

/**
 * Build a party lookup from all available sources.
 */
function buildPartyLookup(): Map<string, string> {
  const lookup = new Map<string, string>(); // name_normalized → party

  // Source 1: Parlament declarations (with party from scraper)
  const parlament = loadJSON("parlament_declarations.json");
  if (parlament) {
    for (const deputy of parlament) {
      if (deputy.party && deputy.party !== 'NA') {
        lookup.set(normalizeName(deputy.name), deputy.party);
      }
    }
    console.log(`  Party lookup: ${lookup.size} from Parlament`);
  }

  // Source 2: Historical groups (Wayback)
  const historical = loadJSON("parlament_historical_groups.json");
  if (historical && Array.isArray(historical)) {
    let added = 0;
    for (const group of historical) {
      for (const dep of group.deputies || []) {
        if (dep.party && dep.party !== 'NA') {
          const nameNorm = normalizeName(dep.name);
          // Don't overwrite current legislature party with historical
          if (!lookup.has(nameNorm)) {
            lookup.set(nameNorm, dep.party);
            added++;
          }
        }
      }
    }
    console.log(`  Party lookup: +${added} from Wayback historical`);
  }

  // Source 3: Elected officials SODA
  const elected = loadJSON("soda_elected_officials.json");
  if (elected && Array.isArray(elected)) {
    let added = 0;
    for (const row of elected) {
      const party = row.partit || row.partit_politic || row.grup_politic;
      if (!party) continue;
      // SODA elected officials use nom_regidor (single field) or nom + cognoms
      const nameParts: string[] = [];
      if (row.nom_regidor) {
        nameParts.push(row.nom_regidor);
      } else {
        if (row.nom) nameParts.push(row.nom);
        if (row.primer_cognom || row.cognoms) nameParts.push(row.primer_cognom || row.cognoms);
        if (row.segon_cognom) nameParts.push(row.segon_cognom);
      }
      if (nameParts.length === 0) continue;

      const nameNorm = normalizeName(nameParts.join(' '));
      if (!lookup.has(nameNorm)) {
        // Normalize party names from SODA to our acronyms
        const partyNorm = normalizePartyName(party);
        lookup.set(nameNorm, partyNorm);
        added++;
      }
    }
    console.log(`  Party lookup: +${added} from SODA elected officials`);
  }

  // Source 4: DIBA elected officials
  const diba = loadJSON("diba_elected_officials.json");
  if (diba && Array.isArray(diba)) {
    let added = 0;
    for (const row of diba) {
      const party = row.sigles_partit_politic || row.partit_politic;
      if (!party || party === 'UNKNOWN') continue;
      // DIBA uses nom + cognom1_persona + cognom2_persona
      const nameParts: string[] = [];
      if (row.nom) nameParts.push(row.nom);
      if (row.cognom1_persona) nameParts.push(row.cognom1_persona);
      if (row.cognom2_persona) nameParts.push(row.cognom2_persona);
      if (nameParts.length === 0) continue;
      const nameNorm = normalizeName(nameParts.join(' '));
      if (!lookup.has(nameNorm)) {
        lookup.set(nameNorm, normalizePartyName(party));
        added++;
      }
    }
    console.log(`  Party lookup: +${added} from DIBA`);
  }

  // Source 5: Activitats (5 mentions of party in participacio_entitats_sense)
  const activitats = loadJSON("soda_activitats.json");
  if (activitats) {
    let added = 0;
    for (const row of activitats) {
      const text = row.participacio_entitats_sense || '';
      if (!text) continue;
      // Try to extract party mentions
      const partyMatches = [
        { pattern: /PSC|Socialistes/i, party: 'PSC' },
        { pattern: /Junts/i, party: 'Junts' },
        { pattern: /ERC|Esquerra/i, party: 'ERC' },
        { pattern: /PP|Popular/i, party: 'PP' },
        { pattern: /Comuns|En Com[úu]/i, party: 'Comuns' },
        { pattern: /CUP/i, party: 'CUP' },
        { pattern: /VOX/i, party: 'VOX' },
      ];
      for (const { pattern, party } of partyMatches) {
        if (pattern.test(text)) {
          const nameNorm = normalizeName(buildActivitatsName(row));
          if (!lookup.has(nameNorm)) {
            lookup.set(nameNorm, party);
            added++;
          }
          break;
        }
      }
    }
    if (added > 0) console.log(`  Party lookup: +${added} from SODA activitats mentions`);
  }

  // Source 6: Gobierto Direcció Pública (no party field, but names help crossref)
  // Gobierto doesn't have party data — but names are authoritative for crossref

  // Source 7: Wikipedia governs
  const wikiGoverns = loadJSON("wikipedia_governs.json");
  if (wikiGoverns && Array.isArray(wikiGoverns)) {
    let added = 0;
    for (const entry of wikiGoverns) {
      if (!entry.party || entry.party === "NA") continue;
      const nameNorm = normalizeName(entry.name);
      if (!lookup.has(nameNorm)) {
        lookup.set(nameNorm, entry.party);
        added++;
      }
    }
    console.log(`  Party lookup: +${added} from Wikipedia governs`);
  }

  // Source 8: Govern department → party mapping
  if (activitats) {
    let added = 0;
    for (const row of activitats) {
      const dept = row.departament;
      const party = getAppointingParty(dept, new Date().toISOString().slice(0, 10));
      if (!party) continue;
      const nameNorm = normalizeName(buildActivitatsName(row));
      // Only set if we don't have a more authoritative source
      if (!lookup.has(nameNorm)) {
        lookup.set(nameNorm, party);
        added++;
      }
    }
    if (added > 0) console.log(`  Party lookup: +${added} from govern department mapping`);
  }

  console.log(`  Total party assignments: ${lookup.size}`);
  return lookup;
}

function normalizePartyName(raw: string): string {
  const upper = raw.toUpperCase().trim();
  if (/PSC|SOCIALISTES/.test(upper)) return 'PSC';
  if (/JUNTS/.test(upper)) return 'Junts';
  if (/ERC|ESQUERRA\s+REPUBLICANA/.test(upper)) return 'ERC';
  if (/^PP$|POPULAR/.test(upper)) return 'PP';
  if (/VOX/.test(upper)) return 'VOX';
  if (/COMUNS|EN\s+COM[UÚ]/.test(upper)) return 'Comuns';
  if (/CUP|CANDIDATURA\s+D.UNITAT/.test(upper)) return 'CUP';
  if (/CIUTADANS|CIUDADANOS/.test(upper)) return 'Cs';
  if (/CONVERG[EÈ]NCIA/.test(upper)) return 'CiU';
  if (/INICIATIVA/.test(upper)) return 'ICV';
  if (/ALIAN[CÇ]A\s+CATALANA/.test(upper)) return 'Aliança Catalana';
  if (/PDECAT|DEMOCRATA/.test(upper)) return 'PDeCAT';
  return raw.trim(); // Return original if no match
}

// ---------------------------------------------------------------------------
// Step 1: Import politicians
// ---------------------------------------------------------------------------
function step1_importPoliticians(): void {
  console.log("\n=== Step 1: Import Politicians ===\n");

  // Build party lookup from all sources
  console.log("  Building party lookup from all available sources...");
  const partyLookup = buildPartyLookup();

  // Track which normalized names we've seen to handle dedup
  const seen = new Map<string, { source: string; hasSalary: boolean }>();
  let sqlStatements: string[] = [];

  // --- 1a. Retribucions (highest priority — has salary) ---
  const retribucions = loadJSON("soda_retribucions.json");
  if (retribucions) {
    console.log(`  Processing ${retribucions.length} retribucions entries...`);
    for (const row of retribucions) {
      const rawName = parseRetribucionsName(row.cognoms_nom);
      const nameNorm = normalizeName(rawName);
      const source = "retribucions";

      seen.set(nameNorm, { source, hasSalary: true });

      const salary = row.retribucio_anual_prevista ?? null;
      const sex =
        row.sexe === "Home"
          ? "H"
          : row.sexe === "Dona"
            ? "D"
            : null;
      const appointmentDate = sqlDate(row.inici_periode);
      // Resolve party: first from lookup (name-based), then from department mapping
      let party = partyLookup.get(nameNorm) || null;
      if (!party) party = getAppointingParty(row.departament, row.inici_periode || new Date().toISOString().slice(0, 10));
      if (!party) party = 'NA';
      const peerGroup = getPeerGroup(row.denominacio_lloc, source);

      sqlStatements.push(
        `INSERT INTO politicians (name, name_normalized, source, department, position, salary_eur, sex, appointment_date, party, peer_group) VALUES (${sqlStr(rawName)}, ${sqlStr(nameNorm)}, ${sqlStr(source)}, ${sqlStr(row.departament)}, ${sqlStr(row.denominacio_lloc)}, ${sqlNum(salary)}, ${sqlStr(sex)}, ${appointmentDate}, ${sqlStr(party)}, ${sqlStr(peerGroup)}) ON CONFLICT ON CONSTRAINT idx_politicians_name_unique DO UPDATE SET department = EXCLUDED.department, position = EXCLUDED.position, salary_eur = EXCLUDED.salary_eur, sex = EXCLUDED.sex, appointment_date = EXCLUDED.appointment_date, party = EXCLUDED.party, peer_group = EXCLUDED.peer_group, updated_at = NOW();`
      );
    }
  }

  // --- 1b. Activitats (may overlap with retribucions) ---
  const activitats = loadJSON("soda_activitats.json");
  if (activitats) {
    console.log(`  Processing ${activitats.length} activitats entries...`);
    for (const row of activitats) {
      const rawName = buildActivitatsName(row);
      const nameNorm = normalizeName(rawName);
      const source = "activitats";

      // Check if we already have this person from retribucions
      const existing = seen.get(nameNorm);
      if (existing && existing.hasSalary) {
        // Already in retribucions with salary — skip activitats source
        // but still insert with source='activitats' for completeness
      }

      seen.set(nameNorm + "|activitats", { source, hasSalary: false });

      const appointmentDate = sqlDate(row.data_nomenament);
      const cessationDate = sqlDate(row.data_cessament);
      const party = partyLookup.get(nameNorm) || 'NA';
      const peerGroup = getPeerGroup(row.carrec, source);

      sqlStatements.push(
        `INSERT INTO politicians (name, name_normalized, source, department, position, appointment_date, cessation_date, party, peer_group) VALUES (${sqlStr(rawName)}, ${sqlStr(nameNorm)}, ${sqlStr(source)}, ${sqlStr(row.departament)}, ${sqlStr(row.carrec)}, ${appointmentDate}, ${cessationDate}, ${sqlStr(party)}, ${sqlStr(peerGroup)}) ON CONFLICT ON CONSTRAINT idx_politicians_name_unique DO UPDATE SET department = EXCLUDED.department, position = EXCLUDED.position, appointment_date = EXCLUDED.appointment_date, cessation_date = EXCLUDED.cessation_date, party = EXCLUDED.party, peer_group = EXCLUDED.peer_group, updated_at = NOW();`
      );
    }
  }

  // --- 1c. Parlament declarations ---
  const parlament = loadJSON("parlament_declarations.json");
  if (parlament) {
    console.log(`  Processing ${parlament.length} parlament entries...`);
    for (const deputy of parlament) {
      const rawName = deputy.name;
      const nameNorm = normalizeName(rawName);
      const source = "parlament";

      const party = deputy.party || partyLookup.get(nameNorm) || 'NA';
      const peerGroup = 'Diputat';

      sqlStatements.push(
        `INSERT INTO politicians (name, name_normalized, source, deputy_code, party, peer_group, slug) VALUES (${sqlStr(rawName)}, ${sqlStr(nameNorm)}, ${sqlStr(source)}, ${sqlNum(deputy.code)}, ${sqlStr(party)}, ${sqlStr(peerGroup)}, lower(replace(${sqlStr(nameNorm)}, ' ', '-'))) ON CONFLICT ON CONSTRAINT idx_politicians_name_unique DO UPDATE SET deputy_code = EXCLUDED.deputy_code, party = EXCLUDED.party, peer_group = EXCLUDED.peer_group, slug = COALESCE(politicians.slug, EXCLUDED.slug), updated_at = NOW();`
      );
    }
  }

  // --- 1c-hist. Historical Parlament deputies (previous legislatures) ---
  const historicalGroups = loadJSON("parlament_historical_groups.json");
  if (historicalGroups && Array.isArray(historicalGroups)) {
    let histAdded = 0;
    for (const group of historicalGroups) {
      for (const dep of group.deputies || []) {
        if (!dep.name) continue;
        const rawName = stripHonorifics(dep.name);
        const nameNorm = normalizeName(rawName);
        const source = "parlament";
        // Only add deputies not already covered by current legislature
        if (seen.has(nameNorm)) continue;
        const party = dep.party && dep.party !== 'NA' ? dep.party : partyLookup.get(nameNorm) || 'NA';
        seen.set(nameNorm + "|parlament-hist", { source, hasSalary: false });
        sqlStatements.push(
          `INSERT INTO politicians (name, name_normalized, source, deputy_code, party, peer_group, slug) VALUES (${sqlStr(rawName)}, ${sqlStr(nameNorm)}, 'parlament', ${sqlNum(dep.code)}, ${sqlStr(party)}, 'Diputat', lower(replace(${sqlStr(nameNorm)}, ' ', '-'))) ON CONFLICT ON CONSTRAINT idx_politicians_name_unique DO UPDATE SET deputy_code = COALESCE(politicians.deputy_code, EXCLUDED.deputy_code), party = COALESCE(NULLIF(politicians.party, 'NA'), EXCLUDED.party), slug = COALESCE(politicians.slug, EXCLUDED.slug), updated_at = NOW();`
        );
        histAdded++;
      }
    }
    console.log(`  Historical Parlament: ${histAdded} deputies from previous legislatures.`);
  }

  // --- 1d. Gobierto Direcció Pública (authoritative dates 2018-2028) ---
  const gobierto = loadJSON("gobierto_direccio_publica.json");
  if (gobierto && Array.isArray(gobierto)) {
    console.log(`  Processing ${gobierto.length} Gobierto direcció pública entries...`);
    let gobAdded = 0;
    for (const person of gobierto) {
      const rawName = person.name;
      if (!rawName) continue;
      const nameNorm = normalizeName(rawName);
      const source = "gobierto";

      // Get positions sorted by start_date (most recent first)
      const positions = (person.filtered_positions || [])
        .filter((p: any) => p.start_date)
        .sort((a: any, b: any) => (b.start_date || "").localeCompare(a.start_date || ""));

      if (positions.length === 0) continue;

      // Use the most recent position for the main record
      const latest = positions[0];
      const earliest = positions[positions.length - 1];

      const positionName = latest.name_translations?.es || person.position || null;
      const peerGroup = getPeerGroup(positionName, source);
      const party = partyLookup.get(nameNorm) || "NA";

      // Department from the person's URL or position
      const department = positionName;

      // Use earliest appointment as start, latest cessation as end
      const appointmentDate = earliest.start_date ? `'${earliest.start_date}'` : "NULL";
      const cessationDate = latest.end_date ? `'${latest.end_date}'` : "NULL";

      // Skip if we already have from retribucions (has salary)
      const existing = seen.get(nameNorm);
      if (existing && existing.hasSalary) continue;

      // Add to party lookup
      if (party !== "NA" && !partyLookup.has(nameNorm)) {
        partyLookup.set(nameNorm, party);
      }

      seen.set(nameNorm + "|gobierto", { source, hasSalary: false });

      sqlStatements.push(
        `INSERT INTO politicians (name, name_normalized, source, department, position, appointment_date, cessation_date, party, peer_group) VALUES (${sqlStr(rawName)}, ${sqlStr(nameNorm)}, ${sqlStr(source)}, ${sqlStr(department)}, ${sqlStr(positionName)}, ${appointmentDate}, ${cessationDate}, ${sqlStr(party)}, ${sqlStr(peerGroup)}) ON CONFLICT ON CONSTRAINT idx_politicians_name_unique DO UPDATE SET department = EXCLUDED.department, position = EXCLUDED.position, appointment_date = EXCLUDED.appointment_date, cessation_date = EXCLUDED.cessation_date, party = EXCLUDED.party, peer_group = EXCLUDED.peer_group, updated_at = NOW();`
      );
      gobAdded++;
    }
    console.log(`  Gobierto: ${gobAdded} entries added.`);
  }

  // --- 1e. Wikipedia governs (historical governments) ---
  const wikipedia = loadJSON("wikipedia_governs.json");
  if (wikipedia && Array.isArray(wikipedia)) {
    console.log(`  Processing ${wikipedia.length} Wikipedia govern entries...`);
    let wikiAdded = 0;
    for (const entry of wikipedia) {
      const rawName = entry.name;
      const nameNorm = normalizeName(rawName);
      const source = "wikipedia";

      // Use Wikipedia's party or fallback to partyLookup
      const party = entry.party || partyLookup.get(nameNorm) || "NA";
      const position = entry.position || null;
      const department = entry.department || null;
      const peerGroup = getPeerGroup(position, source);

      // Build appointment dates from govern years (approximate)
      const governYears = entry.govern || "";
      const startYear = governYears.split("-")[0] || null;
      const endYear = governYears.split("-")[1] || null;
      const appointmentDate = startYear ? `'${startYear}-01-01'` : "NULL";
      const cessationDate = endYear && parseInt(endYear) < 2026 ? `'${endYear}-01-01'` : "NULL";

      // Skip if we already have this person from a higher-priority source with salary
      const existingKey = seen.get(nameNorm);
      if (existingKey && existingKey.hasSalary) {
        // Already have from retribucions — but still update party if it was 'NA'
        // and Wikipedia has better data
        continue;
      }

      // Also add to partyLookup for cross-reference
      if (party !== "NA" && !partyLookup.has(nameNorm)) {
        partyLookup.set(nameNorm, party);
      }

      seen.set(nameNorm + "|wikipedia", { source, hasSalary: false });

      sqlStatements.push(
        `INSERT INTO politicians (name, name_normalized, source, department, position, appointment_date, cessation_date, party, peer_group) VALUES (${sqlStr(rawName)}, ${sqlStr(nameNorm)}, ${sqlStr(source)}, ${sqlStr(department)}, ${sqlStr(position)}, ${appointmentDate}, ${cessationDate}, ${sqlStr(party)}, ${sqlStr(peerGroup)}) ON CONFLICT ON CONSTRAINT idx_politicians_name_unique DO UPDATE SET department = EXCLUDED.department, position = EXCLUDED.position, appointment_date = EXCLUDED.appointment_date, cessation_date = EXCLUDED.cessation_date, party = EXCLUDED.party, peer_group = EXCLUDED.peer_group, updated_at = NOW();`
      );
      wikiAdded++;
    }
    console.log(`  Wikipedia: ${wikiAdded} entries added.`);
  }

  // Execute all statements
  console.log(`  Executing ${sqlStatements.length} INSERT statements...`);
  executeBatch(sqlStatements);
  console.log(`  Done. Imported politicians from all sources.`);

  // --- Unify party_history across all sources for each person ---
  console.log("  Building party_history from all sources...");
  if (!DRY_RUN) {
    runSQL(`
      UPDATE politicians p SET party_history = sub.history
      FROM (
        SELECT name_normalized,
          jsonb_agg(DISTINCT jsonb_build_object('party', party, 'source', source))
            FILTER (WHERE party IS NOT NULL AND party != 'NA') AS history
        FROM politicians
        GROUP BY name_normalized
        HAVING COUNT(DISTINCT party) FILTER (WHERE party IS NOT NULL AND party != 'NA') > 0
      ) sub
      WHERE p.name_normalized = sub.name_normalized
    `);
    const withHistory = runSQL("SELECT COUNT(*) FROM politicians WHERE party_history IS NOT NULL AND jsonb_array_length(party_history) > 1;");
    console.log(`  Politicians with multi-party history: ${withHistory}`);
  } else {
    console.log("  [DRY-RUN] Would build party_history for all politicians.");
  }

  // Print count
  if (!DRY_RUN) {
    const count = runSQL("SELECT COUNT(*) FROM politicians;");
    console.log(`  Total politicians in DB: ${count}`);
  }
}

// ---------------------------------------------------------------------------
// Step 2: Import declarations
// ---------------------------------------------------------------------------
function step2_importDeclarations(): void {
  console.log("\n=== Step 2: Import Declarations ===\n");

  const parlament = loadJSON("parlament_declarations.json");
  if (!parlament) {
    console.log("  No parlament_declarations.json — skipping.");
    return;
  }

  // Build a lookup: deputy_code → politician_id
  let deputyMap: Map<number, string>;
  if (DRY_RUN) {
    deputyMap = new Map();
  } else {
    const rows = runSQL(
      "SELECT deputy_code, id FROM politicians WHERE deputy_code IS NOT NULL AND source = 'parlament';"
    );
    deputyMap = new Map();
    for (const line of rows.split("\n")) {
      if (!line.trim()) continue;
      const [code, id] = line.split("|");
      deputyMap.set(parseInt(code, 10), id);
    }
    console.log(`  Found ${deputyMap.size} parlament politicians with deputy_code.`);
  }

  let sqlStatements: string[] = [];
  let declCount = 0;

  for (const deputy of parlament) {
    const politicianId = deputyMap.get(deputy.code);
    if (!politicianId && !DRY_RUN) {
      console.log(`  WARNING: No politician_id for deputy_code=${deputy.code} (${deputy.name})`);
      continue;
    }
    const pidSql = DRY_RUN ? "'<DRY-RUN-ID>'" : `'${politicianId}'`;

    for (const decl of deputy.declarations) {
      const realEstateCount = Array.isArray(decl.real_estate)
        ? decl.real_estate.length
        : 0;
      const realEstateTotal = Array.isArray(decl.real_estate)
        ? decl.real_estate.reduce(
            (sum: number, r: any) => sum + (r.cadastral_value || 0),
            0
          )
        : 0;
      const financialTotal = Array.isArray(decl.financial_assets)
        ? decl.financial_assets.reduce(
            (sum: number, f: any) => sum + (f.value || 0),
            0
          )
        : 0;
      const vehiclesCount = Array.isArray(decl.vehicles)
        ? decl.vehicles.length
        : 0;
      const debtsTotal = Array.isArray(decl.debts)
        ? decl.debts.reduce(
            (sum: number, d: any) => sum + (d.pending_amount || 0),
            0
          )
        : 0;

      // Escape raw_data JSON
      const rawDataJson = JSON.stringify({
        real_estate: decl.real_estate || [],
        financial_assets: decl.financial_assets || [],
        vehicles: decl.vehicles || [],
        debts: decl.debts || [],
      });

      sqlStatements.push(
        `INSERT INTO political_declarations (politician_id, deputy_code, legislature, declaration_date, source, real_estate_count, real_estate_total, financial_assets_total, vehicles_count, debts_total, total_assets, total_patrimony_net, raw_data) VALUES (${pidSql}, ${sqlNum(decl.deputy_code)}, ${sqlNum(decl.legislature)}, ${sqlStr(decl.declaration_date)}, 'live', ${sqlNum(realEstateCount)}, ${sqlNum(realEstateTotal)}, ${sqlNum(financialTotal)}, ${sqlNum(vehiclesCount)}, ${sqlNum(debtsTotal)}, ${sqlNum(decl.total_assets)}, ${sqlNum(decl.total_patrimony_net)}, ${sqlStr(rawDataJson)}::jsonb) ON CONFLICT (deputy_code, legislature, source) DO UPDATE SET politician_id = EXCLUDED.politician_id, declaration_date = EXCLUDED.declaration_date, real_estate_count = EXCLUDED.real_estate_count, real_estate_total = EXCLUDED.real_estate_total, financial_assets_total = EXCLUDED.financial_assets_total, vehicles_count = EXCLUDED.vehicles_count, debts_total = EXCLUDED.debts_total, total_assets = EXCLUDED.total_assets, total_patrimony_net = EXCLUDED.total_patrimony_net, raw_data = EXCLUDED.raw_data;`
      );
      declCount++;
    }
  }

  // Also try wayback_declarations (flat array of WaybackDeclaration objects)
  const wayback = loadJSON("wayback_declarations.json");
  if (wayback && Array.isArray(wayback) && wayback.length > 0) {
    console.log(`  Processing ${wayback.length} wayback declaration entries...`);
    for (const decl of wayback) {
      const dcode = decl.deputy_code;
      if (!dcode) continue;
      const politicianId = deputyMap.get(dcode);
      if (!politicianId && !DRY_RUN) {
        console.log(`  WARNING: No politician_id for wayback deputy_code=${dcode} (${decl.deputy_name})`);
        continue;
      }
      const pidSql = DRY_RUN ? "'<DRY-RUN-ID>'" : `'${politicianId}'`;

      const realEstateCount = (decl.real_estate || []).length;
      const realEstateTotal = (decl.real_estate || []).reduce((s: number, r: any) => s + (r.cadastral_value || 0), 0);
      const financialTotal = (decl.financial_assets || []).reduce((s: number, f: any) => s + (f.value || 0), 0);
      const vehiclesCount = (decl.vehicles || []).length;
      const debtsTotal = (decl.debts || []).reduce((s: number, d: any) => s + (d.pending_amount || 0), 0);
      const rawDataJson = JSON.stringify({
        real_estate: decl.real_estate || [],
        financial_assets: decl.financial_assets || [],
        vehicles: decl.vehicles || [],
        debts: decl.debts || [],
      });

      sqlStatements.push(
        `INSERT INTO political_declarations (politician_id, deputy_code, legislature, declaration_date, source, wayback_timestamp, real_estate_count, real_estate_total, financial_assets_total, vehicles_count, debts_total, total_assets, total_patrimony_net, raw_data) VALUES (${pidSql}, ${sqlNum(dcode)}, ${sqlNum(decl.legislature)}, ${sqlStr(decl.declaration_date)}, 'wayback', ${sqlStr(decl.wayback_timestamp || null)}, ${sqlNum(realEstateCount)}, ${sqlNum(realEstateTotal)}, ${sqlNum(financialTotal)}, ${sqlNum(vehiclesCount)}, ${sqlNum(debtsTotal)}, ${sqlNum(decl.total_assets)}, ${sqlNum(decl.total_patrimony_net)}, ${sqlStr(rawDataJson)}::jsonb) ON CONFLICT (deputy_code, legislature, source) DO UPDATE SET politician_id = EXCLUDED.politician_id, declaration_date = EXCLUDED.declaration_date, real_estate_count = EXCLUDED.real_estate_count, real_estate_total = EXCLUDED.real_estate_total, financial_assets_total = EXCLUDED.financial_assets_total, vehicles_count = EXCLUDED.vehicles_count, debts_total = EXCLUDED.debts_total, total_assets = EXCLUDED.total_assets, total_patrimony_net = EXCLUDED.total_patrimony_net, raw_data = EXCLUDED.raw_data;`
      );
      declCount++;
    }
  }

  console.log(`  Executing ${sqlStatements.length} INSERT statements (${declCount} declarations)...`);
  executeBatch(sqlStatements);

  if (!DRY_RUN) {
    const count = runSQL("SELECT COUNT(*) FROM political_declarations;");
    console.log(`  Total declarations in DB: ${count}`);
  }
}

// ---------------------------------------------------------------------------
// Step 3: Import BORME conflicts
// ---------------------------------------------------------------------------
function step3_importConflicts(): void {
  console.log("\n=== Step 3: Import BORME Conflicts ===\n");

  const crossref = loadJSON("borme_crossref.json");
  if (!crossref) {
    console.log("  No borme_crossref.json — skipping.");
    return;
  }

  // Build lookup: name_normalized → politician_id (from all sources, prefer retribucions)
  let nameMap: Map<string, string>;
  if (DRY_RUN) {
    nameMap = new Map();
  } else {
    const rows = runSQL(
      "SELECT name_normalized, id, source FROM politicians ORDER BY CASE source WHEN 'retribucions' THEN 1 WHEN 'activitats' THEN 2 WHEN 'parlament' THEN 3 ELSE 4 END;"
    );
    nameMap = new Map();
    for (const line of rows.split("\n")) {
      if (!line.trim()) continue;
      const [nameNorm, id, _source] = line.split("|");
      if (!nameMap.has(nameNorm)) {
        nameMap.set(nameNorm, id);
      }
    }
    console.log(`  Built name lookup with ${nameMap.size} unique politicians.`);
  }

  // Build CIF → entity_id lookup for companies in crossref
  const allNifs = new Set<string>();
  for (const entry of crossref) {
    for (const role of entry.roles || []) {
      if (role.company_nif) allNifs.add(role.company_nif);
    }
  }

  let entityMap: Map<string, { id: string; name: string }>;
  if (DRY_RUN || allNifs.size === 0) {
    entityMap = new Map();
  } else {
    const nifsArray = Array.from(allNifs)
      .map((n) => `'${escapeSQL(n)}'`)
      .join(",");
    const rows = runSQL(
      `SELECT cif, id, name FROM entities WHERE cif IN (${nifsArray});`
    );
    entityMap = new Map();
    for (const line of rows.split("\n")) {
      if (!line.trim()) continue;
      const parts = line.split("|");
      if (parts.length >= 3) {
        entityMap.set(parts[0], { id: parts[1], name: parts[2] });
      }
    }
    console.log(`  Matched ${entityMap.size} of ${allNifs.size} company NIFs to entities.`);
  }

  let sqlStatements: string[] = [];
  let conflictCount = 0;

  // First, clear existing conflicts to avoid duplicates on re-run
  sqlStatements.push("DELETE FROM political_conflicts;");

  for (const entry of crossref) {
    const nameNorm = normalizeName(entry.politician_name);
    const politicianId = nameMap.get(nameNorm);
    if (!politicianId && !DRY_RUN) {
      console.log(`  WARNING: No politician_id for "${entry.politician_name}" (norm: ${nameNorm})`);
      continue;
    }
    const pidSql = DRY_RUN ? "'<DRY-RUN-ID>'" : `'${politicianId}'`;

    for (const role of entry.roles || []) {
      const roleType = classifyBormeRole(role.role);
      const institutional = isInstitutionalTie(role.role, role.company_nif, role.company_name);
      const entity = entityMap.get(role.company_nif);
      const entityIdSql = entity ? `'${entity.id}'` : "NULL";
      const entityNameSql = entity ? sqlStr(entity.name) : sqlStr(role.entity_name);
      const grantsEur = role.total_amount ?? 0;
      const contractsEur = role.total_contract_amount ?? 0;
      const totalPublicFunds = (grantsEur || 0) + (contractsEur || 0);

      sqlStatements.push(
        `INSERT INTO political_conflicts (politician_id, borme_person_name, company_name, company_nif, entity_id, entity_name, borme_role, borme_role_type, is_institutional, date_start, date_end, grants_eur, contracts_eur, total_public_funds) VALUES (${pidSql}, ${sqlStr(entry.borme_person_name)}, ${sqlStr(role.company_name)}, ${sqlStr(role.company_nif)}, ${entityIdSql}, ${entityNameSql}, ${sqlStr(role.role)}, ${sqlStr(roleType)}, ${institutional}, ${sqlDate(role.date_start)}, ${sqlDate(role.date_end)}, ${sqlNum(grantsEur)}, ${sqlNum(contractsEur)}, ${sqlNum(totalPublicFunds)});`
      );
      conflictCount++;
    }
  }

  console.log(`  Executing ${sqlStatements.length} statements (${conflictCount} conflicts)...`);
  executeBatch(sqlStatements);

  if (!DRY_RUN) {
    const count = runSQL("SELECT COUNT(*) FROM political_conflicts;");
    console.log(`  Total conflicts in DB: ${count}`);
  }
}

// ---------------------------------------------------------------------------
// Step 4: Compute Efecte Carrec
// ---------------------------------------------------------------------------
function step4_computeEfecteCarrec(): void {
  console.log("\n=== Step 4: Compute Efecte Carrec (v2 — salt percentil) ===\n");

  if (DRY_RUN) {
    console.log("  [DRY-RUN] Would compute efecte carrec from declarations with 2+ legislatures.");
    return;
  }

  // Find politicians with 2+ declarations across different legislatures
  const declRows = runSQL(
    "SELECT politician_id, deputy_code, legislature, total_patrimony_net FROM political_declarations WHERE total_patrimony_net IS NOT NULL ORDER BY politician_id, legislature ASC;"
  );

  if (!declRows) {
    console.log("  No declarations found — skipping.");
    return;
  }

  // Group by politician_id
  const byPolitician = new Map<
    string,
    Array<{ legislature: number; net: number; deputyCode: number }>
  >();

  // Also group ALL declarations by legislature for percentile calculation
  const byLegislature = new Map<number, number[]>(); // legislature → array of net values

  for (const line of declRows.split("\n")) {
    if (!line.trim()) continue;
    const [pid, dcode, leg, net] = line.split("|");
    const legNum = parseInt(leg, 10);
    const netNum = parseFloat(net);
    if (isNaN(legNum) || isNaN(netNum)) continue;

    if (!byPolitician.has(pid)) byPolitician.set(pid, []);
    byPolitician.get(pid)!.push({
      legislature: legNum,
      net: netNum,
      deputyCode: parseInt(dcode, 10),
    });

    if (!byLegislature.has(legNum)) byLegislature.set(legNum, []);
    byLegislature.get(legNum)!.push(netNum);
  }

  console.log("  Declarations by legislature:");
  for (const [leg, nets] of [...byLegislature.entries()].sort((a, b) => a[0] - b[0])) {
    console.log(`    Legislature ${leg}: ${nets.length} declarations`);
  }

  // Helper: compute percentile rank of value within array
  function percentileOf(value: number, allValues: number[]): number {
    if (allValues.length === 0) return 50;
    const below = allValues.filter(v => v < value).length;
    return (below / allValues.length) * 100;
  }

  // Average salary for salaris_equivalents context
  const SALARI_MITJA_CATALUNYA = 28_500; // EUR/year, INE 2024

  // Get salary data for legacy efecte_ratio (kept for backwards compat)
  const salaryRows = runSQL(
    "SELECT name_normalized, salary_eur FROM politicians WHERE salary_eur IS NOT NULL AND source = 'retribucions';"
  );
  const salaryByNorm = new Map<string, number>();
  for (const line of salaryRows.split("\n")) {
    if (!line.trim()) continue;
    const [nameNorm, sal] = line.split("|");
    salaryByNorm.set(nameNorm, parseFloat(sal));
  }

  const pidToNorm = new Map<string, string>();
  const pidRows = runSQL("SELECT id, name_normalized FROM politicians;");
  for (const line of pidRows.split("\n")) {
    if (!line.trim()) continue;
    const [id, nameNorm] = line.split("|");
    pidToNorm.set(id, nameNorm);
  }

  const DEFAULT_DEPUTY_SALARY = 80000;

  let sqlStatements: string[] = [];
  sqlStatements.push("DELETE FROM political_efecte_carrec;");

  // First pass: compute salt_percentil for all politicians with 2+ legislatures
  const allSaltPercentils: number[] = [];
  const politicianData: Array<{
    pid: string;
    earliest: { legislature: number; net: number };
    latest: { legislature: number; net: number };
    changeEur: number;
    percentilInicial: number;
    percentilFinal: number;
    saltPercentil: number;
    efecteRatio: number | null;
    estimatedSalaryTotal: number;
    salaris: number;
    dataConfidence: 'high' | 'partial';
  }> = [];

  for (const [pid, decls] of byPolitician.entries()) {
    if (decls.length < 2) continue;

    const uniqueLegs = [...new Set(decls.map((d) => d.legislature))].sort((a, b) => a - b);
    if (uniqueLegs.length < 2) continue;

    const earliest = decls.find((d) => d.legislature === uniqueLegs[0])!;
    const latest = decls.find((d) => d.legislature === uniqueLegs[uniqueLegs.length - 1])!;

    const changeEur = latest.net - earliest.net;

    // Percentile jump: where was this politician in their first vs last legislature?
    const firstLegValues = byLegislature.get(earliest.legislature) || [];
    const lastLegValues = byLegislature.get(latest.legislature) || [];

    const percentilInicial = percentileOf(earliest.net, firstLegValues);
    const percentilFinal = percentileOf(latest.net, lastLegValues);
    const saltPercentil = percentilFinal - percentilInicial;

    // Data confidence: 'high' if both legislatures have ≥20 peers
    const dataConfidence: 'high' | 'partial' =
      firstLegValues.length >= 20 && lastLegValues.length >= 20 ? 'high' : 'partial';

    // Legacy efecte_ratio (kept for backwards compat)
    const yearsBetween = (uniqueLegs.length - 1) * 4;
    const nameNorm = pidToNorm.get(pid);
    const salary = (nameNorm ? salaryByNorm.get(nameNorm) : null) ?? DEFAULT_DEPUTY_SALARY;
    const estimatedSalaryTotal = salary * yearsBetween;
    const expectedSavings = estimatedSalaryTotal * 0.3;
    const efecteRatio = expectedSavings > 0 ? changeEur / expectedSavings : null;

    const salaris = changeEur / SALARI_MITJA_CATALUNYA;

    allSaltPercentils.push(saltPercentil);
    politicianData.push({
      pid, earliest, latest, changeEur,
      percentilInicial, percentilFinal, saltPercentil,
      efecteRatio, estimatedSalaryTotal, salaris, dataConfidence,
    });
  }

  // Second pass: generate SQL with all computed values
  // Also update data_confidence on politicians table
  const confidenceUpdates: string[] = [];

  for (const pd of politicianData) {
    const changePct = pd.earliest.net !== 0
      ? (pd.changeEur / Math.abs(pd.earliest.net)) * 100
      : null;

    sqlStatements.push(
      `INSERT INTO political_efecte_carrec (politician_id, earliest_legislature, latest_legislature, earliest_net, latest_net, change_eur, change_pct, estimated_salary_total, efecte_ratio, percentil_inicial, percentil_final, salt_percentil, salaris_equivalents) VALUES ('${pd.pid}', ${pd.earliest.legislature}, ${pd.latest.legislature}, ${sqlNum(pd.earliest.net)}, ${sqlNum(pd.latest.net)}, ${sqlNum(pd.changeEur)}, ${sqlNum(changePct != null ? Math.round(changePct * 100) / 100 : null)}, ${sqlNum(pd.estimatedSalaryTotal)}, ${sqlNum(pd.efecteRatio != null ? Math.round(pd.efecteRatio * 100) / 100 : null)}, ${sqlNum(Math.round(pd.percentilInicial * 100) / 100)}, ${sqlNum(Math.round(pd.percentilFinal * 100) / 100)}, ${sqlNum(Math.round(pd.saltPercentil * 100) / 100)}, ${sqlNum(Math.round(pd.salaris * 100) / 100)}) ON CONFLICT (politician_id) DO UPDATE SET earliest_legislature = EXCLUDED.earliest_legislature, latest_legislature = EXCLUDED.latest_legislature, earliest_net = EXCLUDED.earliest_net, latest_net = EXCLUDED.latest_net, change_eur = EXCLUDED.change_eur, change_pct = EXCLUDED.change_pct, estimated_salary_total = EXCLUDED.estimated_salary_total, efecte_ratio = EXCLUDED.efecte_ratio, percentil_inicial = EXCLUDED.percentil_inicial, percentil_final = EXCLUDED.percentil_final, salt_percentil = EXCLUDED.salt_percentil, salaris_equivalents = EXCLUDED.salaris_equivalents;`
    );

    confidenceUpdates.push(
      `UPDATE politicians SET data_confidence = '${pd.dataConfidence}' WHERE id = '${pd.pid}';`
    );
  }

  console.log(`  ${byPolitician.size} politicians with declarations, ${politicianData.length} with 2+ legislatures.`);
  console.log(`  Salt percentil range: ${Math.min(...allSaltPercentils).toFixed(1)} to ${Math.max(...allSaltPercentils).toFixed(1)}`);

  if (politicianData.length > 0) {
    console.log(`  Executing ${sqlStatements.length} efecte carrec statements...`);
    executeBatch(sqlStatements);
    console.log(`  Executing ${confidenceUpdates.length} data_confidence updates...`);
    executeBatch(confidenceUpdates);
  } else {
    console.log("  No politicians with multiple legislatures — nothing to compute.");
  }

  if (!DRY_RUN) {
    const count = runSQL("SELECT COUNT(*) FROM political_efecte_carrec;");
    console.log(`  Total efecte_carrec records in DB: ${count}`);
  }
}

// ---------------------------------------------------------------------------
// Batch execution: combine statements into multi-statement psql calls
// to avoid one docker exec per INSERT (which is very slow).
// ---------------------------------------------------------------------------
function executeBatch(statements: string[]): void {
  if (DRY_RUN) {
    console.log(`  [DRY-RUN] Would execute ${statements.length} SQL statements.`);
    for (const s of statements.slice(0, 5)) {
      const preview = s.length > 200 ? s.slice(0, 200) + "..." : s;
      console.log(`    ${preview}`);
    }
    if (statements.length > 5) {
      console.log(`    ... and ${statements.length - 5} more.`);
    }
    return;
  }

  // Combine into batches of ~50 statements to balance speed vs command length
  const BATCH_SIZE = 50;
  let executed = 0;

  for (let i = 0; i < statements.length; i += BATCH_SIZE) {
    const batch = statements.slice(i, i + BATCH_SIZE);
    const combined = batch.join(" ");

    try {
      execSync(`${PSQL_PREFIX} -c ${shellQuote(combined)}`, {
        encoding: "utf-8",
        timeout: 60000,
        maxBuffer: 50 * 1024 * 1024,
      });
    } catch (e: any) {
      // On batch failure, fall back to one-by-one to identify the problematic statement
      console.log(
        `  Batch ${Math.floor(i / BATCH_SIZE) + 1} failed, retrying individually...`
      );
      for (const stmt of batch) {
        try {
          execSync(`${PSQL_PREFIX} -c ${shellQuote(stmt)}`, {
            encoding: "utf-8",
            timeout: 30000,
            maxBuffer: 10 * 1024 * 1024,
          });
        } catch (e2: any) {
          const preview =
            stmt.length > 300 ? stmt.slice(0, 300) + "..." : stmt;
          console.error(`  ERROR on statement: ${preview}`);
          console.error(`  ${(e2 as Error).message?.slice(0, 200)}`);
        }
      }
    }

    executed += batch.length;
    if (executed % 200 === 0 || executed === statements.length) {
      console.log(`  Progress: ${executed}/${statements.length} statements`);
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  console.log("=== Political Data Import ===");
  console.log(`  Data dir: ${DATA_DIR}`);
  console.log(`  Dry run: ${DRY_RUN}`);
  console.log(`  Step: ${ONLY_STEP ?? "all"}`);

  // Verify tables exist
  if (!DRY_RUN) {
    try {
      runSQL(
        "SELECT 1 FROM politicians LIMIT 0;"
      );
    } catch {
      console.error(
        "ERROR: politicians table does not exist. Apply migration first:\n  supabase migration up"
      );
      process.exit(1);
    }
  }

  const startTime = Date.now();

  if (!ONLY_STEP || ONLY_STEP === 1) step1_importPoliticians();
  if (!ONLY_STEP || ONLY_STEP === 2) step2_importDeclarations();
  if (!ONLY_STEP || ONLY_STEP === 3) step3_importConflicts();
  if (!ONLY_STEP || ONLY_STEP === 4) step4_computeEfecteCarrec();
  if (!ONLY_STEP || ONLY_STEP === 5) step5_linkPersons();

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n=== Done in ${elapsed}s ===`);
}

// ---------------------------------------------------------------------------
// Step 5: Link politicians to persons identity hub
// ---------------------------------------------------------------------------
function step5_linkPersons(): void {
  console.log("\n=== Step 5: Link Politicians → Persons ===\n");

  // Step 5a: Link politicians to existing persons
  const linked = runSQL(`
    UPDATE politicians pol
    SET person_id = p.id, updated_at = NOW()
    FROM persons p
    WHERE pol.name_normalized = p.name_normalized
      AND pol.person_id IS NULL;
  `);
  const linkedCount = linked.match(/UPDATE (\d+)/)?.[1] ?? "?";
  console.log(`  Linked to existing persons: ${linkedCount}`);

  // Step 5b: Create persons rows for unmatched politicians
  const created = runSQL(`
    INSERT INTO persons (name_normalized, name_display)
    SELECT DISTINCT ON (pol.name_normalized) pol.name_normalized, pol.name
    FROM politicians pol
    WHERE pol.person_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM persons p WHERE p.name_normalized = pol.name_normalized)
    ON CONFLICT (name_normalized) DO NOTHING;
  `);
  const createdCount = created.match(/INSERT 0 (\d+)/)?.[1] ?? "0";
  console.log(`  Created new persons: ${createdCount}`);

  // Step 5c: Link newly created persons
  const relinked = runSQL(`
    UPDATE politicians pol
    SET person_id = p.id, updated_at = NOW()
    FROM persons p
    WHERE pol.name_normalized = p.name_normalized
      AND pol.person_id IS NULL;
  `);
  const relinkedCount = relinked.match(/UPDATE (\d+)/)?.[1] ?? "0";
  console.log(`  Linked newly created: ${relinkedCount}`);

  // Verify
  const total = runSQL(
    "SELECT COUNT(*) FROM politicians WHERE person_id IS NULL;"
  ).trim();
  if (total !== "0") {
    console.warn(`  WARNING: ${total} politicians still unlinked!`);
  } else {
    console.log("  All politicians linked to persons.");
  }
}

main();
