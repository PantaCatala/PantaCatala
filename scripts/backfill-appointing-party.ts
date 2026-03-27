/**
 * backfill-appointing-party.ts
 *
 * For each politician_position with a start_date and government attribution,
 * determines which coalition partner party was responsible for the appointment
 * based on the department + government period.
 *
 * Uses govern-department-party-history.ts for the mapping.
 *
 * Usage:
 *   npx tsx scripts/backfill-appointing-party.ts           # backfill
 *   npx tsx scripts/backfill-appointing-party.ts --dry-run  # preview
 */

import { execSync } from "child_process";
import { getAppointingParty } from "../src/lib/political/govern-department-party-history";

const DRY_RUN = process.argv.includes("--dry-run");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

function shellQuote(s: string): string {
  return `$'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\0/g, "")}'`;
}

function escapeSQL(s: string): string {
  return s.replace(/'/g, "''");
}

function runSQL(sql: string): string {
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

function rows(sql: string): string[][] {
  const result = runSQL(sql);
  if (!result) return [];
  return result.split("\n").map((line) => line.split("|"));
}

async function main() {
  console.log("=== Backfill appointing_party ===\n");

  // Fetch all positions with start_date and government attribution
  const positions = rows(`
    SELECT pp.id, pp.department, pp.start_date::text, g.name as govern_name
    FROM politician_positions pp
    JOIN governments g ON g.id = pp.appointing_government_id
    WHERE pp.start_date IS NOT NULL
      AND pp.source NOT IN ('wikipedia', 'expresidents', 'wikidata', 'congreso', 'diputacio_bcn')
  `);

  console.log(`Found ${positions.length} positions with government attribution\n`);

  const partyCounts: Record<string, number> = {};
  const updates: Array<{ id: string; party: string }> = [];

  for (const [id, dept, startDate, governName] of positions) {
    const party = getAppointingParty(dept, startDate);
    if (party) {
      partyCounts[party] = (partyCounts[party] || 0) + 1;
      updates.push({ id, party });
    }
  }

  console.log("Party distribution:");
  for (const [party, count] of Object.entries(partyCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${party}: ${count}`);
  }

  if (DRY_RUN) {
    console.log(`\n[DRY-RUN] Would update ${updates.length} positions`);
    return;
  }

  // Batch update in chunks of 500
  const BATCH_SIZE = 500;
  let updated = 0;

  for (let i = 0; i < updates.length; i += BATCH_SIZE) {
    const batch = updates.slice(i, i + BATCH_SIZE);
    const cases = batch
      .map((u) => `WHEN '${escapeSQL(u.id)}'::uuid THEN '${escapeSQL(u.party)}'`)
      .join(" ");
    const ids = batch.map((u) => `'${escapeSQL(u.id)}'`).join(",");

    runSQL(`
      UPDATE politician_positions
      SET appointing_party = CASE id ${cases} END
      WHERE id IN (${ids})
    `);

    updated += batch.length;
    process.stdout.write(`\r  Updated ${updated}/${updates.length}`);
  }

  console.log(`\n\nDone! Updated ${updated} positions.`);

  // Verify: active positions by appointing_party
  console.log("\n--- Active positions by appointing_party ---");
  const verification = rows(`
    SELECT pp.appointing_party, COUNT(*) as n, ROUND(SUM(pp.salary_eur)) as salary
    FROM politician_positions pp
    WHERE pp.end_date IS NULL
      AND pp.appointing_party IS NOT NULL
      AND pp.source NOT IN ('wikipedia', 'expresidents', 'wikidata', 'congreso', 'diputacio_bcn')
    GROUP BY 1
    ORDER BY 2 DESC
  `);

  for (const [party, count, salary] of verification) {
    console.log(`  ${party}: ${count} active positions (${salary || 0} EUR salary mass)`);
  }
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
