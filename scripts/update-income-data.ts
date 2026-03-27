/**
 * Fetches budget income execution data from SODA API dataset 42am-vra2
 * and writes a static TypeScript data file for the /pressupostos page.
 *
 * API: https://analisi.transparenciacatalunya.cat/resource/42am-vra2.json
 * Data: ~180K records total, aggregated to ~130 rows (year x chapter)
 *
 * Usage: npx tsx scripts/update-income-data.ts [--dry-run]
 */

const SODA_BASE = "https://analisi.transparenciacatalunya.cat/resource/42am-vra2.json";
const OUTPUT_FILE = "src/lib/budget-income-data.ts";

const INCOME_GROUP_MAP: Record<string, "impostos" | "estat" | "deute" | "altres"> = {
  "1": "impostos", "2": "impostos", "3": "impostos",
  "4": "estat", "7": "estat",
  "8": "deute", "9": "deute",
  "0": "altres", "5": "altres", "6": "altres",
};

interface SodaRow {
  exercici: string;
  cap_tol_codi: string;
  cap_tol?: string;
  total_collected: string;
  total_forecast: string;
  total_rights: string;
}

async function fetchIncomeData(): Promise<SodaRow[]> {
  const query = new URLSearchParams({
    "$select": "exercici, cap_tol_codi, cap_tol, sum(recaptaci_neta) as total_collected, sum(previsions_finals) as total_forecast, sum(drets_reconeguts_nets) as total_rights",
    "$where": "mes='12 Desembre'",
    "$group": "exercici, cap_tol_codi, cap_tol",
    "$order": "exercici, cap_tol_codi",
    "$limit": "5000",
  });

  const url = `${SODA_BASE}?${query}`;
  console.log(`Fetching: ${url.substring(0, 120)}...`);

  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA API error: ${res.status} ${res.statusText}`);

  const data = await res.json() as SodaRow[];
  console.log(`Got ${data.length} rows from SODA API`);

  if (data.length < 50) {
    throw new Error(`Expected 50+ rows, got ${data.length}. SODA filter may be broken.`);
  }

  return data;
}

function normalizeChapterName(raw: string | undefined, code: string): string {
  if (!raw || raw.trim() === "") {
    const defaults: Record<string, string> = {
      "0": "Sense classificar",
      "1": "Impostos directes",
      "2": "Impostos indirectes",
      "3": "Taxes, venda de béns i serveis i altres ingressos",
      "4": "Transferències corrents",
      "5": "Ingressos patrimonials",
      "6": "Alienació d'inversions reals",
      "7": "Transferències de capital",
      "8": "Variació d'actius financers",
      "9": "Variació de passius financers",
    };
    return defaults[code] ?? `Capítol ${code}`;
  }
  // Normalize: title case, trim
  const s = raw.trim();
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

function generateTypeScript(rows: SodaRow[]): string {
  // Aggregate: multiple rows can have same (year, chapter_code) due to name variants
  const agg = new Map<string, { fiscal_year: number; chapter_code: string; chapter_name: string; income_group: "impostos" | "estat" | "deute" | "altres"; total_collected: number; total_forecast: number }>();

  for (const row of rows) {
    const year = parseInt(row.exercici, 10);
    const code = (row.cap_tol_codi ?? "0").trim();
    const key = `${year}-${code}`;

    const existing = agg.get(key);
    const collected = parseFloat(row.total_collected || "0");
    const forecast = parseFloat(row.total_forecast || "0");

    if (existing) {
      existing.total_collected += collected;
      existing.total_forecast += forecast;
    } else {
      agg.set(key, {
        fiscal_year: year,
        chapter_code: code,
        chapter_name: normalizeChapterName(row.cap_tol, code),
        income_group: INCOME_GROUP_MAP[code] ?? "altres",
        total_collected: collected,
        total_forecast: forecast,
      });
    }
  }

  const sorted = [...agg.values()].sort((a, b) =>
    a.fiscal_year !== b.fiscal_year ? a.fiscal_year - b.fiscal_year : a.chapter_code.localeCompare(b.chapter_code)
  );

  const lines = sorted.map(r => {
    const collected = Math.round(r.total_collected * 100) / 100;
    const forecast = Math.round(r.total_forecast * 100) / 100;
    return `  { fiscal_year: ${r.fiscal_year}, chapter_code: "${r.chapter_code}", chapter_name: "${r.chapter_name.replace(/"/g, '\\"')}", income_group: "${r.income_group}", total_collected: ${collected}, total_forecast: ${forecast} },`;
  });

  // Stats summary
  const years = [...new Set(sorted.map(r => r.fiscal_year))].sort();
  const totalCollected = sorted.reduce((s, r) => s + r.total_collected, 0);

  return `/**
 * Budget income execution data from Generalitat de Catalunya.
 * Source: SODA API dataset 42am-vra2 (Execució mensual del pressupost - Ingressos)
 * Filter: December close (tancament desembre)
 * Generated: ${new Date().toISOString().split("T")[0]}
 * Years: ${years[0]}-${years[years.length - 1]} (${years.length} years)
 * Rows: ${sorted.length}
 * Total collected: ${(totalCollected / 1e9).toFixed(1)}B EUR
 *
 * DO NOT EDIT MANUALLY — regenerate with: npx tsx scripts/update-income-data.ts
 */

export interface IncomeRow {
  fiscal_year: number;
  chapter_code: string;
  chapter_name: string;
  income_group: "impostos" | "estat" | "deute" | "altres";
  total_collected: number;
  total_forecast: number;
}

export const INCOME_DATA: IncomeRow[] = [
${lines.join("\n")}
];
`;
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run");

  const rows = await fetchIncomeData();
  const ts = generateTypeScript(rows);

  if (isDryRun) {
    console.log("\n--- DRY RUN (would write to", OUTPUT_FILE, ") ---\n");
    console.log(ts.substring(0, 2000));
    console.log(`\n... (${ts.length} chars total)`);
  } else {
    const { writeFileSync } = await import("fs");
    writeFileSync(OUTPUT_FILE, ts, "utf-8");
    console.log(`\nWritten ${OUTPUT_FILE} (${ts.length} chars, ${ts.split("\n").length} lines)`);
  }
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
