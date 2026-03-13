/**
 * Fast parallel BDNS importer.
 * Fetches 5 pages concurrently and batches DB writes for ~4x speedup.
 *
 * Usage: npx tsx scripts/sync-bdns-fast.ts [--skip-aggregation]
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// ============================================================
// Types
// ============================================================

interface BDNSConcesion {
  id: number;
  codConcesion: string;
  fechaConcesion: string;
  beneficiario: string;
  instrumento: string | null;
  importe: number;
  ayudaEquivalente: number | null;
  urlBR: string | null;
  tieneProyecto: boolean;
  numeroConvocatoria: string | null;
  idConvocatoria: number | null;
  convocatoria: string | null;
  descripcionCooficial: string | null;
  nivel1: string;
  nivel2: string;
  nivel3: string;
  codigoInvente: string | null;
  idPersona: number | null;
  fechaAlta: string | null;
}

interface BDNSPageResponse {
  content: BDNSConcesion[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  first: boolean;
  last: boolean;
}

// ============================================================
// Constants
// ============================================================

const BDNS_API_BASE = "https://www.infosubvenciones.es/bdnstrans/api";
const CATALONIA_REGION_ID = 49;
const PAGE_SIZE = 500;
const CONCURRENT_FETCHES = 5;
const PAGES_PER_BATCH = 10; // Process 10 pages (5K records) at a time
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

// ============================================================
// Helpers
// ============================================================

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseBeneficiario(raw: string): { cif: string | null; name: string } {
  if (!raw || !raw.trim()) return { cif: null, name: "Desconegut" };
  const trimmed = raw.trim();
  const match = trimmed.match(/^([A-Z0-9]{6,20})\s+(.+)$/i);
  if (match) {
    const [, cifCandidate, name] = match;
    const looksLikeCif =
      /^[A-Z]\d{7,8}[A-Z0-9]?$/i.test(cifCandidate) ||
      /^\d{8}[A-Z]$/i.test(cifCandidate) ||
      /^[A-Z]{2}\d{5,}$/i.test(cifCandidate);
    if (looksLikeCif) {
      return { cif: cifCandidate.toUpperCase(), name: name.trim() };
    }
  }
  return { cif: null, name: trimmed };
}

// ============================================================
// BDNS API
// ============================================================

async function fetchBDNSPage(page: number): Promise<BDNSPageResponse> {
  const params = new URLSearchParams({
    vpd: "GE",
    regiones: String(CATALONIA_REGION_ID),
    pageSize: String(PAGE_SIZE),
    page: String(page),
    order: "fechaConcesion",
    direccion: "asc",
  });

  const url = `${BDNS_API_BASE}/concesiones/busqueda?${params}`;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "Menjometre/1.0 (open data observatory)",
        },
      });

      if (response.status === 429 || response.status >= 500) {
        const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
        console.warn(`  BDNS ${response.status}, retry ${attempt}/${MAX_RETRIES} in ${delay}ms`);
        await sleep(delay);
        continue;
      }

      if (!response.ok) {
        throw new Error(`BDNS API error: ${response.status}`);
      }

      return (await response.json()) as BDNSPageResponse;
    } catch (err) {
      if (attempt === MAX_RETRIES) throw err;
      const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      await sleep(delay);
    }
  }
  throw new Error("Unreachable");
}

/** Fetch N pages concurrently */
async function fetchPages(startPage: number, count: number, totalPages: number): Promise<BDNSConcesion[]> {
  const endPage = Math.min(startPage + count, totalPages);
  const pages = [];
  for (let p = startPage; p < endPage; p += CONCURRENT_FETCHES) {
    const batch = [];
    for (let i = p; i < Math.min(p + CONCURRENT_FETCHES, endPage); i++) {
      batch.push(fetchBDNSPage(i));
    }
    const results = await Promise.all(batch);
    for (const r of results) {
      pages.push(...r.content);
    }
    // Small delay between concurrent batches
    if (p + CONCURRENT_FETCHES < endPage) {
      await sleep(100);
    }
  }
  return pages;
}

// ============================================================
// DB Operations (batched)
// ============================================================

async function upsertEntitiesBatch(records: BDNSConcesion[]): Promise<number> {
  const entityMap = new Map<string, { slug: string; name: string; cif: string | null }>();

  for (const record of records) {
    const { cif, name } = parseBeneficiario(record.beneficiario);
    const slug = slugify(name);
    if (!entityMap.has(slug)) {
      entityMap.set(slug, { slug, name, cif });
    } else if (cif && !entityMap.get(slug)!.cif) {
      entityMap.get(slug)!.cif = cif;
    }
  }

  const entities = Array.from(entityMap.values());

  // Upsert in chunks of 500 — without CIF to avoid unique constraint issues
  for (let i = 0; i < entities.length; i += 500) {
    const chunk = entities.slice(i, i + 500);
    const { error } = await supabase.from("entities").upsert(
      chunk.map((e) => ({ slug: e.slug, name: e.name })),
      { onConflict: "slug", ignoreDuplicates: true }
    );
    if (error) {
      console.error(`  Entity upsert error: ${error.message}`);
    }
  }

  // Batch CIF updates — only where currently null
  const withCif = entities.filter((e) => e.cif);
  for (let i = 0; i < withCif.length; i += 100) {
    const chunk = withCif.slice(i, i + 100);
    // Use a single RPC-style approach: update each CIF in a batch
    await Promise.all(
      chunk.map((e) =>
        supabase
          .from("entities")
          .update({ cif: e.cif })
          .eq("slug", e.slug)
          .is("cif", null)
      )
    );
  }

  return entities.length;
}

async function insertGrantsBatch(records: BDNSConcesion[]): Promise<{ processed: number; skipped: number }> {
  const grants: Array<{
    entity_slug: string;
    cif: string | null;
    amount: number;
    department: string;
    sub_purpose: null;
    purpose: string | null;
    grant_year: number | null;
    grant_date: string | null;
    bdns_code: string | null;
    convocatoria: string | null;
    source_dataset: string;
  }> = [];

  for (const record of records) {
    const { cif, name } = parseBeneficiario(record.beneficiario);
    const slug = slugify(name);
    const amount = record.importe;
    if (!amount || amount <= 0) continue;

    const grantYear = record.fechaConcesion
      ? parseInt(record.fechaConcesion.substring(0, 4), 10) || null
      : null;

    grants.push({
      entity_slug: slug,
      cif,
      amount,
      department: record.nivel3 || record.nivel2 || "Desconegut",
      sub_purpose: null,
      purpose: record.convocatoria || null,
      grant_year: grantYear,
      grant_date: record.fechaConcesion || null,
      bdns_code: record.numeroConvocatoria || null,
      convocatoria: record.convocatoria || null,
      source_dataset: "bdns_concesiones",
    });
  }

  // Deduplicate: entity_slug|bdns_code|amount|department
  const seen = new Set<string>();
  const unique = grants.filter((g) => {
    if (!g.bdns_code) return true;
    const key = `${g.entity_slug}|${g.bdns_code}|${g.amount}|${g.department}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  let processed = 0;
  let skipped = 0;

  // Insert in chunks of 2000
  for (let i = 0; i < unique.length; i += 2000) {
    const chunk = unique.slice(i, i + 2000);
    const { error } = await supabase.from("grants").insert(chunk);

    if (error) {
      if (error.message.includes("duplicate key")) {
        // Skip duplicates silently — they exist from partial run
        skipped += chunk.length;
      } else if (error.message.includes("fetch failed")) {
        await sleep(1000);
        const { error: retryErr } = await supabase.from("grants").insert(chunk);
        if (retryErr) skipped += chunk.length;
        else processed += chunk.length;
      } else {
        console.error(`  Grant insert error: ${error.message}`);
        skipped += chunk.length;
      }
    } else {
      processed += chunk.length;
    }
  }

  return { processed, skipped };
}

// ============================================================
// Main
// ============================================================

async function main() {
  const skipAggregation = process.argv.includes("--skip-aggregation");
  const startPageArg = process.argv.find((a) => a.startsWith("--start-page="));
  const startPage = startPageArg ? parseInt(startPageArg.split("=")[1], 10) : 0;

  console.log("=== Fast BDNS Import ===");

  // Get metadata
  const firstPage = await fetchBDNSPage(0);
  const totalPages = firstPage.totalPages;
  const totalRecords = firstPage.totalElements;
  console.log(`Total: ${totalRecords.toLocaleString()} records, ${totalPages} pages`);
  console.log(`Concurrency: ${CONCURRENT_FETCHES} fetches, ${PAGES_PER_BATCH} pages/batch`);
  if (startPage > 0) console.log(`Starting from page ${startPage}`);

  // Check how many BDNS grants already exist (from partial run)
  const { count: existingCount } = await supabase
    .from("grants")
    .select("*", { count: "exact", head: true })
    .eq("source_dataset", "bdns_concesiones");
  console.log(`Existing BDNS grants: ${(existingCount || 0).toLocaleString()}\n`);

  let totalFetched = 0;
  let totalProcessed = 0;
  let totalSkipped = 0;
  const startTime = Date.now();

  for (let batchStart = startPage; batchStart < totalPages; batchStart += PAGES_PER_BATCH) {
    const batchEnd = Math.min(batchStart + PAGES_PER_BATCH, totalPages);
    const pct = ((batchStart / totalPages) * 100).toFixed(1);
    const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);

    console.log(`Fetching pages ${batchStart}-${batchEnd} (${pct}%) [${elapsed}s]...`);

    const records = await fetchPages(batchStart, PAGES_PER_BATCH, totalPages);

    totalFetched += records.length;

    // Upsert entities
    const entityCount = await upsertEntitiesBatch(records);

    // Insert grants
    const { processed, skipped } = await insertGrantsBatch(records);
    totalProcessed += processed;
    totalSkipped += skipped;

    console.log(`  ${records.length.toLocaleString()} fetched, ${entityCount} entities, ${processed} grants (+${skipped} skipped)`);
  }

  const totalTime = ((Date.now() - startTime) / 1000).toFixed(0);

  console.log("\n=== BDNS Import Summary ===");
  console.log(`Records fetched:   ${totalFetched.toLocaleString()}`);
  console.log(`Grants processed:  ${totalProcessed.toLocaleString()}`);
  console.log(`Grants skipped:    ${totalSkipped.toLocaleString()}`);
  console.log(`Time: ${totalTime}s`);

  if (!skipAggregation) {
    console.log("\nNote: run aggregate-stats.ts separately for full aggregation");
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
