#!/usr/bin/env bash
# Menjometre Staging CLI helper
#
# Usage:
#   ./scripts/staging.sh sync            # pg_dump prod → pg_restore staging
#   ./scripts/staging.sh migrate <file>  # Apply migration SQL to staging
#   ./scripts/staging.sh verify          # Run verify-stats + verify-raisc against staging
#   ./scripts/staging.sh psql            # Open psql shell to staging
#   ./scripts/staging.sh status          # Table row counts

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Load staging env
if [[ ! -f "$PROJECT_DIR/.env.staging" ]]; then
  echo "ERROR: .env.staging not found. Create it first."
  exit 1
fi

# Parse env file safely (handles special chars in passwords)
while IFS='=' read -r key value; do
  [[ -z "$key" || "$key" =~ ^# ]] && continue
  export "$key=$value"
done < "$PROJECT_DIR/.env.staging"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL not set in .env.staging"
  exit 1
fi

echo -e "\033[33m[STAGING]\033[0m → ${NEXT_PUBLIC_SUPABASE_URL:-$DATABASE_URL}"
echo ""

CMD="${1:-help}"
shift || true

case "$CMD" in
  sync)
    echo "Syncing prod → staging via pg_dump/pg_restore..."
    "$SCRIPT_DIR/sync-staging.sh"
    ;;

  migrate)
    if [[ $# -lt 1 ]]; then
      echo "Usage: ./scripts/staging.sh migrate <migration-file.sql>"
      exit 1
    fi
    FILE="$1"
    if [[ ! -f "$FILE" ]]; then
      echo "ERROR: File not found: $FILE"
      exit 1
    fi
    echo "Applying migration to STAGING: $FILE"
    psql "$DATABASE_URL" < "$FILE"
    echo "Done."
    ;;

  verify)
    echo "Running verify-stats against staging..."
    npx tsx "$SCRIPT_DIR/verify-stats.ts" --env=staging
    echo ""
    echo "Running verify-raisc against staging..."
    npx tsx "$SCRIPT_DIR/verify-raisc.ts" --env=staging
    ;;

  psql)
    echo "Opening psql shell to staging..."
    psql "$DATABASE_URL"
    ;;

  status)
    echo "Table row counts on staging:"
    psql "$DATABASE_URL" -t -A <<'SQL'
SELECT schemaname || '.' || relname AS table,
       n_live_tup AS rows
FROM pg_stat_user_tables
WHERE schemaname = 'public'
ORDER BY n_live_tup DESC;
SQL
    ;;

  help|*)
    echo "Usage: ./scripts/staging.sh <command>"
    echo ""
    echo "Commands:"
    echo "  sync            Sync production data to staging (pg_dump/pg_restore)"
    echo "  migrate <file>  Apply a migration SQL file to staging"
    echo "  verify          Run verify-stats + verify-raisc against staging"
    echo "  psql            Open interactive psql shell to staging"
    echo "  status          Show table row counts on staging"
    ;;
esac
