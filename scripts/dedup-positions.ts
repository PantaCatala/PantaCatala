/**
 * Cross-source position deduplication.
 *
 * Removes duplicate politician_positions entries caused by the same role
 * being recorded by multiple sources with different name formats.
 *
 * Three passes:
 *   Pass 1: Merge consecutive Gobierto fragments (same role, end=next start)
 *   Pass 2: Cross-source dedup by normalize_position_v2() + date overlap
 *   Pass 3: Role-prefix dedup for generic short names (e.g., "director" from gobierto)
 *   Pass 4: Recalculate accumulated_years (total_public_years)
 *
 * Usage:
 *   npx tsx scripts/dedup-positions.ts           # execute
 *   npx tsx scripts/dedup-positions.ts --dry-run  # report only
 */

import { execSync } from "child_process";

const DRY_RUN = process.argv.includes("--dry-run");
const PSQL =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

function runSQL(sql: string): string {
  try {
    return execSync(`${PSQL} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 120000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr || e.message}`);
    throw e;
  }
}

function runSQLWrite(sql: string): string {
  if (DRY_RUN) return "";
  return runSQL(sql);
}

function shellQuote(s: string): string {
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
}

// Source priority (highest wins) — matches existing import logic
const SOURCE_PRIORITY: Record<string, number> = {
  retribucions: 5,
  directius_publics: 4,
  parlament: 3,
  historic_consellers: 3,
  expresidents: 3,
  activitats: 2,
  gobierto: 2,
  "3cat": 2,
  diputacio_bcn: 1,
  wikidata: 1,
  congreso: 1,
  senado: 1,
  wikipedia: 0,
};

function main() {
  console.log("=== Position Deduplication ===");
  console.log(`  Mode: ${DRY_RUN ? "DRY RUN" : "EXECUTE"}`);

  // Initial counts
  const before = runSQL(
    "SELECT COUNT(*) FROM politician_positions;"
  );
  console.log(`\n  Positions before: ${before}`);

  // Backup (only on first run)
  if (!DRY_RUN) {
    runSQL(
      "CREATE TABLE IF NOT EXISTS _backup_positions_dedup AS SELECT * FROM politician_positions;"
    );
    console.log("  Backup created: _backup_positions_dedup");
  }

  // =========================================================================
  // PASS 0: Drop low-value noisy sources (wikidata, expresidents)
  // =========================================================================
  console.log("\n--- Pass 0: Drop noisy sources (wikidata, expresidents) ---");

  const wikidataCount = runSQL(
    "SELECT COUNT(*) FROM politician_positions WHERE source IN ('wikidata', 'expresidents');"
  );
  console.log(`  Positions to drop: ${wikidataCount} (wikidata + expresidents)`);

  if (!DRY_RUN) {
    runSQL(
      "DELETE FROM politician_positions WHERE source IN ('wikidata', 'expresidents');"
    );
    console.log(`  Deleted ${wikidataCount} noisy positions`);
  }

  // =========================================================================
  // PASS 1: Merge Gobierto consecutive fragments
  // =========================================================================
  console.log("\n--- Pass 1: Merge Gobierto consecutive fragments ---");

  const fragmentsSQL = `
    WITH chains AS (
      SELECT id, politician_id, position, start_date, end_date,
        normalize_position_v2(position) AS norm_pos,
        LAG(end_date) OVER (
          PARTITION BY politician_id, normalize_position_v2(position)
          ORDER BY start_date
        ) AS prev_end
      FROM politician_positions
      WHERE source = 'gobierto' AND start_date IS NOT NULL
    ),
    new_chain AS (
      SELECT *,
        SUM(CASE WHEN prev_end IS NOT NULL AND prev_end = start_date THEN 0 ELSE 1 END)
          OVER (PARTITION BY politician_id, norm_pos ORDER BY start_date) AS chain_id
      FROM chains
    ),
    chain_groups AS (
      SELECT politician_id, norm_pos, chain_id,
        MIN(start_date) AS chain_start,
        MAX(end_date) AS chain_end,
        (ARRAY_AGG(id ORDER BY start_date))[1] AS keep_id,
        ARRAY_AGG(id ORDER BY start_date) AS all_ids,
        COUNT(*) AS frag_count
      FROM new_chain
      GROUP BY politician_id, norm_pos, chain_id
      HAVING COUNT(*) > 1
    )
    SELECT keep_id, chain_start, chain_end, frag_count,
      ARRAY_TO_STRING(all_ids, ',') AS all_ids
    FROM chain_groups
    ORDER BY frag_count DESC;
  `;

  const fragments = runSQL(fragmentsSQL)
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("|"));

  let mergedFragments = 0;
  let deletedFragments = 0;

  for (const [keepId, chainStart, chainEnd, fragCount, allIds] of fragments) {
    const ids = allIds.split(",");
    const deleteIds = ids.filter((id) => id !== keepId);
    mergedFragments++;
    deletedFragments += deleteIds.length;

    if (!DRY_RUN) {
      // Update the kept record with the full chain range
      runSQL(
        `UPDATE politician_positions SET start_date = '${chainStart}', end_date = ${chainEnd ? `'${chainEnd}'` : "NULL"}, updated_at = NOW() WHERE id = '${keepId}';`
      );
      // Delete the rest
      runSQL(
        `DELETE FROM politician_positions WHERE id IN (${deleteIds.map((id) => `'${id}'`).join(",")});`
      );
    }
  }

  console.log(`  Chains merged: ${mergedFragments}`);
  console.log(`  Fragments deleted: ${deletedFragments}`);

  // =========================================================================
  // PASS 2+3: Cross-source dedup (materialized approach for speed)
  // =========================================================================
  console.log("\n--- Pass 2+3: Cross-source dedup ---");

  // Build source priority CASE expression
  const priorityCases = Object.entries(SOURCE_PRIORITY)
    .map(([src, pri]) => `WHEN '${src}' THEN ${pri}`)
    .join(" ");
  const priorityExpr = `CASE source ${priorityCases} ELSE 0 END`;

  // Step 1: Create temp table with pre-computed normalized values (fast)
  runSQL(`DROP TABLE IF EXISTS _tmp_pos_norm;`);
  runSQL(`
    CREATE TEMP TABLE _tmp_pos_norm AS
    SELECT id, politician_id, source, position, start_date,
      COALESCE(end_date, CURRENT_DATE) AS eff_end,
      end_date,
      salary_eur,
      normalize_position_v2(position) AS norm_pos,
      extract_role_prefix(position) AS role_prefix,
      ${priorityExpr} AS priority
    FROM politician_positions
    WHERE start_date IS NOT NULL;
  `);
  runSQL(`CREATE INDEX ON _tmp_pos_norm(politician_id, norm_pos);`);
  runSQL(`CREATE INDEX ON _tmp_pos_norm(politician_id, role_prefix);`);
  console.log("  Temp table created with normalized values");

  // Step 2: Find duplicates by normalized position (same norm_pos + overlapping dates)
  const dupsSQL = `
    SELECT DISTINCT ON (b.id)
      a.id AS keep_id, b.id AS delete_id,
      a.source AS keep_source, b.source AS delete_source,
      b.end_date AS donor_end_date
    FROM _tmp_pos_norm a
    JOIN _tmp_pos_norm b ON a.politician_id = b.politician_id
      AND a.norm_pos = b.norm_pos
      AND a.id != b.id
      AND a.source != b.source
      -- a has higher priority (or same priority but earlier start)
      AND (a.priority > b.priority OR (a.priority = b.priority AND a.start_date <= b.start_date AND a.id < b.id))
      -- Date ranges overlap
      AND a.start_date <= b.eff_end
      AND b.start_date <= a.eff_end
    ORDER BY b.id;
  `;

  const dups = runSQL(dupsSQL).split("\n").filter(Boolean).map((l) => l.split("|"));
  console.log(`  Normalized-position duplicates: ${dups.length}`);

  // Step 3: Find duplicates by role prefix (generic names + overlap)
  const prefixSQL = `
    SELECT DISTINCT ON (b.id)
      a.id AS keep_id, b.id AS delete_id,
      a.source AS keep_source, b.source AS delete_source,
      a.position AS keep_pos, b.position AS delete_pos
    FROM _tmp_pos_norm a
    JOIN _tmp_pos_norm b ON a.politician_id = b.politician_id
      AND a.role_prefix = b.role_prefix
      AND a.norm_pos != b.norm_pos  -- not caught by Step 2
      AND a.id != b.id
      AND a.source != b.source
      AND (a.priority > b.priority OR (a.priority = b.priority AND a.start_date <= b.start_date AND a.id < b.id))
      -- Date ranges overlap
      AND a.start_date <= b.eff_end
      AND b.start_date <= a.eff_end
      -- At least one is a short/generic name
      AND (LENGTH(a.position) < 25 OR LENGTH(b.position) < 25)
    WHERE b.id NOT IN (SELECT delete_id::uuid FROM (VALUES ${dups.length > 0 ? dups.map(d => `('${d[1]}')`).join(",") : "('00000000-0000-0000-0000-000000000000')"}) AS already(delete_id))
    ORDER BY b.id;
  `;

  let prefixDups: string[][] = [];
  try {
    prefixDups = runSQL(prefixSQL).split("\n").filter(Boolean).map((l) => l.split("|"));
  } catch {
    console.log("  Role-prefix query skipped (no additional matches or SQL too complex)");
  }
  console.log(`  Role-prefix duplicates: ${prefixDups.length}`);

  if (DRY_RUN) {
    if (prefixDups.length > 0) {
      console.log("  Sample role-prefix matches:");
      for (const [, , keepSrc, delSrc, keepPos, delPos] of prefixDups.slice(0, 5)) {
        console.log(`    KEEP [${keepSrc}] "${keepPos}" → DEL [${delSrc}] "${delPos}"`);
      }
    }
  }

  // Combine all duplicates to delete
  const allDups = [...dups, ...prefixDups];
  console.log(`  Total duplicates to remove: ${allDups.length}`);

  if (!DRY_RUN && allDups.length > 0) {
    // Inherit end_dates from deleted records into kept records
    let endDatesInherited = 0;
    for (const dup of allDups) {
      const [keepId, , , , donorEnd] = dup;
      if (donorEnd && donorEnd !== "") {
        const result = runSQL(
          `UPDATE politician_positions SET end_date = '${donorEnd}', updated_at = NOW() WHERE id = '${keepId}' AND end_date IS NULL;`
        );
        if (result.includes("UPDATE 1")) endDatesInherited++;
      }
    }
    console.log(`  End dates inherited: ${endDatesInherited}`);

    // Batch delete
    const deleteIds = allDups.map(([, deleteId]) => `'${deleteId}'`);
    for (let i = 0; i < deleteIds.length; i += 500) {
      const chunk = deleteIds.slice(i, i + 500);
      runSQL(`DELETE FROM politician_positions WHERE id IN (${chunk.join(",")});`);
    }
    console.log(`  Deleted: ${allDups.length} duplicate positions`);
  }

  runSQL(`DROP TABLE IF EXISTS _tmp_pos_norm;`);

  // =========================================================================
  // PASS 4: Recalculate total_public_years (accumulated_years)
  // =========================================================================
  console.log("\n--- Pass 4: Recalculate accumulated_years ---");

  if (!DRY_RUN) {
    // Use the same interval-merge logic as build-position-history.ts Phase 4
    // but directly in SQL for speed
    const recalcSQL = `
      WITH intervals AS (
        SELECT politician_id,
          start_date,
          COALESCE(end_date, CURRENT_DATE) AS eff_end
        FROM politician_positions
        WHERE start_date IS NOT NULL
      ),
      sorted AS (
        SELECT politician_id, start_date, eff_end,
          LAG(eff_end) OVER (PARTITION BY politician_id ORDER BY start_date, eff_end) AS prev_end
        FROM intervals
      ),
      merged_starts AS (
        SELECT politician_id, start_date, eff_end,
          SUM(CASE WHEN prev_end IS NULL OR start_date > prev_end THEN 1 ELSE 0 END)
            OVER (PARTITION BY politician_id ORDER BY start_date, eff_end) AS grp
        FROM sorted
      ),
      merged AS (
        SELECT politician_id, grp,
          MIN(start_date) AS merged_start,
          MAX(eff_end) AS merged_end
        FROM merged_starts
        GROUP BY politician_id, grp
      ),
      totals AS (
        SELECT politician_id,
          ROUND(SUM((merged_end - merged_start)::numeric / 365.25), 2) AS total_years
        FROM merged
        GROUP BY politician_id
      )
      UPDATE politicians p
      SET total_public_years = t.total_years,
          accumulated_years = t.total_years,
          updated_at = NOW()
      FROM totals t
      WHERE p.id = t.politician_id
        AND (p.total_public_years IS DISTINCT FROM t.total_years
          OR p.accumulated_years IS DISTINCT FROM t.total_years);
    `;

    const result = runSQL(recalcSQL);
    const updatedMatch = result.match(/UPDATE (\d+)/);
    console.log(`  Updated: ${updatedMatch?.[1] ?? "?"} politicians`);

    // Also update years_in_office to match (calendar span from first to last position)
    runSQL(`
      UPDATE politicians p SET years_in_office = sub.years, updated_at = NOW()
      FROM (
        SELECT politician_id,
          ROUND((MAX(COALESCE(end_date, CURRENT_DATE)) - MIN(start_date))::numeric / 365.25, 2) AS years
        FROM politician_positions
        WHERE start_date IS NOT NULL
        GROUP BY politician_id
      ) sub
      WHERE p.id = sub.politician_id AND p.years_in_office IS DISTINCT FROM sub.years;
    `);
  }

  // =========================================================================
  // Report
  // =========================================================================
  const after = runSQL("SELECT COUNT(*) FROM politician_positions;");
  console.log(`\n--- Summary ---`);
  console.log(`  Positions before: ${before}`);
  console.log(`  Positions after: ${after}`);
  console.log(`  Removed: ${parseInt(before) - parseInt(after)}`);

  // Top affected politicians
  console.log("\n  Top 10 politicians by accumulated_years (post-dedup):");
  const top = runSQL(`
    SELECT name, party, total_public_years, years_in_office,
      (SELECT COUNT(*) FROM politician_positions pp WHERE pp.politician_id = p.id) AS pos_count
    FROM politicians p
    WHERE total_public_years IS NOT NULL
    ORDER BY total_public_years DESC LIMIT 10;
  `);
  for (const line of top.split("\n").filter(Boolean)) {
    const [name, party, tpy, yio, cnt] = line.split("|");
    console.log(`    ${name} (${party}): ${tpy} accumulated, ${yio} calendar, ${cnt} positions`);
  }

  // Check for remaining inflation
  const inflated = runSQL(`
    SELECT COUNT(*) FROM politicians
    WHERE accumulated_years IS NOT NULL AND years_in_office IS NOT NULL
      AND accumulated_years > years_in_office * 1.5 AND years_in_office > 1;
  `);
  console.log(`\n  Politicians with >50% inflation remaining: ${inflated}`);

  console.log("\n=== Done ===");
}

main();
