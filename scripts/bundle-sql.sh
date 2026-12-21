#!/usr/bin/env bash
# Concatenates all migrations into supabase/setup.sql for pasting into the Supabase SQL Editor.
set -euo pipefail
cd "$(dirname "$0")/.."
{
  echo "-- Candy_baebe Invoice Manager: full database setup."
  echo "-- Paste this whole file into Supabase Dashboard > SQL Editor > New query, then Run. Run it once on an empty project."
  echo "-- Generated from supabase/migrations/*.sql (keep in sync with: npm run db:bundle)."
  for f in supabase/migrations/*.sql; do echo; echo "-- ===== $f ====="; cat "$f"; done
} > supabase/setup.sql
echo "Wrote supabase/setup.sql"
