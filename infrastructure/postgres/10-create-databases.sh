#!/bin/sh
# Runs once, on an empty data directory: one database and one role per service.
set -eu

create() { # create <database> <role> <password file>
  psql -v ON_ERROR_STOP=1 -v db="$1" -v role="$2" -v password="$(cat "$3")" \
    --username "$POSTGRES_USER" --dbname postgres <<'SQL'
CREATE ROLE :"role" LOGIN PASSWORD :'password';
CREATE DATABASE :"db" OWNER :"role";
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
SQL
}

create tasks taskflow_api /run/taskflow/api_password
create analytics taskflow_worker /run/taskflow/worker_password

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -c 'REVOKE CONNECT ON DATABASE postgres FROM PUBLIC' \
  -c 'REVOKE CONNECT ON DATABASE template1 FROM PUBLIC'
