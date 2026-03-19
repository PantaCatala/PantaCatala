/**
 * calculate-political-scores.ts
 *
 * Computes 5-component political scoring using peer-group percentile comparison.
 * Detects outliers — does NOT criminalise. Most politicians will score low.
 *
 * Components (weighted, 4 total):
 *   1. Acumulació Temporal (30%)   — Years living from public funds
 *   2. Xarxa de Control   (30%)   — Private ties + institutional accumulation (clientelism core signal)
 *   3. Efecte Càrrec      (27.5%) — Patrimony growth vs expected savings
 *   4. Opacitat           (12.5%) — Declaration completeness vs peers
 *
 * Retribució eliminated: salary set by law/decree, not personal choice.
 * Already captured by Efecte Càrrec (patrimony change vs expected savings from salary).
 *
 * "Destacat" flag: ≥3 components, ≥2 in top 10% OR 1 in top 2%
 *
 * Usage:
 *   npx tsx scripts/calculate-political-scores.ts
 *   npx tsx scripts/calculate-political-scores.ts --dry-run
 *   npx tsx scripts/calculate-political-scores.ts --politician="OSCAR ORDEIG MOLIST"
 */

import { execSync } from "child_process";
import { readFileSync, existsSync } from "fs";
import { join } from "path";

// ---------------------------------------------------------------------------
// Name normalization (must match import-political-data.ts)
// ---------------------------------------------------------------------------
function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const POLITICIAN_FILTER = args
  .find((a) => a.startsWith("--politician="))
  ?.replace("--politician=", "");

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

// ---------------------------------------------------------------------------
// Statistical helpers
// ---------------------------------------------------------------------------

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function percentile(value: number, allValues: number[]): number {
  if (allValues.length === 0) return 0;
  const below = allValues.filter(v => v < value).length;
  return (below / allValues.length) * 100;
}

function iqr(values: number[]): { q1: number; q3: number; iqr: number } {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const q1 = sorted[Math.floor(n * 0.25)];
  const q3 = sorted[Math.floor(n * 0.75)];
  return { q1, q3, iqr: q3 - q1 };
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

interface Politician {
  id: string;
  name: string;
  name_normalized: string;
  source: string;
  salary_eur: number | null;
  appointment_date: string | null;
  cessation_date: string | null;
  peer_group: string;
  party: string;
}

function loadPoliticians(): Politician[] {
  const where = POLITICIAN_FILTER
    ? ` WHERE name_normalized = '${POLITICIAN_FILTER.replace(/'/g, "''")}'`
    : "";
  return rows(
    `SELECT id, name, name_normalized, source, salary_eur, appointment_date::text, cessation_date::text, COALESCE(peer_group, 'Altres alts càrrecs'), COALESCE(party, 'NA') FROM politicians${where} ORDER BY name_normalized`
  ).map((r) => ({
    id: r[0],
    name: r[1],
    name_normalized: r[2],
    source: r[3],
    salary_eur: r[4] ? parseFloat(r[4]) : null,
    appointment_date: r[5] || null,
    cessation_date: r[6] || null,
    peer_group: r[7],
    party: r[8],
  }));
}

interface Declaration {
  legislature: number;
  real_estate_count: number;
  real_estate_total: number;
  financial_assets_total: number;
  vehicles_count: number;
  debts_total: number;
  total_assets: number;
  total_patrimony_net: number;
  declaration_date: string;
}

function loadDeclarations(): Map<string, Declaration[]> {
  const map = new Map<string, Declaration[]>();
  // ONLY load source='live' declarations for opacity scoring (consistent format, no parsing gaps)
  for (const r of rows(
    `SELECT politician_id, legislature, real_estate_count, real_estate_total, financial_assets_total, vehicles_count, debts_total, total_assets, total_patrimony_net, declaration_date FROM political_declarations WHERE source = 'live' ORDER BY politician_id, legislature`
  )) {
    const pid = r[0];
    const d: Declaration = {
      legislature: parseInt(r[1], 10),
      real_estate_count: parseFloat(r[2]) || 0,
      real_estate_total: parseFloat(r[3]) || 0,
      financial_assets_total: parseFloat(r[4]) || 0,
      vehicles_count: parseFloat(r[5]) || 0,
      debts_total: parseFloat(r[6]) || 0,
      total_assets: parseFloat(r[7]) || 0,
      total_patrimony_net: parseFloat(r[8]) || 0,
      declaration_date: r[9] || "",
    };
    const arr = map.get(pid) || [];
    arr.push(d);
    map.set(pid, arr);
  }
  return map;
}

interface Conflict {
  borme_person_name: string;
  company_nif: string;
  borme_role_type: string;
  is_institutional: boolean;
  total_public_funds: number;
}

function loadConflicts(): Map<string, Conflict[]> {
  const map = new Map<string, Conflict[]>();
  for (const r of rows(
    `SELECT politician_id, borme_role_type, is_institutional, total_public_funds, borme_person_name, company_nif FROM political_conflicts ORDER BY politician_id`
  )) {
    const c: Conflict = {
      borme_role_type: r[1] || "unknown",
      is_institutional: r[2] === "t",
      total_public_funds: parseFloat(r[3]) || 0,
      borme_person_name: r[4] || "",
      company_nif: r[5] || "",
    };
    const arr = map.get(r[0]) || [];
    arr.push(c);
    map.set(r[0], arr);
  }
  return map;
}

interface EfecteCàrrec {
  change_eur: number;
  efecte_ratio: number | null;
  salt_percentil: number | null;
}

function loadEfecteCàrrec(): Map<string, EfecteCàrrec> {
  const map = new Map();
  for (const r of rows(
    `SELECT politician_id, change_eur, efecte_ratio, salt_percentil FROM political_efecte_carrec`
  )) {
    map.set(r[0], {
      change_eur: parseFloat(r[1]) || 0,
      efecte_ratio: r[2] ? parseFloat(r[2]) : null,
      salt_percentil: r[3] ? parseFloat(r[3]) : null,
    });
  }
  return map;
}

// ---------------------------------------------------------------------------
// BORME remuneration enrichment
// ---------------------------------------------------------------------------

interface BormeRemuneration {
  is_remunerated: boolean;
  remuneration_amount: number;
  confidence: string;
}

/** Key: "NORMALIZED_NAME|COMPANY_NIF" → remuneration data */
type RemunerationLookup = Map<string, BormeRemuneration>;

function loadBormeRemuneration(): RemunerationLookup {
  const filePath = join(process.cwd(), "internal/raw-political-data/borme_remuneration_enrichment.json");
  if (!existsSync(filePath)) {
    console.warn("  BORME remuneration file not found, skipping enrichment");
    return new Map();
  }
  const raw = JSON.parse(readFileSync(filePath, "utf-8")) as Array<{
    borme_person_name: string;
    company_name: string;
    company_nif: string;
    role: string;
    is_remunerated: boolean;
    remuneration_amount: number;
    confidence: string;
  }>;
  const lookup: RemunerationLookup = new Map();
  for (const entry of raw) {
    const key = `${entry.borme_person_name}|${entry.company_nif}`;
    lookup.set(key, {
      is_remunerated: entry.is_remunerated,
      remuneration_amount: entry.remuneration_amount ?? 0,
      confidence: entry.confidence ?? "unknown",
    });
  }
  console.log(`  BORME remuneration: ${lookup.size} entries loaded`);
  return lookup;
}

/**
 * Returns the remuneration weight modifier for a private tie:
 *   - Remunerated → 1.0 (full weight)
 *   - Not remunerated → 0.70 (reduced but still counts)
 *   - Unknown (not in enrichment file) → 0.85 (moderate discount)
 */
function remunerationModifier(
  politicianName: string,
  companyNif: string | undefined,
  lookup: RemunerationLookup,
): number {
  if (!companyNif || lookup.size === 0) return 0.85; // unknown
  const key = `${politicianName}|${companyNif}`;
  const entry = lookup.get(key);
  if (!entry) return 0.85; // not in enrichment file
  return entry.is_remunerated ? 1.0 : 0.70;
}

// ---------------------------------------------------------------------------
// Scoring: Raw value extraction (before peer-group percentile)
// ---------------------------------------------------------------------------

/**
 * Declaration completeness for opacity scoring.
 *
 * IMPORTANT: Only apply opacity to politicians with a LEGAL OBLIGATION to declare.
 * - Diputats (source=parlament): must declare per Reglament del Parlament
 * - Diputats from 3cat data: parliamentary declarations
 * - Alts càrrecs Generalitat (source=gobierto,retribucions,activitats,wikipedia):
 *   have a DIFFERENT declaration regime (Llei 13/2005), data not in our DB → null
 *
 * @param hasDeclarationObligation - true if politician must declare (diputat)
 */
function declarationCompleteness(decls: Declaration[] | undefined, hasDeclarationObligation: boolean): number | null {
  if (!decls || decls.length === 0) {
    // No declaration found in DB
    if (hasDeclarationObligation) {
      // Diputat who SHOULD have declared but we have no data = maximum opacity
      return 0; // 0 completeness → will score high on opacity
    }
    // Non-diputat: different regime, can't score opacity
    return null;
  }
  // Pick the MOST COMPLETE declaration (not just latest by insertion order).
  // 3cat declarations only have totals; 'live' and 'wayback' have category detail.
  // For the same legislature, prefer the one with more filled categories.
  const scored = decls.map(d => {
    let cats = 0;
    if (d.real_estate_count > 0 || d.real_estate_total > 0) cats++;
    if (d.financial_assets_total > 0) cats++;
    if (d.debts_total > 0 || d.total_patrimony_net < d.total_assets) cats++;
    if (d.vehicles_count > 0) cats++;
    return { decl: d, cats, leg: d.legislature };
  });
  // Sort: most categories filled first, then highest legislature
  scored.sort((a, b) => b.cats - a.cats || b.leg - a.leg);
  const best = scored[0].decl;

  // A declaration EXISTS = the politician declared.
  // Completeness measures how many EUR-valued categories have data.
  // Declaring 0 in a category IS transparent (they explicitly stated "no assets in this category").
  // Only truly "absent" = no declaration at all (handled by returning null above).
  //
  // The real signal: does the declaration have ANY quantifiable content?
  // We check if total_assets > 0 OR total_debts > 0 (they declared something measurable).
  // Having a declaration with all zeros = fully declared but just owns nothing = FULLY TRANSPARENT.

  const hasRealEstate = best.real_estate_count > 0 || best.real_estate_total > 0;
  const hasFinancial = best.financial_assets_total > 0;
  const hasDebtInfo = best.debts_total > 0 || best.total_patrimony_net < best.total_assets;
  const hasVehicles = best.vehicles_count > 0;

  // Count how many categories have POSITIVE values (actual disclosed wealth)
  // But: a politician with 0 in everything has a COMPLETE declaration (all declared as 0)
  // So: if declaration exists at all, base completeness is already high
  const hasAnyValue = hasRealEstate || hasFinancial || hasDebtInfo || hasVehicles;

  if (!hasAnyValue) {
    // Declaration exists but no EUR values at all
    // This could be: (a) truly owns nothing, or (b) declared but parsing failed
    // Give benefit of doubt: 0.5 completeness (neutral)
    return 0.5;
  }

  // Count categories with actual positive values
  const categories = [hasRealEstate, hasFinancial, hasDebtInfo, hasVehicles];
  const filledCount = categories.filter(Boolean).length;

  // Base: 0.5 (for having a declaration at all) + 0.5 * (filled/total)
  return 0.5 + 0.5 * (filledCount / 4);
}

function getYearsInOffice(p: Politician): number | null {
  if (!p.appointment_date) return null;
  const start = new Date(p.appointment_date);
  const end = p.cessation_date ? new Date(p.cessation_date) : new Date();
  return Math.max(0, (end.getTime() - start.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
}

// ---------------------------------------------------------------------------
// Accumulated years: merge intervals from ALL sources for each person
// ---------------------------------------------------------------------------

interface DateInterval {
  start: Date;
  end: Date; // Date() = now if still in office
}

/**
 * Merge overlapping/adjacent intervals into non-overlapping ones.
 * Input: array of [start, end] intervals (may overlap).
 * Output: merged intervals sorted by start.
 */
function mergeIntervals(intervals: DateInterval[]): DateInterval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start.getTime() - b.start.getTime());
  const merged: DateInterval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const last = merged[merged.length - 1];
    if (sorted[i].start.getTime() <= last.end.getTime()) {
      // Overlapping or adjacent — extend
      if (sorted[i].end.getTime() > last.end.getTime()) {
        last.end = sorted[i].end;
      }
    } else {
      merged.push({ ...sorted[i] });
    }
  }
  return merged;
}

function totalYearsFromIntervals(intervals: DateInterval[]): number {
  const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;
  return intervals.reduce((sum, iv) => {
    return sum + Math.max(0, (iv.end.getTime() - iv.start.getTime()) / MS_PER_YEAR);
  }, 0);
}

/** Legislature start/end date approximations for Catalan Parliament */
const LEGISLATURE_DATES: Record<number, { start: string; end: string | null }> = {
  8:  { start: "2006-11-01", end: "2010-11-28" },
  9:  { start: "2010-12-17", end: "2012-10-27" },
  10: { start: "2012-12-17", end: "2015-09-27" },
  11: { start: "2015-11-09", end: "2017-10-27" },
  12: { start: "2018-01-17", end: "2021-02-14" },
  13: { start: "2021-03-12", end: "2024-05-12" },
  14: { start: "2024-06-10", end: null }, // current
};

interface GobiertoPosition {
  start_date?: string;
  end_date?: string | null;
}

type GobiertoLookup = Map<string, GobiertoPosition[]>;

function loadGobiertoPositions(): GobiertoLookup {
  const filePath = join(process.cwd(), "internal/raw-political-data/gobierto_direccio_publica.json");
  if (!existsSync(filePath)) {
    console.warn("  Gobierto file not found, skipping position intervals");
    return new Map();
  }
  const data = JSON.parse(readFileSync(filePath, "utf-8")) as Array<{
    name: string;
    filtered_positions?: GobiertoPosition[];
  }>;
  const lookup: GobiertoLookup = new Map();
  for (const person of data) {
    if (!person.name) continue;
    const nameNorm = normalizeName(person.name);
    const positions = (person.filtered_positions || []).filter((p) => p.start_date);
    if (positions.length > 0) {
      const existing = lookup.get(nameNorm) || [];
      existing.push(...positions);
      lookup.set(nameNorm, existing);
    }
  }
  console.log(`  Gobierto positions: ${lookup.size} unique people loaded`);
  return lookup;
}

/**
 * Load all politician records grouped by name_normalized to collect
 * appointment/cessation intervals from every source.
 */
function loadAllPoliticianIntervals(): Map<string, DateInterval[]> {
  const result = new Map<string, DateInterval[]>();
  const allRows = rows(
    `SELECT name_normalized, appointment_date::text, cessation_date::text FROM politicians WHERE appointment_date IS NOT NULL ORDER BY name_normalized`
  );
  for (const r of allRows) {
    const nameNorm = r[0];
    const start = r[1];
    const end = r[2] || null;
    if (!start) continue;
    const startDate = new Date(start);
    const endDate = end ? new Date(end) : new Date();
    if (isNaN(startDate.getTime())) continue;
    if (isNaN(endDate.getTime())) continue;
    const arr = result.get(nameNorm) || [];
    arr.push({ start: startDate, end: endDate });
    result.set(nameNorm, arr);
  }
  return result;
}

/**
 * Load legislature numbers from declarations for each politician name
 * to add legislature-derived intervals.
 */
function loadDeclarationLegislatures(): Map<string, number[]> {
  const result = new Map<string, number[]>();
  const allRows = rows(
    `SELECT p.name_normalized, d.legislature FROM political_declarations d JOIN politicians p ON p.id = d.politician_id ORDER BY p.name_normalized, d.legislature`
  );
  for (const r of allRows) {
    const nameNorm = r[0];
    const leg = parseInt(r[1], 10);
    if (isNaN(leg)) continue;
    const arr = result.get(nameNorm) || [];
    if (!arr.includes(leg)) arr.push(leg);
    result.set(nameNorm, arr);
  }
  return result;
}

/**
 * Compute accumulated years for a politician by merging intervals from:
 * 1. All politician DB records with the same name_normalized
 * 2. Gobierto filtered_positions
 * 3. Legislature-derived intervals from declarations
 */
function computeAccumulatedYears(
  nameNorm: string,
  allIntervals: Map<string, DateInterval[]>,
  gobiertoLookup: GobiertoLookup,
  legislatureLookup: Map<string, number[]>,
): number | null {
  const intervals: DateInterval[] = [];

  // 1. Intervals from all politician records (all sources)
  const dbIntervals = allIntervals.get(nameNorm);
  if (dbIntervals) {
    intervals.push(...dbIntervals);
  }

  // 2. Gobierto positions (multiple per person)
  const gobPositions = gobiertoLookup.get(nameNorm);
  if (gobPositions) {
    for (const pos of gobPositions) {
      if (!pos.start_date) continue;
      const start = new Date(pos.start_date);
      if (isNaN(start.getTime())) continue;
      const end = pos.end_date ? new Date(pos.end_date) : new Date();
      if (isNaN(end.getTime())) continue;
      intervals.push({ start, end });
    }
  }

  // 3. Legislature-derived intervals
  const legislatures = legislatureLookup.get(nameNorm);
  if (legislatures) {
    for (const leg of legislatures) {
      const legDates = LEGISLATURE_DATES[leg];
      if (!legDates) continue;
      const start = new Date(legDates.start);
      const end = legDates.end ? new Date(legDates.end) : new Date();
      intervals.push({ start, end });
    }
  }

  if (intervals.length === 0) return null;

  const merged = mergeIntervals(intervals);
  const total = totalYearsFromIntervals(merged);
  return total > 0 ? total : null;
}

// ---------------------------------------------------------------------------
// Scoring functions — peer-group percentile based
// ---------------------------------------------------------------------------

interface RawScores {
  completeness: number | null;      // 0-1 declaration completeness
  yearsInOffice: number | null;     // years total in public office
  efecteRatio: number | null;       // patrimony change / expected savings
  privateTieScore: number;          // score from private BORME ties
  institutionalCount: number;       // count of institutional ties
  salary: number | null;            // annual salary EUR
}

function computeRawScores(
  p: Politician,
  decls: Declaration[] | undefined,
  conflicts: Conflict[] | undefined,
  ec: EfecteCàrrec | undefined,
  bormeRemuneration: RemunerationLookup,
  accumulatedYears: number | null,
): RawScores {
  // Completeness — only score opacity for politicians with declaration obligation
  // Diputats have obligation; alts càrrecs Generalitat have a different regime
  const SOURCES_WITH_DECLARATION_OBLIGATION = ['parlament', '3cat'];
  const hasDeclarationObligation = SOURCES_WITH_DECLARATION_OBLIGATION.includes(p.source)
    || p.peer_group === 'Diputat';
  const completeness = declarationCompleteness(decls, hasDeclarationObligation);

  // Years in office — use accumulated years from all sources (merged intervals)
  const yearsInOffice = accumulatedYears ?? getYearsInOffice(p);

  // Efecte càrrec
  const efecteRatio = ec?.efecte_ratio ?? null;

  // Xarxa de Control: separate private vs institutional
  // Private ties are modulated by BORME remuneration data:
  //   - Remunerated tie → full weight (1.0)
  //   - Not remunerated → reduced weight (0.70)
  //   - Unknown → moderate discount (0.85)
  let privateTieScore = 0;
  let institutionalCount = 0;

  if (conflicts) {
    for (const c of conflicts) {
      if (c.is_institutional) {
        institutionalCount++;
      } else if (c.total_public_funds > 0) {
        // Non-institutional tie with public funds.
        // What matters is the economic link (public funds flowing to an entity
        // where this politician holds a position), not the specific role type.
        // The is_institutional flag already filters out legitimate public company roles.
        let baseTieScore = 0;
        const funds = c.total_public_funds;
        if (funds <= 100000) baseTieScore = 20;
        else if (funds <= 500000) baseTieScore = 40;
        else if (funds <= 1000000) baseTieScore = 60;
        else if (funds <= 5000000) baseTieScore = 80;
        else baseTieScore = 100;

        // Apply remuneration modifier
        const modifier = remunerationModifier(
          c.borme_person_name,
          c.company_nif || undefined,
          bormeRemuneration,
        );
        const tieScore = baseTieScore * modifier;
        privateTieScore = Math.max(privateTieScore, tieScore);
      }
      // Ties with 0 public funds → score 0 (no public money = no public interest)
    }
  }

  return {
    completeness,
    yearsInOffice,
    efecteRatio,
    privateTieScore,
    institutionalCount,
    salary: p.salary_eur,
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  console.log("=== Political Score Calculator (Peer-Group Percentile) ===\n");

  // Load all data
  console.log("Loading data...");
  const politicians = loadPoliticians();
  const declarations = loadDeclarations();
  const conflicts = loadConflicts();
  const efecteCàrrec = loadEfecteCàrrec();
  const bormeRemuneration = loadBormeRemuneration();
  const gobiertoLookup = loadGobiertoPositions();
  const allPoliticianIntervals = loadAllPoliticianIntervals();
  const legislatureLookup = loadDeclarationLegislatures();

  console.log(`  Politicians: ${politicians.length}`);
  console.log(`  With declarations: ${declarations.size}`);
  console.log(`  With conflicts: ${conflicts.size}`);
  console.log(`  With efecte càrrec: ${efecteCàrrec.size}`);
  console.log(`  With legislatures (for year intervals): ${legislatureLookup.size}`);

  // ---- Phase 1: Compute raw scores for all politicians ----
  // Pre-compute accumulated years per name_normalized (shared across sources)
  const accumulatedYearsCache = new Map<string, number | null>();
  for (const p of politicians) {
    if (!accumulatedYearsCache.has(p.name_normalized)) {
      accumulatedYearsCache.set(p.name_normalized, computeAccumulatedYears(
        p.name_normalized,
        allPoliticianIntervals,
        gobiertoLookup,
        legislatureLookup,
      ));
    }
  }
  const withAccumulated = [...accumulatedYearsCache.values()].filter(v => v != null);
  console.log(`  Accumulated years computed for ${withAccumulated.length} unique people (median: ${withAccumulated.length > 0 ? withAccumulated.sort((a, b) => a! - b!)[Math.floor(withAccumulated.length / 2)]!.toFixed(1) : '?'} yrs)`);

  const rawMap = new Map<string, RawScores>();
  for (const p of politicians) {
    const accYears = accumulatedYearsCache.get(p.name_normalized) ?? null;
    rawMap.set(p.id, computeRawScores(
      p,
      declarations.get(p.id),
      conflicts.get(p.id),
      efecteCàrrec.get(p.id),
      bormeRemuneration,
      accYears,
    ));
  }

  // ---- Phase 2: Build peer-group distributions ----
  const peerGroups = new Map<string, Politician[]>();
  for (const p of politicians) {
    const group = p.peer_group;
    const arr = peerGroups.get(group) || [];
    arr.push(p);
    peerGroups.set(group, arr);
  }

  console.log("\nPeer groups:");
  for (const [name, members] of peerGroups) {
    console.log(`  ${name}: ${members.length} politicians`);
  }

  // Build per-group value distributions for percentile calculation
  const groupDistributions = new Map<string, {
    completeness: number[];
    yearsInOffice: number[];
    efecteRatio: number[];
    salary: number[];
  }>();

  for (const [groupName, members] of peerGroups) {
    const dist = {
      completeness: [] as number[],
      yearsInOffice: [] as number[],
      efecteRatio: [] as number[],
      salary: [] as number[],
    };
    for (const p of members) {
      const raw = rawMap.get(p.id);
      if (!raw) continue;
      if (raw.completeness != null) dist.completeness.push(raw.completeness);
      if (raw.yearsInOffice != null) dist.yearsInOffice.push(raw.yearsInOffice);
      if (raw.efecteRatio != null && raw.efecteRatio > 0) dist.efecteRatio.push(raw.efecteRatio);
      if (raw.salary != null) dist.salary.push(raw.salary);
    }
    groupDistributions.set(groupName, dist);
  }

  // Global distributions for Xarxa de Control (not peer-specific)
  const allPrivateTieScores: number[] = [];
  const allInstitutionalCounts: number[] = [];
  for (const raw of rawMap.values()) {
    allPrivateTieScores.push(raw.privateTieScore);
    allInstitutionalCounts.push(raw.institutionalCount);
  }

  // ---- Phase 3: Compute percentile scores ----
  const WEIGHTS = {
    acumulacio: 0.30,
    xarxa_control: 0.30,
    efecte_carrec: 0.275,
    opacitat: 0.125,
    // Retribució eliminated: salary is set by law/decree, not personal choice.
    // Already captured implicitly by Efecte Càrrec (patrimony vs expected savings).
  };

  const updates: string[] = [];
  const allScores: Array<{
    id: string;
    name: string;
    party: string;
    total: number;
    components: number;
    isHighlighted: boolean;
    componentScores: Record<string, number | null>;
  }> = [];

  for (const p of politicians) {
    const raw = rawMap.get(p.id);
    if (!raw) continue;

    const group = p.peer_group;
    const dist = groupDistributions.get(group);
    if (!dist) continue;

    // Merge small peer groups (<10) with "Altres alts càrrecs" for percentile stability
    const effectiveDist = (peerGroups.get(group)?.length ?? 0) >= 10
      ? dist
      : groupDistributions.get('Altres alts càrrecs') || dist;

    // 1. Opacitat (10%) — inverse of completeness vs peers
    let scoreOpacitat: number | null = null;
    if (raw.completeness != null && effectiveDist.completeness.length >= 3) {
      // If all peers have same completeness → score 0 for everyone
      const allSame = new Set(effectiveDist.completeness).size === 1;
      if (allSame) {
        scoreOpacitat = 0;
      } else {
        // Inverse percentile: lower completeness = higher opacity score
        scoreOpacitat = 100 - percentile(raw.completeness, effectiveDist.completeness);
      }
    }

    // 2. Xarxa de Control (30%) — private ties + institutional accumulation
    let scoreXarxa: number;
    {
      // Private ties: percentile among all politicians
      const privateScore = raw.privateTieScore > 0
        ? Math.min(100, percentile(raw.privateTieScore, allPrivateTieScores))
        : 0;

      // Institutional accumulation: 1=normal(0), 2=10, 3=25, 4+=50
      let instAccumScore = 0;
      if (raw.institutionalCount >= 4) instAccumScore = 50;
      else if (raw.institutionalCount === 3) instAccumScore = 25;
      else if (raw.institutionalCount === 2) instAccumScore = 10;

      scoreXarxa = Math.max(privateScore, instAccumScore);
    }

    // 3. Efecte Càrrec (27.5%) — percentile of salt_percentil among all with 2+ declarations
    //    If salt_percentil available (v2), use it; else fall back to efecte_ratio
    let scoreEfecte: number | null = null;
    const ec = efecteCàrrec.get(p.id);
    if (ec?.salt_percentil != null) {
      // Use salt_percentil: percentile among ALL politicians with salt_percentil data
      const allSalts = [...efecteCàrrec.values()]
        .map(e => e.salt_percentil)
        .filter((v): v is number => v != null);
      if (allSalts.length >= 3) {
        scoreEfecte = percentile(ec.salt_percentil, allSalts);
      }
    } else if (raw.efecteRatio != null && effectiveDist.efecteRatio.length >= 3) {
      // Legacy fallback
      if (raw.efecteRatio <= 0) {
        scoreEfecte = 0;
      } else {
        const allSame = new Set(effectiveDist.efecteRatio).size === 1;
        scoreEfecte = allSame ? 0 : percentile(raw.efecteRatio, effectiveDist.efecteRatio);
      }
    }

    // 4. Acumulació Temporal (30%) — years in office, percentile among all
    let scoreAcumulacio: number | null = null;
    if (raw.yearsInOffice != null) {
      // Use all politicians' years distribution (not peer-specific — acumulació is absolute)
      const allYears = [...rawMap.values()]
        .map(r => r.yearsInOffice)
        .filter((y): y is number => y != null);
      if (allYears.length >= 5) {
        scoreAcumulacio = percentile(raw.yearsInOffice, allYears);
      }
    }

    // Retribució eliminated from scoring — salary set by law, not personal choice.
    // Kept in DB as informative data but does not contribute to score.
    const scoreRetribucio: number | null = null;

    // Composite score with weighted average (only available components — 4 max)
    const components: { name: string; score: number; weight: number }[] = [];
    if (scoreAcumulacio != null) components.push({ name: 'acumulacio', score: scoreAcumulacio, weight: WEIGHTS.acumulacio });
    if (scoreEfecte != null) components.push({ name: 'efecte_carrec', score: scoreEfecte, weight: WEIGHTS.efecte_carrec });
    components.push({ name: 'xarxa_control', score: scoreXarxa, weight: WEIGHTS.xarxa_control });
    if (scoreOpacitat != null) components.push({ name: 'opacitat', score: scoreOpacitat, weight: WEIGHTS.opacitat });

    const totalWeight = components.reduce((s, c) => s + c.weight, 0);
    const rawScore = totalWeight > 0
      ? components.reduce((s, c) => s + c.score * c.weight, 0) / totalWeight
      : 0;

    // Confidence discount: fewer components = hard cap on maximum score.
    // With incomplete data we CANNOT reliably rank someone highly.
    // 4 = 100% (full data), 3 = 65%, 2 = 30%, 1 = 5%
    // Pull toward neutral 25 so incomplete profiles cluster low.
    const confidenceMap: Record<number, number> = { 1: 0.05, 2: 0.30, 3: 0.65, 4: 1.0 };
    const confidence = confidenceMap[components.length] ?? 0.05;
    const neutralScore = 25; // Pull toward low (incomplete data = low score)
    const totalScore = rawScore * confidence + neutralScore * (1 - confidence);
    const roundedTotal = Math.round(totalScore * 100) / 100;

    // Highlighted flag: require ≥3 of 4 components to be highlighted
    // (can't reliably flag someone with incomplete data)
    const componentPercentiles = components.map(c => c.score);
    const top10Count = componentPercentiles.filter(s => s >= 90).length;
    const top2Count = componentPercentiles.filter(s => s >= 98).length;
    const isHighlighted = components.length >= 3 && (top10Count >= 2 || top2Count >= 1);

    // Compute years_in_office and continuity for DB
    const yearsInOffice = raw.yearsInOffice != null ? Math.round(raw.yearsInOffice * 100) / 100 : null;

    // Political seniority (years since first appointment to now)
    let politicalSeniority: number | null = null;
    let continuityRatio: number | null = null;
    if (p.appointment_date) {
      const firstAppt = new Date(p.appointment_date);
      const now = new Date();
      politicalSeniority = Math.round(((now.getTime() - firstAppt.getTime()) / (365.25 * 24 * 60 * 60 * 1000)) * 100) / 100;
      if (politicalSeniority > 0 && yearsInOffice != null) {
        continuityRatio = Math.round(Math.min(1, yearsInOffice / politicalSeniority) * 1000) / 1000;
      }
    }

    allScores.push({
      id: p.id,
      name: p.name,
      party: p.party,
      total: roundedTotal,
      components: components.length,
      isHighlighted,
      componentScores: {
        opacitat: scoreOpacitat,
        xarxa_control: scoreXarxa,
        efecte_carrec: scoreEfecte,
        acumulacio: scoreAcumulacio,
        retribucio: scoreRetribucio,
      },
    });

    const sqlS1 = scoreOpacitat != null ? scoreOpacitat.toFixed(2) : "NULL";
    const sqlS2 = scoreXarxa.toFixed(2);
    const sqlS3 = scoreEfecte != null ? scoreEfecte.toFixed(2) : "NULL";
    const sqlS4 = scoreAcumulacio != null ? scoreAcumulacio.toFixed(2) : "NULL";
    const sqlS5 = scoreRetribucio != null ? scoreRetribucio.toFixed(2) : "NULL";
    const sqlYears = yearsInOffice != null ? yearsInOffice.toString() : "NULL";
    const sqlSeniority = politicalSeniority != null ? politicalSeniority.toString() : "NULL";
    const sqlContinuity = continuityRatio != null ? continuityRatio.toString() : "NULL";

    updates.push(
      `UPDATE politicians SET score_opacitat = ${sqlS1}, score_xarxa_control = ${sqlS2}, score_efecte_carrec = ${sqlS3}, score_acumulacio = ${sqlS4}, score_retribucio = ${sqlS5}, score_total = ${roundedTotal}, score_components = ${components.length}, is_highlighted = ${isHighlighted}, years_in_office = ${sqlYears}, political_seniority = ${sqlSeniority}, continuity_ratio = ${sqlContinuity}, updated_at = NOW() WHERE id = '${p.id}';`
    );
  }

  // ---- Phase 4: Write to DB ----
  if (!DRY_RUN && updates.length > 0) {
    console.log(`\nWriting scores for ${updates.length} politicians...`);
    for (let i = 0; i < updates.length; i += 50) {
      const batch = updates.slice(i, i + 50).join(" ");
      try {
        runSQL(batch);
      } catch {
        for (const sql of updates.slice(i, i + 50)) {
          try { runSQL(sql); } catch (e: any) { console.error(`  Error: ${e.message?.slice(0, 100)}`); }
        }
      }
      if ((i + 50) % 200 === 0) console.log(`  Progress: ${Math.min(i + 50, updates.length)}/${updates.length}`);
    }
    console.log("  Done.\n");
  } else if (DRY_RUN) {
    console.log(`\nWould update ${updates.length} politicians (dry run).\n`);
  }

  // ---- Phase 5: Summary + Distribution Analysis ----
  printSummary(allScores);
  printDistributions(allScores);
}

function printSummary(allScores: Array<any>) {
  console.log("=== Summary ===\n");
  console.log(`Total scored: ${allScores.length}`);

  const highlighted = allScores.filter(s => s.isHighlighted);
  console.log(`Highlighted ("Destacat"): ${highlighted.length} (${(highlighted.length / allScores.length * 100).toFixed(1)}%)`);

  // By components
  const byComp = new Map<number, number>();
  for (const s of allScores) {
    byComp.set(s.components, (byComp.get(s.components) || 0) + 1);
  }
  console.log("\nComponents distribution:");
  for (const [n, count] of [...byComp.entries()].sort()) {
    console.log(`  ${n} components: ${count} politicians`);
  }

  // Component averages
  const compNames = ['opacitat', 'xarxa_control', 'efecte_carrec', 'acumulacio'];
  console.log("\nComponent averages:");
  for (const name of compNames) {
    const values = allScores
      .map(s => s.componentScores[name])
      .filter((v): v is number => v != null);
    if (values.length > 0) {
      const avg = values.reduce((s, v) => s + v, 0) / values.length;
      const med = median(values);
      console.log(`  ${name}: avg=${avg.toFixed(1)} median=${med.toFixed(1)} (n=${values.length})`);
    }
  }

  // By party
  const byParty = new Map<string, { count: number; totalScore: number; highlighted: number }>();
  for (const s of allScores) {
    const party = s.party || 'NA';
    const current = byParty.get(party) || { count: 0, totalScore: 0, highlighted: 0 };
    current.count++;
    current.totalScore += s.total;
    if (s.isHighlighted) current.highlighted++;
    byParty.set(party, current);
  }
  console.log("\nBy party:");
  for (const [party, data] of [...byParty.entries()].sort((a, b) => b[1].count - a[1].count)) {
    const avg = data.totalScore / data.count;
    console.log(`  ${party}: ${data.count} politicians, avg=${avg.toFixed(1)}, highlighted=${data.highlighted}`);
  }

  // Top 10
  const sorted = [...allScores].sort((a, b) => b.total - a.total);
  console.log("\nTop 10 (highest score):");
  for (const s of sorted.slice(0, 10)) {
    const flag = s.isHighlighted ? ' [DESTACAT]' : '';
    console.log(`  ${s.total.toFixed(1)} (${s.components} comp.) — ${s.name} [${s.party}]${flag}`);
  }
}

function printDistributions(allScores: Array<any>) {
  console.log("\n=== Distribution Analysis ===\n");

  // Histogram of total scores
  const buckets = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  const hist = new Map<string, number>();
  for (let i = 0; i < buckets.length - 1; i++) {
    const label = `${buckets[i]}-${buckets[i + 1]}`;
    hist.set(label, 0);
  }

  for (const s of allScores) {
    for (let i = 0; i < buckets.length - 1; i++) {
      if (s.total >= buckets[i] && s.total < buckets[i + 1]) {
        const label = `${buckets[i]}-${buckets[i + 1]}`;
        hist.set(label, (hist.get(label) || 0) + 1);
        break;
      }
    }
  }

  console.log("Total score distribution:");
  for (const [label, count] of hist) {
    const bar = '█'.repeat(Math.ceil(count / Math.max(1, allScores.length) * 50));
    console.log(`  ${label.padStart(6)}: ${String(count).padStart(4)} ${bar}`);
  }

  // Sanity checks
  const compNames = ['opacitat', 'xarxa_control', 'efecte_carrec', 'acumulacio'];
  console.log("\nSanity checks:");
  for (const name of compNames) {
    const values = allScores
      .map(s => s.componentScores[name])
      .filter((v): v is number => v != null);
    const zeros = values.filter(v => v === 0).length;
    const over50 = values.filter(v => v > 50).length;
    const pctZero = values.length > 0 ? (zeros / values.length * 100).toFixed(0) : '?';
    const pctOver50 = values.length > 0 ? (over50 / values.length * 100).toFixed(0) : '?';
    const flag = parseInt(pctZero) > 80 ? ' ⚠️ >80% zeros — component may not discriminate' : '';
    console.log(`  ${name}: ${pctZero}% zeros, ${pctOver50}% >50 (n=${values.length})${flag}`);
  }
}

main();
