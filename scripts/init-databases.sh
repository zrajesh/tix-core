#!/bin/bash
# Runs once, on the first start of the Postgres container (empty volume).
# Creates one database per service from POSTGRES_MULTIPLE_DATABASES.
set -euo pipefail

if [ -n "${POSTGRES_MULTIPLE_DATABASES:-}" ]; then
  for db in $(echo "$POSTGRES_MULTIPLE_DATABASES" | tr ',' ' '); do
    if [[ ! "$db" =~ ^[a-z_][a-z0-9_]*$ ]]; then
      echo "Skipping invalid database name: $db" >&2
      continue
    fi
    echo "Creating database: $db"
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
      -c "CREATE DATABASE \"$db\";"
  done
fi
