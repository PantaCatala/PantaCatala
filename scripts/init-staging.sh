#!/usr/bin/env bash
# Initialize staging database from local Docker DB.
#
# Phase 1: Apply all migrations (schema + RLS + functions)
# Phase 2: Dump data from local, restore to staging
#          - Excludes search_vector and embedding columns from grants (unused, ~1.7 GB saved)
# Phase 3: Refresh materialized views
# Phase 4: Verify row counts
#
# Usage: ./scripts/init-staging.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_DIR="$PROJECT_DIR/backups"
CONTAINER="supabase_db_Menjometre"

mkdir -p "$BACKUP_DIR"

# Load staging DATABASE_URL
if [[ ! -f "$PROJECT_DIR/.env.staging" ]]; then
  echo "ERROR: .env.staging not found."
  exit 1
fi

STAGING_URL=$(grep -E '^DATABASE_URL=' "$PROJECT_DIR/.env.staging" | head -1 | sed 's/^DATABASE_URL=//')

if [[ -z "$STAGING_URL" ]]; then
  echo "ERROR: DATABASE_URL not set in .env.staging"
  exit 1
fi

echo -e "\033[33m=== Initialize Staging DB from Local ===\033[0m"
echo ""
echo "  Source: local Docker ($CONTAINER)"
echo "  Target: staging (pooler)"
echo ""

# Test connections
echo "Testing connections..."
docker exec "$CONTAINER" psql -U postgres -t -A -c "SELECT 'local OK'" 2>/dev/null || {
  echo "ERROR: Cannot connect to local Docker DB. Is it running?"
  exit 1
}
psql "$STAGING_URL" -t -A -c "SELECT 'staging OK'" 2>/dev/null || {
  echo "ERROR: Cannot connect to staging DB. Check .env.staging"
  exit 1
}
echo "  Both connections OK."
echo ""

# ============================================================
# Phase 0: Truncate staging data (for re-initialization)
# ============================================================
echo -e "\033[33mPhase 0: Truncating staging tables...\033[0m"
psql "$STAGING_URL" -c "
  TRUNCATE entities, grants, contracts, entity_yearly_stats,
    entity_connections, convenis, borme_companies,
    entity_financials_yearly, executive_compensations,
    person_entity_roles, persons, politicians,
    territorial_mapping, entity_merge_log, data_sync_log,
    whistleblower_reports CASCADE;
" 2>/dev/null || echo "  WARN: Some tables may not exist yet (first init)"
echo "  Staging tables truncated."
echo ""

# ============================================================
# Phase 1: Apply migrations
# ============================================================
echo -e "\033[33mPhase 1: Applying migrations to staging...\033[0m"

MIGRATION_DIR="$PROJECT_DIR/supabase/migrations"
APPLIED=0
FAILED=0

# Only process files without spaces in names (skip duplicate " 2.sql" / " 3.sql" files)
for f in "$MIGRATION_DIR"/*.sql; do
  basename_f="$(basename "$f")"
  # Skip files with spaces (duplicates like "file 2.sql", "file 3.sql")
  if [[ "$basename_f" == *" "* ]]; then
    continue
  fi
  echo -n "  $basename_f ... "
  if psql "$STAGING_URL" -v ON_ERROR_STOP=0 < "$f" > /dev/null 2>&1; then
    echo "OK"
    ((APPLIED++))
  else
    echo "WARN (may be harmless)"
    ((FAILED++))
  fi
done

echo "  Applied: $APPLIED, Warnings: $FAILED"
echo ""

# ============================================================
# Phase 2: Dump & restore data
# ============================================================
echo -e "\033[33mPhase 2: Dumping and restoring data...\033[0m"

# 2a: Dump all tables EXCEPT grants (pg_dump handles these fine)
echo "  Step 2a: Dumping non-grants tables..."
DUMP_FILE="$BACKUP_DIR/staging_init_no_grants.dump"

docker exec "$CONTAINER" pg_dump -U postgres \
  --schema=public \
  --data-only \
  --format=custom \
  --compress=6 \
  --no-owner \
  --no-privileges \
  --exclude-table=grants \
  > "$DUMP_FILE" 2>/dev/null

DUMP_SIZE=$(du -h "$DUMP_FILE" | cut -f1)
echo "  Dump: $DUMP_SIZE"

echo "  Restoring non-grants tables to staging..."
pg_restore "$STAGING_URL" \
  --schema=public \
  --data-only \
  --no-owner \
  --no-privileges \
  --single-transaction \
  "$DUMP_FILE" 2>/dev/null || {
    echo "  WARN: pg_restore had warnings (often harmless for data-only restores)"
  }
echo "  Non-grants tables restored."
echo ""

# 2b: Dump grants WITHOUT search_vector and embedding columns
echo "  Step 2b: Dumping grants table (excluding search_vector, embedding)..."
GRANTS_FILE="$BACKUP_DIR/staging_init_grants.csv.gz"

# Columns that exist on BOTH local and staging (excludes: search_vector, embedding, is_credit)
GRANTS_COLUMNS="id,entity_id,cif,amount,department,sub_purpose,purpose,grant_year,grant_date,bdns_code,convocatoria,has_memoria,memoria_url,created_at,source_dataset,entity_slug,raisc_clau,raisc_code,beneficiary_type_code,instrument_type,finalitat_rais,finalitat_publica,administracio,superseded,is_premsa,regulatory_url_ca,regulatory_url_es,grant_description,budget_code,is_state_aid,state_aid_mechanism,eu_reference"

docker exec "$CONTAINER" psql -U postgres -c \
  "COPY (SELECT $GRANTS_COLUMNS FROM grants) TO STDOUT WITH (FORMAT csv, HEADER true)" \
  | gzip > "$GRANTS_FILE"

GRANTS_SIZE=$(du -h "$GRANTS_FILE" | cut -f1)
echo "  Grants dump: $GRANTS_SIZE (compressed CSV)"

echo "  Restoring grants to staging (this may take 10-30 min)..."
# Disable triggers for faster import, then re-enable
psql "$STAGING_URL" -c "ALTER TABLE grants DISABLE TRIGGER ALL;" 2>/dev/null || true

gunzip -c "$GRANTS_FILE" | psql "$STAGING_URL" -c \
  "COPY grants($GRANTS_COLUMNS) FROM STDIN WITH (FORMAT csv, HEADER true)"

psql "$STAGING_URL" -c "ALTER TABLE grants ENABLE TRIGGER ALL;" 2>/dev/null || true

echo "  Grants restored."
echo ""

# ============================================================
# Phase 3: Refresh materialized views
# ============================================================
echo -e "\033[33mPhase 3: Refreshing materialized views...\033[0m"

MATVIEWS=(
  "homepage_stats_mv"
  "ranking_filter_options_mv"
  "yearly_category_mv"
  "entity_year_range_mv"
  "entity_dept_funding_mv"
  "contract_yearly_stats_mv"
  "mv_finalitat_options"
  "mv_department_options"
  "mv_contract_organ_options"
  "mv_contract_procedure_options"
  "person_stats_mv"
  "mv_grants_entity_filters"
)

for mv in "${MATVIEWS[@]}"; do
  echo -n "  $mv ... "
  if psql "$STAGING_URL" -c "REFRESH MATERIALIZED VIEW $mv;" 2>/dev/null; then
    echo "OK"
  else
    echo "SKIP (may not exist)"
  fi
done
echo ""

# ============================================================
# Phase 4: Verify
# ============================================================
echo -e "\033[33mPhase 4: Verifying row counts...\033[0m"

echo "  Local vs Staging:"
for table in entities grants contracts entity_yearly_stats persons politicians borme_companies territorial_mapping; do
  LOCAL_COUNT=$(docker exec "$CONTAINER" psql -U postgres -t -A -c "SELECT COUNT(*) FROM $table;" 2>/dev/null || echo "?")
  STAGING_COUNT=$(psql "$STAGING_URL" -t -A -c "SELECT COUNT(*) FROM $table;" 2>/dev/null || echo "?")
  MATCH=""
  if [[ "$LOCAL_COUNT" == "$STAGING_COUNT" ]]; then
    MATCH=" ✓"
  else
    MATCH=" ✗"
  fi
  printf "  %-25s local: %12s  staging: %12s %s\n" "$table" "$LOCAL_COUNT" "$STAGING_COUNT" "$MATCH"
done

echo ""

# Cleanup dump files
echo "Cleaning up temporary dump files..."
rm -f "$DUMP_FILE" "$GRANTS_FILE"

echo -e "\033[32m=== Staging Init Complete ===\033[0m"
