/**
 * sync-wikidata-positions.ts
 *
 * Phase 2: For each politician with a Wikidata Q-ID, pull ALL historical
 * positions via SPARQL and insert into politician_positions.
 *
 * Usage:
 *   npx tsx scripts/sync-wikidata-positions.ts              # fetch + insert
 *   npx tsx scripts/sync-wikidata-positions.ts --dry-run    # show what would be inserted
 *   npx tsx scripts/sync-wikidata-positions.ts --qid=Q64577417  # single politician
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const SINGLE_QID = args.find((a) => a.startsWith("--qid="))?.replace("--qid=", "");

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "wikidata_all_positions.json");
const PSQL_PREFIX =
  "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";
const WIKIDATA_SPARQL = "https://query.wikidata.org/sparql";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function shellQuote(s: string): string {
  const escaped = s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `$'${escaped}'`;
}

function runSQL(sql: string): string {
  if (DRY_RUN) {
    const preview = sql.length > 200 ? sql.slice(0, 200) + "..." : sql;
    console.log(`[DRY-RUN] ${preview}`);
    return "";
  }
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 120_000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr?.slice(0, 200) || e.message}`);
    throw e;
  }
}

function rows(sql: string): string[][] {
  const raw = execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
    encoding: "utf-8",
    timeout: 60_000,
  }).trim();
  if (!raw) return [];
  return raw
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("|"));
}

function sqlStr(s: string | null | undefined): string {
  if (s == null || s === "") return "NULL";
  return `'${s.replace(/'/g, "''")}'`;
}

function sqlDate(s: string | null | undefined): string {
  if (!s) return "NULL";
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? `'${m[1]}'` : "NULL";
}

// ---------------------------------------------------------------------------
// SPARQL
// ---------------------------------------------------------------------------
async function sparqlQuery(query: string): Promise<any> {
  const url = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/sparql-results+json",
      "User-Agent": "Menjometre/1.0 (https://menjometre.cat; data@menjometre.cat)",
    },
  });
  if (!response.ok) {
    throw new Error(`SPARQL failed: ${response.status} ${response.statusText}`);
  }
  return response.json();
}

interface WikidataPosition {
  position_label: string;
  of_label: string | null;
  start: string | null;
  end: string | null;
  party_label: string | null;
}

/**
 * Fetch ALL positions (P39) for a batch of Q-IDs.
 * Batches in groups of 50 to avoid SPARQL timeout.
 */
async function fetchPositionsForQids(
  qids: string[],
): Promise<Map<string, WikidataPosition[]>> {
  const result = new Map<string, WikidataPosition[]>();
  const BATCH_SIZE = 50;

  for (let i = 0; i < qids.length; i += BATCH_SIZE) {
    const batch = qids.slice(i, i + BATCH_SIZE);
    const values = batch.map((q) => `wd:${q}`).join(" ");

    const query = `
SELECT ?person ?positionLabel ?start ?end ?ofLabel ?partyLabel
WHERE {
  VALUES ?person { ${values} }
  ?person p:P39 ?stmt .
  ?stmt ps:P39 ?position .
  OPTIONAL { ?stmt pq:P580 ?start }
  OPTIONAL { ?stmt pq:P582 ?end }
  OPTIONAL { ?stmt pq:P642 ?of }
  OPTIONAL { ?stmt pq:P4100 ?party }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ca,es,en" }
}`;

    try {
      const data = await sparqlQuery(query);
      const bindings = data.results?.bindings ?? [];

      for (const b of bindings) {
        const qid = b.person?.value?.replace("http://www.wikidata.org/entity/", "") ?? "";
        if (!qid) continue;

        const positions = result.get(qid) || [];
        positions.push({
          position_label: b.positionLabel?.value ?? "Unknown",
          of_label: b.ofLabel?.value ?? null,
          start: b.start?.value?.slice(0, 10) ?? null,
          end: b.end?.value?.slice(0, 10) ?? null,
          party_label: b.partyLabel?.value ?? null,
        });
        result.set(qid, positions);
      }

      console.log(
        `  Batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(qids.length / BATCH_SIZE)}: ${bindings.length} positions`
      );
    } catch (e: any) {
      console.error(`  Batch error: ${e.message}`);
    }

    // Rate limit: 1 second between batches
    if (i + BATCH_SIZE < qids.length) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  return result;
}

// ---------------------------------------------------------------------------
// Peer group mapping from position labels
// ---------------------------------------------------------------------------
function inferPeerGroup(positionLabel: string, ofLabel: string | null): string {
  const pos = positionLabel.toLowerCase();

  if (/president.*generalitat|president.*govern.*catalu/i.test(pos)) return "President";
  if (/conseller|consellera/i.test(pos) && /generalitat|catalu/i.test(ofLabel ?? pos)) return "Conseller";
  if (/diputat.*parlament.*catalu|membre.*parlament.*catalu/i.test(pos)) return "Diputat";
  if (/diputat.*congr|member.*congress|diputado/i.test(pos)) return "Diputat al Congrés";
  if (/senador|senadora|member.*senate/i.test(pos)) return "Senador";
  if (/ministr[oe]|minister/i.test(pos)) return "Ministre";
  if (/alcald[ea]|mayor/i.test(pos)) return "Alcalde";
  if (/regidor|conceja|councill/i.test(pos)) return "Regidor";
  if (/secretari.*general/i.test(pos)) return "Secretari General";
  if (/director.*general/i.test(pos)) return "Director General";
  if (/cap.*oposici|l[ií]der.*oposici/i.test(pos)) return "Diputat";
  if (/vicepresident/i.test(pos) && /generalitat|catalu/i.test(ofLabel ?? pos)) return "Conseller";

  return "Altres alts càrrecs";
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log(
    `\n${"=".repeat(60)}\nsync-wikidata-positions.ts ${DRY_RUN ? "(DRY RUN)" : ""}\n${"=".repeat(60)}`
  );

  // Step 1: Load politicians with Q-IDs
  console.log("\n=== Step 1: Loading politicians with Wikidata Q-IDs ===");
  const whereClause = SINGLE_QID
    ? `wikidata_qid = '${SINGLE_QID}'`
    : "wikidata_qid IS NOT NULL";
  const dbRows = rows(
    `SELECT id, name, wikidata_qid FROM politicians WHERE ${whereClause}`
  );
  const qidToId = new Map<string, { politician_id: string; name: string }>();
  for (const r of dbRows) {
    qidToId.set(r[2], { politician_id: r[0], name: r[1] });
  }
  console.log(`  Politicians with Q-IDs: ${qidToId.size}`);

  if (qidToId.size === 0) {
    console.log("  No politicians with Q-IDs found. Run sync-wikidata-match.ts first.");
    return;
  }

  // Step 2: Fetch all positions from Wikidata
  console.log("\n=== Step 2: Fetching positions from Wikidata SPARQL ===");
  const qids = [...qidToId.keys()];
  const allPositions = await fetchPositionsForQids(qids);
  console.log(`\n  Q-IDs with positions: ${allPositions.size}`);

  // Save raw data
  const rawData: Record<string, any> = {};
  for (const [qid, positions] of allPositions) {
    rawData[qid] = {
      name: qidToId.get(qid)?.name ?? "Unknown",
      positions,
    };
  }
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(rawData, null, 2));
  console.log(`  Saved to ${OUTPUT_FILE}`);

  // Step 3: Filter and prepare for insertion
  console.log("\n=== Step 3: Preparing position inserts ===");
  const MIN_YEAR = 2000;
  let totalPositions = 0;
  let filteredPositions = 0;
  let skippedOld = 0;

  interface InsertRow {
    politician_id: string;
    position: string;
    department: string | null;
    start_date: string | null;
    end_date: string | null;
    source: string;
  }

  const inserts: InsertRow[] = [];

  for (const [qid, positions] of allPositions) {
    const info = qidToId.get(qid);
    if (!info) continue;

    for (const pos of positions) {
      totalPositions++;

      // Filter: skip positions ending before MIN_YEAR
      if (pos.end) {
        const endYear = parseInt(pos.end.slice(0, 4), 10);
        if (endYear < MIN_YEAR) {
          skippedOld++;
          continue;
        }
      }
      if (pos.start) {
        const startYear = parseInt(pos.start.slice(0, 4), 10);
        if (startYear < 1970) {
          skippedOld++;
          continue;
        }
      }

      filteredPositions++;
      const peerGroup = inferPeerGroup(pos.position_label, pos.of_label);
      const department = pos.of_label || peerGroup;

      inserts.push({
        politician_id: info.politician_id,
        position: pos.position_label,
        department,
        start_date: pos.start,
        end_date: pos.end,
        source: "wikidata",
      });
    }
  }

  console.log(`  Total positions from Wikidata: ${totalPositions}`);
  console.log(`  Skipped (pre-${MIN_YEAR}): ${skippedOld}`);
  console.log(`  Ready to insert: ${filteredPositions}`);

  // Step 4: Insert into politician_positions
  console.log("\n=== Step 4: Inserting positions ===");
  if (inserts.length === 0) {
    console.log("  No positions to insert.");
  } else {
    const BATCH_SIZE = 100;
    let inserted = 0;
    let skipped = 0;

    for (let i = 0; i < inserts.length; i += BATCH_SIZE) {
      const batch = inserts.slice(i, i + BATCH_SIZE);
      const values = batch
        .map(
          (r) =>
            `(${sqlStr(r.politician_id)}, ${sqlStr(r.position)}, ${sqlStr(r.department)}, ${sqlDate(r.start_date)}, ${sqlDate(r.end_date)}, NULL, 'wikidata')`
        )
        .join(",\n");

      const sql = `
INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source)
VALUES ${values}
ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`;

      if (DRY_RUN) {
        console.log(`[DRY-RUN] Batch ${Math.floor(i / BATCH_SIZE) + 1}: ${batch.length} rows`);
        inserted += batch.length;
      } else {
        try {
          runSQL(sql);
          inserted += batch.length;
        } catch {
          // Try one by one
          for (const r of batch) {
            try {
              runSQL(
                `INSERT INTO politician_positions (politician_id, position, department, start_date, end_date, salary_eur, source) VALUES (${sqlStr(r.politician_id)}, ${sqlStr(r.position)}, ${sqlStr(r.department)}, ${sqlDate(r.start_date)}, ${sqlDate(r.end_date)}, NULL, 'wikidata') ON CONFLICT (politician_id, source, COALESCE(position,''), COALESCE(start_date, '1900-01-01')) DO NOTHING;`
              );
              inserted++;
            } catch {
              skipped++;
            }
          }
        }
      }
    }
    console.log(`  Inserted: ${inserted}, Skipped (dedup/error): ${skipped}`);
  }

  // Step 5: Verification — check Illa
  console.log("\n=== Step 5: Verification ===");
  const illaPositions = rows(
    `SELECT pp.position, pp.department, pp.start_date::text, pp.end_date::text, pp.source
     FROM politician_positions pp
     JOIN politicians p ON p.id = pp.politician_id
     WHERE p.wikidata_qid = 'Q64577417'
     ORDER BY pp.start_date`
  );
  console.log(`\n  Salvador Illa — all positions (${illaPositions.length}):`);
  for (const r of illaPositions) {
    console.log(`    ${r[0]} | ${r[1]} | ${r[2] ?? "?"} — ${r[3] ?? "present"} | ${r[4]}`);
  }

  // Count total positions by source
  const sourceCounts = rows(
    "SELECT source, COUNT(*) FROM politician_positions GROUP BY source ORDER BY COUNT(*) DESC"
  );
  console.log("\n  Positions by source:");
  for (const r of sourceCounts) {
    console.log(`    ${r[0]}: ${r[1]}`);
  }

  // Unique positions per politician (top 10)
  const topPoliticians = rows(
    `SELECT p.name, COUNT(*) as pos_count
     FROM politician_positions pp
     JOIN politicians p ON p.id = pp.politician_id
     WHERE pp.source = 'wikidata'
     GROUP BY p.name
     ORDER BY COUNT(*) DESC
     LIMIT 10`
  );
  console.log("\n  Top politicians by Wikidata positions:");
  for (const r of topPoliticians) {
    console.log(`    ${r[0]}: ${r[1]} positions`);
  }

  console.log(`\n${"=".repeat(60)}\nDone.\n${"=".repeat(60)}`);
}

main().catch((e) => {
  console.error(`Fatal: ${e.message}`);
  process.exit(1);
});
