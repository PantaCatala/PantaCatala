/**
 * Fetch CatSalut surgical waiting list data (monthly XML files).
 * Extracts the aggregate Catalunya average waiting days per month.
 *
 * Source: https://catsalut.gencat.cat/ca/coneix-catsalut/acces-sistema-salut/llistes-espera/
 * Format: Excel SpreadsheetML (XML), one file per month
 * Range: July 2018 — present
 *
 * Output: src/lib/waiting-list-data.ts
 *
 * Usage: npx tsx scripts/fetch-waiting-lists.ts [--dry-run]
 */

import { writeFileSync } from "fs";

const OUTPUT_FILE = "src/lib/waiting-list-data.ts";
const BASE_URL = "https://catsalut.gencat.cat/web/.content/xml/llistes-espera";

interface MonthData {
  year: number;
  month: number;
  waitingDays: number;       // average waiting days (all Catalunya)
  patientsOnList: number;    // total patients on waiting list
  interventionsDone: number; // interventions performed that month
}

/** Parse Excel SpreadsheetML to extract rows */
function parseExcelXml(xml: string): string[][] {
  const rows: string[][] = [];
  // Match <Row> elements
  const rowMatches = xml.matchAll(/<Row[^>]*>([\s\S]*?)<\/Row>/g);
  for (const rowMatch of rowMatches) {
    const cells: string[] = [];
    const cellMatches = rowMatch[1].matchAll(/<Cell[^>]*>\s*<Data[^>]*>([\s\S]*?)<\/Data>/g);
    for (const cellMatch of cellMatches) {
      cells.push(cellMatch[1].trim());
    }
    if (cells.length > 0) rows.push(cells);
  }
  return rows;
}

/** Extract the Catalunya total from parsed rows */
function extractTotal(rows: string[][], year: number, month: number): MonthData | null {
  // Look for the grand total row — typically the last row with "Total" in the surgical group column
  // The total for all Catalunya is where:
  // - Column B (Grup) contains "Total referencia" or "Total" at the end
  // - Or it's the last row with numeric data

  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.length < 9) continue;

    // Look for "Total" in the group column (index 1) or "Total referencia"
    const group = (row[1] ?? "").toLowerCase();
    if (!group.includes("total")) continue;

    // Check if this is the grand total (region should also be "Total" or empty for the grand total)
    const region = (row[3] ?? "").toLowerCase();
    const center = (row[4] ?? "").toLowerCase();

    if ((region.includes("total") || region === "") && (center.includes("total") || center === "")) {
      const patientsOnList = parseInt(row[5]?.replace(/\./g, "").replace(/,/g, "") ?? "0", 10);
      const waitingDays = parseFloat(row[8]?.replace(",", ".") ?? "0");
      const interventionsDone = parseInt(row[9]?.replace(/\./g, "").replace(/,/g, "") ?? "0", 10);

      if (waitingDays > 0) {
        return { year, month, waitingDays: Math.round(waitingDays), patientsOnList, interventionsDone };
      }
    }
  }

  // Fallback: try looking for the very last row with numeric waiting days
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.length < 9) continue;
    const waitingDays = parseFloat(row[8]?.replace(",", ".") ?? "0");
    if (waitingDays > 30 && waitingDays < 500) {
      const patientsOnList = parseInt(row[5]?.replace(/\./g, "").replace(/,/g, "") ?? "0", 10);
      const interventionsDone = parseInt(row[9]?.replace(/\./g, "").replace(/,/g, "") ?? "0", 10);
      return { year, month, waitingDays: Math.round(waitingDays), patientsOnList, interventionsDone };
    }
  }

  return null;
}

async function fetchMonth(year: number, month: number): Promise<MonthData | null> {
  const mm = String(month).padStart(2, "0");
  const url = `${BASE_URL}/quirurgiques-${year}-${mm}.xml`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) {
      if (res.status === 404) return null;
      console.warn(`  ${year}-${mm}: HTTP ${res.status}`);
      return null;
    }
    const xml = await res.text();
    const rows = parseExcelXml(xml);
    if (rows.length < 5) {
      console.warn(`  ${year}-${mm}: Too few rows (${rows.length})`);
      return null;
    }
    const data = extractTotal(rows, year, month);
    if (data) {
      console.log(`  ${year}-${mm}: ${data.waitingDays} dies · ${data.patientsOnList.toLocaleString()} pacients`);
    } else {
      console.warn(`  ${year}-${mm}: Could not extract total from ${rows.length} rows`);
    }
    return data;
  } catch (err: any) {
    console.warn(`  ${year}-${mm}: ${err.message}`);
    return null;
  }
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log("=== CatSalut Waiting List Fetcher ===\n");

  const results: MonthData[] = [];
  const startYear = 2018, startMonth = 7;
  const now = new Date();
  const endYear = now.getFullYear(), endMonth = now.getMonth() + 1;

  for (let y = startYear; y <= endYear; y++) {
    const mStart = y === startYear ? startMonth : 1;
    const mEnd = y === endYear ? endMonth : 12;
    for (let m = mStart; m <= mEnd; m++) {
      const data = await fetchMonth(y, m);
      if (data) results.push(data);
      // Be polite to the server
      await new Promise(r => setTimeout(r, 200));
    }
  }

  console.log(`\nFetched ${results.length} months of data`);

  // Generate yearly averages for the efficiency calculation
  const yearlyAvg = new Map<number, { totalDays: number; count: number; totalPatients: number }>();
  for (const r of results) {
    if (!yearlyAvg.has(r.year)) yearlyAvg.set(r.year, { totalDays: 0, count: 0, totalPatients: 0 });
    const a = yearlyAvg.get(r.year)!;
    a.totalDays += r.waitingDays;
    a.count++;
    a.totalPatients += r.patientsOnList;
  }

  console.log("\nYearly averages:");
  const yearlyData: { year: number; avgWaitingDays: number; avgPatients: number }[] = [];
  for (const [year, agg] of [...yearlyAvg.entries()].sort(([a], [b]) => a - b)) {
    const avgDays = Math.round(agg.totalDays / agg.count);
    const avgPatients = Math.round(agg.totalPatients / agg.count);
    console.log(`  ${year}: ${avgDays} dies (${agg.count} mesos) · ${avgPatients.toLocaleString()} pacients mitjà`);
    yearlyData.push({ year, avgWaitingDays: avgDays, avgPatients });
  }

  // Generate TypeScript
  const lines = yearlyData.map(d =>
    `  { year: ${d.year}, avgWaitingDays: ${d.avgWaitingDays}, avgPatients: ${d.avgPatients} },`
  );

  const ts = `/**
 * CatSalut surgical waiting list data — yearly averages.
 * Source: CatSalut monthly XML files (quirurgiques-YYYY-MM.xml)
 * URL: https://catsalut.gencat.cat/ca/coneix-catsalut/acces-sistema-salut/llistes-espera/
 * Generated: ${new Date().toISOString().split("T")[0]}
 * Months fetched: ${results.length}
 *
 * DO NOT EDIT MANUALLY — regenerate with: npx tsx scripts/fetch-waiting-lists.ts
 */

export interface WaitingListYear {
  year: number;
  avgWaitingDays: number;  // Average waiting days for surgical interventions (yearly average of monthly data)
  avgPatients: number;     // Average patients on waiting list (yearly average)
}

export const WAITING_LIST_DATA: WaitingListYear[] = [
${lines.join("\n")}
];
`;

  if (isDryRun) {
    console.log("\n--- DRY RUN ---\n");
    console.log(ts);
  } else {
    writeFileSync(OUTPUT_FILE, ts, "utf-8");
    console.log(`\n✓ Written ${OUTPUT_FILE}`);
  }
}

main().catch(err => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
