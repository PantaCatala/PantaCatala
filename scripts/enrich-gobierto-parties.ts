/**
 * enrich-gobierto-parties.ts
 *
 * Assigns party affiliations to Gobierto Direccio Publica politicians
 * based on which government period they served in and which department
 * they belonged to (for coalition governments).
 *
 * Usage:
 *   npx tsx scripts/enrich-gobierto-parties.ts              # update DB
 *   npx tsx scripts/enrich-gobierto-parties.ts --dry-run    # print changes only
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// ---------------------------------------------------------------------------
// Helpers (same pattern as import-political-data.ts)
// ---------------------------------------------------------------------------
function shellQuote(s: string): string {
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
}

function escapeSQL(s: string): string {
  return s.replace(/'/g, "''");
}

function runSQL(sql: string): string {
  if (DRY_RUN) {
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

function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function executeBatch(statements: string[]): void {
  if (DRY_RUN) {
    console.log(`  [DRY-RUN] Would execute ${statements.length} SQL statements.`);
    for (const s of statements.slice(0, 10)) {
      const preview = s.length > 200 ? s.slice(0, 200) + "..." : s;
      console.log(`    ${preview}`);
    }
    if (statements.length > 10) {
      console.log(`    ... and ${statements.length - 10} more.`);
    }
    return;
  }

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
      console.log(`  Batch ${Math.floor(i / BATCH_SIZE) + 1} failed, retrying individually...`);
      for (const stmt of batch) {
        try {
          execSync(`${PSQL_PREFIX} -c ${shellQuote(stmt)}`, {
            encoding: "utf-8",
            timeout: 30000,
            maxBuffer: 10 * 1024 * 1024,
          });
        } catch (e2: any) {
          const preview = stmt.length > 300 ? stmt.slice(0, 300) + "..." : stmt;
          console.error(`  ERROR on statement: ${preview}`);
          console.error(`  ${(e2 as Error).message?.slice(0, 200)}`);
        }
      }
    }

    executed += batch.length;
    if (executed % 100 === 0 || executed === statements.length) {
      console.log(`  Progress: ${executed}/${statements.length} statements`);
    }
  }
}

// ---------------------------------------------------------------------------
// Department ID → department name mapping (from Gobierto data analysis)
// Each department_id maps to a specific Generalitat department in a time period.
// ---------------------------------------------------------------------------
type GovernPeriod = "torra" | "aragones_junts" | "aragones_erc" | "illa";

interface DeptMapping {
  department: string;
  govern: GovernPeriod;
}

// Department ID → department description and govern period
// Derived from conseller titles and date ranges in the Gobierto data
const DEPT_ID_MAP: Record<number, DeptMapping> = {
  // === Govern Torra (2017-07 to 2021-05) ===
  // JxCat departments
  77172: { department: "Economia i Hisenda (Torra)", govern: "torra" },           // VP + Economia i Hisenda
  77176: { department: "Presidència (Torra)", govern: "torra" },                  // Presidència
  77177: { department: "Empresa i Coneixement (Torra)", govern: "torra" },        // Empresa i Coneixement
  77180: { department: "Ensenyament/Educació (Torra)", govern: "torra" },         // Ensenyament (old name for Educació)
  77175: { department: "Justícia (Torra)", govern: "torra" },                     // Justícia
  77187: { department: "Cultura (Torra)", govern: "torra" },                      // Cultura
  77194: { department: "Governació (Torra)", govern: "torra" },                   // Governació (pre-Polítiques Digitals)
  77185: { department: "Delegacions (Torra)", govern: "torra" },                  // Delegacions
  77184: { department: "Comissió (Torra)", govern: "torra" },                     // Comissió
  77186: { department: "Presidència Generalitat", govern: "torra" },              // President

  // ERC departments (Torra)
  77182: { department: "Treball, Afers Socials i Famílies (Torra)", govern: "torra" },
  77178: { department: "Territori i Sostenibilitat (Torra)", govern: "torra" },
  77173: { department: "Agricultura (Torra)", govern: "torra" },                  // Also continues into later governs
  77188: { department: "Acció Exterior i Transparència (Torra)", govern: "torra" },
  77183: { department: "Interior (Torra)", govern: "torra" },
  77181: { department: "Salut (Torra)", govern: "torra" },

  // Polítiques Digitals (Torra - JxCat)
  77195: { department: "Polítiques Digitals (Torra-reorganització)", govern: "torra" },
  77196: { department: "Polítiques Digitals i Administració Pública (Torra)", govern: "torra" },

  // Educació (Torra - post reorganization, JxCat)
  77189: { department: "Educació (Torra-Aragonès)", govern: "torra" },

  // === Govern Aragonès - Junts departments (2021-05 to 2022-10) ===
  77179: { department: "Economia i Hisenda (Aragonès)", govern: "aragones_junts" },
  77193: { department: "Empresa i Treball (Aragonès)", govern: "aragones_junts" },
  77201: { department: "Polítiques Digitals i Territori (Aragonès-Junts)", govern: "aragones_junts" },
  77205: { department: "Polítiques Digitals i Territori (Aragonès-Junts bis)", govern: "aragones_junts" },
  77204: { department: "Recerca i Universitats (Aragonès)", govern: "aragones_junts" },
  77171: { department: "Acció Exterior i Govern Obert (Aragonès-Junts)", govern: "aragones_junts" },
  77199: { department: "Acció Exterior (Aragonès transitional)", govern: "aragones_junts" },
  77174: { department: "Drets Socials (Aragonès-Junts)", govern: "aragones_junts" },
  77198: { department: "ICIP (Aragonès)", govern: "aragones_junts" },
  77202: { department: "Autoritat Competència (Aragonès)", govern: "aragones_junts" },

  // === Govern Aragonès - ERC departments ===
  77200: { department: "Acció Climàtica, Alimentació i Agenda Rural (Aragonès)", govern: "aragones_erc" },
  77206: { department: "Igualtat i Feminismes (Aragonès)", govern: "aragones_erc" },

  // === Post-Junts exit (Oct 2022) - All ERC ===
  77190: { department: "Acció Exterior i UE (Aragonès post-Junts)", govern: "aragones_erc" },
  77197: { department: "Justícia, Drets i Memòria (Aragonès post-Junts)", govern: "aragones_erc" },
  77203: { department: "Territori (Aragonès post-Junts)", govern: "aragones_erc" },
  77209: { department: "ICF (Aragonès post-Junts)", govern: "aragones_erc" },
  77216: { department: "Protecció Dades (Aragonès)", govern: "aragones_erc" },
  77218: { department: "CTESC (Aragonès)", govern: "aragones_erc" },
  77191: { department: "GAIP (independent body)", govern: "aragones_erc" },

  // === Govern Illa (2024-08 onwards) - PSC + Comuns ===
  // PSC departments
  77207: { department: "Interior i Seguretat Pública (Illa)", govern: "illa" },
  77210: { department: "Economia i Finances (Illa)", govern: "illa" },
  77212: { department: "Justícia i Qualitat Democràtica (Illa)", govern: "illa" },
  77213: { department: "Unió Europea i Acció Exterior (Illa)", govern: "illa" },
  77214: { department: "Educació i Formació Professional (Illa)", govern: "illa" },
  77215: { department: "Esports (Illa)", govern: "illa" },
  77217: { department: "Política Lingüística (Illa)", govern: "illa" },

  // Comuns departments (Illa)
  77211: { department: "Territori, Habitatge i Transició Ecològica (Illa)", govern: "illa" },
  77208: { department: "Igualtat i Feminisme (Illa)", govern: "illa" },
  77192: { department: "Drets Socials i Inclusió (Illa)", govern: "illa" },
};

// ---------------------------------------------------------------------------
// Party resolution logic
// ---------------------------------------------------------------------------

// Govern Torra: JxCat departments
const TORRA_JXCAT_DEPTS = new Set([
  77172, // Economia i Hisenda
  77176, // Presidència
  77177, // Empresa i Coneixement
  77180, // Ensenyament/Educació
  77175, // Justícia
  77187, // Cultura
  77194, // Governació
  77195, // Polítiques Digitals (reorganització)
  77196, // Polítiques Digitals i Admin Pública
  77185, // Delegacions
  77184, // Comissió
  77189, // Educació (post reorganization)
]);

// Govern Torra: ERC departments
const TORRA_ERC_DEPTS = new Set([
  77182, // Treball, Afers Socials i Famílies
  77178, // Territori i Sostenibilitat
  77173, // Agricultura
  77188, // Acció Exterior i Transparència
  77183, // Interior
  77181, // Salut
]);

// Govern Aragonès: Junts departments (until Oct 2022)
const ARAGONES_JUNTS_DEPTS = new Set([
  77179, // Economia i Hisenda
  77193, // Empresa i Treball
  77201, // Polítiques Digitals i Territori
  77205, // Polítiques Digitals i Territori (bis)
  77204, // Recerca i Universitats
  77171, // Acció Exterior i Govern Obert
  77199, // Acció Exterior (transitional)
  77174, // Drets Socials
  77198, // ICIP
  77202, // Autoritat Competència
]);

// Govern Aragonès: ERC departments
const ARAGONES_ERC_DEPTS = new Set([
  77176, // Presidència (continues from Torra but now ERC-led)
  77183, // Interior (continues)
  77181, // Salut (continues)
  77189, // Educació (continues)
  77187, // Cultura
  77175, // Justícia (continues from Torra, now ERC)
  77200, // Acció Climàtica, Alimentació i Agenda Rural
  77206, // Igualtat i Feminismes
  77197, // Justícia, Drets i Memòria (post Oct 2022)
  77190, // Acció Exterior i UE (post Oct 2022)
  77203, // Territori (post Oct 2022)
  77209, // ICF (post Oct 2022)
  77173, // Agricultura (continues)
  77216, // Protecció Dades
  77218, // CTESC
  77191, // GAIP
]);

// Govern Illa: PSC departments
const ILLA_PSC_DEPTS = new Set([
  77176, // Presidència
  77207, // Interior i Seguretat Pública
  77210, // Economia i Finances
  77212, // Justícia i Qualitat Democràtica
  77213, // Unió Europea i Acció Exterior
  77214, // Educació i Formació Professional
  77215, // Esports
  77217, // Política Lingüística
  77181, // Salut
  77187, // Cultura
  77173, // Agricultura
  77193, // Empresa i Treball
  77204, // Recerca i Universitats
  77192, // Drets Socials i Inclusió
]);

// Govern Illa: Comuns departments
const ILLA_COMUNS_DEPTS = new Set([
  77211, // Territori, Habitatge i Transició Ecològica
  77208, // Igualtat i Feminisme
]);

/**
 * Determine the govern period from a start_date.
 */
function getGovernPeriod(startDate: string): "torra" | "aragones" | "illa" | null {
  if (!startDate) return null;
  const d = new Date(startDate);
  const torra_start = new Date("2018-06-01");
  const aragones_start = new Date("2021-05-25");
  const junts_exit = new Date("2022-10-15");
  const illa_start = new Date("2024-08-10");

  if (d >= illa_start) return "illa";
  if (d >= aragones_start) return "aragones";
  if (d >= torra_start) return "torra";
  // Pre-Torra (Puigdemont era) — treat similarly to Torra for JxCat/ERC split
  return "torra";
}

/**
 * Resolve party for a given department_id and start_date.
 */
function resolveParty(departmentId: number, startDate: string): string | null {
  const govern = getGovernPeriod(startDate);
  if (!govern) return null;

  const juntsExit = new Date("2022-10-15");
  const startD = new Date(startDate);

  switch (govern) {
    case "torra":
      if (TORRA_JXCAT_DEPTS.has(departmentId)) return "JxCat";
      if (TORRA_ERC_DEPTS.has(departmentId)) return "ERC";
      // President
      if (departmentId === 77186) return "JxCat"; // Torra was JxCat
      return null;

    case "aragones":
      // Before Junts exit: check both Junts and ERC depts
      if (startD < juntsExit) {
        if (ARAGONES_JUNTS_DEPTS.has(departmentId)) return "Junts";
        if (ARAGONES_ERC_DEPTS.has(departmentId)) return "ERC";
      } else {
        // After Junts exit: everything is ERC
        if (ARAGONES_ERC_DEPTS.has(departmentId)) return "ERC";
        // Departments that were Junts but are now ERC-managed
        if (ARAGONES_JUNTS_DEPTS.has(departmentId)) return "ERC";
      }
      // President
      if (departmentId === 77186) return "ERC"; // Aragonès was ERC
      return null;

    case "illa":
      if (ILLA_COMUNS_DEPTS.has(departmentId)) return "Comuns";
      if (ILLA_PSC_DEPTS.has(departmentId)) return "PSC";
      // President
      if (departmentId === 77186) return "PSC"; // Illa is PSC
      // Default for Illa govern: PSC (majority party)
      return "PSC";
  }

  return null;
}

/**
 * Also try keyword-based resolution from position title as fallback.
 */
function resolvePartyFromPosition(position: string, startDate: string): string | null {
  if (!position || !startDate) return null;
  const govern = getGovernPeriod(startDate);
  const pos = position.toLowerCase();

  if (govern === "torra") {
    // JxCat departments
    if (/presid[eè]ncia/.test(pos)) return "JxCat";
    if (/economi|hisenda|finan[cç]/.test(pos)) return "JxCat";
    if (/empresa|coneixement/.test(pos)) return "JxCat";
    if (/educa|ensenyament/.test(pos)) return "JxCat";
    if (/just[ií]cia/.test(pos)) return "JxCat";
    if (/cultura/.test(pos)) return "JxCat";
    if (/pol[ií]tiques\s+digitals|administraci[oó]\s+p[uú]blica/.test(pos)) return "JxCat";
    // ERC departments
    if (/treball|afers\s+socials|fam[ií]lies/.test(pos)) return "ERC";
    if (/territori|sostenibilitat/.test(pos)) return "ERC";
    if (/agricultura|ramaderia|pesca|alimentaci[oó]/.test(pos)) return "ERC";
    if (/acci[oó]\s+exterior|transpar[eè]ncia/.test(pos)) return "ERC";
    if (/interior/.test(pos)) return "ERC";
    if (/salut/.test(pos)) return "ERC";
  }

  if (govern === "aragones") {
    const juntsExit = new Date("2022-10-15");
    const d = new Date(startDate);
    // ERC departments
    if (/presid[eè]ncia/.test(pos)) return "ERC";
    if (/interior/.test(pos)) return "ERC";
    if (/salut/.test(pos)) return "ERC";
    if (/educa/.test(pos)) return "ERC";
    if (/cultura/.test(pos)) return "ERC";
    if (/igualtat|feminism/.test(pos)) return "ERC";
    if (/just[ií]cia/.test(pos)) return "ERC";
    if (/acci[oó]\s+clim[aà]tica|agenda\s+rural/.test(pos)) return "ERC";
    // Junts departments (only before exit)
    if (d < juntsExit) {
      if (/economi|hisenda/.test(pos)) return "Junts";
      if (/empresa|treball/.test(pos)) return "Junts";
      if (/pol[ií]tiques\s+digitals|territori/.test(pos)) return "Junts";
      if (/recerca|universitat/.test(pos)) return "Junts";
      if (/acci[oó]\s+exterior/.test(pos)) return "Junts";
      if (/drets\s+socials/.test(pos)) return "Junts";
    } else {
      // After Junts exit, all ERC
      return "ERC";
    }
  }

  if (govern === "illa") {
    // Comuns departments
    if (/territori.*habitatge|transici[oó]\s+ecol[oò]gica/.test(pos)) return "Comuns";
    if (/igualtat|feminism/.test(pos)) return "Comuns";
    // Everything else is PSC
    return "PSC";
  }

  return null;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  console.log("=== Enrich Gobierto Parties ===");
  console.log(`  Dry run: ${DRY_RUN}`);

  // 1. Load Gobierto JSON
  const gobierto_path = path.join(DATA_DIR, "gobierto_direccio_publica.json");
  if (!fs.existsSync(gobierto_path)) {
    console.error(`File not found: ${gobierto_path}`);
    process.exit(1);
  }
  const gobierto: any[] = JSON.parse(fs.readFileSync(gobierto_path, "utf-8"));
  console.log(`  Loaded ${gobierto.length} people from Gobierto JSON`);

  // 2. Get current NA politicians from DB (gobierto source)
  let naPoliticians: Set<string>;
  if (DRY_RUN) {
    naPoliticians = new Set(); // In dry-run, process everyone
  } else {
    const rows = runSQL(
      "SELECT name_normalized FROM politicians WHERE party = 'NA' AND source = 'gobierto';"
    );
    naPoliticians = new Set(rows.split("\n").filter((l) => l.trim()));
    console.log(`  Found ${naPoliticians.size} NA politicians in DB (source=gobierto)`);
  }

  // 3. Build party assignments from Gobierto data
  const assignments = new Map<string, string>(); // name_normalized → party
  const stats: Record<string, number> = {};
  let unresolved = 0;
  let multipleGoverns = 0;

  for (const person of gobierto) {
    if (!person.name) continue;
    const nameNorm = normalizeName(person.name);

    // In non-dry-run mode, only process people who are currently NA
    if (!DRY_RUN && !naPoliticians.has(nameNorm)) continue;

    // Get all positions sorted by start_date ASC (earliest first)
    const positions = (person.filtered_positions || [])
      .filter((p: any) => p.start_date)
      .sort((a: any, b: any) => (a.start_date || "").localeCompare(b.start_date || ""));

    if (positions.length === 0) continue;

    // Use the FIRST appointment to determine party (as specified)
    const firstPos = positions[0];
    const deptId = firstPos.department_id;
    const startDate = firstPos.start_date;
    const positionName = firstPos.name_translations?.es || "";

    // Try department_id-based resolution first
    let party = resolveParty(deptId, startDate);

    // Fallback to position name keyword matching
    if (!party) {
      party = resolvePartyFromPosition(positionName, startDate);
    }

    // Second fallback: try any position that gives a result
    if (!party) {
      for (const pos of positions) {
        party = resolveParty(pos.department_id, pos.start_date);
        if (party) break;
        party = resolvePartyFromPosition(
          pos.name_translations?.es || "",
          pos.start_date
        );
        if (party) break;
      }
    }

    if (party) {
      assignments.set(nameNorm, party);
      stats[party] = (stats[party] || 0) + 1;

      // Check if person served in multiple governs
      const governs = new Set(positions.map((p: any) => getGovernPeriod(p.start_date)));
      if (governs.size > 1) multipleGoverns++;
    } else {
      unresolved++;
      if (DRY_RUN || naPoliticians.has(nameNorm)) {
        console.log(`  UNRESOLVED: ${person.name} (dept_id=${deptId}, start=${startDate}, pos=${positionName})`);
      }
    }
  }

  console.log(`\n  Party assignments:`);
  for (const [party, count] of Object.entries(stats).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${party}: ${count}`);
  }
  console.log(`  Total assigned: ${assignments.size}`);
  console.log(`  Unresolved: ${unresolved}`);
  console.log(`  Multiple governs: ${multipleGoverns}`);

  // 4. Build SQL UPDATE statements
  const sqlStatements: string[] = [];
  for (const [nameNorm, party] of assignments.entries()) {
    sqlStatements.push(
      `UPDATE politicians SET party = '${escapeSQL(party)}', updated_at = NOW() WHERE name_normalized = '${escapeSQL(nameNorm)}' AND party = 'NA';`
    );
  }

  console.log(`\n  Executing ${sqlStatements.length} UPDATE statements...`);
  executeBatch(sqlStatements);

  // 5. Report final state
  if (!DRY_RUN) {
    const finalNA = runSQL(
      "SELECT COUNT(*) FROM politicians WHERE party = 'NA' AND source = 'gobierto';"
    );
    console.log(`\n  Remaining NA (gobierto source): ${finalNA}`);

    const totalNA = runSQL("SELECT COUNT(*) FROM politicians WHERE party = 'NA';");
    console.log(`  Total remaining NA (all sources): ${totalNA}`);

    const breakdown = runSQL(
      "SELECT party, COUNT(*) FROM politicians WHERE source = 'gobierto' GROUP BY party ORDER BY count DESC;"
    );
    console.log(`\n  Final gobierto party breakdown:`);
    for (const line of breakdown.split("\n").filter((l) => l.trim())) {
      const [party, count] = line.split("|");
      console.log(`    ${party}: ${count}`);
    }
  }

  console.log("\n=== Done ===");
}

main();
