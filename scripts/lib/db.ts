/**
 * Unified database access for all Menjometre scripts.
 *
 * Reads --env=local|staging|production from argv (default: local).
 * Provides getSupabase() for PostgREST access and runSQL() for raw psql.
 *
 * Usage:
 *   import { getSupabase, runSQL, ENV } from "./lib/db";
 *   npx tsx scripts/my-script.ts --env=staging
 */

import { execSync } from "child_process";
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// ============================================================
// Environment detection
// ============================================================

export type DbEnv = "local" | "staging" | "production";

function detectEnv(): DbEnv {
  const envArg = process.argv.find((a) => a.startsWith("--env="));
  if (envArg) {
    const val = envArg.split("=")[1] as DbEnv;
    if (!["local", "staging", "production"].includes(val)) {
      console.error(`ERROR: Invalid --env value: "${val}". Use local|staging|production.`);
      process.exit(1);
    }
    return val;
  }
  return "local";
}

export const ENV: DbEnv = detectEnv();

// ============================================================
// Env file loading
// ============================================================

const ENV_FILES: Record<DbEnv, string> = {
  local: ".env.local",
  staging: ".env.staging",
  production: ".env.production",
};

config({ path: ENV_FILES[ENV] });

// ============================================================
// Banner — always printed so you know where you're pointing
// ============================================================

const BANNERS: Record<DbEnv, string> = {
  local: "\x1b[32m[LOCAL]\x1b[0m",
  staging: "\x1b[33m[STAGING]\x1b[0m",
  production: "\x1b[31m[PRODUCTION]\x1b[0m",
};

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.DATABASE_URL || "(not set)";
console.log(`\n${BANNERS[ENV]} Environment: ${ENV} → ${url}\n`);

// ============================================================
// Production safety
// ============================================================

/**
 * Call this at the top of any script that writes data.
 * Throws an error if --env=production, preventing accidental writes.
 */
export function blockProductionWrites(): void {
  if (ENV === "production") {
    console.error(
      "\x1b[31mERROR: This script cannot run against production.\x1b[0m\n" +
        "Production writes must go through staging first.\n" +
        "Remove --env=production or use --env=staging."
    );
    process.exit(1);
  }
}

// ============================================================
// Supabase PostgREST client
// ============================================================

let _supabase: SupabaseClient | null = null;

/**
 * Returns a Supabase client configured for the current environment.
 * Uses the service_role key for full access (scripts, not browser).
 */
export function getSupabase(): SupabaseClient {
  if (_supabase) return _supabase;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.error(
      `ERROR: Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in ${ENV_FILES[ENV]}`
    );
    process.exit(1);
  }

  _supabase = createClient(supabaseUrl, serviceKey);
  return _supabase;
}

// ============================================================
// Raw SQL execution
// ============================================================

const LOCAL_CONTAINER = "supabase_db_Menjometre";

/**
 * Execute raw SQL and return the output.
 *
 * - local: runs via `docker exec` against the local Supabase container
 * - staging/production: runs via `psql $DATABASE_URL`
 */
export function runSQL(label: string, sql: string): string {
  const start = Date.now();
  try {
    let result: Buffer;

    if (ENV === "local") {
      result = execSync(`docker exec -i ${LOCAL_CONTAINER} psql -U postgres -t -A`, {
        input: sql,
        stdio: ["pipe", "pipe", "pipe"],
        maxBuffer: 50 * 1024 * 1024,
      });
    } else {
      const dbUrl = process.env.DATABASE_URL;
      if (!dbUrl) {
        console.error(`ERROR: Missing DATABASE_URL in ${ENV_FILES[ENV]}`);
        process.exit(1);
      }
      result = execSync(`psql "${dbUrl}" -t -A`, {
        input: sql,
        stdio: ["pipe", "pipe", "pipe"],
        maxBuffer: 50 * 1024 * 1024,
      });
    }

    const ms = Date.now() - start;
    const output = result.toString().trim();
    console.log(`  ${label} (${ms}ms)${output ? " → " + output.substring(0, 200) : ""}`);
    return output;
  } catch (e: any) {
    const ms = Date.now() - start;
    const stderr = e.stderr?.toString().trim().substring(0, 300) || e.message;
    console.warn(`  WARNING: ${label} failed (${ms}ms): ${stderr}`);
    return e.stdout?.toString().trim() || "";
  }
}

/**
 * Execute raw SQL via docker exec (legacy compatibility).
 * For new scripts, use runSQL() instead — it auto-routes based on --env.
 */
export function runSQLSimple(sql: string): string {
  if (ENV === "local") {
    const raw = execSync(
      `docker exec -i ${LOCAL_CONTAINER} psql -U postgres -t -A -c "${sql.replace(/"/g, '\\"')}"`,
      { encoding: "utf-8", timeout: 600_000 }
    ).trim();
    return raw;
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error(`ERROR: Missing DATABASE_URL in ${ENV_FILES[ENV]}`);
    process.exit(1);
  }
  const raw = execSync(`psql "${dbUrl}" -t -A -c "${sql.replace(/"/g, '\\"')}"`, {
    encoding: "utf-8",
    timeout: 600_000,
  }).trim();
  return raw;
}

/**
 * Run a SQL file (for migrations).
 */
export function runSQLFile(filePath: string): string {
  const start = Date.now();
  try {
    let result: Buffer;

    if (ENV === "local") {
      result = execSync(`docker exec -i ${LOCAL_CONTAINER} psql -U postgres < "${filePath}"`, {
        stdio: ["pipe", "pipe", "pipe"],
        maxBuffer: 50 * 1024 * 1024,
      });
    } else {
      const dbUrl = process.env.DATABASE_URL;
      if (!dbUrl) {
        console.error(`ERROR: Missing DATABASE_URL in ${ENV_FILES[ENV]}`);
        process.exit(1);
      }
      result = execSync(`psql "${dbUrl}" < "${filePath}"`, {
        stdio: ["pipe", "pipe", "pipe"],
        maxBuffer: 50 * 1024 * 1024,
      });
    }

    const ms = Date.now() - start;
    return result.toString().trim();
  } catch (e: any) {
    const ms = Date.now() - start;
    const stderr = e.stderr?.toString().trim().substring(0, 500) || e.message;
    console.error(`ERROR running SQL file (${ms}ms): ${stderr}`);
    throw e;
  }
}

/**
 * Get the psql connection command for the current environment.
 * Useful for COPY operations in sync scripts.
 */
export function getPsqlCommand(): string {
  if (ENV === "local") {
    return `docker exec -i ${LOCAL_CONTAINER} psql -U postgres`;
  }
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error(`ERROR: Missing DATABASE_URL in ${ENV_FILES[ENV]}`);
    process.exit(1);
  }
  return `psql "${dbUrl}"`;
}

/**
 * Get the container name for docker operations (local only).
 * Throws if not in local environment.
 */
export function getLocalContainer(): string {
  if (ENV !== "local") {
    throw new Error("getLocalContainer() can only be used with --env=local");
  }
  return LOCAL_CONTAINER;
}
