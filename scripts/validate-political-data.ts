/**
 * Political Data Validation Script
 *
 * Validates political data availability from SODA APIs and cross-references
 * with BORME data in the local database.
 *
 * Usage: npx tsx scripts/validate-political-data.ts [--dry-run | --skip-borme]
 *   --dry-run      Fetch first 5 records from each SODA endpoint, skip BORME
 *   --skip-borme   Skip BORME cross-reference (just fetch SODA data)
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// ============================================================
// CLI flags
// ============================================================

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const SKIP_BORME = args.includes("--skip-borme") || DRY_RUN;

// ============================================================
// Paths
// ============================================================

const BASE_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const REPORT_PATH = path.join(
  process.cwd(),
  "internal",
  "political-data-validation-report.md"
);

// ============================================================
// Types
// ============================================================

interface RetribucioRaw {
  departament?: string;
  vinculacio?: string;
  cognoms_nom?: string;
  sexe?: string;
  denominacio_lloc?: string;
  inici_periode?: string;
  retribucio_anual_prevista?: string;
}

interface RetribucioParsed {
  departament: string;
  vinculacio: string;
  cognoms_nom: string;
  sexe: string;
  denominacio_lloc: string;
  inici_periode: string;
  retribucio_anual_prevista_raw: string;
  retribucio_anual_prevista: number | null;
}

interface DirectoriRaw {
  dep?: string;
  resp?: string;
  carrec?: string;
  tipologia?: string;
}

interface ActivitatRaw {
  nom?: string;
  primer_cognom?: string;
  segon_cognom?: string;
  departament?: string;
  carrec?: string;
  situaci_carrec?: string;
  data_nomenament?: string;
  data_cessament?: string;
  exercici_carrecs?: string;
  representacio_organs_colegiats?: string;
  [key: string]: string | undefined;
}

interface SalaryScaleRaw {
  any?: string;
  molt_honorable_president?: string;
  honorable_conseller_a?: string;
  secretari_a_general_de_la_presid_ncia?: string;
  secretari_a_general?: string;
  director_a_general?: string;
  [key: string]: string | undefined;
}

interface ParlamentDeputy {
  name?: string;
  normalized_name?: string;
  [key: string]: unknown;
}

interface BormeMatch {
  politician_name: string;
  source: string;
  borme_person_name: string;
  roles: Array<{
    role: string;
    date_start: string | null;
    date_end: string | null;
    company_name: string | null;
    company_nif: string | null;
    entity_name: string | null;
    total_amount: number | null;
    total_contract_amount: number | null;
  }>;
}

// ============================================================
// Helpers
// ============================================================

function normalizeName(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseSalaryString(s: string | undefined): number | null {
  if (!s) return null;
  // "130,049.12 €" or "130.049,12 €" (Catalan/Spanish format)
  const cleaned = s
    .replace(/[€\s]/g, "")
    .trim();
  // Try Catalan format first: 130.049,12 → 130049.12
  if (/^\d{1,3}(\.\d{3})*(,\d+)?$/.test(cleaned)) {
    return parseFloat(cleaned.replace(/\./g, "").replace(",", "."));
  }
  // Try English format: 130,049.12 → 130049.12
  if (/^\d{1,3}(,\d{3})*(\.\d+)?$/.test(cleaned)) {
    return parseFloat(cleaned.replace(/,/g, ""));
  }
  // Plain number
  const n = parseFloat(cleaned.replace(",", "."));
  return isNaN(n) ? null : n;
}

function parseCognomsNom(cognomsNom: string): string {
  // "ORDEIG MOLIST,ÓSCAR" → "OSCAR ORDEIG MOLIST"
  const parts = cognomsNom.split(",");
  if (parts.length === 2) {
    const surnames = parts[0].trim();
    const name = parts[1].trim();
    return normalizeName(`${name} ${surnames}`);
  }
  return normalizeName(cognomsNom);
}

function formatEUR(n: number | null | undefined): string {
  if (n == null || n === 0) return "-";
  return new Intl.NumberFormat("ca-ES", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(n);
}

async function fetchSODA<T>(
  datasetId: string,
  label: string,
  limit: number
): Promise<{ data: T[]; status: number; error?: string }> {
  const url = `https://analisi.transparenciacatalunya.cat/resource/${datasetId}.json?$limit=${limit}`;
  console.log(`  Fetching ${label} (${datasetId}) limit=${limit}...`);
  try {
    const res = await fetch(url);
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.log(`  ❌ ${label}: HTTP ${res.status} — ${body.slice(0, 200)}`);
      return { data: [], status: res.status, error: `HTTP ${res.status}` };
    }
    const data = (await res.json()) as T[];
    console.log(`  ✅ ${label}: ${data.length} records`);
    return { data, status: res.status };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`  ❌ ${label}: ${msg}`);
    return { data: [], status: 0, error: msg };
  }
}

function saveJSON(filename: string, data: unknown): void {
  const filepath = path.join(BASE_DIR, filename);
  fs.writeFileSync(filepath, JSON.stringify(data, null, 2), "utf-8");
  console.log(`  Saved ${filepath}`);
}

// ============================================================
// Step 1: Fetch SODA datasets
// ============================================================

async function fetchAllSODA() {
  console.log("\n=== Step 1: Fetching SODA datasets ===\n");

  const limit = DRY_RUN ? 5 : 5000;

  // 1a. Retribucions
  const retribRaw = await fetchSODA<RetribucioRaw>(
    "x9au-abcn",
    "Retribucions",
    limit
  );
  const retribucions: RetribucioParsed[] = retribRaw.data.map((r) => ({
    departament: r.departament ?? "",
    vinculacio: r.vinculacio ?? "",
    cognoms_nom: r.cognoms_nom ?? "",
    sexe: r.sexe ?? "",
    denominacio_lloc: r.denominacio_lloc ?? "",
    inici_periode: r.inici_periode ?? "",
    retribucio_anual_prevista_raw: r.retribucio_anual_prevista ?? "",
    retribucio_anual_prevista: parseSalaryString(r.retribucio_anual_prevista),
  }));
  saveJSON("soda_retribucions.json", retribucions);

  // 1b. Directori
  const directori = await fetchSODA<DirectoriRaw>(
    "37y5-gzur",
    "Directori",
    limit
  );
  saveJSON("soda_directori.json", directori.data);

  // 1c. Activitats
  const activitats = await fetchSODA<ActivitatRaw>(
    "vdss-2ppz",
    "Activitats",
    limit
  );
  saveJSON("soda_activitats.json", activitats.data);

  // 1d. Patrimoni (expect 403)
  const patrimoni = await fetchSODA<unknown>(
    "9qdx-62r4",
    "Patrimoni",
    5
  );

  // 1e. Salary Scale
  const salaryScale = await fetchSODA<SalaryScaleRaw>(
    "3b6m-hrxk",
    "Salary Scale",
    100
  );
  saveJSON("soda_salary_scale.json", salaryScale.data);

  return {
    retribucions,
    directori: directori.data,
    activitats: activitats.data,
    patrimoni,
    salaryScale: salaryScale.data,
    statuses: {
      retribucions: retribRaw.status,
      directori: directori.status,
      activitats: activitats.status,
      patrimoni: patrimoni.status,
      salaryScale: salaryScale.status,
    },
  };
}

// ============================================================
// Step 2: Build unified politician name list
// ============================================================

function buildPoliticianNames(
  retribucions: RetribucioParsed[],
  activitats: ActivitatRaw[]
): Map<string, { source: string; original: string }> {
  console.log("\n=== Step 2: Building unified politician name list ===\n");

  const names = new Map<string, { source: string; original: string }>();

  // From retribucions
  for (const r of retribucions) {
    if (!r.cognoms_nom) continue;
    const normalized = parseCognomsNom(r.cognoms_nom);
    if (normalized.length > 2) {
      names.set(normalized, { source: "retribucions", original: r.cognoms_nom });
    }
  }
  console.log(`  Retribucions: ${names.size} unique names`);

  // From activitats
  let activitatCount = 0;
  for (const a of activitats) {
    const parts = [a.nom, a.primer_cognom, a.segon_cognom]
      .filter(Boolean)
      .join(" ");
    if (!parts) continue;
    const normalized = normalizeName(parts);
    if (normalized.length > 2 && !names.has(normalized)) {
      names.set(normalized, { source: "activitats", original: parts });
      activitatCount++;
    }
  }
  console.log(`  Activitats: ${activitatCount} new unique names`);

  // From parlament declarations (if exists)
  const parlamentPath = path.join(BASE_DIR, "parlament_declarations.json");
  if (fs.existsSync(parlamentPath)) {
    try {
      const parlamentData = JSON.parse(
        fs.readFileSync(parlamentPath, "utf-8")
      ) as ParlamentDeputy[];
      let parlamentCount = 0;
      for (const dep of parlamentData) {
        const name = dep.normalized_name || dep.name;
        if (!name || typeof name !== "string") continue;
        const normalized = normalizeName(name);
        if (normalized.length > 2 && !names.has(normalized)) {
          names.set(normalized, { source: "parlament", original: name });
          parlamentCount++;
        }
      }
      console.log(`  Parlament: ${parlamentCount} new unique names`);
    } catch (err) {
      console.log(`  Parlament: failed to parse — ${err}`);
    }
  } else {
    console.log(`  Parlament: no declarations file found`);
  }

  console.log(`  Total unique politicians: ${names.size}`);
  return names;
}

// ============================================================
// Step 3: BORME cross-reference
// ============================================================

function runSQL(sql: string): string {
  try {
    return execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -t -A -F '\t' -c ${JSON.stringify(sql)}`,
      { encoding: "utf-8", timeout: 30000 }
    ).trim();
  } catch {
    return "";
  }
}

async function crossReferenceBORME(
  names: Map<string, { source: string; original: string }>
): Promise<BormeMatch[]> {
  console.log("\n=== Step 3: BORME cross-reference (via direct SQL) ===\n");

  // Build all name variants for batch SQL matching
  // BORME stores "SURNAME SURNAME NAME", we have "NAME SURNAME SURNAME"
  const nameVariants = new Map<string, { normalized: string; source: string; original: string }>();

  for (const [normalized, info] of names.entries()) {
    const words = normalized.split(" ");
    // Store original form
    nameVariants.set(normalized, { normalized, ...info });

    if (words.length >= 3) {
      // BORME ordering: "SURNAME SURNAME NAME"
      const surname = words.slice(1).join(" ");
      const firstName = words[0];
      nameVariants.set(`${surname} ${firstName}`, { normalized, ...info });

      // For compound first names: "ROSA MARIA ALTISENT ROSELL" → "ALTISENT ROSELL ROSA MARIA"
      if (words.length >= 4) {
        const surname2 = words.slice(2).join(" ");
        const firstName2 = words.slice(0, 2).join(" ");
        nameVariants.set(`${surname2} ${firstName2}`, { normalized, ...info });
        nameVariants.set(`${surname2} ${words[0]}`, { normalized, ...info });
      }
    }
  }

  console.log(`  Generated ${nameVariants.size} name variants from ${names.size} politicians`);

  // Batch SQL: find all BORME matches in one query
  const allVariantNames = Array.from(nameVariants.keys());
  const matches: BormeMatch[] = [];
  const seenPoliticians = new Set<string>();

  // Process in batches of 200 names
  const batchSize = 200;
  for (let i = 0; i < allVariantNames.length; i += batchSize) {
    const batch = allVariantNames.slice(i, i + batchSize);
    const escapedNames = batch.map(n => n.replace(/'/g, "''"));
    const inClause = escapedNames.map(n => `'${n}'`).join(",");

    const sql = `SELECT bas.person_name, bas.role, bas.date_start::text, bas.date_end::text, bc.nif AS company_nif, bc.name AS company_name, e.name AS entity_name, e.total_amount, e.total_contract_amount FROM borme_admin_spans bas JOIN borme_companies bc ON bc.nif = bas.company_nif LEFT JOIN entities e ON e.id = bc.matched_entity_id WHERE bas.person_name IN (${inClause}) ORDER BY COALESCE(e.total_amount, 0) + COALESCE(e.total_contract_amount, 0) DESC`;

    const result = runSQL(sql);
    if (!result) continue;

    for (const line of result.split("\n")) {
      if (!line.trim()) continue;
      const parts = line.split("\t");
      if (parts.length < 9) continue;

      const [personName, role, dateStart, dateEnd, companyNif, companyName,
             entityName, totalAmountStr, totalContractStr] = parts;

      const variantInfo = nameVariants.get(personName);
      if (!variantInfo) continue;

      const politicianKey = variantInfo.normalized;
      if (seenPoliticians.has(politicianKey)) {
        // Append role to existing match
        const existing = matches.find(m => m.politician_name === politicianKey);
        if (existing) {
          existing.roles.push({
            role,
            date_start: dateStart === "" ? null : dateStart,
            date_end: dateEnd === "" ? null : dateEnd,
            company_name: companyName || null,
            company_nif: companyNif || null,
            entity_name: entityName || null,
            total_amount: parseFloat(totalAmountStr) || null,
            total_contract_amount: parseFloat(totalContractStr) || null,
          });
        }
        continue;
      }

      seenPoliticians.add(politicianKey);
      matches.push({
        politician_name: politicianKey,
        source: variantInfo.source,
        borme_person_name: personName,
        roles: [{
          role,
          date_start: dateStart === "" ? null : dateStart,
          date_end: dateEnd === "" ? null : dateEnd,
          company_name: companyName || null,
          company_nif: companyNif || null,
          entity_name: entityName || null,
          total_amount: parseFloat(totalAmountStr) || null,
          total_contract_amount: parseFloat(totalContractStr) || null,
        }],
      });
    }

    if (i % 1000 === 0 && i > 0) {
      console.log(`  Progress: ${i}/${allVariantNames.length} variants checked, ${matches.length} matches`);
    }
  }

  console.log(`\n  Done: ${names.size} politicians checked, ${matches.length} BORME matches found`);

  saveJSON("borme_crossref.json", matches);
  return matches;
}

// ============================================================
// Step 4: Generate validation report
// ============================================================

function generateReport(
  retribucions: RetribucioParsed[],
  directori: DirectoriRaw[],
  activitats: ActivitatRaw[],
  salaryScale: SalaryScaleRaw[],
  patrimoniStatus: number,
  bormeMatches: BormeMatch[],
  parlamentExists: boolean,
  parlamentCount: number
): void {
  console.log("\n=== Step 4: Generating validation report ===\n");

  const now = new Date().toISOString().slice(0, 19).replace("T", " ");

  // Count officials with verified salary
  const officialsWithSalary = retribucions.filter(
    (r) => r.retribucio_anual_prevista != null && r.retribucio_anual_prevista > 0
  ).length;

  // Count significant BORME cross-references (entity with >0 public funds)
  const significantMatches = bormeMatches.filter((m) =>
    m.roles.some(
      (r) =>
        (r.total_amount ?? 0) + (r.total_contract_amount ?? 0) > 0
    )
  );

  // Count real conflicts (politician's company receives public funds)
  const realConflicts = bormeMatches.filter((m) =>
    m.roles.some(
      (r) =>
        (r.total_amount ?? 0) + (r.total_contract_amount ?? 0) > 10000
    )
  );

  // Top 20 by total public funds
  const topConflicts = bormeMatches
    .map((m) => {
      const bestRole = m.roles.reduce(
        (best: any, r: any) => {
          const total =
            (r.total_amount ?? 0) + (r.total_contract_amount ?? 0);
          return total > (best.total ?? 0) ? { ...r, total } : best;
        },
        { total: 0 } as any
      );
      return { ...m, bestRole };
    })
    .filter((m: any) => m.bestRole.total > 0)
    .sort((a: any, b: any) => b.bestRole.total - a.bestRole.total)
    .slice(0, 20);

  // Parlament stats
  const parlamentStatusStr = parlamentExists
    ? `${parlamentCount} deputies`
    : "File not found";
  const parlamentStatusIcon = parlamentExists ? "OK" : "N/A";

  // Deputies with patrimony in EUR (from parlament_declarations.json)
  let deputiesWithPatrimony = 0;
  let deputiesWith2Legislatures = 0;
  if (parlamentExists) {
    try {
      const parlamentPath = path.join(BASE_DIR, "parlament_declarations.json");
      const parlamentData = JSON.parse(
        fs.readFileSync(parlamentPath, "utf-8")
      ) as Record<string, unknown>[];
      deputiesWithPatrimony = parlamentData.filter((d: any) => {
        const declarations = d.declarations as any[] | undefined;
        return Array.isArray(declarations) && declarations.some(
          (decl: any) => (decl.total_assets ?? 0) > 0 || (decl.total_debts ?? 0) > 0
        );
      }).length;
      deputiesWith2Legislatures = parlamentData.filter((d: any) => {
        const declarations = d.declarations as any[] | undefined;
        return Array.isArray(declarations) && declarations.length >= 2;
      }).length;
    } catch {
      // ignore
    }
  }

  const check = (condition: boolean) => (condition ? "[x]" : "[ ]");

  const report = `# Political Data Validation Report
Generated: ${now}

## Data Source Summary

| Source | Records | Salary EUR? | Historical? | Status |
|--------|--------:|:-----------:|:-----------:|--------|
| SODA Retribucions | ${retribucions.length}/402 | Yes | Current only | ${retribucions.length > 0 ? "OK" : "FAIL"} |
| SODA Directori | ${directori.length}/1337 | No | Current only | ${directori.length > 0 ? "OK" : "FAIL"} |
| SODA Activitats | ${activitats.length}/384 | No | Active+Inactive | ${activitats.length > 0 ? "OK" : "FAIL"} |
| SODA Patrimoni | 0 | ? | ? | ${patrimoniStatus === 403 ? "403 Forbidden" : `HTTP ${patrimoniStatus}`} |
| SODA Salary Scale | ${salaryScale.length}/11 | Yes | 2021-2024 | ${salaryScale.length > 0 ? "OK" : "FAIL"} |
| Parlament.cat | ${parlamentStatusStr} | Yes | Leg XIII-XV | ${parlamentStatusIcon} |

## BORME Cross-References

Found ${bormeMatches.length} politicians with BORME connections.

### Top Conflicts (politician with company receiving public funds)

${
  topConflicts.length > 0
    ? `| Politician | Role | Company | CIF | Grants EUR | Contracts EUR | Dates |
|------------|------|---------|-----|------------|---------------|-------|
${topConflicts
  .map((m) => {
    const r = m.bestRole;
    const dates = [r.date_start, r.date_end].filter(Boolean).join(" - ") || "-";
    return `| ${m.politician_name} | ${r.role ?? "-"} | ${r.company_name ?? "-"} | ${r.company_nif ?? "-"} | ${formatEUR(r.total_amount)} | ${formatEUR(r.total_contract_amount)} | ${dates} |`;
  })
  .join("\n")}`
    : "_No BORME matches with public funds found._"
}

## Go/No-Go Criteria

- ${check(officialsWithSalary >= 100)} >=100 officials with verified salary: ${officialsWithSalary}
- ${check(deputiesWithPatrimony >= 20)} >=20 deputies with patrimony in EUR: ${deputiesWithPatrimony} (from parlament_declarations.json)
- ${check(deputiesWith2Legislatures >= 5)} >=5 deputies with 2+ legislature data: ${deputiesWith2Legislatures}
- ${check(significantMatches.length >= 10)} >=10 significant BORME cross-references: ${significantMatches.length}
- ${check(realConflicts.length >= 3)} >=3 real conflicts (politician's company receives >10K EUR public funds): ${realConflicts.length}
`;

  fs.writeFileSync(REPORT_PATH, report, "utf-8");
  console.log(`  Report saved to ${REPORT_PATH}`);
}

// ============================================================
// Main
// ============================================================

async function main() {
  console.log("Political Data Validation Script");
  console.log(`Mode: ${DRY_RUN ? "DRY RUN" : SKIP_BORME ? "SKIP BORME" : "FULL"}`);

  // Ensure output directory exists
  fs.mkdirSync(BASE_DIR, { recursive: true });

  // Step 1: Fetch SODA data
  const soda = await fetchAllSODA();

  // Step 2: Build name list
  const names = buildPoliticianNames(soda.retribucions, soda.activitats);

  // Step 3: BORME cross-reference
  let bormeMatches: BormeMatch[] = [];
  if (!SKIP_BORME) {
    bormeMatches = await crossReferenceBORME(names);
  } else {
    console.log("\n=== Step 3: BORME cross-reference (SKIPPED) ===\n");
  }

  // Check parlament file existence
  const parlamentPath = path.join(BASE_DIR, "parlament_declarations.json");
  const parlamentExists = fs.existsSync(parlamentPath);
  let parlamentCount = 0;
  if (parlamentExists) {
    try {
      const data = JSON.parse(fs.readFileSync(parlamentPath, "utf-8"));
      parlamentCount = Array.isArray(data) ? data.length : 0;
    } catch {
      // ignore
    }
  }

  // Step 4: Generate report
  generateReport(
    soda.retribucions,
    soda.directori,
    soda.activitats,
    soda.salaryScale,
    soda.statuses.patrimoni,
    bormeMatches,
    parlamentExists,
    parlamentCount
  );

  console.log("\nDone.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
