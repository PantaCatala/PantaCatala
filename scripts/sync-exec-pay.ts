/**
 * Executive Pay Sync — SODA dataset ut3h-wvbc
 *
 * Fetches salary data for directors of subsidy-recipient entities and loads
 * into entity_exec_pay. Matching is done SQL-side via a temp staging table.
 *
 * Dataset: https://analisi.transparenciacatalunya.cat/resource/ut3h-wvbc.json
 * ~1,343 rows — pulled in a single request.
 *
 * Matching strategy (SQL):
 *   1. CIF match (most reliable, when available)
 *   2. Exact name match (uppercase)
 *   3. Normalized slug match
 *
 * GDPR: No person_name stored. Position + salary only.
 *
 * Usage: npx tsx scripts/sync-exec-pay.ts [--dry-run]
 */

import { execSync } from "child_process";
import { writeFileSync, unlinkSync } from "fs";

// ─── SODA row type ────────────────────────────────────────────────────────────

interface SodaRow {
  empresa?: string;
  c_rrec?: string;
  retribucions_anuals?: string;
  unitat?: string;
  data_d_atorgament?: string;
  objecte_de_l_ajut_o_subvenci?: string;
}

// ─── Config ───────────────────────────────────────────────────────────────────

const SODA_URL = "https://analisi.transparenciacatalunya.cat/resource/ut3h-wvbc.json";
const DB_CONTAINER = "supabase_db_Menjometre";
const DRY_RUN = process.argv.includes("--dry-run");

// ─── Helpers ──────────────────────────────────────────────────────────────────

function runSql(label: string, query: string): string {
  try {
    return execSync(
      `echo ${JSON.stringify(query)} | docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { encoding: "utf8", maxBuffer: 1024 * 1024 }
    ).trim();
  } catch (err) {
    throw new Error(`SQL failed [${label}]: ${err}`);
  }
}

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function csvEscape(val: string | undefined | null): string {
  if (val == null || val === "") return "";
  // CSV: wrap in quotes if contains comma, newline, or quote; escape quotes by doubling
  const s = val.replace(/"/g, '""');
  if (s.includes(",") || s.includes("\n") || s.includes('"')) return `"${s}"`;
  return s;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("=== sync-exec-pay.ts ===");
  console.log(`DRY_RUN: ${DRY_RUN}`);

  // 1. Fetch all rows from SODA
  const url = `${SODA_URL}?$limit=5000`;
  console.log(`Fetching ${url}...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA fetch failed: ${res.status}`);
  const rows: SodaRow[] = await res.json();
  console.log(`Fetched ${rows.length} rows`);

  if (rows.length === 0) {
    console.log("No rows to process.");
    return;
  }

  // 2. Write staging CSV
  const tmpFile = `/tmp/exec_pay_staging_${Date.now()}.csv`;
  const header = "source_name,position,annual_salary,grant_purpose,granting_unit,source_slug\n";
  const csvLines = rows.map((r) => {
    const salary = r.retribucions_anuals
      ? parseFloat(r.retribucions_anuals).toString()
      : "";
    const slug = r.empresa ? slugify(r.empresa.trim()) : "";
    return [
      csvEscape(r.empresa?.trim()),
      csvEscape(r.c_rrec),
      csvEscape(salary || ""),
      csvEscape(r.objecte_de_l_ajut_o_subvenci),
      csvEscape(r.unitat),
      csvEscape(slug),
    ].join(",");
  });
  writeFileSync(tmpFile, header + csvLines.join("\n"), "utf8");
  console.log(`Wrote staging CSV: ${tmpFile} (${rows.length} rows)`);

  if (DRY_RUN) {
    console.log("[DRY RUN] Skipping DB writes.");
    console.log("Sample CSV row:", csvLines[0]);
    unlinkSync(tmpFile);
    return;
  }

  // 3. Create staging table and load CSV
  runSql("create staging table", `
    DROP TABLE IF EXISTS _exec_pay_staging;
    CREATE TABLE _exec_pay_staging (
      source_name   TEXT,
      position      TEXT,
      annual_salary TEXT,
      grant_purpose TEXT,
      granting_unit TEXT,
      source_slug   TEXT
    );
  `);

  // COPY via stdin (meta-command — must use docker exec directly)
  execSync(
    `cat ${tmpFile} | docker exec -i ${DB_CONTAINER} psql -U postgres -c "\\COPY _exec_pay_staging FROM STDIN WITH (FORMAT csv, HEADER true)"`,
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  );
  const staged = runSql("count staged", "SELECT COUNT(*) FROM _exec_pay_staging;");
  console.log(`Staged rows: ${staged}`);

  // 4. Truncate target
  runSql("truncate", "TRUNCATE entity_exec_pay RESTART IDENTITY CASCADE;");

  // 5. Insert via SQL JOIN matching (name then slug)
  const matched = runSql("insert matched", `
    INSERT INTO entity_exec_pay
      (entity_id, entity_slug, source_name, position, annual_salary, grant_purpose, granting_unit, matched_by)
    SELECT
      e.id,
      e.slug,
      s.source_name,
      s.position,
      CASE WHEN s.annual_salary ~ '^[0-9]+(\.[0-9]+)?$' THEN s.annual_salary::numeric ELSE NULL END,
      s.grant_purpose,
      s.granting_unit,
      'name'
    FROM _exec_pay_staging s
    JOIN entities e ON UPPER(TRIM(e.name)) = UPPER(TRIM(s.source_name))
    WHERE s.source_name IS NOT NULL AND s.source_name <> ''

    UNION ALL

    -- Slug fallback for rows not matched by name
    SELECT
      e.id,
      e.slug,
      s.source_name,
      s.position,
      CASE WHEN s.annual_salary ~ '^[0-9]+(\.[0-9]+)?$' THEN s.annual_salary::numeric ELSE NULL END,
      s.grant_purpose,
      s.granting_unit,
      'slug'
    FROM _exec_pay_staging s
    JOIN entities e ON e.slug = s.source_slug
    WHERE s.source_name IS NOT NULL AND s.source_name <> ''
      AND NOT EXISTS (
        SELECT 1 FROM entities e2
        WHERE UPPER(TRIM(e2.name)) = UPPER(TRIM(s.source_name))
      );

    SELECT COUNT(*) FROM entity_exec_pay;
  `);

  // COUNT(*) is the last line
  const insertedCount = matched.split("\n").filter(Boolean).pop() ?? "0";
  console.log(`Inserted: ${insertedCount} rows`);
  console.log(
    `Match rate: ${((parseInt(insertedCount) / rows.length) * 100).toFixed(1)}%`
  );

  // 6. Update entities aggregate columns
  console.log("Updating entities.exec_pay_total / exec_pay_count...");
  runSql("aggregate", `
    UPDATE entities e
    SET
      exec_pay_total = agg.total,
      exec_pay_count = agg.cnt
    FROM (
      SELECT entity_id, SUM(annual_salary) AS total, COUNT(*) AS cnt
      FROM entity_exec_pay
      WHERE annual_salary IS NOT NULL
      GROUP BY entity_id
    ) agg
    WHERE e.id = agg.entity_id;
  `);

  // 7. Verify
  const entitiesUpdated = runSql(
    "count updated entities",
    "SELECT COUNT(*) FROM entities WHERE exec_pay_count > 0;"
  );
  console.log(`Entities with exec_pay data: ${entitiesUpdated}`);

  const top5 = runSql("top 5", `
    SELECT e.name, ep.position, ep.annual_salary
    FROM entity_exec_pay ep
    JOIN entities e ON e.id = ep.entity_id
    WHERE ep.annual_salary IS NOT NULL
    ORDER BY ep.annual_salary DESC
    LIMIT 5;
  `);
  console.log("\nTop 5 by salary:");
  console.log(top5);

  runSql("drop staging table", "DROP TABLE IF EXISTS _exec_pay_staging;");
  unlinkSync(tmpFile);
  console.log("\nDone.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
