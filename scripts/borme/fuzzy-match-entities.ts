/**
 * BORME Fuzzy Match: Match unmatched entities to BORME companies
 *
 * Three phases:
 *   Phase 1: Improved slug normalization (strip legal forms, expand abbreviations)
 *   Phase 2: Trigram similarity matching (>80% overlap)
 *   Phase 3: GPT-4o-mini batch verification for ambiguous pairs
 *
 * Usage: npx tsx scripts/borme/fuzzy-match-entities.ts [--dry-run] [--skip-llm] [--min-amount=N]
 */

import { execSync } from "child_process";
import { readFileSync, writeFileSync, unlinkSync, readdirSync } from "fs";
import { join, resolve } from "path";
import { tmpdir } from "os";

// ============================================================
// Constants
// ============================================================

const DB_CONTAINER = "supabase_db_Menjometre";
const DATA_DIR = resolve(__dirname, "../../data/borme");
const SQL_BATCH = 5000;

// Legal form suffixes to strip for matching (ordered longest first)
const LEGAL_SUFFIXES = [
  // Full expansions
  "SOCIEDAD LIMITADA UNIPERSONAL",
  "SOCIEDAD LIMITADA LABORAL",
  "SOCIEDAD LIMITADA",
  "SOCIEDAD ANONIMA UNIPERSONAL",
  "SOCIEDAD ANONIMA",
  "SOCIETAT LIMITADA UNIPERSONAL",
  "SOCIETAT LIMITADA",
  "SOCIETAT ANONIMA UNIPERSONAL",
  "SOCIETAT ANONIMA",
  "SOCIEDAD COOPERATIVA CATALANA LIMITADA",
  "SOCIEDAD COOPERATIVA",
  "SOCIEDAD CIVIL PARTICULAR",
  "SOCIEDAD CIVIL PROFESIONAL",
  "SOCIEDAD CIVIL",
  "SOCIEDAD COMANDITARIA",
  "AGRUPACION DE INTERES ECONOMICO",
  "UNION TEMPORAL DE EMPRESAS",
  // Abbreviated forms (with and without dots/spaces)
  "S\\.?\\s*L\\.?\\s*U\\.?",
  "S\\.?\\s*L\\.?\\s*L\\.?",
  "S\\.?\\s*A\\.?\\s*U\\.?",
  "S\\.?\\s*C\\.?\\s*C\\.?\\s*L\\.?",
  "S\\.?\\s*C\\.?\\s*P\\.?",
  "S\\.?\\s*C\\.?\\s*O\\.?\\s*O\\.?\\s*P\\.?",
  "S\\.?\\s*C\\.?\\s*O\\.?\\s*M\\.?",
  "S\\.?\\s*L\\.?",
  "S\\.?\\s*A\\.?",
  "S\\.?\\s*C\\.?",
  "A\\.?\\s*I\\.?\\s*E\\.?",
  "U\\.?\\s*T\\.?\\s*E\\.?",
  "SLU", "SLL", "SAU", "SCCL", "SCP", "SCOOP", "SCOM",
  "SL", "SA", "SC", "AIE", "UTE",
];

// Common abbreviations to expand
const ABBREVIATIONS: [RegExp, string][] = [
  [/\bCONS\.\s*/g, "CONSORCI "],
  [/\bCONSTR\.\s*/g, "CONSTRUCCIO "],
  [/\bSERV\.\s*/g, "SERVEIS "],
  [/\bMEDIOAMB\.\s*/g, "MEDIOAMBIENTALES "],
  [/\bINFRAESTR\.\s*/g, "INFRAESTRUCTURAS "],
  [/\bUNIV\.\s*/g, "UNIVERSITAT "],
  [/\bFUND\.\s*/g, "FUNDACIO "],
  [/\bASSOC\.\s*/g, "ASSOCIACIO "],
  [/\bINST\.\s*/g, "INSTITUT "],
  [/\bHOSP\.\s*/g, "HOSPITAL "],
  [/\bINTERNAC\.\s*/g, "INTERNACIONAL "],
  [/\bPROV\.\s*/g, "PROVINCIAL "],
  [/\bMUN\.\s*/g, "MUNICIPAL "],
  [/\bGEN\.\s*/g, "GENERAL "],
  [/\bTECN\.\s*/g, "TECNOLOGIES "],
  [/\bCOM\.\s*/g, "COMERCIAL "],
  [/\bIND\.\s*/g, "INDUSTRIAL "],
  [/\bPROF\.\s*/g, "PROFESSIONAL "],
  [/\bENG\.\s*/g, "ENGINYERIA "],
  [/\bARQ\.\s*/g, "ARQUITECTURA "],
  [/\bADM\.\s*/g, "ADMINISTRACIO "],
  [/\bEQUIP\.\s*/g, "EQUIPAMENT "],
  [/\bEX\.\s*/g, "EXPLOTACIO "],
  [/\bLAB\.\s*/g, "LABORATORI "],
];

// ============================================================
// Helpers
// ============================================================

function slugify(name: string): string {
  return name
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Strip legal form suffixes and normalize for fuzzy comparison */
function normalizeForMatch(name: string): string {
  let s = name.toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // Remove punctuation that isn't part of abbreviations
  s = s.replace(/[,;()""«»]/g, " ");

  // Strip legal suffixes from the end (try longest first)
  for (const suffix of LEGAL_SUFFIXES) {
    const re = new RegExp(`[\\s,.-]*(${suffix})\\s*$`, "i");
    const stripped = s.replace(re, "");
    if (stripped !== s && stripped.trim().length > 2) {
      s = stripped;
      break;
    }
  }

  // Normalize whitespace and non-alphanumeric
  s = s.replace(/[^A-Z0-9]+/g, " ").trim();
  return s;
}

/** Generate character trigrams for a string */
function trigrams(s: string): Set<string> {
  const result = new Set<string>();
  const padded = `  ${s} `;
  for (let i = 0; i < padded.length - 2; i++) {
    result.add(padded.substring(i, i + 3));
  }
  return result;
}

/** Trigram similarity (Jaccard index) */
function trigramSimilarity(a: string, b: string): number {
  const ta = trigrams(a);
  const tb = trigrams(b);
  let intersection = 0;
  for (const t of ta) {
    if (tb.has(t)) intersection++;
  }
  const union = ta.size + tb.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/** Escape SQL string */
function esc(val: string | null | undefined): string {
  if (val === null || val === undefined) return "NULL";
  return "'" + val.replace(/'/g, "''").replace(/\\/g, "\\\\") + "'";
}

/** Run SQL via docker exec psql */
function runSQL(sql: string): string {
  try {
    const result = execSync(
      `docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { input: sql, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE")) {
      console.error(`  SQL error: ${stderr.substring(0, 200)}`);
    }
    return e.stdout?.toString().trim() || "";
  }
}

/** Run SQL from temp file */
function runSQLFile(sql: string): string {
  const tmpFile = join(tmpdir(), `menjometre_fuzzy_${Date.now()}.sql`);
  try {
    writeFileSync(tmpFile, sql);
    const result = execSync(
      `cat "${tmpFile}" | docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`,
      { stdio: ["pipe", "pipe", "pipe"], maxBuffer: 50 * 1024 * 1024 }
    );
    return result.toString().trim();
  } catch (e: any) {
    const stderr = e.stderr?.toString().trim() || "";
    if (stderr && !stderr.includes("NOTICE") && !stderr.includes("duplicate key")) {
      console.error(`  SQL file error: ${stderr.substring(0, 300)}`);
    }
    return e.stdout?.toString().trim() || "";
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}

// ============================================================
// Data loading
// ============================================================

interface BormeCompany {
  name: string;
  slug: string;
  normalizedName: string;
}

function loadBormeCompanies(): Map<string, BormeCompany> {
  console.log("Loading BORME companies from JSON files...");
  const companies = new Map<string, BormeCompany>();

  const files = readdirSync(DATA_DIR).filter(f => f.endsWith(".json")).sort();
  for (const file of files) {
    const data = JSON.parse(readFileSync(join(DATA_DIR, file), "utf-8")) as any[];
    for (const entry of data) {
      if (!entry.empresa) continue;
      const name = entry.empresa.trim();
      const slug = slugify(name);
      if (!companies.has(slug)) {
        companies.set(slug, {
          name,
          slug,
          normalizedName: normalizeForMatch(name),
        });
      }
    }
    console.log(`  ${file}: ${data.length} entries`);
  }
  console.log(`  Total unique BORME companies: ${companies.size.toLocaleString()}`);
  return companies;
}

interface UnmatchedEntity {
  id: string;
  slug: string;
  name: string;
  cif: string;
  totalPublicFunds: number;
  normalizedName: string;
}

function loadUnmatchedEntities(minAmount: number): UnmatchedEntity[] {
  console.log(`Loading unmatched commercial entities (A/B CIF, >${minAmount} EUR)...`);
  const raw = runSQL(`
    SELECT e.id, e.slug, e.name, e.cif, e.total_public_funds
    FROM entities e
    WHERE e.cif IS NOT NULL
      AND LEFT(e.cif, 1) IN ('A', 'B')
      AND e.total_public_funds > ${minAmount}
      AND e.has_borme_data = FALSE
      AND NOT EXISTS (SELECT 1 FROM borme_companies bc WHERE bc.matched_entity_id = e.id)
    ORDER BY e.total_public_funds DESC;
  `);

  if (!raw) return [];
  const entities: UnmatchedEntity[] = [];
  for (const line of raw.split("\n")) {
    const [id, slug, name, cif, funds] = line.split("|");
    if (!id || !slug || !cif) continue;
    entities.push({
      id: id.trim(),
      slug: slug.trim(),
      name: (name || "").trim(),
      cif: cif.trim(),
      totalPublicFunds: parseFloat(funds) || 0,
      normalizedName: normalizeForMatch((name || "").trim()),
    });
  }
  console.log(`  Found ${entities.length.toLocaleString()} unmatched entities`);
  return entities;
}

// ============================================================
// Phase 1: Improved slug normalization matching
// ============================================================

interface MatchResult {
  entity: UnmatchedEntity;
  bormeCompany: BormeCompany;
  method: "normalized-slug" | "trigram" | "llm";
  confidence: number;
}

function phase1NormalizedSlugMatch(
  entities: UnmatchedEntity[],
  bormeCompanies: Map<string, BormeCompany>
): { matched: MatchResult[]; remaining: UnmatchedEntity[] } {
  console.log("\n=== Phase 1: Normalized slug matching ===");

  // Build a map from normalized name to BORME company
  const normalizedMap = new Map<string, BormeCompany>();
  for (const bc of bormeCompanies.values()) {
    const key = bc.normalizedName.replace(/\s+/g, "-");
    if (!normalizedMap.has(key)) {
      normalizedMap.set(key, bc);
    }
  }
  console.log(`  Normalized BORME index: ${normalizedMap.size.toLocaleString()} entries`);

  const matched: MatchResult[] = [];
  const remaining: UnmatchedEntity[] = [];

  for (const entity of entities) {
    const entityNorm = entity.normalizedName.replace(/\s+/g, "-");

    // Try exact match on normalized slug
    const bormeMatch = normalizedMap.get(entityNorm);
    if (bormeMatch) {
      matched.push({
        entity,
        bormeCompany: bormeMatch,
        method: "normalized-slug",
        confidence: 1.0,
      });
    } else {
      remaining.push(entity);
    }
  }

  console.log(`  Matched: ${matched.length}`);
  console.log(`  Remaining: ${remaining.length}`);
  return { matched, remaining };
}

// ============================================================
// Phase 2: Trigram similarity matching
// ============================================================

function phase2TrigramMatch(
  entities: UnmatchedEntity[],
  bormeCompanies: Map<string, BormeCompany>,
  minSimilarity: number = 0.65,
  autoAcceptThreshold: number = 0.85
): { matched: MatchResult[]; ambiguous: { entity: UnmatchedEntity; candidate: BormeCompany; similarity: number }[]; remaining: UnmatchedEntity[] } {
  console.log(`\n=== Phase 2: Trigram matching (auto-accept ≥${autoAcceptThreshold}, candidate ≥${minSimilarity}) ===`);

  // Build inverted trigram index: trigram -> list of (companySlug, trigramCount)
  console.log("  Building trigram index...");
  const bormeEntries = Array.from(bormeCompanies.values());
  const bormeTrigramCounts = new Map<string, number>(); // slug -> trigram count
  const invertedIndex = new Map<string, string[]>(); // trigram -> [slug, ...]

  for (const bc of bormeEntries) {
    const tris = trigrams(bc.normalizedName);
    bormeTrigramCounts.set(bc.slug, tris.size);
    for (const t of tris) {
      let list = invertedIndex.get(t);
      if (!list) { list = []; invertedIndex.set(t, list); }
      list.push(bc.slug);
    }
  }
  console.log(`  Index: ${invertedIndex.size.toLocaleString()} trigrams across ${bormeEntries.length.toLocaleString()} companies`);

  const matched: MatchResult[] = [];
  const ambiguous: { entity: UnmatchedEntity; candidate: BormeCompany; similarity: number }[] = [];
  const remaining: UnmatchedEntity[] = [];

  let processed = 0;
  const total = entities.length;
  const logInterval = Math.max(1, Math.floor(total / 20));

  for (const entity of entities) {
    processed++;
    if (processed % logInterval === 0) {
      process.stdout.write(`\r  Processing ${processed}/${total} (${matched.length} matched, ${ambiguous.length} ambiguous)...`);
    }

    const entityTris = trigrams(entity.normalizedName);
    const entityTriCount = entityTris.size;

    // Use inverted index to find candidates with shared trigrams
    const hitCounts = new Map<string, number>(); // slug -> shared trigram count
    for (const t of entityTris) {
      const candidates = invertedIndex.get(t);
      if (!candidates) continue;
      for (const slug of candidates) {
        hitCounts.set(slug, (hitCounts.get(slug) || 0) + 1);
      }
    }

    // Find best candidate by Jaccard similarity
    let bestSim = 0;
    let bestSlug = "";

    for (const [slug, intersection] of hitCounts) {
      const bormeTriCount = bormeTrigramCounts.get(slug)!;
      // Quick lower-bound check: intersection / (a + b - intersection) >= minSimilarity
      // => intersection >= minSimilarity * (a + b) / (1 + minSimilarity)
      const minIntersection = minSimilarity * (entityTriCount + bormeTriCount) / (1 + minSimilarity);
      if (intersection < minIntersection) continue;

      const union = entityTriCount + bormeTriCount - intersection;
      const sim = union === 0 ? 0 : intersection / union;
      if (sim > bestSim) {
        bestSim = sim;
        bestSlug = slug;
      }
    }

    if (bestSlug && bestSim >= autoAcceptThreshold) {
      matched.push({
        entity,
        bormeCompany: bormeCompanies.get(bestSlug)!,
        method: "trigram",
        confidence: bestSim,
      });
    } else if (bestSlug && bestSim >= minSimilarity) {
      ambiguous.push({ entity, candidate: bormeCompanies.get(bestSlug)!, similarity: bestSim });
    } else {
      remaining.push(entity);
    }
  }
  process.stdout.write("\r" + " ".repeat(80) + "\r");

  console.log(`  Matched (auto-accept): ${matched.length}`);
  console.log(`  Ambiguous (need verification): ${ambiguous.length}`);
  console.log(`  No candidate: ${remaining.length}`);

  return { matched, ambiguous, remaining };
}

// ============================================================
// Phase 3: GPT-4o-mini batch verification
// ============================================================

async function phase3LLMVerification(
  pairs: { entity: UnmatchedEntity; candidate: BormeCompany; similarity: number }[],
  dryRun: boolean
): Promise<MatchResult[]> {
  console.log(`\n=== Phase 3: GPT-4o-mini verification (${pairs.length} pairs) ===`);

  if (pairs.length === 0) return [];
  if (dryRun) {
    console.log("  [DRY RUN] Would verify these pairs with GPT-4o-mini:");
    for (const p of pairs.slice(0, 10)) {
      console.log(`    ${p.entity.name} ↔ ${p.candidate.name} (sim: ${p.similarity.toFixed(3)})`);
    }
    if (pairs.length > 10) console.log(`    ... and ${pairs.length - 10} more`);
    return [];
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error("  ERROR: OPENAI_API_KEY not set. Skipping LLM phase.");
    console.error("  Set it with: export OPENAI_API_KEY=sk-...");
    return [];
  }

  const matched: MatchResult[] = [];
  const batchSize = 20; // Verify 20 pairs per API call

  for (let i = 0; i < pairs.length; i += batchSize) {
    const batch = pairs.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(pairs.length / batchSize);

    process.stdout.write(`\r  Batch ${batchNum}/${totalBatches}...`);

    const pairDescriptions = batch.map((p, idx) =>
      `${idx + 1}. Entity: "${p.entity.name}" (CIF: ${p.entity.cif}) vs BORME: "${p.candidate.name}"`
    ).join("\n");

    const prompt = `You are verifying whether pairs of company names refer to the same legal entity. Companies may use abbreviations, different legal form suffixes (S.A. vs SA vs S.A.U.), or slightly different name orderings. Answer ONLY with a comma-separated list of numbers for pairs that ARE the same company. If none match, answer "NONE".

${pairDescriptions}

Same company numbers:`;

    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
          max_tokens: 100,
        }),
      });

      if (!response.ok) {
        const err = await response.text();
        console.error(`\n  API error: ${err.substring(0, 200)}`);
        continue;
      }

      const result = await response.json() as any;
      const answer = result.choices?.[0]?.message?.content?.trim() || "NONE";

      if (answer !== "NONE") {
        const confirmedNums = answer.match(/\d+/g)?.map(Number) || [];
        for (const num of confirmedNums) {
          const idx = num - 1;
          if (idx >= 0 && idx < batch.length) {
            matched.push({
              entity: batch[idx].entity,
              bormeCompany: batch[idx].candidate,
              method: "llm",
              confidence: batch[idx].similarity,
            });
          }
        }
      }
    } catch (err: any) {
      console.error(`\n  Request error: ${err.message}`);
    }
  }
  process.stdout.write("\r" + " ".repeat(60) + "\r");

  console.log(`  LLM confirmed: ${matched.length} matches`);
  return matched;
}

// ============================================================
// Import matched pairs into borme_companies + re-run spans
// ============================================================

function importMatchedPairs(matches: MatchResult[], dryRun: boolean): void {
  console.log(`\n=== Importing ${matches.length} matched pairs ===`);

  if (dryRun) {
    console.log("  [DRY RUN] Top 20 matches:");
    for (const m of matches.slice(0, 20)) {
      const euros = (m.entity.totalPublicFunds / 1e6).toFixed(1);
      console.log(`    ${m.method.padEnd(16)} ${m.entity.name.substring(0, 40).padEnd(42)} → ${m.bormeCompany.name.substring(0, 40)} (${euros}M EUR, conf: ${m.confidence.toFixed(2)})`);
    }
    if (matches.length > 20) console.log(`    ... and ${matches.length - 20} more`);

    const totalEur = matches.reduce((s, m) => s + m.entity.totalPublicFunds, 0);
    console.log(`\n  Total EUR coverage: ${(totalEur / 1e6).toFixed(1)}M`);
    console.log(`  By method:`);
    const byMethod = new Map<string, number>();
    for (const m of matches) byMethod.set(m.method, (byMethod.get(m.method) || 0) + 1);
    for (const [method, count] of byMethod) console.log(`    ${method}: ${count}`);
    return;
  }

  if (matches.length === 0) return;

  // Load all BORME JSON data to process spans for newly matched companies
  const bormeData = new Map<string, any[]>(); // bormeSlug -> entries
  const files = readdirSync(DATA_DIR).filter(f => f.endsWith(".json")).sort();
  console.log("  Loading BORME JSON for span processing...");
  for (const file of files) {
    const data = JSON.parse(readFileSync(join(DATA_DIR, file), "utf-8")) as any[];
    for (const entry of data) {
      if (!entry.empresa) continue;
      const slug = slugify(entry.empresa);
      if (!bormeData.has(slug)) bormeData.set(slug, []);
      bormeData.get(slug)!.push(entry);
    }
  }

  // Insert into borme_companies
  for (let i = 0; i < matches.length; i += SQL_BATCH) {
    const chunk = matches.slice(i, i + SQL_BATCH);
    const values = chunk.map(m => {
      // Get latest BORME entry for this company
      const entries = bormeData.get(m.bormeCompany.slug) || [];
      const latest = entries.reduce((best, e) =>
        (!best || e.borme_date > best.borme_date) ? e : best, null as any);

      return `(${esc(m.entity.cif)}, ${esc(m.bormeCompany.slug)}, ${esc(m.bormeCompany.name)}, ` +
        `${esc(latest?.provincia || "")}, ${esc(m.entity.id)}::UUID, ${esc(m.entity.slug)}, ` +
        `${esc(latest?.borme_id || "")}, ${esc(latest?.borme_date || "")})`;
    }).join(",\n");

    const sql = `
      INSERT INTO borme_companies (nif, slug, name, provincia, matched_entity_id, matched_entity_slug, last_borme_id, last_borme_date)
      VALUES ${values}
      ON CONFLICT (nif) DO UPDATE SET
        slug = EXCLUDED.slug,
        name = EXCLUDED.name,
        matched_entity_id = EXCLUDED.matched_entity_id,
        matched_entity_slug = EXCLUDED.matched_entity_slug,
        last_borme_id = CASE WHEN EXCLUDED.last_borme_date > borme_companies.last_borme_date
          THEN EXCLUDED.last_borme_id ELSE borme_companies.last_borme_id END,
        last_borme_date = GREATEST(borme_companies.last_borme_date, EXCLUDED.last_borme_date),
        updated_at = NOW();
    `;
    runSQLFile(sql);
  }
  console.log(`  Upserted ${matches.length} BORME companies`);

  // Process admin spans for newly matched companies
  console.log("  Processing admin spans for new matches...");
  let totalInserted = 0;
  let totalClosed = 0;

  for (const match of matches) {
    const entries = bormeData.get(match.bormeCompany.slug) || [];
    if (entries.length === 0) continue;

    const nif = match.entity.cif;
    const nombramientos: string[] = [];
    const ceseUpdates: string[] = [];

    for (const entry of entries) {
      if (!entry.actos) continue;
      for (const [actoType, roles] of Object.entries(entry.actos as Record<string, Record<string, string[]>>)) {
        const isNombramiento = /nombr/i.test(actoType) || /constituc/i.test(actoType);
        const isCese = /ces|dimis|revocac|cancelac/i.test(actoType);
        if (!isNombramiento && !isCese) continue;

        for (const [role, persons] of Object.entries(roles)) {
          if (role.startsWith("_")) continue;
          for (const personRaw of persons) {
            const personName = personRaw.trim().toUpperCase();
            if (!personName) continue;
            const personDisplay = formatPersonName(personRaw);

            if (isNombramiento) {
              nombramientos.push(
                `(${esc(nif)}, ${esc(personName)}, ${esc(personDisplay)}, ${esc(role.trim())}, ${esc(entry.borme_date)}, ${esc(entry.borme_id)})`
              );
            }
            if (isCese) {
              ceseUpdates.push(
                `(${esc(nif)}, ${esc(personName)}, ${esc(role.trim())}, ${esc(entry.borme_date)}, ${esc(entry.borme_id)})`
              );
            }
          }
        }
      }
    }

    // Process ceses first
    if (ceseUpdates.length > 0) {
      for (let i = 0; i < ceseUpdates.length; i += SQL_BATCH) {
        const chunk = ceseUpdates.slice(i, i + SQL_BATCH);
        const values = chunk.map((v, idx) => `(${idx}, ${v.slice(1, -1)})`).join(",\n");
        // Note: we're wrapping the tuple differently here
        const ceseValues = chunk.map((v, idx) => {
          const inner = v.slice(1, -1); // strip outer parens
          return `(${idx}, ${inner})`;
        }).join(",\n");

        const sql = `
          WITH cese_data(idx, c_nif, p_name, p_role, d_end, b_end) AS (
            VALUES ${ceseValues}
          ),
          targets AS (
            SELECT DISTINCT ON (cd.idx) cd.idx, bas.id AS span_id, cd.d_end, cd.b_end
            FROM cese_data cd
            JOIN borme_admin_spans bas
              ON bas.company_nif = cd.c_nif
              AND bas.person_name = cd.p_name
              AND bas.role = cd.p_role
              AND bas.date_end IS NULL
            ORDER BY cd.idx, bas.date_start DESC
          ),
          updated AS (
            UPDATE borme_admin_spans bas SET
              date_end = t.d_end::DATE,
              borme_id_end = t.b_end,
              updated_at = NOW()
            FROM targets t
            WHERE bas.id = t.span_id
            RETURNING bas.id
          )
          SELECT COUNT(*) FROM updated;
        `;
        const result = runSQLFile(sql);
        totalClosed += parseInt(result) || 0;
      }
    }

    // Insert nombramientos
    if (nombramientos.length > 0) {
      for (let i = 0; i < nombramientos.length; i += SQL_BATCH) {
        const chunk = nombramientos.slice(i, i + SQL_BATCH);
        const sql = `
          INSERT INTO borme_admin_spans
            (company_nif, person_name, person_name_display, role, date_start, borme_id_start)
          VALUES ${chunk.join(",\n")};
        `;
        runSQLFile(sql);
        totalInserted += chunk.length;
      }
    }
  }

  console.log(`  Admin spans: ${totalInserted} created, ${totalClosed} closed`);
}

// Person name formatting (copied from sync-borme.ts)
const FIRST_NAMES = new Set([
  "ABEL","ADAM","ADELA","ADRIAN","AGUSTI","AIDA","AINOA","ALBA","ALBERT","ALBERTO",
  "ALEIX","ALEJANDRA","ALEJANDRO","ALEX","ALFONSO","ALFREDO","ALICIA","ALMA","ALVARO",
  "AMADOR","AMALIA","ANA","ANDREA","ANDRES","ANDREU","ANGEL","ANGELA","ANGELS",
  "ANNA","ANTONIO","ARACELI","ARIADNA","ARITZ","ARNAU","ARTURO","ASUNCION","AURORA",
  "BEATRIZ","BELEN","BENJAMIN","BERTA","BLANCA","BORJA","BRUNO","CAMILA","CARLOS",
  "CARMEN","CAROLINA","CARLA","CATALINA","CECILIA","CESAR","CLARA","CLAUDIA","CONCEPCION",
  "CONSUELO","CRISTIAN","CRISTINA","DANIEL","DANIELA","DARIO","DAVID","DIANA","DIEGO",
  "DOLORES","DOLORS","DOMINGO","EDGAR","EDUARDO","ELENA","ELISA","ELISABET","ELVIRA",
  "EMILIA","EMILIO","EMMA","ENRIC","ENRIQUE","ERIC","ERNEST","ESPERANZA","ESTEBAN",
  "ESTER","ESTHER","ESTRELLA","EVA","FATIMA","FELIPE","FELIX","FERMIN","FERNANDO",
  "FERRAN","FLORA","FRANCESC","FRANCISCA","FRANCISCO","GABRIEL","GEMA","GEMMA","GERARD",
  "GERMAN","GLORIA","GONZALO","GREGORIO","GUILLERMO","GUSTAVO","HECTOR","HELENA",
  "HUGO","IGNACIO","IGNASI","IKER","INES","INMACULADA","IRENE","IRIS","ISABEL","ISIDRO",
  "ISMAEL","IVAN","JACOBO","JAIME","JAUME","JAVIER","JESUS","JOAN","JOAQUIM","JOAQUIN",
  "JORGE","JORDI","JOSE","JOSEFA","JOSEFINA","JOSEP","JUAN","JULIA","JULIAN","JULIO",
  "LAURA","LEONOR","LIDIA","LLUIS","LOLA","LORENA","LORENZO","LOURDES","LUCIA","LUCIANA",
  "LUIS","LUISA","LUZ","MAGDALENA","MAITE","MANUELA","MAR","MARC","MARCEL","MARCELLO",
  "MARCOS","MARGARITA","MARIA","MARIANA","MARIO","MARTA","MARTIN","MATEO","MATIAS",
  "MAXIMO","MERCEDES","MERITXELL","MIGUEL","MIREIA","MIRIAM","MOISES","MONICA",
  "MONTSERRAT","NADIA","NATIVIDAD","NEREA","NEUS","NICOLAS","NIEVES","NOELIA","NURIA",
  "OLGA","ORIOL","OSCAR","PABLO","PALOMA","PATRICIA","PAU","PAULA","PEDRO","PERE",
  "PETER","PILAR","POL","PURIFICACION","RAFAEL","RAIMON","RAMON","RAQUEL","RAUL",
  "REBECA","RICARDO","RITA","ROBERTO","ROCIO","RODRIGO","ROGER","ROSA","ROSARIO",
  "RUBEN","RUTH","SALVADOR","SAMUEL","SANDRA","SANTIAGO","SARA","SEBASTIAN","SERGI",
  "SERGIO","SILVIA","SOFIA","SOLEDAD","SONIA","SUSANA","TERESA","TOMAS","VANESSA",
  "VERONICA","VICENTE","VICTOR","VICTORIA","VIRGINIA","XAVIER","YOLANDA",
]);

function formatPersonName(raw: string): string {
  const parts = raw.trim().split(/\s+/);
  if (parts.length === 0) return raw;
  if (parts.length === 1) return titleCase(parts[0]);
  let firstNameIdx = -1;
  for (let i = 1; i < parts.length; i++) {
    if (FIRST_NAMES.has(parts[i].toUpperCase())) { firstNameIdx = i; break; }
  }
  if (firstNameIdx === -1) firstNameIdx = parts.length - 1;
  const surnames = parts.slice(0, firstNameIdx);
  const firstNames = parts.slice(firstNameIdx);
  return [...firstNames, ...surnames].map(titleCase).join(" ");
}

function titleCase(word: string): string {
  if (!word) return word;
  const lower = word.toLowerCase();
  if (["de", "del", "la", "las", "los", "el", "i", "y", "e"].includes(lower)) return lower;
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

// ============================================================
// Aggregation (same as sync-borme.ts)
// ============================================================

function runAggregation() {
  console.log("\n=== Re-running BORME aggregation ===");

  // Update person summary
  console.log("  Updating person summary...");
  runSQL("TRUNCATE borme_person_summary;");
  runSQLFile(`
    INSERT INTO borme_person_summary (person_name, person_name_display,
      total_companies, active_companies, total_roles, active_roles,
      first_seen, last_seen)
    SELECT
      s.person_name,
      (ARRAY_AGG(s.person_name_display ORDER BY s.date_start DESC))[1],
      COUNT(DISTINCT s.company_nif),
      COUNT(DISTINCT s.company_nif) FILTER (WHERE s.date_end IS NULL),
      COUNT(*),
      COUNT(*) FILTER (WHERE s.date_end IS NULL),
      MIN(s.date_start),
      MAX(COALESCE(s.date_end, s.date_start))
    FROM borme_admin_spans s
    GROUP BY s.person_name
    ON CONFLICT (person_name) DO UPDATE SET
      person_name_display = EXCLUDED.person_name_display,
      total_companies = EXCLUDED.total_companies,
      active_companies = EXCLUDED.active_companies,
      total_roles = EXCLUDED.total_roles,
      active_roles = EXCLUDED.active_roles,
      first_seen = EXCLUDED.first_seen,
      last_seen = EXCLUDED.last_seen,
      updated_at = NOW();
  `);

  // Update entities
  console.log("  Updating entity BORME flags...");
  runSQL(`
    UPDATE entities SET has_borme_data = FALSE, borme_admin_count = 0
    WHERE has_borme_data = TRUE;
  `);
  runSQLFile(`
    UPDATE entities e SET
      has_borme_data = TRUE,
      borme_admin_count = sub.admin_count
    FROM (
      SELECT bc.matched_entity_id,
        COUNT(DISTINCT s.person_name) FILTER (WHERE s.date_end IS NULL) AS admin_count
      FROM borme_companies bc
      JOIN borme_admin_spans s ON s.company_nif = bc.nif
      WHERE bc.matched_entity_id IS NOT NULL
      GROUP BY bc.matched_entity_id
    ) sub
    WHERE e.id = sub.matched_entity_id;
  `);

  // Stats
  const companies = runSQL("SELECT COUNT(*) FROM borme_companies;");
  const spans = runSQL("SELECT COUNT(*) FROM borme_admin_spans;");
  const bormeEntities = runSQL("SELECT COUNT(*) FROM entities WHERE has_borme_data = TRUE;");
  const persons = runSQL("SELECT COUNT(*) FROM borme_person_summary;");
  console.log(`  BORME companies: ${parseInt(companies).toLocaleString()}`);
  console.log(`  Admin spans: ${parseInt(spans).toLocaleString()}`);
  console.log(`  Entities with BORME: ${parseInt(bormeEntities).toLocaleString()}`);
  console.log(`  Unique persons: ${parseInt(persons).toLocaleString()}`);
}

// ============================================================
// Main
// ============================================================

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const skipLLM = args.includes("--skip-llm");
  const minAmountArg = args.find(a => a.startsWith("--min-amount="));
  const minAmount = minAmountArg ? parseInt(minAmountArg.split("=")[1]) : 10000;

  console.log("=== BORME Fuzzy Match ===");
  console.log(`Mode: ${dryRun ? "DRY RUN" : "LIVE"}`);
  console.log(`LLM: ${skipLLM ? "DISABLED" : "ENABLED (GPT-4o-mini)"}`);
  console.log(`Min amount: ${minAmount.toLocaleString()} EUR`);

  // Before counts
  const beforeCount = runSQL("SELECT COUNT(*) FROM entities WHERE has_borme_data = TRUE;");
  console.log(`\nEntities with BORME data BEFORE: ${parseInt(beforeCount).toLocaleString()}`);

  // Load data
  const bormeCompanies = loadBormeCompanies();
  const entities = loadUnmatchedEntities(minAmount);

  if (entities.length === 0) {
    console.log("No unmatched entities found.");
    return;
  }

  // Phase 1: Normalized slug matching
  const phase1 = phase1NormalizedSlugMatch(entities, bormeCompanies);

  // Phase 2: Trigram similarity
  const phase2 = phase2TrigramMatch(phase1.remaining, bormeCompanies);

  // Combine Phase 1 + Phase 2 auto-accept matches
  const allMatched = [...phase1.matched, ...phase2.matched];

  // Phase 3: LLM verification (if not skipped)
  if (!skipLLM && phase2.ambiguous.length > 0) {
    const llmMatches = await phase3LLMVerification(phase2.ambiguous, dryRun);
    allMatched.push(...llmMatches);
  } else if (phase2.ambiguous.length > 0) {
    console.log(`\n  Skipping LLM verification for ${phase2.ambiguous.length} ambiguous pairs`);
    // Save ambiguous pairs for review
    const reviewFile = join(DATA_DIR, "fuzzy-review.tsv");
    const lines = phase2.ambiguous
      .sort((a, b) => b.entity.totalPublicFunds - a.entity.totalPublicFunds)
      .map(p => `${p.similarity.toFixed(3)}\t${p.entity.name}\t${p.entity.cif}\t${p.candidate.name}\t${(p.entity.totalPublicFunds / 1e6).toFixed(1)}M`);
    writeFileSync(reviewFile, `similarity\tentity_name\tcif\tborme_name\teur\n${lines.join("\n")}\n`);
    console.log(`  Saved ambiguous pairs to ${reviewFile}`);
  }

  // Import
  importMatchedPairs(allMatched, dryRun);

  // Re-run aggregation
  if (!dryRun && allMatched.length > 0) {
    runAggregation();
  }

  // Summary
  console.log("\n=== Summary ===");
  console.log(`Phase 1 (normalized slug): ${phase1.matched.length} matched`);
  console.log(`Phase 2 (trigram ≥0.85):   ${phase2.matched.length} matched`);
  console.log(`Phase 2 (ambiguous 0.65-0.85): ${phase2.ambiguous.length} pairs`);
  const llmCount = allMatched.filter(m => m.method === "llm").length;
  if (llmCount) console.log(`Phase 3 (LLM confirmed):  ${llmCount} matched`);
  console.log(`Total new matches:        ${allMatched.length}`);
  console.log(`Unmatched remaining:      ${phase2.remaining.length}`);

  const totalEur = allMatched.reduce((s, m) => s + m.entity.totalPublicFunds, 0);
  console.log(`EUR coverage gained:      ${(totalEur / 1e6).toFixed(1)}M`);

  if (!dryRun) {
    const afterCount = runSQL("SELECT COUNT(*) FROM entities WHERE has_borme_data = TRUE;");
    console.log(`\nEntities with BORME data AFTER: ${parseInt(afterCount).toLocaleString()} (was ${parseInt(beforeCount).toLocaleString()})`);
  }
}

main();
