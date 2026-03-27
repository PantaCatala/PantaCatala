#!/bin/bash
# =============================================================================
# sync-to-supabase-cloud.sh
#
# Sincronitza la DB local (Docker) a Supabase Cloud.
# Source of truth: LOCAL. Target: Supabase Cloud (preview o prod).
#
# PREREQUISITS:
#   - Docker amb supabase_db_Menjometre corrent
#   - VPN desactivada (millora velocitat 5-10x)
#   - Connexió DIRECTA a Supabase (no pooler)
#
# ÚS:
#   ./scripts/sync-to-supabase-cloud.sh preview   # sync a preview
#   ./scripts/sync-to-supabase-cloud.sh preview --dry-run  # només export, no upload
#
# TEMPS ESTIMAT: ~2h (grants és el bottleneck: 19.5M rows, ~800MB/chunk × 20)
# =============================================================================

set -euo pipefail

# --- Config ---
ENV="${1:-}"
DRY_RUN="${2:-}"
CONTAINER="supabase_db_Menjometre"
EXPORT_DIR="/tmp/supabase-sync-export"
CHUNK_SIZE=1000000  # 1M rows per chunk for grants

# --- Connection strings ---
case "$ENV" in
  preview)
    DB_HOST="db.acicseqzbomwrxqivwve.supabase.co"
    DB_PASS='QTUgdpdeMaaP&Q4&v5'
    ;;
  production)
    DB_HOST="db.tbldkmovjnndtlvmsihj.supabase.co"
    echo "⚠️  PRODUCCIÓ! Estàs segur? (ctrl+c per cancel·lar)"
    read -p "Escriu 'PRODUCCIÓ' per confirmar: " confirm
    [ "$confirm" != "PRODUCCIÓ" ] && echo "Cancel·lat." && exit 1
    DB_PASS='XXXXXX'  # mai hardcoded, usar .env.staging
    ;;
  *)
    echo "Ús: $0 <preview|production> [--dry-run]"
    exit 1
    ;;
esac

export PGPASSWORD="$DB_PASS"
PSQL_REMOTE="psql -h $DB_HOST -U postgres -d postgres"

# --- Columnes a excloure per taula ---
# embedding (vector buit), search_vector es pot incloure
GRANTS_COLS=$(docker exec $CONTAINER psql -U postgres -t -c "
  SELECT string_agg(column_name, ', ' ORDER BY ordinal_position)
  FROM information_schema.columns
  WHERE table_name = 'grants' AND column_name NOT IN ('embedding');
" | tr -d ' \n')

# --- Helpers ---
log() { echo "$(date +%H:%M:%S) $1"; }
export_table() {
  local tbl=$1
  local extra=${2:-""}  # extra SQL like "WHERE ..." or "ORDER BY id"
  docker exec $CONTAINER psql -U postgres -c \
    "\COPY (SELECT * FROM public.$tbl $extra) TO STDOUT WITH (FORMAT csv, HEADER true)" \
    > "$EXPORT_DIR/${tbl}.csv"
  local rows=$(($(wc -l < "$EXPORT_DIR/${tbl}.csv") - 1))
  log "  Exported $tbl: $rows rows"
}

upload_table() {
  local tbl=$1
  local file="$EXPORT_DIR/${tbl}.csv"
  [ -f "$file" ] || return
  local rows=$(($(wc -l < "$file") - 1))
  [ $rows -le 0 ] && return
  log "  Uploading $tbl ($rows rows)..."
  $PSQL_REMOTE -c "SET statement_timeout = '0'" \
    -c "\COPY public.$tbl FROM '$file' WITH (FORMAT csv, HEADER true)"
  log "  $tbl DONE"
}

# =============================================================================
# FASE 1: EXPORT
# =============================================================================
log "=== FASE 1: EXPORT de local ==="
rm -rf "$EXPORT_DIR"
mkdir -p "$EXPORT_DIR"

# Taules petites (dependency order)
SMALL_TABLES=(
  territorial_mapping
  governments
  entities
  party_scores
  politicians
  politician_positions
  political_conflicts
  political_declarations
  political_efecte_carrec
  entity_connections
  executive_compensations
  convenis
  borme_companies
  borme_person_summary
  borme_admin_spans
  entity_merge_log
  person_entity_roles
  persons
  slug_redirects
  budget_transfers
  entity_yearly_stats
)

for tbl in "${SMALL_TABLES[@]}"; do
  export_table "$tbl"
done

# Contracts (1.5M, single chunk)
export_table "contracts" "ORDER BY id"

# Grants (19.5M, chunked) — sense embedding
log "  Exporting grants (chunked, $CHUNK_SIZE rows/chunk)..."
local_grants=$(docker exec $CONTAINER psql -U postgres -t -c "SELECT COUNT(*) FROM grants;" | tr -d ' ')
num_chunks=$(( (local_grants + CHUNK_SIZE - 1) / CHUNK_SIZE ))
log "  $local_grants grants → $num_chunks chunks"

for i in $(seq 0 $((num_chunks - 1))); do
  OFFSET=$((i * CHUNK_SIZE))
  docker exec $CONTAINER psql -U postgres -c \
    "\COPY (SELECT $GRANTS_COLS FROM public.grants ORDER BY id OFFSET $OFFSET LIMIT $CHUNK_SIZE) TO STDOUT WITH (FORMAT csv, HEADER true)" \
    > "$EXPORT_DIR/grants_chunk_${i}.csv"
  rows=$(($(wc -l < "$EXPORT_DIR/grants_chunk_${i}.csv") - 1))
  log "  grants chunk $i: $rows rows"
done

log "=== EXPORT COMPLETAT ==="

[ "$DRY_RUN" = "--dry-run" ] && log "DRY RUN: no s'ha pujat res." && exit 0

# =============================================================================
# FASE 2: TRUNCATE REMOT
# =============================================================================
log "=== FASE 2: TRUNCATE remot ==="
$PSQL_REMOTE -c "
SET statement_timeout = '0';
-- Children first
TRUNCATE
  budget_transfers, entity_yearly_stats, political_efecte_carrec,
  political_declarations, political_conflicts, politician_positions,
  politicians, party_scores, entity_connections, executive_compensations,
  entity_merge_log, person_entity_roles, persons, convenis,
  borme_admin_spans, borme_companies, borme_person_summary, borme_import_log,
  slug_redirects, data_sync_log, whistleblower_reports,
  _backup_entities, _backup_positions_dedup, _backup_positions_dedup_7day,
  entity_financials_yearly
CASCADE;
TRUNCATE contracts CASCADE;
TRUNCATE grants CASCADE;
TRUNCATE entities CASCADE;
TRUNCATE territorial_mapping CASCADE;
TRUNCATE governments CASCADE;
"
log "TRUNCATE COMPLETAT"

# =============================================================================
# FASE 3: DROP INDEXES (grants + contracts)
# =============================================================================
log "=== FASE 3: DROP INDEXES ==="

# Save index definitions
$PSQL_REMOTE -t -c "
  SELECT indexdef || ';' FROM pg_indexes
  WHERE schemaname = 'public' AND tablename IN ('grants','contracts') AND indexname NOT LIKE '%_pkey';
" > "$EXPORT_DIR/indexes_to_recreate.sql"

# Drop
$PSQL_REMOTE -t -c "
  SELECT 'DROP INDEX IF EXISTS public.' || indexname || ';'
  FROM pg_indexes WHERE schemaname = 'public' AND tablename IN ('grants','contracts') AND indexname NOT LIKE '%_pkey';
" | $PSQL_REMOTE

log "INDEXES DROPEJATS"

# =============================================================================
# FASE 4: UPLOAD
# =============================================================================
log "=== FASE 4: UPLOAD ==="

# 4a. Taules petites (parents first)
for tbl in "${SMALL_TABLES[@]}"; do
  upload_table "$tbl"
done

# 4b. Contracts
upload_table "contracts"

# 4c. Grants (chunked)
log "  Uploading grants chunks..."
for i in $(seq 0 $((num_chunks - 1))); do
  FILE="$EXPORT_DIR/grants_chunk_${i}.csv"
  [ -f "$FILE" ] || continue
  rows=$(($(wc -l < "$FILE") - 1))
  [ $rows -le 0 ] && continue
  log "  grants chunk $i ($rows rows)..."
  $PSQL_REMOTE -c "SET statement_timeout = '0'" \
    -c "\COPY public.grants($GRANTS_COLS) FROM '$FILE' WITH (FORMAT csv, HEADER true)"
  log "  grants chunk $i DONE"
done

# =============================================================================
# FASE 5: RECREATE INDEXES + ANALYZE
# =============================================================================
log "=== FASE 5: RECREATE INDEXES ==="
while IFS= read -r line; do
  [ -z "$(echo "$line" | tr -d ' ')" ] && continue
  log "  Creating index..."
  $PSQL_REMOTE -c "SET statement_timeout = '0'; $line"
done < "$EXPORT_DIR/indexes_to_recreate.sql"

log "ANALYZE..."
$PSQL_REMOTE -c "SET statement_timeout = '0'; ANALYZE;"

log "REFRESH MATERIALIZED VIEWS..."
$PSQL_REMOTE -c "SET statement_timeout = '0'; REFRESH MATERIALIZED VIEW homepage_stats_mv;" 2>/dev/null || true

# =============================================================================
# FASE 6: VERIFICACIÓ
# =============================================================================
log "=== FASE 6: VERIFICACIÓ ==="

echo "--- LOCAL ---"
docker exec $CONTAINER psql -U postgres -c "
SELECT 'entities' as t, COUNT(*) FROM entities
UNION ALL SELECT 'grants', COUNT(*) FROM grants
UNION ALL SELECT 'contracts', COUNT(*) FROM contracts
UNION ALL SELECT 'budget_transfers', COUNT(*) FROM budget_transfers
UNION ALL SELECT 'entity_yearly_stats', COUNT(*) FROM entity_yearly_stats
UNION ALL SELECT 'politicians', COUNT(*) FROM politicians
UNION ALL SELECT 'party_scores', COUNT(*) FROM party_scores
UNION ALL SELECT 'territorial_mapping', COUNT(*) FROM territorial_mapping
ORDER BY 1;
"

echo "--- REMOT ---"
$PSQL_REMOTE -c "SET statement_timeout = '0';
SELECT 'entities' as t, COUNT(*) FROM entities
UNION ALL SELECT 'grants', COUNT(*) FROM grants
UNION ALL SELECT 'contracts', COUNT(*) FROM contracts
UNION ALL SELECT 'budget_transfers', COUNT(*) FROM budget_transfers
UNION ALL SELECT 'entity_yearly_stats', COUNT(*) FROM entity_yearly_stats
UNION ALL SELECT 'politicians', COUNT(*) FROM politicians
UNION ALL SELECT 'party_scores', COUNT(*) FROM party_scores
UNION ALL SELECT 'territorial_mapping', COUNT(*) FROM territorial_mapping
ORDER BY 1;
"

echo "--- SPOT CHECKS ---"
$PSQL_REMOTE -c "SELECT name FROM entities WHERE slug = 'CORP-CAT-DE-MITJANS-AUDIOVISUALS-SA';"
$PSQL_REMOTE -c "SELECT COUNT(*) as orphan_grants FROM grants g LEFT JOIN entities e ON g.entity_id = e.id WHERE g.entity_id IS NOT NULL AND e.id IS NULL;"

log "=== SYNC COMPLETAT ==="
