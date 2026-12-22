#!/usr/bin/env bash
# MotoGo24 — nahrání webu (motogo-web-php/) na jednu doménu přes lftp (FTP nebo SFTP).
# Volá .github/workflows/deploy-web.yml (matrix = 7 domén). Heslo jen v env LFTP_PASSWORD
# (lftp --env-password) — nikdy v příkazové řádce ani v logu.
#
# Režimy (MODE):
#   changes  — podle `.deploy-sha` na serveru nahraje jen soubory změněné v gitu od posledního
#              nasazení a smaže ze serveru soubory, které v gitu smazané jsou. Bez `.deploy-sha`
#              (první běh) nebo s neznámým commitem = full.
#   full     — nahraje celý web (mirror bez mazání).
#   report   — jen vypíše, co je na serveru navíc oproti gitu (nic nemění).
#   cleanup  — smaže ze serveru, co v gitu není (mimo chráněné cesty níže).
# Proměnné: MODE PROTO(ftp|sftp) HOST PORT FTP_USER REMOTE_DIR DOMAIN LFTP_PASSWORD
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
SRC=motogo-web-php
HEAD_SHA=$(git rev-parse HEAD)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# UP = co se nikdy nenahrává (git, mezipaměť). EXCL = navíc to, čeho se úklid (report/cleanup)
# nikdy nedotkne: .well-known (certifikáty hostingu — soubory z gitu se nahrávají v changes/full),
# ověřovací soubory vyhledávačů, logy a složky hostingu.
UP=(--exclude-glob .git/ --exclude-glob .github/ --exclude-glob .gitignore --exclude-glob .gitattributes
  --exclude-glob .cache/ --exclude-glob .deploy-sha)
EXCL=("${UP[@]}" --exclude-glob .well-known/
  --exclude-glob 'google*.html' --exclude-glob 'BingSiteAuth.xml' --exclude-glob 'seznam-wmt-*.txt'
  --exclude-glob 'yandex_*.html' --exclude-glob '*.log' --exclude-glob error_log --exclude-glob .user.ini
  --exclude-glob php.ini --exclude-glob cgi-bin/ --exclude-glob logs/ --exclude-glob stats/)

URL="$PROTO://$HOST${PORT:+:$PORT}"
# Heslo vložené do GitHub secretu může nést mezeru / konec řádku navíc (kopírování) → ořezat
LFTP_PASSWORD="${LFTP_PASSWORD#"${LFTP_PASSWORD%%[![:space:]]*}"}"
LFTP_PASSWORD="${LFTP_PASSWORD%"${LFTP_PASSWORD##*[![:space:]]}"}"
export LFTP_PASSWORD
FTP_SSL=yes   # FTP: napřed šifrovaně (TLS), když server přihlášení odmítne, jako WinSCP bez TLS (viz login)
lf() { # $1 = soubor s příkazy lftp (po přihlášení a cd do REMOTE_DIR)
  { echo "set net:timeout 30; set net:max-retries 3; set net:reconnect-interval-base 5; set cmd:fail-exit yes"
    echo "set ftp:passive-mode on; set ftp:ssl-allow $FTP_SSL; set ssl:verify-certificate no; set sftp:auto-confirm yes"
    echo "open --env-password -u \"$FTP_USER\" $URL"
    echo "cd \"$REMOTE_DIR\""
    cat "$1"; echo "bye"; } > "$TMP/run.lftp"
  lftp -f "$TMP/run.lftp"
}

remote_sha() {
  echo "get -e .deploy-sha -o \"$TMP/remote-sha\"" > "$TMP/c"
  if lf "$TMP/c" >/dev/null 2>&1; then tr -dc '0-9a-f' < "$TMP/remote-sha"; fi
}

finish() { # zapíše nasazený commit a vyprázdní mezipaměť stránek (jinak až 10 min staré HTML)
  echo "$HEAD_SHA" > "$TMP/sha"
  echo "put \"$TMP/sha\" -o .deploy-sha" > "$TMP/c"; lf "$TMP/c"
  echo "glob -a rm -f .cache/pages/*" > "$TMP/c"; lf "$TMP/c" >/dev/null 2>&1 || true
}

full() {
  echo "mirror -R --no-perms --parallel=4 ${UP[*]} \"$SRC\" ." > "$TMP/c"
  lf "$TMP/c"; finish
}

# přihlášení napřed zvlášť: výpadek spojení nesmí vypadat jako „chybí .deploy-sha“
echo "pwd" > "$TMP/c"
if ! lf "$TMP/c" >/dev/null; then
  ok=0
  if [ "$PROTO" = ftp ]; then
    echo "[$DOMAIN] přihlášení přes TLS selhalo — zkouším obyčejné FTP (port 21, jako WinSCP)"
    FTP_SSL=no; lf "$TMP/c" >/dev/null && ok=1
  fi
  if [ "$ok" = 0 ]; then
    # odpovědi serveru pro diagnostiku (lftp heslo v ladicím výpisu nahrazuje XXXX; vypisujeme jen řádky „<---“)
    { echo "debug 3"; echo "pwd"; } > "$TMP/c"; lf "$TMP/c" 2>&1 | grep -- '<---' | grep -v 'PASS' | head -20 || true
    echo "::error::[$DOMAIN] přihlášení na $HOST selhalo (heslo / server — odpověď serveru výše)"; exit 1
  fi
fi

case "$MODE" in
  report|cleanup)
    extra=--dry-run; [ "$MODE" = cleanup ] && extra=
    echo "mirror -R --no-perms --delete --only-missing ${extra} ${EXCL[*]} --verbose=1 \"$SRC\" ." > "$TMP/c"
    lf "$TMP/c" | grep -E '^(rm|Removing|rmdir)' | sed "s|^|[$DOMAIN] |" || true
    [ "$MODE" = report ] && echo "[$DOMAIN] report: výše soubory, které jsou na serveru navíc (nic se nesmazalo)."
    exit 0 ;;
  full) full; echo "[$DOMAIN] full: hotovo ($HEAD_SHA)"; exit 0 ;;
esac

OLD=$(remote_sha || true)
if [ -z "$OLD" ] || ! git cat-file -e "$OLD^{commit}" 2>/dev/null || ! git merge-base --is-ancestor "$OLD" HEAD; then
  echo "[$DOMAIN] bez platného .deploy-sha (${OLD:-žádný}) → celé nahrání"; full; exit 0
fi
[ "$OLD" = "$HEAD_SHA" ] && { echo "[$DOMAIN] už nasazeno ($HEAD_SHA)"; exit 0; }

: > "$TMP/c"; n=0; d=0
while IFS=$'\t' read -r st path; do
  rel=${path#"$SRC/"}
  case "$st" in
    D) echo "rm -f \"$rel\"" >> "$TMP/del"; d=$((d+1)) ;;
    *) dir=$(dirname "$rel"); [ "$dir" != . ] && echo "mkdir -p -f \"$dir\"" >> "$TMP/c"
       echo "put \"$path\" -o \"$rel\"" >> "$TMP/c"; n=$((n+1)) ;;
  esac
done < <(git diff --name-status --no-renames "$OLD" HEAD -- "$SRC/" | grep -v -E $'\t'"$SRC/(\.github|\.git)/")
# nejdřív nové a změněné soubory, potom mazání (web nikdy nezůstane bez souboru, na který odkazuje)
lf "$TMP/c"
if [ -s "$TMP/del" ]; then { echo "set cmd:fail-exit no"; cat "$TMP/del"; echo "pwd"; } > "$TMP/c"; lf "$TMP/c" >/dev/null || echo "::warning::[$DOMAIN] některé soubory se nepodařilo smazat"; fi
finish
echo "[$DOMAIN] změny ${OLD:0:8}..${HEAD_SHA:0:8}: nahráno $n, smazáno $d"
