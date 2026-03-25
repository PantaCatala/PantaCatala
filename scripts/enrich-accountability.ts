/**
 * Menjometre Accountability Enrichment Script
 *
 * Fetches 3 SODA datasets to calculate accountability signals:
 *   1. Comptes Anuals d'Entitats (tjhe-8syr) — annual accounts filings
 *   2. Registre d'Entitats (y6fz-g3ff) — official registry (CIF→id_entitat)
 *   3. Compliment Ens Locals (7fnj-etev) — local gov compliance
 *
 * Then queries internal grants for regulatory_url coverage and grant type diversity.
 *
 * Usage:
 *   npx tsx scripts/enrich-accountability.ts --dry-run
 *   npx tsx scripts/enrich-accountability.ts --full
 *   npx tsx scripts/enrich-accountability.ts --limit=100
 */

import { execSync } from "child_process";

const CONTAINER = "supabase_db_Menjometre";

function runSQL(sql: string): string {
  const oneLine = sql.replace(/\s+/g, " ").trim();
  return execSync(
    `docker exec -i ${CONTAINER} psql -U postgres -t -A`,
    { input: oneLine, encoding: "utf-8", timeout: 600_000, maxBuffer: 200 * 1024 * 1024 }
  ).trim();
}

function escSql(val: string | null): string {
  if (val === null) return "NULL";
  return `'${val.replace(/'/g, "''")}'`;
}

function clampPct(val: number | null): number | null {
  if (val === null) return null;
  return Math.min(200, Math.max(0, Math.round(val * 100) / 100));
}

// ============================================================
// Constants
// ============================================================

const SODA_ANNUAL_ACCOUNTS = "https://analisi.transparenciacatalunya.cat/resource/tjhe-8syr.json";
const SODA_ENTITY_REGISTRY = "https://analisi.transparenciacatalunya.cat/resource/y6fz-g3ff.json";
const SODA_LOCAL_COMPLIANCE = "https://analisi.transparenciacatalunya.cat/resource/7fnj-etev.json";

const BATCH_SIZE = 50_000;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 2_000;

// Income statement posicio codes (PGC fundacions)
const POSICIO_REVENUE = "20500";           // 1. Ingressos per les activitats (vendes, serveis)
const POSICIO_OTHER_REVENUE = "25200";     // 6. Altres ingressos de les activitats (arrendaments, accessoris)
const POSICIO_GRANT_INCOME = "21700";      // Subvencions oficials a les activitats
const POSICIO_PERSONNEL = "26200";         // 7. Despeses de personal

// Score weights (sum to 1.0 excluding optional local_compliance)
// Regulatory bases signal removed — was hardcoded to 0 (not implemented),
// capping accountability at ~80. Weight redistributed proportionally.
const WEIGHT_FILES_ACCOUNTS = 0.333;
const WEIGHT_RECENT_FILING = 0.111;
const WEIGHT_REGISTRY = 0.167;
const WEIGHT_GRANT_DEPENDENCY = 0.222;
const WEIGHT_LOCAL_COMPLIANCE = 0.111;  // skipped when N/A
const WEIGHT_GRANT_DIVERSITY = 0.056;

// ============================================================
// SODA Fetch Helper
// ============================================================

async function fetchSodaAll<T>(
  endpoint: string,
  where?: string,
  select?: string
): Promise<T[]> {
  const allRecords: T[] = [];
  let offset = 0;

  const headers: Record<string, string> = { Accept: "application/json" };
  const appToken = process.env.SODA_APP_TOKEN;
  if (appToken) headers["X-App-Token"] = appToken;

  while (true) {
    const params = new URLSearchParams();
    params.set("$limit", String(BATCH_SIZE));
    params.set("$offset", String(offset));
    params.set("$order", ":id");
    if (where) params.set("$where", where);
    if (select) params.set("$select", select);

    const url = `${endpoint}?${params.toString()}`;
    let res: Response | null = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        res = await fetch(url, { headers });
        if (res.ok) break;
        if ((res.status === 429 || res.status >= 500) && attempt < MAX_RETRIES) {
          const delay = BASE_DELAY_MS * Math.pow(2, attempt);
          console.warn(`  SODA ${res.status}, retrying in ${delay}ms...`);
          await new Promise((r) => setTimeout(r, delay));
          continue;
        }
        throw new Error(`SODA API error: ${res.status} ${res.statusText}`);
      } catch (err) {
        if (attempt < MAX_RETRIES && (err as Error).message?.includes("fetch")) {
          await new Promise((r) => setTimeout(r, BASE_DELAY_MS * Math.pow(2, attempt)));
          continue;
        }
        throw err;
      }
    }

    const data = (await res!.json()) as T[];
    allRecords.push(...data);
    console.log(`  Fetched ${allRecords.length.toLocaleString()} records (offset ${offset.toLocaleString()})...`);

    if (data.length < BATCH_SIZE) break;
    offset += data.length;
  }

  return allRecords;
}

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

// ============================================================
// Types
// ============================================================

interface AnnualAccountRecord {
  id_entitat?: string;
  nom_entitat?: string;
  exercici1?: string;
  posicio?: string;
  tipus_compte?: string;
  descripcio_comptes?: string;
  import?: string;
}

interface RegistryRecord {
  id_entitat?: string;
  cif?: string;
  nom_entitat?: string;
  denominacio?: string;
  tipus_entitat?: string;
  data_inscripcio?: string;
}

interface LocalComplianceRecord {
  ens?: string;
  codi10?: string;
  compliment?: string;
}

interface MenjEntity {
  id: string;
  slug: string;
  name: string;
  cif: string | null;
  last_grant_year: number | null;
  score_accountability: number | null;
  in_official_registry: boolean;
}

// Per-entity aggregated account data
interface EntityAccountData {
  years: number[];
  // Keyed by year
  revenue: Map<number, number>;
  grantIncome: Map<number, number>;
  personnelCost: Map<number, number>;
}

// ============================================================
// Main
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");
  const isFull = args.includes("--full");
  const limitArg = args.find((a) => a.startsWith("--limit="));
  const limit = limitArg ? parseInt(limitArg.split("=")[1], 10) : 0;

  console.log("=== Menjometre Accountability Enrichment ===");
  console.log(`Mode: ${isDryRun ? "dry-run" : "live"}`);
  if (limit) console.log(`Limit: ${limit}`);

  // ── Step 1: Fetch Entity Registry (CIF → id_entitat) ──
  console.log("\n1. Fetching entity registry (y6fz-g3ff)...");
  const registryRecords = await fetchSodaAll<RegistryRecord>(SODA_ENTITY_REGISTRY);
  console.log(`  Total registry entries: ${registryRecords.length.toLocaleString()}`);

  // Build CIF → id_entitat map and id_entitat → CIF map
  const cifToIdEntitat = new Map<string, string>();
  const idEntitatToCif = new Map<string, string>();
  for (const rec of registryRecords) {
    if (rec.id_entitat && rec.cif) {
      const cif = rec.cif.toUpperCase().trim();
      cifToIdEntitat.set(cif, rec.id_entitat);
      idEntitatToCif.set(rec.id_entitat, cif);
    }
  }
  console.log(`  CIF→id_entitat mappings: ${cifToIdEntitat.size.toLocaleString()}`);

  // Build a set of CIFs that are in the official registry
  const registeredCifs = new Set(cifToIdEntitat.keys());

  // ── Step 2: Fetch Annual Accounts (tjhe-8syr) ──
  console.log("\n2. Fetching annual accounts (tjhe-8syr)...");
  const accountRecords = await fetchSodaAll<AnnualAccountRecord>(
    SODA_ANNUAL_ACCOUNTS,
    `posicio in('${POSICIO_REVENUE}','${POSICIO_OTHER_REVENUE}','${POSICIO_GRANT_INCOME}','${POSICIO_PERSONNEL}')`,
    "id_entitat,exercici1,posicio,import"
  );
  console.log(`  Annual account records (filtered): ${accountRecords.length.toLocaleString()}`);

  // Group by id_entitat
  const accountsByEntity = new Map<string, EntityAccountData>();
  // Track all id_entitats that have ANY filing
  const entitiesWithAccounts = new Set<string>();

  for (const rec of accountRecords) {
    if (!rec.id_entitat || !rec.exercici1) continue;
    entitiesWithAccounts.add(rec.id_entitat);

    let data = accountsByEntity.get(rec.id_entitat);
    if (!data) {
      data = {
        years: [],
        revenue: new Map(),
        grantIncome: new Map(),
        personnelCost: new Map(),
      };
      accountsByEntity.set(rec.id_entitat, data);
    }

    const year = parseInt(rec.exercici1, 10);
    if (isNaN(year)) continue;

    if (!data.years.includes(year)) data.years.push(year);

    const amount = Math.abs(parseFloat(rec.import ?? "0") || 0);

    if (rec.posicio === POSICIO_REVENUE || rec.posicio === POSICIO_OTHER_REVENUE) {
      data.revenue.set(year, (data.revenue.get(year) ?? 0) + amount);
    } else if (rec.posicio === POSICIO_GRANT_INCOME) {
      data.grantIncome.set(year, (data.grantIncome.get(year) ?? 0) + amount);
    } else if (rec.posicio === POSICIO_PERSONNEL) {
      data.personnelCost.set(year, (data.personnelCost.get(year) ?? 0) + amount);
    }
  }

  // Also fetch all id_entitats that have any record (even non-financial posicio)
  // by querying distinct id_entitat — but we already filtered, so let's also
  // check if there are entities with accounts that aren't in our filtered set
  console.log(`  Entities with account filings: ${entitiesWithAccounts.size.toLocaleString()}`);
  console.log(`  Entities with financial data: ${accountsByEntity.size.toLocaleString()}`);

  // ── Step 3: Fetch Local Compliance (7fnj-etev) ──
  console.log("\n3. Fetching local compliance (7fnj-etev)...");
  const complianceRecords = await fetchSodaAll<LocalComplianceRecord>(SODA_LOCAL_COMPLIANCE);
  console.log(`  Compliance records: ${complianceRecords.length.toLocaleString()}`);

  // Build slug → compliance map
  const complianceBySlug = new Map<string, boolean>();
  for (const rec of complianceRecords) {
    if (!rec.ens || !rec.compliment) continue;
    const slug = slugify(rec.ens);
    complianceBySlug.set(slug, rec.compliment.toLowerCase().includes("compleix") && !rec.compliment.toLowerCase().includes("no compleix"));
  }
  console.log(`  Entities with compliance data: ${complianceBySlug.size.toLocaleString()}`);

  // ── Step 4: Load entities from DB (direct SQL) ──
  console.log("\n4. Loading entities from DB...");
  const entities: MenjEntity[] = [];
  const entityRaw = runSQL(
    `SELECT id, slug, name, cif, last_grant_year, score_accountability, in_official_registry FROM entities WHERE cif IS NOT NULL ORDER BY id`
  );
  if (entityRaw) {
    for (const line of entityRaw.split("\n")) {
      const [id, slug, name, cif, lastGrantYear, scoreAcc, inRegistry] = line.split("|");
      if (!id) continue;
      entities.push({
        id,
        slug,
        name,
        cif: cif || null,
        last_grant_year: lastGrantYear ? parseInt(lastGrantYear, 10) : null,
        score_accountability: scoreAcc ? parseFloat(scoreAcc) : null,
        in_official_registry: inRegistry?.trim() === "t",
      });
    }
  }
  console.log(`  Loaded ${entities.length.toLocaleString()} entities (with CIF)`);

  // Apply limit if specified
  const targetEntities = limit ? entities.slice(0, limit) : entities;

  // ── Step 5: Load grant-level instrument_type for diversity signal (direct SQL) ──
  console.log("\n5. Loading grant instrument type data...");

  const instrumentByEntity = new Map<string, Map<string, number>>();

  const instrumentRaw = runSQL(`
    SELECT entity_id, instrument_type, COUNT(*) as cnt
    FROM grants
    WHERE entity_id IN (SELECT id FROM entities WHERE cif IS NOT NULL)
      AND (superseded IS NULL OR superseded = false)
      AND instrument_type IS NOT NULL
    GROUP BY entity_id, instrument_type
  `);
  if (instrumentRaw) {
    for (const line of instrumentRaw.split("\n")) {
      const [entityId, instType, cntStr] = line.split("|");
      if (!entityId || !instType) continue;
      let inst = instrumentByEntity.get(entityId);
      if (!inst) {
        inst = new Map();
        instrumentByEntity.set(entityId, inst);
      }
      inst.set(instType, parseInt(cntStr, 10) || 0);
    }
  }
  console.log(`  Instrument type data loaded for ${instrumentByEntity.size.toLocaleString()} entities`);

  // ── Step 6: Calculate accountability for each entity ──
  console.log("\n6. Calculating accountability scores...");

  interface FinancialYearlyRow {
    entity_id: string;
    year: number;
    revenue: number | null;
    grant_income: number | null;
    personnel_cost: number | null;
    grant_dependency_pct: number | null;
    personnel_cost_pct: number | null;
  }

  interface EntityUpdate {
    id: string;
    files_accounts: boolean;
    latest_account_year: number | null;
    in_official_registry: boolean;
    grant_dependency_pct: number | null;
    registry_id_entitat: string | null;
    account_years: number[];
    accountability_ratio: number;
    score_accountability: number;
    personnel_cost_pct: number | null;
    personnel_cost_source: string | null;
    personnel_cost_year: number | null;
    avg_grant_dependency_pct: number | null;
    avg_personnel_cost_pct: number | null;
    financial_years_count: number;
    accountability_source: string;
    accountability_updated_at: string;
  }

  const updates: EntityUpdate[] = [];
  const allFinancialRows: FinancialYearlyRow[] = [];
  const now = new Date().toISOString();
  let matchedAccounts = 0;
  let matchedRegistry = 0;
  let matchedCompliance = 0;

  for (const entity of targetEntities) {
    const cif = entity.cif!.toUpperCase().trim();
    const idEntitat = cifToIdEntitat.get(cif);

    // Signal 1: Files annual accounts (30%)
    const hasAccounts = idEntitat ? entitiesWithAccounts.has(idEntitat) : false;
    const signalFilesAccounts = hasAccounts ? 100 : 0;
    if (hasAccounts) matchedAccounts++;

    // Get account data
    const accountData = idEntitat ? accountsByEntity.get(idEntitat) : undefined;
    const accountYears = accountData ? accountData.years.sort((a, b) => a - b) : [];
    const latestAccountYear = accountYears.length > 0 ? accountYears[accountYears.length - 1] : null;

    // Signal 2: Recent account filing (10%)
    let signalRecentFiling = 0;
    if (latestAccountYear && entity.last_grant_year) {
      const gap = entity.last_grant_year - latestAccountYear;
      if (gap <= 2) signalRecentFiling = 100;
      else if (gap <= 3) signalRecentFiling = 50;
    }

    // Signal 3: In official registry (15%)
    const inRegistry = registeredCifs.has(cif) || entity.in_official_registry === true;
    const signalRegistry = inRegistry ? 100 : 0;
    if (inRegistry) matchedRegistry++;

    // Signal 4: Grant dependency ratio (20%) — high dependency = high risk score
    // Compute per-year financials and averages
    let signalGrantDependency = 0;
    let grantDependencyPct: number | null = null; // most recent year (backward compat)
    let personnelCostPct: number | null = null;   // most recent year (backward compat)
    let personnelCostYear: number | null = null;
    let avgGrantDependencyPct: number | null = null;
    let avgPersonnelCostPct: number | null = null;
    let financialYearsCount = 0;

    if (accountData && accountYears.length > 0) {
      const depPcts: number[] = [];
      const perPcts: number[] = [];

      // Build per-year financial rows and collect ratios for averaging
      for (const yr of accountYears) {
        const revenue = accountData.revenue.get(yr) ?? null;
        const grantIncome = accountData.grantIncome.get(yr) ?? null;
        const personnel = accountData.personnelCost.get(yr) ?? null;

        let yearDepPct: number | null = null;
        let yearPerPct: number | null = null;

        const totalIncome = (revenue ?? 0) + (grantIncome ?? 0);
        if (totalIncome > 0) {
          if (grantIncome !== null && grantIncome !== undefined) {
            yearDepPct = clampPct(Math.round((grantIncome / totalIncome) * 100 * 100) / 100);
            depPcts.push(yearDepPct!);
          }
          // Only calculate personnel ratio when grant_income is known,
          // otherwise the denominator is incomplete (just own revenue)
          // and produces misleading >1000% values
          if (personnel !== null && personnel !== undefined && grantIncome !== null) {
            yearPerPct = clampPct(Math.round((personnel / totalIncome) * 100 * 100) / 100);
            perPcts.push(yearPerPct!);
          }
        }

        allFinancialRows.push({
          entity_id: entity.id,
          year: yr,
          revenue: revenue,
          grant_income: grantIncome,
          personnel_cost: personnel,
          grant_dependency_pct: yearDepPct,
          personnel_cost_pct: yearPerPct,
        });
      }

      financialYearsCount = accountYears.length;

      // Compute averages
      if (depPcts.length > 0) {
        avgGrantDependencyPct = Math.round((depPcts.reduce((a, b) => a + b, 0) / depPcts.length) * 100) / 100;
      }
      if (perPcts.length > 0) {
        avgPersonnelCostPct = Math.round((perPcts.reduce((a, b) => a + b, 0) / perPcts.length) * 100) / 100;
      }

      // Most recent year values (backward compat)
      for (let i = accountYears.length - 1; i >= 0; i--) {
        const yr = accountYears[i];
        const revenue = accountData.revenue.get(yr);
        const grantIncome = accountData.grantIncome.get(yr);
        const personnel = accountData.personnelCost.get(yr);

        const totalInc = (revenue ?? 0) + (grantIncome ?? 0);
        if (totalInc > 0) {
          if (grantIncome !== undefined) {
            grantDependencyPct = clampPct(Math.round((grantIncome / totalInc) * 100 * 100) / 100);
          }
          if (personnel !== undefined && grantIncome !== undefined) {
            personnelCostPct = clampPct(Math.round((personnel / totalInc) * 100 * 100) / 100);
            personnelCostYear = yr;
          }
          break;
        }
      }

      // Use AVERAGE for the score signal (more robust than single year)
      const depForSignal = avgGrantDependencyPct ?? grantDependencyPct;
      if (depForSignal !== null) {
        if (depForSignal >= 90) signalGrantDependency = 100;
        else if (depForSignal >= 70) signalGrantDependency = 70;
        else if (depForSignal >= 50) signalGrantDependency = 40;
        else if (depForSignal >= 30) signalGrantDependency = 10;
        else signalGrantDependency = 0;
      }
    }

    // Signal 5: Local compliance (10%)
    let signalLocalCompliance: number | null = null;
    const compliance = complianceBySlug.get(entity.slug);
    if (compliance !== undefined) {
      signalLocalCompliance = compliance ? 100 : 0;
      matchedCompliance++;
    }

    // Signal 6: Grant type diversity (5.6%)
    // Competitive grants (concurrència) score higher than direct/nominatiu
    const instData = instrumentByEntity.get(entity.id);
    let signalGrantDiversity = 0;
    if (instData) {
      let competitiveCount = 0;
      let totalCount = 0;
      for (const [type, count] of instData) {
        totalCount += count;
        const typeLower = type.toLowerCase();
        if (typeLower.includes("concurr") || typeLower.includes("competiti")) {
          competitiveCount += count;
        }
      }
      if (totalCount > 0) {
        signalGrantDiversity = Math.round((competitiveCount / totalCount) * 100);
      }
    }

    // Calculate weighted accountability_ratio (0-100, high = good/accountable)
    // For signals that are "bad when high" (grant dependency), we invert them
    let weightedSum = 0;
    let totalWeight = 0;

    weightedSum += signalFilesAccounts * WEIGHT_FILES_ACCOUNTS;
    totalWeight += WEIGHT_FILES_ACCOUNTS;

    weightedSum += signalRecentFiling * WEIGHT_RECENT_FILING;
    totalWeight += WEIGHT_RECENT_FILING;

    weightedSum += signalRegistry * WEIGHT_REGISTRY;
    totalWeight += WEIGHT_REGISTRY;

    // Grant dependency: invert — high dependency = LOW accountability
    weightedSum += (100 - signalGrantDependency) * WEIGHT_GRANT_DEPENDENCY;
    totalWeight += WEIGHT_GRANT_DEPENDENCY;

    // Local compliance: skip if N/A
    if (signalLocalCompliance !== null) {
      weightedSum += signalLocalCompliance * WEIGHT_LOCAL_COMPLIANCE;
      totalWeight += WEIGHT_LOCAL_COMPLIANCE;
    }

    weightedSum += signalGrantDiversity * WEIGHT_GRANT_DIVERSITY;
    totalWeight += WEIGHT_GRANT_DIVERSITY;

    // Normalize if some weights were skipped
    const accountabilityRatio = totalWeight > 0
      ? Math.round((weightedSum / totalWeight) * 100) / 100
      : 0;

    // score_accountability = 100 - accountability_ratio (high = bad = red flag)
    const scoreAccountability = Math.round((100 - accountabilityRatio) * 100) / 100;

    updates.push({
      id: entity.id,
      files_accounts: hasAccounts,
      latest_account_year: latestAccountYear,
      in_official_registry: inRegistry,
      grant_dependency_pct: grantDependencyPct,
      registry_id_entitat: idEntitat ?? null,
      account_years: accountYears,
      accountability_ratio: accountabilityRatio,
      score_accountability: scoreAccountability,
      personnel_cost_pct: personnelCostPct,
      personnel_cost_source: personnelCostPct != null ? "soda_comptes_anuals" : null,
      personnel_cost_year: personnelCostYear,
      avg_grant_dependency_pct: avgGrantDependencyPct,
      avg_personnel_cost_pct: avgPersonnelCostPct,
      financial_years_count: financialYearsCount,
      accountability_source: "soda_enrichment",
      accountability_updated_at: now,
    });
  }

  console.log(`\n  Matched accounts: ${matchedAccounts.toLocaleString()}`);
  console.log(`  Matched registry: ${matchedRegistry.toLocaleString()}`);
  console.log(`  Matched compliance: ${matchedCompliance.toLocaleString()}`);
  console.log(`  Total updates: ${updates.length.toLocaleString()}`);

  // ── Step 7: Write to DB ──
  if (isDryRun) {
    console.log("\nDRY RUN — showing first 10 updates:");
    for (const u of updates.slice(0, 10)) {
      const entity = targetEntities.find((e) => e.id === u.id);
      console.log(`  ${entity?.name ?? u.id}`);
      console.log(`    files_accounts=${u.files_accounts} | registry=${u.in_official_registry} | dep=${u.grant_dependency_pct}%`);
      console.log(`    accountability_ratio=${u.accountability_ratio} | score=${u.score_accountability}`);
      console.log(`    account_years=[${u.account_years.join(",")}] | personnel_cost=${u.personnel_cost_pct}%`);
    }

    // Show score distribution
    const scored = updates.filter((u) => u.score_accountability > 0);
    const avg = scored.length > 0
      ? scored.reduce((s, u) => s + u.score_accountability, 0) / scored.length
      : 0;
    console.log(`\n  Score distribution:`);
    console.log(`    Scored entities: ${scored.length}`);
    console.log(`    Average score_accountability: ${avg.toFixed(1)}`);
    console.log(`    With accounts: ${updates.filter((u) => u.files_accounts).length}`);
    console.log(`    In registry: ${updates.filter((u) => u.in_official_registry).length}`);
    console.log(`    With grant_dependency: ${updates.filter((u) => u.grant_dependency_pct != null).length}`);
    console.log(`    With personnel_cost: ${updates.filter((u) => u.personnel_cost_pct != null).length}`);
    return;
  }

  console.log("\n7. Writing entity updates to DB (direct SQL)...");
  let written = 0;
  const UPDATE_BATCH = 500;

  for (let i = 0; i < updates.length; i += UPDATE_BATCH) {
    const batch = updates.slice(i, i + UPDATE_BATCH);
    const values = batch.map((u) => {
      const accountYearsArr = `'{${u.account_years.join(",")}}'::int[]`;
      return `(${escSql(u.id)}::uuid, ${u.files_accounts}::bool, ${u.latest_account_year ?? "NULL"}::int, ${u.in_official_registry}::bool, ${clampPct(u.grant_dependency_pct) ?? "NULL"}::numeric, ${escSql(u.registry_id_entitat)}::text, ${accountYearsArr}, ${u.accountability_ratio}::numeric, ${u.score_accountability}::numeric, ${clampPct(u.personnel_cost_pct) ?? "NULL"}::numeric, ${escSql(u.personnel_cost_source)}::text, ${u.personnel_cost_year ?? "NULL"}::int, ${clampPct(u.avg_grant_dependency_pct) ?? "NULL"}::numeric, ${clampPct(u.avg_personnel_cost_pct) ?? "NULL"}::numeric, ${u.financial_years_count}::int, ${escSql(u.accountability_source)}::text, ${escSql(u.accountability_updated_at)}::timestamptz)`;
    }).join(",\n");

    runSQL(`
      UPDATE entities e SET
        files_accounts = v.files_accounts,
        latest_account_year = v.latest_account_year,
        in_official_registry = v.in_official_registry,
        grant_dependency_pct = v.grant_dependency_pct,
        registry_id_entitat = v.registry_id_entitat,
        account_years = v.account_years,
        accountability_ratio = v.accountability_ratio,
        score_accountability = v.score_accountability,
        personnel_cost_pct = COALESCE(v.personnel_cost_pct, e.personnel_cost_pct),
        personnel_cost_source = COALESCE(v.personnel_cost_source, e.personnel_cost_source),
        personnel_cost_year = COALESCE(v.personnel_cost_year, e.personnel_cost_year),
        avg_grant_dependency_pct = v.avg_grant_dependency_pct,
        avg_personnel_cost_pct = v.avg_personnel_cost_pct,
        financial_years_count = v.financial_years_count,
        accountability_source = v.accountability_source,
        accountability_updated_at = v.accountability_updated_at
      FROM (VALUES ${values}) AS v(
        id, files_accounts, latest_account_year, in_official_registry,
        grant_dependency_pct, registry_id_entitat, account_years,
        accountability_ratio, score_accountability,
        personnel_cost_pct, personnel_cost_source, personnel_cost_year,
        avg_grant_dependency_pct, avg_personnel_cost_pct,
        financial_years_count, accountability_source, accountability_updated_at
      )
      WHERE e.id = v.id
    `);

    written += batch.length;
    if (written % 5000 === 0 || i + UPDATE_BATCH >= updates.length) {
      console.log(`  Progress: ${written.toLocaleString()}/${updates.length.toLocaleString()}`);
    }
  }

  // ── Step 8: Upsert entity_financials_yearly rows (direct SQL) ──
  if (allFinancialRows.length > 0) {
    console.log(`\n8. Upserting ${allFinancialRows.length.toLocaleString()} financial yearly rows...`);
    let finWritten = 0;
    const FIN_BATCH = 500;

    for (let i = 0; i < allFinancialRows.length; i += FIN_BATCH) {
      const batch = allFinancialRows.slice(i, i + FIN_BATCH);
      const values = batch.map((r) =>
        `(${escSql(r.entity_id)}::uuid, ${r.year}, ${r.revenue ?? "NULL"}, ${r.grant_income ?? "NULL"}, ${r.personnel_cost ?? "NULL"}, ${clampPct(r.grant_dependency_pct) ?? "NULL"}, ${clampPct(r.personnel_cost_pct) ?? "NULL"})`
      ).join(",\n");

      runSQL(`
        INSERT INTO entity_financials_yearly (entity_id, year, revenue, grant_income, personnel_cost, grant_dependency_pct, personnel_cost_pct)
        VALUES ${values}
        ON CONFLICT (entity_id, year) DO UPDATE SET
          revenue = EXCLUDED.revenue,
          grant_income = EXCLUDED.grant_income,
          personnel_cost = EXCLUDED.personnel_cost,
          grant_dependency_pct = EXCLUDED.grant_dependency_pct,
          personnel_cost_pct = EXCLUDED.personnel_cost_pct
      `);

      finWritten += batch.length;
      if (finWritten % 10000 === 0 || i + FIN_BATCH >= allFinancialRows.length) {
        console.log(`  Progress: ${finWritten.toLocaleString()}/${allFinancialRows.length.toLocaleString()}`);
      }
    }
    console.log(`  Financial rows written: ${finWritten.toLocaleString()}`);
  }

  // ── Step 9: ANALYZE tables ──
  console.log("\n9. Running ANALYZE...");
  runSQL("ANALYZE entity_financials_yearly; ANALYZE entities;");

  console.log(`\n=== Accountability Enrichment Complete ===`);
  console.log(`Written: ${written.toLocaleString()}`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
