/**
 * Fast entity stats aggregation.
 *
 * Instead of querying grants per-entity (375K queries), this script:
 * 1. Fetches ALL grants in batches (620K records)
 * 2. Aggregates in-memory by entity_slug
 * 3. Batch-updates entities and yearly stats
 *
 * Usage: npx tsx scripts/aggregate-stats.ts
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

interface GrantRow {
  id: string;
  entity_slug: string;
  entity_id: string;
  amount: number;
  grant_year: number | null;
  department: string;
  purpose: string | null;
}

interface EntityAgg {
  entity_id: string;
  slug: string;
  total_amount: number;
  total_grants: number;
  first_grant_year: number | null;
  last_grant_year: number | null;
  years: Map<number, { amount: number; count: number; depts: Set<string>; purposes: Set<string> }>;
}

async function main() {
  console.log("=== Fast Entity Stats Aggregation ===\n");

  // Step 1: Build slug → entity_id mapping
  console.log("Step 1: Loading entity ID mapping...");
  const slugToId = new Map<string, string>();
  let lastEntityId = "00000000-0000-0000-0000-000000000000";
  while (true) {
    const { data } = await supabase
      .from("entities")
      .select("id, slug")
      .order("id", { ascending: true })
      .gt("id", lastEntityId)
      .limit(1000);
    if (!data || data.length === 0) break;
    for (const e of data) slugToId.set(e.slug, e.id);
    lastEntityId = data[data.length - 1].id;
  }
  console.log(`  Loaded ${slugToId.size.toLocaleString()} entities\n`);

  // Step 2: Stream all grants and aggregate in memory
  console.log("Step 2: Loading and aggregating all grants...");
  const entityAggs = new Map<string, EntityAgg>();
  let grantCount = 0;
  let lastGrantId = "00000000-0000-0000-0000-000000000000";
  const BATCH = 1000;

  while (true) {
    const { data: grants, error } = await supabase
      .from("grants")
      .select("id, entity_slug, entity_id, amount, grant_year, department, purpose")
      .or("superseded.is.null,superseded.eq.false")
      .order("id", { ascending: true })
      .gt("id", lastGrantId)
      .limit(BATCH);

    if (error) {
      console.error("  Grant fetch error:", error.message);
      break;
    }
    if (!grants || grants.length === 0) break;

    lastGrantId = (grants as GrantRow[])[grants.length - 1].id;

    for (const g of grants as GrantRow[]) {
      const slug = g.entity_slug;
      if (!slug) continue;

      let agg = entityAggs.get(slug);
      if (!agg) {
        agg = {
          entity_id: g.entity_id || slugToId.get(slug) || "",
          slug,
          total_amount: 0,
          total_grants: 0,
          first_grant_year: null,
          last_grant_year: null,
          years: new Map(),
        };
        entityAggs.set(slug, agg);
      }

      const amount = Number(g.amount);
      agg.total_amount += amount;
      agg.total_grants++;

      if (g.grant_year !== null) {
        if (agg.first_grant_year === null || g.grant_year < agg.first_grant_year) {
          agg.first_grant_year = g.grant_year;
        }
        if (agg.last_grant_year === null || g.grant_year > agg.last_grant_year) {
          agg.last_grant_year = g.grant_year;
        }

        let yearAgg = agg.years.get(g.grant_year);
        if (!yearAgg) {
          yearAgg = { amount: 0, count: 0, depts: new Set(), purposes: new Set() };
          agg.years.set(g.grant_year, yearAgg);
        }
        yearAgg.amount += amount;
        yearAgg.count++;
        if (g.department) yearAgg.depts.add(g.department);
        if (g.purpose) yearAgg.purposes.add(g.purpose);
      }
    }

    grantCount += grants.length;
    if (grantCount % 50000 === 0) {
      console.log(`  Processed ${grantCount.toLocaleString()} grants...`);
    }
    if (grants.length < BATCH) break;
  }

  console.log(`  Total: ${grantCount.toLocaleString()} grants → ${entityAggs.size.toLocaleString()} entities\n`);

  // Step 3: Batch-update entities
  console.log("Step 3: Updating entity totals...");
  const entities = Array.from(entityAggs.values());
  let updated = 0;

  for (let i = 0; i < entities.length; i += 500) {
    const chunk = entities.slice(i, i + 500);

    // Supabase doesn't support batch UPDATE with different values per row,
    // so we use individual updates but fire them concurrently
    const promises = chunk.map((e) =>
      supabase
        .from("entities")
        .update({
          total_amount: e.total_amount,
          total_grants: e.total_grants,
          first_grant_year: e.first_grant_year,
          last_grant_year: e.last_grant_year,
          updated_at: new Date().toISOString(),
        })
        .eq("slug", e.slug)
    );

    await Promise.all(promises);
    updated += chunk.length;

    if (updated % 10000 === 0) {
      console.log(`  Updated ${updated.toLocaleString()}/${entities.length.toLocaleString()} entities...`);
    }
  }
  console.log(`  Done: ${updated.toLocaleString()} entities updated\n`);

  // Step 4: Batch-upsert yearly stats
  console.log("Step 4: Upserting yearly stats...");
  let yearlyCount = 0;
  const yearlyBatch: any[] = [];

  for (const e of entities) {
    for (const [year, ya] of Array.from(e.years.entries())) {
      yearlyBatch.push({
        entity_id: e.entity_id,
        year,
        total_amount: ya.amount,
        grant_count: ya.count,
        departments: Array.from(ya.depts),
        purposes: Array.from(ya.purposes),
      });

      if (yearlyBatch.length >= 1000) {
        const { error } = await supabase
          .from("entity_yearly_stats")
          .upsert(yearlyBatch, { onConflict: "entity_id,year" });
        if (error) console.error("  Yearly upsert error:", error.message);
        yearlyCount += yearlyBatch.length;
        yearlyBatch.length = 0;

        if (yearlyCount % 50000 === 0) {
          console.log(`  Upserted ${yearlyCount.toLocaleString()} yearly records...`);
        }
      }
    }
  }

  // Flush remaining
  if (yearlyBatch.length > 0) {
    const { error } = await supabase
      .from("entity_yearly_stats")
      .upsert(yearlyBatch, { onConflict: "entity_id,year" });
    if (error) console.error("  Yearly upsert error:", error.message);
    yearlyCount += yearlyBatch.length;
  }

  console.log(`  Done: ${yearlyCount.toLocaleString()} yearly stats upserted\n`);

  // Step 5: Aggregate contract stats via SQL
  console.log("Step 5: Aggregating contract stats...");
  const { execSync } = await import("child_process");
  try {
    execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -c "
        WITH contract_agg AS (
          SELECT entity_slug, SUM(amount) AS total_contract_amount, COUNT(*) AS total_contracts
          FROM contracts WHERE superseded IS NOT TRUE GROUP BY entity_slug
        )
        UPDATE entities e SET
          total_contracts = COALESCE(ca.total_contracts, 0),
          total_contract_amount = COALESCE(ca.total_contract_amount, 0),
          total_public_funds = COALESCE(e.total_amount, 0) + COALESCE(ca.total_contract_amount, 0),
          updated_at = NOW()
        FROM contract_agg ca WHERE e.slug = ca.entity_slug;
      "`,
      { stdio: "pipe" }
    );
    console.log("  Contract totals updated");

    execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -c "
        UPDATE entities SET total_public_funds = COALESCE(total_amount, 0)
        WHERE total_contracts = 0 OR total_contracts IS NULL;
      "`,
      { stdio: "pipe" }
    );
    console.log("  total_public_funds set for entities without contracts");

    // First: INSERT contract-only years (years with contracts but no grants)
    execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -c "
        WITH yearly_contracts AS (
          SELECT entity_slug, contract_year AS year, SUM(amount) AS amount, COUNT(*) AS cnt
          FROM contracts WHERE superseded IS NOT TRUE AND contract_year IS NOT NULL
          GROUP BY entity_slug, contract_year
        )
        INSERT INTO entity_yearly_stats (entity_id, year, total_amount, grant_count, contract_count, contract_amount, departments, purposes)
        SELECT e.id, yc.year, 0, 0, yc.cnt, yc.amount, ARRAY[]::text[], ARRAY[]::text[]
        FROM yearly_contracts yc
        JOIN entities e ON e.slug = yc.entity_slug
        WHERE NOT EXISTS (
          SELECT 1 FROM entity_yearly_stats eys WHERE eys.entity_id = e.id AND eys.year = yc.year
        )
        ON CONFLICT (entity_id, year) DO NOTHING;
      "`,
      { stdio: "pipe" }
    );
    console.log("  Contract-only yearly rows inserted");

    // Then: UPDATE existing rows with contract data
    execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -c "
        WITH yearly_contracts AS (
          SELECT entity_slug, contract_year AS year, SUM(amount) AS amount, COUNT(*) AS cnt
          FROM contracts WHERE superseded IS NOT TRUE AND contract_year IS NOT NULL
          GROUP BY entity_slug, contract_year
        )
        UPDATE entity_yearly_stats eys SET
          contract_count = yc.cnt,
          contract_amount = yc.amount
        FROM yearly_contracts yc
        JOIN entities e ON e.slug = yc.entity_slug
        WHERE eys.entity_id = e.id AND eys.year = yc.year;
      "`,
      { stdio: "pipe" }
    );
    console.log("  Yearly contract stats updated");
  } catch (e: any) {
    console.warn("  Contract aggregation skipped (table may not exist yet):", e.stderr?.toString().trim().substring(0, 100) || e.message);
  }

  // Step 6: Populate primary organ and contract type
  console.log("Step 6: Populating primary organ and contract type...");
  try {
    execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -c "UPDATE entities e SET primary_organ = sub.organ FROM (SELECT DISTINCT ON (entity_slug) entity_slug, organ, COUNT(*) AS cnt FROM contracts WHERE superseded IS NOT TRUE AND organ IS NOT NULL GROUP BY entity_slug, organ ORDER BY entity_slug, cnt DESC) sub WHERE e.slug = sub.entity_slug;"`,
      { stdio: "pipe", maxBuffer: 10 * 1024 * 1024 }
    );
    console.log("  Done: primary_organ updated");
  } catch (e: any) {
    console.warn("  Warning: primary_organ update failed:", e.stderr?.toString().trim() || e.message);
  }

  try {
    execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -c "UPDATE entities e SET primary_contract_type = sub.contract_type FROM (SELECT DISTINCT ON (entity_slug) entity_slug, contract_type, COUNT(*) AS cnt FROM contracts WHERE superseded IS NOT TRUE AND contract_type IS NOT NULL GROUP BY entity_slug, contract_type ORDER BY entity_slug, cnt DESC) sub WHERE e.slug = sub.entity_slug;"`,
      { stdio: "pipe", maxBuffer: 10 * 1024 * 1024 }
    );
    console.log("  Done: primary_contract_type updated\n");
  } catch (e: any) {
    console.warn("  Warning: primary_contract_type update failed:", e.stderr?.toString().trim() || e.message);
  }

  // Step 7: Refresh materialized views
  console.log("Step 7: Refreshing materialized views...");
  const matviews = [
    "homepage_stats_mv",
    "ranking_filter_options_mv",
    "yearly_category_mv",
    "entity_year_range_mv",
    "entity_dept_funding_mv",
  ];
  for (const mv of matviews) {
    try {
      execSync(
        `docker exec supabase_db_Menjometre psql -U postgres -c "REFRESH MATERIALIZED VIEW CONCURRENTLY ${mv};"`,
        { stdio: "pipe" }
      );
      console.log(`  Done: ${mv} refreshed`);
    } catch (e: any) {
      console.warn(`  Warning: Could not refresh ${mv}:`, e.stderr?.toString().trim() || e.message);
    }
  }
  console.log("");

  console.log("=== Aggregation Complete ===");
}

main().catch(console.error);
