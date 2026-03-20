/**
 * calculate-party-scores.ts
 *
 * Aggregates individual politician data into party-level descriptive metrics.
 * No composite scores — only factual, verifiable numbers:
 *
 *   1. politician_count       — total identified officials
 *   2. median_years_in_office — professionalization proxy
 *   3. median_salary          — typical individual compensation
 *   4. total_salary_mass      — total institutional economic weight
 *
 * Requires: politicians table populated with party field.
 * Minimum 5 politicians per party (small sample protection).
 *
 * Usage:
 *   npx tsx scripts/calculate-party-scores.ts
 *   npx tsx scripts/calculate-party-scores.ts --dry-run
 */

import { execSync } from "child_process";
import { PARTY_ENTITY_SLUG } from "../src/lib/political/party-entity-mapping";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const MIN_POLITICIANS = 5;

const PSQL = "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

function runSQL(sql: string): string {
  return execSync(
    `${PSQL} -c ${JSON.stringify(sql)}`,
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

// ---------------------------------------------------------------------------
// Data structures
// ---------------------------------------------------------------------------

interface PoliticianRow {
  id: string;
  party: string;
  years_in_office: number | null;
  salary_eur: number | null;
  cessation_date: string | null;
}

interface PartyMetrics {
  party: string;
  entity_id: string | null;
  entity_slug: string | null;
  politician_count: number;
  median_years_in_office: number;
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
    `SELECT id, COALESCE(party, 'NA'), years_in_office, salary_eur, cessation_date::text FROM politicians WHERE party IS NOT NULL AND party != 'NA' ORDER BY party`
  )) {
    const p: PoliticianRow = {
      id: r[0],
      party: r[1],
      years_in_office: r[2] ? parseFloat(r[2]) : null,
      salary_eur: r[3] ? parseFloat(r[3]) : null,
      cessation_date: r[4] || null,
    };
    const arr = byParty.get(p.party) || [];
    arr.push(p);
    byParty.set(p.party, arr);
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

function computePartyMetrics(byParty: Map<string, PoliticianRow[]>): PartyMetrics[] {
  const results: PartyMetrics[] = [];

  for (const [party, members] of byParty) {
    if (members.length < MIN_POLITICIANS) {
      console.log(`  ${party}: ${members.length} politicians — below minimum (${MIN_POLITICIANS}), skipping`);
      continue;
    }

    const entityRef = lookupEntityId(party);

    const yearsValues = members.map(m => m.years_in_office).filter((v): v is number => v != null);
    const salaries = members.map(m => m.salary_eur).filter((v): v is number => v != null);
    const activeCount = members.filter(m => m.cessation_date == null).length;

    results.push({
      party,
      entity_id: entityRef.entity_id,
      entity_slug: entityRef.entity_slug,
      politician_count: members.length,
      median_years_in_office: Math.round(median(yearsValues) * 100) / 100,
      median_salary: Math.round(median(salaries) * 100) / 100,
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

  console.log(`Parties with politicians: ${byParty.size}`);
  for (const [party, members] of [...byParty.entries()].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  ${party}: ${members.length}`);
  }

  const metrics = computePartyMetrics(byParty);
  console.log(`\nParties with metrics: ${metrics.length}\n`);

  // Write to DB
  if (!DRY_RUN && metrics.length > 0) {
    runSQL("DELETE FROM party_scores;");

    for (const m of metrics) {
      const entityIdSql = m.entity_id ? `'${m.entity_id}'` : "NULL";
      const entitySlugSql = m.entity_slug ? `'${m.entity_slug}'` : "NULL";

      runSQL(
        `INSERT INTO party_scores (party, entity_id, entity_slug, politician_count, median_years_in_office, median_salary, total_salary_mass, active_count) VALUES ('${m.party}', ${entityIdSql}, ${entitySlugSql}, ${m.politician_count}, ${m.median_years_in_office}, ${m.median_salary}, ${m.total_salary_mass}, ${m.active_count});`
      );
    }
    console.log(`  Written ${metrics.length} party metrics to DB.`);
  } else if (DRY_RUN) {
    console.log("  [DRY-RUN] Would write party metrics.");
  }

  // Print results
  console.log("\n=== Mètriques descriptives per partit ===\n");
  const sorted = [...metrics].sort((a, b) => b.total_salary_mass - a.total_salary_mass);
  console.log("Party".padEnd(20) + "N".padStart(5) + "Actius".padStart(7) + "Med.Anys".padStart(10) + "Med.Sou".padStart(12) + "Massa Sal.".padStart(14));
  console.log("-".repeat(68));
  for (const m of sorted) {
    const status = m.active_count === 0 ? " [HIST]" : "";
    console.log(
      m.party.padEnd(20) +
      String(m.politician_count).padStart(5) +
      String(m.active_count).padStart(7) +
      m.median_years_in_office.toFixed(1).padStart(10) +
      `${(m.median_salary / 1000).toFixed(0)}K`.padStart(12) +
      `${(m.total_salary_mass / 1_000_000).toFixed(2)}M`.padStart(14) +
      status
    );
  }
}

main();
