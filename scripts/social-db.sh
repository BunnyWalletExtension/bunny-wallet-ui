#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/opt/postgresql@17/bin:$PATH"
export PGHOST="$HOME/.bunny-pg" PGPORT=55437 PGDATABASE=bunny_social PGUSER="$(id -un)"
umask 077
mkdir -p "$PGHOST"
if [ "${1:-}" = stop ]; then exec pg_ctl -D "$PGHOST/data" stop; fi
if [ ! -f "$PGHOST/data/PG_VERSION" ]; then
 initdb -D "$PGHOST/data" --auth-local=peer --auth-host=reject -E UTF8 --locale=C >/dev/null
fi
pg_ctl -D "$PGHOST/data" status >/dev/null || pg_ctl -D "$PGHOST/data" -l "$PGHOST/server.log" -o "-k $PGHOST -p $PGPORT -h ''" start
case "${1:-}" in
  "") export PGDATABASE=bunny_wallet_social ;;
  fixtures) export PGDATABASE=bunny_social ;;
  *) echo "Usage: bash scripts/social-db.sh [stop|fixtures]" >&2; exit 1 ;;
esac
if ! psql -X -d postgres -Atc "select 1 from pg_database where datname='$PGDATABASE'" | grep -q 1; then createdb "$PGDATABASE"; fi
if [ -z "$(psql -XAtc "select to_regclass('public.members')")" ]; then psql -X -v ON_ERROR_STOP=1 -f bunny_social.sql; fi
psql -X -v ON_ERROR_STOP=1 -f scripts/social-local.sql
if [ "${1:-}" = fixtures ]; then psql -X -v ON_ERROR_STOP=1 -f scripts/social-fixtures.sql; fi
