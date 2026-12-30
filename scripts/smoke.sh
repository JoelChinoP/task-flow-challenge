#!/usr/bin/env bash
# End-to-end check against the running stack. Needs only bash, curl and Docker.
#   scripts/smoke.sh              tasks, reports and isolation between accounts
#   scripts/smoke.sh --recovery   also stops the worker and RabbitMQ, then restores them
set -euo pipefail
cd "$(dirname "$0")/.."

BASE="${BASE_URL:-http://localhost:${WEB_PORT:-8080}}/api/v1"
CONVERGENCE_SECONDS=60
STOPPED=""
BODY="" STATUS=""

restore() { [ -z "$STOPPED" ] || docker compose --progress quiet start "$STOPPED" >/dev/null; }
trap restore EXIT

fail() { printf 'FAIL  %s\n      last response: %s %s\n' "$1" "$STATUS" "$BODY" >&2; exit 1; }
pass() { printf 'ok    %s\n' "$1"; }

# request <token> <method> <path> [json] -> sets STATUS and BODY
request() {
  local token=$1 method=$2 path=$3 response
  local args=(-sS --max-time 20 -X "$method" -w '\n%{http_code}')
  [ -z "$token" ] || args+=(-H "Authorization: Bearer $token")
  [ $# -lt 4 ] || args+=(-H 'Content-Type: application/json' --data "$4")
  response=$(curl "${args[@]}" "$BASE$path")
  STATUS=${response##*$'\n'}
  BODY=${response%$'\n'*}
}

expect() { # expect <status> <description> [text the body must contain]
  [ "$STATUS" = "$1" ] || fail "$2 (expected $1)"
  [ $# -lt 3 ] || [[ $BODY == *"$3"* ]] || fail "$2 (expected body with $3)"
  pass "$2"
}

field() { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p" <<<"$BODY"; }

register() { # register <name> -> prints nothing, sets TOKEN
  request "" POST /auth/register \
    "{\"email\":\"$1-$(date +%s)-$RANDOM@example.com\",\"password\":\"demo-$RANDOM-$RANDOM-$RANDOM\"}"
  expect 201 "register $1"
  TOKEN=$(field accessToken)
}

create() { # create <token> <title> -> sets TASK
  request "$1" POST /tasks "{\"title\":\"$2\"}"
  expect 201 "create task '$2'"
  TASK=$(field id)
}

set_status() { request "$1" PATCH "/tasks/$2" "{\"status\":\"$3\"}"; }

wait_report() { # wait_report <token> <pending> <completed> <description>
  local wanted="\"pendingTasks\":$2,\"completedTasks\":$3," deadline=$((SECONDS + CONVERGENCE_SECONDS))
  while ((SECONDS < deadline)); do
    request "$1" GET /reports/summary
    if [ "$STATUS" = 200 ] && [[ $BODY == *"$wanted"* ]]; then pass "$4"; return; fi
    sleep 1
  done
  fail "$4 (no convergence in ${CONVERGENCE_SECONDS}s, wanted $wanted)"
}

echo "== Tasks and report"
request "" GET /health;                       expect 200 "API healthy"
request "" GET /tasks;                        expect 401 "tasks need a session" UNAUTHENTICATED
register ana; ANA=$TOKEN
request "$ANA" GET /tasks;                    expect 200 "new account starts empty" '"items":[]'
request "$ANA" POST /tasks '{"title":"   "}'; expect 400 "blank title rejected" VALIDATION_ERROR
create "$ANA" "first";  FIRST=$TASK
create "$ANA" "second"; SECOND=$TASK
create "$ANA" "third";  THIRD=$TASK
request "$ANA" GET "/tasks?search=SEC&pageSize=1"; expect 200 "search and page" '"total":1,"counts":{"all":3,'
wait_report "$ANA" 3 0 "report: 3 pending"
[[ $BODY == *'"averageResolutionSeconds":null'* ]] || fail "average is null without completed tasks"
pass "average is null without completed tasks"

request "$ANA" PATCH "/tasks/$SECOND" '{"description":"notes","dueAt":"2027-01-31T17:30:00-05:00"}'
expect 200 "edit details of second" '"dueAt":"2027-01-31T22:30:00.000Z"'
set_status "$ANA" "$FIRST" COMPLETED;         expect 200 "complete first" '"version":2'
set_status "$ANA" "$FIRST" COMPLETED;         expect 200 "completing twice changes nothing" '"version":2'
set_status "$ANA" "$SECOND" COMPLETED;        expect 200 "complete second"
wait_report "$ANA" 1 2 "report: 1 pending, 2 completed"
[[ $BODY =~ \"averageResolutionSeconds\":[0-9] ]] || fail "average is a number"
pass "average is a number"
set_status "$ANA" "$SECOND" PENDING;          expect 200 "reopen second" '"completedAt":null'
wait_report "$ANA" 2 1 "report after reopening: 2 pending, 1 completed"
request "$ANA" DELETE "/tasks/$FIRST";        expect 204 "delete first"
wait_report "$ANA" 2 0 "report after deleting: 2 pending, 0 completed"

echo "== Isolation"
register luis; LUIS=$TOKEN
request "$LUIS" GET /tasks;                   expect 200 "second account sees no tasks" '"items":[]'
set_status "$LUIS" "$THIRD" COMPLETED;        expect 404 "cannot change a foreign task" TASK_NOT_FOUND
request "$LUIS" DELETE "/tasks/$THIRD";       expect 404 "cannot delete a foreign task" TASK_NOT_FOUND
[[ $(field traceId) =~ ^[0-9a-f]{32}$ ]] && pass "errors carry a trace id" || fail "errors carry a trace id"

# The id that Nginx gives a request must reach the worker with its event, not one sent by the client.
# Its own account, so that the figures of the others do not change.
register trace
TRACE=$(curl -sS --max-time 20 -o /dev/null -D - "$BASE/tasks" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -H 'X-Request-Id: sent-by-the-client' --data '{"title":"traced"}' |
  tr -d '\r' | sed -n 's/^[Xx]-[Rr]equest-[Ii]d: //p')
STATUS="" BODY="trace id: $TRACE"
[[ $TRACE =~ ^[0-9a-f]{32}$ ]] || fail "the proxy names each request"
for _ in $(seq "$CONVERGENCE_SECONDS"); do
  docker compose logs --since 5m worker | grep -q "event_processed.*$TRACE" && break
  sleep 1
done
docker compose logs --since 5m worker | grep -q "event_processed.*$TRACE" || fail "the trace id reaches the worker"
pass "the trace id of a request reaches the worker with its event"
wait_report "$LUIS" 0 0 "second account has its own metrics"

if [ "${1:-}" = "--recovery" ]; then
  echo "== Recovery: worker stopped"
  docker compose --progress quiet stop worker >/dev/null; STOPPED=worker
  request "$ANA" GET /reports/summary;        expect 503 "report fails in a controlled way" REPORT_UNAVAILABLE
  set_status "$ANA" "$SECOND" COMPLETED;      expect 200 "tasks still work"
  create "$ANA" "created without worker"
  docker compose --progress quiet start worker >/dev/null; STOPPED=""
  wait_report "$ANA" 2 1 "metrics catch up without duplicates"

  echo "== Recovery: RabbitMQ stopped"
  docker compose --progress quiet stop rabbitmq >/dev/null; STOPPED=rabbitmq
  set_status "$ANA" "$THIRD" COMPLETED;       expect 200 "tasks still work"
  create "$ANA" "created without broker"
  sleep 3
  request "$ANA" GET /reports/summary;        expect 200 "report still answers with the last metrics" '"pendingTasks":2,"completedTasks":1,'
  docker compose --progress quiet start rabbitmq >/dev/null; STOPPED=""
  wait_report "$ANA" 2 2 "outbox delivers what was pending"
fi

echo "All checks passed"
