#!/usr/bin/env bash
# Download BORME PDFs for all provinces, 4 at a time in parallel.
# Catalan provinces (08,17,25,43) are skipped if already cached.
# Usage: bash scripts/borme/download-parallel.sh [--start=2020-01-01]

set -euo pipefail
cd "$(dirname "$0")/../.."

START="${1:---start=2020-01-01}"
LOGDIR="data/borme/logs"
mkdir -p "$LOGDIR"

# All 46 non-Catalan provinces ordered by priority (Madrid first, then by pop)
PROVINCES=(28 46 41 03 29 30 48 15 35 38 50 36 33 07 11 20 18 39 47 04 45 31 14 21 13 12 23 06 37 01 27 10 24 09 02 32 19 22 16 34 49 05 40 44 42 51 52)

PARALLEL=4
batch=()

for prov in "${PROVINCES[@]}"; do
  echo "[$(date +%H:%M:%S)] Starting province $prov..."
  python3 scripts/borme/download-and-parse.py --province="$prov" "$START" \
    > "$LOGDIR/${prov}.log" 2>&1 &
  batch+=($!)

  if [ ${#batch[@]} -ge $PARALLEL ]; then
    wait "${batch[@]}"
    batch=()
  fi
done

# Wait for remaining
if [ ${#batch[@]} -gt 0 ]; then
  wait "${batch[@]}"
fi

echo "All provinces complete. Check $LOGDIR/ for per-province logs."
