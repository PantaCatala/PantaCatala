/**
 * verify-political-completeness.ts
 *
 * Generates a completeness report for political data per legislature.
 * Measures coverage: deputies identified, party assigned, declarations,
 * patrimony EUR values, salary data, BORME crossref, efecte càrrec.
 *
 * Usage:
 *   npx tsx scripts/verify-political-completeness.ts
 *   npx tsx scripts/verify-political-completeness.ts --db     (query DB instead of JSON files)
 */

import * as fs from "fs";
import * as path from "path";
import { execSync } from "child_process";

const args = process.argv.slice(2);
const USE_DB = args.includes("--db");
const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");

function loadJSON(filename: string): any {
  const p = path.join(DATA_DIR, filename);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf-8"));
}

function runSQL(sql: string): string {
  try {
    return execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|' -c ${JSON.stringify(sql)}`,
      { encoding: "utf-8", timeout: 60_000 }
    ).trim();
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// File-based analysis (default)
// ---------------------------------------------------------------------------

function analyzeFromFiles() {
  console.log("=== Political Data Completeness Report (file-based) ===\n");

  // Load all data files
  const parlament = loadJSON("parlament_declarations.json") || [];
  const wayback = loadJSON("wayback_declarations.json") || [];
  const historical = loadJSON("parlament_historical_groups.json") || [];
  const borme = loadJSON("borme_crossref.json") || [];
  const retribucions = loadJSON("soda_retribucions.json") || [];
  const activitats = loadJSON("soda_activitats.json") || [];
  const elected = loadJSON("soda_elected_officials.json") || [];
  const diba = loadJSON("diba_elected_officials.json") || [];
  const timelines = loadJSON("parlament_timelines.json") || [];

  console.log("Files loaded:");
  console.log(`  parlament_declarations.json: ${parlament.length} deputies`);
  console.log(`  wayback_declarations.json: ${wayback.length} declarations`);
  console.log(`  parlament_historical_groups.json: ${historical.length} legislatures`);
  console.log(`  borme_crossref.json: ${borme.length} politicians with BORME data`);
  console.log(`  soda_retribucions.json: ${retribucions.length} salary records`);
  console.log(`  soda_activitats.json: ${activitats.length} activity records`);
  console.log(`  soda_elected_officials.json: ${elected?.length || 0} elected officials`);
  console.log(`  diba_elected_officials.json: ${diba?.length || 0} DIBA records`);
  console.log();

  // Build per-legislature stats
  const EXPECTED_DEPUTIES = 135;
  const legislatures = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15];

  // Deputies per legislature from current parlament declarations
  const deputysByLeg = new Map<number, Set<number>>();
  for (const dep of parlament) {
    for (const decl of dep.declarations || []) {
      const leg = decl.legislature;
      if (!deputysByLeg.has(leg)) deputysByLeg.set(leg, new Set());
      deputysByLeg.get(leg)!.add(dep.code);
    }
  }

  // Add wayback declarations
  for (const decl of wayback) {
    const leg = decl.legislature;
    if (!deputysByLeg.has(leg)) deputysByLeg.set(leg, new Set());
    deputysByLeg.get(leg)!.add(decl.deputy_code);
  }

  // Historical groups
  const groupsByLeg = new Map<number, { total: number; withParty: number }>();
  for (const group of historical) {
    const deputies = group.deputies || [];
    groupsByLeg.set(group.legislature, {
      total: deputies.length,
      withParty: deputies.filter((d: any) => d.party && d.party !== 'NA').length,
    });
  }

  // Deputies with EUR patrimony values
  const deputiesWithEUR = new Map<number, Set<number>>();
  for (const dep of parlament) {
    for (const decl of dep.declarations || []) {
      if (decl.total_assets > 0 || decl.total_debts > 0) {
        const leg = decl.legislature;
        if (!deputiesWithEUR.has(leg)) deputiesWithEUR.set(leg, new Set());
        deputiesWithEUR.get(leg)!.add(dep.code);
      }
    }
  }
  for (const decl of wayback) {
    if (decl.total_assets > 0 || decl.total_debts > 0) {
      const leg = decl.legislature;
      if (!deputiesWithEUR.has(leg)) deputiesWithEUR.set(leg, new Set());
      deputiesWithEUR.get(leg)!.add(decl.deputy_code);
    }
  }

  // Deputies with party from current scraper
  const deputiesWithParty = new Set<number>();
  for (const dep of parlament) {
    if (dep.party && dep.party !== 'NA') {
      deputiesWithParty.add(dep.code);
    }
  }

  // BORME crossref — unique deputy codes
  const bormeNames = new Set(borme.map((b: any) => b.politician_name?.toUpperCase()));

  // Deputies with 2+ declarations (for efecte càrrec)
  const deputyDeclCount = new Map<number, number>();
  for (const dep of parlament) {
    const legs = new Set((dep.declarations || []).map((d: any) => d.legislature));
    deputyDeclCount.set(dep.code, legs.size);
  }
  // Add wayback
  for (const decl of wayback) {
    const current = deputyDeclCount.get(decl.deputy_code) || 0;
    deputyDeclCount.set(decl.deputy_code, current + 1);
  }

  // Print table
  console.log("| Legislatura | Diputats | Grup % | Patrimoni % | EUR %  | Salari % | BORME % | Efecte % |");
  console.log("|-------------|----------|--------|-------------|--------|----------|---------|----------|");

  let totalDeputies = 0;
  let totalWithParty = 0;
  let totalWithDecl = 0;
  let totalWithEUR = 0;

  for (const leg of legislatures) {
    const fromDecl = deputysByLeg.get(leg)?.size || 0;
    const fromGroups = groupsByLeg.get(leg)?.total || 0;
    const identified = Math.max(fromDecl, fromGroups);

    const grupData = groupsByLeg.get(leg);
    const withParty = leg === 15
      ? deputiesWithParty.size
      : (grupData?.withParty || 0);
    const partyPct = identified > 0 ? Math.round((withParty / identified) * 100) : 0;

    const withDecl = deputysByLeg.get(leg)?.size || 0;
    const declPct = EXPECTED_DEPUTIES > 0 ? Math.round((withDecl / EXPECTED_DEPUTIES) * 100) : 0;

    const withEUR = deputiesWithEUR.get(leg)?.size || 0;
    const eurPct = EXPECTED_DEPUTIES > 0 ? Math.round((withEUR / EXPECTED_DEPUTIES) * 100) : 0;

    // Salary: only for current retribucions (no per-legislature breakdown easily available)
    const salaryPct = leg === 15 && retribucions.length > 0 ? '~' + Math.round((retribucions.length / 400) * 100) + '%' : '?%';

    // BORME: can't easily split by legislature from crossref data
    const bormePct = leg === 15 ? Math.round((borme.length / EXPECTED_DEPUTIES) * 100) + '%' : '?%';

    // Efecte càrrec: deputies with 2+ legislature declarations
    const withMultiDecl = [...(deputysByLeg.get(leg) || [])].filter(code => (deputyDeclCount.get(code) || 0) >= 2).length;
    const efectePct = identified > 0 ? Math.round((withMultiDecl / identified) * 100) : 0;

    totalDeputies += identified;
    totalWithParty += withParty;
    totalWithDecl += withDecl;
    totalWithEUR += withEUR;

    console.log(
      `| ${String(leg).padStart(3)} (${legName(leg)}) ` +
      `| ${String(identified).padStart(4)}/${EXPECTED_DEPUTIES} ` +
      `| ${String(partyPct).padStart(4)}%  ` +
      `| ${String(declPct).padStart(9)}%  ` +
      `| ${String(eurPct).padStart(4)}%  ` +
      `| ${String(salaryPct).padStart(6)}  ` +
      `| ${String(bormePct).padStart(5)}  ` +
      `| ${String(efectePct).padStart(5)}%   |`
    );
  }

  // Party distribution
  console.log("\n=== Party Distribution (current leg XV) ===\n");
  const partyCount = new Map<string, number>();
  for (const dep of parlament) {
    const party = dep.party || 'NA';
    partyCount.set(party, (partyCount.get(party) || 0) + 1);
  }
  for (const [party, count] of [...partyCount.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${party}: ${count}`);
  }

  // Data quality warnings
  console.log("\n=== Data Quality Warnings ===\n");
  const noParty = parlament.filter((d: any) => !d.party || d.party === 'NA').length;
  if (noParty > 0) {
    console.log(`  ⚠️  ${noParty} current deputies without party assignment`);
  }
  if (wayback.length === 0) {
    console.log(`  ⚠️  No wayback declarations — run scrape-parlament-all-legislatures.ts`);
  }
  if (!elected || elected.length === 0) {
    console.log(`  ⚠️  No SODA elected officials — run fetch-elected-officials.ts`);
  }
  if (historical.length === 0) {
    console.log(`  ⚠️  No historical groups — run scrape-parlament-all-legislatures.ts --phase=groups`);
  }

  // Save report
  const reportPath = path.join(process.cwd(), "internal", "political-completeness-report.md");
  const report = generateMarkdownReport(legislatures, parlament, wayback, historical, borme, retribucions, elected, diba);
  fs.writeFileSync(reportPath, report, "utf-8");
  console.log(`\nReport saved to: ${reportPath}`);
}

function legName(leg: number): string {
  const names: Record<number, string> = {
    6: '1999-03', 7: '2003-06', 8: '2006-10', 9: '2010-12',
    10: '2012-15', 11: '2015-17', 12: '2017-18', 13: '2018-21',
    14: '2021-24', 15: 'actual',
  };
  return names[leg] || '?';
}

function generateMarkdownReport(..._args: any[]): string {
  return `# Political Data Completeness Report

Generated: ${new Date().toISOString().slice(0, 10)}

See console output for detailed tables and analysis.

## Data Sources Status

| Source | Records | Party? | Notes |
|--------|---------|--------|-------|
| Parlament.cat (leg XV) | 135 deputies | After scraper update | Primary source for current legislature |
| Wayback Machine | Varies | From group headings | Historical declarations (legs XI-XIV) |
| SODA Retribucions | 402 | No (via dept mapping) | Salary data for alts càrrecs |
| SODA Activitats | 384 | No (5 mentions) | Appointment/cessation dates |
| SODA Elected Officials | Pending | Yes | Local elected officials across Catalonia |
| DIBA API | Pending | Yes | Barcelona province elected officials |
| BORME Crossref | 54 politicians | N/A | Business ties |

## Next Steps

1. Run scraper with party extraction: \`npx tsx scripts/scrape-parlament-declarations.ts\`
2. Run historical scraper: \`npx tsx scripts/scrape-parlament-all-legislatures.ts\`
3. Fetch elected officials: \`npx tsx scripts/fetch-elected-officials.ts\`
4. Re-run this verification to measure improvement
`;
}

// ---------------------------------------------------------------------------
// DB-based analysis
// ---------------------------------------------------------------------------

function analyzeFromDB() {
  console.log("=== Political Data Completeness Report (DB-based) ===\n");

  // Total politicians
  const total = runSQL("SELECT COUNT(*) FROM politicians;");
  console.log(`Total politicians in DB: ${total}`);

  // By source
  console.log("\nBy source:");
  const bySrc = runSQL("SELECT source, COUNT(*) FROM politicians GROUP BY source ORDER BY COUNT(*) DESC;");
  for (const line of bySrc.split("\n").filter(Boolean)) {
    const [src, cnt] = line.split("|");
    console.log(`  ${src}: ${cnt}`);
  }

  // By party
  console.log("\nBy party:");
  const byParty = runSQL("SELECT COALESCE(party, 'NA'), COUNT(*) FROM politicians GROUP BY 1 ORDER BY 2 DESC;");
  for (const line of byParty.split("\n").filter(Boolean)) {
    const [party, cnt] = line.split("|");
    console.log(`  ${party}: ${cnt}`);
  }

  // Declarations
  const declCount = runSQL("SELECT COUNT(*) FROM political_declarations;");
  console.log(`\nTotal declarations: ${declCount}`);

  // Conflicts
  const conflictCount = runSQL("SELECT COUNT(*) FROM political_conflicts;");
  const instCount = runSQL("SELECT COUNT(*) FROM political_conflicts WHERE is_institutional = true;");
  console.log(`Total conflicts: ${conflictCount} (${instCount} institutional)`);

  // By role type
  console.log("\nConflicts by role_type × institutional:");
  const byRole = runSQL("SELECT borme_role_type, is_institutional, COUNT(*) FROM political_conflicts GROUP BY 1, 2 ORDER BY 1, 2;");
  for (const line of byRole.split("\n").filter(Boolean)) {
    const [role, inst, cnt] = line.split("|");
    console.log(`  ${role} (institutional=${inst}): ${cnt}`);
  }

  // Efecte càrrec
  const ecCount = runSQL("SELECT COUNT(*) FROM political_efecte_carrec;");
  console.log(`\nEfecte càrrec records: ${ecCount}`);

  // Scoring stats
  const scored = runSQL("SELECT COUNT(*) FROM politicians WHERE score_total IS NOT NULL;");
  const highlighted = runSQL("SELECT COUNT(*) FROM politicians WHERE is_highlighted = true;");
  console.log(`\nScored politicians: ${scored}`);
  console.log(`Highlighted ("Destacat"): ${highlighted}`);

  // Party scores
  const partyScores = runSQL("SELECT party, politician_count, idx_menjometre FROM party_scores ORDER BY idx_menjometre DESC;");
  if (partyScores) {
    console.log("\nParty scores:");
    for (const line of partyScores.split("\n").filter(Boolean)) {
      const [party, n, idx] = line.split("|");
      console.log(`  ${party}: N=${n}, Índex Menjometre=${idx}`);
    }
  }

  // Peer group sizes
  console.log("\nPeer group sizes:");
  const pgSizes = runSQL("SELECT COALESCE(peer_group, 'NULL'), COUNT(*) FROM politicians GROUP BY 1 ORDER BY 2 DESC;");
  for (const line of pgSizes.split("\n").filter(Boolean)) {
    const [pg, cnt] = line.split("|");
    console.log(`  ${pg}: ${cnt}`);
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

if (USE_DB) {
  analyzeFromDB();
} else {
  analyzeFromFiles();
}
