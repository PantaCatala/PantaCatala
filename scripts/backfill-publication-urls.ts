/**
 * One-time backfill: fetch publication_url from SODA API and update contracts table.
 *
 * Usage: npx tsx scripts/backfill-publication-urls.ts
 */

import { execSync } from "child_process";
import { writeFileSync, unlinkSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

const SODA_BASE = "https://analisi.transparenciacatalunya.cat/resource/ybgg-dgi6.json";
const BATCH_SIZE = 50000;
const DB_CONTAINER = "supabase_db_Menjometre";

function esc(val: string | null | undefined): string {
  if (val === null || val === undefined) return "NULL";
  return "'" + val.replace(/'/g, "''").replace(/\\/g, "\\\\") + "'";
}

function runSQLFile(sql: string): string {
  const tmpFile = join(tmpdir(), `menjometre_backfill_${Date.now()}.sql`);
  try {
    writeFileSync(tmpFile, sql);
    const result = execSync(
      `cat "${tmpFile}" | docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE")) {
      console.error(`  SQL error: ${stderr.substring(0, 300)}`);
    }
    return e.stdout?.toString().trim() || "";
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}

interface SodaRow {
  codi_expedient?: string;
  identificacio_adjudicatari?: string;
  enllac_publicacio?: { url?: string };
  numero_lot?: string;
  denominacio_adjudicatari?: string;
}

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function main() {
  console.log("=== Backfill publication_url from SODA API ===");
  const startTime = Date.now();
  let offset = 0;
  let totalUpdated = 0;
  let totalFetched = 0;

  while (true) {
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
    console.log(`\nOffset ${offset.toLocaleString()} [${elapsed}s]...`);

    const params = new URLSearchParams({
      $limit: String(BATCH_SIZE),
      $offset: String(offset),
      $select: "codi_expedient, identificacio_adjudicatari, denominacio_adjudicatari, enllac_publicacio, numero_lot",
      $where: "enllac_publicacio is not null AND codi_expedient is not null",
      $order: "data_adjudicacio_contracte ASC",
    });

    const resp = await fetch(`${SODA_BASE}?${params}`, {
      headers: { Accept: "application/json" },
    });
    if (!resp.ok) {
      console.error(`SODA API error: ${resp.status}`);
      break;
    }

    const rows: SodaRow[] = await resp.json();
    if (rows.length === 0) break;

    totalFetched += rows.length;
    console.log(`  Fetched ${rows.length} (total: ${totalFetched.toLocaleString()})`);

    // Build UPDATE statements using codi_expedient + (CIF or entity_slug) + lot_number as key
    const updates: string[] = [];
    for (const row of rows) {
      const url = row.enllac_publicacio?.url;
      if (!url || !row.codi_expedient) continue;

      const lot = row.numero_lot?.trim() || '';
      const cif = row.identificacio_adjudicatari?.trim();

      if (cif) {
        // Match by CIF (more reliable)
        updates.push(
          `UPDATE contracts SET publication_url = ${esc(url)} WHERE codi_expedient = ${esc(row.codi_expedient)} AND cif = ${esc(cif)} AND lot_number = ${esc(lot)} AND publication_url IS NULL;`
        );
      } else if (row.denominacio_adjudicatari) {
        // Fallback to slug
        const slug = slugify(row.denominacio_adjudicatari.trim());
        updates.push(
          `UPDATE contracts SET publication_url = ${esc(url)} WHERE codi_expedient = ${esc(row.codi_expedient)} AND entity_slug = ${esc(slug)} AND lot_number = ${esc(lot)} AND publication_url IS NULL;`
        );
      }
    }

    if (updates.length > 0) {
      // Execute in sub-batches of 2000
      for (let i = 0; i < updates.length; i += 2000) {
        const chunk = updates.slice(i, i + 2000);
        runSQLFile(chunk.join("\n"));
      }
      totalUpdated += updates.length;
      console.log(`  Generated ${updates.length} update statements (total: ${totalUpdated.toLocaleString()})`);
    }

    offset += rows.length;
    if (rows.length < BATCH_SIZE) break;

    // Rate limit
    await new Promise(r => setTimeout(r, 200));
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n=== Done: ${totalUpdated.toLocaleString()} update statements generated in ${elapsed}s ===`);

  // Verify
  const result = execSync(
    `docker exec ${DB_CONTAINER} psql -U postgres -t -A -c "SELECT COUNT(*) FROM contracts WHERE publication_url IS NOT NULL;"`,
    { stdio: ["pipe", "pipe", "pipe"] }
  );
  console.log(`Contracts with publication_url: ${result.toString().trim()}`);
}

main().catch(console.error);
