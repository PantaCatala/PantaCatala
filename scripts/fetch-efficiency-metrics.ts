/**
 * Fetches department-level efficiency metrics from SODA APIs
 * and writes a static TypeScript data file.
 *
 * Datasets:
 * - Salut assegurats: ftq4-h9vk
 * - Interior delictes: qnyt-emjc
 * - Drets Socials atesos: fvnd-jbxf
 * - CCMA: manual (src/lib/ccma-metrics.ts)
 *
 * Usage: npx tsx scripts/fetch-efficiency-metrics.ts [--dry-run]
 */

const SODA = "https://analisi.transparenciacatalunya.cat/resource";
const OUTPUT_FILE = "src/lib/efficiency-data.ts";

interface MetricRow {
  department: string;
  year: number;
  metric_name: string;
  metric_value: number;
  direction: "up_good" | "down_good";
  source_dataset: string;
}

// ── Fetch functions ───────────────────────────────────────────────────

async function fetchSalutAssegurats(): Promise<MetricRow[]> {
  console.log("Fetching Salut assegurats (ftq4-h9vk)...");
  const url = `${SODA}/ftq4-h9vk.json?$select=any,sum(poblacio_oficial) as total&$group=any&$order=any&$limit=50`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA error: ${res.status}`);
  const data = await res.json() as { any: string; total: string }[];
  console.log(`  Got ${data.length} years of assegurats data`);

  return data
    .filter(r => parseInt(r.any) >= 2014)
    .map(r => ({
      department: "Salut",
      year: parseInt(r.any),
      metric_name: "Assegurats CatSalut",
      metric_value: parseFloat(r.total),
      direction: "up_good" as const,
      source_dataset: "ftq4-h9vk",
    }));
}

async function fetchInteriorDelictes(): Promise<MetricRow[]> {
  console.log("Fetching Interior delictes (qnyt-emjc)...");
  const url = `${SODA}/qnyt-emjc.json?$select=any,sum(coneguts) as coneguts,sum(resolts) as resolts,sum(detencions) as detencions&$group=any&$order=any&$limit=50`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA error: ${res.status}`);
  const data = await res.json() as { any: string; coneguts: string; resolts: string; detencions: string }[];
  console.log(`  Got ${data.length} years of crime data`);

  const rows: MetricRow[] = [];
  for (const r of data) {
    const year = parseInt(r.any);
    if (year < 2014 || year > 2025) continue;
    const coneguts = parseFloat(r.coneguts);
    const resolts = parseFloat(r.resolts);

    rows.push({
      department: "Interior",
      year,
      metric_name: "Fets penals resolts",
      metric_value: resolts,
      direction: "up_good",
      source_dataset: "qnyt-emjc",
    });
    rows.push({
      department: "Interior",
      year,
      metric_name: "Taxa resolució (%)",
      metric_value: coneguts > 0 ? Math.round(resolts / coneguts * 10000) / 100 : 0,
      direction: "up_good",
      source_dataset: "qnyt-emjc",
    });
  }
  return rows;
}

async function fetchDretsSocialsAtesos(): Promise<MetricRow[]> {
  console.log("Fetching Drets Socials atesos (fvnd-jbxf)...");
  const url = `${SODA}/fvnd-jbxf.json?$select=any,sum(homes) as homes,sum(dones) as dones&$group=any&$order=any&$limit=50`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA error: ${res.status}`);
  const data = await res.json() as { any: string; homes: string; dones: string }[];
  console.log(`  Got ${data.length} years of social services data`);

  return data
    .filter(r => parseInt(r.any) >= 2014)
    .map(r => ({
      department: "Drets Socials",
      year: parseInt(r.any),
      metric_name: "Persones ateses SSBS",
      metric_value: parseFloat(r.homes || "0") + parseFloat(r.dones || "0"),
      direction: "up_good" as const,
      source_dataset: "fvnd-jbxf",
    }));
}

// ── Generate TypeScript ───────────────────────────────────────────────

function generateTypeScript(rows: MetricRow[]): string {
  const sorted = rows.sort((a, b) => a.department.localeCompare(b.department) || a.year - b.year || a.metric_name.localeCompare(b.metric_name));

  const esc = (s: string) => s.replace(/"/g, '\\"');
  const lines = sorted.map(r =>
    `  { department: "${esc(r.department)}", year: ${r.year}, metric_name: "${esc(r.metric_name)}", metric_value: ${Math.round(r.metric_value * 100) / 100}, direction: "${r.direction}", source_dataset: "${r.source_dataset}" },`
  );

  const depts = [...new Set(sorted.map(r => r.department))];
  const years = [...new Set(sorted.map(r => r.year))].sort();

  return `/**
 * Department efficiency metrics from official open data sources.
 * Generated: ${new Date().toISOString().split("T")[0]}
 * Departments: ${depts.join(", ")}
 * Years: ${years[0]}-${years[years.length - 1]}
 * Rows: ${sorted.length}
 *
 * DO NOT EDIT MANUALLY — regenerate with: npx tsx scripts/fetch-efficiency-metrics.ts
 */

export interface EfficiencyMetric {
  department: string;
  year: number;
  metric_name: string;
  metric_value: number;
  direction: "up_good" | "down_good";
  source_dataset: string;
}

export const EFFICIENCY_METRICS: EfficiencyMetric[] = [
${lines.join("\n")}
];
`;
}

// ── Main ──────────────────────────────────────────────────────────────

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log("=== Efficiency Metrics Fetcher ===\n");

  const [salut, interior, social] = await Promise.all([
    fetchSalutAssegurats(),
    fetchInteriorDelictes(),
    fetchDretsSocialsAtesos(),
  ]);

  const allRows = [...salut, ...interior, ...social];
  console.log(`\nTotal: ${allRows.length} metric rows`);

  const ts = generateTypeScript(allRows);

  if (isDryRun) {
    console.log("\n--- DRY RUN ---\n");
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
