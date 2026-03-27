/**
 * sync-soda-lobby-meetings.ts
 *
 * Fetches dataset hd8k-y28e (Agenda pública amb grups d'interès de Catalunya)
 * from analisi.transparenciacatalunya.cat — ~87,293 meeting records (2016–present).
 *
 * Populates the lobby_meetings table with:
 *   - id           = SODA row id (unique key for upsert)
 *   - entity_id    = matched via entities.lobby_rgi_code ↔ n_mero_de_rgi
 *   - rgi_code     = normalized RGI code (numeric string)
 *   - meeting_date, official_name, official_role, department, org_unit
 *   - tipologia, interest_group, meeting_type, topic
 *
 * Fetch strategy: date-range chunking by year (2016 → current year).
 * fetchAllSodaRecords has a 50K hard limit — this dataset has 87K+ records.
 *
 * Entity matching: entities.lobby_rgi_code (set by sync-soda-lobby.ts) ↔
 *   normalizeRgiCode(n_mero_de_rgi). Run sync-soda-lobby.ts first.
 *
 * Usage:
 *   npx tsx scripts/sync-soda-lobby-meetings.ts              # full sync (all years)
 *   npx tsx scripts/sync-soda-lobby-meetings.ts --dry-run    # preview, no DB writes
 *   npx tsx scripts/sync-soda-lobby-meetings.ts --since 2025 # incremental (year >= N)
 */

import * as os from "os";
import * as fs from "fs";
import * as path from "path";
import { execSync } from "child_process";
import { fetchSodaPage } from "./lib/soda-client";
import { sqlStr } from "./lib/soda-client";

// ─── Config ──────────────────────────────────────────────────────────────────

const DATASET_ID = "hd8k-y28e";
const DB_CONTAINER = "supabase_db_Menjometre";
const PSQL = `docker exec -i ${DB_CONTAINER} psql -U postgres -t -A`;
const SODA_PAGE_SIZE = 10_000;
const SQL_ROWS_PER_BATCH = 2_000;   // rows per INSERT statement (temp file → psql)
const START_YEAR = 2016;

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const sinceArg = args.find((a) => a.startsWith("--since=") || a === "--since");
const SINCE_YEAR = sinceArg
  ? parseInt(sinceArg.includes("=") ? sinceArg.split("=")[1] : args[args.indexOf("--since") + 1], 10)
  : START_YEAR;

// ─── Types ───────────────────────────────────────────────────────────────────

interface MeetingRecord {
  id?: string;                         // SODA row id (unique key)
  data?: string;                        // ISO datetime of meeting
  nom_i_cognoms?: string;               // official's full name
  c_rrec?: string;                      // official's role
  departament?: string;
  unitat_org_nica?: string;
  tipologia?: string;                   // 'ALT CARREC' | 'SUBDIRECCIO...'
  grup_d_inter_s?: string;              // free-text interest group name
  nom_registre_grup_inter_s?: string;  // registry label
  n_mero_de_rgi?: string;              // RGI code (numeric string or full ID)
  inscripci_al_rgi?: string;           // 'Inscrit' | other
  activitat?: string;                  // 'Reunió' | 'Acte' | 'Dinar' | ...
  tema?: string;                        // topic (free text)
  [key: string]: string | undefined;
}

interface ParsedMeeting {
  id: string;
  entityId: string | null;
  rgiCode: string | null;
  meetingDate: string | null;
  officialName: string;
  officialRole: string | null;
  department: string | null;
  orgUnit: string | null;
  tipologia: string | null;
  interestGroup: string | null;
  meetingType: string | null;
  topic: string | null;
}

// ─── RGI code normalization ───────────────────────────────────────────────────

/**
 * Normalize n_mero_de_rgi to a short numeric string for joining with lobby_rgi_code.
 * Handles both formats:
 *   "533"                              → "533"
 *   "PRE_2026_EXP_REGI_GINTER000181"  → "181"
 * Returns null for unrecognized formats or empty input.
 */
function normalizeRgiCode(code: string | null | undefined): string | null {
  const trimmed = code?.trim();
  if (!trimmed) return null;

  // Long format: extract trailing numeric part after GINTER
  const longMatch = trimmed.match(/GINTER0*(\d+)$/);
  if (longMatch) return longMatch[1];

  // Short format: plain numeric string
  if (/^\d+$/.test(trimmed)) return trimmed;

  return null; // unrecognized format
}

// ─── SQL helpers ─────────────────────────────────────────────────────────────

function esc(s: string | null | undefined): string {
  return sqlStr(s);
}

function escDate(s: string | null | undefined): string {
  if (!s?.trim()) return "NULL";
  // Accept ISO datetimes: "2023-01-15T10:00:00.000" → keep as-is
  const cleaned = s.trim().replace(/T(\d{2}:\d{2}:\d{2}).*$/, "T$1");
  return `'${cleaned}'`;
}

// ─── Fetch by year chunks ─────────────────────────────────────────────────────

async function fetchMeetingsByYear(year: number): Promise<MeetingRecord[]> {
  const from = `${year}-01-01T00:00:00.000`;
  const to   = `${year + 1}-01-01T00:00:00.000`;
  const allRecords: MeetingRecord[] = [];
  let offset = 0;

  while (true) {
    const batch = await fetchSodaPage<MeetingRecord>(DATASET_ID, {
      $where: `data>='${from}' AND data<'${to}'`,
      $limit: SODA_PAGE_SIZE,
      $offset: offset,
      $order: "id",
    });

    allRecords.push(...batch);
    if (batch.length < SODA_PAGE_SIZE) break;
    offset += batch.length;
  }

  return allRecords;
}

// ─── DB bulk upsert (temp file → psql) ───────────────────────────────────────

function upsertMeetings(meetings: ParsedMeeting[], dryRun: boolean): void {
  if (dryRun) {
    console.log(`  [DRY-RUN] Would upsert ${meetings.length} meeting records.`);
    if (meetings.length > 0) {
      const m = meetings[0];
      console.log(`    Sample: id=${m.id} entity_id=${m.entityId ?? "NULL"} date=${m.meetingDate ?? "NULL"}`);
    }
    return;
  }

  for (let i = 0; i < meetings.length; i += SQL_ROWS_PER_BATCH) {
    const chunk = meetings.slice(i, i + SQL_ROWS_PER_BATCH);

    const values = chunk.map((m) => `(
  ${esc(m.id)},
  ${m.entityId ? `'${m.entityId}'` : "NULL"},
  ${esc(m.rgiCode)},
  ${escDate(m.meetingDate)},
  ${esc(m.officialName)},
  ${esc(m.officialRole)},
  ${esc(m.department)},
  ${esc(m.orgUnit)},
  ${esc(m.tipologia)},
  ${esc(m.interestGroup)},
  ${esc(m.meetingType)},
  ${esc(m.topic)}
)`).join(",\n");

    const sql = `
INSERT INTO lobby_meetings
  (id, entity_id, rgi_code, meeting_date, official_name, official_role,
   department, org_unit, tipologia, interest_group, meeting_type, topic)
VALUES
${values}
ON CONFLICT (id) DO UPDATE SET
  entity_id      = EXCLUDED.entity_id,
  rgi_code       = EXCLUDED.rgi_code,
  meeting_date   = EXCLUDED.meeting_date,
  official_name  = EXCLUDED.official_name,
  official_role  = EXCLUDED.official_role,
  department     = EXCLUDED.department,
  org_unit       = EXCLUDED.org_unit,
  tipologia      = EXCLUDED.tipologia,
  interest_group = EXCLUDED.interest_group,
  meeting_type   = EXCLUDED.meeting_type,
  topic          = EXCLUDED.topic;
`;

    const tmpFile = path.join(os.tmpdir(), `lobby_meetings_${Date.now()}.sql`);
    try {
      fs.writeFileSync(tmpFile, sql);
      execSync(`cat "${tmpFile}" | ${PSQL}`, {
        stdio: ["pipe", "pipe", "pipe"],
        maxBuffer: 100 * 1024 * 1024,
      });
    } catch (e: any) {
      const stderr = e.stderr?.toString().trim() || "";
      if (stderr && !stderr.includes("NOTICE") && !stderr.includes("duplicate key")) {
        console.error(`  SQL error (batch ${Math.floor(i / SQL_ROWS_PER_BATCH) + 1}): ${stderr.substring(0, 300)}`);
      }
    } finally {
      try { fs.unlinkSync(tmpFile); } catch {}
    }

    const done = Math.min(i + SQL_ROWS_PER_BATCH, meetings.length);
    console.log(`  Progress: ${done}/${meetings.length} rows`);
  }
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("=== Lobby Meetings Sync ===");
  console.log(`Dataset: ${DATASET_ID} | Dry-run: ${DRY_RUN} | Since year: ${SINCE_YEAR}`);

  // ── 1. Load entity RGI code map from DB ───────────────────────────────────
  console.log("\n[1/3] Loading entity RGI codes from DB…");

  const { execSync: exec2 } = await import("child_process");
  const rgiCodeResult = exec2(
    `docker exec ${DB_CONTAINER} psql -U postgres -t -A -F '|' -c "SELECT id, lobby_rgi_code FROM entities WHERE lobby_rgi_code IS NOT NULL AND is_lobby = TRUE;"`,
    { encoding: "utf-8", maxBuffer: 50 * 1024 * 1024 }
  ).trim();

  const entityByRgiCode = new Map<string, string>(); // rgi_code → entity UUID
  if (rgiCodeResult) {
    for (const line of rgiCodeResult.split("\n").filter(Boolean)) {
      const [id, rgiCode] = line.split("|");
      if (id && rgiCode) entityByRgiCode.set(rgiCode.trim(), id.trim());
    }
  }
  console.log(`  Entities with RGI code: ${entityByRgiCode.size}`);

  // ── 2. Fetch meetings by year chunk ───────────────────────────────────────
  console.log("\n[2/3] Fetching meetings from SODA API by year…");

  const currentYear = new Date().getFullYear();
  const allMeetings: MeetingRecord[] = [];
  const failedYears: number[] = [];

  for (let year = SINCE_YEAR; year <= currentYear; year++) {
    try {
      const yearRecords = await fetchMeetingsByYear(year);
      allMeetings.push(...yearRecords);
      console.log(`  ${year}: ${yearRecords.length} records (total: ${allMeetings.length})`);
    } catch (err) {
      console.error(`  ${year}: FAILED — ${(err as Error).message}`);
      failedYears.push(year);
    }
  }

  if (failedYears.length > 0) {
    console.warn(`  WARNING: Failed to fetch years: ${failedYears.join(", ")}`);
  }

  console.log(`  Total fetched: ${allMeetings.length} meeting records`);

  // ── 3. Parse and match meetings to entities ───────────────────────────────
  console.log("\n[3/3] Parsing, matching, and upserting…");

  let withEntityId = 0;
  let withoutEntityId = 0;
  let skippedNoId = 0;

  const parsed: ParsedMeeting[] = [];

  for (const record of allMeetings) {
    if (!record.id) {
      skippedNoId++;
      continue;
    }

    const rgiCode = normalizeRgiCode(record.n_mero_de_rgi);
    const entityId = rgiCode ? (entityByRgiCode.get(rgiCode) ?? null) : null;

    if (entityId) withEntityId++;
    else withoutEntityId++;

    const officialName = record.nom_i_cognoms?.trim();
    if (!officialName) {
      // Skip records with no official name (can't be stored — NOT NULL constraint)
      skippedNoId++;
      continue;
    }

    parsed.push({
      id: record.id,
      entityId,
      rgiCode,
      meetingDate: record.data ?? null,
      officialName,
      officialRole: record.c_rrec?.trim() ?? null,
      department: record.departament?.trim() ?? null,
      orgUnit: record.unitat_org_nica?.trim() ?? null,
      tipologia: record.tipologia?.trim() ?? null,
      interestGroup: record.grup_d_inter_s?.trim() ?? null,
      meetingType: record.activitat?.trim() ?? null,
      topic: record.tema?.trim() ?? null,
    });
  }

  console.log(`  Parsed: ${parsed.length} valid records`);
  console.log(`  With entity match: ${withEntityId} | Without: ${withoutEntityId}`);
  if (skippedNoId > 0) console.log(`  Skipped (no id/name): ${skippedNoId}`);

  upsertMeetings(parsed, DRY_RUN);

  // ── Summary ───────────────────────────────────────────────────────────────
  if (!DRY_RUN) {
    const countResult = exec2(
      `docker exec ${DB_CONTAINER} psql -U postgres -t -A -c "SELECT COUNT(*), COUNT(DISTINCT entity_id) FROM lobby_meetings;"`,
      { encoding: "utf-8" }
    ).trim();
    console.log(`\n=== DB Verification ===`);
    console.log(`  lobby_meetings total|distinct_entities: ${countResult}`);
  }

  if (failedYears.length > 0) {
    console.warn(`\nWARNING: Failed years — re-run with --since=${failedYears[0]}`);
  }
  console.log(DRY_RUN ? "\nDRY RUN complete — no DB changes." : "\nSync complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
