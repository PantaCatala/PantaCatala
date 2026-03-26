/**
 * Enrich executive_compensations with person names via SerperAPI + GPT-4o.
 *
 * For each entity with unnamed positions:
 *   1. Search web for "{entity_name} {position}" via SerperAPI
 *   2. Ask GPT-4o to identify the person from search snippets
 *   3. Only accept high-confidence matches
 *   4. Update executive_compensations + decision_makers
 *
 * Env vars needed:
 *   SERPER_API_KEY — SerperAPI key
 *   OPENAI_API_KEY — OpenAI API key
 *
 * Usage:
 *   npx tsx scripts/enrich-compensation-names.ts --dry-run
 *   npx tsx scripts/enrich-compensation-names.ts --limit=10
 *   npx tsx scripts/enrich-compensation-names.ts
 */

import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

config({ path: ".env.local" });

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const DRY_RUN = process.argv.includes("--dry-run");
const LIMIT = (() => {
  const arg = process.argv.find((a) => a.startsWith("--limit="));
  return arg ? parseInt(arg.split("=")[1], 10) : 0;
})();

const SERPER_API_KEY = process.env.SERPER_API_KEY;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const SNAPSHOT_DATE = "2026-03-16";

const RATE_LIMIT_MS = 500; // 500ms between Serper calls

interface CompensationRow {
  id: string;
  entity_id: string;
  entity_name: string;
  position: string;
}

interface SerperResult {
  title: string;
  snippet: string;
  link: string;
}

interface GptMatch {
  person_name: string;
  confidence: "high" | "medium" | "low";
  source_url: string;
}

function escapeSql(val: string | null | undefined): string {
  if (val == null) return "NULL";
  const escaped = val.replace(/\\/g, "\\\\").replace(/'/g, "''");
  return `'${escaped}'`;
}

function isValidPersonName(name: string): boolean {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return false;
  if (name === name.toUpperCase() && name.length > 5) return false;
  // Reject if it looks like a company name
  if (/\b(S\.?L\.?|S\.?A\.?|S\.?C\.?C\.?L|SLL|COOP)\b/i.test(name))
    return false;
  return true;
}

async function searchSerper(
  entityName: string,
  position: string
): Promise<SerperResult[]> {
  if (!SERPER_API_KEY) throw new Error("SERPER_API_KEY not set");

  const query = `"${entityName}" "${position}"`;
  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: {
      "X-API-KEY": SERPER_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      q: query,
      gl: "es",
      hl: "ca",
      num: 5,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Serper error ${res.status}: ${text}`);
  }

  const data = await res.json();
  return (data.organic || []).slice(0, 5).map((r: any) => ({
    title: r.title || "",
    snippet: r.snippet || "",
    link: r.link || "",
  }));
}

async function matchWithGpt(
  entityName: string,
  position: string,
  searchResults: SerperResult[]
): Promise<GptMatch | null> {
  if (!OPENAI_API_KEY) throw new Error("OPENAI_API_KEY not set");

  const snippets = searchResults
    .map(
      (r, i) =>
        `[${i + 1}] ${r.title}\n${r.snippet}\nURL: ${r.link}`
    )
    .join("\n\n");

  const prompt = `Given this Catalan entity "${entityName}" and the position "${position}", identify who holds this position based on these web search results:

${snippets}

Return a JSON object with:
- person_name: full name of the person (in proper case)
- confidence: "high" if clearly identified, "medium" if likely, "low" if uncertain
- source_url: the URL that best supports this identification

Only return a person if you can identify them with reasonable confidence. If no person can be identified, return {"person_name": null, "confidence": "low", "source_url": ""}.

Return ONLY the JSON object, no markdown or explanation.`;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o",
      messages: [
        {
          role: "system",
          content:
            "You identify people holding positions at Catalan organizations. Respond only with valid JSON.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.1,
      max_tokens: 200,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`OpenAI error ${res.status}: ${text}`);
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) return null;

  try {
    // Strip markdown code fences if present
    const cleaned = content.replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "");
    const parsed = JSON.parse(cleaned) as GptMatch;
    if (!parsed.person_name || parsed.confidence !== "high") return null;
    if (!isValidPersonName(parsed.person_name)) return null;
    return parsed;
  } catch {
    console.warn(`  Failed to parse GPT response: ${content.slice(0, 100)}`);
    return null;
  }
}

async function main() {
  console.log("=== Compensation Name Resolution (SerperAPI + GPT-4o) ===\n");
  if (DRY_RUN) console.log("[DRY RUN — no DB writes]\n");

  if (!DRY_RUN && (!SERPER_API_KEY || !OPENAI_API_KEY)) {
    console.error(
      "Error: SERPER_API_KEY and OPENAI_API_KEY must be set in .env.local"
    );
    process.exit(1);
  }

  // Step 1: Load unnamed compensations grouped by entity
  console.log("Step 1: Loading unnamed compensations...");
  const comps: CompensationRow[] = [];
  let lastId = "00000000-0000-0000-0000-000000000000";

  while (true) {
    const { data } = await supabase
      .from("executive_compensations")
      .select("id, entity_id, position")
      .is("person_name", null)
      .order("id", { ascending: true })
      .gt("id", lastId)
      .limit(1000);

    if (!data || data.length === 0) break;
    for (const d of data) {
      comps.push({
        id: d.id,
        entity_id: d.entity_id,
        entity_name: "", // filled below
        position: d.position,
      });
    }
    lastId = data[data.length - 1].id;
  }

  // Load entity names
  const entityIds = [...new Set(comps.map((c) => c.entity_id))];
  const entityNames = new Map<string, string>();

  for (let i = 0; i < entityIds.length; i += 50) {
    const batch = entityIds.slice(i, i + 50);
    const { data } = await supabase
      .from("entities")
      .select("id, name")
      .in("id", batch);
    if (data) {
      for (const e of data) entityNames.set(e.id, e.name);
    }
  }

  for (const c of comps) {
    c.entity_name = entityNames.get(c.entity_id) || "Unknown";
  }

  // Group by entity
  const byEntity = new Map<string, CompensationRow[]>();
  for (const c of comps) {
    const list = byEntity.get(c.entity_id) || [];
    list.push(c);
    byEntity.set(c.entity_id, list);
  }

  console.log(
    `  ${comps.length} unnamed positions across ${byEntity.size} entities\n`
  );

  // Step 2: Process each entity
  console.log("Step 2: Resolving names...");
  let entitiesProcessed = 0;
  let namesResolved = 0;
  let searchErrors = 0;
  const sqlStatements: string[] = [];
  const decisionMakerUpdates = new Map<
    string,
    { names: string[]; entityName: string }
  >();

  const entityList = [...byEntity.entries()];
  const processLimit = LIMIT > 0 ? Math.min(LIMIT, entityList.length) : entityList.length;

  for (let ei = 0; ei < processLimit; ei++) {
    const [entityId, positions] = entityList[ei];
    const entityName = positions[0].entity_name;
    entitiesProcessed++;

    console.log(
      `  [${entitiesProcessed}/${processLimit}] ${entityName} (${positions.length} positions)`
    );

    const resolvedNames: string[] = [];

    for (const pos of positions) {
      try {
        // Search
        const results = await searchSerper(entityName, pos.position);
        await new Promise((r) => setTimeout(r, RATE_LIMIT_MS));

        if (results.length === 0) {
          console.log(`    ${pos.position}: no search results`);
          continue;
        }

        // Match
        const match = await matchWithGpt(entityName, pos.position, results);
        if (!match) {
          console.log(`    ${pos.position}: no high-confidence match`);
          continue;
        }

        console.log(`    ${pos.position} → ${match.person_name}`);
        namesResolved++;
        resolvedNames.push(match.person_name);

        sqlStatements.push(
          `UPDATE executive_compensations SET person_name = ${escapeSql(match.person_name)}, person_name_source = 'serper_llm', person_name_confidence = 'high', person_name_snapshot_date = '${SNAPSHOT_DATE}' WHERE id = '${pos.id}';`
        );
      } catch (err: any) {
        searchErrors++;
        console.warn(
          `    ${pos.position}: error — ${err.message?.slice(0, 80)}`
        );
        // Continue with next position
      }
    }

    if (resolvedNames.length > 0) {
      decisionMakerUpdates.set(entityId, {
        names: resolvedNames,
        entityName,
      });
    }
  }

  console.log(`\n  Entities processed: ${entitiesProcessed}`);
  console.log(`  Names resolved: ${namesResolved}`);
  console.log(`  Search errors: ${searchErrors}`);

  if (DRY_RUN) {
    console.log(
      `\n[DRY RUN] Would write ${sqlStatements.length} compensation updates`
    );
    console.log(
      `[DRY RUN] Would update ${decisionMakerUpdates.size} entities' decision_makers`
    );
    if (sqlStatements.length > 0) {
      console.log("\nSample SQL:");
      console.log(sqlStatements[0]);
    }
    return;
  }

  if (sqlStatements.length === 0) {
    console.log("\nNo names resolved — nothing to write.");
    return;
  }

  // Step 3: Write compensation updates
  console.log("\nStep 3: Writing compensation updates...");
  const SQL_BATCH = 500;
  let written = 0;

  for (let i = 0; i < sqlStatements.length; i += SQL_BATCH) {
    const batch = sqlStatements.slice(i, i + SQL_BATCH);
    const sql = batch.join("\n");
    const tmpFile = path.join("/tmp", `comp_names_${i}.sql`);
    fs.writeFileSync(tmpFile, sql);

    try {
      execSync(
        `cat ${tmpFile} | docker exec -i supabase_db_Menjometre psql -U postgres -d postgres`,
        { stdio: "pipe", timeout: 60_000 }
      );
      written += batch.length;
    } catch (err: any) {
      console.error(
        `  SQL batch error at offset ${i}:`,
        err.stderr?.toString().trim().slice(0, 200)
      );
    } finally {
      fs.unlinkSync(tmpFile);
    }
  }

  console.log(`  Written ${written} compensation updates`);

  // Step 4: Update decision_makers for entities that had no prior data
  console.log("\nStep 4: Updating decision_makers...");
  const dmStatements: string[] = [];

  for (const [entityId, { names }] of decisionMakerUpdates) {
    // Check if entity already has decision_makers
    const { data } = await supabase
      .from("entities")
      .select("decision_makers")
      .eq("id", entityId)
      .single();

    if (data?.decision_makers) continue; // Don't overwrite existing

    const namesJson = JSON.stringify(names);
    dmStatements.push(
      `UPDATE entities SET decision_makers = ${escapeSql(namesJson)}, decision_makers_source = 'serper_llm', decision_makers_updated_at = NOW() WHERE id = '${entityId}';`
    );
  }

  if (dmStatements.length > 0) {
    const tmpFile = path.join("/tmp", "dm_updates.sql");
    fs.writeFileSync(tmpFile, dmStatements.join("\n"));
    try {
      execSync(
        `cat ${tmpFile} | docker exec -i supabase_db_Menjometre psql -U postgres -d postgres`,
        { stdio: "pipe", timeout: 60_000 }
      );
      console.log(`  Updated ${dmStatements.length} entities' decision_makers`);
    } catch (err: any) {
      console.error(
        "  decision_makers update error:",
        err.stderr?.toString().trim().slice(0, 200)
      );
    } finally {
      fs.unlinkSync(tmpFile);
    }
  } else {
    console.log("  No new decision_makers to update");
  }

  console.log("\n=== Compensation Name Resolution Complete ===");
}

main().catch(console.error);
