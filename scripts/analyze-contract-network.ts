/**
 * Contract Network Analysis
 *
 * Analyzes contracts for:
 * 1. Sole-source detection (num_bidders = 1, Contracte menor, Negociat sense publicitat)
 * 2. Contract fragmentation (amounts clustering just below 15K threshold)
 * 3. Shared funder connections (same org gives grants AND contracts to entity)
 *
 * Usage: npx tsx scripts/analyze-contract-network.ts [--dry-run]
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { execSync } from "child_process";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function runSQL(label: string, sql: string) {
  try {
    const result = execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -t -A -c "${sql.replace(/"/g, '\\"')}"`,
      { stdio: "pipe" }
    );
    const output = result.toString().trim();
    console.log(`  ${label}: ${output || "done"}`);
    return output;
  } catch (e: any) {
    console.error(`  ${label} failed:`, e.stderr?.toString().trim().substring(0, 200) || e.message);
    return null;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");

  console.log("=== Contract Network Analysis ===\n");

  // Check contracts exist
  const count = runSQL("Contract count", "SELECT COUNT(*) FROM contracts WHERE superseded IS NOT TRUE");
  if (!count || parseInt(count) === 0) {
    console.log("No contracts found. Run sync-contractes.ts first.");
    return;
  }
  console.log(`  Analyzing ${parseInt(count).toLocaleString()} contracts\n`);

  // 1. Sole-source analysis
  console.log("Step 1: Sole-source analysis (num_bidders = 1 OR Contracte menor OR Negociat sense publicitat)...");

  if (!isDryRun) {
    // Ensure columns exist
    runSQL("Add sole_source columns", `
      ALTER TABLE entities ADD COLUMN IF NOT EXISTS sole_source_count INTEGER DEFAULT 0;
      ALTER TABLE entities ADD COLUMN IF NOT EXISTS sole_source_amount DECIMAL(15,2) DEFAULT 0;
      ALTER TABLE entities ADD COLUMN IF NOT EXISTS sole_source_pct DECIMAL(5,2) DEFAULT 0;
    `);

    runSQL("Update sole-source stats", `
      WITH ss AS (
        SELECT entity_id,
          COUNT(*) FILTER (WHERE num_bidders = 1 OR procedure_type = 'Contracte menor' OR procedure_type = 'Negociat sense publicitat') AS ss_count,
          COALESCE(SUM(amount) FILTER (WHERE num_bidders = 1 OR procedure_type = 'Contracte menor' OR procedure_type = 'Negociat sense publicitat'), 0) AS ss_amount,
          COUNT(*) AS total_contracts
        FROM contracts
        WHERE superseded IS NOT TRUE AND entity_id IS NOT NULL
        GROUP BY entity_id
      )
      UPDATE entities e SET
        sole_source_count = ss.ss_count,
        sole_source_amount = ss.ss_amount,
        sole_source_pct = CASE WHEN ss.total_contracts > 0
          THEN ROUND(ss.ss_count::DECIMAL / ss.total_contracts * 100, 2)
          ELSE 0 END
      FROM ss WHERE e.id = ss.entity_id;
    `);
  }

  // Stats
  runSQL("Entities with sole-source contracts",
    "SELECT COUNT(*) FROM entities WHERE sole_source_count > 0");
  runSQL("Top sole-source by amount",
    "SELECT name || ' (' || sole_source_amount || ')' FROM entities WHERE sole_source_count > 0 ORDER BY sole_source_amount DESC LIMIT 5");

  // 2. Fragmentation analysis
  console.log("\nStep 2: Fragmentation analysis (14.9K-15K threshold)...");

  if (!isDryRun) {
    runSQL("Add fragmentation columns", `
      ALTER TABLE entities ADD COLUMN IF NOT EXISTS fragmentation_risk DECIMAL(5,2) DEFAULT 0;
      ALTER TABLE entities ADD COLUMN IF NOT EXISTS fragmentation_count INTEGER DEFAULT 0;
    `);

    // Reset stale fragmentation values before recalculating
    runSQL("Reset fragmentation values", `
      UPDATE entities SET fragmentation_count = 0, fragmentation_risk = 0
      WHERE fragmentation_count > 0;
    `);

    // Detect contracts just below the 15K competitive bidding threshold
    // fragmentation_risk = portfolio-wide % of near-threshold contracts (not per-organ MAX)
    runSQL("Update fragmentation risk", `
      WITH entity_totals AS (
        SELECT entity_id,
          COUNT(*) FILTER (WHERE amount >= 14900 AND amount < 15000) AS near_threshold,
          COUNT(*) AS total
        FROM contracts
        WHERE superseded IS NOT TRUE AND entity_id IS NOT NULL
        GROUP BY entity_id
        HAVING COUNT(*) FILTER (WHERE amount >= 14900 AND amount < 15000) >= 3
      )
      UPDATE entities e SET
        fragmentation_count = et.near_threshold,
        fragmentation_risk = ROUND(et.near_threshold::DECIMAL / GREATEST(et.total, 1) * 100, 2)
      FROM entity_totals et WHERE e.id = et.entity_id;
    `);
  }

  runSQL("Entities with fragmentation risk",
    "SELECT COUNT(*) FROM entities WHERE fragmentation_count > 0");

  // 3. Shared funder connections
  console.log("\nStep 3: Shared funder connections (grants + contracts from same body)...");

  if (!isDryRun) {
    runSQL("Insert shared_funder connections", `
      WITH grant_depts AS (
        SELECT entity_id, department AS funder
        FROM grants
        WHERE superseded IS NOT TRUE AND department IS NOT NULL AND entity_id IS NOT NULL
        GROUP BY entity_id, department
      ),
      contract_organs AS (
        SELECT entity_id, organ AS funder
        FROM contracts
        WHERE superseded IS NOT TRUE AND organ IS NOT NULL AND entity_id IS NOT NULL
        GROUP BY entity_id, organ
      ),
      shared AS (
        SELECT DISTINCT g.entity_id, g.funder
        FROM grant_depts g
        JOIN contract_organs c ON g.entity_id = c.entity_id
          AND (g.funder ILIKE '%' || c.funder || '%' OR c.funder ILIKE '%' || g.funder || '%')
      )
      INSERT INTO entity_connections (entity_id, related_entity_id, connection_type, detail, strength)
      SELECT s.entity_id, s.entity_id, 'shared_funder', s.funder, 50
      FROM shared s
      WHERE NOT EXISTS (
        SELECT 1 FROM entity_connections ec
        WHERE ec.entity_id = s.entity_id AND ec.connection_type = 'shared_funder' AND ec.detail = s.funder
      )
      LIMIT 10000;
    `);
  }

  runSQL("Shared funder connections",
    "SELECT COUNT(*) FROM entity_connections WHERE connection_type = 'shared_funder'");

  // 4. Repeated sole-source from same organ
  console.log("\nStep 4: Repeated sole-source detection...");

  if (!isDryRun) {
    runSQL("Insert sole_source_repeat connections", `
      WITH repeats AS (
        SELECT entity_id, organ, COUNT(*) AS cnt, SUM(amount) AS total
        FROM contracts
        WHERE superseded IS NOT TRUE AND num_bidders = 1 AND organ IS NOT NULL AND entity_id IS NOT NULL
        GROUP BY entity_id, organ
        HAVING COUNT(*) >= 3
      )
      INSERT INTO entity_connections (entity_id, related_entity_id, connection_type, detail, strength)
      SELECT r.entity_id, r.entity_id, 'sole_source_repeat',
        r.organ || ' (' || r.cnt || 'x, ' || ROUND(r.total::DECIMAL, 0) || ' EUR)',
        LEAST(r.cnt * 10, 100)
      FROM repeats r
      WHERE NOT EXISTS (
        SELECT 1 FROM entity_connections ec
        WHERE ec.entity_id = r.entity_id AND ec.connection_type = 'sole_source_repeat' AND ec.detail LIKE r.organ || '%'
      )
      LIMIT 50000;
    `);
  }

  runSQL("Sole-source repeat connections",
    "SELECT COUNT(*) FROM entity_connections WHERE connection_type = 'sole_source_repeat'");

  console.log("\n=== Network Analysis Complete ===");
}

main().catch(console.error);
