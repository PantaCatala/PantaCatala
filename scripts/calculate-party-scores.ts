/**
 * calculate-party-scores.ts
 *
 * Aggregates individual politician scores into party-level metrics.
 * Computes the "Índex Menjometre" per party — a composite of 5 dimensions:
 *
 *   1. Professionalització (25%) — Mediana anys + % professionals
 *   2. Efecte Càrrec       (20%) — Mediana salt percentil patrimonial
 *   3. Pes Institucional   (25%) — Quota salary-weighted del partit
 *   4. Vinculacions        (15%) — Vincles BORME privats per capita + fons
 *   5. Incompletesa        (15%) — Completesa declaracions (source='live', diputats only)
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
  peer_group: string;
  source: string;
  years_in_office: number | null;
  political_seniority: number | null;
  continuity_ratio: number | null;
  score_opacitat: number | null;
  score_xarxa_control: number | null;
  score_efecte_carrec: number | null;
  score_acumulacio: number | null;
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
  salt_percentil: number | null;
}

interface DeclarationRow {
  politician_id: string;
  source: string;
  real_estate_count: number;
  financial_assets_total: number;
  vehicles_count: number;
  debts_total: number;
  total_assets: number;
  total_patrimony_net: number;
}

// ---------------------------------------------------------------------------
// Load
// ---------------------------------------------------------------------------

function loadPoliticiansByParty(): Map<string, PoliticianRow[]> {
  const byParty = new Map<string, PoliticianRow[]>();
  for (const r of rows(
    `SELECT id, COALESCE(party, 'NA'), years_in_office, political_seniority, continuity_ratio, score_opacitat, score_xarxa_control, score_efecte_carrec, score_acumulacio, score_total, is_highlighted, salary_eur, COALESCE(peer_group, 'Altres alts càrrecs'), COALESCE(source, 'unknown') FROM politicians WHERE party IS NOT NULL AND party != 'NA' ORDER BY party`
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
      score_total: r[9] ? parseFloat(r[9]) : null,
      is_highlighted: r[10] === 't',
      salary_eur: r[11] ? parseFloat(r[11]) : null,
      peer_group: r[12],
      source: r[13],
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
    `SELECT politician_id, efecte_ratio, salt_percentil FROM political_efecte_carrec`
  )) {
    map.set(r[0], {
      politician_id: r[0],
      efecte_ratio: r[1] ? parseFloat(r[1]) : null,
      salt_percentil: r[2] ? parseFloat(r[2]) : null,
    });
  }
  return map;
}

/**
 * Load declaration completeness ONLY from source='live' (reliable format).
 * Returns per-politician: completeness score 0-1.
 */
function loadLiveDeclarationCompleteness(): Map<string, number> {
  const map = new Map<string, number>();
  for (const r of rows(
    `SELECT politician_id, real_estate_count, real_estate_total, financial_assets_total, vehicles_count, debts_total, total_assets, total_patrimony_net FROM political_declarations WHERE source = 'live' ORDER BY politician_id, legislature DESC`
  )) {
    const pid = r[0];
    if (map.has(pid)) continue; // take first (latest legislature)

    const hasRE = (parseFloat(r[1]) || 0) > 0 || (parseFloat(r[2]) || 0) > 0;
    const hasFin = (parseFloat(r[3]) || 0) > 0;
    const hasVeh = (parseFloat(r[4]) || 0) > 0;
    const totalAssets = parseFloat(r[6]) || 0;
    const totalNet = parseFloat(r[7]) || 0;
    const hasDebt = (parseFloat(r[5]) || 0) > 0 || totalNet < totalAssets;

    const cats = [hasRE, hasFin, hasVeh, hasDebt];
    const filled = cats.filter(Boolean).length;
    const hasAny = filled > 0;

    const completeness = hasAny ? 0.5 + 0.5 * (filled / 4) : 0.5;
    map.set(pid, completeness);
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
// Compute party scores — 5 dimensions
// ---------------------------------------------------------------------------

interface PartyScore {
  party: string;
  entity_id: string | null;
  entity_slug: string | null;
  politician_count: number;
  // 5 dimensions (new)
  idx_professionalization: number;
  idx_enrichment: number;      // now uses salt_percentil
  idx_pes_institucional: number;
  idx_vinculacions: number;    // renamed from idx_influence
  idx_incompletesa: number;    // renamed from idx_opacity, diputats only
  idx_menjometre: number;
  // Legacy compat (kept for backwards compat, mirrors new values)
  idx_influence: number;
  idx_opacity: number;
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
  median_salary: number;
  total_salary_mass: number;
  pct_highlighted: number;
}

function computePartyScores(
  byParty: Map<string, PoliticianRow[]>,
  conflictsMap: Map<string, ConflictRow[]>,
  efecteMap: Map<string, EfecteRow>,
  liveCompleteness: Map<string, number>,
): PartyScore[] {
  const partyScores: PartyScore[] = [];

  const dimensionValues: Record<string, number[]> = {
    professionalization: [],
    enrichment: [],
    pes_institucional: [],
    vinculacions: [],
    incompletesa: [],
  };

  // Pre-compute total salary across ALL politicians for pes institucional
  let globalTotalSalary = 0;
  for (const [, members] of byParty) {
    if (members.length < MIN_POLITICIANS) continue;
    for (const m of members) {
      if (m.salary_eur != null) globalTotalSalary += m.salary_eur;
    }
  }

  for (const [party, members] of byParty) {
    if (members.length < MIN_POLITICIANS) {
      console.log(`  ${party}: ${members.length} politicians — below minimum (${MIN_POLITICIANS}), skipping`);
      continue;
    }

    const entityRef = lookupEntityId(party);

    // -- 1. Professionalització (25%) --
    // Zero-discretionary: mediana d'anys en càrrec de tots els membres del partit.
    // El percentil entre partits determina el score (0-100). Cap llindar arbitrari.
    const yearsValues = members.map(m => m.years_in_office).filter((v): v is number => v != null);
    const medianYears = median(yearsValues);
    const continuityValues = members.map(m => m.continuity_ratio).filter((v): v is number => v != null);
    const medianContinuity = median(continuityValues);
    // Legacy field kept for display but NOT used in scoring formula
    const pctProfessional = yearsValues.length > 0
      ? (members.filter(m =>
          (m.years_in_office ?? 0) >= 16 && (m.continuity_ratio ?? 0) > 0.80
        ).length / members.length) * 100
      : 0;

    // -- 2. Efecte Càrrec (20%) — uses salt_percentil when available, falls back to efecte_ratio --
    const saltPercentils = members
      .map(m => efecteMap.get(m.id)?.salt_percentil)
      .filter((v): v is number => v != null);
    const efecteRatios = members
      .map(m => efecteMap.get(m.id)?.efecte_ratio)
      .filter((v): v is number => v != null && v > 0);

    // Prefer salt_percentil (new method); fall back to efecte_ratio
    const medianEfecteRatio = median(efecteRatios);
    const medianSaltPercentil = saltPercentils.length > 0 ? median(saltPercentils) : null;
    const pctEnrichmentOutlier = efecteRatios.length > 0
      ? pctAbove(efecteRatios, 2.0)
      : 0;

    // -- 3. Pes Institucional (25%) — salary-weighted quota --
    const partySalary = members
      .filter(m => m.salary_eur != null)
      .reduce((sum, m) => sum + (m.salary_eur ?? 0), 0);
    const pesInstitucionalRaw = globalTotalSalary > 0
      ? (partySalary / globalTotalSalary) * 100
      : 0;

    // -- 4. Vinculacions (15%) — private BORME ties per capita + funds --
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

    // -- 5. Incompletesa (15%) — ONLY diputats, ONLY source='live' declarations --
    const diputatMembers = members.filter(m =>
      m.peer_group === 'Diputat' || m.source === 'parlament' || m.source === '3cat'
    );
    const diputatOpacityScores: number[] = [];
    for (const dm of diputatMembers) {
      const completeness = liveCompleteness.get(dm.id);
      if (completeness != null) {
        // Incompleteness = 1 - completeness (higher = more incomplete)
        diputatOpacityScores.push(1 - completeness);
      }
    }
    const medianCompleteness = diputatOpacityScores.length > 0
      ? 100 * (1 - median(diputatOpacityScores))
      : 0;
    const pctIncomplete = diputatOpacityScores.length > 0
      ? pctAbove(diputatOpacityScores.map(v => v * 100), 25)
      : 0;

    // -- Salary (informative) --
    const salaries = members.map(m => m.salary_eur).filter((v): v is number => v != null);
    const medianSalary = median(salaries);
    const totalSalaryMass = salaries.reduce((s, v) => s + v, 0);

    // -- Highlighted count --
    const pctHighlighted = (members.filter(m => m.is_highlighted).length / members.length) * 100;

    // Store raw dimension values for percentile ranking
    // Professionalització = mediana anys en càrrec (zero-discretionary)
    const professionalizationRaw = medianYears;
    // Enrichment: prefer salt_percentil median, else use efecte_ratio
    const enrichmentRaw = medianSaltPercentil != null
      ? medianSaltPercentil
      : medianEfecteRatio + pctEnrichmentOutlier * 0.5;
    const vinculacionsRaw = privateTiesPerCapita * 10 + instSeatsPerCapita * 5 + fundsPerCapita / 100000;
    // Incompletesa = mediana d'incompletesa dels diputats (zero-discretionary)
    const incompletesaRaw = diputatOpacityScores.length > 0
      ? median(diputatOpacityScores) * 100
      : 0;

    dimensionValues.professionalization.push(professionalizationRaw);
    dimensionValues.enrichment.push(enrichmentRaw);
    dimensionValues.pes_institucional.push(pesInstitucionalRaw);
    dimensionValues.vinculacions.push(vinculacionsRaw);
    if (diputatOpacityScores.length > 0) {
      dimensionValues.incompletesa.push(incompletesaRaw);
    }

    partyScores.push({
      party,
      entity_id: entityRef.entity_id,
      entity_slug: entityRef.entity_slug,
      politician_count: members.length,
      idx_professionalization: professionalizationRaw,
      idx_enrichment: enrichmentRaw,
      idx_pes_institucional: pesInstitucionalRaw,
      idx_vinculacions: vinculacionsRaw,
      idx_incompletesa: incompletesaRaw,
      idx_influence: vinculacionsRaw, // legacy compat
      idx_opacity: incompletesaRaw,    // legacy compat
      idx_menjometre: 0,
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
    ps.idx_pes_institucional = Math.round(percentileRank(ps.idx_pes_institucional, dimensionValues.pes_institucional) * 100) / 100;
    ps.idx_vinculacions = Math.round(percentileRank(ps.idx_vinculacions, dimensionValues.vinculacions) * 100) / 100;

    // Incompletesa: only percentile if party has diputat data
    if (ps.idx_incompletesa > 0 && dimensionValues.incompletesa.length > 0) {
      ps.idx_incompletesa = Math.round(percentileRank(ps.idx_incompletesa, dimensionValues.incompletesa) * 100) / 100;
    }

    // Legacy compat mirrors
    ps.idx_influence = ps.idx_vinculacions;
    ps.idx_opacity = ps.idx_incompletesa;

    // Weighted composite — 5 dimensions
    const weights = {
      prof: 0.25,
      enrichment: 0.20,
      pes: 0.25,
      vinc: 0.15,
      incomp: 0.15,
    };

    // If no incompletesa data, redistribute weight
    const hasIncompletesa = ps.idx_incompletesa > 0;
    if (hasIncompletesa) {
      ps.idx_menjometre = Math.round((
        ps.idx_professionalization * weights.prof +
        ps.idx_enrichment * weights.enrichment +
        ps.idx_pes_institucional * weights.pes +
        ps.idx_vinculacions * weights.vinc +
        ps.idx_incompletesa * weights.incomp
      ) * 100) / 100;
    } else {
      // Redistribute incompletesa weight proportionally
      const totalW = weights.prof + weights.enrichment + weights.pes + weights.vinc;
      ps.idx_menjometre = Math.round((
        ps.idx_professionalization * (weights.prof / totalW) +
        ps.idx_enrichment * (weights.enrichment / totalW) +
        ps.idx_pes_institucional * (weights.pes / totalW) +
        ps.idx_vinculacions * (weights.vinc / totalW)
      ) * 100) / 100;
    }
  }

  return partyScores;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  console.log("=== Party Score Calculator v2 (5 Dimensions) ===\n");

  const byParty = loadPoliticiansByParty();
  const conflictsMap = loadConflictsByPolitician();
  const efecteMap = loadEfecteByPolitician();
  const liveCompleteness = loadLiveDeclarationCompleteness();

  console.log(`Parties with politicians: ${byParty.size}`);
  console.log(`Live declarations for completeness: ${liveCompleteness.size}`);
  for (const [party, members] of [...byParty.entries()].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  ${party}: ${members.length}`);
  }

  const scores = computePartyScores(byParty, conflictsMap, efecteMap, liveCompleteness);
  console.log(`\nParties scored: ${scores.length}\n`);

  // Write to DB
  if (!DRY_RUN && scores.length > 0) {
    runSQL("DELETE FROM party_scores;");

    for (const ps of scores) {
      const entityIdSql = ps.entity_id ? `'${ps.entity_id}'` : "NULL";
      const entitySlugSql = ps.entity_slug ? `'${ps.entity_slug}'` : "NULL";

      runSQL(
        `INSERT INTO party_scores (party, entity_id, entity_slug, politician_count, idx_professionalization, idx_enrichment, idx_influence, idx_opacity, idx_menjometre, idx_pes_institucional, idx_vinculacions, idx_incompletesa, median_years_in_office, pct_professional_politician, median_continuity, median_efecte_ratio, pct_enrichment_outlier, private_ties_per_capita, institutional_seats_per_capita, controlled_funds_per_capita, median_declaration_completeness, pct_incomplete_declaration, median_salary, total_salary_mass, pct_highlighted) VALUES ('${ps.party}', ${entityIdSql}, ${entitySlugSql}, ${ps.politician_count}, ${ps.idx_professionalization}, ${ps.idx_enrichment}, ${ps.idx_influence}, ${ps.idx_opacity}, ${ps.idx_menjometre}, ${ps.idx_pes_institucional}, ${ps.idx_vinculacions}, ${ps.idx_incompletesa}, ${ps.median_years_in_office}, ${ps.pct_professional_politician}, ${ps.median_continuity}, ${ps.median_efecte_ratio}, ${ps.pct_enrichment_outlier}, ${ps.private_ties_per_capita}, ${ps.institutional_seats_per_capita}, ${ps.controlled_funds_per_capita}, ${ps.median_declaration_completeness}, ${ps.pct_incomplete_declaration}, ${ps.median_salary}, ${ps.total_salary_mass}, ${ps.pct_highlighted});`
      );
    }
    console.log(`  Written ${scores.length} party scores to DB.`);
  } else if (DRY_RUN) {
    console.log("  [DRY-RUN] Would write party scores.");
  }

  // Print results
  console.log("\n=== Índex Menjometre per Partit (v2 — 5 Dimensions) ===\n");
  const sorted = [...scores].sort((a, b) => b.idx_menjometre - a.idx_menjometre);
  console.log("Party".padEnd(20) + "N".padStart(5) + "Prof".padStart(8) + "EfCar".padStart(8) + "Pes".padStart(8) + "Vinc".padStart(8) + "Incomp".padStart(8) + "INDEX".padStart(8));
  console.log("-".repeat(73));
  for (const ps of sorted) {
    console.log(
      ps.party.padEnd(20) +
      String(ps.politician_count).padStart(5) +
      ps.idx_professionalization.toFixed(1).padStart(8) +
      ps.idx_enrichment.toFixed(1).padStart(8) +
      ps.idx_pes_institucional.toFixed(1).padStart(8) +
      ps.idx_vinculacions.toFixed(1).padStart(8) +
      ps.idx_incompletesa.toFixed(1).padStart(8) +
      ps.idx_menjometre.toFixed(1).padStart(8)
    );
  }

  // Sub-metrics
  console.log("\n=== Sub-metrics Detail ===\n");
  for (const ps of sorted) {
    console.log(`${ps.party} (N=${ps.politician_count}):`);
    console.log(`  Professionalization: median ${ps.median_years_in_office} years, ${ps.pct_professional_politician}% professional, continuity ${ps.median_continuity}`);
    console.log(`  Efecte Càrrec: median efecte ratio ${ps.median_efecte_ratio}, ${ps.pct_enrichment_outlier}% outliers (>2.0)`);
    console.log(`  Pes Institucional: ${ps.idx_pes_institucional.toFixed(1)} (salary quota)`);
    console.log(`  Vinculacions: ${ps.private_ties_per_capita} private ties/capita, ${ps.institutional_seats_per_capita} inst seats/capita`);
    console.log(`  Incompletesa: ${ps.median_declaration_completeness}% complete (diputats only, source='live'), ${ps.pct_incomplete_declaration}% incomplete`);
    console.log(`  Salary: median ${ps.median_salary} EUR, mass ${ps.total_salary_mass} EUR`);
    console.log(`  Highlighted: ${ps.pct_highlighted}%`);
    console.log();
  }
}

main();
