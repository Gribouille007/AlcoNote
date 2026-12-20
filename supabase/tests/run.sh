#!/usr/bin/env bash
# Exécute supabase/schema.sql (deux fois : idempotence) puis scenarios.sql
# sur un PostgreSQL jetable. Sortie 77 = PostgreSQL absent (test ignoré).
#   bash supabase/tests/run.sh      (ou : npm run test:sql)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BIN="$(ls -d /usr/lib/postgresql/*/bin /usr/local/opt/postgresql*/bin /opt/homebrew/opt/postgresql*/bin 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$BIN" ] && PATH="$BIN:$PATH"
if ! command -v initdb >/dev/null || ! command -v psql >/dev/null; then
  echo "PostgreSQL absent (initdb/psql) : scénarios SQL ignorés"; exit 77
fi
PGBIN="$(dirname "$(command -v initdb)")"
DIR="$(mktemp -d)"; PORT=$((5400 + RANDOM % 500))
# initdb refuse root : on passe par l'utilisateur postgres s'il existe.
if [ "$(id -u)" = 0 ]; then
  id postgres >/dev/null 2>&1 || { echo "root sans utilisateur postgres : scénarios SQL ignorés"; exit 77; }
  chown postgres "$DIR"; as() { su postgres -c "$*"; }
else
  as() { bash -c "$*"; }
fi
trap 'as "$PGBIN/pg_ctl -D $DIR/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
as "$PGBIN/initdb -D $DIR/data -A trust -U postgres" >/dev/null
as "$PGBIN/pg_ctl -D $DIR/data -w -l $DIR/log -o \"-k $DIR -p $PORT -c listen_addresses=''\" start" >/dev/null
P=(psql -h "$DIR" -p "$PORT" -U postgres -X -q -v ON_ERROR_STOP=1)
PGOPTIONS='--client-min-messages=warning' "${P[@]}" -f "$HERE/stub.sql"
PGOPTIONS='--client-min-messages=warning' "${P[@]}" -f "$HERE/../schema.sql" >/dev/null
PGOPTIONS='--client-min-messages=warning' "${P[@]}" -f "$HERE/../schema.sql" >/dev/null
PGOPTIONS='--client-min-messages=warning' "${P[@]}" -f "$HERE/scenarios.sql"
