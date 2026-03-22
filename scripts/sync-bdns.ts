/**
 * Menjometre BDNS Data Sync Script
 *
 * Fetches grant concessions from the BDNS (Base de Datos Nacional de Subvenciones)
 * public REST API for Catalonia (region ID 49) and loads them into Supabase.
 *
 * BDNS API: https://www.infosubvenciones.es/bdnstrans/api/concesiones/busqueda
 * Data covers ~523K records (2022-present, 4-year rolling window).
 *
 * The beneficiario field contains "NIF/CIF NAME" concatenated.
 * Fields: id, codConcesion, fechaConcesion, beneficiario, instrumento,
 *   importe, numeroConvocatoria, convocatoria, nivel1, nivel2, nivel3, etc.
 *
 * Usage: npx tsx scripts/sync-bdns.ts [--full | --resume | --dry-run]
 *   --full     Force a full re-sync from page 0
 *   --resume   Resume from last checkpoint (default)
 *   --dry-run  Fetch first page only, print stats, don't write to DB
 */

import { createClient } from "@supabase/supabase-js";
import { remapSlugsToExistingCifs } from "./lib/entity-resolver";
import { execSync } from "child_process";
import { config } from "dotenv";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

/**
 * Load all bdns_codes that already exist in RAISC grants.
 * Used to skip BDNS grants that are duplicates of RAISC.
 * This avoids the need for post-import reconciliation.
 */
async function loadRaiscBdnsCodes(): Promise<Set<string>> {
  console.log("Loading RAISC bdns_codes for dedup...");
  try {
    const result = execSync(
      `docker exec supabase_db_Menjometre psql -U postgres -t -A -c "SELECT DISTINCT bdns_code FROM grants WHERE source_dataset = 'raisc_concessions' AND bdns_code IS NOT NULL;"`,
      { maxBuffer: 200 * 1024 * 1024 } // 200MB buffer for ~1.3M codes
    ).toString();
    const codes = new Set(result.split("\n").filter(Boolean));
    console.log(`  Loaded ${codes.size.toLocaleString()} RAISC bdns_codes`);
    return codes;
  } catch {
    console.warn("  WARNING: Could not load RAISC bdns_codes via Docker. Falling back to PostgREST (slower)...");
    // Fallback: load via PostgREST with cursor pagination
    const codes = new Set<string>();
    let lastCode = "";
    while (true) {
      const { data } = await supabase
        .from("grants")
        .select("bdns_code")
        .eq("source_dataset", "raisc_concessions")
        .not("bdns_code", "is", null)
        .gt("bdns_code", lastCode)
        .order("bdns_code", { ascending: true })
        .limit(1000);
      if (!data || data.length === 0) break;
      for (const r of data) if (r.bdns_code) codes.add(r.bdns_code);
      lastCode = data[data.length - 1].bdns_code;
    }
    console.log(`  Loaded ${codes.size.toLocaleString()} RAISC bdns_codes (via PostgREST)`);
    return codes;
  }
}

// Global set — loaded once at startup
let raiscBdnsCodes: Set<string> = new Set();

// ============================================================
// BDNS API types
// ============================================================

interface BDNSConcesion {
  id: number;
  codConcesion: string;
  fechaConcesion: string; // YYYY-MM-DD
  beneficiario: string; // "NIF ENTITY NAME" concatenated
  instrumento: string | null;
  importe: number;
  ayudaEquivalente: number | null;
  urlBR: string | null;
  tieneProyecto: boolean;
  numeroConvocatoria: string | null;
  idConvocatoria: number | null;
  convocatoria: string | null;
  descripcionCooficial: string | null;
  nivel1: string; // e.g. "AUTONOMICA", "ESTATAL", "LOCAL"
  nivel2: string; // e.g. "CATALUÑA"
  nivel3: string; // granting body
  codigoInvente: string | null;
  idPersona: number | null;
  fechaAlta: string | null;
}

interface BDNSPageResponse {
  content: BDNSConcesion[];
  totalElements: number;
  totalPages: number;
  number: number; // current page (0-indexed)
  size: number;
  first: boolean;
  last: boolean;
}

// ============================================================
// Constants
// ============================================================

const BDNS_API_BASE = "https://www.infosubvenciones.es/bdnstrans/api";
const CATALONIA_REGION_ID = 49;
const PAGE_SIZE = 500; // safe batch size for the API
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 3000;

// ============================================================
// BDNS API client
// ============================================================

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchBDNSPage(
  page: number,
  pageSize: number = PAGE_SIZE
): Promise<BDNSPageResponse> {
  const params = new URLSearchParams({
    vpd: "GE",
    regiones: String(CATALONIA_REGION_ID),
    pageSize: String(pageSize),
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
        console.warn(
          `  BDNS API ${response.status}, retrying in ${delay}ms (attempt ${attempt}/${MAX_RETRIES})...`
        );
        await sleep(delay);
        continue;
      }

      if (!response.ok) {
        throw new Error(`BDNS API error: ${response.status} ${response.statusText}`);
      }

      return (await response.json()) as BDNSPageResponse;
    } catch (err) {
      if (attempt === MAX_RETRIES) throw err;
      const delay = RETRY_DELAY_MS * Math.pow(2, attempt - 1);
      console.warn(
        `  Fetch error: ${(err as Error).message}, retrying in ${delay}ms (attempt ${attempt}/${MAX_RETRIES})...`
      );
      await sleep(delay);
    }
  }

  throw new Error("Unreachable");
}

// ============================================================
// Helpers
// ============================================================

/** Normalize entity name to a stable slug for deduplication (same as sync-data.ts) */
function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    // Normalize corporate suffixes before slug generation
    .replace(/\bS\.\s*A\.\s*U\b\.?/g, "SAU")
    .replace(/\bS\.\s*A\b\.?/g, "SA")
    .replace(/\bS\.\s*L\.\s*U\b\.?/g, "SLU")
    .replace(/\bS\.\s*L\b\.?/g, "SL")
    .replace(/\bS\.\s*C\.\s*C\.\s*L\b\.?/g, "SCCL")
    .replace(/\bS\.\s*C\.\s*P\b\.?/g, "SCP")
    .replace(/\bS\.\s*C\b\.?/g, "SC")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Parse the BDNS beneficiario field which contains "NIF/CIF ENTITY_NAME".
 * NIF format: 8 digits + letter, or letter + 7 digits + letter (CIF).
 * Foreign IDs may have different formats (e.g. IT06290080727).
 */
/**
 * Check if a beneficiary name looks like a natural person with a partially
 * anonymized NIF (e.g. "***8736** MERINO BLAZQUEZ AINHOA").
 * These are individual grant recipients — not relevant for detecting
 * concentration patterns and a GDPR risk to publish.
 */
function isAnonymizedPerson(name: string): boolean {
  return /\*{2,}/.test(name);
}

function parseBeneficiario(raw: string): { cif: string | null; name: string } {
  if (!raw || !raw.trim()) return { cif: null, name: "Desconegut" };

  const trimmed = raw.trim();

  // Match common Spanish NIF/CIF patterns at the start:
  // CIF: letter + 8 alphanumeric (e.g. B07730617)
  // NIF: 8 digits + letter (e.g. 12345678A)
  // Foreign: alphanumeric up to 20 chars before first space
  const match = trimmed.match(/^([A-Z0-9]{6,20})\s+(.+)$/i);

  if (match) {
    const [, cifCandidate, name] = match;
    // Validate it looks like a real identifier (not just a word)
    const looksLikeCif =
      /^[A-Z]\d{7,8}[A-Z0-9]?$/i.test(cifCandidate) || // Spanish CIF/NIF
      /^\d{8}[A-Z]$/i.test(cifCandidate) || // DNI
      /^[A-Z]{2}\d{5,}$/i.test(cifCandidate); // Foreign ID prefix

    if (looksLikeCif) {
      return { cif: cifCandidate.toUpperCase(), name: name.trim() };
    }
  }

  // Fallback: no CIF detected, entire string is the name
  return { cif: null, name: trimmed };
}

function mapBDNSToGrant(record: BDNSConcesion, entitySlug: string, cif: string | null) {
  // Use importe (loan principal) for all records, matching subvencions.cat display
  // Fallback to ayudaEquivalente when importe is 0/null (some BDNS préstamos)
  const amount = record.importe > 0 ? record.importe : (record.ayudaEquivalente || 0);
  if (!amount || amount <= 0) return null;

  const grantYear = record.fechaConcesion
    ? parseInt(record.fechaConcesion.substring(0, 4), 10) || null
    : null;

  return {
    entity_slug: entitySlug,
    cif: cif,
    amount,
    department: record.nivel3 || record.nivel2 || "Desconegut",
    sub_purpose: null,
    purpose: record.convocatoria || null,
    grant_year: grantYear,
    grant_date: record.fechaConcesion || null,
    bdns_code: record.numeroConvocatoria || null,
    convocatoria: record.convocatoria || null,
    source_dataset: "bdns_concesiones",
    is_credit: /INSTITUT CATAL.*FINANCES/i.test(record.nivel3 || ""),
  };
}

function mapBDNSToEntity(name: string, cif: string | null) {
  const slug = slugify(name);

  return {
    slug,
    name,
    cif: cif,
    beneficiary_type: null,
    municipality: null,
    comarca: null,
    vegueria: null,
    category_level_0: null,
    category_level_1: null,
    category_level_2: null,
  };
}

// ============================================================
// Sync Logic
// ============================================================

async function createSyncLog() {
  const { data, error } = await supabase
    .from("data_sync_log")
    .insert({ status: "running" })
    .select("id")
    .single();

  if (error) throw new Error(`Failed to create sync log: ${error.message}`);
  return data.id;
}

async function updateSyncLog(
  id: string,
  updates: {
    records_fetched?: number;
    records_processed?: number;
    records_skipped?: number;
    last_offset?: number;
    status?: string;
    error_message?: string;
    completed_at?: string;
  }
) {
  await supabase.from("data_sync_log").update(updates).eq("id", id);
}

async function upsertEntities(records: BDNSConcesion[]) {
  const entityMap = new Map<string, ReturnType<typeof mapBDNSToEntity>>();

  let skippedPersons = 0;
  for (const record of records) {
    const { cif, name } = parseBeneficiario(record.beneficiario);

    // Skip natural persons with partially anonymized NIFs (GDPR)
    if (isAnonymizedPerson(name)) {
      skippedPersons++;
      continue;
    }

    // Skip grants already covered by RAISC (dedup by bdns_code)
    if (record.codConcesion && raiscBdnsCodes.has(String(record.codConcesion))) {
      continue; // RAISC has this grant — don't create entity for it
    }

    const entity = mapBDNSToEntity(name, cif);

    // CIF-first: use CIF as key when available, slug as fallback
    const entityKey = entity.cif || entity.slug;
    const existing = entityMap.get(entityKey);
    if (!existing) {
      entityMap.set(entityKey, entity);
    } else {
      // Enrich: prefer CIF if current entry doesn't have one
      if (cif && !existing.cif) existing.cif = cif;
    }
  }

  if (skippedPersons > 0) console.log(`  Skipped ${skippedPersons} natural persons (anonymized NIF)`);

  const entities = Array.from(entityMap.values());

  // Cross-batch CIF lookup: remap slugs to match existing DB entities by CIF
  const remapped = await remapSlugsToExistingCifs(entities, supabase);
  if (remapped > 0) console.log(`  Remapped ${remapped} entities to existing CIF slugs`);

  const withCif = entities.filter((e) => e.cif);
  const withoutCif = entities.filter((e) => !e.cif);

  // Upsert entities WITH CIF — CIF is the identity
  for (let i = 0; i < withCif.length; i += 500) {
    const chunk = withCif.slice(i, i + 500);
    const { error } = await supabase.from("entities").upsert(
      chunk.map((e) => ({ slug: e.slug, name: e.name, cif: e.cif })),
      { onConflict: "cif", ignoreDuplicates: false }
    );
    if (error) {
      // Slug conflict: entity exists with different slug but same CIF
      if (error.message.includes("entities_slug_key") || error.message.includes("duplicate key")) {
        for (const e of chunk) {
          // Update by CIF, keeping existing slug
          const { error: updateErr } = await supabase.from("entities")
            .update({ name: e.name })
            .eq("cif", e.cif!);
          if (updateErr) {
            // CIF not in DB yet — insert with slug
            await supabase.from("entities").upsert(
              { slug: e.slug, name: e.name, cif: e.cif },
              { onConflict: "slug", ignoreDuplicates: false }
            );
          }
        }
      } else {
        console.error(`  Entity upsert (CIF) error:`, error.message);
      }
    }
  }

  // Upsert entities WITHOUT CIF — slug is the identity
  for (let i = 0; i < withoutCif.length; i += 500) {
    const chunk = withoutCif.slice(i, i + 500);
    const { error } = await supabase.from("entities").upsert(
      chunk.map((e) => ({ slug: e.slug, name: e.name })),
      { onConflict: "slug", ignoreDuplicates: false }
    );
    if (error) console.error(`  Entity upsert (slug) error:`, error.message);
  }

  return entities.length;
}

async function insertGrants(records: BDNSConcesion[]) {
  // Build CIF → entity and slug → entity mappings
  const cifSet = new Set<string>();
  const slugSet = new Set<string>();
  const parsedRecords: { record: BDNSConcesion; slug: string; cif: string | null }[] = [];

  for (const record of records) {
    const { cif, name } = parseBeneficiario(record.beneficiario);

    // Skip natural persons with partially anonymized NIFs (GDPR)
    if (isAnonymizedPerson(name)) continue;

    // Skip grants already covered by RAISC (dedup by bdns_code)
    if (record.codConcesion && raiscBdnsCodes.has(String(record.codConcesion))) continue;

    const slug = slugify(name);
    slugSet.add(slug);
    if (cif) cifSet.add(cif);
    parsedRecords.push({ record, slug, cif });
  }

  // CIF-first entity lookup
  const cifToEntity = new Map<string, { id: string; slug: string }>();
  const cifs = Array.from(cifSet);
  for (let i = 0; i < cifs.length; i += 200) {
    const chunk = cifs.slice(i, i + 200);
    const { data } = await supabase.from("entities").select("id, slug, cif").in("cif", chunk);
    for (const e of data ?? []) {
      if (e.cif) cifToEntity.set(e.cif, { id: e.id, slug: e.slug });
    }
  }

  // Slug fallback for entities without CIF
  const slugToId = new Map<string, string>();
  const slugsWithoutCif = Array.from(slugSet).filter(
    (s) => !parsedRecords.some((r) => r.slug === s && r.cif && cifToEntity.has(r.cif))
  );
  for (let i = 0; i < slugsWithoutCif.length; i += 200) {
    const chunk = slugsWithoutCif.slice(i, i + 200);
    const { data } = await supabase.from("entities").select("id, slug").in("slug", chunk);
    for (const e of data ?? []) slugToId.set(e.slug, e.id);
  }

  const grants = parsedRecords
    .map(({ record, slug, cif }) => mapBDNSToGrant(record, slug, cif))
    .filter((g): g is NonNullable<typeof g> => g !== null)
    .map((g) => {
      // CIF-first: use canonical entity from CIF lookup
      const byCif = g.cif ? cifToEntity.get(g.cif) : null;
      return {
        ...g,
        entity_id: byCif?.id || slugToId.get(g.entity_slug) || null,
        entity_slug: byCif?.slug || g.entity_slug, // Use canonical slug
      };
    });

  // Deduplicate in memory: entity_slug|bdns_code|amount|department
  const seen = new Set<string>();
  const uniqueGrants = grants.filter((g) => {
    if (!g.bdns_code) return true;
    const key = `${g.entity_slug}|${g.bdns_code}|${g.amount}|${g.department}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  console.log(`  Deduped: ${grants.length} → ${uniqueGrants.length} grants`);

  let processed = 0;
  let skipped = 0;

  for (let i = 0; i < uniqueGrants.length; i += 1000) {
    const chunk = uniqueGrants.slice(i, i + 1000);
    const { error } = await supabase.from("grants").insert(chunk);

    if (error) {
      if (error.message.includes("duplicate key")) {
        let chunkProcessed = 0;
        for (const grant of chunk) {
          const { error: singleErr } = await supabase
            .from("grants")
            .insert(grant);
          if (singleErr) {
            skipped++;
          } else {
            chunkProcessed++;
          }
        }
        processed += chunkProcessed;
      } else {
        console.error(`  Grant insert error (chunk ${i}):`, error.message);
        skipped += chunk.length;
      }
      continue;
    }
    processed += chunk.length;
  }

  return { processed, skipped };
}

async function aggregateEntityStats() {
  console.log("  Aggregating entity stats...");

  const { data: entities } = await supabase
    .from("entities")
    .select("id, slug");

  if (!entities) return;

  let count = 0;
  for (const entity of entities) {
    const { data: grantStats } = await supabase
      .from("grants")
      .select("amount, grant_year, department, purpose")
      .eq("entity_slug", entity.slug);

    if (!grantStats || grantStats.length === 0) continue;

    const totalAmount = grantStats.reduce(
      (sum, g) => sum + Number(g.amount),
      0
    );
    const years = grantStats
      .map((g) => g.grant_year)
      .filter((y): y is number => y !== null);
    const uniqueYears = Array.from(new Set(years));

    await supabase
      .from("entities")
      .update({
        total_amount: totalAmount,
        total_grants: grantStats.length,
        first_grant_year: uniqueYears.length > 0 ? Math.min(...uniqueYears) : null,
        last_grant_year: uniqueYears.length > 0 ? Math.max(...uniqueYears) : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", entity.id);

    // Update yearly stats
    for (const year of uniqueYears) {
      const yearGrants = grantStats.filter((g) => g.grant_year === year);
      const yearAmount = yearGrants.reduce(
        (sum, g) => sum + Number(g.amount),
        0
      );
      const depts = Array.from(new Set(yearGrants.map((g) => g.department)));
      const purposes = Array.from(new Set(
        yearGrants.map((g) => g.purpose).filter((p): p is string => !!p)
      ));

      await supabase.from("entity_yearly_stats").upsert(
        {
          entity_id: entity.id,
          year,
          total_amount: yearAmount,
          grant_count: yearGrants.length,
          departments: depts,
          purposes,
        },
        { onConflict: "entity_id,year" }
      );
    }

    count++;
    if (count % 500 === 0) {
      console.log(`  Aggregated ${count}/${entities.length} entities...`);
    }
  }
  console.log(`  Done: aggregated ${count} entities with grants`);
}

// ============================================================
// Main
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const isDryRun = args.includes("--dry-run");
  const isFull = args.includes("--full");
  const skipAggregation = args.includes("--skip-aggregation");

  console.log("=== Menjometre BDNS Data Sync ===");
  console.log(`Source: BDNS API (concesiones, regiones=${CATALONIA_REGION_ID} = Catalonia)`);
  console.log(`Mode: ${isDryRun ? "dry-run" : isFull ? "full" : "resume"}`);
  console.log(`Page size: ${PAGE_SIZE}`);

  // Fetch first page to get totals
  console.log("\nFetching page 0 for metadata...");
  const firstPage = await fetchBDNSPage(0, PAGE_SIZE);
  const totalRecords = firstPage.totalElements;
  const totalPages = firstPage.totalPages;

  console.log(`Total records: ${totalRecords.toLocaleString()}`);
  console.log(`Total pages: ${totalPages.toLocaleString()}`);

  if (isDryRun) {
    console.log("\n=== DRY RUN: Sample records ===");
    for (const record of firstPage.content.slice(0, 5)) {
      const { cif, name } = parseBeneficiario(record.beneficiario);
      console.log(`  ${record.fechaConcesion} | ${cif || "NO-CIF"} | ${name} | €${record.importe} | ${record.nivel3}`);
    }
    console.log("\nDry run complete. No data written.");
    return;
  }

  // Determine start page for resume
  let startPage = 0;
  if (!isFull) {
    const { data: lastSync } = await supabase
      .from("data_sync_log")
      .select("last_offset")
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .limit(1)
      .single();

    if (lastSync?.last_offset) {
      startPage = Math.floor(lastSync.last_offset / PAGE_SIZE);
      console.log(`Resuming from page ${startPage} (offset ${lastSync.last_offset})`);
    }
  }

  // Load RAISC bdns_codes for pre-import dedup (skip grants already in RAISC)
  raiscBdnsCodes = await loadRaiscBdnsCodes();

  const syncId = await createSyncLog();
  console.log(`Sync ID: ${syncId}`);

  try {
    let totalFetched = 0;
    let totalProcessed = 0;
    let totalSkipped = 0;

    for (let page = startPage; page < totalPages; page++) {
      console.log(
        `\nPage ${page + 1}/${totalPages} (${((page / totalPages) * 100).toFixed(1)}%)...`
      );

      // Use first page result if we're on page 0
      const pageData = page === 0 && startPage === 0
        ? firstPage
        : await fetchBDNSPage(page, PAGE_SIZE);

      if (pageData.content.length === 0) {
        console.log("Empty page, stopping.");
        break;
      }

      totalFetched += pageData.content.length;
      console.log(`  Fetched ${pageData.content.length} records (total: ${totalFetched.toLocaleString()})`);

      // Upsert entities
      const entityCount = await upsertEntities(pageData.content);
      console.log(`  Upserted ${entityCount} entities`);

      // Insert grants
      const { processed, skipped } = await insertGrants(pageData.content);
      totalProcessed += processed;
      totalSkipped += skipped;
      console.log(`  Inserted ${processed} grants (skipped: ${skipped})`);

      // Update checkpoint
      await updateSyncLog(syncId, {
        records_fetched: totalFetched,
        records_processed: totalProcessed,
        records_skipped: totalSkipped,
        last_offset: (page + 1) * PAGE_SIZE,
      });

      // Rate limit: be polite to the public API
      if (page < totalPages - 1) {
        await sleep(200);
      }
    }

    // Aggregate stats
    if (!skipAggregation) {
      console.log("\n=== Aggregating entity stats ===");
      await aggregateEntityStats();
    } else {
      console.log("\n=== Skipping aggregation (--skip-aggregation) ===");
    }

    // Mark sync complete
    await updateSyncLog(syncId, {
      status: "completed",
      completed_at: new Date().toISOString(),
      records_fetched: totalFetched,
      records_processed: totalProcessed,
      records_skipped: totalSkipped,
      last_offset: totalPages * PAGE_SIZE,
    });

    console.log("\n=== Sync Summary ===");
    console.log(`Records fetched: ${totalFetched.toLocaleString()}`);
    console.log(`Records processed: ${totalProcessed.toLocaleString()}`);
    console.log(`Records skipped: ${totalSkipped.toLocaleString()}`);
    console.log("Status: COMPLETED");
  } catch (err) {
    console.error("\n=== Sync FAILED ===", err);
    await updateSyncLog(syncId, {
      status: "failed",
      error_message: (err as Error).message,
    });
    process.exit(1);
  }
}

main();
