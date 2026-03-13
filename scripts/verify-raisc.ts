/**
 * Post-RAISC import verification script.
 *
 * Checks row counts, dedup integrity, geographic coverage,
 * BDNS superseded counts, and score distribution.
 *
 * Usage: npx tsx scripts/verify-raisc.ts
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function main() {
  console.log("=== RAISC Import Verification ===\n");

  // 1. Row counts by source_dataset
  console.log("1. Grant counts by source_dataset:");
  const { count: totalGrants } = await supabase
    .from("grants")
    .select("*", { count: "exact", head: true });
  const { count: raiscGrants } = await supabase
    .from("grants")
    .select("*", { count: "exact", head: true })
    .eq("source_dataset", "raisc_concessions");
  const { count: bdnsGrants } = await supabase
    .from("grants")
    .select("*", { count: "exact", head: true })
    .eq("source_dataset", "bdns_concesiones");
  const { count: mrrGrants } = await supabase
    .from("grants")
    .select("*", { count: "exact", head: true })
    .eq("source_dataset", "mrr_concessions");

  console.log(`  Total:  ${totalGrants?.toLocaleString()}`);
  console.log(`  RAISC:  ${raiscGrants?.toLocaleString()}`);
  console.log(`  BDNS:   ${bdnsGrants?.toLocaleString()}`);
  console.log(`  MRR:    ${mrrGrants?.toLocaleString()}`);

  // 2. Entity counts
  console.log("\n2. Entity counts:");
  const { count: totalEntities } = await supabase
    .from("entities")
    .select("*", { count: "exact", head: true });
  const { count: scoredEntities } = await supabase
    .from("entities")
    .select("*", { count: "exact", head: true })
    .gt("menjometre_score", 0);
  const { count: withCif } = await supabase
    .from("entities")
    .select("*", { count: "exact", head: true })
    .not("cif", "is", null);

  console.log(`  Total:   ${totalEntities?.toLocaleString()}`);
  console.log(`  Scored:  ${scoredEntities?.toLocaleString()}`);
  console.log(`  With CIF: ${withCif?.toLocaleString()}`);

  // 3. Dedup verification
  console.log("\n3. RAISC dedup verification:");
  const { count: raiscTotal } = await supabase
    .from("grants")
    .select("*", { count: "exact", head: true })
    .not("raisc_clau", "is", null);
  const { count: raiscDistinct } = await supabase
    .from("grants")
    .select("raisc_clau", { count: "exact", head: true })
    .not("raisc_clau", "is", null);

  console.log(`  Grants with raisc_clau: ${raiscTotal?.toLocaleString()}`);
  console.log(`  (UNIQUE constraint enforced by DB index)`);

  // 4. Geographic coverage
  console.log("\n4. Geographic coverage:");
  const { count: withComarca } = await supabase
    .from("entities")
    .select("*", { count: "exact", head: true })
    .not("comarca", "is", null);
  const { count: withComarcaCode } = await supabase
    .from("entities")
    .select("*", { count: "exact", head: true })
    .not("comarca_code", "is", null);

  console.log(`  Entities with comarca:      ${withComarca?.toLocaleString()}`);
  console.log(`  Entities with comarca_code: ${withComarcaCode?.toLocaleString()}`);

  // 5. BDNS superseded count
  console.log("\n5. BDNS superseded records:");
  const { count: superseded } = await supabase
    .from("grants")
    .select("*", { count: "exact", head: true })
    .eq("superseded", true);
  const { count: activeGrants } = await supabase
    .from("grants")
    .select("*", { count: "exact", head: true })
    .or("superseded.is.null,superseded.eq.false");

  console.log(`  Superseded: ${superseded?.toLocaleString()}`);
  console.log(`  Active:     ${activeGrants?.toLocaleString()}`);

  // 6. Top 10 entities by total_amount
  console.log("\n6. Top 10 entities by total_amount:");
  const { data: top10 } = await supabase
    .from("entities")
    .select("name, cif, total_amount, total_grants, menjometre_score")
    .order("total_amount", { ascending: false })
    .limit(10);

  for (const e of top10 || []) {
    const amt = Number(e.total_amount).toLocaleString("es-ES", {
      maximumFractionDigits: 0,
    });
    console.log(
      `  ${amt} EUR | ${e.total_grants} grants | score ${Number(e.menjometre_score).toFixed(1)} | ${e.name} | ${e.cif || "no-cif"}`
    );
  }

  // 7. Score distribution
  console.log("\n7. Score distribution:");
  const buckets = [
    { label: "0 (unscored)", min: 0, max: 0 },
    { label: "1-25 (Normal)", min: 0.01, max: 25 },
    { label: "26-50 (Notable)", min: 25.01, max: 50 },
    { label: "51-75 (Sospitós)", min: 50.01, max: 75 },
    { label: "76-100 (Alerta)", min: 75.01, max: 100 },
  ];

  for (const bucket of buckets) {
    let query = supabase
      .from("entities")
      .select("*", { count: "exact", head: true });

    if (bucket.min === 0 && bucket.max === 0) {
      query = query.eq("menjometre_score", 0);
    } else {
      query = query.gt("menjometre_score", bucket.min).lte("menjometre_score", bucket.max);
    }

    const { count } = await query;
    console.log(`  ${bucket.label}: ${count?.toLocaleString()}`);
  }

  // 8. Beneficiary type distribution
  console.log("\n8. Beneficiary type codes in grants:");
  for (const code of ["JSA", "FSA", "PFA", "GRA"]) {
    const { count } = await supabase
      .from("grants")
      .select("*", { count: "exact", head: true })
      .eq("beneficiary_type_code", code)
      .eq("source_dataset", "raisc_concessions");
    console.log(`  ${code}: ${count?.toLocaleString()}`);
  }

  console.log("\n=== Verification Complete ===");
}

main().catch(console.error);
