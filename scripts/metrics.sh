#!/usr/bin/env bash
# A read-only snapshot of the two places where task events can accumulate.
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose exec -T postgres psql -X -v ON_ERROR_STOP=1 -U postgres -d tasks -c '
  SELECT count(*) AS outbox_pending,
         coalesce(floor(extract(epoch FROM now() - min(created_at))), 0) AS oldest_pending_seconds
  FROM outbox_events
  WHERE published_at IS NULL;'

docker compose exec -T rabbitmq rabbitmqctl list_queues -p taskflow \
  name messages_ready messages_unacknowledged consumers
