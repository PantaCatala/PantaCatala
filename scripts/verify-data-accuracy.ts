/**
 * Data Accuracy Verification: Local DB + Production vs SODA Ground Truth
 *
 * For 10 edge-case entities, compares:
 *   - Local DB vs Production DB (contracts + grants)
 *   - Local DB vs SODA grants API (s9xt-n979, fast)
 *   - SODA contracts (ybgg-dgi6) skipped: server-side aggregation too slow (~60s/query)
 *
 * Usage:
 *   npx tsx scripts/verify-data-accuracy.ts
 *   SUPABASE_CONNECTION_STRING="postgresql://..." npx tsx scripts/verify-data-accuracy.ts
 */

import { execSync } from "child_process";
import { config } from "dotenv";

config({ path: ".env.local" });

// ============================================================
// Types
// ============================================================

interface ContractStats { count: number; amount: number; soleSourceCount: number; }
interface GrantStats { count: number; amount: number; }
type Status = "pass" | "warn" | "fail";

interface EntitySpec { cif: string | null; slug: string; edgeCase: string; }

const ENTITIES: EntitySpec[] = [
  { cif: "G17925215", slug: "FUNDACIO-PRIVADA-RESILIS", edgeCase: "baseline_both" },
  { cif: "B79184115", slug: "MERCK-LIFE-SCIENCE-S-L-U", edgeCase: "high_volume_contracts" },
  { cif: "A25461740", slug: "JARDILLEIDA-S-A", edgeCase: "100pct_sole_source" },
  { cif: "B02736973", slug: "WKRP-ENTERTAINMENT-S-L", edgeCase: "0pct_sole_source" },
  { cif: "P0811200E", slug: "AJUNTAMENT-DE-MANRESA", edgeCase: "superseded_bdns" },
  { cif: "A61123782", slug: "B-BRAUN-SURGICAL-SA", edgeCase: "multi_lot_fragmentation" },
  { cif: "B82173451", slug: "STRYKER-IBERIA-S-L", edgeCase: "max_fragmentation" },
  { cif: "A08225013", slug: "AREAS-SAU", edgeCase: "threshold_boundary" },
  { cif: "Q0818001J", slug: "UNIVERSITAT-DE-BARCELONA", edgeCase: "high_both" },
  { cif: null, slug: "FUNDACIO-ESPURNES-BARROQUES", edgeCase: "no_cif" },
];

// ============================================================
// SODA (grants only — contracts dataset too slow for aggregation)
// ============================================================

const SODA_GRANTS = "https://analisi.transparenciacatalunya.cat/resource/s9xt-n979.json";

async function getSODAGrants(cif: string): Promise<GrantStats> {
  const url = new URL(SODA_GRANTS);
  url.searchParams.set("$select", "count(*) as cnt, sum(import_subvenci_pr_stec_ajut) as total");
  url.searchParams.set("$where", `cif_beneficiari='${cif}' AND import_subvenci_pr_stec_ajut IS NOT NULL`);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    const res = await fetch(url.toString(), { signal: ctrl.signal });
    clearTimeout(timer);
    const data = await res.json() as any[];
    if (!Array.isArray(data) || data.length === 0) return { count: 0, amount: 0 };
    return { count: Number(data[0].cnt || 0), amount: Number(data[0].total || 0) };
  } catch (e: any) {
    console.error(`    SODA error: ${e.message?.slice(0, 60)}`);
    return { count: 0, amount: 0 };
  }
}

// ============================================================
// Local DB
// ============================================================

const DB = "supabase_db_Menjometre";

function sql(cmd: string): string {
  try {
    return execSync(
      `docker exec ${DB} psql -U postgres -t -A -c ${JSON.stringify(cmd)}`,
      { timeout: 15000, encoding: "utf-8" }
    ).trim();
  } catch { return ""; }
}

function localContracts(cif: string | null, slug: string): ContractStats {
  const row = sql(`SELECT * FROM get_contract_competition_stats(${cif ? `'${cif}'` : "NULL"}, ${cif ? "NULL" : `'${slug}'`})`);
  if (!row) return { count: 0, amount: 0, soleSourceCount: 0 };
  const p = row.split("|");
  return { count: +p[0], amount: +p[1], soleSourceCount: +p[2] };
}

function localGrants(cif: string | null, slug: string): GrantStats {
  const w = cif ? `e.cif = '${cif}'` : `e.slug = '${slug}'`;
  const row = sql(`SELECT count(*), COALESCE(sum(g.amount), 0) FROM grants g JOIN entities e ON g.entity_id = e.id WHERE ${w} AND g.superseded IS NOT TRUE`);
  if (!row) return { count: 0, amount: 0 };
  const p = row.split("|");
  return { count: +p[0], amount: +p[1] };
}

function localRAISC(cif: string | null, slug: string): GrantStats {
  const w = cif ? `e.cif = '${cif}'` : `e.slug = '${slug}'`;
  const row = sql(`SELECT count(*), COALESCE(sum(g.amount), 0) FROM grants g JOIN entities e ON g.entity_id = e.id WHERE ${w} AND g.source_dataset = 'raisc_concessions'`);
  if (!row) return { count: 0, amount: 0 };
  const p = row.split("|");
  return { count: +p[0], amount: +p[1] };
}

// ============================================================
// Production DB
// ============================================================

const PROD = process.env.SUPABASE_CONNECTION_STRING || "";

function prodSql(cmd: string): string {
  if (!PROD) return "";
  try {
    return execSync(
      `psql ${JSON.stringify(PROD)} -t -A -c ${JSON.stringify(cmd)}`,
      { timeout: 30000, encoding: "utf-8" }
    ).trim();
  } catch { return ""; }
}

function prodContracts(cif: string | null, slug: string): ContractStats | null {
  if (!PROD) return null;
  const row = prodSql(`SELECT * FROM get_contract_competition_stats(${cif ? `'${cif}'` : "NULL"}, ${cif ? "NULL" : `'${slug}'`})`);
  if (!row) return { count: 0, amount: 0, soleSourceCount: 0 };
  const p = row.split("|");
  return { count: +p[0], amount: +p[1], soleSourceCount: +p[2] };
}

function prodGrants(cif: string | null, slug: string): GrantStats | null {
  if (!PROD) return null;
  const w = cif ? `e.cif = '${cif}'` : `e.slug = '${slug}'`;
  const row = prodSql(`SELECT count(*), COALESCE(sum(g.amount), 0) FROM grants g JOIN entities e ON g.entity_id = e.id WHERE ${w} AND g.superseded IS NOT TRUE`);
  if (!row) return { count: 0, amount: 0 };
  const p = row.split("|");
  return { count: +p[0], amount: +p[1] };
}

// ============================================================
// Helpers
// ============================================================

const fmt = (n: number) => n.toLocaleString("es-ES");
const fmtE = (n: number) => n.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " \u20AC";
const pctD = (ref: number, val: number) => ref === 0 && val === 0 ? 0 : ref === 0 ? 100 : Math.abs(ref - val) / Math.abs(ref) * 100;

// ============================================================
// Main
// ============================================================

async function main() {
  console.log("=== Data Accuracy Verification ===");
  console.log(`Date: ${new Date().toISOString()}`);
  console.log(`Production DB: ${PROD ? "configured" : "NOT configured (local + SODA only)"}\n`);

  let pass = 0, warn = 0, fail = 0;

  for (let i = 0; i < ENTITIES.length; i++) {
    const e = ENTITIES[i];
    const issues: { s: Status; msg: string }[] = [];
    const chk = (s: Status, msg: string) => { if (msg) issues.push({ s, msg }); };

    console.log(`Entity ${i + 1}: ${e.cif || "NULL"} (${e.slug}) [${e.edgeCase}]`);

    // ---- CONTRACTS (Local + Prod only, no SODA) ----
    console.log("  CONTRACTS:");
    const lc = localContracts(e.cif, e.slug);
    console.log(`    Local: ${fmt(lc.count)} contracts, ${fmtE(lc.amount)}, ${fmt(lc.soleSourceCount)} sole-source (${lc.count > 0 ? (lc.soleSourceCount / lc.count * 100).toFixed(1) : 0}%)`);

    const pc = prodContracts(e.cif, e.slug);
    if (pc) {
      console.log(`    Prod:  ${fmt(pc.count)} contracts, ${fmtE(pc.amount)}, ${fmt(pc.soleSourceCount)} sole-source (${pc.count > 0 ? (pc.soleSourceCount / pc.count * 100).toFixed(1) : 0}%)`);
      if (lc.count !== pc.count) chk(pctD(lc.count, pc.count) <= 1 ? "warn" : "fail", `Local vs Prod contract count: ${lc.count} vs ${pc.count}`);
      if (Math.abs(lc.amount - pc.amount) > 1) chk(pctD(lc.amount, pc.amount) <= 1 ? "warn" : "fail", `Local vs Prod contract amount: ${fmtE(lc.amount)} vs ${fmtE(pc.amount)}`);
      if (lc.soleSourceCount !== pc.soleSourceCount) chk("warn", `Local vs Prod sole-source: ${lc.soleSourceCount} vs ${pc.soleSourceCount}`);
    }

    // ---- GRANTS (Local + Prod + SODA) ----
    console.log("  GRANTS:");
    const lg = localGrants(e.cif, e.slug);
    const lr = localRAISC(e.cif, e.slug);
    console.log(`    Local: ${fmt(lg.count)} grants (${fmt(lr.count)} RAISC), ${fmtE(lg.amount)}`);

    if (e.cif) {
      const sg = await getSODAGrants(e.cif);
      console.log(`    SODA:  ${fmt(sg.count)} RAISC grants, ${fmtE(sg.amount)}`);

      // RAISC count check
      if (lr.count < sg.count) {
        const diff = sg.count - lr.count;
        chk(diff <= 2 ? "warn" : "fail", `DB has ${diff} fewer RAISC grants than SODA`);
      } else if (lr.count > sg.count + 1) {
        const diff = lr.count - sg.count;
        chk(diff / sg.count <= 0.05 ? "warn" : "fail", `DB has ${diff} more RAISC grants than SODA`);
      }

      // RAISC amount check
      if (sg.amount > 0) {
        const pct = pctD(sg.amount, lr.amount);
        if (pct > 1) chk("fail", `RAISC grant amount off by ${pct.toFixed(2)}% (SODA: ${fmtE(sg.amount)}, DB: ${fmtE(lr.amount)})`);
        else if (pct > 0.1) chk("warn", `RAISC grant amount off by ${pct.toFixed(2)}%`);
      }
    } else {
      console.log("    SODA:  (skipped, no CIF)");
    }

    const pg = prodGrants(e.cif, e.slug);
    if (pg) {
      console.log(`    Prod:  ${fmt(pg.count)} grants, ${fmtE(pg.amount)}`);
      if (lg.count !== pg.count) chk(pctD(lg.count, pg.count) <= 1 ? "warn" : "fail", `Local vs Prod grant count: ${lg.count} vs ${pg.count}`);
      if (Math.abs(lg.amount - pg.amount) > 1) chk(pctD(lg.amount, pg.amount) <= 1 ? "warn" : "fail", `Local vs Prod grant amount: ${fmtE(lg.amount)} vs ${fmtE(pg.amount)}`);
    }

    // ---- RESULT ----
    if (issues.length === 0) {
      console.log("    \u2713 All match");
      pass++;
    } else {
      let worst: Status = "pass";
      for (const iss of issues) {
        console.log(`    ${iss.s === "pass" ? "\u2713" : iss.s === "warn" ? "\u26A0" : "\u2717"} ${iss.msg}`);
        if (iss.s === "fail") worst = "fail";
        else if (iss.s === "warn" && worst !== "fail") worst = "warn";
      }
      if (worst === "fail") fail++; else if (worst === "warn") warn++; else pass++;
    }
    console.log();
  }

  console.log("=== SUMMARY ===");
  console.log(`\u2713 ${pass}/10 entities fully match`);
  if (warn > 0) console.log(`\u26A0 ${warn}/10 entities have warnings`);
  if (fail > 0) console.log(`\u2717 ${fail}/10 entities have failures`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => { console.error(e); process.exit(1); });
