/**
 * Fetches full budget execution data from SODA API dataset ajns-4mi7
 * and writes a static TypeScript data file for the /pressupostos Sankey page.
 *
 * API: https://analisi.transparenciacatalunya.cat/resource/ajns-4mi7.json
 * Data: Generalitat entity (code 1000), December close, all chapters
 * Output: src/lib/budget-sankey-data.ts
 *
 * Usage: npx tsx scripts/update-budget-sankey-data.ts [--dry-run]
 */

const SODA_BASE = "https://analisi.transparenciacatalunya.cat/resource/ajns-4mi7.json";
const OUTPUT_FILE = "src/lib/budget-sankey-data.ts";

// ── Chapter grouping for Sankey left axis ─────────────────────────────
// Merge ch.6+7 into "Inversions", keep ch.3 separate for interest detail
const CHAPTER_GROUPS: Record<string, string> = {
  "1": "Personal",
  "2": "Béns i serveis",
  "3": "Interessos del deute",
  "4": "Transferències corrents",
  "5": "Fons de contingència",
  "6": "Inversions",
  "7": "Inversions",      // merged with ch.6
  "8": "Actius financers",
  "9": "Amortització del deute",
};

// ── Interest label simplification ─────────────────────────────────────
function simplifyInterestLabel(aplicaci: string): string {
  const lower = aplicaci.toLowerCase();
  if (lower.includes("sector públic") && lower.includes("estat")) return "Sector públic Estat (FLA)";
  if (lower.includes("deute públic") && lower.includes("divises")) return "Deute públic (divises)";
  if (lower.includes("deute públic")) return "Deute públic emès (bons)";
  if (lower.includes("entitats de crèdit")) return "Entitats de crèdit (bancs)";
  if (lower.includes("tresoreria") && lower.includes("cash pooling")) return "Cash pooling (tresoreria)";
  if (lower.includes("tresoreria") || lower.includes("curt termini")) return "Tresoreria curt termini";
  if (lower.includes("comissions") || lower.includes("bancàries")) return "Comissions bancàries";
  if (lower.includes("demora") && lower.includes("impostos")) return "Interessos de demora (impostos)";
  if (lower.includes("demora")) return "Interessos de demora";
  if (lower.includes("dins") || lower.includes("generalitat")) return "Dins sector públic Generalitat";
  if (lower.includes("altres")) return "Altres despeses financeres";
  return aplicaci.substring(0, 60);
}

// ── Debt label simplification ─────────────────────────────────────────
function simplifyDebtLabel(concepte: string): string {
  const lower = concepte.toLowerCase();
  if (lower.includes("préstecs") && lower.includes("bestretes") && lower.includes("llarg")) return "Préstecs sector públic Estat (llarg termini)";
  if (lower.includes("entitats de crèdit") && lower.includes("llarg")) return "Préstecs entitats de crèdit (llarg termini)";
  if (lower.includes("cancel·lació") || lower.includes("cancelacio")) return "Cancel·lació deute públic";
  if (lower.includes("curt termini")) return "Préstecs curt termini";
  return concepte.substring(0, 60);
}

// ── SODA row types ────────────────────────────────────────────────────
interface SodaSankeyRow {
  exercici: string;
  cap_tol_codi: string;
  secci: string;
  total: string;
}

interface SodaInterestRow {
  exercici: string;
  aplicaci: string;
  total: string;
}

interface SodaDebtRow {
  exercici: string;
  concepte: string;
  total: string;
}

interface SodaEvolutionRow {
  exercici: string;
  total: string;
}

// ── Fetch functions ───────────────────────────────────────────────────

async function fetchSankeyFlows(): Promise<SodaSankeyRow[]> {
  const query = new URLSearchParams({
    "$select": "exercici, cap_tol_codi, secci, sum(obligacions_reconegudes) as total",
    "$where": "mes='12 Desembre' AND entitat_codi='1000'",
    "$group": "exercici, cap_tol_codi, secci",
    "$order": "exercici, total DESC",
    "$limit": "5000",
  });
  const url = `${SODA_BASE}?${query}`;
  console.log("Fetching Sankey flows...");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA error: ${res.status}`);
  const data = await res.json() as SodaSankeyRow[];
  console.log(`  Got ${data.length} sankey rows`);
  return data;
}

async function fetchInterest(): Promise<SodaInterestRow[]> {
  const query = new URLSearchParams({
    "$select": "exercici, aplicaci, sum(obligacions_reconegudes) as total",
    "$where": "mes='12 Desembre' AND entitat_codi='1000' AND cap_tol_codi='3'",
    "$group": "exercici, aplicaci",
    "$order": "exercici, total DESC",
    "$limit": "2000",
  });
  const url = `${SODA_BASE}?${query}`;
  console.log("Fetching interest breakdown...");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA error: ${res.status}`);
  const data = await res.json() as SodaInterestRow[];
  console.log(`  Got ${data.length} interest rows`);
  return data;
}

async function fetchDebt(): Promise<SodaDebtRow[]> {
  const query = new URLSearchParams({
    "$select": "exercici, concepte, sum(obligacions_reconegudes) as total",
    "$where": "mes='12 Desembre' AND entitat_codi='1000' AND cap_tol_codi='9'",
    "$group": "exercici, concepte",
    "$order": "exercici, total DESC",
    "$limit": "500",
  });
  const url = `${SODA_BASE}?${query}`;
  console.log("Fetching debt amortization...");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA error: ${res.status}`);
  const data = await res.json() as SodaDebtRow[];
  console.log(`  Got ${data.length} debt rows`);
  return data;
}

async function fetchEvolution(): Promise<SodaEvolutionRow[]> {
  const query = new URLSearchParams({
    "$select": "exercici, sum(obligacions_reconegudes) as total",
    "$where": "mes='12 Desembre' AND entitat_codi='1000' AND cap_tol_codi IN ('1','2','3','4','5','6','7') AND exercici >= '2014'",
    "$group": "exercici",
    "$order": "exercici",
    "$limit": "50",
  });
  const url = `${SODA_BASE}?${query}`;
  console.log("Fetching yearly evolution...");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`SODA error: ${res.status}`);
  const data = await res.json() as SodaEvolutionRow[];
  console.log(`  Got ${data.length} evolution rows`);
  return data;
}

// ── Generate TypeScript ───────────────────────────────────────────────

function generateTypeScript(
  sankeyRows: SodaSankeyRow[],
  interestRows: SodaInterestRow[],
  debtRows: SodaDebtRow[],
  evolutionRows: SodaEvolutionRow[],
): string {
  // --- Sankey flows: aggregate by (year, chapter_group, department) ---
  const sankeyAgg = new Map<string, { year: number; chapter_group: string; department: string; total: number }>();
  for (const row of sankeyRows) {
    const year = parseInt(row.exercici, 10);
    const chGroup = CHAPTER_GROUPS[row.cap_tol_codi] ?? `Capítol ${row.cap_tol_codi}`;
    const dept = row.secci?.trim() || "Sense classificar";
    const key = `${year}|${chGroup}|${dept}`;
    const existing = sankeyAgg.get(key);
    const total = parseFloat(row.total || "0");
    if (existing) {
      existing.total += total;
    } else {
      sankeyAgg.set(key, { year, chapter_group: chGroup, department: dept, total });
    }
  }
  const sankeyData = [...sankeyAgg.values()]
    .filter(r => r.total > 0)
    .sort((a, b) => a.year !== b.year ? a.year - b.year : b.total - a.total);

  // --- Interest lines: aggregate by (year, simplified label) ---
  const interestAgg = new Map<string, { year: number; label: string; total: number }>();
  for (const row of interestRows) {
    const year = parseInt(row.exercici, 10);
    const total = parseFloat(row.total || "0");
    if (total <= 0) continue;
    const label = simplifyInterestLabel(row.aplicaci || "Altres");
    const key = `${year}|${label}`;
    const existing = interestAgg.get(key);
    if (existing) {
      existing.total += total;
    } else {
      interestAgg.set(key, { year, label, total });
    }
  }
  const interestData = [...interestAgg.values()]
    .sort((a, b) => a.year !== b.year ? a.year - b.year : b.total - a.total);

  // --- Debt lines: aggregate by (year, simplified label) ---
  const debtAgg = new Map<string, { year: number; label: string; total: number }>();
  for (const row of debtRows) {
    const year = parseInt(row.exercici, 10);
    const total = parseFloat(row.total || "0");
    if (total <= 0) continue;
    const label = simplifyDebtLabel(row.concepte || "Altres");
    const key = `${year}|${label}`;
    const existing = debtAgg.get(key);
    if (existing) {
      existing.total += total;
    } else {
      debtAgg.set(key, { year, label, total });
    }
  }
  const debtData = [...debtAgg.values()]
    .sort((a, b) => a.year !== b.year ? a.year - b.year : b.total - a.total);

  // --- Evolution: yearly totals ---
  const evoData = evolutionRows
    .map(r => ({ year: parseInt(r.exercici, 10), total: Math.round(parseFloat(r.total || "0") * 100) / 100 }))
    .sort((a, b) => a.year - b.year);

  // --- Stats ---
  const years = [...new Set(sankeyData.map(r => r.year))].sort();
  const latestYearTotal = evoData.find(e => e.year === years[years.length - 1])?.total ?? 0;

  // --- Output ---
  const esc = (s: string) => s.replace(/"/g, '\\"');

  const sankeyLines = sankeyData.map(r =>
    `  { year: ${r.year}, chapter_group: "${esc(r.chapter_group)}", department: "${esc(r.department)}", total: ${Math.round(r.total * 100) / 100} },`
  );

  const interestLines = interestData.map(r =>
    `  { year: ${r.year}, label: "${esc(r.label)}", total: ${Math.round(r.total * 100) / 100} },`
  );

  const debtLines = debtData.map(r =>
    `  { year: ${r.year}, label: "${esc(r.label)}", total: ${Math.round(r.total * 100) / 100} },`
  );

  const evoLines = evoData.map(r =>
    `  { year: ${r.year}, total: ${r.total} },`
  );

  return `/**
 * Full budget execution data for the Generalitat de Catalunya.
 * Source: SODA API dataset ajns-4mi7 (Execució mensual del pressupost - Despeses)
 * Entity: Generalitat (code 1000) only — avoids double-counting with CatSalut/ICS
 * Filter: December close (tancament desembre)
 * Generated: ${new Date().toISOString().split("T")[0]}
 * Years: ${years[0]}-${years[years.length - 1]} (${years.length} years)
 * Sankey rows: ${sankeyData.length} | Interest rows: ${interestData.length} | Debt rows: ${debtData.length}
 * Latest year total (ch.1-7): ${(latestYearTotal / 1e9).toFixed(1)}B EUR
 *
 * DO NOT EDIT MANUALLY — regenerate with: npx tsx scripts/update-budget-sankey-data.ts
 */

// ── Types ─────────────────────────────────────────────────────────────

export interface SankeyFlowRow {
  year: number;
  chapter_group: string;   // "Transferències corrents" | "Personal" | "Béns i serveis" | "Inversions" | "Interessos del deute"
  department: string;       // "Salut" | "Educació i Formació Professional" | ...
  total: number;            // EUR
}

export interface InterestRow {
  year: number;
  label: string;            // simplified creditor type
  total: number;            // EUR
}

export interface DebtRow {
  year: number;
  label: string;            // simplified debt type
  total: number;            // EUR
}

export interface BudgetYearTotal {
  year: number;
  total: number;            // EUR, ch.1-7 non-financial spending
}

// ── Data ──────────────────────────────────────────────────────────────

export const SANKEY_FLOWS: SankeyFlowRow[] = [
${sankeyLines.join("\n")}
];

export const INTEREST_DATA: InterestRow[] = [
${interestLines.join("\n")}
];

export const DEBT_DATA: DebtRow[] = [
${debtLines.join("\n")}
];

export const BUDGET_YEARLY_TOTALS: BudgetYearTotal[] = [
${evoLines.join("\n")}
];
`;
}

// ── Main ──────────────────────────────────────────────────────────────

async function main() {
  const isDryRun = process.argv.includes("--dry-run");

  console.log("=== Budget Sankey Data Generator ===\n");

  const [sankeyRows, interestRows, debtRows, evolutionRows] = await Promise.all([
    fetchSankeyFlows(),
    fetchInterest(),
    fetchDebt(),
    fetchEvolution(),
  ]);

  const ts = generateTypeScript(sankeyRows, interestRows, debtRows, evolutionRows);

  if (isDryRun) {
    console.log("\n--- DRY RUN ---\n");
    console.log(ts.substring(0, 3000));
    console.log(`\n... (${ts.length} chars total, ${ts.split("\n").length} lines)`);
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
