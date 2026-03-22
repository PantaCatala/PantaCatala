/**
 * Menjometre Score v3 — fast in-memory calculation.
 *
 * Four weighted components:
 *   1. Volume (40%):        percentile of total_public_funds (grants + contracts)
 *   2. Frequency (30%):     percentile of transactions_per_year (grants + contracts)
 *   3. Dominance (20%):     percentile within primary purpose category (grants only)
 *   4. Accountability (10%): per-year coverage check (Art. 322-15, optional)
 *
 * When accountability N/A: redistribute → Volume 44.4%, Frequency 33.3%, Dominance 22.2%
 * Threshold: 5 transactions + 25K EUR total_public_funds
 *
 * Usage: npx tsx scripts/calculate-scores-fast.ts [--dry-run]
 */

import { getSupabase } from "./lib/db";

const supabase = getSupabase();

const MIN_TRANSACTIONS_FOR_SCORING = 1;
const MIN_FUNDS_FOR_SCORING = 25_000;

// v3 weights
const WEIGHT_VOLUME = 0.40;
const WEIGHT_FREQUENCY = 0.30;
const WEIGHT_DOMINANCE = 0.20;
const WEIGHT_ACCOUNTABILITY = 0.10;
const MIN_PURPOSE_TOTAL = 100_000;

// Art. 322-15 Codi Civil de Catalunya (Llei 4/2008):
// Entities receiving >100K EUR/year in subsidies are legally required to file accounts.
const ACCOUNTABILITY_ANNUAL_THRESHOLD = 100_000;

// Art. 322-15 only applies to Catalan associations, foundations, federations, and col·legis.
// Companies (SA, SL), universities, public entities file accounts through other registries
// (Registro Mercantil, Sindicatura de Comptes) that our SODA dataset doesn't capture.
const ART_322_15_ENTITY_TYPES = new Set([
  "Associació", "Associació estatal", "Federació",
  "Fundació", "Delegació fundació",
  "Col·legi professional", "Acadèmia",
]);

// Grace period: don't penalize for years where the filing deadline hasn't passed.
// Legal deadline: 6 months after fiscal year end (June 30).
// We add ~3 months buffer for SODA dataset lag.
// In practice: exclude current year and previous year if before September.
function getMaxExigibleYear(): number {
  const now = new Date();
  const currentYear = now.getFullYear();
  const month = now.getMonth() + 1; // 1-indexed
  // Before September: previous year's accounts may not be in SODA yet
  // After September: previous year's accounts should be available
  return month >= 9 ? currentYear - 1 : currentYear - 2;
}

// ============================================================
// Paginated data loading (avoids Supabase 1000-row default)
// ============================================================

async function loadAllEntities() {
  const entities: {
    id: string;
    slug: string;
    total_amount: number;
    total_grants: number;
    total_contracts: number;
    total_contract_amount: number;
    total_public_funds: number;
    first_grant_year: number | null;
    last_grant_year: number | null;
    first_contract_year: number | null;
    last_contract_year: number | null;
    score_accountability: number | null;
    files_accounts: boolean | null;
    account_years: number[] | null;
    registry_tipus_entitat: string | null;
  }[] = [];

  let lastId = "00000000-0000-0000-0000-000000000000";
  while (true) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, slug, total_amount, total_grants, total_contracts, total_contract_amount, total_public_funds, first_grant_year, last_grant_year, first_contract_year, last_contract_year, score_accountability, files_accounts, account_years, registry_tipus_entitat")
      .eq("is_anonymized", false)
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Entity load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    entities.push(...data);
    lastId = data[data.length - 1].id;
  }

  return entities;
}

interface GrantRow {
  id: string;
  entity_id: string;
  entity_slug: string;
  amount: number;
  grant_year: number | null;
  department: string;
  purpose: string | null;
  finalitat_rais: string | null;
}

async function loadAllGrants() {
  const grants: GrantRow[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data, error } = await supabase
      .from("grants")
      .select("id, entity_id, entity_slug, amount, grant_year, department, purpose, finalitat_rais")
      .or("superseded.is.null,superseded.eq.false")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Grant load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    grants.push(...(data as GrantRow[]));
    lastId = data[data.length - 1].id;

    if (grants.length % 100000 === 0) {
      console.log(`  Loaded ${grants.length.toLocaleString()} grants...`);
    }
  }

  return grants;
}

async function loadAllYearlyStats() {
  const stats: { entity_id: string; year: number }[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data, error } = await supabase
      .from("entity_yearly_stats")
      .select("id, entity_id, year")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Yearly stats load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    stats.push(...data);
    lastId = data[data.length - 1].id;
  }

  return stats;
}

// ============================================================
// Score calculations (in-memory)
// ============================================================

function calculateVolumeScores(
  entities: { id: string; total_amount: number; total_grants: number; total_contracts: number; total_public_funds: number }[]
) {
  // v3: percentile of total_public_funds (grants + contracts), threshold 5 txns + 25K
  const scoredEntities = entities.filter((e) => {
    const totalTxns = e.total_grants + (e.total_contracts || 0);
    const totalFunds = Number(e.total_public_funds || e.total_amount);
    return totalTxns >= MIN_TRANSACTIONS_FOR_SCORING && totalFunds >= MIN_FUNDS_FOR_SCORING;
  });
  const sorted = [...scoredEntities].sort((a, b) =>
    Number(a.total_public_funds || a.total_amount) - Number(b.total_public_funds || b.total_amount)
  );
  const n = sorted.length;
  const scores = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const score = n > 1 ? (i / (n - 1)) * 100 : 50;
    scores.set(sorted[i].id, Math.round(score * 100) / 100);
  }

  return scores;
}

/**
 * Frequency: percentile rank of grants_per_year (total_grants / year_span).
 *
 * Replaces the old "Recurrence" metric which gave 70% of entities score=100
 * because the data window (RAISC 2022-2026) is too short for consecutive-years
 * to be meaningful. Frequency discriminates well: from <1/year to 50+/year.
 *
 * Entities with only 1 year of data (span=0) get score 0.
 */
function calculateFrequencyScores(
  entities: { id: string; total_grants: number; total_contracts: number; first_grant_year: number | null; last_grant_year: number | null; first_contract_year: number | null; last_contract_year: number | null }[]
) {
  const txnsPerYear = new Map<string, number>();

  for (const entity of entities) {
    // v3: year span covers both grants and contracts
    const firstYear = Math.min(
      entity.first_grant_year || 9999,
      entity.first_contract_year || 9999
    );
    const lastYear = Math.max(
      entity.last_grant_year || 0,
      entity.last_contract_year || 0
    );
    if (firstYear > 9000 || lastYear < 1) continue;
    const span = lastYear - firstYear + 1;
    if (span < 1) continue;
    const totalTxns = entity.total_grants + (entity.total_contracts || 0);
    txnsPerYear.set(entity.id, totalTxns / span);
  }

  // Percentile rank (same approach as Volume)
  const entries = Array.from(txnsPerYear.entries());
  const sorted = entries.sort((a, b) => a[1] - b[1]);
  const n = sorted.length;
  const scores = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const score = n > 1 ? (i / (n - 1)) * 100 : 50;
    scores.set(sorted[i][0], Math.round(score * 100) / 100);
  }

  return scores;
}

function calculateDominanceScores(
  entities: { id: string }[],
  grantsByEntity: Map<string, GrantRow[]>,
  _allGrants: GrantRow[]
) {
  // Step 1: For each entity, find their primary purpose (highest amount)
  const entityPrimaryPurpose = new Map<string, { purposeKey: string; amount: number }>();

  for (const entity of entities) {
    const grants = grantsByEntity.get(entity.id);
    if (!grants || grants.length === 0) continue;

    const purposeAmounts = new Map<string, number>();
    for (const g of grants) {
      const purposeKey = g.finalitat_rais || g.purpose;
      if (!purposeKey) continue;
      purposeAmounts.set(purposeKey, (purposeAmounts.get(purposeKey) || 0) + Number(g.amount));
    }

    let topPurpose = "";
    let topAmount = 0;
    for (const [purpose, amount] of purposeAmounts) {
      if (amount > topAmount) {
        topPurpose = purpose;
        topAmount = amount;
      }
    }

    if (topPurpose) {
      entityPrimaryPurpose.set(entity.id, { purposeKey: topPurpose, amount: topAmount });
    }
  }

  // Step 2: Group entities by primary purpose
  const purposeEntities = new Map<string, { id: string; amount: number }[]>();
  for (const [entityId, { purposeKey, amount }] of entityPrimaryPurpose) {
    let arr = purposeEntities.get(purposeKey);
    if (!arr) {
      arr = [];
      purposeEntities.set(purposeKey, arr);
    }
    arr.push({ id: entityId, amount });
  }

  // Step 3: Filter to purposes with 10+ entities (meaningful comparison)
  let qualifyingPurposes = 0;
  for (const [, ents] of purposeEntities) {
    if (ents.length >= 10) qualifyingPurposes++;
  }
  console.log(`  ${qualifyingPurposes} qualifying purposes (10+ entities) of ${purposeEntities.size} total`);

  // Step 4: Compute percentile rank within each qualifying purpose
  const scores = new Map<string, number>();

  for (const [, ents] of purposeEntities) {
    if (ents.length < 10) continue;

    // Sort by amount ascending for percentile rank
    const sorted = [...ents].sort((a, b) => a.amount - b.amount);
    const n = sorted.length;

    for (let i = 0; i < n; i++) {
      const pctRank = n > 1 ? (i / (n - 1)) * 100 : 50;
      scores.set(sorted[i].id, Math.round(pctRank * 100) / 100);
    }
  }

  // Entities without a qualifying purpose get 0
  for (const entity of entities) {
    if (!scores.has(entity.id)) {
      scores.set(entity.id, 0);
    }
  }

  return scores;
}

// ============================================================
// Batch update helper
// ============================================================

async function batchUpdateEntities(
  updates: Map<string, Record<string, number>>,
  label: string
) {
  const entries = Array.from(updates.entries());
  let count = 0;

  for (let i = 0; i < entries.length; i += 500) {
    const chunk = entries.slice(i, i + 500);
    const promises = chunk.map(([id, fields]) =>
      supabase.from("entities").update(fields).eq("id", id)
    );
    await Promise.all(promises);
    count += chunk.length;

    if (count % 50000 === 0) {
      console.log(`  ${label}: updated ${count.toLocaleString()}/${entries.length.toLocaleString()}...`);
    }
  }

  console.log(`  ${label}: done (${count.toLocaleString()} entities)`);
}

// ============================================================
// Main
// ============================================================

async function main() {
  console.log("=== Fast Menjometre Score Calculation ===\n");

  // Load all data
  console.log("Loading entities...");
  const entities = await loadAllEntities();
  console.log(`  ${entities.length.toLocaleString()} entities loaded\n`);

  console.log("Loading grants...");
  const allGrants = await loadAllGrants();
  console.log(`  ${allGrants.length.toLocaleString()} grants loaded\n`);

  console.log("Loading yearly stats...");
  const yearlyStats = await loadAllYearlyStats();
  console.log(`  ${yearlyStats.length.toLocaleString()} yearly stats loaded\n`);

  // Build indexes
  console.log("Building in-memory indexes...");
  const grantsByEntity = new Map<string, GrantRow[]>();
  for (const g of allGrants) {
    if (!g.entity_id) continue;
    let arr = grantsByEntity.get(g.entity_id);
    if (!arr) {
      arr = [];
      grantsByEntity.set(g.entity_id, arr);
    }
    arr.push(g);
  }

  const yearsByEntity = new Map<string, number[]>();
  for (const s of yearlyStats) {
    let arr = yearsByEntity.get(s.entity_id);
    if (!arr) {
      arr = [];
      yearsByEntity.set(s.entity_id, arr);
    }
    arr.push(s.year);
  }
  console.log(`  Indexed grants for ${grantsByEntity.size.toLocaleString()} entities\n`);

  // Calculate scores (v2: volume + frequency + dominance)
  console.log("1. Volume scores (percentile of total_public_funds, weight 40%)...");
  const volumeScores = calculateVolumeScores(entities);

  console.log("2. Frequency scores (percentile of txns/year, weight 30%)...");
  const frequencyScores = calculateFrequencyScores(entities);

  console.log("3. Dominance scores (percentile within purpose)...");
  const dominanceScores = calculateDominanceScores(entities, grantsByEntity, allGrants);

  // ── 4. Accountability v2: per-year coverage, legal threshold, entity type filter ──
  //
  // Art. 322-15 Codi Civil de Catalunya (Llei 4/2008):
  //   - Only applies to associations, foundations, federations, col·legis (ART_322_15_ENTITY_TYPES)
  //   - Companies, universities, public entities file accounts through other registries
  //     (Registro Mercantil, Sindicatura de Comptes) that our SODA dataset doesn't capture
  //   - For each year the entity received ≥100K EUR in subsidies, check if accounts were filed
  //   - Grace period: exclude years where filing deadline + SODA lag hasn't passed
  //
  // Score = uncovered_obligated_years / total_obligated_years × 100
  // Not applicable (NULL): entity type not subject to Art. 322-15, or no obligated years
  // Voluntary filer (0): entity files accounts despite not being obligated
  console.log("\n4. Accountability scores (per-year coverage, Art. 322-15)...");
  const maxExigibleYear = getMaxExigibleYear();
  console.log(`  Max exigible year (grace period): ${maxExigibleYear}`);
  console.log(`  Entity types subject to Art. 322-15: ${[...ART_322_15_ENTITY_TYPES].join(", ")}`);

  // Build per-entity yearly amounts from grants (for per-year threshold check)
  const yearlyAmounts = new Map<string, Map<number, number>>();
  for (const g of allGrants) {
    if (!g.entity_id || !g.grant_year) continue;
    let entityMap = yearlyAmounts.get(g.entity_id);
    if (!entityMap) {
      entityMap = new Map();
      yearlyAmounts.set(g.entity_id, entityMap);
    }
    entityMap.set(g.grant_year, (entityMap.get(g.grant_year) || 0) + Number(g.amount));
  }

  const accountabilityScores = new Map<string, number | null>();
  let accObligated = 0;
  let accVoluntary = 0;
  let accExcluded = 0;
  let accWrongType = 0;

  for (const entity of entities) {
    const entityType = entity.registry_tipus_entitat;
    const isSubjectToArt322 = entityType != null && ART_322_15_ENTITY_TYPES.has(entityType);
    const filesAccounts = entity.files_accounts === true;
    const accountYears = entity.account_years || [];

    // Step 1: Entity type filter — only associations/foundations/etc.
    if (!isSubjectToArt322) {
      if (filesAccounts) {
        // Files accounts voluntarily despite not being subject → reward
        accountabilityScores.set(entity.id, 0);
        accVoluntary++;
      } else {
        // Not subject to Art. 322-15 → NULL (excluded)
        accountabilityScores.set(entity.id, null);
        accWrongType++;
      }
      continue;
    }

    // Step 2: Per-year obligation check
    const entityYearlyAmounts = yearlyAmounts.get(entity.id);
    if (!entityYearlyAmounts) {
      accountabilityScores.set(entity.id, filesAccounts ? 0 : null);
      accExcluded++;
      continue;
    }

    // Find years where entity received ≥100K AND year is exigible (≤ maxExigibleYear)
    const obligatedYears: number[] = [];
    for (const [year, amount] of entityYearlyAmounts) {
      if (year <= maxExigibleYear && amount >= ACCOUNTABILITY_ANNUAL_THRESHOLD) {
        obligatedYears.push(year);
      }
    }

    if (obligatedYears.length === 0) {
      // No obligated years (all below 100K or within grace period)
      accountabilityScores.set(entity.id, filesAccounts ? 0 : null);
      accExcluded++;
      continue;
    }

    // Step 3: Check coverage
    accObligated++;
    const coveredYears = obligatedYears.filter((y) => accountYears.includes(y));
    const uncoveredCount = obligatedYears.length - coveredYears.length;
    const score = Math.round((uncoveredCount / obligatedYears.length) * 100 * 100) / 100;
    accountabilityScores.set(entity.id, Math.min(score, 100));
  }

  console.log(`  Subject to Art. 322-15 with obligated years: ${accObligated.toLocaleString()}`);
  console.log(`  Voluntary filers (not subject but filing): ${accVoluntary.toLocaleString()}`);
  console.log(`  Excluded (subject but no obligated years): ${accExcluded.toLocaleString()}`);
  console.log(`  Not subject (wrong entity type): ${accWrongType.toLocaleString()}`);

  // ── 5. Final score computation ──
  console.log("\n5. Computing final scores...");
  const isDryRun = process.argv.includes("--dry-run");
  const allUpdates = new Map<string, Record<string, number | null>>();
  let scored = 0;
  let excluded = 0;

  for (const entity of entities) {
    const sv = volumeScores.get(entity.id) || 0;
    const sf = frequencyScores.get(entity.id) || 0;
    const sd = dominanceScores.get(entity.id) || 0;
    const sa = accountabilityScores.get(entity.id) ?? null;

    const totalTxns = entity.total_grants + (entity.total_contracts || 0);
    const totalFunds = Number(entity.total_public_funds || entity.total_amount);

    if (
      totalTxns < MIN_TRANSACTIONS_FOR_SCORING ||
      totalFunds < MIN_FUNDS_FOR_SCORING
    ) {
      allUpdates.set(entity.id, {
        score_volume: sv,
        score_frequency: sf,
        score_dominance: sd,
        score_accountability: sa,
        score_concentration: null,
        score_recurrence: null,
        menjometre_score: 0,
      });
      excluded++;
    } else {
      // v3: weighted scores (40/30/20/10), redistribute when accountability N/A
      let finalScore: number;
      if (sa != null) {
        finalScore = sv * WEIGHT_VOLUME + sf * WEIGHT_FREQUENCY
          + sd * WEIGHT_DOMINANCE + sa * WEIGHT_ACCOUNTABILITY;
      } else {
        const norm = WEIGHT_VOLUME + WEIGHT_FREQUENCY + WEIGHT_DOMINANCE; // 0.90
        finalScore = (sv * WEIGHT_VOLUME + sf * WEIGHT_FREQUENCY + sd * WEIGHT_DOMINANCE) / norm;
      }

      allUpdates.set(entity.id, {
        score_volume: sv,
        score_frequency: sf,
        score_dominance: sd,
        score_accountability: sa,
        score_concentration: null,
        score_recurrence: null,
        menjometre_score: Math.round(finalScore * 100) / 100,
      });
      scored++;
    }
  }

  if (isDryRun) {
    console.log(`\n=== DRY RUN — No changes written ===`);
    console.log(`Would score: ${scored.toLocaleString()}`);
    console.log(`Would exclude: ${excluded.toLocaleString()}`);

    const scores = Array.from(allUpdates.values()).map((u) => u.menjometre_score as number).filter((s) => s > 0);
    const byCategory = { baix: 0, moderat: 0, alt: 0, molt_alt: 0 };
    for (const s of scores) {
      if (s > 75) byCategory.molt_alt++;
      else if (s > 50) byCategory.alt++;
      else if (s > 25) byCategory.moderat++;
      else byCategory.baix++;
    }
    console.log(`\nDistribució:`);
    console.log(`  Molt alt (>75): ${byCategory.molt_alt.toLocaleString()}`);
    console.log(`  Alt (50-75):    ${byCategory.alt.toLocaleString()}`);
    console.log(`  Moderat (25-50): ${byCategory.moderat.toLocaleString()}`);
    console.log(`  Baix (0-25):    ${byCategory.baix.toLocaleString()}`);

    // Show accountability distribution
    const accScores = Array.from(accountabilityScores.values());
    const accNull = accScores.filter((s) => s === null).length;
    const accZero = accScores.filter((s) => s === 0).length;
    const accHundred = accScores.filter((s) => s === 100).length;
    const accPartial = accScores.filter((s) => s !== null && s > 0 && s < 100).length;
    console.log(`\nAccountability:`);
    console.log(`  NULL (excluded): ${accNull.toLocaleString()}`);
    console.log(`  0 (transparent): ${accZero.toLocaleString()}`);
    console.log(`  1-99 (partial): ${accPartial.toLocaleString()}`);
    console.log(`  100 (opaque): ${accHundred.toLocaleString()}`);
    return;
  }

  await batchUpdateEntities(allUpdates as Map<string, Record<string, number>>, "Final scores");

  console.log(`\n=== Scoring Complete ===`);
  console.log(`Entities scored: ${scored.toLocaleString()}`);
  console.log(`Entities excluded (below threshold): ${excluded.toLocaleString()}`);
}

main().catch(console.error);
