/**
 * Menjometre Network Computation Script
 *
 * Precomputes entity_connections by analyzing:
 * 1. Shared decision makers (same person name across entities)
 * 2. Shared email domains (non-generic domains)
 * 3. Supernode clusters (shared departments/purposes)
 *
 * Usage:
 *   npx tsx scripts/compute-network.ts
 *   npx tsx scripts/compute-network.ts --dry-run
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { normalizeName } from "./lib/normalize";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const GENERIC_DOMAINS = new Set([
  "gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "yahoo.es",
  "live.com", "msn.com", "icloud.com", "me.com", "mac.com",
  "protonmail.com", "proton.me", "aol.com", "mail.com",
  "telefonica.net", "terra.es", "orange.es", "vodafone.es",
]);

interface EntityEnrichment {
  id: string;
  slug: string;
  decision_makers: string | null;
  email: string | null;
  is_supernode: string | null;
}

interface Connection {
  entity_id: string;
  related_entity_id: string;
  connection_type: string;
  detail: string;
  strength: number;
}

function extractDomain(email: string): string | null {
  const match = email.match(/@([a-zA-Z0-9.-]+)/);
  return match ? match[1].toLowerCase() : null;
}

/** Patterns that indicate an institutional name, not a person */
const INSTITUTIONAL_PATTERNS = [
  /^GENERALITAT\b/i, /^AJUNTAMENT\b/i, /^DIPUTACIO\b/i, /^DIPUTACIÓN\b/i,
  /^CONSELL COMARCAL\b/i, /^GOVERN\b/i, /^MINISTERIO\b/i,
  /^UNIVERSITAT\b/i, /^UNIVERSIDAD\b/i, /^DEPARTAMENT\b/i,
  /^FUNDACIO\b/i, /^FUNDACIÓN\b/i, /^ASSOCIACIO\b/i, /^ASOCIACIÓN\b/i,
  /^FEDERACIO\b/i, /^FEDERACIÓN\b/i, /^CONSORCI\b/i, /^CONSORCIO\b/i,
  /^INSTITUT\b/i, /^INSTITUTO\b/i, /^PATRONAT\b/i,
  /^AGENCIA\b/i, /^AGÈNCIA\b/i, /^EMPRESA\b/i,
  /^CAMBRA\b/i, /^CÁMARA\b/i, /^COL·LEGI\b/i, /^COLEGIO\b/i,
  /^SERVEI\b/i, /^SERVICIO\b/i, /^MANCOMUNITAT\b/i,
  /^ORGANISME\b/i, /^ENTITAT\b/i, /^COOPERATIVA\b/i,
  /^SOCIETAT\b/i, /^SOCIEDAD\b/i,
  /\bS\.?L\.?\b/i, /\bS\.?A\.?\b/i, /\bS\.?C\.?C\.?L\.?\b/i,
];

function isInstitutionalName(name: string): boolean {
  const trimmed = name.trim();
  return INSTITUTIONAL_PATTERNS.some((p) => p.test(trimmed));
}

function parseNames(decisionMakers: string): string[] {
  if (!decisionMakers) return [];
  return decisionMakers.split(";").map((entry) => {
    let text = entry.trim().replace(/^\[PRIMARY\]\s*/, "");
    const colonIdx = text.indexOf(":");
    if (colonIdx > 0) text = text.substring(colonIdx + 1);
    // Remove email and phone
    text = text.replace(/<[^>]+>/g, "").replace(/\[[^\]]+\]/g, "").trim();
    return text;
  }).filter((n) => n.length > 2 && !isInstitutionalName(n));
}

async function loadEnrichedEntities(): Promise<EntityEnrichment[]> {
  const all: EntityEnrichment[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, slug, decision_makers, email, is_supernode")
      .or("decision_makers.not.is.null,email.not.is.null,is_supernode.not.is.null")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Load error: ${error.message}`);
    if (!data || data.length === 0) break;
    all.push(...data);
    lastId = data[data.length - 1].id;
  }

  return all;
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  console.log("=== Menjometre Network Computation ===");
  if (isDryRun) console.log("DRY RUN — no writes");

  // Load enriched entities
  const entities = await loadEnrichedEntities();
  console.log(`Loaded ${entities.length} enriched entities`);

  const connections: Connection[] = [];

  // --- Pass 1: Shared decision makers ---
  console.log("\nPass 1: Shared decision makers...");
  const nameToEntities = new Map<string, { id: string; slug: string }[]>();

  for (const entity of entities) {
    if (!entity.decision_makers) continue;
    const names = parseNames(entity.decision_makers);
    for (const name of names) {
      const normalized = normalizeName(name);
      if (normalized.length < 5) continue;
      const list = nameToEntities.get(normalized) || [];
      list.push({ id: entity.id, slug: entity.slug });
      nameToEntities.set(normalized, list);
    }
  }

  let sharedPersonCount = 0;
  for (const [name, entityList] of nameToEntities) {
    // Skip if only 1 entity or too many (likely a common name)
    if (entityList.length < 2 || entityList.length > 10) continue;
    // Create bidirectional connections
    for (let i = 0; i < entityList.length; i++) {
      for (let j = i + 1; j < entityList.length; j++) {
        connections.push({
          entity_id: entityList[i].id,
          related_entity_id: entityList[j].id,
          connection_type: "shared_person",
          detail: name,
          strength: entityList.length,
        });
        connections.push({
          entity_id: entityList[j].id,
          related_entity_id: entityList[i].id,
          connection_type: "shared_person",
          detail: name,
          strength: entityList.length,
        });
        sharedPersonCount++;
      }
    }
  }
  console.log(`  Found ${sharedPersonCount} shared person pairs`);

  // --- Pass 2: Shared email domains ---
  console.log("\nPass 2: Shared email domains...");
  const domainToEntities = new Map<string, { id: string; slug: string }[]>();

  for (const entity of entities) {
    if (!entity.email) continue;
    const domain = extractDomain(entity.email);
    if (!domain || GENERIC_DOMAINS.has(domain)) continue;
    const list = domainToEntities.get(domain) || [];
    list.push({ id: entity.id, slug: entity.slug });
    domainToEntities.set(domain, list);
  }

  let sharedDomainCount = 0;
  for (const [domain, entityList] of domainToEntities) {
    if (entityList.length < 2 || entityList.length > 50) continue;
    for (let i = 0; i < entityList.length; i++) {
      for (let j = i + 1; j < entityList.length; j++) {
        connections.push({
          entity_id: entityList[i].id,
          related_entity_id: entityList[j].id,
          connection_type: "shared_domain",
          detail: domain,
          strength: entityList.length,
        });
        connections.push({
          entity_id: entityList[j].id,
          related_entity_id: entityList[i].id,
          connection_type: "shared_domain",
          detail: domain,
          strength: entityList.length,
        });
        sharedDomainCount++;
      }
    }
  }
  console.log(`  Found ${sharedDomainCount} shared domain pairs`);

  // --- Pass 3: Supernode clusters ---
  console.log("\nPass 3: Supernode clusters...");
  const supernodes = entities.filter(
    (e) => e.is_supernode === "yes" || e.is_supernode === "likely"
  );
  console.log(`  ${supernodes.length} supernodes found`);

  if (supernodes.length >= 2 && supernodes.length <= 200) {
    // Load top departments for each supernode
    const supernodeDepts = new Map<string, Set<string>>();

    for (const sn of supernodes) {
      const { data } = await supabase
        .from("grants")
        .select("department")
        .eq("entity_id", sn.id)
        .or("superseded.is.null,superseded.eq.false")
        .limit(500);

      const depts = new Set((data ?? []).map((g: { department: string }) => g.department));
      supernodeDepts.set(sn.id, depts);
    }

    let clusterCount = 0;
    for (let i = 0; i < supernodes.length; i++) {
      for (let j = i + 1; j < supernodes.length; j++) {
        const deptsA = supernodeDepts.get(supernodes[i].id)!;
        const deptsB = supernodeDepts.get(supernodes[j].id)!;
        const shared = [...deptsA].filter((d) => deptsB.has(d));

        if (shared.length > 0) {
          const detail = `${shared.length} departaments compartits`;
          connections.push({
            entity_id: supernodes[i].id,
            related_entity_id: supernodes[j].id,
            connection_type: "supernode_cluster",
            detail,
            strength: shared.length,
          });
          connections.push({
            entity_id: supernodes[j].id,
            related_entity_id: supernodes[i].id,
            connection_type: "supernode_cluster",
            detail,
            strength: shared.length,
          });
          clusterCount++;
        }
      }
    }
    console.log(`  Found ${clusterCount} supernode cluster pairs`);
  }

  // --- Pass 4: BORME shared administrators ---
  console.log("\nPass 4: BORME shared administrators...");
  const bormeNameToEntities = new Map<string, { id: string; slug: string }[]>();

  // Load all BORME admin spans joined with matched entities
  let bormeLastId = 0;
  let bormeTotal = 0;
  while (true) {
    const { data, error } = await supabase
      .from("borme_admin_spans")
      .select("id, person_name, company_nif, borme_companies!inner(matched_entity_id, matched_entity_slug)")
      .not("borme_companies.matched_entity_id", "is", null)
      .order("id", { ascending: true })
      .gt("id", bormeLastId)
      .limit(1000);

    if (error) {
      console.error(`  BORME load error: ${error.message}`);
      break;
    }
    if (!data || data.length === 0) break;
    bormeTotal += data.length;

    for (const row of data) {
      const entityId = (row as any).borme_companies?.matched_entity_id;
      const entitySlug = (row as any).borme_companies?.matched_entity_slug;
      if (!entityId) continue;

      const normalized = normalizeName(row.person_name);
      if (normalized.length < 5) continue;

      const list = bormeNameToEntities.get(normalized) || [];
      // Avoid duplicate entity entries for the same person
      if (!list.some(e => e.id === entityId)) {
        list.push({ id: entityId, slug: entitySlug });
        bormeNameToEntities.set(normalized, list);
      }
    }

    bormeLastId = data[data.length - 1].id;
  }
  console.log(`  Loaded ${bormeTotal} BORME admin spans`);

  let bormeSharedCount = 0;
  for (const [name, entityList] of bormeNameToEntities) {
    if (entityList.length < 2 || entityList.length > 20) continue;
    for (let i = 0; i < entityList.length; i++) {
      for (let j = i + 1; j < entityList.length; j++) {
        connections.push({
          entity_id: entityList[i].id,
          related_entity_id: entityList[j].id,
          connection_type: "borme_shared_admin",
          detail: name,
          strength: entityList.length + 5, // Higher base strength than enriched data
        });
        connections.push({
          entity_id: entityList[j].id,
          related_entity_id: entityList[i].id,
          connection_type: "borme_shared_admin",
          detail: name,
          strength: entityList.length + 5,
        });
        bormeSharedCount++;
      }
    }
  }
  console.log(`  Found ${bormeSharedCount} BORME shared admin pairs`);

  // Deduplicate connections (same entity pair + type + detail)
  const seen = new Set<string>();
  const deduped: Connection[] = [];
  for (const c of connections) {
    const key = `${c.entity_id}|${c.related_entity_id}|${c.connection_type}|${c.detail}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(c);
    }
  }
  connections.length = 0;
  connections.push(...deduped);

  console.log(`\nTotal connections to write: ${connections.length} (after dedup)`);

  if (isDryRun) {
    console.log("DRY RUN — skipping writes");
    // Show sample
    for (const c of connections.slice(0, 10)) {
      console.log(`  ${c.connection_type}: ${c.entity_id} <-> ${c.related_entity_id} (${c.detail})`);
    }
    return;
  }

  // Clear existing connections
  console.log("Clearing existing connections...");
  const { error: deleteError } = await supabase
    .from("entity_connections")
    .delete()
    .gte("created_at", "2000-01-01");
  if (deleteError) {
    console.error("Delete error:", deleteError.message);
  }

  // Insert in batches
  console.log("Inserting connections...");
  let inserted = 0;
  for (let i = 0; i < connections.length; i += 500) {
    const batch = connections.slice(i, i + 500);
    const { error } = await supabase
      .from("entity_connections")
      .upsert(batch, { onConflict: "entity_id,related_entity_id,connection_type,detail" });

    if (error) {
      console.error(`  Batch ${i} error: ${error.message}`);
    } else {
      inserted += batch.length;
    }
  }

  // --- Pass 5: Mark institutional connections ---
  // Match by sorted tokens to handle BORME surname-first order
  // (e.g. "ALOY GUARDIA MARC" matches politician "MARC ALOY GUARDIA")
  console.log("\nPass 5: Marking institutional connections...");
  try {
    const { execSync: exec5 } = await import("child_process");
    const result = exec5(
      `docker exec supabase_db_Menjometre psql -U postgres -t -c "
        UPDATE entity_connections ec
        SET is_institutional = TRUE
        WHERE ec.connection_type IN ('shared_person', 'borme_shared_admin')
        AND EXISTS (
          SELECT 1 FROM politicians p
          WHERE array(SELECT unnest(string_to_array(p.name_normalized, ' ')) ORDER BY 1)
              = array(SELECT unnest(string_to_array(ec.detail, ' ')) ORDER BY 1)
        );
      "`
    ).toString().trim();
    const m = result.match(/UPDATE\s+(\d+)/);
    console.log(`  Marked ${m ? m[1] : result} connections as institutional`);
  } catch (err) {
    console.error("  Failed to mark institutional:", (err as Error).message);
  }

  console.log(`\nDone. Inserted ${inserted} connections.`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
