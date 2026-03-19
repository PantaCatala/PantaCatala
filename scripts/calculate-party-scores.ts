/**
 * calculate-party-scores.ts
 *
 * Aggregates individual politician scores into party-level metrics.
 * Computes the "Índex Menjometre" per party — a composite measure of
 * professionalization, enrichment, influence, and opacity.
 *
 * Requires: politicians table populated with individual scores + party field.
 * Minimum 5 politicians per party for scoring (small sample protection).
 *
 * Usage:
 *   npx tsx scripts/calculate-party-scores.ts
 *   npx tsx scripts/calculate-party-scores.ts --dry-run
 */

import { execSync } from "child_process";
import { PARTY_ENTITY_SLUG } from "../src/lib/political/party-entity-mapping";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const MIN_POLITICIANS = 5;

const PSQL = "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

function runSQL(sql: string): string {
  return execSync(
    `${PSQL} -c ${JSON.stringify(sql)}`,
    { encoding: "utf-8", timeout: 60_000 }
  ).trim();
}

function rows(sql: string): string[][] {
  const raw = runSQL(sql);
  if (!raw) return [];
  return raw.split("\n").filter(Boolean).map((l) => l.split("|"));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function pctAbove(values: number[], threshold: number): number {
  if (values.length === 0) return 0;
  return (values.filter(v => v > threshold).length / values.length) * 100;
}

function percentileRank(value: number, allValues: number[]): number {
  if (allValues.length === 0) return 0;
  const below = allValues.filter(v => v < value).length;
  return (below / allValues.length) * 100;
}

// ---------------------------------------------------------------------------
// Data structures
// ---------------------------------------------------------------------------

interface PoliticianRow {
  id: string;
  party: string;
  years_in_office: number | null;
  political_seniority: number | null;
  continuity_ratio: number | null;
  score_opacitat: number | null;
  score_xarxa_control: number | null;
  score_efecte_carrec: number | null;
  score_acumulacio: number | null;
  score_retribucio: number | null;
  score_total: number | null;
  is_highlighted: boolean;
  salary_eur: number | null;
}

interface ConflictRow {
  politician_id: string;
  is_institutional: boolean;
  total_public_funds: number;
}

interface EfecteRow {
  politician_id: string;
  efecte_ratio: number | null;
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

function loadPoliticiansByParty(): Map<string, PoliticianRow[]> {
  const byParty = new Map<string, PoliticianRow[]>();
  for (const r of rows(
    `SELECT id, COALESCE(party, 'NA'), years_in_office, political_seniority, continuity_ratio, score_opacitat, score_xarxa_control, score_efecte_carrec, score_acumulacio, score_retribucio, score_total, is_highlighted, salary_eur FROM politicians WHERE party IS NOT NULL AND party != 'NA' ORDER BY party`
  )) {
    const p: PoliticianRow = {
      id: r[0],
      party: r[1],
      years_in_office: r[2] ? parseFloat(r[2]) : null,
      political_seniority: r[3] ? parseFloat(r[3]) : null,
      continuity_ratio: r[4] ? parseFloat(r[4]) : null,
      score_opacitat: r[5] ? parseFloat(r[5]) : null,
      score_xarxa_control: r[6] ? parseFloat(r[6]) : null,
      score_efecte_carrec: r[7] ? parseFloat(r[7]) : null,
      score_acumulacio: r[8] ? parseFloat(r[8]) : null,
      score_retribucio: r[9] ? parseFloat(r[9]) : null,
      score_total: r[10] ? parseFloat(r[10]) : null,
      is_highlighted: r[11] === 't',
      salary_eur: r[12] ? parseFloat(r[12]) : null,
    };
    const arr = byParty.get(p.party) || [];
    arr.push(p);
    byParty.set(p.party, arr);
  }
  return byParty;
}

function loadConflictsByPolitician(): Map<string, ConflictRow[]> {
  const map = new Map<string, ConflictRow[]>();
  for (const r of rows(
    `SELECT politician_id, is_institutional, total_public_funds FROM political_conflicts`
  )) {
    const c: ConflictRow = {
      politician_id: r[0],
      is_institutional: r[1] === 't',
      total_public_funds: parseFloat(r[2]) || 0,
    };
    const arr = map.get(r[0]) || [];
    arr.push(c);
    map.set(r[0], arr);
  }
  return map;
}

function loadEfecteByPolitician(): Map<string, EfecteRow> {
  const map = new Map<string, EfecteRow>();
  for (const r of rows(
    `SELECT politician_id, efecte_ratio FROM political_efecte_carrec`
  )) {
    map.set(r[0], { politician_id: r[0], efecte_ratio: r[1] ? parseFloat(r[1]) : null });
  }
  return map;
}

function lookupEntityId(party: string): { entity_id: string | null; entity_slug: string | null } {
  const slug = PARTY_ENTITY_SLUG[party];
  if (!slug) return { entity_id: null, entity_slug: null };
  const result = rows(`SELECT id FROM entities WHERE slug = '${slug}' LIMIT 1`);
  if (result.length > 0) {
    return { entity_id: result[0][0], entity_slug: slug };
  }
  return { entity_id: null, entity_slug: slug };
}

// ---------------------------------------------------------------------------
// Compute party scores
// ---------------------------------------------------------------------------

interface PartyScore {
  party: string;
  entity_id: string | null;
  entity_slug: string | null;
  politician_count: number;
  // 4 dimensions
  idx_professionalization: number;
  idx_enrichment: number;
  idx_influence: number;
  idx_opacity: number;
  idx_menjometre: number;
  // Sub-metrics
  median_years_in_office: number;
  pct_professional_politician: number;
  median_continuity: number;
  median_efecte_ratio: number;
  pct_enrichment_outlier: number;
  private_ties_per_capita: number;
  institutional_seats_per_capita: number;
  controlled_funds_per_capita: number;
  median_declaration_completeness: number;
  pct_incomplete_declaration: number;
  // Informative
  median_salary: number;
  total_salary_mass: number;
  pct_highlighted: number;
}

function computePartyScores(
  byParty: Map<string, PoliticianRow[]>,
  conflictsMap: Map<string, ConflictRow[]>,
  efecteMap: Map<string, EfecteRow>,
): PartyScore[] {
  const partyScores: PartyScore[] = [];
  const allPartyRawScores: Map<string, number[]> = new Map();

  // Collect raw dimension values per party for later percentile ranking
  const dimensionValues: Record<string, number[]> = {
    professionalization: [],
    enrichment: [],
    influence: [],
    opacity: [],
  };

  for (const [party, members] of byParty) {
    if (members.length < MIN_POLITICIANS) {
      console.log(`  ${party}: ${members.length} politicians — below minimum (${MIN_POLITICIANS}), skipping`);
      continue;
    }

    const entityRef = lookupEntityId(party);

    // -- Professionalization --
    const yearsValues = members.map(m => m.years_in_office).filter((v): v is number => v != null);
    const medianYears = median(yearsValues);
    const continuityValues = members.map(m => m.continuity_ratio).filter((v): v is number => v != null);
    const medianContinuity = median(continuityValues);
    // "Professional politician": ≥16 years AND continuity >0.80
    const pctProfessional = yearsValues.length > 0
      ? (members.filter(m =>
          (m.years_in_office ?? 0) >= 16 && (m.continuity_ratio ?? 0) > 0.80
        ).length / members.length) * 100
      : 0;

    // -- Enrichment --
    const efecteRatios = members
      .map(m => efecteMap.get(m.id)?.efecte_ratio)
      .filter((v): v is number => v != null && v > 0);
    const medianEfecteRatio = median(efecteRatios);
    const pctEnrichmentOutlier = efecteRatios.length > 0
      ? pctAbove(efecteRatios, 2.0)
      : 0;

    // -- Influence --
    let totalPrivateTies = 0;
    let totalInstitutionalSeats = 0;
    let totalControlledFunds = 0;
    for (const m of members) {
      const conflicts = conflictsMap.get(m.id) || [];
      for (const c of conflicts) {
        if (c.is_institutional) {
          totalInstitutionalSeats++;
        } else {
          totalPrivateTies++;
          totalControlledFunds += c.total_public_funds;
        }
      }
    }
    const privateTiesPerCapita = totalPrivateTies / members.length;
    const instSeatsPerCapita = totalInstitutionalSeats / members.length;
    const fundsPerCapita = totalControlledFunds / members.length;

    // -- Opacity --
    const opacityScores = members
      .map(m => m.score_opacitat)
      .filter((v): v is number => v != null);
    // Declaration completeness = inverse of opacity score
    const medianCompleteness = opacityScores.length > 0
      ? 100 - median(opacityScores)
      : 0;
    const pctIncomplete = opacityScores.length > 0
      ? pctAbove(opacityScores, 25) // >25 opacity = incomplete
      : 0;

    // -- Salary (informative) --
    const salaries = members.map(m => m.salary_eur).filter((v): v is number => v != null);
    const medianSalary = median(salaries);
    const totalSalaryMass = salaries.reduce((s, v) => s + v, 0);

    // -- Highlighted count --
    const pctHighlighted = (members.filter(m => m.is_highlighted).length / members.length) * 100;

    // Store raw dimension values for percentile ranking later
    // Higher = "more menjometre"
    const professionalizationRaw = medianYears + pctProfessional * 0.5;
    const enrichmentRaw = medianEfecteRatio + pctEnrichmentOutlier * 0.5;
    const influenceRaw = privateTiesPerCapita * 10 + instSeatsPerCapita * 5 + fundsPerCapita / 100000;
    const opacityRaw = 100 - medianCompleteness + pctIncomplete * 0.5;

    dimensionValues.professionalization.push(professionalizationRaw);
    dimensionValues.enrichment.push(enrichmentRaw);
    dimensionValues.influence.push(influenceRaw);
    dimensionValues.opacity.push(opacityRaw);

    partyScores.push({
      party,
      entity_id: entityRef.entity_id,
      entity_slug: entityRef.entity_slug,
      politician_count: members.length,
      idx_professionalization: professionalizationRaw, // Will be replaced with percentile
      idx_enrichment: enrichmentRaw,
      idx_influence: influenceRaw,
      idx_opacity: opacityRaw,
      idx_menjometre: 0, // Computed after percentile
      median_years_in_office: Math.round(medianYears * 100) / 100,
      pct_professional_politician: Math.round(pctProfessional * 100) / 100,
      median_continuity: Math.round(medianContinuity * 1000) / 1000,
      median_efecte_ratio: Math.round(medianEfecteRatio * 100) / 100,
      pct_enrichment_outlier: Math.round(pctEnrichmentOutlier * 100) / 100,
      private_ties_per_capita: Math.round(privateTiesPerCapita * 1000) / 1000,
      institutional_seats_per_capita: Math.round(instSeatsPerCapita * 1000) / 1000,
      controlled_funds_per_capita: Math.round(fundsPerCapita * 100) / 100,
      median_declaration_completeness: Math.round(medianCompleteness * 100) / 100,
      pct_incomplete_declaration: Math.round(pctIncomplete * 100) / 100,
      median_salary: Math.round(medianSalary * 100) / 100,
      total_salary_mass: Math.round(totalSalaryMass * 100) / 100,
      pct_highlighted: Math.round(pctHighlighted * 100) / 100,
    });
  }

  // Convert raw values to percentile ranks among all scored parties
  for (const ps of partyScores) {
    ps.idx_professionalization = Math.round(percentileRank(ps.idx_professionalization, dimensionValues.professionalization) * 100) / 100;
    ps.idx_enrichment = Math.round(percentileRank(ps.idx_enrichment, dimensionValues.enrichment) * 100) / 100;
    ps.idx_influence = Math.round(percentileRank(ps.idx_influence, dimensionValues.influence) * 100) / 100;
    ps.idx_opacity = Math.round(percentileRank(ps.idx_opacity, dimensionValues.opacity) * 100) / 100;

    // Weighted composite
    ps.idx_menjometre = Math.round((
      ps.idx_professionalization * 0.35 +
      ps.idx_enrichment * 0.25 +
      ps.idx_influence * 0.25 +
      ps.idx_opacity * 0.15
    ) * 100) / 100;
  }

  return partyScores;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  console.log("=== Party Score Calculator (Índex Menjometre) ===\n");

  const byParty = loadPoliticiansByParty();
  const conflictsMap = loadConflictsByPolitician();
  const efecteMap = loadEfecteByPolitician();

  console.log(`Parties with politicians: ${byParty.size}`);
  for (const [party, members] of [...byParty.entries()].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  ${party}: ${members.length}`);
  }

  const scores = computePartyScores(byParty, conflictsMap, efecteMap);
  console.log(`\nParties scored: ${scores.length}\n`);

  // Write to DB
  if (!DRY_RUN && scores.length > 0) {
    // Clear existing
    runSQL("DELETE FROM party_scores;");

    for (const ps of scores) {
      const entityIdSql = ps.entity_id ? `'${ps.entity_id}'` : "NULL";
      const entitySlugSql = ps.entity_slug ? `'${ps.entity_slug}'` : "NULL";

      runSQL(
        `INSERT INTO party_scores (party, entity_id, entity_slug, politician_count, idx_professionalization, idx_enrichment, idx_influence, idx_opacity, idx_menjometre, median_years_in_office, pct_professional_politician, median_continuity, median_efecte_ratio, pct_enrichment_outlier, private_ties_per_capita, institutional_seats_per_capita, controlled_funds_per_capita, median_declaration_completeness, pct_incomplete_declaration, median_salary, total_salary_mass, pct_highlighted) VALUES ('${ps.party}', ${entityIdSql}, ${entitySlugSql}, ${ps.politician_count}, ${ps.idx_professionalization}, ${ps.idx_enrichment}, ${ps.idx_influence}, ${ps.idx_opacity}, ${ps.idx_menjometre}, ${ps.median_years_in_office}, ${ps.pct_professional_politician}, ${ps.median_continuity}, ${ps.median_efecte_ratio}, ${ps.pct_enrichment_outlier}, ${ps.private_ties_per_capita}, ${ps.institutional_seats_per_capita}, ${ps.controlled_funds_per_capita}, ${ps.median_declaration_completeness}, ${ps.pct_incomplete_declaration}, ${ps.median_salary}, ${ps.total_salary_mass}, ${ps.pct_highlighted});`
      );
    }
    console.log(`  Written ${scores.length} party scores to DB.`);
  } else if (DRY_RUN) {
    console.log("  [DRY-RUN] Would write party scores.");
  }

  // Print results
  console.log("\n=== Índex Menjometre per Partit ===\n");
  const sorted = [...scores].sort((a, b) => b.idx_menjometre - a.idx_menjometre);
  console.log("Party".padEnd(20) + "N".padStart(5) + "Prof".padStart(8) + "Enrich".padStart(8) + "Influ".padStart(8) + "Opac".padStart(8) + "INDEX".padStart(8));
  console.log("-".repeat(63));
  for (const ps of sorted) {
    console.log(
      ps.party.padEnd(20) +
      String(ps.politician_count).padStart(5) +
      ps.idx_professionalization.toFixed(1).padStart(8) +
      ps.idx_enrichment.toFixed(1).padStart(8) +
      ps.idx_influence.toFixed(1).padStart(8) +
      ps.idx_opacity.toFixed(1).padStart(8) +
      ps.idx_menjometre.toFixed(1).padStart(8)
    );
  }

  // Sub-metrics
  console.log("\n=== Sub-metrics Detail ===\n");
  for (const ps of sorted) {
    console.log(`${ps.party} (N=${ps.politician_count}):`);
    console.log(`  Professionalization: median ${ps.median_years_in_office} years, ${ps.pct_professional_politician}% professional, continuity ${ps.median_continuity}`);
    console.log(`  Enrichment: median efecte ratio ${ps.median_efecte_ratio}, ${ps.pct_enrichment_outlier}% outliers (>2.0)`);
    console.log(`  Influence: ${ps.private_ties_per_capita} private ties/capita, ${ps.institutional_seats_per_capita} inst seats/capita, ${ps.controlled_funds_per_capita} EUR/capita`);
    console.log(`  Opacity: ${ps.median_declaration_completeness}% complete, ${ps.pct_incomplete_declaration}% incomplete`);
    console.log(`  Salary: median ${ps.median_salary} EUR, mass ${ps.total_salary_mass} EUR`);
    console.log(`  Highlighted: ${ps.pct_highlighted}%`);
    console.log();
  }
}

main();
