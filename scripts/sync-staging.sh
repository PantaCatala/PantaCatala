#!/usr/bin/env bash
# Sync production data → staging via pg_dump/pg_restore.
#
# Requires:
#   - .env.production with DATABASE_URL (prod)
#   - .env.staging with DATABASE_URL (staging)
#   - psql and pg_dump/pg_restore installed locally
#
# Usage: ./scripts/sync-staging.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_DIR="$PROJECT_DIR/backups"

mkdir -p "$BACKUP_DIR"

# Load environment files
if [[ ! -f "$PROJECT_DIR/.env.production" ]]; then
  echo "ERROR: .env.production not found."
  echo "Create it with: DATABASE_URL=postgresql://postgres.<ref>:<password>@..."
  exit 1
fi

if [[ ! -f "$PROJECT_DIR/.env.staging" ]]; then
  echo "ERROR: .env.staging not found."
  exit 1
fi

# Parse DATABASE_URLs
PROD_DB_URL=$(grep '^DATABASE_URL=' "$PROJECT_DIR/.env.production" | cut -d= -f2-)
STAGING_DB_URL=$(grep '^DATABASE_URL=' "$PROJECT_DIR/.env.staging" | cut -d= -f2-)

if [[ -z "$PROD_DB_URL" ]]; then
  echo "ERROR: DATABASE_URL not found in .env.production"
  exit 1
fi

if [[ -z "$STAGING_DB_URL" ]]; then
  echo "ERROR: DATABASE_URL not found in .env.staging"
  exit 1
fi

# Safety check: refuse if URLs look the same
if [[ "$PROD_DB_URL" == "$STAGING_DB_URL" ]]; then
  echo "ERROR: Production and staging DATABASE_URLs are identical. Aborting."
  exit 1
fi

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
DUMP_FILE="$BACKUP_DIR/staging_sync_${TIMESTAMP}.dump"

echo -e "\033[33m=== Prod → Staging Sync ===\033[0m"
echo ""
echo "  Source (prod):    ${PROD_DB_URL%%@*}@..."
echo "  Target (staging): ${STAGING_DB_URL%%@*}@..."
echo "  Dump file:        $DUMP_FILE"
echo ""

# Confirm
read -p "Continue? (yes/no): " CONFIRM
if [[ "$CONFIRM" != "yes" ]]; then
  echo "Aborted."
  exit 0
fi

# Step 1: pg_dump from production (public schema only, exclude Supabase internal schemas)
echo ""
echo "Step 1: Dumping production (public schema only)..."
pg_dump "$PROD_DB_URL" \
  --schema=public \
  --no-owner \
  --no-privileges \
  --format=custom \
  --verbose \
  > "$DUMP_FILE" 2>&1 || {
    echo "ERROR: pg_dump failed. Check .env.production DATABASE_URL."
    exit 1
  }

DUMP_SIZE=$(du -h "$DUMP_FILE" | cut -f1)
echo "  Dump complete: $DUMP_SIZE"

# Step 2: pg_restore to staging (clean + recreate)
echo ""
echo "Step 2: Restoring to staging (--clean --if-exists)..."
pg_restore "$STAGING_DB_URL" \
  --schema=public \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --single-transaction \
  "$DUMP_FILE" 2>&1 || {
    echo ""
    echo "WARNING: pg_restore completed with warnings (this is often normal for clean restores)."
  }

# Step 3: Verify row counts
echo ""
echo "Step 3: Verifying staging row counts..."
psql "$STAGING_DB_URL" -t -A <<'SQL'
SELECT '  entities: ' || COUNT(*) FROM entities
UNION ALL
SELECT '  grants: ' || COUNT(*) FROM grants
UNION ALL
SELECT '  contracts: ' || COUNT(*) FROM contracts
UNION ALL
SELECT '  entity_yearly_stats: ' || COUNT(*) FROM entity_yearly_stats
UNION ALL
SELECT '  whistleblower_reports: ' || COUNT(*) FROM whistleblower_reports
UNION ALL
SELECT '  politicians: ' || COUNT(*) FROM politicians
UNION ALL
SELECT '  persons: ' || COUNT(*) FROM persons
ORDER BY 1;
SQL

echo ""
echo -e "\033[32m=== Sync Complete ===\033[0m"
echo "Dump saved: $DUMP_FILE"
