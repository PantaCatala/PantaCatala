/**
 * scrape-parlament-all-legislatures.ts
 *
 * Scrapes parliamentary groups and deputy declarations from ALL legislatures
 * via the Wayback Machine. Covers legislatures VI (1999) through XIV (2024).
 *
 * Two phases:
 * A) Deputy lists + parliamentary groups per legislature
 * B) Wealth declarations for each deputy found
 *
 * Usage:
 *   npx tsx scripts/scrape-parlament-all-legislatures.ts
 *   npx tsx scripts/scrape-parlament-all-legislatures.ts --dry-run
 *   npx tsx scripts/scrape-parlament-all-legislatures.ts --phase=groups
 *   npx tsx scripts/scrape-parlament-all-legislatures.ts --phase=declarations
 *   npx tsx scripts/scrape-parlament-all-legislatures.ts --legislature=13
 *   npx tsx scripts/scrape-parlament-all-legislatures.ts --limit=5
 */

import * as cheerio from 'cheerio';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface HistoricalDeputy {
  code: number;
  name: string;
  party: string;
}

interface LegislatureGroup {
  legislature: number;
  wayback_timestamp: string;
  deputies: HistoricalDeputy[];
}

interface CDXResult {
  timestamp: string;
  original: string;
  statuscode: string;
  length: string;
}

// Reuse parliament group mapping — order matters for specificity
const GRUP_TO_PARTY: Array<[RegExp, string]> = [
  [/socialistes|socialista/i, 'PSC'],
  [/junts\s+pel\s+s[ií]/i, 'Junts'],
  [/junts/i, 'Junts'],
  [/esquerra\s+republicana/i, 'ERC'],
  [/candidatura\s+d.unitat\s+popular|cup/i, 'CUP'],  // Before "popular"
  [/partit\s+popular|popular\s+de\s+catalunya/i, 'PP'],
  [/vox/i, 'VOX'],
  [/com[úu]|en\s+com[úu]/i, 'Comuns'],
  [/alian[çc]a\s+catalana/i, 'Aliança Catalana'],
  [/ciutadans|ciudadanos/i, 'Cs'],
  [/mixt/i, 'Mixt'],
  [/converg[èe]ncia/i, 'CiU'],
  [/iniciativa|icv|verds/i, 'ICV'],
  [/pdecat|dem[oò]crata/i, 'PDeCAT'],
];

function matchPartyFromGroup(groupName: string): string {
  for (const [pattern, party] of GRUP_TO_PARTY) {
    if (pattern.test(groupName)) return party;
  }
  return 'NA';
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const phaseFlag = args.find(a => a.startsWith('--phase='));
const PHASE = phaseFlag ? phaseFlag.split('=')[1] : 'all';
const legFlag = args.find(a => a.startsWith('--legislature='));
const FILTER_LEG = legFlag ? parseInt(legFlag.split('=')[1], 10) : null;
const limitFlag = args.find(a => a.startsWith('--limit='));
const LIMIT = limitFlag ? parseInt(limitFlag.split('=')[1], 10) : Infinity;

const DELAY_MS = 3000; // Conservative: Wayback rate-limits aggressively
const OUT_DIR = join(process.cwd(), 'internal', 'raw-political-data');

// Legislature dates for CDX queries (approximate year ranges)
const LEGISLATURE_YEARS: Record<number, { from: string; to: string }> = {
  6:  { from: '1999', to: '2003' },
  7:  { from: '2003', to: '2006' },
  8:  { from: '2006', to: '2010' },
  9:  { from: '2010', to: '2012' },
  10: { from: '2012', to: '2015' },
  11: { from: '2015', to: '2017' },
  12: { from: '2017', to: '2018' },
  13: { from: '2018', to: '2021' },
  14: { from: '2021', to: '2024' },
};

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function cleanName(raw: string): string {
  return raw
    .replace(/^(M\.\s*H\.\s*Sra?\.\s*|I\.\s*Sra?\.\s*|H\.\s*Sra?\.\s*|Sra?\.\s*)/i, '')
    .trim();
}

// ---------------------------------------------------------------------------
// CDX API
// ---------------------------------------------------------------------------

async function queryCDX(url: string, from?: string, to?: string): Promise<CDXResult[]> {
  const cdxUrl = new URL('https://web.archive.org/cdx/search/cdx');
  cdxUrl.searchParams.set('url', url);
  cdxUrl.searchParams.set('output', 'json');
  cdxUrl.searchParams.set('fl', 'timestamp,original,statuscode,length');
  cdxUrl.searchParams.set('filter', 'statuscode:200');
  if (from) cdxUrl.searchParams.set('from', from);
  if (to) cdxUrl.searchParams.set('to', to);

  let res: Response;
  for (let attempt = 0; attempt < 3; attempt++) {
    res = await fetch(cdxUrl.toString());
    if (res.ok) break;
    if (res.status === 429 || res.status === 503) {
      const wait = (attempt + 1) * 10000;
      console.log(`    Rate limited (${res.status}), waiting ${wait / 1000}s...`);
      await sleep(wait);
      continue;
    }
    throw new Error(`CDX HTTP ${res.status}`);
  }
  if (!res!.ok) throw new Error(`CDX HTTP ${res!.status} after retries`);

  const data = await res!.json();
  if (!Array.isArray(data) || data.length < 2) return [];

  // First row is headers
  return data.slice(1).map((row: string[]) => ({
    timestamp: row[0],
    original: row[1],
    statuscode: row[2],
    length: row[3],
  }));
}

async function fetchWithRetry(url: string, maxRetries = 2): Promise<Response> {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) return res;
      if ((res.status === 503 || res.status === 429) && attempt < maxRetries) {
        const wait = (attempt + 1) * 5000;
        console.log(`    HTTP ${res.status}, retrying in ${wait / 1000}s...`);
        await sleep(wait);
        continue;
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err: any) {
      if (err.name === 'AbortError' && attempt < maxRetries) {
        console.log(`    Timeout, retrying...`);
        await sleep(3000);
        continue;
      }
      if (attempt < maxRetries) {
        await sleep(3000);
        continue;
      }
      throw err;
    }
  }
  throw new Error("Max retries exceeded");
}

async function fetchWaybackPage(timestamp: string, url: string): Promise<string> {
  // Use non-raw URL (without id_) — Wayback serves the page with its toolbar
  // but the HTML content is intact and properly decoded
  const waybackUrl = `https://web.archive.org/web/${timestamp}/${url}`;
  const res = await fetchWithRetry(waybackUrl);
  // Let fetch handle content-encoding (gzip etc.)
  return await res.text();
}

// ---------------------------------------------------------------------------
// Phase A: Scrape deputy lists + parliamentary groups per legislature
// ---------------------------------------------------------------------------

async function scrapeHistoricalGroups(): Promise<LegislatureGroup[]> {
  console.log('=== Phase A: Scrape Historical Parliamentary Groups ===\n');

  const targetUrl = 'https://www.parlament.cat/web/composicio/ple-parlament/index.html';
  const allGroups: LegislatureGroup[] = [];

  const legislatures = FILTER_LEG ? [FILTER_LEG] : [6, 7, 8, 9, 10, 11, 12, 13, 14];

  for (const leg of legislatures) {
    const years = LEGISLATURE_YEARS[leg];
    if (!years) {
      console.log(`  Legislature ${leg}: no year range defined, skipping`);
      continue;
    }

    console.log(`\n--- Legislature ${leg} (${years.from}-${years.to}) ---`);

    // Find CDX snapshots of the ple page
    try {
      const cdxResults = await queryCDX(targetUrl, years.from, years.to);
      console.log(`  Found ${cdxResults.length} CDX snapshots`);

      if (cdxResults.length === 0) continue;

      // Pick a MID-legislature snapshot (not the last — legislature may have ended)
      // Filter for >10KB and pick the one closest to the middle of the year range
      const goodSnapshots = cdxResults.filter(r => parseInt(r.length, 10) > 10000);
      if (goodSnapshots.length === 0) {
        console.log(`  No snapshots >10KB — trying the most recent anyway`);
      }
      const pool = goodSnapshots.length > 0 ? goodSnapshots : cdxResults;
      // Pick the middle snapshot for best coverage
      const best = pool[Math.floor(pool.length / 2)];

      console.log(`  Using snapshot: ${best.timestamp} (${best.length} bytes)`);

      if (DRY_RUN) {
        console.log(`  [DRY-RUN] Would fetch: web.archive.org/web/${best.timestamp}id_/${targetUrl}`);
        continue;
      }

      // Fetch the page
      const html = await fetchWaybackPage(best.timestamp, targetUrl);
      const $ = cheerio.load(html);

      // Parse groups and deputies — same pattern as live site:
      // 1) Build group div→party map from <a id="ptcpodXXX">
      // 2) For each <h2 a[href*=p_codi]>, find party via containing div or nearby <p>
      const deputies: HistoricalDeputy[] = [];

      // Step 1: Map group section divs to parties
      const groupDivParty = new Map<string, string>();
      $('a[id^="ptcpod"]').each((_, el) => {
        const text = $(el).text().trim();
        if (/grup\s+parlamentari|grup\s+mixt/i.test(text)) {
          const id = $(el).attr('id')?.replace('ptc', '') || '';
          if (id) groupDivParty.set(id, matchPartyFromGroup(text));
        }
      });
      console.log(`  Found ${groupDivParty.size} group sections`);

      // Step 2: Extract deputies from h2 links
      $('h2 a[href*="p_codi"]').each((_, el) => {
        const href = $(el).attr('href') || '';
        const match = href.match(/p_codi=(\d+)/);
        if (!match) return;
        const code = parseInt(match[1], 10);
        const rawName = $(el).text().trim();
        const name = cleanName(rawName);
        if (!name || deputies.some(d => d.code === code)) return;

        let party = 'NA';
        // Method A: check containing group div
        for (const [divId, divParty] of groupDivParty) {
          if ($(el).closest(`#${divId}`).length) {
            party = divParty;
            break;
          }
        }
        // Method B: nearby <p> with group text
        if (party === 'NA') {
          $(el).closest('div').find('p').each((_, p) => {
            const pText = $(p).text().trim();
            if (/grup\s+parlamentari|grup\s+mixt/i.test(pText)) {
              party = matchPartyFromGroup(pText);
            }
          });
        }
        deputies.push({ code, name, party });
      });

      // Fallback: scan all a[href*=p_codi] if h2 approach found few
      if (deputies.length < 50) {
        console.log(`  h2-based extraction found ${deputies.length}, trying broader scan...`);
        const seen = new Set(deputies.map(d => d.code));
        $('a[href*="p_codi"]').each((_, el) => {
          const href = $(el).attr('href') || '';
          const match = href.match(/p_codi=(\d+)/);
          if (!match) return;
          const code = parseInt(match[1], 10);
          if (seen.has(code)) return;
          seen.add(code);
          const rawName = $(el).text().trim();
          const name = cleanName(rawName);
          if (name && name.length > 3) deputies.push({ code, name, party: 'NA' });
        });
      }

      console.log(`  Found ${deputies.length} deputies (${deputies.filter(d => d.party !== 'NA').length} with party)`);

      allGroups.push({
        legislature: leg,
        wayback_timestamp: best.timestamp,
        deputies,
      });

      await sleep(DELAY_MS);
    } catch (err: any) {
      console.error(`  Error for legislature ${leg}: ${err.message}`);
    }
  }

  return allGroups;
}

// ---------------------------------------------------------------------------
// Phase B: Scrape declarations for historical deputies
// (Reuses the declaration parser from scrape-parlament-declarations.ts)
// ---------------------------------------------------------------------------

/** Parse EUR string: "39.366,20 €" → 39366.20 */
function parseEUR(text: string): number {
  const cleaned = text
    .replace(/&nbsp;/gi, '')
    .replace(/[€\s\u00a0]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  return parseFloat(cleaned) || 0;
}

interface SimpleDeclaration {
  deputy_code: number;
  deputy_name: string;
  legislature: number;
  wayback_timestamp: string;
  declaration_date: string;
  total_assets: number;
  total_debts: number;
  total_patrimony_net: number;
}

async function scrapeHistoricalDeclarations(groups: LegislatureGroup[]): Promise<SimpleDeclaration[]> {
  console.log('\n=== Phase B: Scrape Historical Declarations ===\n');

  const allDeclarations: SimpleDeclaration[] = [];

  // Collect all unique deputy codes across legislatures
  const deputyLegs: { code: number; name: string; leg: number }[] = [];
  for (const group of groups) {
    for (const dep of group.deputies) {
      deputyLegs.push({ code: dep.code, name: dep.name, leg: group.legislature });
    }
  }

  console.log(`Total deputy-legislature combinations to check: ${deputyLegs.length}`);
  let count = 0;

  for (const { code, name, leg } of deputyLegs) {
    if (count >= LIMIT) {
      console.log(`  Reached limit of ${LIMIT} declarations`);
      break;
    }

    const declUrl =
      `https://www.parlament.cat/web/composicio/diputats-fitxa/declaracions-bens/index.html` +
      `?p_codi=${code}&p_legislatura=${leg}`;

    try {
      // Find CDX snapshot for this declaration page
      const years = LEGISLATURE_YEARS[leg];
      if (!years) continue;

      const cdxResults = await queryCDX(declUrl, years.from, String(parseInt(years.to, 10) + 1));

      // Filter for pages >6KB (contain actual data)
      const goodResults = cdxResults.filter(r => parseInt(r.length, 10) > 6000);
      if (goodResults.length === 0) continue;

      const best = goodResults[goodResults.length - 1]; // Most recent

      if (DRY_RUN) {
        console.log(`  [DRY-RUN] Would fetch declaration for ${name} (leg ${leg}): ${best.timestamp}`);
        count++;
        continue;
      }

      console.log(`  [${count + 1}] ${name} (leg ${leg}) — ${best.timestamp}...`);

      const html = await fetchWaybackPage(best.timestamp, declUrl);
      const $ = cheerio.load(html);

      // Extract basic totals from the declaration page
      const bodyText = $('body').text();
      if (bodyText.includes('No hi ha dades a mostrar')) continue;

      // Extract declaration date
      let declarationDate = '';
      $('h2.titol_caixa span, h2.titol_caixa').each((_, el) => {
        const t = $(el).text();
        const m = t.match(/Declaració de béns\s*\(([^)]+)\)/i);
        if (m) declarationDate = m[1].trim();
      });

      if (!declarationDate) continue;

      // Sum real estate totals
      let totalRealEstate = 0;
      $('h3, h4').each((_, heading) => {
        if (!/b[ée]ns\s+immobles/i.test($(heading).text())) return;
        const table = $(heading).nextAll('table').first();
        table.find('tbody tr').each((_, row) => {
          const cells = $(row).find('td');
          if (cells.length >= 6) {
            totalRealEstate += parseEUR($(cells[5]).text().trim());
          }
        });
      });

      // Sum financial assets
      let totalFinancial = 0;
      $('h3, h4').each((_, heading) => {
        if (!/capital\s+mobiliari/i.test($(heading).text())) return;
        let sibling = $(heading).next();
        while (sibling.length && !sibling.is('h3, h4')) {
          const text = sibling.text();
          const matches = text.match(/([0-9]+(?:\.[0-9]{3})*(?:,[0-9]+)?)\s*(?:&nbsp;)?\s*€/g);
          if (matches) {
            for (const m of matches) {
              totalFinancial += parseEUR(m);
            }
          }
          sibling = sibling.next();
        }
      });

      // Sum debts
      let totalDebts = 0;
      $('h3, h4').each((_, heading) => {
        if (!/pr[eé]stecs|cr[eè]dits/i.test($(heading).text())) return;
        const table = $(heading).nextAll('table').first();
        table.find('tbody tr').each((_, row) => {
          const cells = $(row).find('td');
          if (cells.length >= 2) {
            totalDebts += parseEUR($(cells[cells.length - 1]).text().trim());
          }
        });
      });

      const totalAssets = totalRealEstate + totalFinancial;
      const totalNet = totalAssets - totalDebts;

      allDeclarations.push({
        deputy_code: code,
        deputy_name: name,
        legislature: leg,
        wayback_timestamp: best.timestamp,
        declaration_date: declarationDate,
        total_assets: Math.round(totalAssets * 100) / 100,
        total_debts: Math.round(totalDebts * 100) / 100,
        total_patrimony_net: Math.round(totalNet * 100) / 100,
      });

      console.log(`    → ${declarationDate} | assets: ${totalAssets.toLocaleString('ca-ES')} EUR`);
      count++;

      await sleep(DELAY_MS);
    } catch (err: any) {
      // Silently skip failures
    }
  }

  return allDeclarations;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== Parlament de Catalunya — All Legislatures Scraper ===');
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN' : 'FULL'}`);
  console.log(`Phase: ${PHASE}`);
  if (FILTER_LEG) console.log(`Legislature filter: ${FILTER_LEG}`);
  if (LIMIT < Infinity) console.log(`Declaration limit: ${LIMIT}`);
  console.log('');

  mkdirSync(OUT_DIR, { recursive: true });

  // Phase A: Groups
  let groups: LegislatureGroup[] = [];

  if (PHASE === 'all' || PHASE === 'groups') {
    groups = await scrapeHistoricalGroups();

    const groupsPath = join(OUT_DIR, 'parlament_historical_groups.json');
    if (!DRY_RUN) {
      writeFileSync(groupsPath, JSON.stringify(groups, null, 2), 'utf-8');
      console.log(`\nSaved historical groups to ${groupsPath}`);
    }

    // Summary
    console.log('\n=== Groups Summary ===');
    for (const g of groups) {
      const withParty = g.deputies.filter(d => d.party !== 'NA').length;
      console.log(`  Leg ${g.legislature}: ${g.deputies.length} deputies (${withParty} with party)`);
    }
  }

  // Phase B: Declarations
  if (PHASE === 'all' || PHASE === 'declarations') {
    // If we didn't just scrape groups, try to load from file
    if (groups.length === 0) {
      const groupsPath = join(OUT_DIR, 'parlament_historical_groups.json');
      if (existsSync(groupsPath)) {
        groups = JSON.parse(readFileSync(groupsPath, 'utf-8'));
        console.log(`\nLoaded ${groups.length} legislature groups from file`);
      } else {
        console.log('\nNo historical groups data — run with --phase=groups first');
        return;
      }
    }

    const declarations = await scrapeHistoricalDeclarations(groups);

    if (!DRY_RUN && declarations.length > 0) {
      // Merge with existing wayback declarations
      const waybackPath = join(OUT_DIR, 'wayback_declarations.json');
      let existing: any[] = [];
      if (existsSync(waybackPath)) {
        existing = JSON.parse(readFileSync(waybackPath, 'utf-8'));
      }

      // Dedup by deputy_code + legislature
      const seen = new Set(existing.map((d: any) => `${d.deputy_code}-${d.legislature}`));
      const newDecls = declarations.filter(d => !seen.has(`${d.deputy_code}-${d.legislature}`));

      const merged = [...existing, ...newDecls];
      writeFileSync(waybackPath, JSON.stringify(merged, null, 2), 'utf-8');
      console.log(`\nAdded ${newDecls.length} new declarations (total: ${merged.length})`);
    }

    console.log(`\n=== Declarations Summary ===`);
    console.log(`  Total scraped: ${declarations.length}`);

    // By legislature
    const byLeg = new Map<number, number>();
    for (const d of declarations) {
      byLeg.set(d.legislature, (byLeg.get(d.legislature) || 0) + 1);
    }
    for (const [leg, count] of [...byLeg.entries()].sort()) {
      console.log(`  Leg ${leg}: ${count} declarations`);
    }
  }

  console.log('\nDone.');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
