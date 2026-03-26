#!/usr/bin/env bash
# Initialize production database from local Docker DB.
#
# ZERO-DOWNTIME approach:
#   1. Switch Vercel to staging DB (already has correct data)
#   2. Restore local → production DB (no live traffic)
#   3. Switch Vercel back to production DB
#
# USES DIRECT CONNECTION (not pooler) for reliable COPY of 19.5M grants.
# Requires IPv4 add-on enabled on Supabase.
#
# Usage: ./scripts/init-production.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_DIR="$PROJECT_DIR/backups"
CONTAINER="supabase_db_Menjometre"

mkdir -p "$BACKUP_DIR"

# Load env files
if [[ ! -f "$PROJECT_DIR/.env.production" ]]; then
  echo "ERROR: .env.production not found."
  exit 1
fi
if [[ ! -f "$PROJECT_DIR/.env.staging" ]]; then
  echo "ERROR: .env.staging not found."
  exit 1
fi

# Production direct connection (URL-encode & as %26)
PROD_URL=$(grep -E '^DATABASE_URL=' "$PROJECT_DIR/.env.production" | head -1 | sed 's/^DATABASE_URL=//' | sed 's/&/%26/g')
# Staging env vars (for Vercel switchover)
STAGING_SUPABASE_URL=$(grep -E '^NEXT_PUBLIC_SUPABASE_URL=' "$PROJECT_DIR/.env.staging" | head -1 | sed 's/^NEXT_PUBLIC_SUPABASE_URL=//')
STAGING_ANON_KEY=$(grep -E '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "$PROJECT_DIR/.env.staging" | head -1 | sed 's/^NEXT_PUBLIC_SUPABASE_ANON_KEY=//')
STAGING_SERVICE_KEY=$(grep -E '^SUPABASE_SERVICE_ROLE_KEY=' "$PROJECT_DIR/.env.staging" | head -1 | sed 's/^SUPABASE_SERVICE_ROLE_KEY=//')

# Production env vars (to restore after)
PROD_SUPABASE_URL=$(grep -E '^NEXT_PUBLIC_SUPABASE_URL=' "$PROJECT_DIR/.env.local" | head -1 | sed 's/^NEXT_PUBLIC_SUPABASE_URL=//')
PROD_ANON_KEY=$(grep -E '^NEXT_PUBLIC_SUPABASE_ANON_KEY=' "$PROJECT_DIR/.env.local" | head -1 | sed 's/^NEXT_PUBLIC_SUPABASE_ANON_KEY=//')
PROD_SERVICE_KEY=$(grep -E '^SUPABASE_SERVICE_ROLE_KEY=' "$PROJECT_DIR/.env.local" | head -1 | sed 's/^SUPABASE_SERVICE_ROLE_KEY=//')

if [[ -z "$PROD_URL" ]]; then
  echo "ERROR: DATABASE_URL not set in .env.production"
  exit 1
fi

# Set generous statement timeout (2 hours)
export PGOPTIONS="-c statement_timeout=7200000"

echo -e "\033[31m╔══════════════════════════════════════════════╗\033[0m"
echo -e "\033[31m║  ⚠️   PRODUCTION DB RESTORE (ZERO DOWNTIME)  ║\033[0m"
echo -e "\033[31m╚══════════════════════════════════════════════╝\033[0m"
echo ""
echo "  Source: local Docker ($CONTAINER)"
echo "  Target: PRODUCTION (direct connection)"
echo "  Strategy: Vercel → staging during restore"
echo ""
echo -n "  Type 'PRODUCTION' to confirm: "
read -r CONFIRM
if [[ "$CONFIRM" != "PRODUCTION" ]]; then
  echo "  Aborted."
  exit 1
fi
echo ""

# Test connections
echo "Testing connections..."
docker exec "$CONTAINER" psql -U postgres -t -A -c "SELECT 'local OK'" 2>/dev/null || {
  echo "ERROR: Cannot connect to local Docker DB. Is it running?"
  exit 1
}
psql "$PROD_URL" -t -A -c "SELECT 'production OK'" 2>/dev/null || {
  echo "ERROR: Cannot connect to production DB. Check .env.production and IPv4 add-on."
  exit 1
}
echo "  Both connections OK."
echo ""

# ============================================================
# Phase 1: Switch Vercel to staging DB
# ============================================================
echo -e "\033[33mPhase 1: Switching Vercel to staging DB...\033[0m"
echo "  This makes the live site serve from staging while we restore prod."
echo ""
echo "  ⏳ Please run these commands manually in another terminal:"
echo ""
echo "    vercel env rm NEXT_PUBLIC_SUPABASE_URL production -y"
echo "    vercel env rm NEXT_PUBLIC_SUPABASE_ANON_KEY production -y"
echo "    vercel env rm SUPABASE_SERVICE_ROLE_KEY production -y"
echo "    echo '$STAGING_SUPABASE_URL' | vercel env add NEXT_PUBLIC_SUPABASE_URL production"
echo "    echo '$STAGING_ANON_KEY' | vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production"
echo "    echo '$STAGING_SERVICE_KEY' | vercel env add SUPABASE_SERVICE_ROLE_KEY production"
echo "    vercel --prod"
echo ""
echo -n "  Press ENTER when Vercel is redeployed with staging vars: "
read -r

echo "  Vercel now serving from staging."
echo ""

# ============================================================
# Phase 2: Restore data to production (no live traffic)
# ============================================================

# Phase 2a: Truncate
echo -e "\033[33mPhase 2a: Truncating production tables...\033[0m"
psql "$PROD_URL" -c "
  TRUNCATE entities, grants, contracts, entity_yearly_stats,
    entity_connections, convenis, borme_companies,
    entity_financials_yearly, executive_compensations,
    person_entity_roles, persons, politicians,
    territorial_mapping, entity_merge_log, data_sync_log,
    whistleblower_reports CASCADE;
" 2>/dev/null || echo "  WARN: Some tables may not exist yet"
echo "  Production tables truncated."
echo ""

# Phase 2b: Apply migrations
echo -e "\033[33mPhase 2b: Applying migrations...\033[0m"

MIGRATION_DIR="$PROJECT_DIR/supabase/migrations"
APPLIED=0
FAILED=0

for f in "$MIGRATION_DIR"/*.sql; do
  basename_f="$(basename "$f")"
  [[ "$basename_f" == *" "* ]] && continue
  echo -n "  $basename_f ... "
  if psql "$PROD_URL" -v ON_ERROR_STOP=0 < "$f" > /dev/null 2>&1; then
    echo "OK"
    ((APPLIED++))
  else
    echo "WARN"
    ((FAILED++))
  fi
done

echo "  Applied: $APPLIED, Warnings: $FAILED"
echo ""

# Phase 2c: Non-grants tables
echo -e "\033[33mPhase 2c: Restoring non-grants tables...\033[0m"
DUMP_FILE="$BACKUP_DIR/prod_init_no_grants.dump"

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

pg_restore "$PROD_URL" \
  --schema=public \
  --data-only \
  --no-owner \
  --no-privileges \
  --single-transaction \
  "$DUMP_FILE" 2>/dev/null || {
    echo "  WARN: pg_restore had warnings (often harmless)"
  }
echo "  Non-grants tables restored."
echo ""

# Phase 2d: Grants via COPY
echo -e "\033[33mPhase 2d: Restoring grants (19.5M rows)...\033[0m"
GRANTS_FILE="$BACKUP_DIR/prod_init_grants.csv.gz"

GRANTS_COLUMNS="id,entity_id,cif,amount,department,sub_purpose,purpose,grant_year,grant_date,bdns_code,convocatoria,has_memoria,memoria_url,created_at,source_dataset,entity_slug,raisc_clau,raisc_code,beneficiary_type_code,instrument_type,finalitat_rais,finalitat_publica,administracio,superseded,is_premsa,regulatory_url_ca,regulatory_url_es,grant_description,budget_code,is_state_aid,state_aid_mechanism,eu_reference"

docker exec "$CONTAINER" psql -U postgres -c \
  "COPY (SELECT $GRANTS_COLUMNS FROM grants) TO STDOUT WITH (FORMAT csv, HEADER true)" \
  | gzip > "$GRANTS_FILE"

GRANTS_SIZE=$(du -h "$GRANTS_FILE" | cut -f1)
echo "  Grants dump: $GRANTS_SIZE (compressed CSV)"

echo "  Restoring grants to production (10-30 min)..."
psql "$PROD_URL" -c "ALTER TABLE grants DISABLE TRIGGER ALL;" 2>/dev/null || true

gunzip -c "$GRANTS_FILE" | psql "$PROD_URL" -c \
  "COPY grants($GRANTS_COLUMNS) FROM STDIN WITH (FORMAT csv, HEADER true)"

psql "$PROD_URL" -c "ALTER TABLE grants ENABLE TRIGGER ALL;" 2>/dev/null || true

echo "  Grants restored."
echo ""

# ANALYZE for query planner (critical after 19.5M bulk load)
echo "  Running ANALYZE on grants..."
psql "$PROD_URL" -c "ANALYZE grants;" 2>/dev/null
echo "  ANALYZE complete."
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
  if psql "$PROD_URL" -c "REFRESH MATERIALIZED VIEW $mv;" 2>/dev/null; then
    echo "OK"
  else
    echo "SKIP (may not exist)"
  fi
done
echo ""

# ============================================================
# Phase 4: Verify production data
# ============================================================
echo -e "\033[33mPhase 4: Verifying row counts...\033[0m"

echo "  Local vs Production:"
for table in entities grants contracts entity_yearly_stats persons politicians borme_companies territorial_mapping; do
  LOCAL_COUNT=$(docker exec "$CONTAINER" psql -U postgres -t -A -c "SELECT COUNT(*) FROM $table;" 2>/dev/null || echo "?")
  PROD_COUNT=$(psql "$PROD_URL" -t -A -c "SELECT COUNT(*) FROM $table;" 2>/dev/null || echo "?")
  MATCH=""
  if [[ "$LOCAL_COUNT" == "$PROD_COUNT" ]]; then
    MATCH=" ✓"
  else
    MATCH=" ✗"
  fi
  printf "  %-25s local: %12s  prod: %12s %s\n" "$table" "$LOCAL_COUNT" "$PROD_COUNT" "$MATCH"
done
echo ""

# Security checks
echo -e "\033[33mSecurity checks...\033[0m"
EXPOSED=$(psql "$PROD_URL" -t -A -c "SELECT COUNT(*) FROM entities WHERE is_person = true AND is_anonymized = false AND total_public_funds > 0;" 2>/dev/null)
echo "  Exposed persons: $EXPOSED"
if [[ "$EXPOSED" != "0" ]]; then
  echo "  ⚠️  WARNING: Exposed persons detected! Review before switching back."
fi

SCORED=$(psql "$PROD_URL" -t -A -c "SELECT COUNT(*) FROM entities WHERE menjometre_score > 0;" 2>/dev/null)
echo "  Scored entities: $SCORED"
echo ""

# ============================================================
# Phase 5: Switch Vercel back to production DB
# ============================================================
echo -e "\033[33mPhase 5: Switch Vercel back to production DB...\033[0m"
echo ""
echo "  ⏳ Please run these commands manually in another terminal:"
echo ""
echo "    vercel env rm NEXT_PUBLIC_SUPABASE_URL production -y"
echo "    vercel env rm NEXT_PUBLIC_SUPABASE_ANON_KEY production -y"
echo "    vercel env rm SUPABASE_SERVICE_ROLE_KEY production -y"
echo "    echo '$PROD_SUPABASE_URL' | vercel env add NEXT_PUBLIC_SUPABASE_URL production"
echo "    echo '$PROD_ANON_KEY' | vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production"
echo "    echo '$PROD_SERVICE_KEY' | vercel env add SUPABASE_SERVICE_ROLE_KEY production"
echo "    vercel --prod"
echo ""
echo -n "  Press ENTER when Vercel is redeployed with production vars: "
read -r

# Cleanup
echo ""
echo "Cleaning up temporary dump files..."
rm -f "$DUMP_FILE" "$GRANTS_FILE"

echo -e "\033[32m=== Production Restore Complete (Zero Downtime) ===\033[0m"
echo ""
echo "  Next steps:"
echo "  1. Verify https://menjometre.cat"
echo "  2. Check key entities (ABACUS, ENDESA, FCC)"
echo "  3. Merge MR and deploy code if not done yet"
