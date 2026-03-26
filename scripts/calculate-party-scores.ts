/**
 * calculate-party-scores.ts
 *
 * Aggregates individual politician data into party-level descriptive metrics.
 * No composite scores — only factual, verifiable numbers:
 *
 *   1. politician_count       — total identified officials (all roles)
 *   2. avg_years_in_office    — mean total accumulated public years of ACTIVE DIPUTATS only
 *   3. median_salary          — typical individual compensation (all roles)
 *   4. total_salary_mass      — total institutional economic weight (all roles)
 *
 * avg_years_in_office focuses on active parliamentarians because they are
 * the representatives with legislative power. It uses total_public_years
 * (merged intervals from ALL positions across sources) to capture their
 * full public career, not just the current appointment.
 *
 * Requires: politicians table populated with party field.
 *
 * Usage:
 *   npx tsx scripts/calculate-party-scores.ts
 *   npx tsx scripts/calculate-party-scores.ts --dry-run
 */

import { execSync } from "child_process";
import { PARTY_ENTITY_SLUG } from "../src/lib/political/party-entity-mapping";
import { POLITICA_SOURCES } from "../src/lib/political/sources";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");

const PSQL = "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

const SOURCES_SQL = `ARRAY[${POLITICA_SOURCES.map(s => `'${s}'`).join(",")}]`;

function runSQL(sql: string): string {
  return execSync(
    `${PSQL} -c ${JSON.stringify(sql)}`,
    { encoding: "utf-8", timeout: 60_000 }
  ).trim();
}

/** Execute multi-statement SQL in a single psql session (transaction-safe) */
function runSQLBatch(sql: string): string {
  return execSync(
    `echo ${JSON.stringify(sql)} | docker exec -i supabase_db_Menjometre psql -U postgres -t -A`,
    { encoding: "utf-8", timeout: 60_000 }
  ).trim();
}

function rows(sql: string): string[][] {
  const raw = runSQL(sql);
  if (!raw) return [];
  return raw.split("\n").filter(Boolean).map((l) => l.split("|"));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

// ---------------------------------------------------------------------------
// Data structures
// ---------------------------------------------------------------------------

interface PoliticianRow {
  id: string;
  party: string;
  years_in_office: number | null;
  salary_eur: number | null;
  is_active: boolean;
}

interface DiputatRow {
  party: string;
  total_public_years: number;
}

interface PartyMetrics {
  party: string;
  entity_id: string | null;
  entity_slug: string | null;
  politician_count: number;
  avg_years_in_office: number;
  diputat_count: number;
  median_salary: number;
  total_salary_mass: number;
  active_count: number;
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

function loadPoliticiansByParty(): Map<string, PoliticianRow[]> {
  const byParty = new Map<string, PoliticianRow[]>();
  for (const r of rows(
    `SELECT id, effective_party, COALESCE(accumulated_years, years_in_office), salary_eur, is_active FROM politicians WHERE effective_party IS NOT NULL AND source = ANY(${SOURCES_SQL}) ORDER BY effective_party`
  )) {
    const p: PoliticianRow = {
      id: r[0],
      party: r[1],
      years_in_office: r[2] ? parseFloat(r[2]) : null,
      salary_eur: r[3] ? parseFloat(r[3]) : null,
      is_active: r[4] === "t",
    };
    const arr = byParty.get(p.party) || [];
    arr.push(p);
    byParty.set(p.party, arr);
  }
  return byParty;
}

/** Load active diputats with total_public_years for the years metric */
function loadActiveDiputatsByParty(): Map<string, DiputatRow[]> {
  const byParty = new Map<string, DiputatRow[]>();
  for (const r of rows(
    `SELECT effective_party, total_public_years FROM politicians WHERE effective_party IS NOT NULL AND peer_group = 'Diputat' AND is_active = true AND total_public_years IS NOT NULL AND source = ANY(${SOURCES_SQL}) ORDER BY effective_party`
  )) {
    const d: DiputatRow = {
      party: r[0],
      total_public_years: parseFloat(r[1]),
    };
    const arr = byParty.get(d.party) || [];
    arr.push(d);
    byParty.set(d.party, arr);
  }
  return byParty;
}

function lookupEntityId(party: string): { entity_id: string | null; entity_slug: string | null } {
  const slug = PARTY_ENTITY_SLUG[party];
  if (!slug) return { entity_id: null, entity_slug: null };
  const result = rows(`SELECT id FROM entities WHERE slug = '${slug}' LIMIT 1`);
  if (result.length > 0) {
    return { entity_id: result[0][0], entity_slug: slug };
  }
  return { entity_id: null, entity_slug: slug };
}

// ---------------------------------------------------------------------------
// Compute party metrics — descriptive only, no composite scores
// ---------------------------------------------------------------------------

function computePartyMetrics(
  byParty: Map<string, PoliticianRow[]>,
  diputatsByParty: Map<string, DiputatRow[]>,
): PartyMetrics[] {
  const results: PartyMetrics[] = [];

  // Collect all parties that have either politicians or diputats
  const allParties = new Set([...byParty.keys(), ...diputatsByParty.keys()]);

  for (const party of allParties) {
    const members = byParty.get(party) || [];
    const diputats = diputatsByParty.get(party) || [];

    // Include if: has active diputats OR has ≥5 scored politicians
    if (diputats.length === 0 && members.length < 5) {
      console.log(`  ${party}: ${members.length} politicians, 0 diputats — skipping`);
      continue;
    }

    const entityRef = lookupEntityId(party);

    // Only active members for salary stats (user request: no historical)
    const activeMembers = members.filter(m => m.is_active);
    const activeCount = activeMembers.length;
    const salaries = activeMembers.map(m => m.salary_eur).filter((v): v is number => v != null);

    // avg_years_in_office: from active diputats' total_public_years
    const diputatYears = diputats.map(d => d.total_public_years);
    const avgYears = average(diputatYears);

    // Use mean (promig) instead of median — more intuitive for users
    const avgSalary = salaries.length > 0 ? salaries.reduce((s, v) => s + v, 0) / salaries.length : 0;

    results.push({
      party,
      entity_id: entityRef.entity_id,
      entity_slug: entityRef.entity_slug,
      politician_count: members.length,
      avg_years_in_office: Math.round(avgYears * 100) / 100,
      diputat_count: diputats.length,
      median_salary: Math.round(avgSalary * 100) / 100, // now stores mean, not median
      total_salary_mass: Math.round(salaries.reduce((s, v) => s + v, 0) * 100) / 100,
      active_count: activeCount,
    });
  }

  return results;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  console.log("=== Party Metrics Calculator (Descriptive) ===\n");

  const byParty = loadPoliticiansByParty();
  const diputatsByParty = loadActiveDiputatsByParty();

  console.log(`Parties with politicians: ${byParty.size}`);
  for (const [party, members] of [...byParty.entries()].sort((a, b) => b[1].length - a[1].length)) {
    const dips = diputatsByParty.get(party);
    const dipInfo = dips ? ` (${dips.length} diputats actius)` : "";
    console.log(`  ${party}: ${members.length}${dipInfo}`);
  }

  const metrics = computePartyMetrics(byParty, diputatsByParty);
  console.log(`\nParties with metrics: ${metrics.length}\n`);

  // Write to DB in a single psql session (transaction-safe)
  if (!DRY_RUN && metrics.length > 0) {
    const esc = (s: string) => s.replace(/'/g, "''");
    const statements: string[] = ["BEGIN", "DELETE FROM party_scores"];

    for (const m of metrics) {
      const entityIdSql = m.entity_id ? `'${m.entity_id}'` : "NULL";
      const entitySlugSql = m.entity_slug ? `'${esc(m.entity_slug)}'` : "NULL";

      statements.push(
        `INSERT INTO party_scores (party, entity_id, entity_slug, politician_count, avg_years_in_office, median_salary, total_salary_mass, active_count) VALUES ('${esc(m.party)}', ${entityIdSql}, ${entitySlugSql}, ${m.politician_count}, ${m.avg_years_in_office}, ${m.median_salary}, ${m.total_salary_mass}, ${m.active_count})`
      );
    }
    statements.push("COMMIT");
    runSQLBatch(statements.join(";\n"));
    console.log(`  Written ${metrics.length} party metrics to DB.`);
  } else if (DRY_RUN) {
    console.log("  [DRY-RUN] Would write party metrics.");
  }

  // Print results
  console.log("\n=== Mètriques descriptives per partit ===\n");
  const sorted = [...metrics].sort((a, b) => b.total_salary_mass - a.total_salary_mass);
  console.log(
    "Party".padEnd(22) +
    "N".padStart(5) +
    "Dips".padStart(6) +
    "Actius".padStart(7) +
    "Prom.Anys".padStart(10) +
    "Med.Sou".padStart(12) +
    "Massa Sal.".padStart(14)
  );
  console.log("-".repeat(76));
  for (const m of sorted) {
    const status = m.active_count === 0 ? " [HIST]" : "";
    console.log(
      m.party.padEnd(22) +
      String(m.politician_count).padStart(5) +
      String(m.diputat_count).padStart(6) +
      String(m.active_count).padStart(7) +
      m.avg_years_in_office.toFixed(1).padStart(10) +
      `${(m.median_salary / 1000).toFixed(0)}K`.padStart(12) +
      `${(m.total_salary_mass / 1_000_000).toFixed(2)}M`.padStart(14) +
      status
    );
  }
}

main();
