/**
 * enrich-borme-remuneration.ts
 *
 * Enriches BORME business ties with remuneration data using:
 * 1. Serper API — search for "{company name} retribució consellers" etc.
 * 2. OpenAI GPT-4o — extract structured data from search results
 *
 * Usage:
 *   npx tsx scripts/enrich-borme-remuneration.ts
 *   npx tsx scripts/enrich-borme-remuneration.ts --dry-run
 *   npx tsx scripts/enrich-borme-remuneration.ts --limit=5
 */

import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { config } from 'dotenv';

// Load env vars from .env.local
config({ path: join(process.cwd(), '.env.local') });

const SERPER_API_KEY = process.env.SERPER_API_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

if (!SERPER_API_KEY || !OPENAI_API_KEY) {
  console.error('Missing SERPER_API_KEY or OPENAI_API_KEY in .env.local');
  process.exit(1);
}

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const limitFlag = args.find(a => a.startsWith('--limit='));
const LIMIT = limitFlag ? parseInt(limitFlag.split('=')[1], 10) : Infinity;
const DELAY_MS = 1000;

const DATA_DIR = join(process.cwd(), 'internal', 'raw-political-data');
const OUT_PATH = join(DATA_DIR, 'borme_remuneration_enrichment.json');

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// Serper API
// ---------------------------------------------------------------------------

async function searchSerper(query: string): Promise<string[]> {
  const res = await fetch('https://google.serper.dev/search', {
    method: 'POST',
    headers: {
      'X-API-KEY': SERPER_API_KEY!,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      q: query,
      gl: 'es',
      hl: 'ca',
      num: 5,
    }),
  });

  if (!res.ok) {
    console.error(`  Serper HTTP ${res.status}`);
    return [];
  }

  const data = await res.json();
  const snippets: string[] = [];

  for (const item of data.organic || []) {
    if (item.snippet) snippets.push(`${item.title}: ${item.snippet}`);
  }
  if (data.answerBox?.snippet) {
    snippets.unshift(`Answer: ${data.answerBox.snippet}`);
  }

  return snippets;
}

// ---------------------------------------------------------------------------
// OpenAI GPT-4o
// ---------------------------------------------------------------------------

interface RemunerationResult {
  company_name: string;
  is_remunerated: boolean | null;
  annual_eur: number | null;
  confidence: 'high' | 'medium' | 'low';
  evidence: string;
}

async function classifyWithGPT(
  companyName: string,
  companyNif: string,
  role: string,
  politicianName: string,
  searchResults: string[],
): Promise<RemunerationResult> {
  const prompt = `Analitza si el càrrec "${role}" a l'empresa "${companyName}" (CIF: ${companyNif}) és retribuït basant-te en aquests resultats de cerca.

Persona: ${politicianName}

Resultats de cerca:
${searchResults.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Respon NOMÉS amb JSON vàlid (res més):
{
  "is_remunerated": true/false/null,
  "annual_eur": <número o null si no es coneix>,
  "confidence": "high"/"medium"/"low",
  "evidence": "<breu explicació en 1 frase>"
}

Criteris:
- Si és una empresa pública (SA municipal, consorcis, fundacions públiques), els càrrecs de conseller sovint són retribuïts amb dietes.
- Si és una empresa privada gran (>100 empleats), els càrrecs d'administrador normalment són retribuïts.
- Si no hi ha evidència clara, respon null per is_remunerated i "low" per confidence.
- No inventis imports. Només posa annual_eur si apareix en els resultats.`;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',  // Cheaper for classification, upgrade to gpt-4o if quality is low
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.1,
      max_tokens: 200,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    console.error(`  OpenAI HTTP ${res.status}: ${text.slice(0, 200)}`);
    return { company_name: companyName, is_remunerated: null, annual_eur: null, confidence: 'low', evidence: 'API error' };
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content?.trim() || '';

  try {
    // Extract JSON from response (may have markdown fences)
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('No JSON found');
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      company_name: companyName,
      is_remunerated: parsed.is_remunerated ?? null,
      annual_eur: typeof parsed.annual_eur === 'number' ? parsed.annual_eur : null,
      confidence: ['high', 'medium', 'low'].includes(parsed.confidence) ? parsed.confidence : 'low',
      evidence: parsed.evidence || '',
    };
  } catch {
    return { company_name: companyName, is_remunerated: null, annual_eur: null, confidence: 'low', evidence: `Parse error: ${content.slice(0, 100)}` };
  }
}

// ---------------------------------------------------------------------------
// Search query builder — personalizes by role type for better results
// ---------------------------------------------------------------------------

function buildSearchQuery(companyName: string, role: string): string {
  const r = role.toUpperCase().trim();
  const company = `"${companyName}"`;

  // Board member roles (CONSEJERO, VOCAL, PRESIDENTE de consell)
  if (/CONSEJERO|VOCAL|PRESIDENTE|VICEPRESIDENTE|SECRETARIO/.test(r)) {
    return `${company} retribució dietes consellers administració "consell d'administració"`;
  }

  // Sole administrator / partner roles
  if (/ADM\.?\s*UNICO|ADM\.?\s*SOLID/.test(r)) {
    return `${company} retribució administrador únic sou compensació anual`;
  }

  // Power of attorney / representative
  if (/APODERAD|APO\.MAN/.test(r)) {
    return `${company} retribució apoderat remuneració càrrec directiu`;
  }

  // Liquidator
  if (/LIQUIDADOR/.test(r)) {
    return `${company} retribució liquidador honoraris liquidació`;
  }

  // Representative
  if (/REPRESENTANTE/.test(r)) {
    return `${company} retribució representant dietes compensació`;
  }

  // Fallback
  return `${company} retribució càrrecs directius sou compensació`;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('=== BORME Remuneration Enrichment (Serper + GPT-4o) ===');
  console.log(`Mode: ${DRY_RUN ? 'DRY RUN' : 'FULL'}`);
  if (LIMIT < Infinity) console.log(`Limit: ${LIMIT}`);
  console.log();

  // Load crossref data
  const crossrefPath = join(DATA_DIR, 'borme_crossref.json');
  const crossref = JSON.parse(readFileSync(crossrefPath, 'utf-8'));

  // Load existing enrichment (to avoid re-processing)
  let existing: Record<string, RemunerationResult> = {};
  if (existsSync(OUT_PATH)) {
    const prev = JSON.parse(readFileSync(OUT_PATH, 'utf-8'));
    for (const r of prev) {
      existing[`${r.company_name}|${r.role || ''}`] = r;
    }
    console.log(`Loaded ${Object.keys(existing).length} existing enrichments`);
  }

  // Collect unique company+role pairs to enrich
  const toEnrich: { companyName: string; companyNif: string; role: string; politicianName: string }[] = [];
  const seen = new Set<string>();

  for (const entry of crossref) {
    for (const r of entry.roles || []) {
      const key = `${r.company_name}|${r.role}`;
      if (seen.has(key) || existing[key]) continue;
      seen.add(key);
      toEnrich.push({
        companyName: r.company_name,
        companyNif: r.company_nif || '',
        role: r.role,
        politicianName: entry.politician_name,
      });
    }
  }

  console.log(`Companies to enrich: ${toEnrich.length} (${Object.keys(existing).length} already done)`);

  const results: RemunerationResult[] = Object.values(existing);
  let processed = 0;

  for (const item of toEnrich) {
    if (processed >= LIMIT) break;

    console.log(`\n[${processed + 1}/${Math.min(toEnrich.length, LIMIT)}] ${item.companyName} (${item.role})`);

    // Step 1: Search — personalize keywords by role type
    const query = buildSearchQuery(item.companyName, item.role);
    console.log(`  Searching: ${query.slice(0, 80)}...`);

    if (DRY_RUN) {
      console.log('  [DRY-RUN] Would search Serper + classify with GPT-4o');
      processed++;
      continue;
    }

    const snippets = await searchSerper(query);
    console.log(`  Found ${snippets.length} results`);

    if (snippets.length === 0) {
      results.push({
        company_name: item.companyName,
        is_remunerated: null,
        annual_eur: null,
        confidence: 'low',
        evidence: 'No search results found',
      });
      processed++;
      await sleep(DELAY_MS);
      continue;
    }

    // Step 2: Classify
    await sleep(500); // Rate limit between Serper and OpenAI
    const result = await classifyWithGPT(
      item.companyName, item.companyNif, item.role, item.politicianName, snippets
    );
    console.log(`  → remunerated=${result.is_remunerated}, EUR=${result.annual_eur}, confidence=${result.confidence}`);
    console.log(`    ${result.evidence}`);

    results.push(result);
    processed++;
    await sleep(DELAY_MS);
  }

  // Save
  if (!DRY_RUN && results.length > 0) {
    writeFileSync(OUT_PATH, JSON.stringify(results, null, 2), 'utf-8');
    console.log(`\nSaved ${results.length} enrichments to ${OUT_PATH}`);
  }

  // Summary
  const remunerated = results.filter(r => r.is_remunerated === true);
  const notRemunerated = results.filter(r => r.is_remunerated === false);
  const unknown = results.filter(r => r.is_remunerated === null);
  const withAmount = results.filter(r => r.annual_eur != null);
  const highConf = results.filter(r => r.confidence === 'high');

  console.log('\n=== Summary ===');
  console.log(`Total: ${results.length}`);
  console.log(`Remunerated: ${remunerated.length} | Not: ${notRemunerated.length} | Unknown: ${unknown.length}`);
  console.log(`With EUR amount: ${withAmount.length}`);
  console.log(`High confidence: ${highConf.length}`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
