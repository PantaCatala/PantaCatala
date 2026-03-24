/**
 * scrape-congress-apify.ts
 *
 * Scrapes Spanish Congress/Senate deputy data using Apify actors.
 * Uses direct REST API calls (no MCP tools).
 *
 * Usage:
 *   npx tsx scripts/scrape-congress-apify.ts
 *   npx tsx scripts/scrape-congress-apify.ts --dry-run
 *   npx tsx scripts/scrape-congress-apify.ts --skip-integritywatch
 *   npx tsx scripts/scrape-congress-apify.ts --skip-congress
 */

import { config } from "dotenv";
import { writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";

config({ path: ".env.local" });

const APIFY_TOKEN = process.env.APIFY_API_KEY;
const BASE_URL = "https://api.apify.com/v2";
const OUTPUT_DIR = join(process.cwd(), "internal", "raw-political-data");

// --- CLI flags ---
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const SKIP_IW = args.includes("--skip-integritywatch");
const SKIP_CONGRESS = args.includes("--skip-congress");

// --- Types ---
interface CongressDeputy {
  name: string;
  party: string;
  constituency: string;
  patrimony_eur?: number;
  income_eur?: number;
  source: "integritywatch" | "congress.es";
  raw_data?: any;
}

// --- Apify helpers ---

async function runActor(actorId: string, input: any): Promise<string> {
  if (!APIFY_TOKEN) throw new Error("APIFY_API_KEY not set in .env.local");

  const url = `${BASE_URL}/acts/${actorId}/runs?token=${APIFY_TOKEN}`;
  console.log(`  Starting actor ${actorId}...`);

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to start actor ${actorId}: ${res.status} ${text}`);
  }

  const data = await res.json();
  const runId = data.data?.id;
  if (!runId) throw new Error(`No run ID returned from actor ${actorId}`);

  console.log(`  Actor run started: ${runId}`);
  return runId;
}

async function waitForRun(runId: string, maxWaitMs = 180_000): Promise<any> {
  const start = Date.now();
  console.log(`  Waiting for run ${runId} (timeout: ${maxWaitMs / 1000}s)...`);

  while (Date.now() - start < maxWaitMs) {
    const res = await fetch(`${BASE_URL}/actor-runs/${runId}?token=${APIFY_TOKEN}`);
    if (!res.ok) {
      console.warn(`  Warning: status check failed (${res.status}), retrying...`);
      await sleep(5000);
      continue;
    }

    const data = await res.json();
    const status = data.data?.status;

    if (status === "SUCCEEDED") {
      console.log(`  Run ${runId} succeeded.`);
      return data.data;
    }
    if (status === "FAILED" || status === "ABORTED" || status === "TIMED-OUT") {
      throw new Error(`Actor run ${runId} ended with status: ${status}`);
    }

    const elapsed = Math.round((Date.now() - start) / 1000);
    process.stdout.write(`\r  Status: ${status} (${elapsed}s elapsed)...`);
    await sleep(5000);
  }

  throw new Error(`Actor run ${runId} timed out after ${maxWaitMs / 1000}s`);
}

async function getDatasetItems(datasetId: string): Promise<any[]> {
  console.log(`  Fetching dataset ${datasetId}...`);
  const res = await fetch(`${BASE_URL}/datasets/${datasetId}/items?token=${APIFY_TOKEN}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch dataset ${datasetId}: ${res.status}`);
  }
  const items = await res.json();
  console.log(`  Got ${Array.isArray(items) ? items.length : 0} items from dataset.`);
  return Array.isArray(items) ? items : [];
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// --- Phase 1: Integrity Watch Spain ---

async function scrapeIntegrityWatch(): Promise<CongressDeputy[]> {
  console.log("\n=== Phase 1: Integrity Watch Spain ===");
  console.log("URL: https://integritywatch.es/congreso");
  console.log("Actor: apify/web-scraper (Puppeteer — SPA needs JS rendering)");

  const pageFunction = `
async function pageFunction(context) {
  const { page, request, log } = context;

  log.info('Waiting for page to fully load...');
  await page.waitForTimeout(8000);

  // Try to find deputy data in the DOM
  // Integrity Watch uses D3/Angular, data may be in various forms
  const deputies = await page.evaluate(() => {
    const results = [];

    // Strategy 1: Look for deputy cards/rows
    const cards = document.querySelectorAll('.deputy-card, .member-card, .person-card, [class*="deputy"], [class*="member"], tr[class*="row"]');
    if (cards.length > 0) {
      cards.forEach(card => {
        results.push({
          name: card.querySelector('[class*="name"], .name, h3, h4, td:first-child')?.textContent?.trim() || '',
          party: card.querySelector('[class*="party"], .party, td:nth-child(2)')?.textContent?.trim() || '',
          constituency: card.querySelector('[class*="constituency"], [class*="circunscripcion"], td:nth-child(3)')?.textContent?.trim() || '',
          patrimony_text: card.querySelector('[class*="patrimony"], [class*="patrimonio"], td:nth-child(4)')?.textContent?.trim() || '',
          income_text: card.querySelector('[class*="income"], [class*="ingreso"], td:nth-child(5)')?.textContent?.trim() || '',
        });
      });
    }

    // Strategy 2: Look for data in window/global scope (common in SPAs)
    if (results.length === 0) {
      const scripts = document.querySelectorAll('script');
      scripts.forEach(s => {
        const text = s.textContent || '';
        if (text.includes('diputad') || text.includes('congress') || text.includes('patrimoni')) {
          // Try to extract JSON data embedded in scripts
          const jsonMatch = text.match(/\\[\\s*\\{[^\\]]*"name"[^\\]]*\\}\\s*\\]/);
          if (jsonMatch) {
            try {
              const parsed = JSON.parse(jsonMatch[0]);
              parsed.forEach(item => results.push(item));
            } catch(e) {}
          }
        }
      });
    }

    // Strategy 3: Grab the full page text for analysis
    if (results.length === 0) {
      results.push({
        _debug: true,
        title: document.title,
        bodyTextSample: document.body?.innerText?.substring(0, 5000) || '',
        allClassNames: [...new Set([...document.querySelectorAll('*')].slice(0, 500).map(el => el.className).filter(Boolean))].slice(0, 100),
      });
    }

    return results;
  });

  return deputies;
}`;

  const input: any = {
    startUrls: [{ url: "https://integritywatch.es/congreso" }],
    pageFunction,
    proxyConfiguration: { useApifyProxy: true },
    waitUntil: "networkidle2",
    maxRequestsPerCrawl: DRY_RUN ? 1 : 5,
  };

  try {
    const runId = await runActor("apify/web-scraper", input);
    const run = await waitForRun(runId);
    const items = await getDatasetItems(run.defaultDatasetId);

    if (!items.length) {
      console.log("  No items returned from Integrity Watch.");
      return [];
    }

    // Check if we got debug data (no real deputies found)
    if (items[0]?._debug || items[0]?.[0]?._debug) {
      console.log("  Got debug data (page structure captured but no deputy data found).");
      const debugPath = join(OUTPUT_DIR, "integritywatch_debug.json");
      writeFileSync(debugPath, JSON.stringify(items, null, 2));
      console.log(`  Debug data saved to ${debugPath}`);
      return [];
    }

    // Parse into CongressDeputy format
    const deputies: CongressDeputy[] = [];
    const rawItems = items.flat();

    for (const item of rawItems) {
      if (!item.name && !item.nombre) continue;

      const parseEur = (s: string | undefined): number | undefined => {
        if (!s) return undefined;
        const cleaned = s.replace(/[^\d.,]/g, "").replace(/\./g, "").replace(",", ".");
        const val = parseFloat(cleaned);
        return isNaN(val) ? undefined : val;
      };

      deputies.push({
        name: (item.name || item.nombre || "").trim(),
        party: (item.party || item.partido || item.grupo || "").trim(),
        constituency: (item.constituency || item.circunscripcion || "").trim(),
        patrimony_eur: parseEur(item.patrimony_text || item.patrimonio),
        income_eur: parseEur(item.income_text || item.ingresos),
        source: "integritywatch",
        raw_data: item,
      });
    }

    console.log(`  Parsed ${deputies.length} deputies from Integrity Watch.`);
    return deputies;
  } catch (err: any) {
    console.error(`  Phase 1 failed: ${err.message}`);
    return [];
  }
}

// --- Phase 2: Congress.es ---

async function scrapeCongress(): Promise<CongressDeputy[]> {
  console.log("\n=== Phase 2: Congress.es ===");
  console.log("URL: https://www.congreso.es/busqueda-de-diputados");
  console.log("Actor: apify/web-scraper (Puppeteer for anti-bot handling)");

  const pageFunction = `
async function pageFunction(context) {
  const { page, request, log, enqueueLinks } = context;

  log.info('Navigating to deputy search page...');
  await page.waitForTimeout(5000);

  // Try to find the deputy listing
  const deputies = await page.evaluate(() => {
    const results = [];

    // Congress.es uses Liferay CMS; deputies are typically in a list/table
    const rows = document.querySelectorAll(
      '.listado-diputados li, .diputado, [class*="diputado"], .resultado-busqueda li, .listado li, article, .portlet-body li'
    );

    if (rows.length > 0) {
      rows.forEach(row => {
        const nameEl = row.querySelector('a, .nombre-diputado, h3, h4, strong');
        const partyEl = row.querySelector('.grupo-parlamentario, .partido, [class*="grupo"], small');
        const constEl = row.querySelector('.circunscripcion, [class*="circunscripcion"]');
        const link = row.querySelector('a')?.href || '';

        if (nameEl?.textContent?.trim()) {
          results.push({
            name: nameEl.textContent.trim(),
            party: partyEl?.textContent?.trim() || '',
            constituency: constEl?.textContent?.trim() || '',
            profile_url: link,
          });
        }
      });
    }

    // Fallback: grab all links that look like deputy profiles
    if (results.length === 0) {
      const links = document.querySelectorAll('a[href*="diputado"], a[href*="/busqueda-de-diputados"]');
      links.forEach(a => {
        const text = a.textContent?.trim();
        if (text && text.length > 3 && !text.includes('Buscar')) {
          results.push({
            name: text,
            party: '',
            constituency: '',
            profile_url: a.href,
          });
        }
      });
    }

    // Debug fallback
    if (results.length === 0) {
      results.push({
        _debug: true,
        title: document.title,
        url: window.location.href,
        bodyTextSample: document.body?.innerText?.substring(0, 5000) || '',
      });
    }

    return results;
  });

  return deputies;
}`;

  const input: any = {
    startUrls: [{ url: "https://www.congreso.es/busqueda-de-diputados" }],
    pageFunction,
    proxyConfiguration: { useApifyProxy: true },
    waitUntil: "networkidle2",
    maxRequestsPerCrawl: DRY_RUN ? 1 : 3,
  };

  try {
    const runId = await runActor("apify/web-scraper", input);
    const run = await waitForRun(runId);
    const items = await getDatasetItems(run.defaultDatasetId);

    if (!items.length) {
      console.log("  No items returned from Congress.es.");
      return [];
    }

    // Check debug data
    if (items[0]?._debug || items[0]?.[0]?._debug) {
      console.log("  Got debug data (page structure captured but no deputy data found).");
      const debugPath = join(OUTPUT_DIR, "congress_debug.json");
      writeFileSync(debugPath, JSON.stringify(items, null, 2));
      console.log(`  Debug data saved to ${debugPath}`);
      return [];
    }

    const deputies: CongressDeputy[] = [];
    const rawItems = items.flat();

    for (const item of rawItems) {
      if (!item.name) continue;
      deputies.push({
        name: item.name.trim(),
        party: (item.party || "").trim(),
        constituency: (item.constituency || "").trim(),
        source: "congress.es",
        raw_data: item,
      });
    }

    console.log(`  Parsed ${deputies.length} deputies from Congress.es.`);
    return deputies;
  } catch (err: any) {
    console.error(`  Phase 2 failed: ${err.message}`);
    return [];
  }
}

// --- Main ---

async function main() {
  console.log("=== Congress Deputy Scraper (Apify) ===");
  console.log(`Flags: dry-run=${DRY_RUN}, skip-iw=${SKIP_IW}, skip-congress=${SKIP_CONGRESS}`);

  if (!APIFY_TOKEN) {
    console.error("ERROR: APIFY_API_KEY not found in .env.local");
    process.exit(1);
  }
  console.log(`Apify token: ${APIFY_TOKEN.substring(0, 12)}...`);

  // Ensure output directory exists
  if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const allDeputies: CongressDeputy[] = [];

  // Phase 1: Integrity Watch
  if (!SKIP_IW) {
    const iwDeputies = await scrapeIntegrityWatch();
    allDeputies.push(...iwDeputies);
  } else {
    console.log("\n=== Phase 1: Skipped (--skip-integritywatch) ===");
  }

  // Phase 2: Congress.es
  if (!SKIP_CONGRESS) {
    const congressDeputies = await scrapeCongress();
    // Only add congress.es deputies if IW didn't already provide them
    if (allDeputies.length === 0) {
      allDeputies.push(...congressDeputies);
    } else {
      // Merge: add congress.es deputies not already in IW data
      const existingNames = new Set(allDeputies.map((d) => d.name.toLowerCase()));
      const newFromCongress = congressDeputies.filter(
        (d) => !existingNames.has(d.name.toLowerCase())
      );
      console.log(
        `  ${newFromCongress.length} new deputies from Congress.es (not in Integrity Watch).`
      );
      allDeputies.push(...newFromCongress);
    }
  } else {
    console.log("\n=== Phase 2: Skipped (--skip-congress) ===");
  }

  // Save results
  console.log("\n=== Summary ===");
  console.log(`Total deputies collected: ${allDeputies.length}`);

  const withPatrimony = allDeputies.filter((d) => d.patrimony_eur !== undefined);
  const withIncome = allDeputies.filter((d) => d.income_eur !== undefined);
  console.log(`  With patrimony data: ${withPatrimony.length}`);
  console.log(`  With income data: ${withIncome.length}`);

  const bySrc = allDeputies.reduce(
    (acc, d) => {
      acc[d.source] = (acc[d.source] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );
  console.log(`  By source: ${JSON.stringify(bySrc)}`);

  if (allDeputies.length > 0) {
    const outPath = join(OUTPUT_DIR, "congress_deputies.json");
    writeFileSync(outPath, JSON.stringify(allDeputies, null, 2));
    console.log(`\nSaved to ${outPath}`);
  } else {
    console.log(
      "\nNo deputies collected. Check debug files in internal/raw-political-data/ for page structure info."
    );
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
