/**
 * Procurement Risk Index — scores entities based on public contract patterns.
 *
 * 6 components (weighted, missing components excluded):
 *   1. Sole Source Risk (20%)
 *   2. Fragmentation / Splitting (20%)
 *   3. Concentration Risk (20%)
 *   4. Benford Anomaly (15%)
 *   5. Recurrence / Dominance (15%)
 *   6. Procedure Anomalies (10%)
 *
 * Threshold: 10+ contracts AND 25K+ EUR total. Below = score 0.
 *
 * Usage: npx tsx scripts/calculate-contract-scores.ts [--dry-run]
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { execSync } from "child_process";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const DRY_RUN = process.argv.includes("--dry-run");

const MIN_CONTRACTS = 10;
const MIN_AMOUNT = 25_000;
const MIN_CONTRACTS_BENFORD = 50;
const MIN_YEARS_RECURRENCE = 5;

// Benford's Law expected first-digit frequencies
const BENFORD_EXPECTED = [
  0, // digit 0 unused
  0.30103, // 1
  0.17609, // 2
  0.12494, // 3
  0.09691, // 4
  0.07918, // 5
  0.06695, // 6
  0.05799, // 7
  0.05115, // 8
  0.04576, // 9
];

// ============================================================
// Types
// ============================================================

interface ContractRow {
  id: string;
  entity_slug: string;
  amount: number;
  amount_with_vat: number | null;
  contract_year: number | null;
  organ: string | null;
  cpv_code: string | null;
  procedure_type: string | null;
  num_bidders: number | null;
}

interface EntityRow {
  id: string;
  slug: string;
  total_contracts: number;
  total_contract_amount: number;
  sole_source_pct: number | null;
}

interface ScoreResult {
  contract_risk_score: number;
  score_contract_sole_source: number;
  score_contract_fragmentation: number;
  score_contract_concentration: number;
  score_contract_benford: number;
  score_contract_recurrence: number;
  score_contract_procedure: number;
}

// ============================================================
// Paginated data loading
// ============================================================

async function loadEntities(): Promise<EntityRow[]> {
  const entities: EntityRow[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, slug, total_contracts, total_contract_amount, sole_source_pct")
      .gt("total_contracts", 0)
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Entity load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    entities.push(...(data as EntityRow[]));
    lastId = data[data.length - 1].id;
  }

  return entities;
}

async function loadAllContracts(): Promise<ContractRow[]> {
  const contracts: ContractRow[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data, error } = await supabase
      .from("contracts")
      .select("id, entity_slug, amount, amount_with_vat, contract_year, organ, cpv_code, procedure_type, num_bidders")
      .or("superseded.is.null,superseded.eq.false")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Contract load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    contracts.push(...(data as ContractRow[]));
    lastId = data[data.length - 1].id;

    if (contracts.length % 100_000 === 0) {
      console.log(`  Loaded ${contracts.length.toLocaleString()} contracts...`);
    }
  }

  return contracts;
}

// ============================================================
// Score calculations
// ============================================================

function calcSoleSourceRisk(entity: EntityRow): number | null {
  if (entity.sole_source_pct == null) return null;
  return Math.min(entity.sole_source_pct / 80, 1) * 100;
}

function calcFragmentation(contracts: ContractRow[]): number | null {
  if (contracts.length === 0) return null;

  // Bunching: contracts in the 14.9K-15K range (just below competitive bidding threshold)
  const bunchingContracts = contracts.filter((c) => {
    const amt = Number(c.amount);
    return amt >= 14_900 && amt < 15_000;
  });
  const bunchingScore = (bunchingContracts.length / contracts.length) * 100;

  // Same organ accumulation in 14.9K-15K range
  const organCounts = new Map<string, number>();
  for (const c of bunchingContracts) {
    if (!c.organ) continue;
    organCounts.set(c.organ, (organCounts.get(c.organ) || 0) + 1);
  }

  let maxOrganCount = 0;
  for (const count of Array.from(organCounts.values())) {
    if (count > maxOrganCount) maxOrganCount = count;
  }

  const organAccScore = maxOrganCount >= 3
    ? Math.min(maxOrganCount / 5, 1) * 100
    : 0;

  return (bunchingScore + organAccScore) / 2;
}

function calcConcentration(contracts: ContractRow[]): number | null {
  if (contracts.length === 0) return null;

  const totalAmount = contracts.reduce((sum, c) => sum + Number(c.amount), 0);
  if (totalAmount <= 0) return null;

  // Organ HHI
  const organTotals = new Map<string, number>();
  for (const c of contracts) {
    const key = c.organ || "__unknown__";
    organTotals.set(key, (organTotals.get(key) || 0) + Number(c.amount));
  }
  let organHHI = 0;
  for (const amt of Array.from(organTotals.values())) {
    const share = amt / totalAmount;
    organHHI += share * share;
  }

  // CPV sector HHI (first 2 digits)
  const cpvTotals = new Map<string, number>();
  for (const c of contracts) {
    const sector = c.cpv_code ? c.cpv_code.substring(0, 2) : "__unknown__";
    cpvTotals.set(sector, (cpvTotals.get(sector) || 0) + Number(c.amount));
  }
  let cpvHHI = 0;
  for (const amt of Array.from(cpvTotals.values())) {
    const share = amt / totalAmount;
    cpvHHI += share * share;
  }

  return ((organHHI + cpvHHI) / 2) * 100;
}

function calcBenford(contracts: ContractRow[]): number | null {
  if (contracts.length < MIN_CONTRACTS_BENFORD) return null;

  // Count first digits
  const digitCounts = new Array(10).fill(0);
  let validCount = 0;

  for (const c of contracts) {
    const amt = Math.abs(Number(c.amount));
    if (amt < 1) continue;
    const firstDigit = parseInt(String(amt)[0], 10);
    if (firstDigit >= 1 && firstDigit <= 9) {
      digitCounts[firstDigit]++;
      validCount++;
    }
  }

  if (validCount < MIN_CONTRACTS_BENFORD) return null;

  // Mean Absolute Deviation from Benford expected
  let mad = 0;
  for (let d = 1; d <= 9; d++) {
    const observed = digitCounts[d] / validCount;
    mad += Math.abs(observed - BENFORD_EXPECTED[d]);
  }
  mad /= 9;

  return Math.min(mad / 0.015, 1) * 100;
}

function calcRecurrence(contracts: ContractRow[]): number | null {
  // Group by organ + year
  const organYears = new Map<string, Set<number>>();
  for (const c of contracts) {
    if (!c.organ || c.contract_year == null) continue;
    let years = organYears.get(c.organ);
    if (!years) {
      years = new Set();
      organYears.set(c.organ, years);
    }
    years.add(c.contract_year);
  }

  // Find all years across all contracts for span calculation
  const allYears = new Set<number>();
  for (const c of contracts) {
    if (c.contract_year != null) allYears.add(c.contract_year);
  }

  if (allYears.size < MIN_YEARS_RECURRENCE) return null;

  const sortedAllYears = Array.from(allYears).sort((a, b) => a - b);
  const yearSpan = sortedAllYears[sortedAllYears.length - 1] - sortedAllYears[0] + 1;
  if (yearSpan < MIN_YEARS_RECURRENCE) return null;

  // Find max consecutive years from any single organ
  let maxConsecutive = 0;
  for (const [, years] of Array.from(organYears.entries())) {
    const sorted = Array.from(years).sort((a, b) => a - b);
    let streak = 1;
    let best = 1;
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i] === sorted[i - 1] + 1) {
        streak++;
        best = Math.max(best, streak);
      } else {
        streak = 1;
      }
    }
    maxConsecutive = Math.max(maxConsecutive, best);
  }

  return Math.min((maxConsecutive / yearSpan) * 100, 100);
}

function calcProcedureAnomalies(contracts: ContractRow[]): number | null {
  if (contracts.length === 0) return null;

  let anomalyCount = 0;
  for (const c of contracts) {
    if (!c.procedure_type) continue;
    const pt = c.procedure_type.toLowerCase();
    const amt = Number(c.amount);
    if ((pt.includes("negociat") || pt.includes("menor")) && amt > 15_000) {
      anomalyCount++;
    }
  }

  return Math.min((anomalyCount / contracts.length) * 5, 1) * 100;
}

// ============================================================
// Composite score
// ============================================================

function computeComposite(scores: {
  soleSource: number | null;
  fragmentation: number | null;
  concentration: number | null;
  benford: number | null;
  recurrence: number | null;
  procedure: number | null;
}): ScoreResult {
  const components: { value: number; weight: number }[] = [];

  if (scores.soleSource != null) components.push({ value: scores.soleSource, weight: 0.20 });
  if (scores.fragmentation != null) components.push({ value: scores.fragmentation, weight: 0.20 });
  if (scores.concentration != null) components.push({ value: scores.concentration, weight: 0.20 });
  if (scores.benford != null) components.push({ value: scores.benford, weight: 0.15 });
  if (scores.recurrence != null) components.push({ value: scores.recurrence, weight: 0.15 });
  if (scores.procedure != null) components.push({ value: scores.procedure, weight: 0.10 });

  let composite = 0;
  if (components.length > 0) {
    const totalWeight = components.reduce((s, c) => s + c.weight, 0);
    composite = components.reduce((s, c) => s + c.value * (c.weight / totalWeight), 0);
  }

  const r = (v: number | null) => (v != null ? Math.round(v * 100) / 100 : 0);

  return {
    contract_risk_score: Math.round(composite * 100) / 100,
    score_contract_sole_source: r(scores.soleSource),
    score_contract_fragmentation: r(scores.fragmentation),
    score_contract_concentration: r(scores.concentration),
    score_contract_benford: r(scores.benford),
    score_contract_recurrence: r(scores.recurrence),
    score_contract_procedure: r(scores.procedure),
  };
}

// ============================================================
// Batch update via psql
// ============================================================

function batchUpdateViaPsql(updates: Map<string, ScoreResult>) {
  // Build individual UPDATE statements and pipe via stdin to avoid argument length limits
  const entries = Array.from(updates.entries());
  const CHUNK = 500;
  let totalUpdated = 0;

  for (let i = 0; i < entries.length; i += CHUNK) {
    const chunk = entries.slice(i, i + CHUNK);

    // Build SQL as individual UPDATE statements
    const statements = chunk.map(([slug, scores]) => {
      const esc = slug.replace(/'/g, "''");
      return `UPDATE entities SET contract_risk_score=${scores.contract_risk_score}, score_contract_sole_source=${scores.score_contract_sole_source}, score_contract_fragmentation=${scores.score_contract_fragmentation}, score_contract_concentration=${scores.score_contract_concentration}, score_contract_benford=${scores.score_contract_benford}, score_contract_recurrence=${scores.score_contract_recurrence}, score_contract_procedure=${scores.score_contract_procedure}, updated_at=NOW() WHERE slug='${esc}';`;
    });

    const sql = "BEGIN;\n" + statements.join("\n") + "\nCOMMIT;\n";

    try {
      execSync(
        `echo ${JSON.stringify(sql)} | docker exec -i supabase_db_Menjometre psql -U postgres`,
        { stdio: "pipe", maxBuffer: 50 * 1024 * 1024 }
      );
    } catch (e: any) {
      console.error(`  Batch update error at offset ${i}:`, e.stderr?.toString().trim().substring(0, 200) || e.message);
    }

    totalUpdated += chunk.length;
    if (totalUpdated % 10_000 === 0 || totalUpdated === entries.length) {
      console.log(`  Updated ${totalUpdated.toLocaleString()}/${entries.length.toLocaleString()} entities...`);
    }
  }

  return totalUpdated;
}

// ============================================================
// Main
// ============================================================

async function main() {
  console.log("=== Procurement Risk Index Calculation ===");
  if (DRY_RUN) console.log("(DRY RUN — no database writes)\n");
  else console.log("");

  // Load entities with contracts
  console.log("Loading entities with contracts...");
  const entities = await loadEntities();
  console.log(`  ${entities.length.toLocaleString()} entities with contracts\n`);

  // Load all contracts
  console.log("Loading contracts...");
  const allContracts = await loadAllContracts();
  console.log(`  ${allContracts.length.toLocaleString()} contracts loaded\n`);

  // Index contracts by entity_slug
  console.log("Building contract index...");
  const contractsBySlug = new Map<string, ContractRow[]>();
  for (const c of allContracts) {
    if (!c.entity_slug) continue;
    let arr = contractsBySlug.get(c.entity_slug);
    if (!arr) {
      arr = [];
      contractsBySlug.set(c.entity_slug, arr);
    }
    arr.push(c);
  }
  console.log(`  Indexed contracts for ${contractsBySlug.size.toLocaleString()} entities\n`);

  // Calculate scores
  console.log("Calculating scores...");
  const updates = new Map<string, ScoreResult>();
  let scored = 0;
  let excluded = 0;
  let componentsAvailable = {
    soleSource: 0,
    fragmentation: 0,
    concentration: 0,
    benford: 0,
    recurrence: 0,
    procedure: 0,
  };

  for (const entity of entities) {
    const contracts = contractsBySlug.get(entity.slug) || [];
    const totalAmount = Number(entity.total_contract_amount);

    // Below threshold = zero
    if (entity.total_contracts < MIN_CONTRACTS || totalAmount < MIN_AMOUNT) {
      updates.set(entity.slug, {
        contract_risk_score: 0,
        score_contract_sole_source: 0,
        score_contract_fragmentation: 0,
        score_contract_concentration: 0,
        score_contract_benford: 0,
        score_contract_recurrence: 0,
        score_contract_procedure: 0,
      });
      excluded++;
      continue;
    }

    const soleSource = calcSoleSourceRisk(entity);
    const fragmentation = calcFragmentation(contracts);
    const concentration = calcConcentration(contracts);
    const benford = calcBenford(contracts);
    const recurrence = calcRecurrence(contracts);
    const procedure = calcProcedureAnomalies(contracts);

    if (soleSource != null) componentsAvailable.soleSource++;
    if (fragmentation != null) componentsAvailable.fragmentation++;
    if (concentration != null) componentsAvailable.concentration++;
    if (benford != null) componentsAvailable.benford++;
    if (recurrence != null) componentsAvailable.recurrence++;
    if (procedure != null) componentsAvailable.procedure++;

    const result = computeComposite({
      soleSource,
      fragmentation,
      concentration,
      benford,
      recurrence,
      procedure,
    });

    updates.set(entity.slug, result);
    scored++;
  }

  console.log(`\n  Scored: ${scored.toLocaleString()}`);
  console.log(`  Excluded (below threshold): ${excluded.toLocaleString()}`);
  console.log(`  Components available:`);
  console.log(`    Sole Source:    ${componentsAvailable.soleSource.toLocaleString()}`);
  console.log(`    Fragmentation:  ${componentsAvailable.fragmentation.toLocaleString()}`);
  console.log(`    Concentration:  ${componentsAvailable.concentration.toLocaleString()}`);
  console.log(`    Benford:        ${componentsAvailable.benford.toLocaleString()}`);
  console.log(`    Recurrence:     ${componentsAvailable.recurrence.toLocaleString()}`);
  console.log(`    Procedure:      ${componentsAvailable.procedure.toLocaleString()}`);

  // Distribution of composite scores
  const scoreValues = Array.from(updates.values())
    .map((s) => s.contract_risk_score)
    .filter((s) => s > 0)
    .sort((a, b) => a - b);

  if (scoreValues.length > 0) {
    const p25 = scoreValues[Math.floor(scoreValues.length * 0.25)];
    const p50 = scoreValues[Math.floor(scoreValues.length * 0.5)];
    const p75 = scoreValues[Math.floor(scoreValues.length * 0.75)];
    const p95 = scoreValues[Math.floor(scoreValues.length * 0.95)];
    const max = scoreValues[scoreValues.length - 1];
    console.log(`\n  Score distribution (non-zero):`);
    console.log(`    P25: ${p25.toFixed(2)}  P50: ${p50.toFixed(2)}  P75: ${p75.toFixed(2)}  P95: ${p95.toFixed(2)}  Max: ${max.toFixed(2)}`);
  }

  // Write to DB
  if (!DRY_RUN) {
    console.log("\nWriting scores to database...");
    const totalUpdated = batchUpdateViaPsql(updates);
    console.log(`  Done: ${totalUpdated.toLocaleString()} entities updated`);
  } else {
    console.log("\nDry run — skipping database writes.");
    // Print top 10 highest scores
    const top10 = Array.from(updates.entries())
      .sort((a, b) => b[1].contract_risk_score - a[1].contract_risk_score)
      .slice(0, 10);
    console.log("\n  Top 10 highest risk scores:");
    for (const [slug, scores] of top10) {
      console.log(`    ${slug}: ${scores.contract_risk_score.toFixed(2)} (SS:${scores.score_contract_sole_source.toFixed(0)} FR:${scores.score_contract_fragmentation.toFixed(0)} CO:${scores.score_contract_concentration.toFixed(0)} BF:${scores.score_contract_benford.toFixed(0)} RE:${scores.score_contract_recurrence.toFixed(0)} PR:${scores.score_contract_procedure.toFixed(0)})`);
    }
  }

  console.log("\n=== Procurement Risk Index Complete ===");
}

main().catch(console.error);
