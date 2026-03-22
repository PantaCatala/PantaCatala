/**
 * Shared CIF-first entity resolution module.
 *
 * Used by all sync pipelines (RAISC, BDNS, contractes) to ensure
 * entities are looked up by CIF before creating new ones, preventing
 * orphan entities with different slugs for the same real-world entity.
 */

import { SupabaseClient } from "@supabase/supabase-js";
import { withRetry } from "./raisc-helpers";

const CIF_CHUNK_SIZE = 300; // Stays under PostgREST URL length limits

export interface ResolvedEntity {
  id: string;
  slug: string;
}

/**
 * Look up existing entities by CIF in batches.
 * Returns a Map<cif, { id, slug }> for all CIFs that have a matching entity.
 *
 * Fails hard on query errors (not silent skip) to prevent orphan creation.
 */
export async function resolveEntitiesByCif(
  cifs: string[],
  supabase: SupabaseClient
): Promise<Map<string, ResolvedEntity>> {
  const result = new Map<string, ResolvedEntity>();
  if (cifs.length === 0) return result;

  // Deduplicate and filter
  const uniqueCifs = [...new Set(cifs.filter((c) => c != null && c !== ""))];

  for (let i = 0; i < uniqueCifs.length; i += CIF_CHUNK_SIZE) {
    const chunk = uniqueCifs.slice(i, i + CIF_CHUNK_SIZE);

    const { data, error } = await withRetry(async () => {
      return await supabase
        .from("entities")
        .select("id, slug, cif")
        .in("cif", chunk);
    }, 3, "entity-cif-lookup");

    if (error) {
      throw new Error(`CIF lookup failed (chunk ${i}): ${error.message}`);
    }

    for (const row of data ?? []) {
      if (row.cif != null) {
        result.set(row.cif, { id: row.id, slug: row.slug });
      }
    }
  }

  return result;
}

/**
 * For a batch of entities with CIF, remap their slugs to match
 * any existing entity in the DB with the same CIF.
 *
 * This prevents creating new entities when a CIF already exists
 * under a different name variant.
 */
export async function remapSlugsToExistingCifs<
  T extends { slug: string; cif: string | null }
>(entities: T[], supabase: SupabaseClient): Promise<number> {
  const cifsToCheck = entities
    .map((e) => e.cif)
    .filter((c): c is string => c != null && c !== "");

  if (cifsToCheck.length === 0) return 0;

  const existing = await resolveEntitiesByCif(cifsToCheck, supabase);

  let remapped = 0;
  for (const e of entities) {
    const cif = e.cif;
    if (cif == null) continue;
    const canonical = existing.get(cif);
    if (canonical !== undefined && canonical.slug !== e.slug) {
      e.slug = canonical.slug;
      remapped++;
    }
  }

  return remapped;
}
