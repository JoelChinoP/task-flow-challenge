#!/bin/sh
# Generates local credentials on first boot and hands each service only its own.
# Existing values are kept, so restarts never lock services out of their data.
set -eu
umask 077

secret() { # secret <file>: create once, then print
  [ -s "$1" ] || { openssl rand -hex 32 >"$1.tmp" && mv "$1.tmp" "$1"; }
  cat "$1"
}

put() { # put <file> <value>
  printf '%s' "$2" >"$1.tmp" && mv "$1.tmp" "$1"
}

# RabbitMQ's documented format: base64(salt + sha256(salt + password))
# shellcheck disable=SC2059 # printf's format string is the escaped binary salt, by design
rabbit_hash() {
  salt=$(openssl rand -hex 4)
  salt_bin=$(printf '%s' "$salt" | sed 's/../\\x&/g')
  {
    printf "$salt_bin"
    { printf "$salt_bin"; printf '%s' "$1"; } | openssl dgst -sha256 -binary
  } | openssl base64 -A
}

cd /secrets

secret postgres/admin_password >/dev/null
api_db=$(secret postgres/api_password)
worker_db=$(secret postgres/worker_password)
api_mq=$(secret rabbitmq/api_password)
worker_mq=$(secret rabbitmq/worker_password)
secret api/jwt_secret >/dev/null

put api/database_url "postgresql://taskflow_api:${api_db}@postgres:5432/tasks"
put api/amqp_url "amqp://taskflow_api:${api_mq}@rabbitmq:5672/taskflow"
put worker/database_url "postgresql+asyncpg://taskflow_worker:${worker_db}@postgres:5432/analytics"
put worker/amqp_url "amqp://taskflow_worker:${worker_mq}@rabbitmq:5672/taskflow"

api_hash=$(rabbit_hash "$api_mq")
worker_hash=$(rabbit_hash "$worker_mq")
sed -e "s|@API_HASH@|${api_hash}|" -e "s|@WORKER_HASH@|${worker_hash}|" \
  /setup/definitions.template.json >rabbitmq/definitions.json

# Numeric ids of the user each container runs as.
own() { chown -R "$2" "$1" && chmod 500 "$1" && chmod 400 "$1"/*; }
own postgres 70:70
own rabbitmq 100:101
own api 1000:1000
own worker 10001:10001

echo "Local secrets ready"
