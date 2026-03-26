/**
 * soda-client.ts
 *
 * Shared SODA API client for analisi.transparenciacatalunya.cat.
 * Used by all sync-soda-*.ts scripts for consistent pagination,
 * retry logic, and number parsing.
 */

import { execSync } from "child_process";

// ─── Constants ───────────────────────────────────────────────────────────────

export const DB_CONTAINER = "supabase_db_Menjometre";
export const PSQL = `docker exec ${DB_CONTAINER} psql -U postgres -t -A -F '|'`;
export const SODA_BASE = "https://analisi.transparenciacatalunya.cat/resource";
export const PAGE_SIZE = 5000;

// ─── SODA API fetch with retry ───────────────────────────────────────────────

/**
 * Fetch one page from a SODA dataset.
 * Retries on 429/5xx with exponential backoff + ±25% jitter.
 */
export async function fetchSodaPage<T>(
  datasetId: string,
  params: Record<string, string | number>,
  retries = 4,
  retryDelayMs = 1000
): Promise<T[]> {
  const url = new URL(`${SODA_BASE}/${datasetId}.json`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, String(v));
  }

  for (let attempt = 1; attempt <= retries; attempt++) {
    const response = await fetch(url.toString(), {
      headers: {
        // X-App-Token raises rate limit from ~1K to 1K/hour per token
        // Register at analisi.transparenciacatalunya.cat and set SODA_APP_TOKEN in .env.local
        ...(process.env.SODA_APP_TOKEN
          ? { "X-App-Token": process.env.SODA_APP_TOKEN }
          : {}),
        "User-Agent": "menjometre/1.0 (+https://menjometre.cat)",
        Accept: "application/json",
      },
    });

    if (response.status === 429 || response.status >= 500) {
      if (attempt === retries) {
        throw new Error(
          `SODA API ${response.status} after ${retries} attempts: ${url}`
        );
      }
      const base = retryDelayMs * Math.pow(2, attempt - 1);
      // ±25% jitter to prevent lockstep retries across concurrent scripts
      const jitter = base * 0.25 * (Math.random() * 2 - 1);
      const delay = Math.min(base + jitter, 30_000);
      console.log(
        `  [retry ${attempt}/${retries}] HTTP ${response.status}, waiting ${Math.round(delay)}ms…`
      );
      await new Promise((r) => setTimeout(r, delay));
      continue;
    }

    if (!response.ok) {
      throw new Error(`SODA API error ${response.status}: ${url}`);
    }

    return (await response.json()) as T[];
  }

  throw new Error("unreachable");
}

/**
 * Fetch ALL records from a SODA dataset using offset pagination.
 * Safe for datasets up to 50K rows (SODA 2.x offset limit).
 * For larger datasets, use date-range chunking instead.
 */
export async function fetchAllSodaRecords<T>(
  datasetId: string,
  extraParams: Record<string, string | number> = {}
): Promise<T[]> {
  const allRecords: T[] = [];
  let offset = 0;

  while (true) {
    const batch = await fetchSodaPage<T>(datasetId, {
      $limit: PAGE_SIZE,
      $offset: offset,
      $order: ":id",
      ...extraParams,
    });

    allRecords.push(...batch);
    console.log(
      `  Fetched ${allRecords.length} records (batch: ${batch.length})`
    );

    if (batch.length < PAGE_SIZE) break;
    offset += batch.length;

    // SODA 2.x hard offset limit — should not be reached for our small datasets
    if (offset >= 50_000) {
      console.warn(
        `  WARNING: offset reached 50K limit. Only first 50K records fetched.`
      );
      break;
    }
  }

  return allRecords;
}

// ─── Number parsing ───────────────────────────────────────────────────────────

/**
 * Parse European-locale number strings: "1.234.567,89" → 1234567.89
 * Also handles standard dot-decimal: "1234567.89" → 1234567.89
 * Returns null (not 0) on invalid input — callers must decide if null is OK.
 *
 * IMPORTANT: Use replace(',', '.') with NO /g flag — only replace the first
 * comma (decimal separator). Do NOT use replace(/,/g, '.') which would corrupt
 * inputs like "1,234,567" (US locale) into "1.234.567" → parseFloat gives 1.
 */
export function parseEuropeanNumber(raw: string | undefined | null): number | null {
  if (!raw?.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed === "NA" || trimmed === "N/A" || trimmed === "-") return null;

  const cleaned = trimmed
    .replace(/[€$£\s]/g, "")  // strip currency symbols
    .replace(/\./g, "")        // remove thousands separators (dots)
    .replace(",", ".");        // decimal comma → decimal point (first only, no /g)

  const n = parseFloat(cleaned);
  return isNaN(n) ? null : n;
}

// ─── SQL helpers ─────────────────────────────────────────────────────────────

/** Escape a string for shell single-quote context (for docker exec psql) */
export function shellQuote(s: string): string {
  const escaped = s
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t")
    .replace(/\0/g, "");
  return `$'${escaped}'`;
}

/** Escape a string for use inside a SQL single-quoted string */
export function escapeSQL(s: string | null | undefined): string {
  if (s == null) return "";
  return s.replace(/'/g, "''");
}

/** Wrap a value in SQL single quotes, or return NULL */
export function sqlStr(s: string | null | undefined): string {
  if (s == null || s === "" || s === "NA" || s === "N/A") return "NULL";
  return `'${escapeSQL(s)}'`;
}

/** Return a SQL numeric literal, or NULL */
export function sqlNum(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return "NULL";
  return String(n);
}

/** Return a SQL date literal from a string, or NULL */
export function sqlDate(s: string | null | undefined): string {
  if (!s?.trim()) return "NULL";
  // Accept ISO dates: "2023-01-15T00:00:00" → "2023-01-15"
  const date = s.trim().substring(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? `'${date}'` : "NULL";
}

// ─── DB execution ─────────────────────────────────────────────────────────────

export function runSQL(sql: string, dryRun = false): string {
  if (dryRun) {
    const preview = sql.length > 300 ? sql.slice(0, 300) + "…" : sql;
    console.log(`[DRY-RUN] ${preview}`);
    return "";
  }
  try {
    return execSync(`${PSQL} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 120_000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr || e.message}`);
    throw e;
  }
}

export function rows(sql: string, dryRun = false): string[][] {
  const raw = runSQL(sql, dryRun);
  if (!raw) return [];
  return raw
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("|"));
}

/** Execute a batch of SQL statements, 50 at a time, retrying individually on failure */
export function executeBatch(
  statements: string[],
  dryRun = false,
  batchSize = 50
): void {
  if (dryRun) {
    console.log(
      `  [DRY-RUN] Would execute ${statements.length} SQL statements.`
    );
    for (const s of statements.slice(0, 3)) {
      console.log(`    ${s.length > 200 ? s.slice(0, 200) + "…" : s}`);
    }
    if (statements.length > 3) {
      console.log(`    … and ${statements.length - 3} more.`);
    }
    return;
  }

  let executed = 0;
  for (let i = 0; i < statements.length; i += batchSize) {
    const batch = statements.slice(i, i + batchSize);
    const combined = batch.join(" ");
    try {
      execSync(`${PSQL} -c ${shellQuote(combined)}`, {
        encoding: "utf-8",
        timeout: 120_000,
        maxBuffer: 50 * 1024 * 1024,
      });
    } catch {
      for (const stmt of batch) {
        try {
          execSync(`${PSQL} -c ${shellQuote(stmt)}`, {
            encoding: "utf-8",
            timeout: 60_000,
            maxBuffer: 10 * 1024 * 1024,
          });
        } catch (e2: any) {
          console.error(
            `  ERROR: ${stmt.length > 200 ? stmt.slice(0, 200) + "…" : stmt}`
          );
          console.error(`  ${(e2 as Error).message?.slice(0, 200)}`);
        }
      }
    }
    executed += batch.length;
    if (executed % 200 === 0 || executed === statements.length) {
      console.log(
        `  Progress: ${executed}/${statements.length} statements`
      );
    }
  }
}
