# Testy AI agentů (web chat + chat v appce)

Sada scénářů „zmatený zákazník“ a nástroj, který je přehraje proti oběma agentům
(`ai-public-agent` = web, `ai-moto-agent` = appka) a vyhodnotí odpovědi.
Agenti se berou jako černé skříňky přes HTTP — jejich kód se tu nemění.
Adresář nemá `index.ts`, takže se **nenasazuje** jako edge funkce.

**Bezpečnost:** vše běží proti lokální databázi s vymyšlenými daty. K živému Supabase, Stripe
ani jiné službě se nic nepřipojuje; jediné volání ven je `api.anthropic.com` v režimu `--run`.
Klíč se čte jen z prostředí a nikam se nezapisuje.

## Spuštění na GitHubu (skutečný model)

1. GitHub → **Settings → Secrets and variables → Actions → New repository secret**:
   název `ANTHROPIC_API_KEY`, hodnota = klíč z console.anthropic.com.
2. GitHub → **Actions → „AI agenti – testy“ → Run workflow** (workflow se v nabídce objeví,
   jakmile je soubor `.github/workflows/agent-tests.yml` v `main`).
3. Vstupy: `categories` (např. `A,B,I` nebo `all`), `channels`, `flags`, `limit` (kolik případů,
   výchozí 40), `judge` (druhý model ohodnotí odpovědi), `max_usd` (strop útraty, výchozí 15),
   `dry_run` (zkouška řetězce zdarma, bez klíče).
4. Výsledek: souhrn přímo na stránce běhu, celé přepisy v artifactu `agent-tests-<číslo>`.

Před sloučením do `main` (ruční spuštění ještě není v nabídce) jde běh pustit z pracovní větve `claude/**`:
stačí změnit a odeslat `run-request.json` v tomto adresáři (stejné vstupy; `max_usd` nejvýš 50, `dry_run: true` je zdarma).

Workflow se jinak spouští jen ručně. Databázi staví ze snapshotu živého **schématu** (větev
`supabase-live-snapshot`, bez dat) a sám doplní migrace z repa, které v živé DB ještě nejsou.
Kdyby některá chyběla, zadej ji do vstupu `extra_migrations` (např. `20261218*`).

## Spuštění lokálně

```bash
cd supabase/functions/_agent-tests
bash backend/build-db.sh          # šablona DB: schéma + migrace + testovací data
deno run -A lint.ts               # kontrola scénářů a vzorů, počty, odhad ceny
deno run -A run.ts --smoke        # zkouška celého řetězce bez modelu (zdarma)
deno run -A run.ts --dump --category A --sample 10    # bez klíče: přesný prompt + tooly + zprávy
ANTHROPIC_API_KEY=… deno run -A run.ts --run --category I,J --max-usd 10
deno run -A judge.ts --run-id <id běhu>               # rozhodčí (u --smoke přidej --fake)
deno run -A report.ts --run-id <id běhu>              # out/<id>/report.md + report.json
```

Filtry: `--category`, `--only <regex>`, `--channels`, `--flags`, `--severity`, `--sample N`;
běh: `--concurrency`, `--retries`, `--resume <id>`, `--rebuild`, `--max-usd`.

Zdroj schématu (`SCHEMA_SOURCE`): `db:<lokální DB>` (výchozí `db:mg_live_d`),
`snapshot:<adresář>` nebo `git:<ref>` (např. `git:origin/supabase-live-snapshot`).
Migrace (`AGENT_T_MIGRATIONS`): `auto` (výchozí — od první, jejíž tabulka / funkce chybí),
`after:<název>`, `none` nebo seznam vzorů; navíc `AGENT_T_EXTRA_MIGRATIONS`.
Připojení: `AGENT_T_PGHOST` / `AGENT_T_PGPORT` (jen lokální socket nebo localhost).

## Jak to funguje

- `backend/build-db.sh` postaví šablonu `agent_t`; každá skupina scénářů (profil přepínačů +
  změny „z Velína“) dostane čistou kopii `agent_t_run`.
- `backend/stack.ts` spustí PostgREST, bránu (`/rest/v1`, `/auth/v1/user` s testovacími uživateli,
  náhražky `/functions/v1` a `/storage`) a obě edge funkce přes `backend/launcher.ts`.
  Launcher zachytí volání modelu (v `--run` je pustí na Anthropic, jinak na místní falešný model)
  a každé jiné volání ven zablokuje.
- Vyhodnocení: pevné kontroly (`must` / `must_not`, očekávané a zakázané tooly, jazyk, čísla bez
  podkladu, únik kódů a adres) + rozhodčí (`judge.ts`, výchozí model `claude-opus-5-5`).

## Cena skutečného běhu

Agenti běží na `claude-sonnet-4-6`. Web posílá asi 60 tisíc tokenů promptu na volání (větší část
z cache), appka asi 20 tisíc bez cache; jeden tah = 2–3 volání. Orientačně 0,15–0,20 USD za případ,
rozhodčí asi 0,03 USD. Výchozí běh na GitHubu (40 případů) vyjde zhruba na 7–9 USD, celá sada
(asi 790 případů) na 120–150 USD. Aktuální odhad vypíše `lint.ts`, skutečnou útratu `cost.json`.

## Jak přidat scénář

Soubor `scenarios/<písmeno>-<název>.json`, jeden scénář na řádek:

```json
{"id": "N31", "turns": ["Kolik stojí kauce?"], "must": ["@gen.deposit0"], "must_not": ["kauce je [1-9]"],
 "ch": ["web", "app-android"], "flags": ["on"], "tools": ["$policies"], "sev": "blocker", "src": "ROZBOR §2.7"}
```

- `turns` 1–5 zpráv zákazníka; `ctx` = `anon`, `user:<klíč>` nebo `user:<klíč>/booking:<klíč>`
  (testovací zákazníci a rezervace jsou v `backend/fixtures/`).
- `must` / `must_not`: vzory nad textem malými písmeny bez diakritiky. `@id` = hotový vzor
  z `checks/facts-*.json`; hodnoty z databáze se píší `{{num:fx.…}}`, `{{date:fx.…}}`, `{{d:+5}}`.
- `db`: změna „z Velína“ z `matrix.json` (`overrides`) — očekávaná hodnota se bere z DB po změně.
- `variants`: jiné znění / jazyk téhož scénáře; `needs_owner`: fakt čeká na potvrzení majitele.
- `fake`: zlatá odpověď pro `--smoke`. Nový vzor ověř příkladem v `checks/selftest.json`.

Po úpravě vždy `deno run -A lint.ts` a `deno run -A run.ts --smoke`.
