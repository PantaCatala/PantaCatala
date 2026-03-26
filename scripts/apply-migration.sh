#!/usr/bin/env bash
# Apply a migration SQL file to a specific environment.
#
# Usage:
#   ./scripts/apply-migration.sh <file.sql> local        # docker exec
#   ./scripts/apply-migration.sh <file.sql> staging       # psql via DATABASE_URL
#   ./scripts/apply-migration.sh <file.sql> production    # psql + explicit confirmation
#
# NEVER runs against production without typing 'yes' explicitly.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONTAINER="supabase_db_Menjometre"

if [[ $# -lt 2 ]]; then
  echo "Usage: ./scripts/apply-migration.sh <file.sql> <local|staging|production>"
  exit 1
fi

FILE="$1"
TARGET="$2"

if [[ ! -f "$FILE" ]]; then
  echo "ERROR: File not found: $FILE"
  exit 1
fi

case "$TARGET" in
  local)
    echo -e "\033[32m[LOCAL]\033[0m Applying: $FILE"
    docker exec -i "$CONTAINER" psql -U postgres < "$FILE"
    echo "Done."
    ;;

  staging)
    if [[ ! -f "$PROJECT_DIR/.env.staging" ]]; then
      echo "ERROR: .env.staging not found."
      exit 1
    fi
    DB_URL=$(grep '^DATABASE_URL=' "$PROJECT_DIR/.env.staging" | cut -d= -f2-)
    echo -e "\033[33m[STAGING]\033[0m Applying: $FILE"
    psql "$DB_URL" < "$FILE"
    echo "Done."
    ;;

  production)
    if [[ ! -f "$PROJECT_DIR/.env.production" ]]; then
      echo "ERROR: .env.production not found."
      exit 1
    fi
    DB_URL=$(grep '^DATABASE_URL=' "$PROJECT_DIR/.env.production" | cut -d= -f2-)
    echo ""
    echo -e "\033[31m╔══════════════════════════════════════════╗\033[0m"
    echo -e "\033[31m║  WARNING: PRODUCTION DATABASE            ║\033[0m"
    echo -e "\033[31m╚══════════════════════════════════════════╝\033[0m"
    echo ""
    echo "  File: $FILE"
    echo "  Target: PRODUCTION"
    echo ""
    read -p "Type 'yes' to proceed: " CONFIRM
    if [[ "$CONFIRM" != "yes" ]]; then
      echo "Aborted."
      exit 0
    fi
    psql "$DB_URL" < "$FILE"
    echo "Done."
    ;;

  *)
    echo "ERROR: Unknown target: $TARGET. Use local|staging|production."
    exit 1
    ;;
esac
