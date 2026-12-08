#!/usr/bin/env bash
# Test/type-generation helper: only a numeric loopback port, never a linked URL.
set -euo pipefail
cd "$(dirname "$0")/.."
port="${1:-}"
if [[ ! "$port" =~ ^[0-9]+$ ]] || ((port<1024 || port>65535)); then
  echo 'Usage: apply-local-game-match-cutover.sh LOCAL_PORT' >&2
  exit 2
fi
for cutover in supabase/cutovers/*.sql; do
  PGOPTIONS='-c meitra.allow_match_cutover=on' psql \
    "postgresql://postgres:postgres@127.0.0.1:$port/postgres" \
    -X -v ON_ERROR_STOP=1 -f "$cutover"
done
