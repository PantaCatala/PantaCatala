/**
 * Fetch CCMA (TV3) metrics from official sources:
 * 1. Budget: SODA API ajns-4mi7 (transfers to "Corporació Catalana de Mitjans Audiovisuals")
 * 2. Audience: Idescat (manual — no public API for audience share)
 *
 * Usage: npx tsx scripts/fetch-ccma-metrics.ts [--dry-run]
 */

const SODA_URL = "https://analisi.transparenciacatalunya.cat/resource/ajns-4mi7.json";
const OUTPUT_FILE = "src/lib/ccma-metrics.ts";

// Idescat audience data — must be updated manually from:
// https://www.idescat.cat/indicadors/?id=aec&n=15752
// Source: Kantar Media via Idescat
const IDESCAT_SHARE: Record<number, number> = {
  2014: 12.6,
  2015: 12.5,
  2016: 11.4,
  2017: 11.8,
  2018: 14.0,
  2019: 14.6,
  2020: 14.6,
  2021: 14.0,
  2022: 14.1,
  2023: 13.9,
  2024: 13.7,
  // Add new years here from Idescat when published
};

async function fetchBudgetData(): Promise<Map<number, number>> {
  const query = [
    "$select=exercici,SUM(obligacions_reconegudes) as total",
    "$where=entitat_codi='1000' AND mes='12 Desembre' AND lower(aplicaci) like '%corporaci%catalana%'",
    "$group=exercici",
    "$order=exercici",
    "$limit=50",
  ].join("&");

  const url = `${SODA_URL}?${query}`;
  console.log(`Fetching CCMA budget from SODA API...`);
  console.log(`  URL: ${url}\n`);

  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA API error: ${res.status} ${await res.text()}`);
  const rows = await res.json() as { exercici: string; total: string }[];

  const result = new Map<number, number>();
  for (const r of rows) {
    const year = parseInt(r.exercici, 10);
    const total = Math.round(parseFloat(r.total));
    result.set(year, total);
    console.log(`  ${year}: ${(total / 1e6).toFixed(1)} M€`);
  }
  return result;
}

function main() {
  const isDryRun = process.argv.includes("--dry-run");

  fetchBudgetData().then(budgetByYear => {
    console.log(`\nAudience share (Idescat, manual):`);
    for (const [year, share] of Object.entries(IDESCAT_SHARE).sort()) {
      console.log(`  ${year}: ${share}%`);
    }

    // Merge: only include years where we have BOTH budget and share
    const years = [...budgetByYear.keys()].filter(y => IDESCAT_SHARE[y] != null).sort();
    console.log(`\nMerged ${years.length} years with both budget + audience data`);

    // Check for years with budget but no share
    const missingShare = [...budgetByYear.keys()].filter(y => IDESCAT_SHARE[y] == null);
    if (missingShare.length > 0) {
      console.warn(`\n⚠ Years with budget but NO audience share: ${missingShare.join(", ")}`);
      console.warn(`  → Update IDESCAT_SHARE in this script when Idescat publishes new data`);
    }

    const lines = years.map(y => {
      const share = IDESCAT_SHARE[y];
      const budget = budgetByYear.get(y)!;
      return `  { year: ${y}, share_tv3: ${share}, pressupost_nominal: ${budget.toLocaleString("en-US").replace(/,/g, "_")} },`;
    });

    const ts = `/**
 * CCMA (TV3 + Catalunya Ràdio) — dades verificades de fonts oficials.
 * Share audiència: Idescat (indicadors/?id=aec&n=15752), font original Kantar Media
 * Pressupost: SODA API ajns-4mi7, transferències a "Corporació Catalana de Mitjans Audiovisuals"
 *   Query: aplicaci LIKE '%corporaci%catalana%', entitat_codi='1000', mes='12 Desembre'
 *
 * Generat: ${new Date().toISOString().split("T")[0]}
 * DO NOT EDIT MANUALLY — regenerar amb: npx tsx scripts/fetch-ccma-metrics.ts
 */

export interface CcmaYearData {
  year: number;
  share_tv3: number;          // % share audiència TV3 Catalunya (Idescat/Kantar Media)
  pressupost_nominal: number; // EUR, transferència Generalitat (SODA ajns-4mi7)
}

export const CCMA_METRICS: CcmaYearData[] = [
${lines.join("\n")}
];
`;

    if (isDryRun) {
      console.log("\n--- DRY RUN ---\n");
      console.log(ts);
    } else {
      const { writeFileSync } = require("fs");
      writeFileSync(OUTPUT_FILE, ts, "utf-8");
      console.log(`\n✓ Written ${OUTPUT_FILE}`);
    }
  }).catch(err => {
    console.error("Error:", err.message);
    process.exit(1);
  });
}

main();
