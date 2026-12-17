# Sjednocení plateb — PŘEDÁNÍ navazujícímu modelu (2026-12-17)

Čti v tomto pořadí: tento soubor → `PLAN.md` → `SOUPIS_DOPADU.md` → `STAV_SERVER.md` / `STAV_WEB.md` /
`STAV_APP.md` → podle části `KONTRAKT.md`, `KONTRAKT_2.md`, `WEB_SPEC.md`, `APP_SPEC.md`. Na začátku sezení navíc
platí povinnosti z `CLAUDE.md` (STATE soubory, issues `sql-deploy-failed` a `backup-failed`).

## Stav větve `claude/moto-go-mobile-conversion-gqg5qo`

- Sloučeno a nahráno: plán, návrhy SQL `20261219a–g, i`, edge (lhůta ze serveru, převod pro appku), web (lhůty,
  `/app`, pokladna e-shopu), appka (převod, firma, kódy). Po sloučení ověřeno: Deno 434 / 0, `php74_scan`
  `hits: 0`, `diff -rq` obou `lib/` = 20, Android analyze bez chyb. Velín se neměnil.
- V `supabase/migrations/` z tohoto úkolu **není nic**. Migrace `20261217a–e` a `20261218a–e` (předplatné, kódy,
  kurzy krypta) majitel schválil a čekají na jeho sloučení do `main`.
- **Web není připravený k nahrání. Appka není připravená k buildu** (verze stále 5.0.5+123).
- Vše nové je nečinné: bez RPC `get_payment_capabilities` (návrh `20261219a`) se edge, web i appka chovají
  jako dnes. Tohle musí platit po každém commitu — majitel slučuje do `main` kdykoli.

## Jak pracovat úsporně (přání majitele — šetřit limit)

- Jeden proud práce za druhým podle `PLAN.md` §2 (A → I), bez paralelních pomocníků; pomocníka jen na
  ohraničený úkol, který by jinak zaplnil kontext (např. projít 112 řádků FAQ).
- Po každé části: ověřit, commit, push, odškrtnout ve `STAV_*.md`. Kontejner je dočasný — co není nahrané,
  zmizí.
- Majiteli psát česky, krátce, bez interních názvů. SQL mu posílat jako text a čekat na „ano“.

## Pevná pravidla (výběr těch, která se tu snadno poruší)

- SQL: jen návrhy v `sql-navrhy/`; do migrací až po „ano“; hotové, opakovatelné, bez `BEGIN`/`COMMIT`; soubor už
  jednou v migracích se nemění; nové funkce `REVOKE ALL … FROM PUBLIC, anon` + cílené `GRANT`. Řazení souborů
  je bajtové (`g2` by šlo PŘED `g_` — proto `i`, `k`, `l`).
- Živá databáze: jen čtení veřejným klíčem z `motogo-web-php/config.php`, klíč nikdy nevypisovat.
- Appka: každá změna v obou stromech, `diff -rq` = 20; v iOS stromu repa nikdy `pub get` / build / analyze;
  `translations.dart` je záměrný rozdíl — upravit ručně v obou. Nové UI jen tam, kde to majitel výslovně chce
  (tento úkol je výslovná výjimka — zapsat do `DESIGN_V22.md` jako „5.0.6 — rozhodnutí majitele 2026-12-17“).
- Web: PHP 7.4 i 8.4, minifikované JS měnit jen přesnou náhradou řetězce, každý nový klíč v 8 jazycích.
- `supabase/functions/_agent-tests/run-request.json` neměnit (spouští placený běh na GitHubu).
- Žádný pull request ani sloučení do `main` bez výslovného pokynu majitele.

## Prostředí

- Místní Postgres 16: `psql -h /tmp -p 54329 -U postgres`, data `/home/pg/mgdb/data`, výchozí kopie `mg_live_d`,
  šablony `agent_t`, `agent_t_run`, `sjp_base` (ta po dokončení smazat). Nová čistá kopie:
  `AGENT_T_TEMPLATE_DB=sjp_base bash supabase/functions/_agent-tests/backend/build-db.sh`. Po novém kontejneru
  databáze neexistuje — postavit znovu ze snímku `supabase-live-snapshot` + migrací větve (`build-db.sh`).
- Živý snímek ze 17. 12. ráno neobsahuje předplatné ani krypto → celá znění funkcí v `f`, `h` brát z migrací
  větve, ne ze snímku. Po sloučení do `main` a dalším snímku (denně 03:15 UTC) znovu porovnat.
- Deno: `/opt/node22/bin/deno test -A --no-check supabase/functions/_tests/`. Flutter: `~/flutter/bin/flutter
  --no-pub`. Velín: `cd velin && npm run build`. GitHub: jen `gh api` (REST).

## Rozhodnutí majitele, která už platí

- 3 hodiny všude, i e-shop, poukaz a doplatek (17. 12.). U předplatného QR a krypto jen u roční úhrady.
- Kódy i poukazy ve všech políčkách; Slevomat u předplatného ne.
- U předplatného bude „platba na fakturu“ — bráno jako firemní údaje na dokladech, platí se předem.
- Žebříček jezdců zahrnuje i předplatitele; dny s motorkou z předplatného (0 Kč) se do ranku nepočítají.
- E-mail „nedokončená rezervace“ i z appky, pokud ji zákazník nezrušil na panelu.

## Otevřené (čeká na majitele)

- `OTAZKY.md` 1–8 (bez odpovědi platí výchozí) + potvrzení: krypto v e-shopu 24 h → 3 h.
- Tajný klíč `ANTHROPIC_API_KEY` v GitHubu → teprve pak ostrý zkušební běh AI agentů (vzorek do 15 USD).
- Sloučení větve do `main`, nahrání webu (balíček „předplatné v4“, 72 souborů), zda je 5.0.5 (123) v obchodech.
- Agenti: jak se jmenuje platba na výpisu z karty; číslo účtu bez konkrétní platby.

## Zjištění, která nejsou v kontraktu (zapsat do `ZMENY_KONTRAKTU*.md`)

- Odkaz do appky musí být `https://www.motogo24.cz/app/…` (bez `www` přesměrování → appka se neotevře);
  iOS potřebuje `applinks:www.motogo24.cz`, Android `www` už má.
- Zadaná lhůta v `e` se respektuje, `NULL` = lhůta ze serveru (kvůli 15denní výzvě předplatného). Edge posílá
  vždy číslo.
- `qr-payment` odmítá appku `bank_not_available` (400) / `owner_only` (403); `process-payment` `bank_not_allowed`.
- Appka: firma je na platební obrazovce (ne v kroku kontaktu); poukaz v e-shopu se ověřuje předem přes
  `validate_voucher_code`; roční obnovení předplatného převodem není (jen úhrady).
- Objednávka e-shopu potvrzená slevou: e-mail a doklad spouští server.
