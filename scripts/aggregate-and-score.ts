/**
 * Fast aggregate + score via server-side Postgres functions.
 * Replaces aggregate-stats.ts + calculate-scores-fast.ts.
 *
 * Uses docker exec to call psql directly, avoiding PostgREST
 * statement timeout on large datasets.
 *
 * Usage: npx tsx scripts/aggregate-and-score.ts
 */

import { execSync } from "child_process";

const CONTAINER = "supabase_db_Menjometre";

function runSQL(sql: string): string {
  const raw = execSync(
    `docker exec -i ${CONTAINER} psql -U postgres -t -A -c "${sql}"`,
    { encoding: "utf-8", timeout: 600_000 }
  ).trim();
  // Filter out SET/command output lines, keep only data rows with pipes
  const lines = raw.split("\n").filter((l) => l.includes("|"));
  return lines[lines.length - 1] || raw.split("\n").pop() || raw;
}

async function main() {
  console.log("=== Server-Side Aggregate + Score ===\n");

  // Step 1: Aggregate
  console.log("Step 1: Aggregating entity stats...");
  const t1 = Date.now();
  const aggRow = runSQL(
    "SET statement_timeout = '600s'; SELECT entities_updated, yearly_stats_upserted FROM aggregate_entity_stats();"
  );
  const [entitiesUpdated, yearlyUpserted] = aggRow.split("|");
  console.log(
    `  Done in ${((Date.now() - t1) / 1000).toFixed(1)}s — ` +
      `${Number(entitiesUpdated).toLocaleString()} entities updated, ` +
      `${Number(yearlyUpserted).toLocaleString()} yearly stats upserted\n`
  );

  // Step 2: Score
  console.log("Step 2: Calculating scores...");
  const t2 = Date.now();
  const scoreRow = runSQL(
    "SET statement_timeout = '600s'; SELECT scored, excluded FROM calculate_entity_scores(3, 5000, 100000);"
  );
  const [scored, excluded] = scoreRow.split("|");
  console.log(
    `  Done in ${((Date.now() - t2) / 1000).toFixed(1)}s — ` +
      `${Number(scored).toLocaleString()} scored, ` +
      `${Number(excluded).toLocaleString()} below threshold\n`
  );

  console.log(
    `=== Complete in ${((Date.now() - t1) / 1000).toFixed(1)}s total ===`
  );
}

main().catch(console.error);
