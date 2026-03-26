/**
 * fetch-elected-officials.ts
 *
 * Downloads elected officials data from two sources:
 * 1. Transparència Catalunya SODA API (dataset m5nd-xjza) — local elected officials
 * 2. Diputació de Barcelona API — Barcelona province elected officials
 *
 * Usage:
 *   npx tsx scripts/fetch-elected-officials.ts
 *   npx tsx scripts/fetch-elected-officials.ts --dry-run
 *   npx tsx scripts/fetch-elected-officials.ts --source=soda
 *   npx tsx scripts/fetch-elected-officials.ts --source=diba
 */

import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const sourceFlag = args.find(a => a.startsWith('--source='));
const SOURCE = sourceFlag ? sourceFlag.split('=')[1] : 'all';

const OUT_DIR = join(process.cwd(), 'internal', 'raw-political-data');
const DELAY_MS = 200;

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Source 1: Transparència Catalunya SODA API
// ---------------------------------------------------------------------------

async function fetchSODAElectedOfficials(): Promise<any[]> {
  console.log('=== Fetching elected officials from Transparència Catalunya (SODA) ===');

  const baseUrl = 'https://analisi.transparenciacatalunya.cat/resource/m5nd-xjza.json';
  const allRecords: any[] = [];
  const pageSize = 10000;
  let offset = 0;

  while (true) {
    const url = `${baseUrl}?$limit=${pageSize}&$offset=${offset}&$order=:id`;
    console.log(`  Fetching offset=${offset}...`);

    try {
      const res = await fetch(url);
      if (!res.ok) {
        console.error(`  HTTP ${res.status} — stopping pagination`);
        break;
      }

      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        console.log(`  No more records at offset=${offset}`);
        break;
      }

      allRecords.push(...data);
      console.log(`  Got ${data.length} records (total: ${allRecords.length})`);

      if (data.length < pageSize) break; // Last page
      offset += pageSize;
      await sleep(DELAY_MS);
    } catch (err: any) {
      console.error(`  Error: ${err.message}`);
      break;
    }
  }

  console.log(`  Total SODA elected officials: ${allRecords.length}`);
  return allRecords;
}

// ---------------------------------------------------------------------------
// Source 2: Diputació de Barcelona API
// ---------------------------------------------------------------------------

async function fetchDibaElectedOfficials(): Promise<any[]> {
  console.log('\n=== Fetching elected officials from Diputació de Barcelona ===');

  // DIBA API: fetch first page to see structure, then limit to avoid OOM
  const baseUrl = 'https://do.diba.cat/api/dataset/electes/format/json';
  const allRecords: any[] = [];
  const MAX_PAGES = 100; // Safety limit
  let page = 1;

  while (page <= MAX_PAGES) {
    const url = `${baseUrl}?pag=${page}`;
    console.log(`  Fetching page ${page}...`);

    try {
      const res = await fetch(url);
      if (!res.ok) {
        console.error(`  HTTP ${res.status} — stopping pagination`);
        break;
      }

      const text = await res.text();
      // Parse carefully to avoid holding large JSON in memory
      let elements: any[];
      try {
        const data = JSON.parse(text);
        elements = data.elements || data.data || (Array.isArray(data) ? data : []);
      } catch {
        console.error(`  Invalid JSON on page ${page} — stopping`);
        break;
      }

      if (!Array.isArray(elements) || elements.length === 0) {
        console.log(`  No more records at page ${page}`);
        break;
      }

      allRecords.push(...elements);
      console.log(`  Got ${elements.length} records (total: ${allRecords.length})`);

      if (elements.length < 50) break;
      page++;
      await sleep(DELAY_MS);
    } catch (err: any) {
      console.error(`  Error: ${err.message}`);
      break;
    }
  }

  console.log(`  Total DIBA elected officials: ${allRecords.length}`);
  return allRecords;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== Elected Officials Fetcher ===');
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN' : 'FULL'}`);
  console.log(`Source: ${SOURCE}`);
  console.log('');

  mkdirSync(OUT_DIR, { recursive: true });

  // SODA
  if (SOURCE === 'all' || SOURCE === 'soda') {
    const sodaData = await fetchSODAElectedOfficials();

    if (DRY_RUN) {
      console.log('\n--- SODA Sample (first 3 records) ---');
      console.log(JSON.stringify(sodaData.slice(0, 3), null, 2));
    } else {
      const outPath = join(OUT_DIR, 'soda_elected_officials.json');
      writeFileSync(outPath, JSON.stringify(sodaData, null, 2), 'utf-8');
      console.log(`\nSaved ${sodaData.length} SODA records to ${outPath}`);
    }

    // Print party distribution
    const partyCount = new Map<string, number>();
    for (const r of sodaData) {
      const party = r.partit || r.partit_politic || r.grup_politic || 'UNKNOWN';
      partyCount.set(party, (partyCount.get(party) || 0) + 1);
    }
    console.log('\nSODA Party distribution (top 15):');
    const sorted = [...partyCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    for (const [party, count] of sorted) {
      console.log(`  ${party}: ${count}`);
    }
  }

  // DIBA
  if (SOURCE === 'all' || SOURCE === 'diba') {
    const dibaData = await fetchDibaElectedOfficials();

    if (DRY_RUN) {
      console.log('\n--- DIBA Sample (first 3 records) ---');
      console.log(JSON.stringify(dibaData.slice(0, 3), null, 2));
    } else {
      const outPath = join(OUT_DIR, 'diba_elected_officials.json');
      writeFileSync(outPath, JSON.stringify(dibaData, null, 2), 'utf-8');
      console.log(`\nSaved ${dibaData.length} DIBA records to ${outPath}`);
    }

    // Print party distribution
    const partyCount = new Map<string, number>();
    for (const r of dibaData) {
      const party = r.sigles_partit_politic || r.partit_politic || 'UNKNOWN';
      partyCount.set(party, (partyCount.get(party) || 0) + 1);
    }
    if (partyCount.size > 0) {
      console.log('\nDIBA Party distribution (top 15):');
      const sorted = [...partyCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
      for (const [party, count] of sorted) {
        console.log(`  ${party}: ${count}`);
      }
    }
  }

  console.log('\nDone.');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
