/**
 * Premsa tagger — bulk-tags grants and entities linked to press/media.
 *
 * Single boolean tag (no sub-topics). Matches entity names against curated
 * list + grant purpose keywords.
 *
 * Streams grants in cursor-paginated batches to avoid statement timeouts.
 *
 * Usage: npx tsx scripts/tag-premsa.ts
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { isPremsaEntity, isPremsaGrant } from "../src/lib/premsa/keywords";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// ============================================================
// Data loading
// ============================================================

interface EntityRow {
  id: string;
  slug: string;
  name: string;
  total_amount: number;
}

async function loadAllEntities(): Promise<EntityRow[]> {
  const entities: EntityRow[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, slug, name, total_amount")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Entity load failed: ${error.message}`);
    if (!data || data.length === 0) break;
    entities.push(...data);
    lastId = data[data.length - 1].id;
  }

  return entities;
}

// ============================================================
// Main
// ============================================================

async function main() {
  console.log("=== Premsa Tagger ===\n");

  // 1. Load all entities
  console.log("Loading entities...");
  const entities = await loadAllEntities();
  const entityMap = new Map(entities.map((e) => [e.id, e]));
  console.log(`  ${entities.length.toLocaleString()} entities loaded\n`);

  // 2. Build set of press entity slugs
  console.log("Matching entity names...");
  const premsaEntitySlugs = new Set<string>();
  for (const entity of entities) {
    if (isPremsaEntity(entity.name)) {
      premsaEntitySlugs.add(entity.slug);
    }
  }
  console.log(`  ${premsaEntitySlugs.size.toLocaleString()} entities matched by name\n`);

  // 3. Stream grants in parallel UUID-range workers
  console.log("Streaming grants with 16 parallel workers...");

  const HEX = "0123456789abcdef".split("");

  interface WorkerResult {
    taggedIds: string[];
    entityAmounts: Map<string, number>;
    entityCounts: Map<string, number>;
    processed: number;
  }

  async function streamRange(hexPrefix: string): Promise<WorkerResult> {
    const nextHex = hexPrefix === "f" ? null : HEX[HEX.indexOf(hexPrefix) + 1];

    const taggedIds: string[] = [];
    const entityAmounts = new Map<string, number>();
    const entityCounts = new Map<string, number>();
    let processed = 0;

    // Use a cursor that starts just before the range; first query uses gte, rest use gt
    let cursor = `${hexPrefix}0000000-0000-0000-0000-000000000000`;
    let firstPage = true;

    while (true) {
      let query = supabase
        .from("grants")
        .select("id, entity_id, entity_slug, amount, purpose, sub_purpose, convocatoria, finalitat_rais, finalitat_publica")
        .or("superseded.is.null,superseded.eq.false")
        .order("id", { ascending: true })
        .limit(1000);

      if (firstPage) {
        query = query.gte("id", cursor);
        firstPage = false;
      } else {
        query = query.gt("id", cursor);
      }

      if (nextHex) {
        query = query.lt("id", `${nextHex}0000000-0000-0000-0000-000000000000`);
      }

      const { data, error } = await query;

      if (error) throw new Error(`Worker ${hexPrefix}: grant load failed at ${processed}: ${error.message}`);
      if (!data || data.length === 0) break;

      cursor = data[data.length - 1].id;
      processed += data.length;

      for (const grant of data) {
        let matched = false;

        if (grant.entity_slug && premsaEntitySlugs.has(grant.entity_slug)) {
          matched = true;
        }

        if (!matched) {
          const parts = [
            grant.purpose,
            grant.sub_purpose,
            grant.convocatoria,
            grant.finalitat_rais,
            grant.finalitat_publica,
          ].filter(Boolean);

          if (parts.length > 0 && isPremsaGrant(parts.join(" "))) {
            matched = true;
          }
        }

        if (!matched) continue;

        taggedIds.push(grant.id);
        const entityId = grant.entity_id;
        entityAmounts.set(entityId, (entityAmounts.get(entityId) || 0) + Number(grant.amount));
        entityCounts.set(entityId, (entityCounts.get(entityId) || 0) + 1);
      }

      if (processed % 100_000 === 0) {
        console.log(`  [${hexPrefix}] ${processed.toLocaleString()} grants, ${taggedIds.length.toLocaleString()} tagged...`);
      }

      if (data.length < 1000) break;
    }

    console.log(`  [${hexPrefix}] Done: ${processed.toLocaleString()} grants, ${taggedIds.length.toLocaleString()} tagged`);
    return { taggedIds, entityAmounts, entityCounts, processed };
  }

  // Launch all 16 workers in parallel
  const results = await Promise.all(HEX.map((h) => streamRange(h)));

  // Merge results
  const taggedGrantIds: string[] = [];
  const entityPremsaAmount = new Map<string, number>();
  const entityPremsaCount = new Map<string, number>();
  let totalGrantsProcessed = 0;

  for (const r of results) {
    taggedGrantIds.push(...r.taggedIds);
    totalGrantsProcessed += r.processed;
    for (const [eid, amt] of r.entityAmounts) {
      entityPremsaAmount.set(eid, (entityPremsaAmount.get(eid) || 0) + amt);
    }
    for (const [eid, cnt] of r.entityCounts) {
      entityPremsaCount.set(eid, (entityPremsaCount.get(eid) || 0) + cnt);
    }
  }

  console.log(`  Total: ${totalGrantsProcessed.toLocaleString()} grants processed`);
  console.log(`  Tagged ${taggedGrantIds.length.toLocaleString()} grants (${(taggedGrantIds.length / totalGrantsProcessed * 100).toFixed(2)}%)`);
  console.log(`  Affected ${entityPremsaAmount.size.toLocaleString()} entities\n`);

  // 4. Batch-update grants.is_premsa = true
  console.log("Updating grants...");
  let grantsDone = 0;

  for (let i = 0; i < taggedGrantIds.length; i += 500) {
    const chunk = taggedGrantIds.slice(i, i + 500);
    const promises = chunk.map((id) =>
      supabase.from("grants").update({ is_premsa: true }).eq("id", id)
    );
    await Promise.all(promises);
    grantsDone += chunk.length;

    if (grantsDone % 10_000 === 0) {
      console.log(`  ${grantsDone.toLocaleString()}/${taggedGrantIds.length.toLocaleString()} grants updated...`);
    }
  }
  console.log(`  ${grantsDone.toLocaleString()} grants updated\n`);

  // 5. Batch-update entities with premsa aggregates
  console.log("Updating entities...");
  const entityEntries = Array.from(entityPremsaAmount.keys());
  let entitiesDone = 0;

  for (let i = 0; i < entityEntries.length; i += 500) {
    const chunk = entityEntries.slice(i, i + 500);
    const promises = chunk.map((entityId) => {
      const premsaAmount = entityPremsaAmount.get(entityId) || 0;
      const premsaCount = entityPremsaCount.get(entityId) || 0;
      const totalAmount = entityMap.get(entityId)?.total_amount || 0;
      const premsaPct = totalAmount > 0 ? Math.round((premsaAmount / Number(totalAmount)) * 10000) / 100 : 0;

      return supabase.from("entities").update({
        is_premsa: true,
        premsa_amount: premsaAmount,
        premsa_grant_count: premsaCount,
        premsa_pct: Math.min(premsaPct, 100),
      }).eq("id", entityId);
    });
    await Promise.all(promises);
    entitiesDone += chunk.length;

    if (entitiesDone % 10_000 === 0) {
      console.log(`  ${entitiesDone.toLocaleString()}/${entityEntries.length.toLocaleString()} entities updated...`);
    }
  }
  console.log(`  ${entitiesDone.toLocaleString()} entities updated\n`);

  // 6. Summary
  console.log("=== Top 20 Press-funded entities ===");
  const topEntities = Array.from(entityPremsaAmount.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20);

  for (let i = 0; i < topEntities.length; i++) {
    const [entityId, amount] = topEntities[i];
    const entity = entityMap.get(entityId);
    const pct = entity ? (amount / Number(entity.total_amount) * 100).toFixed(1) : "?";
    console.log(
      `  ${i + 1}. ${entity?.name ?? entityId} — ${amount.toLocaleString("ca-ES", { style: "currency", currency: "EUR" })} (${pct}%)`
    );
  }

  console.log("\n=== Premsa Tagging Complete ===");
}

main().catch(console.error);
