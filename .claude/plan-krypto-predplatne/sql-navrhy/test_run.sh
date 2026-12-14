#!/bin/sh
# Spuštění testů předplatného: vše v jedné transakci, na konci ROLLBACK (DB zůstane beze změny).
# Použití: sh test_run.sh [psql připojení]   (výchozí lokální PG16: -h /tmp -p 54329 -U postgres -d mg)
# Před každým blokem DO se vrátí role postgres a smaže JWT (bloky si přihlášení nastavují samy přes pg_temp.as_).
cd "$(dirname "$0")"
CONN=${*:-"-h /tmp -p 54329 -U postgres -d mg"}
{ echo 'BEGIN;'; cat test_00_fixtures.sql
  for f in test_0[1-9]_*.sql test_[1-9][0-9]_*.sql; do
    awk '/^DO \$\$/ { print "RESET ROLE;"; print "SELECT set_config('"'"'request.jwt.claims'"'"', '"'"''"'"', true) AS _x \\gset" } { print }' "$f"
  done
  echo "\\pset footer off"
  echo "SELECT id, CASE WHEN ok THEN 'OK  ' ELSE 'FAIL' END AS r, name, CASE WHEN ok THEN left(coalesce(detail,''), 160) ELSE detail END AS detail FROM pg_temp.tr ORDER BY id;"
  echo "SELECT count(*) FILTER (WHERE ok) AS ok, count(*) FILTER (WHERE NOT ok) AS fail FROM pg_temp.tr;"
  echo 'ROLLBACK;'; } | psql $CONN -v ON_ERROR_STOP=1 -X -q
