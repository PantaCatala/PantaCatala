/**
 * E2E Verification: Local DB vs SODA API vs contractes.cat CLI vs localhost UI
 * Top 50 by score + 30 edge cases = 80 entities
 */
import { runSQL } from "./lib/db";
import { execSync } from "child_process";
import { writeFileSync } from "fs";

const LOCAL_URL = "http://localhost:3003";
const SODA_GRANTS = "https://analisi.transparenciacatalunya.cat/resource/s9xt-n979.json";

interface Result {
  slug: string; cif: string; name: string; cat: string;
  db_grants: number; db_grant_amt: number;
  db_contracts: number; db_contract_amt: number;
  entity_total_amount: number; entity_total_grants: number;
  entity_total_contracts: number; entity_total_contract_amount: number;
  soda_grants: number | null; soda_grant_amt: number | null;
  cli_contracts: number | null; cli_contract_amt: number | null;
  ui_ok: boolean;
  issues: string[];
}

function pctDiff(a: number, b: number): number {
  const max = Math.max(Math.abs(a), Math.abs(b));
  return max === 0 ? 0 : (Math.abs(a - b) / max) * 100;
}

function matchVerdict(local: number, source: number | null, tolerancePct: number): string {
  if (source === null) return "SKIP";
  if (local === 0 && source === 0) return "PASS";
  const p = pctDiff(local, source);
  if (Math.abs(local - source) <= 2 || p < tolerancePct) return "PASS";
  if (p < tolerancePct * 3) return "WARN";
  return "FAIL";
}

async function fetchSODA(cif: string): Promise<{ count: number; total: number } | null> {
  try {
    const url = `${SODA_GRANTS}?$select=count(*) as cnt,sum(import_subvenci_pr_stec_ajut) as total&$where=cif_beneficiari='${cif}' AND import_subvenci_pr_stec_ajut IS NOT NULL`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!resp.ok) return null;
    const d = await resp.json();
    return { count: parseInt(d[0]?.cnt) || 0, total: parseFloat(d[0]?.total) || 0 };
  } catch { return null; }
}

function fetchCLI(cif: string): { count: number; total: number } | null {
  try {
    const out = execSync(
      `npx @gerardgimenezadsuar/contractes-cli search-companies --search "${cif}" --raw 2>/dev/null`,
      { timeout: 30000, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }
    );
    const data = JSON.parse(out);
    const match = (data.data || []).find((r: any) => r.identificacio_adjudicatari === cif);
    if (!match) return { count: 0, total: 0 };
    return { count: parseInt(match.num_contracts) || 0, total: parseFloat(match.total) || 0 };
  } catch { return null; }
}

async function checkUI(slug: string): Promise<boolean> {
  try {
    const resp = await fetch(`${LOCAL_URL}/entitat/${slug}`, { signal: AbortSignal.timeout(10000) });
    return resp.ok;
  } catch { return false; }
}

async function main() {
  const rows = runSQL("Get entities", `
    WITH top50 AS (
      SELECT slug, cif, name, total_amount, total_grants, total_contracts, total_contract_amount, menjometre_score, 'top_score' as cat
      FROM entities WHERE cif IS NOT NULL AND is_anonymized = false AND menjometre_score > 0
      ORDER BY menjometre_score DESC LIMIT 50
    ),
    edges AS (
      (SELECT slug, cif, name, total_amount, total_grants, total_contracts, total_contract_amount, menjometre_score, 'edge_top_grants'
       FROM entities WHERE cif IS NOT NULL AND is_anonymized = false AND total_grants > 5
       AND slug NOT IN (SELECT slug FROM top50) ORDER BY total_amount DESC LIMIT 5)
      UNION ALL
      (SELECT slug, cif, name, total_amount, total_grants, total_contracts, total_contract_amount, menjometre_score, 'edge_foundation'
       FROM entities WHERE cif LIKE 'G%' AND is_anonymized = false AND total_grants > 20
       AND slug NOT IN (SELECT slug FROM top50) ORDER BY total_amount DESC LIMIT 5)
      UNION ALL
      (SELECT slug, cif, name, total_amount, total_grants, total_contracts, total_contract_amount, menjometre_score, 'edge_public'
       FROM entities WHERE cif LIKE 'P%' AND is_anonymized = false AND total_grants > 5
       AND slug NOT IN (SELECT slug FROM top50) ORDER BY total_amount DESC LIMIT 5)
      UNION ALL
      (SELECT slug, cif, name, total_amount, total_grants, total_contracts, total_contract_amount, menjometre_score, 'edge_coop'
       FROM entities WHERE is_cooperative = true AND cif IS NOT NULL AND is_anonymized = false
       AND slug NOT IN (SELECT slug FROM top50) ORDER BY total_amount DESC LIMIT 5)
      UNION ALL
      (SELECT slug, cif, name, total_amount, total_grants, total_contracts, total_contract_amount, menjometre_score, 'edge_threshold'
       FROM entities WHERE cif IS NOT NULL AND total_grants BETWEEN 3 AND 5 AND total_amount BETWEEN 5000 AND 15000 AND is_anonymized = false AND menjometre_score > 0
       AND slug NOT IN (SELECT slug FROM top50) ORDER BY random() LIMIT 5)
      UNION ALL
      (SELECT slug, cif, name, total_amount, total_grants, total_contracts, total_contract_amount, menjometre_score, 'edge_sole_source'
       FROM entities WHERE cif IS NOT NULL AND sole_source_pct > 95 AND total_contracts > 50 AND is_anonymized = false
       AND slug NOT IN (SELECT slug FROM top50) ORDER BY total_contract_amount DESC LIMIT 5)
    )
    SELECT * FROM top50 UNION ALL SELECT * FROM edges;
  `).split("\n").filter(Boolean);

  console.log(`\n=== E2E Verification: ${rows.length} entities ===\n`);

  const results: Result[] = [];
  let pass = 0, warn = 0, fail = 0;

  for (let i = 0; i < rows.length; i++) {
    const [slug, cif, name, ta, tg, tc, tca, _ms, cat] = rows[i].split("|");
    const entityTA = parseFloat(ta) || 0;
    const entityTG = parseInt(tg) || 0;
    const entityTC = parseInt(tc) || 0;
    const entityTCA = parseFloat(tca) || 0;

    // 1. Live DB counts
    const liveGrants = runSQL(`[${i+1}] grants`,
      `SELECT COUNT(*), COALESCE(SUM(amount),0) FROM grants WHERE entity_slug='${slug}' AND superseded IS NOT TRUE AND amount IS NOT NULL;`
    );
    const [dbGrants, dbGrantAmt] = (liveGrants || "0|0").split("|").map(Number);

    const liveContracts = runSQL(`[${i+1}] contracts`,
      `SELECT COUNT(*), COALESCE(SUM(amount),0) FROM contracts WHERE entity_id=(SELECT id FROM entities WHERE slug='${slug}' LIMIT 1);`
    );
    const [dbContracts, dbContractAmt] = (liveContracts || "0|0").split("|").map(Number);

    // 2. SODA API
    const soda = await fetchSODA(cif);

    // 3. contractes.cat CLI
    const cli = entityTC > 0 ? fetchCLI(cif) : null;

    // 4. UI check
    const uiOk = await checkUI(slug);

    // 5. Compare
    const issues: string[] = [];

    if (Math.abs(entityTA - dbGrantAmt) > 1) issues.push(`STALE grants: entity=${(entityTA/1e6).toFixed(2)}M live=${(dbGrantAmt/1e6).toFixed(2)}M`);
    if (entityTG !== dbGrants) issues.push(`STALE grant_count: entity=${entityTG} live=${dbGrants}`);
    if (Math.abs(entityTCA - dbContractAmt) > 1) issues.push(`STALE contracts: entity=${(entityTCA/1e6).toFixed(2)}M live=${(dbContractAmt/1e6).toFixed(2)}M`);
    if (entityTC !== dbContracts) issues.push(`STALE contract_count: entity=${entityTC} live=${dbContracts}`);

    const gCV = matchVerdict(dbGrants, soda?.count ?? null, 1);
    const gAV = matchVerdict(dbGrantAmt, soda?.total ?? null, 1);
    if (gCV === "FAIL") issues.push(`SODA grant count: local=${dbGrants} soda=${soda!.count}`);
    if (gAV === "FAIL") issues.push(`SODA grant amount: local=${(dbGrantAmt/1e6).toFixed(2)}M soda=${((soda?.total??0)/1e6).toFixed(2)}M`);

    const cCV = matchVerdict(dbContracts, cli?.count ?? null, 3);
    const cAV = matchVerdict(dbContractAmt, cli?.total ?? null, 5);
    if (cCV === "FAIL") issues.push(`CLI contract count: local=${dbContracts} cli=${cli!.count}`);
    if (cAV === "FAIL") issues.push(`CLI contract amount: local=${(dbContractAmt/1e6).toFixed(2)}M cli=${((cli?.total??0)/1e6).toFixed(2)}M`);

    if (!uiOk) issues.push("UI: page not loading");

    const hasCritical = issues.some(i => i.startsWith("SODA") || i.startsWith("CLI") || i.startsWith("UI"));
    const icon = issues.length === 0 ? "✅" : hasCritical ? "❌" : "⚠️";
    if (icon === "✅") pass++; else if (icon === "❌") fail++; else warn++;

    console.log(`${icon} [${i+1}/${rows.length}] ${slug} (${cat})${issues.length > 0 ? " — " + issues.join(" | ") : ""}`);

    results.push({
      slug, cif, name, cat,
      db_grants: dbGrants, db_grant_amt: dbGrantAmt,
      db_contracts: dbContracts, db_contract_amt: dbContractAmt,
      entity_total_amount: entityTA, entity_total_grants: entityTG,
      entity_total_contracts: entityTC, entity_total_contract_amount: entityTCA,
      soda_grants: soda?.count ?? null, soda_grant_amt: soda?.total ?? null,
      cli_contracts: cli?.count ?? null, cli_contract_amt: cli?.total ?? null,
      ui_ok: uiOk, issues,
    });

    if (i % 5 === 4) await new Promise(r => setTimeout(r, 500));
  }

  console.log(`\n${"=".repeat(60)}`);
  console.log(`SUMMARY: ${pass} PASS | ${warn} WARN | ${fail} FAIL (of ${results.length})`);
  console.log(`${"=".repeat(60)}`);

  const gPass = results.filter(r => matchVerdict(r.db_grants, r.soda_grants, 1) === "PASS").length;
  const gFail = results.filter(r => matchVerdict(r.db_grants, r.soda_grants, 1) === "FAIL").length;
  const gSkip = results.filter(r => r.soda_grants === null).length;
  console.log(`\nGrants (DB vs SODA): ${gPass} PASS | ${gFail} FAIL | ${gSkip} SKIP`);

  const cPass = results.filter(r => matchVerdict(r.db_contracts, r.cli_contracts, 3) === "PASS").length;
  const cFail = results.filter(r => matchVerdict(r.db_contracts, r.cli_contracts, 3) === "FAIL").length;
  const cSkip = results.filter(r => r.cli_contracts === null).length;
  console.log(`Contracts (DB vs CLI): ${cPass} PASS | ${cFail} FAIL | ${cSkip} SKIP`);
  console.log(`UI: ${results.filter(r => r.ui_ok).length} OK | ${results.filter(r => !r.ui_ok).length} ERROR`);

  const stale = results.filter(r => r.issues.some(i => i.startsWith("STALE")));
  console.log(`Aggregation: ${stale.length} stale`);

  if (fail > 0) {
    console.log("\n=== DATA MISMATCHES ===\n");
    for (const r of results.filter(r => r.issues.some(i => i.startsWith("SODA") || i.startsWith("CLI") || i.startsWith("UI")))) {
      console.log(`❌ ${r.slug} (${r.cif}):`);
      for (const issue of r.issues) console.log(`   ${issue}`);
    }
  }

  writeFileSync("/tmp/verify_results.json", JSON.stringify(results, null, 2));
  console.log("\nFull results: /tmp/verify_results.json");
}

main().catch(console.error);
