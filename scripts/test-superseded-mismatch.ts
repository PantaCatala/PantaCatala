import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const slug = process.argv.find((a) => a.startsWith("--slug="))?.split("=")[1] ?? "SCP-GERMANS-SOLE";

async function main() {
  console.log(`\n=== SUPERSEDED MISMATCH TEST: ${slug} ===\n`);

  // 1. Fetch entity
  const { data: entity, error: entityErr } = await supabase
    .from("entities")
    .select("*")
    .eq("slug", slug)
    .single();

  if (entityErr || !entity) {
    console.log(`SKIP: Entity "${slug}" not found`);
    process.exit(0);
  }

  console.log(`Entity: ${entity.name} (CIF: ${entity.cif ?? "n/a"})`);
  console.log(`  Stored total_amount: ${Number(entity.total_amount).toLocaleString("es-ES")} EUR`);
  console.log(`  Stored total_grants: ${entity.total_grants}`);

  // 2. Fetch ALL grants (including superseded) using cursor pagination
  let allGrants: { amount: number; department: string; superseded: boolean | null }[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";
  while (true) {
    const { data } = await supabase
      .from("grants")
      .select("id, amount, department, superseded")
      .eq("entity_id", entity.id)
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);
    if (!data || data.length === 0) break;
    allGrants.push(...data);
    lastId = data[data.length - 1].id;
  }

  // 3. Split by superseded status
  const activeGrants = allGrants.filter((g) => !g.superseded);
  const supersededGrants = allGrants.filter((g) => g.superseded);

  const activeTotal = activeGrants.reduce((s, g) => s + Number(g.amount), 0);
  const allTotal = allGrants.reduce((s, g) => s + Number(g.amount), 0);

  console.log(`\n  All grants: ${allGrants.length} (${allTotal.toLocaleString("es-ES")} EUR)`);
  console.log(`  Active grants: ${activeGrants.length} (${activeTotal.toLocaleString("es-ES")} EUR)`);
  console.log(`  Superseded grants: ${supersededGrants.length}`);

  // 4. Assertions
  let passed = 0;
  let failed = 0;

  // Test 1: total_amount matches active grants sum
  const amountDiff = Math.abs(Number(entity.total_amount) - activeTotal);
  const amountMatch = amountDiff < 0.01;
  if (amountMatch) {
    console.log(`\n  PASS: total_amount matches active grants sum`);
    passed++;
  } else {
    console.log(`\n  FAIL: total_amount mismatch — entity=${Number(entity.total_amount).toLocaleString("es-ES")}, active sum=${activeTotal.toLocaleString("es-ES")} (diff=${amountDiff.toLocaleString("es-ES")})`);
    failed++;
  }

  // Test 2: total_grants matches active grants count
  const countMatch = entity.total_grants === activeGrants.length;
  if (countMatch) {
    console.log(`  PASS: total_grants matches active grants count`);
    passed++;
  } else {
    console.log(`  FAIL: total_grants mismatch — entity=${entity.total_grants}, active count=${activeGrants.length}`);
    failed++;
  }

  // Test 3: department percentages all <= 100%
  const deptMap = new Map<string, number>();
  for (const g of activeGrants) {
    deptMap.set(g.department, (deptMap.get(g.department) || 0) + Number(g.amount));
  }
  let maxPct = 0;
  let maxDept = "";
  for (const [dept, amount] of deptMap) {
    const pct = (amount / Number(entity.total_amount)) * 100;
    if (pct > maxPct) {
      maxPct = pct;
      maxDept = dept;
    }
  }
  if (maxPct <= 100.01) {
    console.log(`  PASS: all department percentages <= 100% (max: ${maxPct.toFixed(1)}% — ${maxDept})`);
    passed++;
  } else {
    console.log(`  FAIL: department percentage > 100% — ${maxDept}: ${maxPct.toFixed(1)}%`);
    failed++;
  }

  // Summary
  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main();
