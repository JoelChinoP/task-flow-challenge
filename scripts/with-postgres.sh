#!/usr/bin/env bash
# Runs a command against a disposable PostgreSQL, available as TEST_DATABASE_URL.
#   scripts/with-postgres.sh <command> [args]
set -euo pipefail

# A new password each run: nothing to leak, even from a disposable database.
password=$(openssl rand -hex 16)
container=$(docker run --rm --detach --env POSTGRES_PASSWORD="$password" --publish 127.0.0.1::5432 postgres:19.0-alpine)
trap 'docker rm --force "$container" >/dev/null' EXIT
# TCP on purpose: the init phase only listens on the socket.
for _ in $(seq 60); do
  docker exec "$container" pg_isready -q -h 127.0.0.1 -U postgres && break
  sleep 0.5
done

address=$(docker port "$container" 5432/tcp)
export TEST_DATABASE_URL="postgresql://postgres:$password@$address/postgres"
"$@"
