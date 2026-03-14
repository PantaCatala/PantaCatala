/**
 * Export target CIFs for BORME parsing.
 * Extracts CIFs of entities with highest menjometre scores + contract amounts.
 * Output: data/borme/target_cifs.txt (one CIF per line)
 *
 * Usage: npx tsx scripts/borme/export-target-cifs.ts [--min-score=N] [--limit=N]
 */

import { execSync } from "child_process";
import { writeFileSync, mkdirSync } from "fs";
import { resolve } from "path";

const DB_CONTAINER = "supabase_db_Menjometre";
const OUTPUT_DIR = resolve(__dirname, "../../data/borme");

function execSQL(sql: string): string {
  const escaped = sql.replace(/'/g, "'\\''");
  return execSync(
    `docker exec ${DB_CONTAINER} psql -U postgres -t -A -c '${escaped}'`,
    { encoding: "utf-8", maxBuffer: 50 * 1024 * 1024 }
  ).trim();
}

function main() {
  const args = process.argv.slice(2);
  const minScore = Number(args.find(a => a.startsWith("--min-score="))?.split("=")[1] ?? 50);
  const limit = Number(args.find(a => a.startsWith("--limit="))?.split("=")[1] ?? 0);

  console.log(`=== Export Target CIFs for BORME ===`);
  console.log(`Min score: ${minScore}`);
  if (limit) console.log(`Limit: ${limit}`);

  // Get CIFs ordered by score + total_public_funds
  const limitClause = limit ? `LIMIT ${limit}` : "";
  const result = execSQL(`
    SELECT cif
    FROM entities
    WHERE cif IS NOT NULL
      AND menjometre_score >= ${minScore}
    ORDER BY menjometre_score DESC, total_public_funds DESC NULLS LAST
    ${limitClause}
  `);

  const cifs = result.split("\n").filter(Boolean);
  console.log(`Found ${cifs.length} entities with score >= ${minScore}`);

  // Also add top contract entities even if low grant score
  const contractCifs = execSQL(`
    SELECT cif
    FROM entities
    WHERE cif IS NOT NULL
      AND total_contract_amount > 1000000
      AND cif NOT IN (
        SELECT cif FROM entities
        WHERE cif IS NOT NULL AND menjometre_score >= ${minScore}
      )
    ORDER BY total_contract_amount DESC
    ${limit ? `LIMIT ${Math.floor(limit * 0.2)}` : "LIMIT 5000"}
  `);

  const extraCifs = contractCifs.split("\n").filter(Boolean);
  console.log(`+ ${extraCifs.length} high-contract entities`);

  const allCifs = [...new Set([...cifs, ...extraCifs])];
  console.log(`Total unique CIFs: ${allCifs.length}`);

  // Write output
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const outputPath = resolve(OUTPUT_DIR, "target_cifs.txt");
  writeFileSync(outputPath, allCifs.join("\n") + "\n");
  console.log(`Written to: ${outputPath}`);

  // Stats
  const topSample = execSQL(`
    SELECT cif, name, menjometre_score::INT, total_public_funds::BIGINT
    FROM entities
    WHERE cif IS NOT NULL AND menjometre_score >= ${minScore}
    ORDER BY menjometre_score DESC
    LIMIT 10
  `);
  console.log(`\nTop 10 entities:`);
  for (const line of topSample.split("\n").filter(Boolean)) {
    const [cif, name, score, funds] = line.split("|");
    console.log(`  ${cif} | score=${score} | ${(Number(funds) / 1e6).toFixed(1)}M€ | ${name}`);
  }
}

main();
