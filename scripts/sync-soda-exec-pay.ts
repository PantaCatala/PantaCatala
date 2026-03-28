/**
 * sync-soda-exec-pay.ts
 *
 * Fetches dataset ut3h-wvbc (Retribucions dels òrgans directius d'entitats
 * beneficiàries de subvencions) from analisi.transparenciacatalunya.cat.
 *
 * 1,343 records. NO person_name stored — GDPR/LOPDGDD.
 * Stores: position (càrrec), annual_salary, grant_purpose, granting_unit.
 * Matches by entity name slug (no NIF/CIF in dataset).
 *
 * After inserting records, aggregates exec_pay_total + exec_pay_count on entities.
 * exec_pay_to_funds_pct is computed at display time (exec_pay_total / total_public_funds).
 *
 * Usage:
 *   npx tsx scripts/sync-soda-exec-pay.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-exec-pay.ts --dry-run    # preview SQL, no writes
 *   npx tsx scripts/sync-soda-exec-pay.ts --fetch-only # save raw JSON, skip DB
 */

import * as fs from "fs";
import * as path from "path";
import {
  fetchAllSodaRecords,
  rows,
  runSQL,
  executeBatch,
  parseEuropeanNumber,
  sqlStr,
  sqlNum,
  sqlDate,
} from "./lib/soda-client";
import { slugify } from "./lib/slugify";

// ─── Config ──────────────────────────────────────────────────────────────────

const DATASET_ID = "ut3h-wvbc";
const DATA_DIR = path.join(process.cwd(), "internal");
const RAW_FILE = path.join(DATA_DIR, "exec_pay_raw.json");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

// ─── Types ───────────────────────────────────────────────────────────────────

interface ExecPayRecord {
  empresa?: string;                         // entity name
  c_rrec?: string;                          // position/càrrec (NO person_name in this dataset)
  retribucions_anuals?: string;             // annual salary as numeric string
  unitat?: string;                          // granting unit
  objecte_de_l_ajut_o_subvenci?: string;   // grant purpose
  data_d_atorgament?: string;               // grant award date
  [key: string]: string | undefined;
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("=== Exec Pay Sync ===");
  console.log(`Dataset: ${DATASET_ID} | Dry-run: ${DRY_RUN}`);

  // ── 1. Fetch all records ──────────────────────────────────────────────────
  console.log("\n[1/4] Fetching exec pay records…");

  const allRecords = await fetchAllSodaRecords<ExecPayRecord>(DATASET_ID);
  console.log(`  Total records: ${allRecords.length}`);

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(RAW_FILE, JSON.stringify(allRecords, null, 2));
  console.log(`  Saved raw data → ${RAW_FILE}`);

  if (FETCH_ONLY) {
    console.log("--fetch-only: skipping DB operations.");
    return;
  }

  // ── 2. Match against entities ─────────────────────────────────────────────
  console.log("\n[2/4] Matching against entities…");

  const entityRows = rows(
    `SELECT id, slug, name FROM entities WHERE is_anonymized = FALSE`
  );

  const entityBySlug = new Map<string, { id: string; name: string }>();
  for (const [id, slug, name] of entityRows) {
    entityBySlug.set(slug, { id, name });
  }
  console.log(`  Entities loaded: ${entityRows.length}`);

  let matched = 0;
  let unmatched = 0;

  interface MatchedRecord {
    record: ExecPayRecord;
    entityId: string;
    entitySlug: string;
    salary: number | null;
  }

  const matches: MatchedRecord[] = [];

  for (const record of allRecords) {
    if (!record.empresa?.trim()) {
      unmatched++;
      continue;
    }

    const slug = slugify(record.empresa.trim());

    if (entityBySlug.has(slug)) {
      const entity = entityBySlug.get(slug)!;

      // Parse salary: dataset uses dot-decimal format ("144205.88"), NOT European format.
      // Do NOT use parseEuropeanNumber (it strips dots as thousands separators → wrong result).
      const raw = record.retribucions_anuals?.trim();
      const salary = raw && raw !== "" && raw !== "NA" && raw !== "N/A"
        ? (parseFloat(raw) || null)
        : null;

      matches.push({ record, entityId: entity.id, entitySlug: slug, salary });
      matched++;
    } else {
      unmatched++;
    }
  }

  console.log(`  Matched: ${matched} | Unmatched: ${unmatched}`);

  // ── 3. Truncate + insert into entity_exec_pay ─────────────────────────────
  console.log("\n[3/4] Inserting into entity_exec_pay…");

  if (!DRY_RUN) {
    // Idempotent: clear previous records before re-importing
    runSQL(`DELETE FROM entity_exec_pay WHERE TRUE`);
    console.log("  Cleared previous exec pay records.");
  }

  const insertStatements: string[] = [];

  for (const { record, entityId, entitySlug, salary } of matches) {
    // NO person_name column — GDPR/LOPDGDD
    const stmt = `INSERT INTO entity_exec_pay
  (entity_id, entity_slug, source_name, position, annual_salary, grant_purpose, granting_unit, matched_by)
VALUES (
  '${entityId}',
  ${sqlStr(entitySlug)},
  ${sqlStr(record.empresa)},
  ${sqlStr(record.c_rrec)},
  ${sqlNum(salary)},
  ${sqlStr(record.objecte_de_l_ajut_o_subvenci)},
  ${sqlStr(record.unitat)},
  'name'
);`;
    insertStatements.push(stmt);
  }

  executeBatch(insertStatements, DRY_RUN);
  console.log(`  Inserted ${insertStatements.length} exec pay records.`);

  // ── 4. Aggregate exec_pay_total + exec_pay_count on entities ─────────────
  console.log("\n[4/4] Aggregating exec_pay_total + exec_pay_count…");

  if (!DRY_RUN) {
    runSQL(`
UPDATE entities e
SET
  exec_pay_total = agg.total,
  exec_pay_count = agg.cnt
FROM (
  SELECT entity_id, SUM(annual_salary) AS total, COUNT(*)::INT AS cnt
  FROM entity_exec_pay
  WHERE annual_salary IS NOT NULL
  GROUP BY entity_id
) agg
WHERE e.id = agg.entity_id;`);
    console.log("  Aggregated exec_pay_total + exec_pay_count.");
  } else {
    console.log("  [DRY-RUN] Would aggregate exec_pay_total + exec_pay_count.");
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  const withSalary = matches.filter((m) => m.salary !== null && m.salary > 0);
  console.log("\n=== Summary ===");
  console.log(`  Records fetched:    ${allRecords.length}`);
  console.log(`  Matched:            ${matched}`);
  console.log(`  Unmatched:          ${unmatched}`);
  console.log(`  With salary:        ${withSalary.length}`);
  if (withSalary.length > 0) {
    const top5 = [...withSalary]
      .sort((a, b) => (b.salary ?? 0) - (a.salary ?? 0))
      .slice(0, 5);
    console.log("  Top 5 salaries (position only — no names stored):");
    for (const m of top5) {
      console.log(
        `    ${m.record.c_rrec ?? "—"}: ${m.salary?.toLocaleString("ca-ES")} €/any (${m.record.empresa})`
      );
    }
  }
  console.log(DRY_RUN ? "\nDRY RUN complete — no DB changes." : "\nSync complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
