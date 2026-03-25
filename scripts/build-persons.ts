/**
 * Build unified persons table from all person data sources:
 *   Pass 1: entities.decision_makers (~5,687 entities)
 *   Pass 2: executive_compensations (~131 named records)
 *   Pass 3: borme_admin_spans (~36K records, ~31K unique persons)
 *
 * Usage:
 *   npx tsx scripts/build-persons.ts
 *   npx tsx scripts/build-persons.ts --dry-run
 *   npx tsx scripts/build-persons.ts --no-truncate  (append instead of rebuild)
 */

import { createClient } from "@supabase/supabase-js";
import { execSync } from "child_process";
import { config } from "dotenv";
import { normalizeName } from "./lib/normalize";

config({ path: ".env.local" });

/** Sort tokens alphabetically for order-independent matching */
function sortedTokens(nameNorm: string): string {
  return nameNorm.split(" ").filter(Boolean).sort().join(" ");
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

/** Patterns that indicate an institutional name, not a person */
const INSTITUTIONAL_PATTERNS = [
  /^GENERALITAT\b/i, /^AJUNTAMENT\b/i, /^DIPUTACIO\b/i, /^DIPUTACION\b/i,
  /^CONSELL COMARCAL\b/i, /^GOVERN\b/i, /^MINISTERIO\b/i,
  /^UNIVERSITAT\b/i, /^UNIVERSIDAD\b/i, /^DEPARTAMENT\b/i,
  /^FUNDACIO\b/i, /^FUNDACION\b/i, /^ASSOCIACIO\b/i, /^ASOCIACION\b/i,
  /^FEDERACIO\b/i, /^FEDERACION\b/i, /^CONSORCI\b/i, /^CONSORCIO\b/i,
  /^INSTITUT\b/i, /^INSTITUTO\b/i, /^PATRONAT\b/i,
  /^AGENCIA\b/i, /^AGENCIA\b/i, /^EMPRESA\b/i,
  /^CAMBRA\b/i, /^CAMARA\b/i, /^COL LEGI\b/i, /^COLEGIO\b/i,
  /^SERVEI\b/i, /^SERVICIO\b/i, /^MANCOMUNITAT\b/i,
  /^ORGANISME\b/i, /^ENTITAT\b/i, /^COOPERATIVA\b/i,
  /^SOCIETAT\b/i, /^SOCIEDAD\b/i,
  /\bS\.?L\.?[UP]?\b/i, /\bS\.?A\.?\b/i, /\bS\.?C\.?C\.?L\.?\b/i,
  /\bSL$/i, /\bSA$/i, /\bSLU$/i, /\bSLP$/i, /\bSLL$/i, /\bSCCL$/i, /\bSAU$/i,
  /\bSAP$/i, /\bSCP$/i,
  /\bLIMITADA\b/i, /\bANONIMA\b/i, /\bAUDIT/i,
];

function isInstitutionalName(name: string): boolean {
  return INSTITUTIONAL_PATTERNS.some((p) => p.test(name.trim()));
}

/**
 * Parse decision_makers semicolon-separated field into name/role pairs.
 */
function parseDecisionMakers(dm: string): Array<{ name: string; role: string; displayName: string }> {
  if (!dm) return [];
  const results: Array<{ name: string; role: string; displayName: string }> = [];

  for (const entry of dm.split(";")) {
    let text = entry.trim().replace(/^\[PRIMARY\]\s*/, "");
    if (!text) continue;

    // Extract role (before colon)
    let role = "";
    const colonIdx = text.indexOf(":");
    if (colonIdx > 0) {
      role = text.substring(0, colonIdx).trim();
      text = text.substring(colonIdx + 1);
    }

    // Remove email and phone
    text = text.replace(/<[^>]+>/g, "").replace(/\[[^\]]+\]/g, "").trim();
    if (text.length < 3) continue;
    if (isInstitutionalName(text)) continue;

    const normalized = normalizeName(text);
    if (normalized.length < 5) continue;

    results.push({ name: normalized, role, displayName: text });
  }

  return results;
}

// In-memory person accumulator
interface PersonAccum {
  nameNormalized: string;
  nameDisplay: string;
  roles: Map<string, { entityId: string; role: string; source: string; sourceId?: string; isActive: boolean; firstSeen?: string; lastSeen?: string }>;
}

// Key = sorted tokens (order-independent dedup: "ALOY GUARDIA MARC" = "MARC ALOY GUARDIA")
const personsMap = new Map<string, PersonAccum>();

function getOrCreatePerson(nameNormalized: string, nameDisplay: string): PersonAccum {
  const tokens = sortedTokens(nameNormalized);
  let person = personsMap.get(tokens);
  if (!person) {
    person = { nameNormalized, nameDisplay, roles: new Map() };
    personsMap.set(tokens, person);
  }
  // Prefer display names with proper casing (not all-uppercase)
  if (person.nameDisplay === person.nameDisplay.toUpperCase() && nameDisplay !== nameDisplay.toUpperCase()) {
    person.nameDisplay = nameDisplay;
  }
  // Prefer natural-order name (not BORME surname-first)
  if (person.nameNormalized !== nameNormalized && nameNormalized === normalizeName(nameDisplay)) {
    person.nameNormalized = nameNormalized;
  }
  return person;
}

function addRole(
  person: PersonAccum,
  entityId: string,
  role: string,
  source: string,
  opts?: { sourceId?: string; isActive?: boolean; firstSeen?: string; lastSeen?: string }
) {
  const key = `${entityId}|${role || ""}|${source}`;
  if (!person.roles.has(key)) {
    person.roles.set(key, {
      entityId,
      role,
      source,
      sourceId: opts?.sourceId,
      isActive: opts?.isActive ?? true,
      firstSeen: opts?.firstSeen,
      lastSeen: opts?.lastSeen,
    });
  }
}

async function pass1DecisionMakers() {
  console.log("\n--- Pass 1: decision_makers ---");
  let lastId = "00000000-0000-0000-0000-000000000000";
  let entityCount = 0;
  let personEntries = 0;

  while (true) {
    const { data, error } = await supabase
      .from("entities")
      .select("id, decision_makers")
      .not("decision_makers", "is", null)
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Pass 1 load error: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const entity of data) {
      if (!entity.decision_makers) continue;
      entityCount++;
      const parsed = parseDecisionMakers(entity.decision_makers);
      for (const { name, role, displayName } of parsed) {
        const person = getOrCreatePerson(name, displayName);
        addRole(person, entity.id, role, "decision_makers");
        personEntries++;
      }
    }

    lastId = data[data.length - 1].id;
  }

  console.log(`  Processed ${entityCount} entities, ${personEntries} person-entity entries`);
}

async function pass2Compensations() {
  console.log("\n--- Pass 2: executive_compensations ---");
  let lastId = "00000000-0000-0000-0000-000000000000";
  let compCount = 0;

  while (true) {
    const { data, error } = await supabase
      .from("executive_compensations")
      .select("id, entity_id, person_name, position")
      .not("person_name", "is", null)
      .neq("person_name", "")
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (error) throw new Error(`Pass 2 load error: ${error.message}`);
    if (!data || data.length === 0) break;

    for (const comp of data) {
      const normalized = normalizeName(comp.person_name);
      if (normalized.length < 5) continue;
      if (isInstitutionalName(comp.person_name)) continue;

      const person = getOrCreatePerson(normalized, comp.person_name);
      addRole(person, comp.entity_id, comp.position || "", "executive_compensations", {
        sourceId: comp.id,
      });
      compCount++;
    }

    lastId = data[data.length - 1].id;
  }

  console.log(`  Processed ${compCount} compensation records`);
}

async function pass3Borme() {
  console.log("\n--- Pass 3: borme_admin_spans ---");
  let bormeLastId = "00000000-0000-0000-0000-000000000000";
  let spanCount = 0;
  let linkedCount = 0;

  while (true) {
    const { data, error } = await supabase
      .from("borme_admin_spans")
      .select("id, person_name, person_name_display, role, date_start, date_end, borme_companies!inner(matched_entity_id)")
      .not("borme_companies.matched_entity_id", "is", null)
      .order("id", { ascending: true })
      .gt("id", bormeLastId)
      .limit(1000);

    if (error) {
      console.error(`  Pass 3 load error: ${error.message}`);
      break;
    }
    if (!data || data.length === 0) break;
    spanCount += data.length;

    for (const row of data) {
      const entityId = (row as any).borme_companies?.matched_entity_id;
      if (!entityId) continue;

      const normalized = normalizeName(row.person_name);
      if (normalized.length < 5) continue;
      // BORME admin spans can include company names (audit firms etc.)
      if (isInstitutionalName(row.person_name) || isInstitutionalName(normalized)) continue;

      const person = getOrCreatePerson(normalized, row.person_name_display || row.person_name);
      addRole(person, entityId, row.role || "", "borme", {
        sourceId: String(row.id),
        isActive: row.date_end === null,
        firstSeen: row.date_start,
        lastSeen: row.date_end || undefined,
      });
      linkedCount++;
    }

    bormeLastId = data[data.length - 1].id;
  }

  console.log(`  Processed ${spanCount} BORME spans, ${linkedCount} linked to entities`);
}

async function pass4ElectesLocals() {
  console.log("\n--- Pass 4: elected officials (politician_positions) ---");
  const PSQL = "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";
  let electeCount = 0;

  try {
    const raw = execSync(
      `${PSQL} -c "SELECT pp.position, pp.department, pp.entity_id, p.name, p.name_normalized FROM politician_positions pp JOIN politicians p ON pp.politician_id = p.id WHERE pp.source = 'electes_locals' AND pp.entity_id IS NOT NULL"`,
      { encoding: "utf-8", timeout: 60000, maxBuffer: 50 * 1024 * 1024 }
    ).trim();

    if (raw) {
      for (const line of raw.split("\n").filter(Boolean)) {
        const [position, department, entityId, name, nameNorm] = line.split("|");
        if (!entityId || !nameNorm) continue;

        const person = getOrCreatePerson(nameNorm, name || nameNorm);
        addRole(person, entityId, position || "", "electes_locals");
        electeCount++;
      }
    }
  } catch (e: any) {
    console.error(`  Pass 4 error: ${e.message}`);
  }

  console.log(`  Processed ${electeCount} elected official positions`);
}

async function writeToDatabase(isDryRun: boolean) {
  const persons = Array.from(personsMap.values());
  console.log(`\n--- Writing ${persons.length} persons to database ---`);

  if (isDryRun) {
    // Show sample
    const sample = persons.slice(0, 10);
    for (const p of sample) {
      const sources = new Set(Array.from(p.roles.values()).map((r) => r.source));
      console.log(`  ${p.nameNormalized} (${p.nameDisplay}) — ${p.roles.size} roles from [${[...sources].join(", ")}]`);
    }
    console.log(`  ... and ${persons.length - 10} more`);
    return;
  }

  // Insert persons in batches
  console.log("Inserting persons...");
  let personInserted = 0;
  const personIdMap = new Map<string, string>(); // nameNormalized -> uuid

  for (let i = 0; i < persons.length; i += 500) {
    const batch = persons.slice(i, i + 500).map((p) => ({
      name_normalized: p.nameNormalized,
      name_display: p.nameDisplay,
    }));

    const { data, error } = await supabase
      .from("persons")
      .upsert(batch, { onConflict: "name_normalized" })
      .select("id, name_normalized");

    if (error) {
      console.error(`  Persons batch ${i} error: ${error.message}`);
      continue;
    }

    for (const row of data ?? []) {
      personIdMap.set(row.name_normalized, row.id);
    }
    personInserted += batch.length;

    if ((i + 500) % 5000 === 0) {
      console.log(`  ${personInserted}/${persons.length} persons upserted...`);
    }
  }
  console.log(`  Upserted ${personInserted} persons`);

  // Collect all roles
  const allRoles: Array<{
    person_id: string;
    entity_id: string;
    role: string | null;
    source: string;
    source_id: string | null;
    is_active: boolean;
    first_seen: string | null;
    last_seen: string | null;
  }> = [];

  for (const person of persons) {
    const personId = personIdMap.get(person.nameNormalized);
    if (!personId) continue;

    for (const r of person.roles.values()) {
      allRoles.push({
        person_id: personId,
        entity_id: r.entityId,
        role: r.role || null,
        source: r.source,
        source_id: r.sourceId || null,
        is_active: r.isActive,
        first_seen: r.firstSeen || null,
        last_seen: r.lastSeen || null,
      });
    }
  }

  console.log(`Inserting ${allRoles.length} person-entity roles...`);
  let rolesInserted = 0;

  for (let i = 0; i < allRoles.length; i += 500) {
    const batch = allRoles.slice(i, i + 500);
    const { error } = await supabase
      .from("person_entity_roles")
      .upsert(batch, { onConflict: "person_id,entity_id,role,source" });

    if (error) {
      console.error(`  Roles batch ${i} error: ${error.message}`);
      continue;
    }
    rolesInserted += batch.length;

    if ((i + 500) % 5000 === 0) {
      console.log(`  ${rolesInserted}/${allRoles.length} roles upserted...`);
    }
  }
  console.log(`  Upserted ${rolesInserted} person-entity roles`);
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run");
  const noTruncate = process.argv.includes("--no-truncate");

  console.log("=== Build Persons Table ===");
  if (isDryRun) console.log("DRY RUN — no writes");

  if (!noTruncate && !isDryRun) {
    console.log("Clearing existing person_entity_roles and persons...");
    // Delete roles first (FK constraint), then persons
    const { error: delRoles } = await supabase
      .from("person_entity_roles")
      .delete()
      .gte("created_at", "2000-01-01");
    if (delRoles) console.error("  Delete roles error:", delRoles.message);

    const { error: delPersons } = await supabase
      .from("persons")
      .delete()
      .gte("created_at", "2000-01-01");
    if (delPersons) console.error("  Delete persons error:", delPersons.message);
  }

  // Accumulate from all sources
  await pass1DecisionMakers();
  await pass2Compensations();
  await pass3Borme();
  await pass4ElectesLocals();

  // Summary
  const uniquePersons = personsMap.size;
  const totalRoles = Array.from(personsMap.values()).reduce((sum, p) => sum + p.roles.size, 0);
  const sourceCounts = new Map<string, number>();
  for (const person of personsMap.values()) {
    for (const r of person.roles.values()) {
      sourceCounts.set(r.source, (sourceCounts.get(r.source) || 0) + 1);
    }
  }

  console.log(`\n--- Summary ---`);
  console.log(`  Unique persons: ${uniquePersons}`);
  console.log(`  Total person-entity roles: ${totalRoles}`);
  for (const [source, count] of sourceCounts) {
    console.log(`    ${source}: ${count}`);
  }

  // Multi-source persons (appear in 2+ sources)
  let multiSource = 0;
  for (const person of personsMap.values()) {
    const sources = new Set(Array.from(person.roles.values()).map((r) => r.source));
    if (sources.size >= 2) multiSource++;
  }
  console.log(`  Multi-source persons: ${multiSource}`);

  await writeToDatabase(isDryRun);

  if (!isDryRun) {
    // Update name_tokens_sorted for dedup index
    console.log("\n--- Updating sorted tokens + linking politicians ---");
    const PSQL = "docker exec supabase_db_Menjometre psql -U postgres -t";
    try {
      execSync(`${PSQL} -c "UPDATE persons SET name_tokens_sorted = (SELECT string_agg(token, ' ' ORDER BY token) FROM unnest(string_to_array(name_normalized, ' ')) AS token) WHERE name_tokens_sorted IS NULL"`, { encoding: "utf-8", timeout: 60000 });
      console.log("  Updated name_tokens_sorted");

      // Link politicians → persons by sorted token match
      const linked = execSync(`${PSQL} -c "UPDATE politicians pol SET person_id = p.id FROM persons p WHERE (SELECT string_agg(token, ' ' ORDER BY token) FROM unnest(string_to_array(pol.name_normalized, ' ')) AS token) = p.name_tokens_sorted AND pol.person_id IS NULL"`, { encoding: "utf-8", timeout: 60000 }).trim();
      console.log(`  Linked politicians: ${linked}`);
    } catch (e: any) {
      console.error("  Linkage error:", e.message);
    }
  }

  console.log("\nDone.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
