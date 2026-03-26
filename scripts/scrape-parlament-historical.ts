/**
 * scrape-parlament-historical.ts
 *
 * Scrapes parliamentary groups and deputy lists from ALL historical legislatures
 * directly from parlament.cat (which supports ?p_legislatura=N).
 *
 * No Wayback Machine needed — the site itself serves historical data.
 *
 * Usage:
 *   npx tsx scripts/scrape-parlament-historical.ts
 *   npx tsx scripts/scrape-parlament-historical.ts --dry-run
 *   npx tsx scripts/scrape-parlament-historical.ts --legislature=13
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
  deputies: HistoricalDeputy[];
}

// Same mapping as scrape-parlament-declarations.ts
const GRUP_TO_PARTY: Array<[RegExp, string]> = [
  [/socialistes|socialista/i, 'PSC'],
  [/junts\s+pel\s+s[ií]/i, 'Junts'],
  [/junts/i, 'Junts'],
  [/esquerra\s+republicana/i, 'ERC'],
  [/candidatura\s+d.unitat\s+popular|cup/i, 'CUP'],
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

function cleanName(raw: string): string {
  return raw
    .replace(/^(M\.\s*H\.\s*Sra?\.\s*|I\.\s*Sra?\.\s*|H\.\s*Sra?\.\s*|Sra?\.\s*|Il·lma\.\s*Sra?\.\s*)/i, '')
    .trim();
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const legFlag = args.find(a => a.startsWith('--legislature='));
const FILTER_LEG = legFlag ? parseInt(legFlag.split('=')[1], 10) : null;
const DELAY_MS = 500;
const OUT_DIR = join(process.cwd(), 'internal', 'raw-political-data');

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchPage(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buffer = await res.arrayBuffer();
  return new TextDecoder('iso-8859-1').decode(buffer);
}

// ---------------------------------------------------------------------------
// Scrape a single legislature
// ---------------------------------------------------------------------------

async function scrapeLegislature(leg: number): Promise<HistoricalDeputy[]> {
  const url = `https://www.parlament.cat/web/composicio/ple-parlament/index.html?p_legislatura=${leg}`;
  console.log(`  Fetching leg ${leg}...`);
  const html = await fetchPage(url);
  const $ = cheerio.load(html);

  const deputies: HistoricalDeputy[] = [];

  // Same structure as current legislature:
  // Group sections: <a id="ptcpodXXX">Grup Parlamentari ...</a>
  // Deputies inside <div id="podXXX"> with <h2><a href="...p_codi=...">Name</a></h2>
  // Per-deputy party: <p class="marg-1">Grup Parlamentari ...</p>

  // Build group div → party mapping
  const groupDivParty = new Map<string, string>();
  $('a[id^="ptcpod"]').each((_, el) => {
    const text = $(el).text().trim();
    if (/grup\s+parlamentari|grup\s+mixt/i.test(text)) {
      const id = $(el).attr('id')?.replace('ptc', '') || '';
      if (id) {
        groupDivParty.set(id, matchPartyFromGroup(text));
      }
    }
  });

  // Extract deputies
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
      const container = $(el).closest('div');
      container.find('p').each((_, p) => {
        const pText = $(p).text().trim();
        if (/grup\s+parlamentari|grup\s+mixt/i.test(pText)) {
          party = matchPartyFromGroup(pText);
        }
      });
    }

    deputies.push({ code, name, party });
  });

  return deputies;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== Parlament de Catalunya — Historical Groups Scraper ===');
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN' : 'FULL'}`);
  if (FILTER_LEG) console.log(`Legislature filter: ${FILTER_LEG}`);
  console.log('');

  mkdirSync(OUT_DIR, { recursive: true });

  // Legislatures 6-14 (15 is the current one, already scraped)
  const legislatures = FILTER_LEG ? [FILTER_LEG] : [6, 7, 8, 9, 10, 11, 12, 13, 14];
  const allGroups: LegislatureGroup[] = [];

  for (const leg of legislatures) {
    try {
      const deputies = await scrapeLegislature(leg);
      const withParty = deputies.filter(d => d.party !== 'NA').length;
      console.log(`  Leg ${leg}: ${deputies.length} deputies (${withParty} with party)`);

      if (DRY_RUN && deputies.length > 0) {
        console.log(`    Sample: ${deputies[0].name} [${deputies[0].party}], ${deputies[1]?.name} [${deputies[1]?.party}]`);
      }

      allGroups.push({ legislature: leg, deputies });
      await sleep(DELAY_MS);
    } catch (err: any) {
      console.error(`  Error for legislature ${leg}: ${err.message}`);
    }
  }

  // Save
  const outPath = join(OUT_DIR, 'parlament_historical_groups.json');
  if (!DRY_RUN) {
    writeFileSync(outPath, JSON.stringify(allGroups, null, 2), 'utf-8');
    console.log(`\nSaved to ${outPath}`);
  }

  // Summary
  console.log('\n=== Summary ===');
  const allCodes = new Set<number>();
  for (const g of allGroups) {
    for (const d of g.deputies) allCodes.add(d.code);
  }
  console.log(`Total unique deputies across all legislatures: ${allCodes.size}`);

  // Party distribution across all legislatures
  const partyCount = new Map<string, number>();
  for (const g of allGroups) {
    for (const d of g.deputies) {
      partyCount.set(d.party, (partyCount.get(d.party) || 0) + 1);
    }
  }
  console.log('\nParty distribution (all legislatures):');
  for (const [party, count] of [...partyCount.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${party}: ${count}`);
  }

  console.log('\nDone.');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
