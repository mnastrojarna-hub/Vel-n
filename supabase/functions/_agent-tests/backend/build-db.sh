#!/usr/bin/env bash
# MotoGo24 — testy AI agentů: sestaví lokální šablonu DB `agent_t` (schéma + migrace + fixtures).
# NIKDY se nepřipojuje k živému projektu: jen lokální Postgres 16 (unix socket nebo localhost).
# Stejná cesta v kontejneru i v GitHub Actions — liší se jen zdroj schématu:
#   SCHEMA_SOURCE=db:<jméno>        hotová lokální DB se schématem (výchozí db:mg_live_d)
#   SCHEMA_SOURCE=snapshot:<adresář> soubory schema_system.sql, schema_public.sql, triggers.sql
#   SCHEMA_SOURCE=git:<ref>          totéž, soubory se vezmou z gitu (<ref>:supabase/_snapshot/), např. git:origin/supabase-live-snapshot
# Migrace z repa nad schématem (snapshot = živý stav, takže jen to, co ještě není nasazené):
#   AGENT_T_MIGRATIONS=auto          (výchozí) najde první soubor od AGENT_T_MIG_FLOOR, jehož tabulka / funkce v DB chybí,
#                                    a aplikuje jej a všechny následující (LC_ALL=C); chyba souboru = varování
#   AGENT_T_MIGRATIONS=after:<název> vše s názvem > <název> (přísně: chyba = konec)
#   AGENT_T_MIGRATIONS=none | seznam vzorů oddělený čárkou (např. 20261217*,20261218a_x.sql; přísně)
#   AGENT_T_EXTRA_MIGRATIONS=…       seznam vzorů aplikovaný navíc po zvoleném režimu (přísně)
# Připojení: AGENT_T_PGHOST (/tmp) · AGENT_T_PGPORT (54329) · AGENT_T_PGUSER (postgres), bez hesla (trust).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_SUPA="$(cd "$HERE/../../.." && pwd)"          # …/supabase
PGHOST_="${AGENT_T_PGHOST:-/tmp}"; PGPORT_="${AGENT_T_PGPORT:-54329}"; PGUSER_="${AGENT_T_PGUSER:-postgres}"
TPL_DB="${AGENT_T_TEMPLATE_DB:-agent_t}"
SRC="${SCHEMA_SOURCE:-db:${AGENT_T_BASE_DB:-mg_live_d}}"
MIG="${AGENT_T_MIGRATIONS:-auto}"; FLOOR="${AGENT_T_MIG_FLOOR:-20261201}"
PGDATA_="${AGENT_T_PGDATA:-/home/pg/mgdb/data}"; PGBIN="${AGENT_T_PGBIN:-/usr/lib/postgresql/16/bin}"
P=(psql -X -h "$PGHOST_" -p "$PGPORT_" -U "$PGUSER_" -v ON_ERROR_STOP=1 -q)
TMP="$HERE/../out/.build"; mkdir -p "$TMP"

case "$PGHOST_" in /*|127.0.0.1|localhost) ;; *) echo "ODMÍTNUTO: AGENT_T_PGHOST musí být lokální socket nebo localhost" >&2; exit 2;; esac

if ! pg_isready -h "$PGHOST_" -p "$PGPORT_" -q; then
  [[ "$PGHOST_" == /* && -d "$PGDATA_" ]] || { echo "Postgres na $PGHOST_:$PGPORT_ neběží" >&2; exit 2; }
  echo "· Postgres neběží — startuji ($PGDATA_)"
  su pg -s /bin/bash -c "$PGBIN/pg_ctl -D $PGDATA_ -l $(dirname "$PGDATA_")/log -o '-p $PGPORT_ -k $PGHOST_ -c listen_addresses=' start" >/dev/null
  for _ in $(seq 1 30); do pg_isready -h "$PGHOST_" -p "$PGPORT_" -q && break; sleep 0.5; done
fi

echo "· šablona $TPL_DB ← $SRC"
"${P[@]}" -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('$TPL_DB') and pid<>pg_backend_pid()" >/dev/null
"${P[@]}" -d postgres -c "drop database if exists $TPL_DB"
case "$SRC" in
  db:*) "${P[@]}" -d postgres -c "create database $TPL_DB template ${SRC#db:}" ;;
  snapshot:*|git:*)
    DIR="${SRC#snapshot:}"
    if [[ "$SRC" == git:* ]]; then
      DIR="$TMP/snapshot"; mkdir -p "$DIR"
      for f in schema_system schema_public triggers; do
        git -C "$REPO_SUPA" show "${SRC#git:}:supabase/_snapshot/$f.sql" > "$DIR/$f.sql" || { echo "ve větvi ${SRC#git:} chybí supabase/_snapshot/$f.sql" >&2; exit 2; }
      done
    fi
    "${P[@]}" -d postgres -c "create database $TPL_DB"
    "${P[@]}" -d "$TPL_DB" -f "$HERE/schema/prelude.sql" >/dev/null 2>"$TMP/prelude.err" || { echo "prelude.sql selhal:"; grep -m3 ERROR "$TMP/prelude.err"; exit 1; }
    # Dump je z živé DB (novější Postgres, křížové odkazy auth/storage → public): jednotlivé chyby se jen sčítají.
    for f in schema_system schema_public triggers; do
      psql -X -h "$PGHOST_" -p "$PGPORT_" -U "$PGUSER_" -q -d "$TPL_DB" -f "$DIR/$f.sql" >/dev/null 2>"$TMP/$f.err" || true
      echo "  $f.sql: přeskočených příkazů $(grep -c 'ERROR' "$TMP/$f.err" || true) (z toho mimo známé: $(grep 'ERROR' "$TMP/$f.err" | grep -vcE 'maintain|already exists|does not exist' || true))"
    done
    n="$("${P[@]}" -d "$TPL_DB" -Atc "select count(*) from pg_tables where schemaname='public'")"
    [[ "$n" -ge 100 ]] || { echo "snapshot se nenačetl (tabulek v public: $n)" >&2; exit 1; }
    echo "  tabulek v public: $n" ;;
  *) echo "neznámý SCHEMA_SOURCE: $SRC" >&2; exit 2 ;;
esac

mapfile -t ALL < <(ls "$REPO_SUPA"/migrations/*.sql | LC_ALL=C sort)
after() { [[ "$(printf '%s\n%s\n' "$1" "$2" | LC_ALL=C sort | head -1)" == "$1" && "$1" != "$2" ]]; }   # $2 > $1
apply() {  # $1 soubor, $2 strict|warn
  if "${P[@]}" -d "$TPL_DB" -1 -f "$1" >/dev/null 2>"$TMP/mig.err"; then return 0; fi
  if [[ "$2" == strict ]]; then echo "MIGRACE SELHALA: $(basename "$1")"; head -5 "$TMP/mig.err"; exit 1; fi
  echo "  ⚠ $(basename "$1"): $(grep -m1 ERROR "$TMP/mig.err" | cut -c1-160)"; WARN=$((WARN+1))
}
by_patterns() {  # seznam vzorů oddělený čárkou → soubory v pořadí
  local pat f; IFS=',' read -ra pats <<< "$1"
  for f in "${ALL[@]}"; do for pat in "${pats[@]}"; do
    pat="${pat// /}"; [[ -n "$pat" && "$(basename "$f")" == ${pat%.sql}* ]] && { echo "$f"; break; }
  done; done
}
detect() {  # první soubor ≥ FLOOR, který zakládá tabulku / funkci, jež v DB není
  "${P[@]}" -d "$TPL_DB" -Atc "select 't:'||tablename from pg_tables where schemaname='public' union select 'f:'||proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'" | LC_ALL=C sort -u > "$TMP/have.txt"
  local f
  for f in "${ALL[@]}"; do
    after "$FLOOR" "$(basename "$f")" || continue
    { grep -oiE 'create table (if not exists )?[a-z_0-9."]+' "$f" | awk '{print "t:" $NF}'
      grep -oiE 'create (or replace )?function [a-z_0-9."]+' "$f" | awk '{print "f:" $NF}'; } \
      | tr -d '"' | tr 'A-Z' 'a-z' | sed -E 's/^([tf]):public\./\1:/' | grep -v '\.' | LC_ALL=C sort -u > "$TMP/need.txt" || true
    if [[ -n "$(LC_ALL=C comm -23 "$TMP/need.txt" "$TMP/have.txt")" ]]; then basename "$f" .sql; return; fi
  done
}

WARN=0; n=0
case "$MIG" in
  none) ;;
  auto)
    FIRST="$(detect)"
    if [[ -z "$FIRST" ]]; then echo "· migrace: schéma už obsahuje vše od $FLOOR"; else
      echo "· migrace: první chybějící $FIRST → aplikuji od ní dál"
      for f in "${ALL[@]}"; do b="$(basename "$f" .sql)"; if [[ "$b" == "$FIRST" ]] || after "$FIRST" "$b"; then apply "$f" warn; n=$((n+1)); fi; done
    fi ;;
  after:*) for f in "${ALL[@]}"; do if after "${MIG#after:}" "$(basename "$f" .sql)"; then apply "$f" strict; n=$((n+1)); fi; done ;;
  *) while IFS= read -r f; do apply "$f" strict; n=$((n+1)); done < <(by_patterns "$MIG") ;;
esac
if [[ -n "${AGENT_T_EXTRA_MIGRATIONS:-}" ]]; then
  while IFS= read -r f; do apply "$f" strict; n=$((n+1)); done < <(by_patterns "$AGENT_T_EXTRA_MIGRATIONS")
fi
echo "· migrace aplikováno: $n (varování: $WARN)"

# Role pro PostgREST (jen nová role; sdílené role clusteru neměníme).
"${P[@]}" -d "$TPL_DB" -c "do \$\$ begin if not exists (select 1 from pg_roles where rolname='agent_t_rest') then create role agent_t_rest login noinherit; end if; end \$\$; grant anon, authenticated, service_role to agent_t_rest;"

for f in $(ls "$HERE"/fixtures/*.sql | LC_ALL=C sort); do
  "${P[@]}" -d "$TPL_DB" -1 -f "$f" >/dev/null 2>"$TMP/fx.err" || {
    echo "FIXTURE SELHALA: $(basename "$f")"; head -8 "$TMP/fx.err"
    echo "Tip: schéma nejspíš neobsahuje nasazovanou migraci — doplň ji přes AGENT_T_EXTRA_MIGRATIONS (ve workflow vstup extra_migrations)."; exit 1; }
done
echo "· fixtures: $(ls "$HERE"/fixtures/*.sql | wc -l) souborů; registr: $("${P[@]}" -d "$TPL_DB" -Atc "select count(*) from jsonb_object_keys(agent_fx.registry())") sekcí"
