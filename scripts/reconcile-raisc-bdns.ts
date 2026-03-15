/**
 * Reconcile RAISC vs BDNS grants.
 *
 * RAISC is the primary source. Mark overlapping BDNS grants as `superseded = TRUE`
 * where a matching RAISC record exists with the same bdns_code + entity_slug.
 *
 * MRR records are left untouched (different granularity, provides municipality data).
 *
 * Usage: npx tsx scripts/reconcile-raisc-bdns.ts [--dry-run]
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log("=== RAISC–BDNS Reconciliation ===");
  console.log(`Mode: ${isDryRun ? "dry-run" : "live"}\n`);

  // Step 1: Get distinct bdns_code values from RAISC grants
  console.log("Step 1: Loading RAISC bdns_code + entity_slug pairs...");

  const raiscKeys = new Set<string>();
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data, error } = await supabase
      .from("grants")
      .select("id, bdns_code, entity_id, entity_slug")
      .eq("source_dataset", "raisc_concessions")
      .not("bdns_code", "is", null)
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) {
      console.error("  Error loading RAISC grants:", error.message);
      break;
    }
    if (!data || data.length === 0) break;

    for (const row of data) {
      if (row.bdns_code) {
        raiscKeys.add(`${row.bdns_code}|${row.entity_id || row.entity_slug}`);
      }
    }

    lastId = data[data.length - 1].id;

    if (raiscKeys.size % 100000 === 0) {
      console.log(`  Loaded ${raiscKeys.size.toLocaleString()} unique RAISC keys...`);
    }
  }

  console.log(`  Total unique RAISC (bdns_code|entity_id) keys: ${raiscKeys.size.toLocaleString()}\n`);

  // Step 2: Find matching BDNS grants and mark as superseded
  console.log("Step 2: Scanning BDNS grants for overlaps...");

  let bdnsScanned = 0;
  let supersededCount = 0;
  let orphanedCount = 0;
  lastId = "00000000-0000-0000-0000-000000000000";

  const supersededIds: string[] = [];

  while (true) {
    const { data, error } = await supabase
      .from("grants")
      .select("id, bdns_code, entity_id, entity_slug")
      .eq("source_dataset", "bdns_concesiones")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) {
      console.error("  Error loading BDNS grants:", error.message);
      break;
    }
    if (!data || data.length === 0) break;

    lastId = data[data.length - 1].id;
    bdnsScanned += data.length;

    for (const row of data) {
      if (row.bdns_code) {
        const key = `${row.bdns_code}|${row.entity_id || row.entity_slug}`;
        if (raiscKeys.has(key)) {
          supersededIds.push(row.id);
          supersededCount++;
        } else {
          orphanedCount++;
        }
      } else {
        orphanedCount++;
      }
    }

    // Batch update superseded flag
    if (supersededIds.length >= 500) {
      if (!isDryRun) {
        const batch = supersededIds.splice(0, 500);
        const { error: updateErr } = await supabase
          .from("grants")
          .update({ superseded: true })
          .in("id", batch);
        if (updateErr) {
          console.error("  Error updating superseded:", updateErr.message);
        }
      } else {
        supersededIds.length = 0;
      }
    }

    if (bdnsScanned % 50000 === 0) {
      console.log(
        `  Scanned ${bdnsScanned.toLocaleString()} BDNS | superseded: ${supersededCount.toLocaleString()} | orphaned: ${orphanedCount.toLocaleString()}`
      );
    }
  }

  // Flush remaining
  if (supersededIds.length > 0 && !isDryRun) {
    const { error: updateErr } = await supabase
      .from("grants")
      .update({ superseded: true })
      .in("id", supersededIds);
    if (updateErr) {
      console.error("  Error updating superseded:", updateErr.message);
    }
  }

  console.log(`\n=== Reconciliation Summary ===`);
  console.log(`BDNS grants scanned: ${bdnsScanned.toLocaleString()}`);
  console.log(`Superseded (matched by RAISC): ${supersededCount.toLocaleString()}`);
  console.log(`Orphaned (BDNS-only, kept): ${orphanedCount.toLocaleString()}`);
  if (isDryRun) {
    console.log("\nDRY RUN — no changes written to DB.");
  } else {
    console.log("\nDone. Superseded BDNS records marked.");
    console.log("Run 'npx tsx scripts/aggregate-stats.ts' to re-aggregate with superseded filter.");
  }
}

main().catch(console.error);
