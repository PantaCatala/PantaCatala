/**
 * sync-soda-relic-bans.ts
 *
 * Fetches dataset t3wj-j4pu (RELIC — Registre d'empreses i entitats amb prohibicions
 * de contractar) from analisi.transparenciacatalunya.cat and populates entity_bans.
 *
 * Only records with prohibicio=true are loaded (~204 of 26K total records).
 * Matching is name-only (no CIF in dataset). Matched bans are inserted as
 * verified=FALSE for manual review before they become public.
 *
 * Outputs a review CSV at internal/relic-bans-review.csv for manual verification.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-relic-bans.ts              # fetch + update DB
 *   npx tsx scripts/sync-soda-relic-bans.ts --dry-run    # preview SQL, no writes
 *   npx tsx scripts/sync-soda-relic-bans.ts --fetch-only # save raw JSON, skip DB
 */

import * as fs from "fs";
import * as path from "path";
import {
  fetchAllSodaRecords,
  rows,
  runSQL,
  executeBatch,
  sqlStr,
  sqlDate,
  shellQuote,
  DB_CONTAINER,
  PSQL,
} from "./lib/soda-client";
import { slugify } from "./lib/slugify";

// ─── Config ──────────────────────────────────────────────────────────────────

const DATASET_ID = "t3wj-j4pu";
const DATA_DIR = path.join(process.cwd(), "internal");
const RAW_FILE = path.join(DATA_DIR, "relic_bans_raw.json");
const REVIEW_CSV = path.join(DATA_DIR, "relic-bans-review.csv");

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

// ─── Types ───────────────────────────────────────────────────────────────────

interface RelicRecord {
  nom_empresa?: string;
  causa_legal_pr?: string;
  ambit_pr?: string;
  data_inici_pr?: string;
  data_fi_pr?: string;
  data_res_pr?: string;
  prohibicio?: boolean;
  classificacio?: boolean;
  [key: string]: string | boolean | undefined;
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("=== RELIC Bans Sync ===");
  console.log(`Dataset: ${DATASET_ID} | Dry-run: ${DRY_RUN}`);

  // ── 1. Fetch ──────────────────────────────────────────────────────────────
  console.log("\n[1/4] Fetching RELIC records (prohibicio=true)…");

  const allRecords = await fetchAllSodaRecords<RelicRecord>(DATASET_ID, {
    $where: "prohibicio=true",
  });

  console.log(`  Total ban records: ${allRecords.length}`);

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(RAW_FILE, JSON.stringify(allRecords, null, 2));
  console.log(`  Saved raw data → ${RAW_FILE}`);

  if (FETCH_ONLY) {
    console.log("--fetch-only: skipping DB operations.");
    return;
  }

  // ── 2. Deduplicate by company name ────────────────────────────────────────
  // Multiple RELIC records can cover the same empresa with different causa_legal.
  // Keep all distinct records (different bans may have different date ranges).
  console.log("\n[2/4] Processing records…");

  const allValid = allRecords.filter(
    (r) => r.nom_empresa && (r.nom_empresa as string).trim().length > 0
  );

  // Deduplicate: RELIC has one row per contracting authority in scope for the same ban.
  // A single ban for "Tot el sector públic" can expand to 30+ rows (one per authority).
  // Key: (nom_empresa, data_inici_pr, causa_legal_pr) — same ban = same row.
  const seen = new Set<string>();
  const validRecords = allValid.filter((r) => {
    const key = [
      (r.nom_empresa as string).trim().toUpperCase(),
      r.data_inici_pr ?? "",
      (r.causa_legal_pr as string ?? "").trim().toUpperCase(),
    ].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  console.log(`  Valid: ${allValid.length} → after dedup: ${validRecords.length}`);

  // Filter out natural persons — they are not entities in our DB.
  // Heuristic: no corporate suffix (SL, SA, SLU, SAU, SCCL, SCP, SC, etc.) AND
  // no common entity keywords. If uncertain, keep record (safer to over-include
  // and leave entity_id=NULL for manual review).
  const CORP_SUFFIXES = /\b(S\.?\s*L\.?\s*U?\.?|S\.?\s*A\.?\s*U?\.?|S\.?\s*C\.?\s*C?\.?\s*L?\.?|S\.?\s*C\.?\s*P\.?|SCCL|SLU|SAU|SCP)\b|,\s*SL\b|,\s*SA\b/i;
  const ENTITY_KEYWORDS = /\b(CONSTRUC|OBRA|SERVEI|SERVIC|INSTAL|EMPRESA|GRUP|GROUP|TECH|GLOBAL|SOLUC|CORP|FUND|ASSOC|COOP|CENTRE|GESTIC|ESPORT|SEGURE|ALIMENT)\b/i;

  const isLikelyPerson = (name: string): boolean => {
    if (CORP_SUFFIXES.test(name)) return false;
    if (ENTITY_KEYWORDS.test(name)) return false;
    // Names with two separate words (Firstname Lastname pattern) and no entity keywords
    const parts = name.trim().split(/\s+/);
    return parts.length >= 2 && parts.length <= 4;
  };

  const companyRecords = validRecords.filter((r) => {
    const name = (r.nom_empresa as string).trim();
    return !isLikelyPerson(name);
  });
  const personRecords = validRecords.filter((r) => {
    const name = (r.nom_empresa as string).trim();
    return isLikelyPerson(name);
  });
  console.log(`  Companies: ${companyRecords.length} | Persons (skipped): ${personRecords.length}`);

  // ── 3. Match against entities ─────────────────────────────────────────────
  console.log("\n[3/4] Matching against entities…");

  // Load entity slugs + ids for lookup
  const entityRows = rows(
    `SELECT id, slug, name FROM entities WHERE is_anonymized = FALSE ORDER BY total_public_funds DESC NULLS LAST LIMIT 500000`
  );

  const entityBySlug = new Map<string, { id: string; name: string }>();
  for (const [id, slug, name] of entityRows) {
    entityBySlug.set(slug, { id, name });
  }
  console.log(`  Entities loaded: ${entityBySlug.size}`);

  interface MatchResult {
    record: RelicRecord;
    entityId: string | null;
    entitySlug: string;
    matchedEntityName: string | null;
    confidence: "high" | "medium" | "low" | null;
  }

  const results: MatchResult[] = [];

  for (const record of companyRecords) {
    const empresa = (record.nom_empresa as string).trim();
    const slug = slugify(empresa);

    // Exact slug match (high confidence)
    if (entityBySlug.has(slug)) {
      const entity = entityBySlug.get(slug)!;
      results.push({
        record,
        entityId: entity.id,
        entitySlug: slug,
        matchedEntityName: entity.name,
        confidence: "high",
      });
      continue;
    }

    // No match — still insert ban record with entity_id=NULL for manual review
    results.push({
      record,
      entityId: null,
      entitySlug: slug,
      matchedEntityName: null,
      confidence: null,
    });
  }

  const matched = results.filter((r) => r.entityId !== null);
  const unmatched = results.filter((r) => r.entityId === null);
  console.log(`  Matched: ${matched.length} | Unmatched: ${unmatched.length}`);

  // ── 4. Write review CSV ───────────────────────────────────────────────────
  console.log("\n[4/4] Writing review CSV + upserting DB…");

  const csvHeader = "empresa,slug,matched_entity,confidence,causa_legal,data_inici,data_fi,ambit";
  const csvRows = results.map((r) => {
    const esc = (s: string | undefined) =>
      `"${(s ?? "").replace(/"/g, '""')}"`;
    return [
      esc(r.record.nom_empresa as string | undefined),
      esc(r.entitySlug),
      esc(r.matchedEntityName ?? ""),
      esc(r.confidence ?? "none"),
      esc(r.record.causa_legal_pr as string | undefined),
      esc((r.record.data_inici_pr as string | undefined)?.substring(0, 10)),
      esc((r.record.data_fi_pr as string | undefined)?.substring(0, 10)),
      esc(r.record.ambit_pr as string | undefined),
    ].join(",");
  });

  fs.writeFileSync(REVIEW_CSV, [csvHeader, ...csvRows].join("\n"));
  console.log(`  Review CSV → ${REVIEW_CSV}`);

  // ── 5. Upsert entity_bans ─────────────────────────────────────────────────
  // Clear existing unverified bans before re-inserting (idempotent).
  if (!DRY_RUN) {
    runSQL(
      `DELETE FROM entity_bans WHERE verified = FALSE AND matched_by = 'name'`
    );
    console.log("  Cleared previous unverified name-matched bans.");
  }

  const statements: string[] = [];

  for (const r of results) {
    const stmt = `
INSERT INTO entity_bans (entity_id, entity_slug, source_name, causa_legal, ambit,
  data_inici, data_fi, data_resolucio, matched_by, match_confidence, verified)
VALUES (
  ${r.entityId ? `'${r.entityId}'` : "NULL"},
  ${sqlStr(r.entitySlug)},
  ${sqlStr(r.record.nom_empresa as string | undefined)},
  ${sqlStr(r.record.causa_legal_pr as string | undefined)},
  ${sqlStr(r.record.ambit_pr as string | undefined)},
  ${sqlDate(r.record.data_inici_pr as string | undefined)},
  ${sqlDate(r.record.data_fi_pr as string | undefined)},
  ${sqlDate(r.record.data_res_pr as string | undefined)},
  'name',
  ${sqlStr(r.confidence)},
  FALSE
);`.trim();
    statements.push(stmt);
  }

  executeBatch(statements, DRY_RUN);
  console.log(`  Inserted ${statements.length} ban records (verified=FALSE).`);

  // ── 6. Update has_active_ban on matched entities ──────────────────────────
  // Only for verified bans (none yet — this pre-populates for when bans are verified).
  if (!DRY_RUN) {
    const updated = runSQL(`
UPDATE entities e
SET has_active_ban = TRUE,
    ban_severity = (
      SELECT causa_legal FROM entity_bans
      WHERE entity_id = e.id AND verified = TRUE
        AND (data_fi IS NULL OR data_fi >= CURRENT_DATE)
      ORDER BY data_inici DESC NULLS LAST LIMIT 1
    ),
    ban_scope = (
      SELECT ambit FROM entity_bans
      WHERE entity_id = e.id AND verified = TRUE
        AND (data_fi IS NULL OR data_fi >= CURRENT_DATE)
      ORDER BY data_inici DESC NULLS LAST LIMIT 1
    )
WHERE EXISTS (
  SELECT 1 FROM entity_bans
  WHERE entity_id = e.id AND verified = TRUE
    AND (data_fi IS NULL OR data_fi >= CURRENT_DATE)
);`);
    console.log(`  has_active_ban updated on entities with verified active bans.`);
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  console.log("\n=== Summary ===");
  console.log(`  Records fetched:   ${allRecords.length}`);
  console.log(`  After dedup:       ${validRecords.length}`);
  console.log(`  Companies:         ${companyRecords.length} (persons filtered: ${personRecords.length})`);
  console.log(`  Matched entities:  ${matched.length}`);
  console.log(`  Unmatched:         ${unmatched.length}`);
  console.log(`  Review CSV:        ${REVIEW_CSV}`);
  console.log(
    DRY_RUN
      ? "\nDRY RUN complete — no DB changes."
      : "\nSync complete. Review CSV before verifying bans."
  );
  console.log(
    "  NOTE: All bans inserted as verified=FALSE. Run manual review,\n" +
    "  then: UPDATE entity_bans SET verified=TRUE WHERE id IN (...)"
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
