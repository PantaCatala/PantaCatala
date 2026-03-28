/**
 * sync-soda-acords-govern.ts
 *
 * Fetches dataset ub8p-uqwj (Acords del Govern) from analisi.transparenciacatalunya.cat.
 *
 * Mode 1 (default): Regex extraction for titles with explicit name patterns (~40 records).
 * Mode 2 (--gpt4o): GPT-4o structured extraction from document text + title.
 *   - Direct PDFs (documents.dadesobertes.gencat.cat): fetched + pdftotext
 *   - DOGC HTML pages: title-only fallback (JS-rendered, not crawlable)
 *   - New politicians are inserted; existing ones get acord_govern fields updated.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-acords-govern.ts              # regex only
 *   npx tsx scripts/sync-soda-acords-govern.ts --dry-run    # preview only
 *   npx tsx scripts/sync-soda-acords-govern.ts --fetch-only # save raw data, skip DB
 *   npx tsx scripts/sync-soda-acords-govern.ts --gpt4o      # GPT-4o full enrichment
 *   npx tsx scripts/sync-soda-acords-govern.ts --gpt4o --limit 20
 */

import { execSync, spawnSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { normalizeName } from "./lib/normalize";

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const FETCH_ONLY = args.includes("--fetch-only");
const USE_GPT4O = args.includes("--gpt4o");
const LIMIT_ARG = args.indexOf("--limit");
const LIMIT = LIMIT_ARG !== -1 ? parseInt(args[LIMIT_ARG + 1], 10) : Infinity;
const RESUME_ARG = args.indexOf("--resume-from");
const RESUME_FROM = RESUME_ARG !== -1 ? parseInt(args[RESUME_ARG + 1], 10) : 1;

const BASE_URL = "https://analisi.transparenciacatalunya.cat/resource/ub8p-uqwj.json";
const PAGE_SIZE = 1000;
const DATA_DIR = path.join(process.cwd(), "internal", "raw-political-data");
const OUTPUT_FILE = path.join(DATA_DIR, "soda_acords_govern.json");
const PSQL_PREFIX = "docker exec supabase_db_Menjometre psql -U postgres -t -A -F '|'";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

// ---------------------------------------------------------------------------
// SQL helpers
// ---------------------------------------------------------------------------
function shellQuote(s: string): string {
  const escaped = s
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t")
    .replace(/\0/g, "");
  return `$'${escaped}'`;
}

function escapeSQL(s: string | null | undefined): string {
  if (s == null) return "";
  return s.replace(/'/g, "''");
}

function sqlStr(s: string | null | undefined): string {
  if (s == null || s === "" || s === "NA") return "NULL";
  return `'${escapeSQL(s.trim())}'`;
}

function runSQL(sql: string): string {
  if (DRY_RUN) {
    const preview = sql.length > 300 ? sql.slice(0, 300) + "..." : sql;
    console.log(`[DRY-RUN] ${preview}`);
    return "";
  }
  try {
    return execSync(`${PSQL_PREFIX} -c ${shellQuote(sql)}`, {
      encoding: "utf-8",
      timeout: 60000,
      maxBuffer: 50 * 1024 * 1024,
    }).trim();
  } catch (e: any) {
    console.error(`SQL error: ${e.stderr || e.message}`);
    throw e;
  }
}

// ---------------------------------------------------------------------------
// SODA fetch
// ---------------------------------------------------------------------------
interface AcordRecord {
  codi?: string;
  departament?: string;
  titol?: string;
  any?: string;
  datasessio?: string;
  document1?: { url?: string };
  tipus_document?: string;
}

async function fetchAllRecords(): Promise<AcordRecord[]> {
  const all: AcordRecord[] = [];
  let offset = 0;
  console.log("Fetching Acords del Govern (nomenaments) from SODA...");
  while (true) {
    const url = `${BASE_URL}?$where=titol like '%25nomenament%25'&$limit=${PAGE_SIZE}&$offset=${offset}&$order=datasessio DESC`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`SODA error ${resp.status}: ${await resp.text()}`);
    const batch: AcordRecord[] = await resp.json();
    if (batch.length === 0) break;
    all.push(...batch);
    offset += batch.length;
    if (batch.length < PAGE_SIZE) break;
  }
  console.log(`  Fetched ${all.length} appointment decrees`);
  return all;
}

// ---------------------------------------------------------------------------
// Mode 1: Regex parsing (original behaviour)
// ---------------------------------------------------------------------------
interface ParsedAppointment {
  name: string;
  position: string;
  acordCode: string | null;
  acordUrl: string | null;
  sessionDate: string;
  department: string;
  rawTitle: string;
}

const NAME_PATTERN =
  /nomenament\s+(?:del\s+senyor|de\s+la\s+senyora)\s+(.+?)\s+com\s+a\s+(.+?)(?:\s+del?\s+|$)/i;

function parseAppointment(r: AcordRecord): ParsedAppointment | null {
  if (!r.titol || !r.datasessio) return null;
  const match = r.titol.match(NAME_PATTERN);
  if (!match) return null;
  const name = match[1].trim();
  const position = match[2].trim();
  const codeMatch = r.titol.match(/Acord\s+(GOV\/\d+\/\d+)/i);
  const acordCode = codeMatch ? codeMatch[1] : null;
  const sessionDate = r.datasessio.substring(0, 10);
  const acordUrl = r.document1?.url || null;
  return { name, position, acordCode, acordUrl, sessionDate, department: r.departament || "", rawTitle: r.titol };
}

function matchAndUpdate(parsed: ParsedAppointment[]): void {
  console.log(`\nMatching ${parsed.length} parsed appointments against DB...`);
  let matched = 0, notFound = 0, updated = 0;

  for (const p of parsed) {
    const normalized = normalizeName(p.name);
    const result = runSQL(
      `SELECT id FROM politicians WHERE name_normalized = '${escapeSQL(normalized)}' LIMIT 1`
    );
    if (!result) {
      notFound++;
      console.log(`  ✗ Not found: ${p.name} (${normalized})`);
      continue;
    }
    matched++;
    const politicianId = result.trim();
    const posResult = runSQL(
      `SELECT id FROM politician_positions WHERE politician_id = '${escapeSQL(politicianId)}' AND end_date IS NULL ORDER BY start_date DESC NULLS LAST LIMIT 1`
    );
    const anyPos = posResult || runSQL(
      `SELECT id FROM politician_positions WHERE politician_id = '${escapeSQL(politicianId)}' ORDER BY start_date DESC NULLS LAST LIMIT 1`
    );
    if (!anyPos) {
      console.log(`  ⚠ Politician found but no positions: ${p.name}`);
      continue;
    }
    runSQL(
      `UPDATE politician_positions SET
         acord_govern_code = ${sqlStr(p.acordCode)},
         acord_govern_url = ${sqlStr(p.acordUrl)},
         appointment_source = COALESCE(appointment_source, 'acord_govern'),
         appointing_government_id = (
           SELECT id FROM governments
           WHERE '${p.sessionDate}'::date >= start_date
             AND (end_date IS NULL OR '${p.sessionDate}'::date < end_date)
           LIMIT 1
         )
       WHERE id = '${escapeSQL(anyPos.trim())}'`
    );
    updated++;
    console.log(`  ✓ Updated: ${p.name} — ${p.acordCode || "no code"}`);
  }
  console.log(`\nResults: matched=${matched} not_found=${notFound} updated=${updated}`);
}

// ---------------------------------------------------------------------------
// Mode 2: GPT-4o enrichment
// ---------------------------------------------------------------------------
interface GPT4oAppointment {
  name: string;
  position: string;
  department: string;
  institution: string | null;
  appointment_date: string | null;  // YYYY-MM-DD
  cessation_date: string | null;    // YYYY-MM-DD
  acord_code: string | null;
  is_personal_eventual: boolean;
  salary_group: string | null;      // A1, A2, C1, C2
}

interface GPT4oResponse {
  appointments: GPT4oAppointment[];
}

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    appointments: {
      type: "array",
      description: "List of all individuals named or removed in this document",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Full legal name (firstname lastname)" },
          position: { type: "string", description: "Official position title in Catalan" },
          department: { type: "string", description: "Departament de la Generalitat or institution name" },
          institution: { type: ["string", "null"], description: "Public entity if different from department" },
          appointment_date: { type: ["string", "null"], description: "YYYY-MM-DD date of appointment decree" },
          cessation_date: { type: ["string", "null"], description: "YYYY-MM-DD date of cessation if this is a cessament" },
          acord_code: { type: ["string", "null"], description: "GOV/NNN/YYYY reference if present" },
          is_personal_eventual: { type: "boolean", description: "True if this is Art.12 TREBEP personal eventual (càrrec de confiança política)" },
          salary_group: { type: ["string", "null"], description: "A1, A2, C1 or C2 if stated" },
        },
        required: ["name", "position", "department", "institution", "appointment_date", "cessation_date", "acord_code", "is_personal_eventual", "salary_group"],
        additionalProperties: false,
      },
    },
  },
  required: ["appointments"],
  additionalProperties: false,
};

async function callGPT4o(title: string, documentText: string, sessionDate: string): Promise<GPT4oAppointment[]> {
  if (!OPENAI_API_KEY) throw new Error("OPENAI_API_KEY not set");

  const systemPrompt = `Ets un expert en dret públic català. Analitza documents oficials de la Generalitat de Catalunya i extreu informació estructurada sobre nomenaments i cessaments de càrrecs públics.

Extreu TOTES les persones nomenades o cessades. Per cada persona, infereix el departament del context si no és explícit.
Distingeix el personal eventual (Art.12 TREBEP, càrrecs de confiança política com assessors, caps de gabinet, etc.) dels altres càrrecs.
Si el document conté cessaments i nomenaments simultanis, registra ambdós.
Si no hi ha cap nom individual (el document parla de "un membre independent" sense nom), retorna appointments = [].`;

  const userContent = documentText
    ? `Títol: ${title}\nData sessió: ${sessionDate}\n\nText del document:\n${documentText.slice(0, 6000)}`
    : `Títol: ${title}\nData sessió: ${sessionDate}\n\n(Text no disponible — extreu el que puguis del títol)`;

  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userContent },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "appointments_extraction",
          strict: true,
          schema: RESPONSE_SCHEMA,
        },
      },
      temperature: 0,
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`OpenAI error ${resp.status}: ${err}`);
  }

  const data = await resp.json();
  const content = data.choices[0]?.message?.content;
  if (!content) return [];

  const parsed: GPT4oResponse = JSON.parse(content);
  return parsed.appointments ?? [];
}

async function fetchPdfText(url: string): Promise<string | null> {
  const tmpFile = path.join(os.tmpdir(), `acord_${Date.now()}.pdf`);
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    fs.writeFileSync(tmpFile, buf);
    const result = spawnSync("pdftotext", [tmpFile, "-"], { encoding: "utf-8", timeout: 15000 });
    if (result.status !== 0 || !result.stdout) return null;
    return result.stdout.trim();
  } catch {
    return null;
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
}

function upsertFromGPT4o(
  appt: GPT4oAppointment,
  record: AcordRecord,
  sessionDate: string
): void {
  if (!appt.name?.trim()) {
    console.log(`  ! Skipping: null/empty name`);
    return;
  }
  const normalized = normalizeName(appt.name);
  const acordCode = appt.acord_code || record.titol?.match(/Acord\s+(GOV\/\d+\/\d+)/i)?.[1] || null;
  const acordUrl = record.document1?.url || null;
  const appointDate = appt.appointment_date || sessionDate;
  const department = appt.department || record.departament || "";
  const institution = appt.institution || "Generalitat de Catalunya";
  const source = appt.is_personal_eventual ? "dogc_personal_eventual" : "acord_govern";

  // Lookup government from session date
  const govIdResult = runSQL(
    `SELECT id FROM governments WHERE '${sessionDate}'::date >= start_date AND (end_date IS NULL OR '${sessionDate}'::date < end_date) LIMIT 1`
  );
  const govId = govIdResult?.trim() || null;

  // Check if politician exists
  const existingId = runSQL(
    `SELECT id FROM politicians WHERE name_normalized = '${escapeSQL(normalized)}' LIMIT 1`
  )?.trim();

  let politicianId: string;

  if (existingId) {
    politicianId = existingId;
    console.log(`  ~ Existing: ${appt.name}`);
  } else {
    // Insert new politician
    const newId = runSQL(
      `INSERT INTO politicians (name, name_normalized, source, position, department, institution)
       VALUES (
         ${sqlStr(appt.name)},
         ${sqlStr(normalized)},
         ${sqlStr(source)},
         ${sqlStr(appt.position)},
         ${sqlStr(department)},
         ${sqlStr(institution)}
       )
       RETURNING id`
    )?.split("\n")[0]?.trim();
    if (!newId) return;
    politicianId = newId;
    console.log(`  + New: ${appt.name} — ${appt.position}`);
  }

  // Upsert politician_positions
  runSQL(
    `INSERT INTO politician_positions (
       politician_id, position, department, institution,
       start_date, end_date, source,
       acord_govern_code, acord_govern_url, appointment_source,
       appointing_government_id
     )
     VALUES (
       '${escapeSQL(politicianId)}',
       ${sqlStr(appt.position)},
       ${sqlStr(department)},
       ${sqlStr(institution)},
       ${appt.appointment_date ? `'${appt.appointment_date}'::date` : "NULL"},
       ${appt.cessation_date ? `'${appt.cessation_date}'::date` : "NULL"},
       ${sqlStr(source)},
       ${sqlStr(acordCode)},
       ${sqlStr(acordUrl)},
       'acord_govern',
       ${govId ? `'${govId}'` : "NULL"}
     )
     ON CONFLICT DO NOTHING`
  );

  // Link to personal_eventual_positions if applicable
  if (appt.is_personal_eventual && appt.appointment_date) {
    const year = new Date(appt.appointment_date).getFullYear();
    const posResult = runSQL(
      `SELECT codi FROM personal_eventual_positions
       WHERE year = ${year}
         AND lower(public.immutable_unaccent(departament)) = lower(public.immutable_unaccent(${sqlStr(department)}))
         AND lower(public.immutable_unaccent(nom_lloc)) = lower(public.immutable_unaccent(${sqlStr(appt.position)}))
       LIMIT 1`
    )?.trim();
    if (posResult) {
      runSQL(
        `INSERT INTO personal_eventual_politician_links (year, codi, politician_id, linked_by)
         VALUES (${year}, ${sqlStr(posResult)}, '${escapeSQL(politicianId)}', 'dogc_gpt4o')
         ON CONFLICT (year, codi) DO NOTHING`
      );
      console.log(`    → Linked to personal_eventual_positions year=${year} codi=${posResult}`);
    }
  }
}

async function runGPT4oEnrichment(records: AcordRecord[]): Promise<void> {
  if (!OPENAI_API_KEY) {
    console.error("ERROR: OPENAI_API_KEY not set in environment");
    process.exit(1);
  }

  const startIdx = RESUME_FROM - 1; // --resume-from is 1-based
  const endIdx = LIMIT === Infinity ? records.length : startIdx + LIMIT;
  const toProcess = records.slice(startIdx, endIdx);
  console.log(`\nGPT-4o enrichment: processing ${toProcess.length} records (from #${RESUME_FROM})...`);

  let totalNew = 0;
  let totalUpdated = 0;
  let totalSkipped = 0;
  let totalCost = 0; // rough token estimate

  for (let i = 0; i < toProcess.length; i++) {
    const r = toProcess[i];
    const sessionDate = r.datasessio?.substring(0, 10) ?? "";
    const docUrl = r.document1?.url ?? "";
    const isDirect = docUrl.includes("documents.dadesobertes") && docUrl.endsWith(".pdf");

    process.stdout.write(`[${startIdx + i + 1}/${records.length}] ${r.titol?.slice(0, 70)}... `);

    // Fetch document text if direct PDF
    let docText: string | null = null;
    if (isDirect) {
      docText = await fetchPdfText(docUrl);
    }

    // Call GPT-4o
    let appointments: GPT4oAppointment[];
    try {
      appointments = await callGPT4o(r.titol ?? "", docText ?? "", sessionDate);
    } catch (e: any) {
      console.log(`ERROR: ${e.message}`);
      continue;
    }

    // Filter out placeholder names GPT-4o returns when no real name exists
    const PLACEHOLDER = /^(no especificat|desconegut|un membre|una persona|n\/a|unknown|membre independent|vocal|conseller|membre)$/i;
    const real = appointments.filter((a) => !PLACEHOLDER.test(a.name.trim()));

    if (real.length === 0) {
      console.log(`→ no names`);
      totalSkipped++;
    } else {
      console.log(`→ ${real.length} person(s)`);
      for (const appt of real) {
        try {
          upsertFromGPT4o(appt, r, sessionDate);
          totalNew++;
        } catch (e: any) {
          console.log(`  ! DB error for "${appt.name}": ${e.message?.slice(0, 100)}`);
        }
      }
    }

    // Rough cost tracking (~150 tokens/title, ~1500 tokens/PDF, ~100 tokens output)
    totalCost += (docText ? 1500 : 150) + 100;

    // Rate limiting: 500ms between calls to stay within GPT-4o RPM limits
    await new Promise((r) => setTimeout(r, 500));
  }

  console.log(`\nGPT-4o enrichment complete:`);
  console.log(`  Processed: ${toProcess.length}`);
  console.log(`  With names: ${toProcess.length - totalSkipped} (${totalNew} total appointments)`);
  console.log(`  No names found: ${totalSkipped}`);
  console.log(`  Estimated tokens: ~${(totalCost / 1000).toFixed(0)}K (~$${(totalCost * 0.000005).toFixed(2)})`);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log(`=== Sync Acords del Govern (SODA ub8p-uqwj) ${USE_GPT4O ? "+ GPT-4o" : ""} ===\n`);

  // 1. Fetch
  const records = await fetchAllRecords();

  // 2. Save raw
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(records, null, 2));
  console.log(`Saved raw data to ${OUTPUT_FILE}`);

  if (FETCH_ONLY) {
    console.log("\n--fetch-only: skipping DB updates");
    return;
  }

  if (USE_GPT4O) {
    // Mode 2: GPT-4o full enrichment
    await runGPT4oEnrichment(records);
  } else {
    // Mode 1: Regex extraction (original)
    const parsed: ParsedAppointment[] = [];
    let unparseable = 0;
    for (const r of records) {
      const p = parseAppointment(r);
      if (p) parsed.push(p);
      else unparseable++;
    }
    console.log(`\nParsed ${parsed.length} appointments with person names (${unparseable} generic/unparseable)`);
    for (const p of parsed) {
      console.log(`  ${p.sessionDate} | ${p.name} | ${p.position} | ${p.acordCode || "-"}`);
    }
    matchAndUpdate(parsed);
  }

  console.log("\n=== Done ===");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
