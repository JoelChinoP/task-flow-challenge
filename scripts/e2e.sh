#!/usr/bin/env bash
# Browser check against the running stack. Needs playwright-cli and a Chromium-based browser.
#   scripts/e2e.sh                                  http://localhost:8080
#   BASE_URL=http://localhost:9090 scripts/e2e.sh   another address
# On failure the final screen is left in test-results/e2e.png.
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="${BASE_URL:-http://localhost:${WEB_PORT:-8080}}"
SESSION="${E2E_SESSION:-taskflow-e2e}"

command -v playwright-cli >/dev/null || { echo "playwright-cli is not installed" >&2; exit 1; }
browser() { playwright-cli -s="$SESSION" "$@"; }

trap 'browser close >/dev/null 2>&1 || true' EXIT
opened=$(browser open "$BASE") || { printf '%s\n' "$opened" >&2; exit 1; }

if ! browser --raw run-code --filename=scripts/e2e.js; then
  mkdir -p test-results
  browser screenshot --filename=test-results/e2e.png || true
  exit 1
fi
