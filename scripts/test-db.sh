#!/usr/bin/env bash
# Runs the database migrations and behaviour tests against a throwaway local Postgres.
# Usage: DATABASE_URL=postgres://postgres@localhost:5432/postgres scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
ADMIN_URL="${DATABASE_URL:?Set DATABASE_URL to a local Postgres admin connection}"
DB="candy_baebe_test_$$"
psql "$ADMIN_URL" -qc "create database $DB"
trap 'psql "$ADMIN_URL" -qc "drop database if exists $DB with (force)"' EXIT
TEST_URL="$(echo "$ADMIN_URL" | sed -E "s#^(postgres(ql)?://[^/]*/)[^?]*#\1$DB#")"
psql "$TEST_URL" -q -v ON_ERROR_STOP=1 -f supabase/tests/local_supabase_stub.sql
for f in supabase/migrations/*.sql; do
  case "$f" in *storage*) echo "skip $f (needs Supabase Storage)"; continue;; esac
  psql "$TEST_URL" -q -v ON_ERROR_STOP=1 -f "$f"
done
psql "$TEST_URL" -q -v ON_ERROR_STOP=1 -f supabase/tests/db_behaviour_test.sql >/dev/null
echo "Database tests passed"
