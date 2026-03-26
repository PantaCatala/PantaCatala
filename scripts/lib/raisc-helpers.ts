/**
 * Shared helpers for RAISC data pipeline (SODA API).
 *
 * Contains entity/grant mapping, territorial lookup, and slugification
 * used by sync-raisc.ts (SODA API endpoint s9xt-n979).
 */

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { remapSlugsToExistingCifs } from "./entity-resolver";

// ============================================================
// Types
// ============================================================

export interface RaiscRow {
  clau: string;
  entitat_oo_aa_o_departament: string;
  entitat_oo_aa_o_departament_1: string;
  codi_raisc: string;
  codi_bdns: string;
  discriminador_de_la_concessi: string;
  any_de_la_convocat_ria: string;
  objecte_de_la_convocat_ria: string;
  t_tol_convocat_ria_catal: string;
  t_tol_convocat_ria_castell: string;
  bases_reguladores_url_catal: string;
  bases_reguladores_url_castell: string;
  subfinalitat_codi: string;
  subfinalitat: string;
  finalitat_rais_codi: string;
  finalitat_rais: string;
  finalitat_p_blica_codi: string;
  finalitat_p_blica: string;
  tipus_d_instument_d_ajut: string;
  tipus_d_instument_d_ajut_1: string;
  aplicaci_pressupost_ria: string;
  tipus_de_beneficiaris_codi: string;
  tipus_de_beneficiaris: string;
  cif_beneficiari: string;
  ra_social_del_beneficiari: string;
  codi_territorial: string;
  ajut_d_estat: string;
  ajut_d_estat_mecanisme_d_autoritzaci_codi: string;
  ajut_d_estat_mecanisme_d_autoritzaci_: string;
  ajut_d_estat_reglament_ue: string;
  ajut_d_estat_reglament_ue_1: string;
  ajut_d_estat_refer_ncia_ue: string;
  ajut_d_estat_objectius_del_1: string;
  data_concessi: string;
  import_subvenci_pr_stec_ajut: string;
  import_ajuda_equivalent: string;
  administraci_codi: string;
  administraci_: string;
  departament_o_entitat_local_d_adscripci_codi: string;
  departament_o_entitat_local_d_adscripci_: string;
}

export interface TerritorialMapping {
  codi_territorial: string;
  comarca_code: string;
  province_code: string;
  comarca_name: string;
  province_name: string;
}

export interface MappedEntity {
  slug: string;
  name: string;
  cif: string | null;
  comarca_code: string | null;
  province_code: string | null;
  comarca: string | null;
  beneficiary_type: string | null;
}

export interface MappedGrant {
  entity_slug: string;
  cif: string | null;
  amount: number;
  department: string;
  sub_purpose: string | null;
  purpose: string | null;
  grant_year: number | null;
  grant_date: string | null;
  bdns_code: string | null;
  convocatoria: string | null;
  source_dataset: string;
  raisc_clau: string | null;
  raisc_code: string | null;
  beneficiary_type_code: string | null;
  instrument_type: string | null;
  finalitat_rais: string | null;
  finalitat_publica: string | null;
  administracio: string | null;
  regulatory_url_ca: string | null;
  regulatory_url_es: string | null;
  grant_description: string | null;
  budget_code: string | null;
  is_state_aid: boolean;
  state_aid_mechanism: string | null;
  eu_reference: string | null;
  is_credit: boolean;
}

// ============================================================
// CIF classification
// ============================================================

/** Company CIF prefixes (A-W excluding personal NIF prefixes 0-9, X, Y, Z) */
const COMPANY_CIF_PREFIXES = new Set("ABCDEFGHJNPQRSUVW".split(""));

/** Returns true if the CIF belongs to a company (not a natural person) */
export function isCompanyCif(cif: string | null | undefined): boolean {
  if (!cif || cif.length < 2) return false;
  return COMPANY_CIF_PREFIXES.has(cif[0].toUpperCase());
}

// ============================================================
// Slugify
// ============================================================

/** Normalize entity name to a stable slug for deduplication */
export function slugify(name: string): string {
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

// ============================================================
// Date parsing
// ============================================================

/**
 * Parse date from RAISC data.
 * Handles DD/MM/YYYY (CSV), YYYY-MM-DD (ISO), and YYYY-MM-DDT... (SODA floating timestamp).
 */
export function parseDate(raw: string): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();

  // Handle DD/MM/YYYY format (CSV)
  const ddmmyyyy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (ddmmyyyy) {
    const [, day, month, year] = ddmmyyyy;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  // Handle YYYY-MM-DD or YYYY-MM-DDT... (SODA floating timestamp)
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    return isoMatch[1];
  }

  return null;
}

export function parseAmount(raw: string): number {
  if (!raw || !raw.trim()) return 0;
  const num = parseFloat(raw.trim());
  return isNaN(num) ? 0 : num;
}

// ============================================================
// Row helpers
// ============================================================

export function isNonPublishable(row: RaiscRow): boolean {
  return (
    row.cif_beneficiari === "Benef. no publicable" ||
    row.ra_social_del_beneficiari === "Benef. no publicable"
  );
}

export function getEntitySlug(row: RaiscRow): string {
  if (isNonPublishable(row)) {
    const dept = row.departament_o_entitat_local_d_adscripci_ || "DESCONEGUT";
    return slugify(`BENEF NO PUBLICABLE ${dept}`);
  }
  return slugify(row.ra_social_del_beneficiari);
}

export function getEntityName(row: RaiscRow): string {
  if (isNonPublishable(row)) {
    const dept = row.departament_o_entitat_local_d_adscripci_ || "Desconegut";
    return `Benef. no publicable (${dept})`;
  }
  return row.ra_social_del_beneficiari.trim();
}

export function getCif(row: RaiscRow): string | null {
  if (!row.cif_beneficiari || isNonPublishable(row)) return null;
  const cif = row.cif_beneficiari.trim();
  if (!cif || cif.length < 6) return null;
  return cif.toUpperCase();
}

// ============================================================
// Territorial mapping
// ============================================================

let territorialCache: Map<string, TerritorialMapping> | null = null;

export async function loadTerritorialMapping(
  supabase: SupabaseClient
): Promise<Map<string, TerritorialMapping>> {
  if (territorialCache) return territorialCache;

  const { data, error } = await supabase
    .from("territorial_mapping")
    .select("*");

  if (error) {
    console.warn("  Warning: Could not load territorial_mapping:", error.message);
    territorialCache = new Map();
    return territorialCache;
  }

  territorialCache = new Map<string, TerritorialMapping>();
  for (const row of data || []) {
    territorialCache.set(row.codi_territorial, row);
  }

  console.log(`  Loaded ${territorialCache.size} territorial mappings`);
  return territorialCache;
}

export function parseTerritorial(codiTerritorial: string): {
  comarcaCode: string | null;
  provinceCode: string | null;
  comarcaName: string | null;
} {
  if (!codiTerritorial || !codiTerritorial.trim()) {
    return { comarcaCode: null, provinceCode: null, comarcaName: null };
  }

  const mapping = territorialCache?.get(codiTerritorial.trim());
  if (mapping) {
    return {
      comarcaCode: mapping.comarca_code,
      provinceCode: mapping.province_code,
      comarcaName: mapping.comarca_name,
    };
  }

  // Fallback: parse code directly (format "comarca_province")
  const parts = codiTerritorial.trim().split("_");
  if (parts.length === 2) {
    return {
      comarcaCode: parts[0],
      provinceCode: parts[1],
      comarcaName: null,
    };
  }

  return { comarcaCode: null, provinceCode: null, comarcaName: null };
}

// ============================================================
// Row mapping
// ============================================================

export function mapToGrant(row: RaiscRow, entitySlug: string): MappedGrant | null {
  const amount = parseAmount(row.import_subvenci_pr_stec_ajut);
  if (amount <= 0) return null;

  const grantDate = parseDate(row.data_concessi);
  const grantYear = grantDate
    ? parseInt(grantDate.substring(0, 4), 10) || null
    : row.any_de_la_convocat_ria
      ? parseInt(row.any_de_la_convocat_ria, 10) || null
      : null;

  // RAISC SODA covers 2016-present; reject junk years
  if (grantYear !== null && (grantYear < 2016 || grantYear > 2030)) return null;

  return {
    entity_slug: entitySlug,
    cif: getCif(row),
    amount,
    department:
      row.departament_o_entitat_local_d_adscripci_ ||
      row.entitat_oo_aa_o_departament_1 ||
      "Desconegut",
    sub_purpose: row.subfinalitat || null,
    purpose: row.finalitat_rais || null,
    grant_year: grantYear,
    grant_date: grantDate,
    bdns_code: row.codi_bdns || null,
    convocatoria: row.t_tol_convocat_ria_catal || null,
    source_dataset: "raisc_concessions",
    raisc_clau: row.clau || null,
    raisc_code: row.codi_raisc || null,
    beneficiary_type_code: row.tipus_de_beneficiaris_codi || null,
    instrument_type: row.tipus_d_instument_d_ajut || null,
    finalitat_rais: row.finalitat_rais || null,
    finalitat_publica: row.finalitat_p_blica || null,
    administracio: row.administraci_ || null,
    regulatory_url_ca: row.bases_reguladores_url_catal || null,
    regulatory_url_es: row.bases_reguladores_url_castell || null,
    grant_description: row.objecte_de_la_convocat_ria || null,
    budget_code: row.aplicaci_pressupost_ria || null,
    is_state_aid: row.ajut_d_estat === "Si" || row.ajut_d_estat === "SI" || row.ajut_d_estat === "Sí",
    state_aid_mechanism: row.ajut_d_estat_mecanisme_d_autoritzaci_ || null,
    eu_reference: row.ajut_d_estat_refer_ncia_ue || null,
    is_credit: row.finalitat_rais === "CRÈDIT OFICIAL I SUPORT FINANCER",
  };
}

export function mapToEntity(row: RaiscRow): MappedEntity {
  const slug = getEntitySlug(row);
  const name = getEntityName(row);
  const cif = getCif(row);
  const { comarcaCode, provinceCode, comarcaName } = parseTerritorial(
    row.codi_territorial
  );

  return {
    slug,
    name,
    cif,
    comarca_code: comarcaCode,
    province_code: provinceCode,
    comarca: comarcaName,
    beneficiary_type: row.tipus_de_beneficiaris_codi || null,
  };
}

// ============================================================
// Retry wrapper
// ============================================================

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 3,
  label = "operation"
): Promise<T> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt === retries || !msg.includes("fetch failed")) {
        throw err;
      }
      const delay = attempt * 500;
      console.warn(`  Retry ${attempt}/${retries} for ${label} (${delay}ms): ${msg}`);
      await sleep(delay);
    }
  }
  throw new Error("unreachable");
}

// ============================================================
// Batch upsert logic
// ============================================================

export async function upsertEntitiesBatch(
  supabase: SupabaseClient,
  entityMap: Map<string, MappedEntity>
) {
  const entities = Array.from(entityMap.values());

  const withCif = entities.filter((e) => e.cif);
  let withoutCif = entities.filter((e) => !e.cif);

  // ---- CIF ENTITIES FIRST (authoritative) ----

  // Deduplicate by CIF within batch: keep one per CIF
  const cifMap = new Map<string, MappedEntity>();
  const cifDupes: MappedEntity[] = [];
  for (const e of withCif) {
    if (!cifMap.has(e.cif!)) {
      cifMap.set(e.cif!, e);
    } else {
      cifDupes.push(e);
    }
  }

  const uniqueByCif = Array.from(cifMap.values());

  // Cross-batch CIF lookup: remap slugs to match existing DB entities
  const remapped = await remapSlugsToExistingCifs(uniqueByCif, supabase);
  if (remapped > 0) console.log(`  Remapped ${remapped} entities to existing CIF slugs`);

  // Upsert entities WITH CIF — CIF is the identity
  for (let i = 0; i < uniqueByCif.length; i += 500) {
    const chunk = uniqueByCif.slice(i, i + 500);
    const result = await withRetry(async () => {
      return await supabase.from("entities").upsert(
        chunk.map((e) => ({
          slug: e.slug,
          name: e.name,
          cif: e.cif,
          ...(e.comarca_code ? { comarca_code: e.comarca_code } : {}),
          ...(e.province_code ? { province_code: e.province_code } : {}),
          ...(e.comarca ? { comarca: e.comarca } : {}),
          ...(e.beneficiary_type ? { beneficiary_type: e.beneficiary_type } : {}),
        })),
        { onConflict: "cif", ignoreDuplicates: false }
      );
    }, 3, "entity-upsert-withCif");

    if (result.error) {
      // Slug conflict: entity exists with different slug but we matched by CIF
      // Update individually, keeping existing slug
      if (
        result.error.message.includes("entities_slug_key") ||
        result.error.message.includes("duplicate key")
      ) {
        for (const e of chunk) {
          await withRetry(async () => {
            const { error: updateErr } = await supabase.from("entities")
              .update({
                name: e.name,
                ...(e.comarca_code ? { comarca_code: e.comarca_code } : {}),
                ...(e.province_code ? { province_code: e.province_code } : {}),
                ...(e.comarca ? { comarca: e.comarca } : {}),
                ...(e.beneficiary_type ? { beneficiary_type: e.beneficiary_type } : {}),
              })
              .eq("cif", e.cif!);
            if (updateErr) {
              // CIF not found — assign CIF to existing slug entity
              const { error: upsertErr } = await supabase.from("entities").upsert(
                {
                  slug: e.slug,
                  name: e.name,
                  cif: e.cif,
                  ...(e.comarca_code ? { comarca_code: e.comarca_code } : {}),
                  ...(e.province_code ? { province_code: e.province_code } : {}),
                  ...(e.comarca ? { comarca: e.comarca } : {}),
                  ...(e.beneficiary_type ? { beneficiary_type: e.beneficiary_type } : {}),
                },
                { onConflict: "slug", ignoreDuplicates: false }
              );
              if (upsertErr) console.error(`  Entity upsert single error:`, upsertErr.message);
            }
          }, 3, "entity-upsert-single");
        }
      } else {
        console.error(`  Entity upsert error:`, result.error.message);
      }
    }
  }

  if (cifDupes.length > 0) {
    console.log(`  Skipped ${cifDupes.length} CIF-duplicate entities within batch`);
  }

  // ---- NO-CIF ENTITIES SECOND (only create if slug not already claimed) ----

  // Filter out slugs that are already claimed by a CIF entity in this batch
  const cifSlugs = new Set(uniqueByCif.map((e) => e.slug));
  const beforeFilter = withoutCif.length;
  withoutCif = withoutCif.filter((e) => !cifSlugs.has(e.slug));
  const droppedByCifClaim = beforeFilter - withoutCif.length;
  if (droppedByCifClaim > 0) {
    console.log(`  Skipped ${droppedByCifClaim} no-CIF entities (slug claimed by CIF entity)`);
  }

  // Use ignoreDuplicates: true — if slug already exists in DB (from CIF entity
  // or previous batch), do NOT overwrite. CIF entity data is authoritative.
  for (let i = 0; i < withoutCif.length; i += 500) {
    const chunk = withoutCif.slice(i, i + 500);
    await withRetry(async () => {
      const { error } = await supabase.from("entities").upsert(
        chunk.map((e) => ({
          slug: e.slug,
          name: e.name,
          is_anonymized: e.slug.startsWith("BENEF-NO-PUBLICABLE") && !isCompanyCif(e.cif),
          ...(e.comarca_code ? { comarca_code: e.comarca_code } : {}),
          ...(e.province_code ? { province_code: e.province_code } : {}),
          ...(e.comarca ? { comarca: e.comarca } : {}),
          ...(e.beneficiary_type ? { beneficiary_type: e.beneficiary_type } : {}),
        })),
        { onConflict: "slug", ignoreDuplicates: true }
      );
      if (error) console.error(`  Entity upsert (no CIF) error:`, error.message);
    }, 3, "entity-upsert-noCif");
  }

  return entities.length;
}

export async function insertGrantsBatch(
  supabase: SupabaseClient,
  grants: MappedGrant[]
) {
  // Resolve entity_id: CIF-first, slug fallback
  const cifSet = new Set(grants.map((g) => g.cif).filter(Boolean) as string[]);
  const slugsWithoutCif = new Set(grants.filter((g) => !g.cif).map((g) => g.entity_slug));

  const cifToEntity = new Map<string, { id: string; slug: string }>();
  const slugToId = new Map<string, string>();

  // CIF lookup
  const cifs = Array.from(cifSet);
  for (let i = 0; i < cifs.length; i += 200) {
    const chunk = cifs.slice(i, i + 200);
    await withRetry(async () => {
      const { data } = await supabase
        .from("entities")
        .select("id, slug, cif")
        .in("cif", chunk);
      for (const e of data ?? []) {
        if (e.cif) cifToEntity.set(e.cif, { id: e.id, slug: e.slug });
      }
    }, 3, "entity-lookup-cif");
  }

  // Slug fallback lookup (only for grants without CIF)
  const slugs = Array.from(slugsWithoutCif);
  for (let i = 0; i < slugs.length; i += 200) {
    const chunk = slugs.slice(i, i + 200);
    await withRetry(async () => {
      const { data } = await supabase
        .from("entities")
        .select("id, slug")
        .in("slug", chunk);
      for (const e of data ?? []) {
        slugToId.set(e.slug, e.id);
      }
    }, 3, "entity-lookup-slug");
  }

  const enriched = grants.map((g) => {
    const byCif = g.cif ? cifToEntity.get(g.cif) : null;
    return {
      ...g,
      entity_id: byCif?.id || slugToId.get(g.entity_slug) || null,
      entity_slug: byCif?.slug || g.entity_slug, // Use canonical slug
    };
  });

  let processed = 0;
  let skipped = 0;

  for (let i = 0; i < enriched.length; i += 1000) {
    const chunk = enriched.slice(i, i + 1000);

    const result = await withRetry(async () => {
      return await supabase.from("grants").upsert(chunk, {
        onConflict: "raisc_clau",
        ignoreDuplicates: true,
      });
    }, 3, "grant-upsert");

    if (result.error) {
      console.error(`  Grant upsert error: ${result.error.message}`);
      skipped += chunk.length;
      continue;
    }

    processed += chunk.length;
  }

  return { processed, skipped };
}
