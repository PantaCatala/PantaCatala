/**
 * sync-transparentia-salaries.ts
 *
 * Fetches individual salary data from Newtral's Transparentia API
 * for all politicians in our DB that lack salary data.
 *
 * Source: https://transparentia.newtral.es/
 * API: transparentia.newtral.es/api/search/{name}
 * Data: verified gross annual salary per politician
 *
 * Usage:
 *   npx tsx scripts/sync-transparentia-salaries.ts              # fetch + update
 *   npx tsx scripts/sync-transparentia-salaries.ts --dry-run    # show matches, no DB writes
 *   npx tsx scripts/sync-transparentia-salaries.ts --institution="Congrés dels Diputats"
 */

import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import { normalizeName } from "./lib/normalize";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const INSTITUTION_FILTER = args.find(a => a.startsWith("--institution="))?.replace("--institution=", "");

const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "transparentia_salaries.json");
const PSQL_PREFIX = "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";

const API_BASE = "https://transparentia.newtral.es/api/search";
const API_KEY = "2KNiUvxdVG1xbbeCRdK4laQhJQeSx5B72d4CRqpH";

function shellQuote(s: string): string {
  return `$'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

function rows(sql: string): string[][] {
  const raw = execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
    encoding: "utf-8",
    timeout: 60_000,
  }).trim();
  if (!raw) return [];
  return raw.split("\n").filter(Boolean).map(l => l.split("|"));
}

function runSQL(sql: string): string {
  if (DRY_RUN) return "";
  return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
    encoding: "utf-8",
    timeout: 60_000,
  }).trim();
}

interface TransparentiaResult {
  name: string;
  slug: string;
  currentAnnualSalary: number;
  currentMonthlySalary: number;
  currentMemberOf?: { name: string; slug: string };
  affiliation?: { name: string; slug: string };
  role?: { name: string };
  image?: { url: string; source: string; author: string; license: string | null };
}

async function searchTransparentia(query: string): Promise<TransparentiaResult[]> {
  const url = `${API_BASE}/${encodeURIComponent(query)}?inactive=false&size=10`;
  const response = await fetch(url, {
    headers: {
      "x-api-key": API_KEY,
      "Referer": "https://transparentia.newtral.es/",
      "User-Agent": "Mozilla/5.0",
    },
  });
  if (!response.ok) return [];
  const data = await response.json();
  return data.data ?? [];
}

function bestMatch(
  results: TransparentiaResult[],
  targetNameNorm: string,
): TransparentiaResult | null {
  if (results.length === 0) return null;

  // Try exact normalized name match
  for (const r of results) {
    if (normalizeName(r.name) === targetNameNorm) return r;
  }

  // Try partial match (first + last name)
  const targetParts = targetNameNorm.split(" ");
  for (const r of results) {
    const rParts = normalizeName(r.name).split(" ");
    // Match if first name + last surname match
    if (
      targetParts.length >= 2 &&
      rParts.length >= 2 &&
      targetParts[0] === rParts[0] &&
      targetParts[targetParts.length - 1] === rParts[rParts.length - 1]
    ) {
      return r;
    }
  }

  return null;
}

async function main() {
  console.log(
    `\n${"=".repeat(60)}\nsync-transparentia-salaries.ts ${DRY_RUN ? "(DRY RUN)" : ""}\n${"=".repeat(60)}`
  );

  // Step 1: Get politicians that need salary data
  console.log("\n=== Step 1: Finding politicians without salary ===");
  const whereClause = INSTITUTION_FILTER
    ? `AND pp.institution = '${INSTITUTION_FILTER.replace(/'/g, "''")}'`
    : "";

  const politicians = rows(`
    SELECT DISTINCT p.id, p.name, p.name_normalized
    FROM politicians p
    JOIN politician_positions pp ON pp.politician_id = p.id
    WHERE (pp.salary_eur IS NULL OR pp.salary_eur = 0)
    ${whereClause}
    AND pp.institution NOT IN ('Ajuntament')
    ORDER BY p.name
  `);
  console.log(`  Politicians without salary: ${politicians.length}`);

  // Step 2: Search Transparentia for each
  console.log("\n=== Step 2: Searching Transparentia ===");
  const results: Array<{
    politician_id: string;
    politician_name: string;
    transparentia_name: string;
    annual_salary: number;
    monthly_salary: number;
    institution: string;
    party: string;
    photo_url: string | null;
    slug: string;
  }> = [];
  let searched = 0;
  let matched = 0;
  let notFound = 0;

  for (const [id, name, nameNorm] of politicians) {
    searched++;

    // Search by full name first, then by surname
    let searchResults = await searchTransparentia(name);
    let match = bestMatch(searchResults, nameNorm);

    // If no match, try with just first name + first surname
    if (!match) {
      const parts = name.split(" ");
      if (parts.length >= 2) {
        const shortName = `${parts[0]} ${parts[parts.length - 1]}`;
        searchResults = await searchTransparentia(shortName);
        match = bestMatch(searchResults, nameNorm);
      }
    }

    if (match && match.currentAnnualSalary > 0) {
      matched++;
      results.push({
        politician_id: id,
        politician_name: name,
        transparentia_name: match.name,
        annual_salary: match.currentAnnualSalary,
        monthly_salary: match.currentMonthlySalary,
        institution: match.currentMemberOf?.name ?? "",
        party: match.affiliation?.name ?? "",
        photo_url: match.image?.url ?? null,
        slug: match.slug,
      });
      console.log(
        `  ✓ ${name} → ${match.name}: ${match.currentAnnualSalary.toLocaleString()} EUR/any (${match.currentMemberOf?.name ?? "?"})`
      );
    } else {
      notFound++;
      if (searched <= 20 || searched % 50 === 0) {
        console.log(`  ✗ ${name}: not found`);
      }
    }

    // Rate limit: 300ms between requests
    await new Promise(r => setTimeout(r, 300));

    if (searched % 50 === 0) {
      console.log(`  Progress: ${searched}/${politicians.length} (${matched} matched)`);
    }
  }

  console.log(`\n  Searched: ${searched}`);
  console.log(`  Matched: ${matched}`);
  console.log(`  Not found: ${notFound}`);

  // Save results
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(results, null, 2));
  console.log(`  Saved to ${OUTPUT_FILE}`);

  // Step 3: Update DB
  if (!DRY_RUN && results.length > 0) {
    console.log("\n=== Step 3: Updating DB ===");
    let updated = 0;

    for (const r of results) {
      try {
        // Update salary on politician_positions where salary is NULL
        const sql = `
          UPDATE politician_positions SET salary_eur = ${r.annual_salary}
          WHERE politician_id = '${r.politician_id}'
          AND (salary_eur IS NULL OR salary_eur = 0)
          AND institution NOT IN ('Ajuntament');
        `;
        runSQL(sql);

        // Also update politicians table
        runSQL(`
          UPDATE politicians SET
            salary_eur = CASE WHEN ${r.annual_salary} > COALESCE(salary_eur, 0) THEN ${r.annual_salary} ELSE salary_eur END
            ${r.photo_url ? `, photo_url = '${r.photo_url.replace(/'/g, "''")}'` : ""}
          WHERE id = '${r.politician_id}';
        `);
        updated++;
      } catch (e: any) {
        console.error(`  Error updating ${r.politician_name}: ${e.message?.slice(0, 80)}`);
      }
    }
    console.log(`  Updated: ${updated} politicians`);
  }

  // Step 4: Download photos
  if (!DRY_RUN) {
    const photosDir = path.join(process.cwd(), "internal", "politician-photos");
    fs.mkdirSync(photosDir, { recursive: true });
    const withPhotos = results.filter(r => r.photo_url);
    console.log(`\n=== Step 4: Downloading ${withPhotos.length} photos ===`);
    let downloaded = 0;

    for (const r of withPhotos) {
      const ext = r.photo_url!.split(".").pop() ?? "jpg";
      const filename = `${r.slug}.${ext}`;
      const filepath = path.join(photosDir, filename);

      if (fs.existsSync(filepath)) {
        downloaded++;
        continue;
      }

      try {
        const resp = await fetch(r.photo_url!, {
          headers: { "User-Agent": "Menjometre/1.0" },
        });
        if (resp.ok) {
          const buffer = Buffer.from(await resp.arrayBuffer());
          fs.writeFileSync(filepath, buffer);
          downloaded++;
        }
      } catch { /* skip */ }

      // Rate limit
      if (downloaded % 10 === 0) await new Promise(r => setTimeout(r, 200));
    }
    console.log(`  Downloaded: ${downloaded}/${withPhotos.length} photos to ${photosDir}`);
  }

  // Step 5: Verification
  console.log("\n=== Step 5: Verification ===");
  const coverage = rows(`
    SELECT COALESCE(pp.institution, '?'),
      COUNT(*),
      COUNT(*) FILTER (WHERE pp.salary_eur > 0),
      ROUND(COUNT(*) FILTER (WHERE pp.salary_eur > 0) * 100.0 / COUNT(*), 1)
    FROM politician_positions pp
    WHERE pp.institution NOT IN ('Ajuntament', '')
    GROUP BY pp.institution
    ORDER BY COUNT(*) DESC
  `);
  console.log("\n  Salary coverage by institution:");
  for (const r of coverage) {
    console.log(`    ${r[0]}: ${r[2]}/${r[1]} (${r[3]}%)`);
  }

  console.log(`\n${"=".repeat(60)}\nDone.\n${"=".repeat(60)}`);
}

main().catch(e => {
  console.error(`Fatal: ${e.message}`);
  process.exit(1);
});
