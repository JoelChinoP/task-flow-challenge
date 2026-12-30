#!/bin/sh
# Creates the local passwords on first boot and gives each service a volume with only its own.
# Existing values are kept, so restarts never lock services out of their data.
set -eu
umask 077
cd /secrets
mkdir -p tasks-db analytics-db rabbitmq api worker

secret() { # secret <file>: create once, then print
  [ -s "$1" ] || { openssl rand -hex 32 >"$1.tmp" && mv "$1.tmp" "$1"; }
  cat "$1"
}

tasks_db=$(secret tasks-db/password)
analytics_db=$(secret analytics-db/password)
api_mq=$(secret rabbitmq/api_password)
worker_mq=$(secret rabbitmq/worker_password)
secret api/jwt_secret >/dev/null

printf '%s' "postgresql://taskflow_api:${tasks_db}@tasks-db:5432/tasks" >api/database_url
printf '%s' "amqp://taskflow_api:${api_mq}@rabbitmq:5672/taskflow" >api/amqp_url
printf '%s' "postgresql+asyncpg://taskflow_worker:${analytics_db}@analytics-db:5432/analytics" >worker/database_url
printf '%s' "amqp://taskflow_worker:${worker_mq}@rabbitmq:5672/taskflow" >worker/amqp_url
sed -e "s|@API_PASSWORD@|${api_mq}|" -e "s|@WORKER_PASSWORD@|${worker_mq}|" \
  /setup/definitions.template.json >rabbitmq/definitions.json

# Numeric ids of the user each container runs as.
own() { chown -R "$2" "$1" && chmod 500 "$1" && chmod 400 "$1"/*; }
own tasks-db 70:70
own analytics-db 70:70
own rabbitmq 100:101
own api 1000:1000
own worker 10001:10001

echo "Local secrets ready"
