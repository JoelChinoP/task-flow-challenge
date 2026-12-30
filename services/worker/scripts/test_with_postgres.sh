#!/usr/bin/env bash
# All the tests, including those that need the PostgreSQL in TEST_DATABASE_URL.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
scripts/generate_protos.sh
TEST_DATABASE_URL="postgresql+asyncpg${TEST_DATABASE_URL#postgresql}" uv run pytest "$@"
