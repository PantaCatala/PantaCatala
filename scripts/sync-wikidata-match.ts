/**
 * sync-wikidata-match.ts
 *
 * Phase 1: Match existing politicians with Wikidata Q-IDs.
 * Uses SPARQL to query Wikidata for all people who held positions in
 * Catalan/Spanish institutions, then matches by name_normalized.
 *
 * Usage:
 *   npx tsx scripts/sync-wikidata-match.ts              # match + update DB
 *   npx tsx scripts/sync-wikidata-match.ts --dry-run    # show matches, no DB writes
 *   npx tsx scripts/sync-wikidata-match.ts --fetch-only # fetch + save JSON, skip DB
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

// ---------------------------------------------------------------------------
// CLI flags
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "wikidata_politicians.json");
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
  if (DRY_RUN || FETCH_ONLY) {
    const preview = sql.length > 200 ? sql.slice(0, 200) + "..." : sql;
    console.log(`[DRY-RUN] ${preview}`);
    return "";
  }
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 60_000,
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

// ---------------------------------------------------------------------------
// SPARQL queries — fetch politicians from Wikidata
// ---------------------------------------------------------------------------

interface WikidataPerson {
  qid: string;
  label: string;
  name_normalized: string;
  positions: Array<{
    position_qid: string;
    position_label: string;
    of_label: string | null;
    start: string | null;
    end: string | null;
    party_label: string | null;
  }>;
}

/**
 * Execute a SPARQL query against Wikidata and return JSON results.
 */
async function sparqlQuery(query: string): Promise<any> {
  const url = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(query)}`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/sparql-results+json",
      "User-Agent": "Menjometre/1.0 (https://menjometre.cat; data@menjometre.cat)",
    },
  });
  if (!response.ok) {
    throw new Error(`SPARQL query failed: ${response.status} ${response.statusText}`);
  }
  return response.json();
}

/**
 * Fetch all politicians who held positions in Catalan/Spanish institutions.
 * Runs multiple focused queries to avoid SPARQL timeouts.
 */
async function fetchWikidataPersons(): Promise<WikidataPerson[]> {
  const personMap = new Map<string, WikidataPerson>();

  // Query 1: Members of Parliament of Catalonia (Q18714088)
  console.log("  SPARQL: Diputats al Parlament de Catalunya...");
  await runSparqlForPosition(personMap, "wd:Q18714088", "Diputat al Parlament de Catalunya");

  // Query 2: Diputats al Congrés — circumscripcions catalanes
  // Q18171345 = diputat al Congrés dels Diputats (correct Q-ID)
  // Filter: P768 (electoral district) = Barcelona/Girona/Lleida/Tarragona
  console.log("  SPARQL: Diputats al Congrés (circumscripcions catalanes)...");
  await runSparqlForPosition(
    personMap,
    "wd:Q18171345",
    "Diputat al Congrés dels Diputats",
    `?stmt pq:P768 ?district . VALUES ?district { wd:Q81949 wd:Q7110 wd:Q15095 wd:Q15088 }`
  );

  // Query 3: Senadors (Q19323171) — all, then filter by name match
  console.log("  SPARQL: Senadors al Senat espanyol...");
  await runSparqlForPosition(personMap, "wd:Q19323171", "Senador al Senat espanyol");

  // Query 4: Consellers de la Generalitat (Q21620329)
  console.log("  SPARQL: Consellers de la Generalitat...");
  await runSparqlForPosition(personMap, "wd:Q21620329", "Conseller de la Generalitat");

  // Query 5: Diputats provincials — Barcelona (Q42303614), Girona (Q29949391), Tarragona (Q50078691)
  console.log("  SPARQL: Diputats provincials catalans...");
  for (const [qid, label] of [
    ["wd:Q42303614", "Diputat provincial de Barcelona"],
    ["wd:Q29949391", "Diputat provincial de Girona"],
    ["wd:Q50078691", "Diputat provincial de Tarragona"],
  ]) {
    await runSparqlForPosition(personMap, qid, label);
  }

  // Query 6: Eurodiputats (Q27169) — only those who were also Catalan Parliament members
  // (already captured via Parliament query, but this adds the EU position)
  console.log("  SPARQL: Eurodiputats...");
  await runSparqlForPosition(personMap, "wd:Q27169", "Eurodiputat");

  // Query 7: Alcaldes of Catalan municipalities
  console.log("  SPARQL: Alcaldes de municipis catalans...");
  await runSparqlForCatalanMayors(personMap);

  // Query 8: Regidors of major Catalan cities
  console.log("  SPARQL: Regidors de ciutats catalanes...");
  for (const [qid, label] of [
    ["wd:Q29950730", "Regidor de Barcelona"],
    ["wd:Q33133468", "Regidor de Girona"],
    ["wd:Q43351535", "Regidor de Badalona"],
    ["wd:Q47035180", "Regidor de Reus"],
    ["wd:Q50078894", "Regidor de Tarragona"],
    ["wd:Q29131510", "Regidor de Sabadell"],
    ["wd:Q55454137", "Regidor de l'Hospitalet"],
    ["wd:Q51845112", "Regidor de Sant Cugat"],
    ["wd:Q46485816", "Regidor de Lleida"],
    ["wd:Q47019518", "Paer de Lleida"],
    ["wd:Q47466590", "Regidor de Vilanova i la Geltrú"],
    ["wd:Q58218366", "Regidor de Figueres"],
  ]) {
    await runSparqlForPosition(personMap, qid, label);
  }

  // Query 9: Consellers specific departments (common ones)
  console.log("  SPARQL: Consellers per departament...");
  for (const [qid, label] of [
    ["wd:Q31840076", "Conseller de Cultura"],
    ["wd:Q44315059", "Conseller de Política Territorial"],
    ["wd:Q33053299", "Conseller de la Presidència"],
  ]) {
    await runSparqlForPosition(personMap, qid, label);
  }

  return [...personMap.values()];
}

async function runSparqlForPosition(
  personMap: Map<string, WikidataPerson>,
  positionQid: string,
  positionDesc: string,
  extraFilter?: string,
): Promise<void> {
  const filterClause = extraFilter || "";
  const query = `
SELECT ?person ?personLabel ?positionLabel ?start ?end ?ofLabel ?partyLabel
WHERE {
  ?person p:P39 ?stmt .
  ?stmt ps:P39 ${positionQid} .
  OPTIONAL { ?stmt pq:P580 ?start }
  OPTIONAL { ?stmt pq:P582 ?end }
  OPTIONAL { ?stmt pq:P642 ?of }
  OPTIONAL { ?stmt pq:P4100 ?party }
  ${filterClause}
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ca,es,en" }
}`;

  try {
    const data = await sparqlQuery(query);
    const bindings = data.results?.bindings ?? [];
    console.log(`    → ${bindings.length} results`);

    for (const b of bindings) {
      const qid = b.person?.value?.replace("http://www.wikidata.org/entity/", "") ?? "";
      const label = b.personLabel?.value ?? "";
      if (!qid || !label) continue;

      const nameNorm = normalizeName(label);
      let person = personMap.get(qid);
      if (!person) {
        person = { qid, label, name_normalized: nameNorm, positions: [] };
        personMap.set(qid, person);
      }

      person.positions.push({
        position_qid: positionQid.replace("wd:", ""),
        position_label: b.positionLabel?.value ?? positionDesc,
        of_label: b.ofLabel?.value ?? null,
        start: b.start?.value?.slice(0, 10) ?? null,
        end: b.end?.value?.slice(0, 10) ?? null,
        party_label: b.partyLabel?.value ?? null,
      });
    }
  } catch (e: any) {
    console.error(`    SPARQL error for ${positionDesc}: ${e.message}`);
  }
}

async function runSparqlForCatalanMayors(
  personMap: Map<string, WikidataPerson>,
): Promise<void> {
  // Query for alcaldes of municipalities in Catalonia (P131* Q5765)
  const query = `
SELECT ?person ?personLabel ?positionLabel ?start ?end ?ofLabel ?partyLabel
WHERE {
  ?person p:P39 ?stmt .
  ?stmt ps:P39 ?position .
  VALUES ?position { wd:Q30185 wd:Q5663900 }
  OPTIONAL { ?stmt pq:P580 ?start }
  OPTIONAL { ?stmt pq:P582 ?end }
  OPTIONAL { ?stmt pq:P642 ?of }
  OPTIONAL { ?stmt pq:P4100 ?party }
  ?of wdt:P131* wd:Q5765 .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ca,es,en" }
}
LIMIT 5000`;

  try {
    const data = await sparqlQuery(query);
    const bindings = data.results?.bindings ?? [];
    console.log(`    → ${bindings.length} results`);

    for (const b of bindings) {
      const qid = b.person?.value?.replace("http://www.wikidata.org/entity/", "") ?? "";
      const label = b.personLabel?.value ?? "";
      if (!qid || !label) continue;

      const nameNorm = normalizeName(label);
      let person = personMap.get(qid);
      if (!person) {
        person = { qid, label, name_normalized: nameNorm, positions: [] };
        personMap.set(qid, person);
      }

      person.positions.push({
        position_qid: "Q30185",
        position_label: "Alcalde/ssa",
        of_label: b.ofLabel?.value ?? null,
        start: b.start?.value?.slice(0, 10) ?? null,
        end: b.end?.value?.slice(0, 10) ?? null,
        party_label: b.partyLabel?.value ?? null,
      });
    }
  } catch (e: any) {
    console.error(`    SPARQL error for Catalan mayors: ${e.message}`);
  }
}

async function runSparqlForGeneralitatPositions(
  personMap: Map<string, WikidataPerson>,
): Promise<void> {
  // Consellers and other positions in Generalitat de Catalunya
  const query = `
SELECT ?person ?personLabel ?position ?positionLabel ?start ?end ?ofLabel ?partyLabel
WHERE {
  ?person p:P39 ?stmt .
  ?stmt ps:P39 ?position .
  OPTIONAL { ?stmt pq:P580 ?start }
  OPTIONAL { ?stmt pq:P582 ?end }
  OPTIONAL { ?stmt pq:P642 ?of }
  OPTIONAL { ?stmt pq:P4100 ?party }
  ?position wdt:P361 wd:Q190450 .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ca,es,en" }
}
LIMIT 5000`;

  try {
    const data = await sparqlQuery(query);
    const bindings = data.results?.bindings ?? [];
    console.log(`    → ${bindings.length} results`);

    for (const b of bindings) {
      const qid = b.person?.value?.replace("http://www.wikidata.org/entity/", "") ?? "";
      const label = b.personLabel?.value ?? "";
      if (!qid || !label) continue;

      const nameNorm = normalizeName(label);
      let person = personMap.get(qid);
      if (!person) {
        person = { qid, label, name_normalized: nameNorm, positions: [] };
        personMap.set(qid, person);
      }

      const posQid = b.position?.value?.replace("http://www.wikidata.org/entity/", "") ?? "";
      person.positions.push({
        position_qid: posQid,
        position_label: b.positionLabel?.value ?? "Càrrec Generalitat",
        of_label: b.ofLabel?.value ?? null,
        start: b.start?.value?.slice(0, 10) ?? null,
        end: b.end?.value?.slice(0, 10) ?? null,
        party_label: b.partyLabel?.value ?? null,
      });
    }
  } catch (e: any) {
    console.error(`    SPARQL error for Generalitat positions: ${e.message}`);
  }
}

// ---------------------------------------------------------------------------
// Phase 1: Match Wikidata persons against our DB
// ---------------------------------------------------------------------------

interface MatchResult {
  politician_id: string;
  politician_name: string;
  wikidata_qid: string;
  wikidata_label: string;
  match_type: "exact" | "fuzzy";
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
    }
  }
  return d[m][n];
}

function matchPersons(
  wikidataPersons: WikidataPerson[],
  dbNames: Map<string, string>, // name_normalized → politician_id
): { matched: MatchResult[]; unmatched: WikidataPerson[] } {
  const matched: MatchResult[] = [];
  const unmatched: WikidataPerson[] = [];
  const usedDbNames = new Set<string>();

  // Pass 1: Exact matches
  for (const wp of wikidataPersons) {
    const dbId = dbNames.get(wp.name_normalized);
    if (dbId && !usedDbNames.has(wp.name_normalized)) {
      matched.push({
        politician_id: dbId,
        politician_name: wp.name_normalized,
        wikidata_qid: wp.qid,
        wikidata_label: wp.label,
        match_type: "exact",
      });
      usedDbNames.add(wp.name_normalized);
    }
  }

  // Pass 2: Fuzzy matches for unmatched
  const unmatchedWikidata = wikidataPersons.filter(
    (wp) => !matched.some((m) => m.wikidata_qid === wp.qid)
  );

  for (const wp of unmatchedWikidata) {
    let bestMatch: { name: string; id: string; dist: number } | null = null;

    for (const [dbName, dbId] of dbNames) {
      if (usedDbNames.has(dbName)) continue;
      // Only try fuzzy if names are similar length (avoid expensive Levenshtein on very different strings)
      if (Math.abs(wp.name_normalized.length - dbName.length) > 5) continue;

      const dist = levenshtein(wp.name_normalized, dbName);
      if (dist <= 2 && (!bestMatch || dist < bestMatch.dist)) {
        bestMatch = { name: dbName, id: dbId, dist };
      }
    }

    if (bestMatch) {
      matched.push({
        politician_id: bestMatch.id,
        politician_name: bestMatch.name,
        wikidata_qid: wp.qid,
        wikidata_label: wp.label,
        match_type: "fuzzy",
      });
      usedDbNames.add(bestMatch.name);
    } else {
      unmatched.push(wp);
    }
  }

  return { matched, unmatched };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log(
    `\n${"=".repeat(60)}\nsync-wikidata-match.ts ${DRY_RUN ? "(DRY RUN)" : FETCH_ONLY ? "(FETCH ONLY)" : ""}\n${"=".repeat(60)}`
  );

  // Step 1: Fetch from Wikidata SPARQL
  console.log("\n=== Step 1: Fetching from Wikidata SPARQL ===");
  const persons = await fetchWikidataPersons();
  console.log(`\n  Total unique persons from Wikidata: ${persons.length}`);
  console.log(`  Total positions: ${persons.reduce((s, p) => s + p.positions.length, 0)}`);

  // Save raw data
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(persons, null, 2));
  console.log(`  Saved to ${OUTPUT_FILE}`);

  if (FETCH_ONLY) {
    console.log("\n  --fetch-only: skipping DB matching.");
    return;
  }

  // Step 2: Load DB politicians
  console.log("\n=== Step 2: Loading politicians from DB ===");
  const dbRows = rows(
    "SELECT id, name_normalized FROM politicians WHERE name_normalized IS NOT NULL"
  );
  const dbNames = new Map<string, string>();
  for (const r of dbRows) {
    if (r[1] && r[0] && !dbNames.has(r[1])) {
      dbNames.set(r[1], r[0]);
    }
  }
  console.log(`  DB politicians: ${dbNames.size}`);

  // Step 3: Match
  console.log("\n=== Step 3: Matching ===");
  const { matched, unmatched } = matchPersons(persons, dbNames);

  const exactCount = matched.filter((m) => m.match_type === "exact").length;
  const fuzzyCount = matched.filter((m) => m.match_type === "fuzzy").length;
  console.log(`  Matched: ${matched.length} (${exactCount} exact, ${fuzzyCount} fuzzy)`);
  console.log(`  Unmatched: ${unmatched.length}`);
  console.log(
    `  Match rate: ${((matched.length / (matched.length + unmatched.length)) * 100).toFixed(1)}%`
  );

  // Show some matches
  console.log("\n  Sample matches:");
  for (const m of matched.slice(0, 10)) {
    console.log(
      `    ${m.match_type === "fuzzy" ? "~" : "="} ${m.wikidata_label} (${m.wikidata_qid}) → ${m.politician_name}`
    );
  }

  // Show fuzzy matches for review
  if (fuzzyCount > 0) {
    console.log("\n  Fuzzy matches (review recommended):");
    for (const m of matched.filter((m) => m.match_type === "fuzzy")) {
      console.log(`    ~ ${m.wikidata_label} (${m.wikidata_qid}) → ${m.politician_name}`);
    }
  }

  // Show unmatched with most positions (potentially important politicians)
  const sortedUnmatched = unmatched.sort((a, b) => b.positions.length - a.positions.length);
  console.log("\n  Top unmatched (by position count):");
  for (const u of sortedUnmatched.slice(0, 15)) {
    console.log(`    ${u.label} (${u.qid}) — ${u.positions.length} positions`);
  }

  // Save unmatched for manual review
  const unmatchedFile = path.join(DATA_DIR, "wikidata_unmatched.json");
  fs.writeFileSync(unmatchedFile, JSON.stringify(sortedUnmatched, null, 2));
  console.log(`\n  Unmatched saved to ${unmatchedFile}`);

  // Step 4: Update DB with Q-IDs
  if (!DRY_RUN && matched.length > 0) {
    console.log("\n=== Step 4: Updating DB with Wikidata Q-IDs ===");
    const BATCH_SIZE = 50;
    let updated = 0;

    for (let i = 0; i < matched.length; i += BATCH_SIZE) {
      const batch = matched.slice(i, i + BATCH_SIZE);
      const sql = batch
        .map(
          (m) =>
            `UPDATE politicians SET wikidata_qid = '${m.wikidata_qid}' WHERE id = '${m.politician_id}' AND (wikidata_qid IS NULL OR wikidata_qid != '${m.wikidata_qid}');`
        )
        .join("\n");
      try {
        runSQL(sql);
        updated += batch.length;
      } catch {
        // Try one by one on batch failure
        for (const m of batch) {
          try {
            runSQL(
              `UPDATE politicians SET wikidata_qid = '${m.wikidata_qid}' WHERE id = '${m.politician_id}';`
            );
            updated++;
          } catch (e: any) {
            console.error(`  Error updating ${m.politician_name}: ${e.message?.slice(0, 80)}`);
          }
        }
      }
    }
    console.log(`  Updated ${updated} politicians with Wikidata Q-IDs`);
  }

  // Step 5: Verification
  console.log("\n=== Step 5: Verification ===");
  const qidCount = rows(
    "SELECT COUNT(*) FROM politicians WHERE wikidata_qid IS NOT NULL"
  );
  const totalCount = rows("SELECT COUNT(*) FROM politicians");
  console.log(`  Politicians with Q-ID: ${qidCount[0]?.[0] ?? "?"} / ${totalCount[0]?.[0] ?? "?"}`);

  // Check Illa specifically
  const illaRows = rows(
    "SELECT name, wikidata_qid, source FROM politicians WHERE name_normalized LIKE '%SALVADOR ILLA%'"
  );
  console.log("\n  Salvador Illa check:");
  for (const r of illaRows) {
    console.log(`    ${r[0]} (${r[2]}): Q-ID = ${r[1] || "NULL"}`);
  }

  console.log(`\n${"=".repeat(60)}\nDone.\n${"=".repeat(60)}`);
}

main().catch((e) => {
  console.error(`Fatal: ${e.message}`);
  process.exit(1);
});
