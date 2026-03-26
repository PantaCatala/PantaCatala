/**
 * Scrapes wealth declarations from the Catalan Parliament website.
 *
 * Usage:
 *   npx tsx scripts/scrape-parlament-declarations.ts
 *   npx tsx scripts/scrape-parlament-declarations.ts --dry-run
 *   npx tsx scripts/scrape-parlament-declarations.ts --legislature=15
 */

import * as cheerio from 'cheerio';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

// ---------------------------------------------------------------------------
// Types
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
  type: string; // 'bank_deposits' | 'stocks' | 'pension_plans' | 'other'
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

interface ParlamentDeclaration {
  deputy_code: number;
  deputy_name: string;
  legislature: number;
  declaration_date: string;
  real_estate: RealEstate[];
  financial_assets: FinancialAsset[];
  vehicles: Vehicle[];
  debts: Debt[];
  total_assets: number;
  total_debts: number;
  total_patrimony_net: number;
}

interface Deputy {
  code: number;
  name: string;
  party: string;
  declarations: ParlamentDeclaration[];
}

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const legFlag = args.find(a => a.startsWith('--legislature='));
const LEGISLATURES: number[] = legFlag
  ? [parseInt(legFlag.split('=')[1], 10)]
  : [15, 14, 13];

const DELAY_MS = 300;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function fetchPage(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const buffer = await res.arrayBuffer();
  return new TextDecoder('iso-8859-1').decode(buffer);
}

/** Parse Spanish-format EUR string: "39.366,20&nbsp;€" → 39366.20 */
function parseEUR(text: string): number {
  const cleaned = text
    .replace(/&nbsp;/gi, '')
    .replace(/[€\s\u00a0]/g, '')
    .replace(/\./g, '')
    .replace(',', '.');
  return parseFloat(cleaned) || 0;
}

/** Remove honorific prefixes from deputy names */
function cleanName(raw: string): string {
  return raw
    .replace(/^(M\.\s*H\.\s*Sra?\.\s*|I\.\s*Sra?\.\s*|H\.\s*Sra?\.\s*|Sra?\.\s*)/i, '')
    .trim();
}

// ---------------------------------------------------------------------------
// Step 1: Scrape deputy list
// ---------------------------------------------------------------------------

// Parliamentary group name → party acronym mapping
// IMPORTANT: Order matters — more specific patterns must come first to avoid
// partial matches (e.g., "popular" matching before "candidatura d'unitat popular")
const GRUP_TO_PARTY: Array<[RegExp, string]> = [
  [/socialistes/i, 'PSC'],
  [/junts/i, 'Junts'],
  [/esquerra\s+republicana/i, 'ERC'],
  [/candidatura\s+d.unitat\s+popular|cup/i, 'CUP'],  // Before "popular"!
  [/partit\s+popular|popular\s+de\s+catalunya/i, 'PP'],
  [/vox/i, 'VOX'],
  [/com[úu]|en\s+com[úu]/i, 'Comuns'],
  [/alian[çc]a\s+catalana/i, 'Aliança Catalana'],
  [/ciutadans|ciudadanos/i, 'Cs'],
  [/mixt/i, 'Mixt'],
  [/converg[èe]ncia/i, 'CiU'],
  [/iniciativa/i, 'ICV'],
];

function matchPartyFromGroup(groupName: string): string {
  for (const [pattern, party] of GRUP_TO_PARTY) {
    if (pattern.test(groupName)) return party;
  }
  return 'NA';
}

async function scrapeDeputyList(): Promise<{ code: number; name: string; party: string }[]> {
  const url = 'https://www.parlament.cat/web/composicio/ple-parlament/index.html';
  console.log('Fetching deputy list...');
  const html = await fetchPage(url);
  const $ = cheerio.load(html);

  const deputies: { code: number; name: string; party: string }[] = [];

  // Actual page structure: each deputy has a card with:
  //   <h2><a href="...?p_codi=XXX">Deputy Name</a></h2>
  //   <p class="marg-1">Grup Parlamentari de ...</p>
  // The party is embedded per-deputy in a <p> sibling/nearby element.

  // Additionally, deputies are grouped under collapsible sections:
  //   <p class="mes_videos"><a id="ptcpodXXX">Grup Parlamentari ...</a></p>
  //   <div id="podXXX" style="display:none;">
  //     ... deputy cards ...
  //   </div>

  // Strategy 1: Extract party from the group section container
  // Find all group section headers and map their div IDs
  const groupDivParty = new Map<string, string>();
  $('a[id^="ptcpod"]').each((_, el) => {
    const text = $(el).text().trim();
    if (/grup\s+parlamentari|grup\s+mixt/i.test(text)) {
      const id = $(el).attr('id')?.replace('ptc', '') || '';
      if (id) {
        const party = matchPartyFromGroup(text);
        groupDivParty.set(id, party);
        console.log(`  Group section: "${text}" → ${party} (div#${id})`);
      }
    }
  });

  // Strategy 2: For each deputy link with p_codi, determine party by:
  // a) The containing div (from group sections above)
  // b) A nearby <p class="marg-1"> with "Grup Parlamentari"
  $('h2 a[href*="p_codi"]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const match = href.match(/p_codi=(\d+)/);
    if (!match) return;

    const code = parseInt(match[1], 10);
    const rawName = $(el).text().trim();
    const name = cleanName(rawName);
    if (!name) return;
    if (deputies.some(d => d.code === code)) return;

    let party = 'NA';

    // Method A: check if inside a group div
    for (const [divId, divParty] of groupDivParty) {
      const parentDiv = $(el).closest(`#${divId}`);
      if (parentDiv.length) {
        party = divParty;
        break;
      }
    }

    // Method B: find nearby <p> with group text
    if (party === 'NA') {
      // Look at sibling/parent elements for a <p> with "Grup Parlamentari"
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

  // Also catch deputy links from <a title="Vegeu la fitxa..."> that aren't in <h2>
  $('a[title*="fitxa"][href*="p_codi"]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const match = href.match(/p_codi=(\d+)/);
    if (!match) return;
    const code = parseInt(match[1], 10);
    if (deputies.some(d => d.code === code)) return;
    // These are typically thumbnail links without the name text
  });

  console.log(`Found ${deputies.length} deputies (${deputies.filter(d => d.party !== 'NA').length} with party)`);
  return deputies;
}

// ---------------------------------------------------------------------------
// Step 2: Parse a single declaration page
// ---------------------------------------------------------------------------

function parseDeclarationPage(
  html: string,
  deputyCode: number,
  deputyName: string,
  legislature: number
): ParlamentDeclaration | null {
  const $ = cheerio.load(html);

  // Check if there's no data
  const bodyText = $('body').text();
  if (bodyText.includes('No hi ha dades a mostrar')) return null;

  // Extract declaration date from title
  let declarationDate = '';
  $('h2.titol_caixa span').each((_, el) => {
    const t = $(el).text();
    const m = t.match(/Declaració de béns\s*\(([^)]+)\)/i);
    if (m) declarationDate = m[1].trim();
  });

  if (!declarationDate) {
    // Also try without the span wrapper
    $('h2.titol_caixa').each((_, el) => {
      const t = $(el).text();
      const m = t.match(/Declaració de béns\s*\(([^)]+)\)/i);
      if (m) declarationDate = m[1].trim();
    });
  }

  // If still no declaration date found, page likely has no real declaration
  if (!declarationDate) return null;

  // ----- Real estate -----
  const realEstate: RealEstate[] = [];
  $('h3, h4').each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/b[ée]ns\s+immobles/i.test(headingText)) return;

    // Find the next table after this heading
    const table = $(heading).nextAll('table').first();
    if (!table.length) return;

    table.find('tbody tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length < 6) return;

      const type = $(cells[0]).text().trim();
      const rights = $(cells[1]).text().trim();
      const ownershipRaw = $(cells[2]).text().trim();
      const acquisitionTitle = $(cells[3]).text().trim();
      const acquisitionYearRaw = $(cells[4]).text().trim();
      const cadastralValueRaw = $(cells[5]).text().trim();

      const ownership_pct = parseFloat(ownershipRaw.replace(',', '.')) || 0;
      const acquisition_year = parseInt(acquisitionYearRaw, 10) || null;
      const cadastral_value = parseEUR(cadastralValueRaw);

      realEstate.push({
        type,
        rights,
        ownership_pct,
        acquisition_title: acquisitionTitle,
        acquisition_year,
        cadastral_value,
      });
    });
  });

  // ----- Financial assets -----
  const financialAssets: FinancialAsset[] = [];

  // Financial assets are in dl/dt/dd structures under "Capital mobiliari"
  $('h3, h4').each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/capital\s+mobiliari/i.test(headingText)) return;

    // Collect all dl elements after this heading until next h3/h4
    let sibling = $(heading).next();
    while (sibling.length && !sibling.is('h3, h4')) {
      if (sibling.is('dl')) {
        sibling.find('dt').each((i, dt) => {
          const dtText = $(dt).text().trim().toLowerCase();
          const dd = $(dt).next('dd');
          const ddText = dd.text().trim();

          let type: string = 'other';
          if (/comptes?\s+corrents?|dipòsits?/i.test(dtText)) {
            type = 'bank_deposits';
          } else if (/accions|participacions/i.test(dtText)) {
            type = 'stocks';
          } else if (/plans?\s+de\s+pensions/i.test(dtText)) {
            type = 'pension_plans';
          }

          // Extract value from "Import: X€" or "Valor Total: X€"
          const importMatch = ddText.match(/(?:Import|Valor\s+Total)[:\s]*([0-9.,]+(?:\s*(?:&nbsp;)?\s*€)?)/i);
          if (importMatch) {
            const value = parseEUR(importMatch[1]);
            if (value > 0) {
              financialAssets.push({ type, value });
            }
          } else {
            // Try to find any EUR amount in the dd text
            const eurMatch = ddText.match(/([0-9]+(?:\.[0-9]{3})*(?:,[0-9]+)?)\s*(?:&nbsp;)?\s*€/);
            if (eurMatch) {
              const value = parseEUR(eurMatch[1]);
              if (value > 0) {
                financialAssets.push({ type, value });
              }
            }
          }
        });
      }

      // Also check tables under capital mobiliari
      if (sibling.is('table')) {
        sibling.find('tbody tr').each((_, row) => {
          const cells = $(row).find('td');
          if (cells.length < 2) return;
          const desc = $(cells[0]).text().trim().toLowerCase();
          const lastCell = $(cells[cells.length - 1]).text().trim();

          let type: string = 'other';
          if (/comptes?\s+corrents?|dipòsits?/i.test(desc)) type = 'bank_deposits';
          else if (/accions|participacions/i.test(desc)) type = 'stocks';
          else if (/plans?\s+de\s+pensions/i.test(desc)) type = 'pension_plans';

          const value = parseEUR(lastCell);
          if (value > 0) financialAssets.push({ type, value });
        });
      }

      sibling = sibling.next();
    }
  });

  // ----- Vehicles -----
  const vehicles: Vehicle[] = [];
  $('h3, h4').each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/vehicles/i.test(headingText)) return;

    const table = $(heading).nextAll('table').first();
    if (!table.length) return;

    table.find('tbody tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length < 2) return;
      vehicles.push({
        acquisition_date: $(cells[0]).text().trim(),
        description: $(cells[1]).text().trim(),
      });
    });
  });

  // ----- Debts -----
  const debts: Debt[] = [];
  $('h3, h4').each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/pr[eé]stecs\s+hipotecaris|altres\s+cr[eè]dits/i.test(headingText)) return;

    const table = $(heading).nextAll('table').first();
    if (!table.length) return;

    table.find('tbody tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length < 2) return;
      debts.push({
        type: $(cells[0]).text().trim(),
        pending_amount: parseEUR($(cells[cells.length - 1]).text().trim()),
      });
    });
  });

  // ----- Participacions superiors al 10% -----
  // These are company stakes reported separately from capital mobiliari
  $('h3, h4').each((_, heading) => {
    const headingText = $(heading).text().trim();
    if (!/participacions\s+superiors/i.test(headingText)) return;

    const table = $(heading).nextAll('table').first();
    if (!table.length) return;
    table.find('tbody tr').each((_, row) => {
      const cells = $(row).find('td');
      if (cells.length < 2) return;
      const lastText = $(cells[cells.length - 1]).text().trim();
      const value = parseEUR(lastText);
      if (value > 0) {
        financialAssets.push({ type: 'company_participation', value });
      }
    });
  });

  // ----- Totals -----
  // Apply ownership percentage to real estate (consistent with 3cat/Parlament source)
  const totalRealEstate = realEstate.reduce((s, r) => {
    const pct = r.ownership_pct > 0 ? r.ownership_pct / 100 : 1;
    return s + r.cadastral_value * pct;
  }, 0);
  const totalFinancial = financialAssets.reduce((s, f) => s + f.value, 0);
  const total_assets = totalRealEstate + totalFinancial;
  const total_debts = debts.reduce((s, d) => s + d.pending_amount, 0);
  const total_patrimony_net = total_assets - total_debts;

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
    total_patrimony_net: Math.round(total_patrimony_net * 100) / 100,
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== Parlament de Catalunya — Wealth Declaration Scraper ===');
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN (3 deputies)' : 'FULL'}`);
  console.log(`Legislatures: ${LEGISLATURES.join(', ')}`);
  console.log('');

  let deputies = await scrapeDeputyList();

  if (deputies.length === 0) {
    console.error('No deputies found. The page structure may have changed.');
    process.exit(1);
  }

  if (DRY_RUN) {
    deputies = deputies.slice(0, 3);
    console.log(`Dry run: limiting to ${deputies.length} deputies`);
  }

  const results: Deputy[] = [];
  let totalDeclarations = 0;
  let declarationsWithValue = 0;

  for (let i = 0; i < deputies.length; i++) {
    const dep = deputies[i];
    const deputyResult: Deputy = {
      code: dep.code,
      name: dep.name,
      party: dep.party,
      declarations: [],
    };

    for (const leg of LEGISLATURES) {
      const tag = `[${i + 1}/${deputies.length}]`;
      console.log(`${tag} Scraping ${dep.name} (leg. ${leg})...`);

      const url =
        `https://www.parlament.cat/web/composicio/diputats-fitxa/declaracions-bens/index.html` +
        `?p_codi=${dep.code}&p_legislatura=${leg}`;

      try {
        const html = await fetchPage(url);
        const decl = parseDeclarationPage(html, dep.code, dep.name, leg);

        if (decl) {
          deputyResult.declarations.push(decl);
          totalDeclarations++;
          if (decl.total_assets > 0 || decl.total_debts > 0) {
            declarationsWithValue++;
          }
          console.log(
            `  -> Found: ${decl.declaration_date} | ` +
            `assets: ${decl.total_assets.toLocaleString('ca-ES')} EUR | ` +
            `debts: ${decl.total_debts.toLocaleString('ca-ES')} EUR | ` +
            `net: ${decl.total_patrimony_net.toLocaleString('ca-ES')} EUR`
          );
        } else {
          console.log(`  -> No declaration found`);
        }
      } catch (err: any) {
        console.error(`  -> Error: ${err.message}`);
      }

      await sleep(DELAY_MS);
    }

    results.push(deputyResult);
  }

  // ----- Save output -----
  const outDir = join(process.cwd(), 'internal', 'raw-political-data');
  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, 'parlament_declarations.json');
  writeFileSync(outPath, JSON.stringify(results, null, 2), 'utf-8');

  // ----- Summary -----
  console.log('');
  console.log('=== Summary ===');
  console.log(`Deputies scraped: ${results.length}`);
  console.log(`Total declarations found: ${totalDeclarations}`);
  console.log(`Declarations with EUR values: ${declarationsWithValue}`);
  console.log(`Output saved to: ${outPath}`);

  if (DRY_RUN) {
    console.log('');
    console.log('--- Sample output (first deputy) ---');
    console.log(JSON.stringify(results[0], null, 2));
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
