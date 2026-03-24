import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function main() {
  const { count: totalEntities } = await supabase.from("entities").select("*", { count: "exact", head: true });
  const { count: scoredEntities } = await supabase.from("entities").select("*", { count: "exact", head: true }).gt("menjometre_score", 0);
  const { count: totalGrants } = await supabase.from("grants").select("*", { count: "exact", head: true });
  const { count: mrrGrants } = await supabase.from("grants").select("*", { count: "exact", head: true }).eq("source_dataset", "mrr_concessions");
  const { count: bdnsGrants } = await supabase.from("grants").select("*", { count: "exact", head: true }).eq("source_dataset", "bdns_concesiones");
  const { count: withCif } = await supabase.from("entities").select("*", { count: "exact", head: true }).not("cif", "is", null);
  const { count: yearlyStats } = await supabase.from("entity_yearly_stats").select("*", { count: "exact", head: true });
  const { count: totalBudgetTransfers } = await supabase.from("budget_transfers").select("*", { count: "exact", head: true });
  const { count: matchedBudgetTransfers } = await supabase.from("budget_transfers").select("*", { count: "exact", head: true }).not("entity_id", "is", null);
  const { count: totalContracts } = await supabase.from("contracts").select("*", { count: "exact", head: true });

  const { data: top10 } = await supabase
    .from("entities")
    .select("name, cif, menjometre_score, score_volume, score_concentration, score_recurrence, score_dominance, total_amount, total_grants")
    .order("menjometre_score", { ascending: false })
    .limit(10);

  console.log("=== DATABASE STATS ===");
  console.log("Total entities:", totalEntities?.toLocaleString());
  console.log("Scored entities (score > 0):", scoredEntities?.toLocaleString());
  console.log("Total grants:", totalGrants?.toLocaleString());
  console.log("  MRR grants:", mrrGrants?.toLocaleString());
  console.log("  BDNS grants:", bdnsGrants?.toLocaleString());
  console.log("Entities with CIF:", withCif?.toLocaleString());
  console.log("Yearly stats:", yearlyStats?.toLocaleString());
  console.log("Contracts:", totalContracts?.toLocaleString());
  console.log(`Budget transfers: ${totalBudgetTransfers?.toLocaleString()} total, ${matchedBudgetTransfers?.toLocaleString()} matched (${totalBudgetTransfers ? ((matchedBudgetTransfers! / totalBudgetTransfers) * 100).toFixed(1) : 0}%)`);

  console.log("\n=== TOP 10 BY MENJOMETRE SCORE ===");
  for (const e of top10 || []) {
    const amt = Number(e.total_amount).toLocaleString("es-ES", { maximumFractionDigits: 0 });
    console.log(`  ${Number(e.menjometre_score).toFixed(1)} | ${e.name} | ${amt} EUR | ${e.total_grants} grants | V:${Number(e.score_volume).toFixed(0)} C:${Number(e.score_concentration).toFixed(0)} R:${Number(e.score_recurrence).toFixed(0)} D:${Number(e.score_dominance).toFixed(0)}`);
  }
}

main();
