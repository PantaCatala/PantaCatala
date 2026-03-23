/**
 * scrape-parlament-salaries.ts
 *
 * Scrapes real salary data for all Catalan Parliament deputies (2017-2025).
 *
 * Two data sources:
 *   1. Live parlament.cat — current salary for every deputy_code that exists
 *   2. Wayback Machine — historical salary snapshots (667 captures, 291 codes)
 *
 * Output: internal/raw-political-data/parlament_rendes_anuals.json
 *
 * Usage:
 *   npx tsx scripts/scrape-parlament-salaries.ts --dry-run          # inventory only
 *   npx tsx scripts/scrape-parlament-salaries.ts --deputy=2515      # test 1 deputy
 *   npx tsx scripts/scrape-parlament-salaries.ts                    # full batch
 *   npx tsx scripts/scrape-parlament-salaries.ts --skip-wayback     # live site only
 *   npx tsx scripts/scrape-parlament-salaries.ts --skip-live        # wayback only
 *   npx tsx scripts/scrape-parlament-salaries.ts --update-db        # also update DB
 */

import { execSync } from "child_process";
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import { normalizeName } from "./lib/normalize";

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const SKIP_WAYBACK = args.includes("--skip-wayback");
const SKIP_LIVE = args.includes("--skip-live");
const UPDATE_DB = args.includes("--update-db");
const deputyFlag = args.find((a) => a.startsWith("--deputy="));
const ONLY_DEPUTY = deputyFlag ? parseInt(deputyFlag.split("=")[1]) : null;

const OUT_DIR = join(process.cwd(), "internal", "raw-political-data");
const OUT_FILE = join(OUT_DIR, "parlament_rendes_anuals.json");
const CACHE_DIR = join(OUT_DIR, "parlament_salary_cache");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

// Rate limiting
const LIVE_DELAY_MS = 300;
const WAYBACK_DELAY_MS = 500;
const MAX_RETRIES = 3;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface SalaryEntry {
  year: number;
  retribucions: number;
  indemnitzacions: number;
  total: number;
  source: "parlament_direct" | "wayback";
  captured_at: string; // ISO date or Wayback timestamp
  publication_date?: string; // date shown on the page "(dd/mm/yyyy)"
}

interface DeputySalary {
  deputy_code: number;
  name: string;
  name_normalized: string;
  exercises: SalaryEntry[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function parseEuropeanNumber(s: string): number {
  // "48.238,48" -> 48238.48
  return parseFloat(s.replace(/\./g, "").replace(",", "."));
}

function formatEUR(n: number): string {
  return n.toLocaleString("ca-ES", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function shellQuote(s: string): string {
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
}

function runSQL(sql: string): string {
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 60000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr || e.message}`);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// HTML parsing — works for both current and Wayback HTML (latin-1 encoded)
// ---------------------------------------------------------------------------
function parseSalaryPage(html: string): {
  name: string;
  retribucions: number | null;
  indemnitzacions: number | null;
  year: number | null;
  publicationDate: string | null;
} {
  // Extract name — inside <a> tag after "fitxa d'"
  // Pattern: fitxa d'<a ...>I. Sr. Alejandro Fernández Álvarez</a>
  const nameMatch = html.match(
    /fitxa d[e']?\s*<a[^>]*>(?:I\.\s*Sr[as]?\.\s*|M\.\s*H\.\s*Sr[as]?\.\s*)?([^<]+)<\/a>/i
  );
  let name = nameMatch ? nameMatch[1].trim() : "";
  // Fallback: try without <a> tag (some older pages)
  if (!name) {
    const fallback = html.match(
      /fitxa d[e']?\s*(?:I\.\s*Sr[as]?\.\s*|M\.\s*H\.\s*Sr[as]?\.\s*)?([A-ZÀ-Ú][^<\n]{3,50})/i
    );
    name = fallback ? fallback[1].trim() : "";
  }
  name = name.replace(/\s+/g, " ").trim();

  // Extract retribucions
  const retribMatch = html.match(
    /Retribucions<\/td><td[^>]*>([\d.,]+)\s*(?:&nbsp;)?\s*(?:€|&euro;)/
  );
  const retribucions = retribMatch
    ? parseEuropeanNumber(retribMatch[1])
    : null;

  // Extract indemnitzacio — the amount is in a <td> after a long legal text
  // Pattern: Indemnització (... long text ...)</td><td style="...">19.910,04&nbsp;€
  const indemnMatch = html.match(
    /Indemnitzaci[^<]*<\/td><td[^>]*>([\d.,]+)\s*(?:&nbsp;)?\s*(?:€|&euro;)/
  );
  const indemnitzacions = indemnMatch
    ? parseEuropeanNumber(indemnMatch[1])
    : null;

  // Extract year (Anualitat YYYY)
  const yearMatch = html.match(/[Aa]nualitat\s+(\d{4})/);
  const year = yearMatch ? parseInt(yearMatch[1]) : null;

  // Extract publication date (dd/mm/yyyy)
  const dateMatch = html.match(/\((\d{2}\/\d{2}\/\d{4})\)/);
  const publicationDate = dateMatch ? dateMatch[1] : null;

  return { name, retribucions, indemnitzacions, year, publicationDate };
}

// ---------------------------------------------------------------------------
// Fetch with retry + latin-1 decoding
// ---------------------------------------------------------------------------
async function fetchWithRetry(
  url: string,
  retries = MAX_RETRIES
): Promise<string | null> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url);
      if (resp.status === 429) {
        const retryAfter = parseInt(resp.headers.get("Retry-After") || "5");
        console.warn(
          `  429 rate limited, waiting ${retryAfter}s (attempt ${attempt}/${retries})`
        );
        await sleep(retryAfter * 1000);
        continue;
      }
      if (!resp.ok) {
        console.warn(`  HTTP ${resp.status} for ${url} (attempt ${attempt})`);
        if (attempt < retries) await sleep(1000 * Math.pow(2, attempt - 1));
        continue;
      }
      // Read as ArrayBuffer and decode as latin-1 to handle ISO-8859-1 encoding
      const buffer = await resp.arrayBuffer();
      const decoder = new TextDecoder("iso-8859-1");
      return decoder.decode(buffer);
    } catch (e: any) {
      console.warn(
        `  Fetch error: ${e.message} (attempt ${attempt}/${retries})`
      );
      if (attempt < retries) await sleep(1000 * Math.pow(2, attempt - 1));
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Step 1: Get Wayback CDX inventory
// ---------------------------------------------------------------------------
async function getWaybackInventory(): Promise<
  Map<number, { timestamp: string; url: string }[]>
> {
  console.log("Fetching Wayback CDX inventory...");
  const cdxUrl =
    "https://web.archive.org/cdx/search/cdx?" +
    "url=parlament.cat/web/composicio/diputats-fitxa/rendes-anuals/index.html?p_codi=*" +
    "&output=json&fl=timestamp,original,statuscode&filter=statuscode:200&limit=5000";

  const resp = await fetch(cdxUrl);
  const data = (await resp.json()) as string[][];
  const rows = data.slice(1); // skip header

  const inventory = new Map<number, { timestamp: string; url: string }[]>();
  for (const [timestamp, original] of rows) {
    const m = original.match(/p_codi=(\d+)/);
    if (m) {
      const code = parseInt(m[1]);
      if (!inventory.has(code)) inventory.set(code, []);
      inventory.get(code)!.push({ timestamp, url: original });
    }
  }

  console.log(
    `  ${inventory.size} unique codes, ${rows.length} total captures`
  );
  return inventory;
}

// ---------------------------------------------------------------------------
// Step 2: Get DB deputy codes
// ---------------------------------------------------------------------------
function getDBDeputyCodes(): number[] {
  const result = runSQL(
    "SELECT deputy_code FROM politicians WHERE deputy_code IS NOT NULL ORDER BY deputy_code"
  );
  if (!result) return [];
  return result
    .split("\n")
    .map((s) => parseInt(s.trim()))
    .filter((n) => !isNaN(n));
}

// ---------------------------------------------------------------------------
// Step 3: Scrape live Parlament site
// ---------------------------------------------------------------------------
async function scrapeLive(
  codes: number[]
): Promise<Map<number, DeputySalary>> {
  console.log(`\nScraping live Parlament site for ${codes.length} codes...`);
  const results = new Map<number, DeputySalary>();
  let success = 0;
  let noData = 0;

  for (let i = 0; i < codes.length; i++) {
    const code = codes[i];
    const url = `https://www.parlament.cat/web/composicio/diputats-fitxa/rendes-anuals/index.html?p_codi=${code}`;
    const html = await fetchWithRetry(url);

    if (!html) {
      console.warn(`  [${i + 1}/${codes.length}] Code ${code}: fetch failed`);
      noData++;
      continue;
    }

    const parsed = parseSalaryPage(html);

    if (parsed.retribucions === null) {
      noData++;
      if ((i + 1) % 50 === 0)
        console.log(
          `  [${i + 1}/${codes.length}] Progress... (${success} ok, ${noData} no data)`
        );
      await sleep(LIVE_DELAY_MS);
      continue;
    }

    const entry: SalaryEntry = {
      year: parsed.year || new Date().getFullYear(),
      retribucions: parsed.retribucions,
      indemnitzacions: parsed.indemnitzacions || 0,
      total: parsed.retribucions + (parsed.indemnitzacions || 0),
      source: "parlament_direct",
      captured_at: new Date().toISOString().split("T")[0],
      publication_date: parsed.publicationDate || undefined,
    };

    const deputy: DeputySalary = {
      deputy_code: code,
      name: parsed.name,
      name_normalized: normalizeName(parsed.name),
      exercises: [entry],
    };

    results.set(code, deputy);
    success++;

    if ((i + 1) % 25 === 0)
      console.log(
        `  [${i + 1}/${codes.length}] ${parsed.name}: ${formatEUR(entry.total)} EUR (${entry.year})`
      );

    await sleep(LIVE_DELAY_MS);
  }

  console.log(
    `  Live scrape done: ${success} with salary, ${noData} without data`
  );
  return results;
}

// ---------------------------------------------------------------------------
// Step 4: Scrape Wayback historical captures
// ---------------------------------------------------------------------------
async function scrapeWayback(
  inventory: Map<number, { timestamp: string; url: string }[]>,
  existing: Map<number, DeputySalary>
): Promise<Map<number, DeputySalary>> {
  const totalCaptures = Array.from(inventory.values()).reduce(
    (s, v) => s + v.length,
    0
  );
  console.log(
    `\nScraping Wayback Machine: ${totalCaptures} captures for ${inventory.size} codes...`
  );

  let processed = 0;
  let success = 0;
  let noData = 0;

  for (const [code, captures] of inventory) {
    for (const capture of captures) {
      processed++;
      const waybackUrl = `https://web.archive.org/web/${capture.timestamp}/${capture.url}`;

      // Check cache
      const cacheKey = `${code}_${capture.timestamp}`;
      const cachePath = join(CACHE_DIR, `${cacheKey}.html`);
      let html: string | null = null;

      if (existsSync(cachePath)) {
        html = readFileSync(cachePath, "latin1");
      } else {
        html = await fetchWithRetry(waybackUrl);
        if (html) {
          // Cache the HTML
          writeFileSync(cachePath, html, "latin1");
        }
        await sleep(WAYBACK_DELAY_MS);
      }

      if (!html) {
        noData++;
        continue;
      }

      const parsed = parseSalaryPage(html);

      if (parsed.retribucions === null) {
        noData++;
        continue;
      }

      // Determine the fiscal year from the page or from capture timestamp
      const captureYear = parseInt(capture.timestamp.substring(0, 4));
      let fiscalYear = parsed.year;
      if (!fiscalYear) {
        // Wayback 2017 captures show "Anualitat 2016" etc.
        // If no year on page, estimate: capture year - 1 (salary published in Q1 for previous year)
        fiscalYear = captureYear - 1;
      }

      const entry: SalaryEntry = {
        year: fiscalYear,
        retribucions: parsed.retribucions,
        indemnitzacions: parsed.indemnitzacions || 0,
        total: parsed.retribucions + (parsed.indemnitzacions || 0),
        source: "wayback",
        captured_at: capture.timestamp,
        publication_date: parsed.publicationDate || undefined,
      };

      // Merge into existing or create new
      if (!existing.has(code)) {
        existing.set(code, {
          deputy_code: code,
          name: parsed.name,
          name_normalized: normalizeName(parsed.name),
          exercises: [],
        });
      }
      const deputy = existing.get(code)!;

      // Update name if we got a better one
      if (!deputy.name && parsed.name) {
        deputy.name = parsed.name;
        deputy.name_normalized = normalizeName(parsed.name);
      }

      // Deduplicate: keep most recent capture per fiscal year
      const existingIdx = deputy.exercises.findIndex(
        (e) => e.year === fiscalYear && e.source === "wayback"
      );
      if (existingIdx >= 0) {
        // Keep the more recent capture
        if (capture.timestamp > deputy.exercises[existingIdx].captured_at) {
          deputy.exercises[existingIdx] = entry;
        }
      } else {
        deputy.exercises.push(entry);
      }

      success++;

      if (processed % 100 === 0)
        console.log(
          `  [${processed}/${totalCaptures}] ${success} ok, ${noData} no data`
        );
    }
  }

  console.log(
    `  Wayback scrape done: ${success} entries extracted, ${noData} failed`
  );
  return existing;
}

// ---------------------------------------------------------------------------
// Step 5: Resolve names for codes that have no name yet
// ---------------------------------------------------------------------------
async function resolveNames(
  results: Map<number, DeputySalary>
): Promise<void> {
  const unnamed = Array.from(results.values()).filter((d) => !d.name);
  if (unnamed.length === 0) return;

  console.log(`\nResolving names for ${unnamed.length} deputies via fitxa...`);
  for (const deputy of unnamed) {
    const url = `https://www.parlament.cat/web/composicio/diputats-fitxa/index.html?p_codi=${deputy.deputy_code}`;
    const html = await fetchWithRetry(url);
    if (html) {
      // Extract name from title or h2
      const titleMatch = html.match(
        /(?:fitxa d[e']?\s*)(?:I\.\s*Sr[as]?\.\s*|M\.\s*H\.\s*Sr[as]?\.\s*)?([^<\n]+)/i
      );
      if (titleMatch) {
        deputy.name = titleMatch[1].trim().replace(/\s+/g, " ");
        deputy.name_normalized = normalizeName(deputy.name);
      }
    }
    await sleep(LIVE_DELAY_MS);
  }
}

// ---------------------------------------------------------------------------
// Step 6: Update DB
// ---------------------------------------------------------------------------
function updateDB(results: Map<number, DeputySalary>): void {
  console.log("\nUpdating database...");

  // First: nuke all hardcoded 62K salaries
  const nuked = runSQL(
    "UPDATE politicians SET salary_eur = NULL WHERE salary_eur = 62000"
  );
  console.log(`  Cleared hardcoded 62K: ${nuked}`);

  // Delete 3cat source (useless placeholder records)
  const deleted3cat = runSQL(
    "DELETE FROM politicians WHERE source = '3cat'"
  );
  console.log(`  Deleted 3cat source: ${deleted3cat}`);

  // Update salary_eur for deputies with deputy_code
  let updated = 0;
  for (const [code, deputy] of results) {
    // Use the most recent exercise
    const exercises = deputy.exercises
      .filter((e) => e.retribucions > 0)
      .sort((a, b) => b.year - a.year);

    if (exercises.length === 0) continue;

    const latest = exercises[0];
    const sql = `UPDATE politicians SET salary_eur = ${latest.total} WHERE deputy_code = ${code}`;
    try {
      runSQL(sql);
      updated++;
    } catch {
      // Deputy might not be in DB — that's fine
    }
  }

  console.log(`  Updated salary for ${updated} deputies`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("=== Parlament de Catalunya — Salary Scraper ===\n");

  // Ensure output dirs
  if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });
  if (!existsSync(CACHE_DIR)) mkdirSync(CACHE_DIR, { recursive: true });

  // Get all codes to scrape
  const dbCodes = getDBDeputyCodes();
  console.log(`DB deputy codes: ${dbCodes.length}`);

  // Get Wayback inventory
  const waybackInventory = await getWaybackInventory();
  const allCodes = new Set([
    ...dbCodes,
    ...Array.from(waybackInventory.keys()),
  ]);

  if (ONLY_DEPUTY) {
    // Filter to single deputy
    for (const code of allCodes) {
      if (code !== ONLY_DEPUTY) allCodes.delete(code);
    }
    for (const [code] of waybackInventory) {
      if (code !== ONLY_DEPUTY) waybackInventory.delete(code);
    }
  }

  console.log(
    `Total unique codes: ${allCodes.size} (${dbCodes.length} DB + ${waybackInventory.size} Wayback)`
  );

  if (DRY_RUN) {
    console.log("\n--dry-run: Showing inventory only.\n");

    // Show year distribution
    const yearDist = new Map<number, number>();
    for (const [, captures] of waybackInventory) {
      for (const c of captures) {
        const y = parseInt(c.timestamp.substring(0, 4));
        yearDist.set(y, (yearDist.get(y) || 0) + 1);
      }
    }
    console.log("Wayback captures by year:");
    for (const [y, count] of Array.from(yearDist).sort()) {
      console.log(`  ${y}: ${count} captures`);
    }

    // Test parse one deputy
    if (ONLY_DEPUTY || allCodes.size > 0) {
      const testCode = ONLY_DEPUTY || allCodes.values().next().value;
      console.log(`\nTest scrape for code ${testCode}:`);
      const url = `https://www.parlament.cat/web/composicio/diputats-fitxa/rendes-anuals/index.html?p_codi=${testCode}`;
      const html = await fetchWithRetry(url);
      if (html) {
        const parsed = parseSalaryPage(html);
        console.log(`  Name: ${parsed.name}`);
        console.log(
          `  Retribucions: ${parsed.retribucions !== null ? formatEUR(parsed.retribucions) : "N/A"} EUR`
        );
        console.log(
          `  Indemnitzacions: ${parsed.indemnitzacions !== null ? formatEUR(parsed.indemnitzacions) : "N/A"} EUR`
        );
        console.log(`  Year: ${parsed.year}`);
        console.log(`  Publication date: ${parsed.publicationDate}`);
      }
    }
    return;
  }

  // Scrape live site
  let results = new Map<number, DeputySalary>();
  if (!SKIP_LIVE) {
    results = await scrapeLive(Array.from(allCodes));
  }

  // Scrape Wayback
  if (!SKIP_WAYBACK) {
    results = await scrapeWayback(waybackInventory, results);
  }

  // Resolve missing names
  await resolveNames(results);

  // Sort exercises by year DESC
  for (const deputy of results.values()) {
    deputy.exercises.sort((a, b) => b.year - a.year);
  }

  // Save JSON
  const output = Array.from(results.values()).sort(
    (a, b) => a.deputy_code - b.deputy_code
  );
  writeFileSync(OUT_FILE, JSON.stringify(output, null, 2));
  console.log(`\nSaved ${output.length} deputies to ${OUT_FILE}`);

  // Stats
  const withSalary = output.filter((d) => d.exercises.length > 0);
  const totalExercises = output.reduce(
    (s, d) => s + d.exercises.length,
    0
  );
  const liveSources = output.reduce(
    (s, d) =>
      s + d.exercises.filter((e) => e.source === "parlament_direct").length,
    0
  );
  const waybackSources = output.reduce(
    (s, d) => s + d.exercises.filter((e) => e.source === "wayback").length,
    0
  );

  console.log(`\n=== Summary ===`);
  console.log(`Deputies with salary data: ${withSalary.length}/${output.length}`);
  console.log(`Total salary entries: ${totalExercises}`);
  console.log(`  From live site: ${liveSources}`);
  console.log(`  From Wayback: ${waybackSources}`);

  // Year coverage
  const yearCoverage = new Map<number, number>();
  for (const d of output) {
    for (const e of d.exercises) {
      yearCoverage.set(e.year, (yearCoverage.get(e.year) || 0) + 1);
    }
  }
  console.log(`\nCoverage by fiscal year:`);
  for (const [y, count] of Array.from(yearCoverage).sort()) {
    console.log(`  ${y}: ${count} deputies`);
  }

  // Update DB if requested
  if (UPDATE_DB) {
    updateDB(results);
  } else {
    console.log(
      "\nRun with --update-db to apply salary updates to the database."
    );
  }
}

main().catch((e) => {
  console.error("Fatal:", e);
  process.exit(1);
});
