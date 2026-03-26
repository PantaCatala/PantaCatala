/**
 * Scrapes historical wealth declarations from the Catalan Parliament
 * via the Wayback Machine (web.archive.org).
 *
 * The Wayback Machine has 10,000+ snapshots of declaration pages across
 * legislatures 11, 12, 13, and 15. Pages >6KB contain actual patrimony data.
 *
 * Usage:
 *   npx tsx scripts/scrape-parlament-wayback.ts
 *   npx tsx scripts/scrape-parlament-wayback.ts --dry-run
 *   npx tsx scripts/scrape-parlament-wayback.ts --legislature=13
 *   npx tsx scripts/scrape-parlament-wayback.ts --limit=50
 */

import * as cheerio from "cheerio";
import { writeFileSync, readFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";

// ---------------------------------------------------------------------------
// Types (same as scrape-parlament-declarations.ts)
// ---------------------------------------------------------------------------

interface RealEstate {
  type: string;
  rights: string;
  ownership_pct: number;
  acquisition_title: string;
  acquisition_year: number | null;
  cadastral_value: number;
}

interface FinancialAsset {
  type: string;
  value: number;
}

interface Vehicle {
  description: string;
  acquisition_date: string;
}

interface Debt {
  type: string;
  pending_amount: number;
}

interface WaybackDeclaration {
  deputy_code: number;
  deputy_name: string;
  legislature: number;
  declaration_date: string;
  wayback_timestamp: string;
  wayback_url: string;
  real_estate: RealEstate[];
  financial_assets: FinancialAsset[];
  vehicles: Vehicle[];
  debts: Debt[];
  total_assets: number;
  total_debts: number;
  total_patrimony_net: number;
}

interface CDXEntry {
  timestamp: string;
  url: string;
  statuscode: string;
  length: string;
}

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const USE_CACHED_CDX = args.includes("--use-cached-cdx");
const legFlag = args.find((a) => a.startsWith("--legislature="));
const FILTER_LEGISLATURE = legFlag ? parseInt(legFlag.split("=")[1], 10) : null;
const limitFlag = args.find((a) => a.startsWith("--limit="));
const MAX_PAGES = limitFlag ? parseInt(limitFlag.split("=")[1], 10) : Infinity;

const DELAY_MS = 500; // Be polite to Wayback Machine
const MIN_PAGE_SIZE = 5000; // Pages <5KB are "no data" shells
const CDX_API = "https://web.archive.org/cdx/search/cdx";
const WAYBACK_BASE = "https://web.archive.org/web";
const PARLAMENT_DECL_URL =
  "www.parlament.cat/web/composicio/diputats-fitxa/declaracions-bens/index.html";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Parse Spanish-format EUR string: "39.366,20&nbsp;€" → 39366.20 */
function parseEUR(text: string): number {
  const cleaned = text
    .replace(/&nbsp;/gi, "")
    .replace(/[€\s\u00a0]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  return parseFloat(cleaned) || 0;
}

function formatEUR(n: number): string {
  return n.toLocaleString("ca-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ---------------------------------------------------------------------------
// Step 1: Query CDX API for all archived declaration pages
// ---------------------------------------------------------------------------

async function fetchWithRetry(url: string, maxRetries = 1): Promise<Response> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000); // 15s timeout
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) return res;
      if (res.status === 503 && attempt < maxRetries) {
        await sleep(3000);
        continue;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err: any) {
      if (attempt < maxRetries) {
        await sleep(2000);
        continue;
      }
      throw err;
    }
  }
  throw new Error("Max retries exceeded");
}

async function queryCDX(): Promise<CDXEntry[]> {
  console.log("=== Step 1: Querying Wayback Machine CDX API ===\n");

  // Check for cached CDX data
  const cachePath = join(process.cwd(), "internal", "raw-political-data", "wayback_cdx_all.json");
  if (USE_CACHED_CDX && existsSync(cachePath)) {
    const cached = JSON.parse(readFileSync(cachePath, "utf-8")) as CDXEntry[];
    if (cached.length > 0) {
      console.log(`  Using cached CDX data: ${cached.length} entries from ${cachePath}`);
      return cached;
    }
  }

  // Load known deputy codes from live data (or use a broad range)
  const livePath = join(process.cwd(), "internal", "raw-political-data", "parlament_declarations.json");
  let deputyCodes: number[] = [];
  if (existsSync(livePath)) {
    const liveData = JSON.parse(readFileSync(livePath, "utf-8")) as any[];
    deputyCodes = liveData.map((d: any) => d.code);
    console.log(`  Loaded ${deputyCodes.length} deputy codes from live data`);
  }

  // Also add known historical codes that might not be in current legislature
  // Query CDX per-deputy to avoid 503 errors from massive wildcard queries
  const allEntries: CDXEntry[] = [];

  if (deputyCodes.length === 0) {
    // Fallback: single wildcard query
    console.log("  No deputy codes found, using wildcard query...");
    const params = new URLSearchParams({
      url: `${PARLAMENT_DECL_URL}*`,
      output: "json",
      fl: "timestamp,original,statuscode,length",
      filter: "statuscode:200",
      limit: "10000",
    });
    try {
      const res = await fetchWithRetry(`${CDX_API}?${params}`);
      const data = await res.json();
      if (Array.isArray(data) && data.length > 1) {
        for (const row of data.slice(1)) {
          allEntries.push({ timestamp: row[0], url: row[1], statuscode: row[2], length: row[3] });
        }
      }
    } catch (err: any) {
      console.error(`  CDX wildcard query failed: ${err.message}`);
    }
  } else {
    // Query per deputy code SEQUENTIALLY to avoid 503 rate limits
    for (let i = 0; i < deputyCodes.length; i++) {
      const code = deputyCodes[i];
      for (const leg of [11, 12, 13, 14]) {
        const targetUrl = `${PARLAMENT_DECL_URL}?p_codi=${code}&p_legislatura=${leg}`;
        const params = new URLSearchParams({
          url: targetUrl,
          output: "json",
          fl: "timestamp,original,statuscode,length",
          filter: "statuscode:200",
          limit: "10",
        });
        try {
          const res = await fetchWithRetry(`${CDX_API}?${params}`, 2);
          const text = await res.text();
          if (!text.trim()) continue;
          const data = JSON.parse(text);
          if (Array.isArray(data) && data.length > 1) {
            for (const row of data.slice(1)) {
              allEntries.push({ timestamp: row[0], url: row[1], statuscode: row[2], length: row[3] });
            }
          }
        } catch {
          // Skip failed individual queries
        }
        await sleep(300); // 300ms between each CDX query
      }

      if ((i + 1) % 20 === 0 || i + 1 === deputyCodes.length) {
        console.log(`  Progress: ${i + 1}/${deputyCodes.length} deputies queried, ${allEntries.length} CDX entries found`);
      }
    }
  }

  // Cache the results if we got any
  if (allEntries.length > 0) {
    const outDir = join(process.cwd(), "internal", "raw-political-data");
    mkdirSync(outDir, { recursive: true });
    writeFileSync(cachePath, JSON.stringify(allEntries, null, 2), "utf-8");
    console.log(`  Cached ${allEntries.length} CDX entries to ${cachePath}`);
  }

  console.log(`\n  Total CDX entries: ${allEntries.length}`);
  return allEntries;
}

// ---------------------------------------------------------------------------
// Step 2: Filter and deduplicate CDX entries
// ---------------------------------------------------------------------------

interface ParsedCDXEntry extends CDXEntry {
  deputyCode: number;
  legislature: number;
}

function filterCDXEntries(entries: CDXEntry[]): ParsedCDXEntry[] {
  console.log("\n=== Step 2: Filtering CDX entries ===\n");

  const parsed: ParsedCDXEntry[] = [];

  for (const e of entries) {
    // Extract p_codi and p_legislatura from URL
    const codiMatch = e.url.match(/p_codi=(\d+)/);
    const legMatch = e.url.match(/p_legislatura=(\d+)/);
    if (!codiMatch || !legMatch) continue;

    const deputyCode = parseInt(codiMatch[1], 10);
    const legislature = parseInt(legMatch[1], 10);

    // Filter by legislature if specified
    if (FILTER_LEGISLATURE && legislature !== FILTER_LEGISLATURE) continue;

    // Skip legislature 15 (we already have current data from live site)
    if (legislature === 15) continue;

    // Only keep pages likely to have data (>5KB)
    const size = parseInt(e.length, 10) || 0;
    if (size < MIN_PAGE_SIZE) continue;

    parsed.push({ ...e, deputyCode, legislature });
  }

  // Deduplicate: keep the LATEST snapshot for each (deputyCode, legislature) pair
  const bestByKey = new Map<string, ParsedCDXEntry>();
  for (const p of parsed) {
    const key = `${p.deputyCode}_${p.legislature}`;
    const existing = bestByKey.get(key);
    if (!existing || p.timestamp > existing.timestamp) {
      bestByKey.set(key, p);
    }
  }

  const deduped = Array.from(bestByKey.values());

  // Stats
  const legCounts = new Map<number, number>();
  for (const d of deduped) {
    legCounts.set(d.legislature, (legCounts.get(d.legislature) || 0) + 1);
  }

  console.log(`  After filtering: ${parsed.length} entries with data (>5KB, HTTP 200)`);
  console.log(`  After dedup (best per deputy+legislature): ${deduped.length} unique`);
  console.log("  By legislature:");
  for (const [leg, count] of Array.from(legCounts.entries()).sort()) {
    console.log(`    Legislature ${leg}: ${count} deputies`);
  }

  return deduped.sort((a, b) => a.deputyCode - b.deputyCode || a.legislature - b.legislature);
}

// ---------------------------------------------------------------------------
// Step 3: Parse declaration page (reused from scrape-parlament-declarations.ts)
// ---------------------------------------------------------------------------

function parseDeclarationPage(
  html: string,
  deputyCode: number,
  legislature: number
): Omit<WaybackDeclaration, "wayback_timestamp" | "wayback_url" | "deputy_name"> | null {
  const $ = cheerio.load(html);

  // Check if there's no data
  const bodyText = $("body").text();
  if (bodyText.includes("No hi ha dades a mostrar")) return null;
  if (bodyText.includes("No hi ha dades")) return null;

  // Extract declaration date (may be in parentheses or absent in older legislatures)
  let declarationDate = "";
  $("h2.titol_caixa span, h2.titol_caixa").each((_, el) => {
    const t = $(el).text();
    const m = t.match(/Declaraci[oó]\s+de\s+b[eé]ns\s*\(([^)]+)\)/i);
    if (m && !declarationDate) declarationDate = m[1].trim();
    // Older pages may just say "Declaració de béns" without date
    if (!declarationDate && /Declaraci[oó]\s+de\s+b[eé]ns/i.test(t)) {
      declarationDate = "unknown";
    }
  });
  if (!declarationDate) return null;

  // Extract deputy name from page title
  let deputyName = "";
  $("h1.titol_pagina span, h1.titol_pagina").each((_, el) => {
    const t = $(el).text().trim();
    if (t && !deputyName) deputyName = t;
  });
  // Clean honorifics
  deputyName = deputyName
    .replace(/^(M\.\s*H\.\s*Sra?\.\s*|I\.\s*Sra?\.\s*|H\.\s*Sra?\.\s*|Excma?\.\s*Sra?\.\s*|Il·?lma?\.\s*Sra?\.\s*|Sra?\.\s*)/i, "")
    .trim();

  // ----- Real estate -----
  const realEstate: RealEstate[] = [];
  $("h3, h4").each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/b[ée]ns\s+immobles/i.test(headingText)) return;

    // Find table: check siblings first, then parent container
    let table = $(heading).nextAll("table").first();
    if (!table.length) table = $(heading).parent().find("table").first();
    if (!table.length) return;

    table.find("tbody tr").each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length < 6) return;
      realEstate.push({
        type: $(cells[0]).text().trim(),
        rights: $(cells[1]).text().trim(),
        ownership_pct: parseFloat($(cells[2]).text().trim().replace(",", ".")) || 0,
        acquisition_title: $(cells[3]).text().trim(),
        acquisition_year: parseInt($(cells[4]).text().trim(), 10) || null,
        cadastral_value: parseEUR($(cells[5]).text().trim()),
      });
    });
  });

  // ----- Financial assets -----
  const financialAssets: FinancialAsset[] = [];

  // Financial assets can be in dl/dt/dd directly after h3, OR inside the same parent div
  $("h3, h4").each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/capital\s+mobiliari/i.test(headingText)) return;

    // Collect dl elements: try siblings first, then parent container
    const dlElements: cheerio.Cheerio<cheerio.Element>[] = [];
    const tableElements: cheerio.Cheerio<cheerio.Element>[] = [];

    // Method 1: Walk siblings
    let sibling = $(heading).next();
    while (sibling.length && !sibling.is("h3, h4")) {
      if (sibling.is("dl")) dlElements.push(sibling);
      if (sibling.is("table")) tableElements.push(sibling);
      sibling = sibling.next();
    }

    // Method 2: If heading is inside a div.relacio_elements, also check parent's dl
    const parentDiv = $(heading).parent();
    if (parentDiv.is("div") && dlElements.length === 0) {
      parentDiv.find("dl").each((_, dl) => dlElements.push($(dl)));
      parentDiv.find("table").each((_, tbl) => tableElements.push($(tbl)));
    }

    // Also check the NEXT relacio_elements divs that don't have their own h3
    // (some pages put each financial asset in its own div)
    let nextDiv = parentDiv.next("div.relacio_elements");
    while (nextDiv.length) {
      const hasHeading = nextDiv.find("h3, h4").length > 0;
      if (hasHeading) {
        // Check if the heading is for vehicles/debts (stop) or still financial
        const hText = nextDiv.find("h3, h4").first().text().trim();
        if (/autom[oò]bils|vehicles|pr[eé]stecs|hipotecar|cr[eè]dits/i.test(hText)) break;
      }
      nextDiv.find("dl").each((_, dl) => dlElements.push($(dl)));
      nextDiv.find("table").each((_, tbl) => tableElements.push($(tbl)));
      nextDiv = nextDiv.next("div.relacio_elements");
    }

    for (const dlEl of dlElements) {
      dlEl.find("dt").each((_, dt) => {
        const dtText = $(dt).text().trim().toLowerCase();
        const dd = $(dt).next("dd");
        const ddText = dd.text().trim();

        let type = "other";
        if (/comptes?\s+corrents?|dip[oò]sits?/i.test(dtText)) type = "bank_deposits";
        else if (/accions|participacions/i.test(dtText)) type = "stocks";
        else if (/plans?\s+de\s+pensions/i.test(dtText)) type = "pension_plans";

        const importMatch = ddText.match(
          /(?:Import|Valor\s+Total)[:\s]*([0-9]+(?:\.[0-9]{3})*(?:,[0-9]+)?)\s*(?:&nbsp;)?\s*€?/i
        );
        if (importMatch) {
          const value = parseEUR(importMatch[1]);
          if (value > 0) financialAssets.push({ type, value });
        } else {
          const eurMatch = ddText.match(
            /([0-9]+(?:\.[0-9]{3})*(?:,[0-9]+)?)\s*(?:&nbsp;)?\s*€/
          );
          if (eurMatch) {
            const value = parseEUR(eurMatch[1]);
            if (value > 0) financialAssets.push({ type, value });
          }
        }
      });
    }

    for (const tblEl of tableElements) {
      tblEl.find("tbody tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length < 2) return;
        const desc = $(cells[0]).text().trim().toLowerCase();
        const lastCell = $(cells[cells.length - 1]).text().trim();
        let type = "other";
        if (/comptes?\s+corrents?|dip[oò]sits?/i.test(desc)) type = "bank_deposits";
        else if (/accions|participacions/i.test(desc)) type = "stocks";
        else if (/plans?\s+de\s+pensions/i.test(desc)) type = "pension_plans";
        const value = parseEUR(lastCell);
        if (value > 0) financialAssets.push({ type, value });
      });
    }
  });

  // Also look for "Participacions superiors al 10%" section
  $("h3, h4").each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/participacions\s+superiors/i.test(headingText)) return;

    const table = $(heading).nextAll("table").first();
    if (!table.length) return;
    table.find("tbody tr").each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length < 2) return;
      // Last cell typically has the value
      const lastText = $(cells[cells.length - 1]).text().trim();
      const value = parseEUR(lastText);
      if (value > 0) {
        financialAssets.push({ type: "company_participation", value });
      }
    });
  });

  // ----- Vehicles -----
  const vehicles: Vehicle[] = [];
  $("h3, h4").each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/autom[oò]bils|vehicles/i.test(headingText)) return;
    // Table may be a sibling or inside the same parent div
    let table = $(heading).nextAll("table").first();
    if (!table.length) table = $(heading).parent().find("table").first();
    if (!table.length) return;
    table.find("tbody tr").each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length < 2) return;
      vehicles.push({
        acquisition_date: $(cells[0]).text().trim(),
        description: $(cells[1]).text().trim(),
      });
    });
  });

  // ----- Debts -----
  const debts: Debt[] = [];
  $("h3, h4").each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/pr[eé]stecs\s+hipotecaris|altres\s+cr[eè]dits/i.test(headingText)) return;
    let table = $(heading).nextAll("table").first();
    if (!table.length) table = $(heading).parent().find("table").first();
    if (!table.length) return;
    table.find("tbody tr").each((_, row) => {
      const cells = $(row).find("td");
      if (cells.length < 2) return;
      debts.push({
        type: $(cells[0]).text().trim(),
        pending_amount: parseEUR($(cells[cells.length - 1]).text().trim()),
      });
    });
  });

  // ----- Totals -----
  const totalRealEstate = realEstate.reduce((s, r) => s + r.cadastral_value, 0);
  const totalFinancial = financialAssets.reduce((s, f) => s + f.value, 0);
  const total_assets = totalRealEstate + totalFinancial;
  const total_debts = debts.reduce((s, d) => s + d.pending_amount, 0);

  return {
    deputy_code: deputyCode,
    deputy_name: deputyName,
    legislature,
    declaration_date: declarationDate,
    real_estate: realEstate,
    financial_assets: financialAssets,
    vehicles,
    debts,
    total_assets: Math.round(total_assets * 100) / 100,
    total_debts: Math.round(total_debts * 100) / 100,
    total_patrimony_net: Math.round((total_assets - total_debts) * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// Step 4: Fetch and parse Wayback Machine pages
// ---------------------------------------------------------------------------

async function fetchWaybackPage(timestamp: string, originalUrl: string): Promise<string> {
  const url = `${WAYBACK_BASE}/${timestamp}id_/${originalUrl}`;
  const res = await fetchWithRetry(url, 2);
  const buffer = await res.arrayBuffer();
  return new TextDecoder("iso-8859-1").decode(buffer);
}

async function scrapeWaybackPages(entries: ParsedCDXEntry[]): Promise<WaybackDeclaration[]> {
  console.log("\n=== Step 3: Scraping Wayback Machine pages ===\n");

  const limit = DRY_RUN ? Math.min(10, entries.length) : Math.min(MAX_PAGES, entries.length);
  console.log(`  Will scrape ${limit} pages${DRY_RUN ? " (dry run)" : ""}\n`);

  const declarations: WaybackDeclaration[] = [];
  let errors = 0;
  let noData = 0;

  for (let i = 0; i < limit; i++) {
    const entry = entries[i];
    const tag = `[${i + 1}/${limit}]`;
    console.log(
      `${tag} Fetching p_codi=${entry.deputyCode} leg=${entry.legislature} (${entry.timestamp})...`
    );

    try {
      const html = await fetchWaybackPage(entry.timestamp, entry.url);
      const parsed = parseDeclarationPage(html, entry.deputyCode, entry.legislature);

      if (parsed) {
        const decl: WaybackDeclaration = {
          ...parsed,
          wayback_timestamp: entry.timestamp,
          wayback_url: `${WAYBACK_BASE}/${entry.timestamp}/${entry.url}`,
        };
        declarations.push(decl);
        console.log(
          `  -> ${decl.deputy_name || "?"} | ${decl.declaration_date} | ` +
            `assets: ${formatEUR(decl.total_assets)} | debts: ${formatEUR(decl.total_debts)} | ` +
            `net: ${formatEUR(decl.total_patrimony_net)} EUR`
        );
      } else {
        noData++;
        console.log(`  -> No data (empty page or parsing failed)`);
      }
    } catch (err: any) {
      errors++;
      console.error(`  -> Error: ${err.message}`);
    }

    await sleep(DELAY_MS);
  }

  console.log(`\n  Scraped: ${limit} | Parsed: ${declarations.length} | No data: ${noData} | Errors: ${errors}`);
  return declarations;
}

// ---------------------------------------------------------------------------
// Step 5: Merge with existing live data and compute Efecte Càrrec
// ---------------------------------------------------------------------------

interface DeputyTimeline {
  code: number;
  name: string;
  declarations: Array<{
    legislature: number;
    declaration_date: string;
    source: "live" | "wayback";
    total_assets: number;
    total_debts: number;
    total_patrimony_net: number;
    wayback_timestamp?: string;
  }>;
  efecte_carrec?: {
    earliest_legislature: number;
    latest_legislature: number;
    earliest_net: number;
    latest_net: number;
    change_eur: number;
    change_pct: number | null;
  };
}

function mergeWithLiveData(waybackDecls: WaybackDeclaration[]): DeputyTimeline[] {
  console.log("\n=== Step 4: Merging with live data & computing Efecte Càrrec ===\n");

  // Load live declarations if they exist
  const livePath = join(process.cwd(), "internal", "raw-political-data", "parlament_declarations.json");
  let liveDeputies: any[] = [];
  if (existsSync(livePath)) {
    liveDeputies = JSON.parse(readFileSync(livePath, "utf-8"));
    console.log(`  Loaded ${liveDeputies.length} deputies from live data`);
  } else {
    console.log("  No live data found (run scrape-parlament-declarations.ts first)");
  }

  // Build timeline per deputy code
  const timelines = new Map<number, DeputyTimeline>();

  // Add live data
  for (const dep of liveDeputies) {
    const timeline: DeputyTimeline = {
      code: dep.code,
      name: dep.name,
      declarations: [],
    };
    for (const decl of dep.declarations || []) {
      timeline.declarations.push({
        legislature: decl.legislature,
        declaration_date: decl.declaration_date,
        source: "live",
        total_assets: decl.total_assets,
        total_debts: decl.total_debts,
        total_patrimony_net: decl.total_patrimony_net,
      });
    }
    timelines.set(dep.code, timeline);
  }

  // Add wayback data
  for (const decl of waybackDecls) {
    let timeline = timelines.get(decl.deputy_code);
    if (!timeline) {
      timeline = {
        code: decl.deputy_code,
        name: decl.deputy_name,
        declarations: [],
      };
      timelines.set(decl.deputy_code, timeline);
    }
    // Don't duplicate if we already have this legislature from live
    const existing = timeline.declarations.find((d) => d.legislature === decl.legislature);
    if (!existing) {
      timeline.declarations.push({
        legislature: decl.legislature,
        declaration_date: decl.declaration_date,
        source: "wayback",
        total_assets: decl.total_assets,
        total_debts: decl.total_debts,
        total_patrimony_net: decl.total_patrimony_net,
        wayback_timestamp: decl.wayback_timestamp,
      });
    }
    // Update name if wayback has it and we don't
    if (decl.deputy_name && (!timeline.name || timeline.name === "")) {
      timeline.name = decl.deputy_name;
    }
  }

  // Sort declarations by legislature and compute Efecte Càrrec
  let multiLegCount = 0;
  for (const timeline of timelines.values()) {
    timeline.declarations.sort((a, b) => a.legislature - b.legislature);

    if (timeline.declarations.length >= 2) {
      multiLegCount++;
      const earliest = timeline.declarations[0];
      const latest = timeline.declarations[timeline.declarations.length - 1];
      const change = latest.total_patrimony_net - earliest.total_patrimony_net;
      const changePct = earliest.total_patrimony_net !== 0
        ? (change / Math.abs(earliest.total_patrimony_net)) * 100
        : null;

      timeline.efecte_carrec = {
        earliest_legislature: earliest.legislature,
        latest_legislature: latest.legislature,
        earliest_net: earliest.total_patrimony_net,
        latest_net: latest.total_patrimony_net,
        change_eur: Math.round(change * 100) / 100,
        change_pct: changePct !== null ? Math.round(changePct * 10) / 10 : null,
      };
    }
  }

  const allTimelines = Array.from(timelines.values());
  console.log(`  Total deputies in merged dataset: ${allTimelines.length}`);
  console.log(`  Deputies with 2+ legislatures: ${multiLegCount}`);

  // Print top Efecte Càrrec
  const withEC = allTimelines
    .filter((t) => t.efecte_carrec)
    .sort((a, b) => Math.abs(b.efecte_carrec!.change_eur) - Math.abs(a.efecte_carrec!.change_eur));

  if (withEC.length > 0) {
    console.log(`\n  Top 10 Efecte Càrrec (by absolute change):\n`);
    for (const t of withEC.slice(0, 10)) {
      const ec = t.efecte_carrec!;
      const sign = ec.change_eur >= 0 ? "+" : "";
      console.log(
        `    ${t.name} (codi=${t.code}): ` +
          `Leg ${ec.earliest_legislature} (${formatEUR(ec.earliest_net)}) → ` +
          `Leg ${ec.latest_legislature} (${formatEUR(ec.latest_net)}) = ` +
          `${sign}${formatEUR(ec.change_eur)} EUR` +
          (ec.change_pct !== null ? ` (${sign}${ec.change_pct}%)` : "")
      );
    }
  }

  return allTimelines;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log("=== Parlament de Catalunya — Wayback Machine Declaration Scraper ===");
  console.log(`Mode: ${DRY_RUN ? "DRY RUN (10 pages)" : "FULL"}`);
  if (FILTER_LEGISLATURE) console.log(`Legislature filter: ${FILTER_LEGISLATURE}`);
  if (MAX_PAGES < Infinity) console.log(`Limit: ${MAX_PAGES} pages`);
  console.log("");

  // Step 1: Query CDX
  const cdxEntries = await queryCDX();

  // Save raw CDX for debugging
  const outDir = join(process.cwd(), "internal", "raw-political-data");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(
    join(outDir, "wayback_cdx_raw.json"),
    JSON.stringify(cdxEntries.slice(0, 100), null, 2),
    "utf-8"
  );

  // Step 2: Filter and deduplicate
  const filtered = filterCDXEntries(cdxEntries);

  // Save filtered list
  writeFileSync(
    join(outDir, "wayback_cdx_filtered.json"),
    JSON.stringify(filtered, null, 2),
    "utf-8"
  );

  // Step 3: Scrape pages
  const declarations = await scrapeWaybackPages(filtered);

  // Save raw wayback declarations
  writeFileSync(
    join(outDir, "wayback_declarations.json"),
    JSON.stringify(declarations, null, 2),
    "utf-8"
  );
  console.log(`\n  Saved ${declarations.length} wayback declarations`);

  // Step 4: Merge with live data
  const timelines = mergeWithLiveData(declarations);

  // Save merged timelines
  writeFileSync(
    join(outDir, "parlament_timelines.json"),
    JSON.stringify(timelines, null, 2),
    "utf-8"
  );

  // ----- Final summary -----
  const withMultiLeg = timelines.filter((t) => t.declarations.length >= 2);
  const withEC = timelines.filter((t) => t.efecte_carrec);

  console.log("\n=== Final Summary ===");
  console.log(`Total CDX entries found: ${cdxEntries.length}`);
  console.log(`Filtered (data-rich, deduped): ${filtered.length}`);
  console.log(`Successfully parsed: ${declarations.length}`);
  console.log(`Deputies with 2+ legislatures: ${withMultiLeg.length}`);
  console.log(`Deputies with Efecte Càrrec computed: ${withEC.length}`);
  console.log(`Output: ${join(outDir, "parlament_timelines.json")}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
