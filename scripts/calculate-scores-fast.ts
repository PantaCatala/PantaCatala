/**
 * Fast score calculation — loads all data in memory to avoid 375K individual queries.
 *
 * The lib/scoring/ modules work row-by-row, which is too slow for 375K entities.
 * This script does the same math but loads grants + entities in bulk first.
 *
 * Usage: npx tsx scripts/calculate-scores-fast.ts
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const MIN_GRANTS_FOR_SCORING = 3;
const MIN_AMOUNT_FOR_SCORING = 5_000;
const MIN_PURPOSE_TOTAL = 100_000;

// ============================================================
// Paginated data loading (avoids Supabase 1000-row default)
// ============================================================

async function loadAllEntities() {
  const entities: {
    id: string;
    slug: string;
    total_amount: number;
    total_grants: number;
    first_grant_year: number | null;
    last_grant_year: number | null;
    score_accountability: number | null;
  }[] = [];

  let lastId = "00000000-0000-0000-0000-000000000000";
  while (true) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, slug, total_amount, total_grants, first_grant_year, last_grant_year, score_accountability")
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
  entities: { id: string; total_amount: number; total_grants: number }[]
) {
  // Only compute percentile within scored population (3+ grants, 5K+ EUR)
  const scoredEntities = entities.filter(
    (e) => e.total_grants >= MIN_GRANTS_FOR_SCORING && Number(e.total_amount) >= MIN_AMOUNT_FOR_SCORING
  );
  const sorted = [...scoredEntities].sort((a, b) => Number(a.total_amount) - Number(b.total_amount));
  const n = sorted.length;
  const scores = new Map<string, number>();

  for (let i = 0; i < n; i++) {
    const score = n > 1 ? (i / (n - 1)) * 100 : 50;
    scores.set(sorted[i].id, Math.round(score * 100) / 100);
  }

  return scores;
}

function calculateConcentrationScores(
  entities: { id: string; total_amount: number }[],
  grantsByEntity: Map<string, GrantRow[]>
) {
  const scores = new Map<string, number>();

  for (const entity of entities) {
    const grants = grantsByEntity.get(entity.id);
    if (!grants || grants.length === 0 || Number(entity.total_amount) <= 0) {
      scores.set(entity.id, 0);
      continue;
    }

    // Aggregate by department
    const deptTotals = new Map<string, number>();
    for (const g of grants) {
      const current = deptTotals.get(g.department) || 0;
      deptTotals.set(g.department, current + Number(g.amount));
    }

    // Calculate HHI
    const totalAmount = Number(entity.total_amount);
    let hhi = 0;
    for (const [, amount] of Array.from(deptTotals.entries())) {
      const share = amount / totalAmount;
      hhi += share * share;
    }

    scores.set(entity.id, Math.min(Math.round(hhi * 100 * 100) / 100, 100));
  }

  return scores;
}

function calculateRecurrenceScores(
  entities: { id: string; first_grant_year: number | null; last_grant_year: number | null }[],
  yearsByEntity: Map<string, number[]>
) {
  const scores = new Map<string, number>();

  for (const entity of entities) {
    const firstYear = entity.first_grant_year;
    const lastYear = entity.last_grant_year;

    if (!firstYear || !lastYear) {
      scores.set(entity.id, 0);
      continue;
    }

    const maxPossibleYears = lastYear - firstYear + 1;
    if (maxPossibleYears < 2) {
      scores.set(entity.id, 0);
      continue;
    }

    const years = (yearsByEntity.get(entity.id) || []).sort((a, b) => a - b);
    if (years.length === 0) {
      scores.set(entity.id, 0);
      continue;
    }

    // Find max consecutive streak
    let maxStreak = 1;
    let currentStreak = 1;
    for (let i = 1; i < years.length; i++) {
      if (years[i] === years[i - 1] + 1) {
        currentStreak++;
        maxStreak = Math.max(maxStreak, currentStreak);
      } else {
        currentStreak = 1;
      }
    }

    const score = Math.round((maxStreak / maxPossibleYears) * 100 * 100) / 100;
    scores.set(entity.id, Math.min(score, 100));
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

  // Calculate scores
  console.log("1. Volume scores (percentile rank)...");
  const volumeScores = calculateVolumeScores(entities);

  console.log("2. Concentration scores (HHI)...");
  const concentrationScores = calculateConcentrationScores(entities, grantsByEntity);

  console.log("3. Recurrence scores (consecutive years)...");
  const recurrenceScores = calculateRecurrenceScores(entities, yearsByEntity);

  console.log("4. Dominance scores (purpose share)...");
  const dominanceScores = calculateDominanceScores(entities, grantsByEntity, allGrants);

  // Build combined update payload
  console.log("\n5. Computing final scores and writing to DB...");
  const allUpdates = new Map<string, Record<string, number>>();
  let scored = 0;
  let excluded = 0;

  for (const entity of entities) {
    const sv = volumeScores.get(entity.id) || 0;
    const sc = concentrationScores.get(entity.id) || 0;
    const sr = recurrenceScores.get(entity.id) || 0;
    const sd = dominanceScores.get(entity.id) || 0;

    const sa = entity.score_accountability;

    if (
      entity.total_grants < MIN_GRANTS_FOR_SCORING ||
      Number(entity.total_amount) < MIN_AMOUNT_FOR_SCORING
    ) {
      allUpdates.set(entity.id, {
        score_volume: sv,
        score_concentration: sc,
        score_recurrence: sr,
        score_dominance: sd,
        menjometre_score: 0,
      });
      excluded++;
    } else {
      // Use 5-component average when accountability score exists, else 4-component
      const finalScore = sa != null
        ? (sv + sc + sr + sd + sa) / 5
        : (sv + sc + sr + sd) / 4;
      allUpdates.set(entity.id, {
        score_volume: sv,
        score_concentration: sc,
        score_recurrence: sr,
        score_dominance: sd,
        menjometre_score: Math.round(finalScore * 100) / 100,
      });
      scored++;
    }
  }

  await batchUpdateEntities(allUpdates, "Final scores");

  console.log(`\n=== Scoring Complete ===`);
  console.log(`Entities scored: ${scored.toLocaleString()}`);
  console.log(`Entities excluded (below threshold): ${excluded.toLocaleString()}`);
}

main().catch(console.error);
