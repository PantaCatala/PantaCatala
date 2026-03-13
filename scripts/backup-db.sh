#!/usr/bin/env bash
# Backup local Supabase Postgres database
# Usage: ./scripts/backup-db.sh [--keep N]
#   --keep N  Number of backups to retain (default: 5)

set -euo pipefail

CONTAINER="supabase_db_Menjometre"
BACKUP_DIR="$(cd "$(dirname "$0")/.." && pwd)/backups"
KEEP=5

while [[ $# -gt 0 ]]; do
  case "$1" in
    --keep) KEEP="$2"; shift 2 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

mkdir -p "$BACKUP_DIR"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
FILENAME="menjometre_${TIMESTAMP}.dump"
FILEPATH="${BACKUP_DIR}/${FILENAME}"

echo "Backing up to ${FILEPATH}..."
docker exec "$CONTAINER" pg_dump -U postgres -Fc > "$FILEPATH"

SIZE=$(du -h "$FILEPATH" | cut -f1)
echo "Done — ${SIZE} (${FILEPATH})"

# Rotate: keep only the most recent N backups
BACKUPS=($(ls -1t "$BACKUP_DIR"/menjometre_*.dump 2>/dev/null))
if [[ ${#BACKUPS[@]} -gt $KEEP ]]; then
  for OLD in "${BACKUPS[@]:$KEEP}"; do
    echo "Removing old backup: $(basename "$OLD")"
    rm "$OLD"
  done
fi

echo "Backups retained: $(ls -1 "$BACKUP_DIR"/menjometre_*.dump | wc -l | tr -d ' ')/${KEEP}"
