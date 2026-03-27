/**
 * Fetch dependency beneficiaries data from SODA API.
 * Dataset: fp8n-2tg5 — Persones beneficiàries de prestació per grau de dependència
 * Source: analisi.transparenciacatalunya.cat
 *
 * Usage: npx tsx scripts/fetch-dependency-beneficiaries.ts [--dry-run]
 */

import { writeFileSync } from "fs";

const SODA_URL = "https://analisi.transparenciacatalunya.cat/resource/fp8n-2tg5.json";
const OUTPUT_FILE = "src/lib/efficiency-data.ts";

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log("=== Dependency Beneficiaries Fetcher ===\n");

  // Get yearly totals
  const url = `${SODA_URL}?$select=any,SUM(total) as total_beneficiaris&$group=any&$order=any&$limit=20`;
  console.log(`Fetching from SODA API...`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA API error: ${res.status}`);
  const rows = await res.json() as { any: string; total_beneficiaris: string }[];

  console.log("\nYearly totals:");
  for (const r of rows) {
    console.log(`  ${r.any}: ${parseInt(r.total_beneficiaris).toLocaleString()} beneficiaris`);
  }

  // These will be appended to efficiency-data.ts as new metrics
  console.log("\nMetric entries to add to efficiency-data.ts:");
  for (const r of rows) {
    const year = parseInt(r.any);
    const value = parseInt(r.total_beneficiaris);
    console.log(`  { department: "Drets Socials", year: ${year}, metric_name: "Beneficiaris dependència", metric_value: ${value}, direction: "up_good", source_dataset: "fp8n-2tg5" },`);
  }

  if (!isDryRun) {
    console.log("\n⚠ This script prints the entries but does NOT auto-append to efficiency-data.ts.");
    console.log("  Copy the entries above and add them manually, then run calculate-efficiency-scores.ts.");
  }
}

main().catch(err => { console.error("Error:", err.message); process.exit(1); });
