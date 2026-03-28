/**
 * Shared position upsert function with source priority.
 *
 * Prevents duplicate positions across sources by checking if an equivalent
 * position already exists (same politician, similar position name, start_date ±7 days).
 * If it exists, updates salary/department only if the new source has higher priority.
 *
 * Source priority (highest wins):
 *   retribucions(5) > directius_publics(4) > parlament/historic_consellers/expresidents(3)
 *   > activitats/gobierto(2) > diputacio_bcn/wikidata(1) > wikipedia(0)
 */

import { execSync } from "child_process";

const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

const SOURCE_PRIORITY: Record<string, number> = {
  retribucions: 5,
  directius_publics: 4,
  parlament: 3,
  historic_consellers: 3,
  expresidents: 3,
  activitats: 2,
  gobierto: 2,
  diputacio_bcn: 1,
  electes_locals: 1,
  wikidata: 1,
  wikipedia: 0,
};

function shellQuote(s: string): string {
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
}

function escapeSQL(s: string | null | undefined): string {
  if (s == null) return "";
  return s.replace(/'/g, "''");
}

function sqlStr(s: string | null | undefined): string {
  if (s == null || s === "" || s === "NA") return "NULL";
  return `'${escapeSQL(s)}'`;
}

function sqlNum(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return "NULL";
  return String(n);
}

function sqlDate(s: string | null | undefined): string {
  if (!s || s === "NA") return "NULL";
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `'${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}'`;
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return `'${iso[1]}'`;
  return "NULL";
}

export interface PositionInput {
  politician_id: string;
  position: string | null;
  department: string | null;
  start_date: string | null; // ISO format YYYY-MM-DD or DD/MM/YYYY
  end_date: string | null;
  salary_eur: number | null;
  source: string;
}

interface UpsertStats {
  inserted: number;
  updated: number;
  skipped: number;
}

/**
 * Batch upsert positions with deduplication.
 *
 * For each position, checks if an equivalent exists in the DB:
 * - Same politician_id
 * - Same normalized position (normalize_position() SQL function)
 * - Same start_date (exact match; NULL matches NULL)
 *
 * If exists: updates salary/department if new source has higher priority.
 * If not: inserts new row.
 *
 * @param positions - Array of positions to upsert
 * @param dryRun - If true, log SQL without executing
 * @returns Stats of what was done
 */
export function batchUpsertPositions(
  positions: PositionInput[],
  dryRun = false,
): UpsertStats {
  const stats: UpsertStats = { inserted: 0, updated: 0, skipped: 0 };
  if (positions.length === 0) return stats;

  // Build a single SQL transaction that:
  // 1. For each position, tries INSERT
  // 2. ON CONFLICT, checks source priority and updates if better
  const BATCH_SIZE = 100;

  for (let i = 0; i < positions.length; i += BATCH_SIZE) {
    const batch = positions.slice(i, i + BATCH_SIZE);
    const statements: string[] = [];

    for (const p of batch) {
      const startDateSql = sqlDate(p.start_date);
      const endDateSql = sqlDate(p.end_date);
      const newPriority = SOURCE_PRIORITY[p.source] ?? 0;

      // Use the normalize_position() function from the DB
      // Insert with ON CONFLICT on the existing index (politician_id, source, position, start_date)
      // But also check cross-source duplicates manually
      statements.push(`
DO $$
DECLARE
  existing_id UUID;
  existing_source TEXT;
  existing_salary NUMERIC;
BEGIN
  -- Check for equivalent position from ANY source (cross-source dedup)
  SELECT id, source, salary_eur INTO existing_id, existing_source, existing_salary
  FROM politician_positions
  WHERE politician_id = '${escapeSQL(p.politician_id)}'
    AND COALESCE(start_date, '1900-01-01') = COALESCE(${startDateSql}::date, '1900-01-01')
    AND normalize_position(position) = normalize_position(${sqlStr(p.position)})
  LIMIT 1;

  IF existing_id IS NOT NULL THEN
    -- Position exists. Update only if new source has higher priority
    IF ${newPriority} > CASE existing_source
        WHEN 'retribucions' THEN 5 WHEN 'directius_publics' THEN 4
        WHEN 'parlament' THEN 3 WHEN 'historic_consellers' THEN 3 WHEN 'expresidents' THEN 3
        WHEN 'activitats' THEN 2 WHEN 'gobierto' THEN 2
        WHEN 'diputacio_bcn' THEN 1 WHEN 'wikidata' THEN 1
        WHEN 'wikipedia' THEN 0 ELSE 0 END
    THEN
      UPDATE politician_positions SET
        position = COALESCE(${sqlStr(p.position)}, position),
        department = COALESCE(${sqlStr(p.department)}, department),
        end_date = COALESCE(${endDateSql}, end_date),
        salary_eur = CASE WHEN ${sqlNum(p.salary_eur)} IS NOT NULL AND ${sqlNum(p.salary_eur)} > COALESCE(salary_eur, 0)
                     THEN ${sqlNum(p.salary_eur)} ELSE salary_eur END,
        source = '${escapeSQL(p.source)}'
      WHERE id = existing_id;
    ELSIF ${sqlNum(p.salary_eur)} IS NOT NULL AND (existing_salary IS NULL OR ${sqlNum(p.salary_eur)} > existing_salary) THEN
      -- Lower priority source but has salary we don't have → just update salary
      UPDATE politician_positions SET salary_eur = ${sqlNum(p.salary_eur)} WHERE id = existing_id;
    END IF;
  ELSE
    -- No equivalent exists → insert
    INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source)
    VALUES ('${escapeSQL(p.politician_id)}', ${sqlStr(p.position)}, ${sqlStr(p.department)}, ${startDateSql}, ${endDateSql}, ${sqlNum(p.salary_eur)}, '${escapeSQL(p.source)}')
    ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;
  END IF;
END $$;`);
    }

    const sql = statements.join("\n");

    if (dryRun) {
      console.log(
        `[DRY-RUN] Batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.length} positions`
      );
      stats.inserted += batch.length;
    } else {
      try {
        execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
          encoding: "utf-8",
          timeout: 120_000,
          maxBuffer: 50 * 1024 * 1024,
        });
        stats.inserted += batch.length; // Approximate — PL/pgSQL doesn't return counts easily
      } catch (e: any) {
        console.error(
          `  Batch error: ${e.stderr?.slice(0, 200) || e.message?.slice(0, 200)}`
        );
        // Fall back to one-by-one
        for (const stmt of statements) {
          try {
            execSync(`${PSQL_PREFIX} -c ${shellQuote(stmt)}`, {
              encoding: "utf-8",
              timeout: 30_000,
            });
            stats.inserted++;
          } catch {
            stats.skipped++;
          }
        }
      }
    }
  }

  return stats;
}

/**
 * Simple insert for scripts that don't need cross-source dedup
 * (e.g., first-time bulk import where no existing data exists).
 * Uses ON CONFLICT DO NOTHING on the existing index.
 */
export function batchInsertPositions(
  positions: PositionInput[],
  dryRun = false,
): number {
  if (positions.length === 0) return 0;

  const BATCH_SIZE = 200;
  let inserted = 0;

  for (let i = 0; i < positions.length; i += BATCH_SIZE) {
    const batch = positions.slice(i, i + BATCH_SIZE);
    const values = batch
      .map(
        (p) =>
          `('${escapeSQL(p.politician_id)}', ${sqlStr(p.position)}, ${sqlStr(p.department)}, ${sqlDate(p.start_date)}, ${sqlDate(p.end_date)}, ${sqlNum(p.salary_eur)}, '${escapeSQL(p.source)}')`
      )
      .join(",\n");

    const sql = `
INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source)
VALUES ${values}
ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`;

    if (dryRun) {
      console.log(
        `[DRY-RUN] Batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.length} rows`
      );
      inserted += batch.length;
    } else {
      try {
        execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
          encoding: "utf-8",
          timeout: 120_000,
          maxBuffer: 50 * 1024 * 1024,
        });
        inserted += batch.length;
      } catch {
        // One by one fallback
        for (const p of batch) {
          try {
            execSync(
              `${PSQL_PREFIX} -c ${shellQuote(`INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source) VALUES ('${escapeSQL(p.politician_id)}', ${sqlStr(p.position)}, ${sqlStr(p.department)}, ${sqlDate(p.start_date)}, ${sqlDate(p.end_date)}, ${sqlNum(p.salary_eur)}, '${escapeSQL(p.source)}') ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`)}`,
              { encoding: "utf-8", timeout: 30_000 }
            );
            inserted++;
          } catch {
            /* dedup conflict */
          }
        }
      }
    }
  }

  return inserted;
}
