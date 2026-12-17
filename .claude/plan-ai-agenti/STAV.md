# AI agenti zákazníků — stav po úpravě (2026-12-17)

Navazuje na `ROZBOR.md` (§3 mezery, §4 návrh). Tento soubor popisuje, co je hotové v edge funkcích a ve Velínu,
jak se prompt a nástroje dají sestavit bez volání Anthropic (testovací harness), co zůstává otevřené a na co se
zeptat majitele. Do `supabase/migrations/` nepřibylo nic — návrhy SQL jsou v `sql-navrhy/`.

## 1. Co se změnilo

**Jeden zdroj znalostí pro všechny tři agenty** (`supabase/functions/_shared/agent-knowledge/`):

| Soubor | Obsah |
|---|---|
| `hard-rules.ts` | jen skládá: `CORE_RULES_CS` (jádro — web, aplikace i agent zpráv), `WEB_RULES_CS`, `HARD_RULES_CS` (jádro + web v původním pořadí bodů) |
| `rules-core-1…4.ts` | jádro: data a styl, kontakty, bezpečnost a anti-injection (38), soukromí, platby (36), storno (34), faktury (39, 40), provozní fakta |
| `rules-web-1…4.ts` | jen web: rezervační checklist, `create_booking_request`, kontext stránky, úpravy rezervace |
| `rules-topics.ts` | bod 46 — mapa témat: 1–2 řádky na téma + který nástroj zavolat; pravidlo „vypnuto = neprodávat“; terminologie |
| `topic-self-service.ts` | **jediná kopie** postupu samoobslužné pobočky krok za krokem (CONTRACT §28–§33) + méně časté situace |
| `topic-payments.ts`, `topic-subscription.ts`, `topic-operator.ts`, `topic-swap-sos.ts`, `topic-emails.ts` | mechanika témat **bez čísel** (vrací je `get_knowledge`) |
| `topic-subscription-codes.ts` | slevové kódy a poukazy při koupi předplatného: mechanika + **jediný adaptér** `subPurchaseCodes(offer)` (viz §1a) |
| `contact-hours.ts` | **jediné místo** s dostupností telefonu: SOS nonstop, běžné dotazy denně 8:00–17:00 (v DB takové nastavení není) |
| `channel.ts` | kanál z požadavku (`platform`, `app_version`, `supports_gear` → `web` / `app` / `app_ios`) a živé přepínače kanálu |
| `live-tools.ts`, `live-tools-exec.ts`, `live-tools-booking.ts` | definice a provedení živých nástrojů (§2) |

**Webový agent** (`ai-public-agent`): prompt a definice nástrojů vyčleněné z `index.ts` (2007 → ~1450 řádků) do
`prompt.ts`, `page-context.ts`, `system-blocks.ts`, `tools-defs*.ts`; přibyl necachovaný blok „živý stav kanálu web“
(krypto, předplatné, výbava, e-shop); živé nástroje; ověření rezervace pro ně (`webBookingAccess`: číslo rezervace =
jen stav, kontakt + poslední 4 znaky hesla = i částky a variabilní symbol).

**Agent v aplikaci** (`ai-moto-agent`): dostává stejné jádro pravidel jako web (dřív žádné — ani anti-injection),
znalostní bázi (FAQ, podmínky, smluvní dokumenty) a údaje provozovatele; prompt jde do Anthropic jako bloky s
`cache_control` (1. stabilní, 2. znalostní báze, 3. proměnlivý: datum, kanál a přepínače, rezervace, pobočky, odkazy,
jazyk); čte `platform` / `app_version` / `supports_gear` z požadavku (nepošle-li je appka, chová se jako dosud —
platforma neznámá, mluví obecně); živé nástroje volá s JWT zákazníka. Zůstává rádce a navigátor — žádná nová
zápisová akce.

**Agent zpráv ve Velínu** (`ai-customer-messages-suggest`): beze změny architektury; sdílí texty i nástroje, v zadání
má nový bod 6 (živé nástroje odpovídají pohledem aplikace → u zákazníka mimo aplikaci neslibovat, dát do `admin_note`).

**Opravené zastaralé / chybné věty (§3 rozboru):** převod se nepotvrzuje ručně (páruje se sám podle VS, lhůty 4 h /
60 min / 7 dní); výměna motorky existuje (i po převzetí); „Přidat kus“ existuje; DPH a provozovatel z `company_info`;
sídlo firmy × adresa pobočky; starší doklady s dřívějším provozovatelem; nabídka výbavy respektuje
`gear_rental.self_service_enabled`; slevy u výbavy podle serveru (web poukaz i kód, aplikace jen poukaz); storno z
`get_booking_cancel_terms` včetně výjimky předplatitele; `cz_only` = místo přistavení, ne bydliště; žádná sezóna
natvrdo (jen `branch_closures`) + doporučení na zimu; „maximální počet nadcházejících rezervací najednou“; telefon
podle odpovědi majitele (SOS nonstop, dotazy denně 8:00–17:00 — §1a); odkazy `/predplatne`, `/moje-predplatne`, `/podminky-predplatneho` lokalizované přes
`site-url.ts`; mapa e-mailů doplněná o `subscription_*`, `crypto_*` a QR šablony; u předplatného je v ceně nájem a půjčení výbavy,
navíc jen doprava a dny nad limit — dřívější „placené doplňky“ v `public-info.ts` bylo chybně (vozík viz §1a).

**Velín:** nové výchozí nastavení agenta v aplikaci (`AppAgentSettingsPanel.jsx` — obecný asistent, s diakritikou,
telefon podle §1a a bez „zařídím odtah / náhradní motorku“) a doplněk výchozího zadání webového agenta
(`WebAgentSettingsPanel.jsx` — novinky jen z nástrojů, převod se páruje sám). **Uložené nastavení v DB se tím nemění**
— viz §5.

## 1a. Odpovědi majitele z 2026-12-17 (zapracováno)

1. **Telefon:** SOS linka je **nonstop (24/7)**; běžné dotazy a zákaznická podpora **denně 8:00–17:00 včetně sobot a
   nedělí**. Dřívější „Po–Pá 8–17 / telefon není nonstop“ bylo chybně a je pryč ze všech míst: fakta provozovatele,
   prompt webu, nástroj SOS v aplikaci, téma `swap_sos`, hlášky vypnutého asistenta v 8 jazycích, MCP server (`facts.ts`,
   `index.ts`) a výchozí nastavení obou agentů ve Velínu. Hodnota žije jen v `contact-hours.ts` (v `company_info`
   žádné pole pro dobu podpory není — až vznikne, stačí ho číst tam). Test hlídá, že se „Po–Pá 8“ ani „není nonstop“
   nevrátí.
2. **Vozík:** předplatitel ho má za stejných podmínek jako u běžné rezervace (téma `subscription`, `swap_sos`, blok
   předplatného v promptu webu, FAQ pro MCP, návrh FAQ). Dostupnost a podmínky agent bere z `get_extras_catalog`.
   Pozor — viz §5 bod 8 (co dnes dělá server s cenou vozíku u výpůjčky z předplatného).
3. **Zima:** žádné „od roku 2027“ ani jiná sezónní uzavírka natvrdo. Zavírací období spravuje majitel ve Velínu
   (`branch_closures`), agenti je čtou živě (`get_branch_calendar`). Znění: půjčuje se celý rok; v zimním období
   mohou být některé stroje omezeny kvůli údržbě, případně počasí; doporučení beze změny (jen za vyloženě jarního
   počasí, jinak vozík / odvoz autem do tepla — Chorvatsko, Itálie).
4. **Slevové kódy a dárkové poukazy při koupi předplatného:** mechanika je v `topic-subscription-codes.ts` (všechny
   kódy kromě Slevomatu; poukazy také; jen první období — roční: z roční ceny navíc k roční slevě; měsíční procentní:
   každá splátka prvního období; částka / poukaz: první splátka, zbytek další; obnovení za plnou cenu; na doplatek
   vyššího tarifu se nepřenáší). Agent ji **říká jen tehdy, když ji server ohlásí v nabídce**; jinak „u koupě
   předplatného zatím slevový kód ani poukaz uplatnit nejde“. **K dořešení s agentem, který koupi implementuje:**
   název pole v `get_subscription_offer`. Adaptér `subPurchaseCodes()` dnes rozumí `purchase_codes` /
   `discount_codes` / `promo_codes` / `codes_supported` / `codes` jako `true` nebo objektu `{enabled|supported: true,
   gift_vouchers|vouchers: false}` — skutečný název stačí doplnit do pole `KEYS` (jedno místo). `get_subscription_info`
   vrací `purchase_discount_codes.supported`. U VÝPŮJČEK z předplatného se kódy, poukazy ani věrnostní sleva dál
   neuplatní (text to rozlišuje).
5. **Smlouva o předplatném:** vždy na jméno zákazníka, se stejnými údaji totožnosti jako nájemní smlouva (číslo OP /
   pasu + platnost, číslo ŘP, skupina, platnost, datum narození, adresa, telefon, e-mail), zadávají se v kroku koupě
   jako doklady u rezervace; smlouva neuvádí sezónu; obnovení se strhává `renewal_charge_days_before` dní před koncem
   období (živá hodnota z nabídky, agent ji nikdy neříká z hlavy).

## 2. Nové nástroje a jejich zdroje dat

Nic nezapisují. Každé čtení toleruje chybějící RPC / tabulku / sloupec (→ neutrální odpověď „nic netvrď“).

| Nástroj | Kanál | Zdroj dat |
|---|---|---|
| `get_knowledge(topic)` — `payments`, `subscription`, `operator`, `swap_sos`, `self_service`, `gear_rental`, `emails` | web, app | sdílené moduly `topic-*.ts` + živý stav přepínačů; `operator` z `app_settings.company_info` |
| `get_subscription_info` | web, app | RPC `get_subscription_offer(p_source)` (v aplikaci s JWT zákazníka → tester nabídku vidí) + `_sub_cfg()` (upomínky); pole z `20261217a` jen když je server vrací |
| `get_my_subscription` | app | RPC `get_my_subscription(p_source)` s JWT; agent zpráv: řádek `subscriptions` zákazníka z vlákna |
| `check_subscription_booking` | app | RPC `subscription_check_booking` s JWT + věta z `_shared/reasons` |
| `get_payment_options` | web, app | RPC `get_crypto_payment_options(p_source)` **a zároveň** přepínač `crypto_payments_<kanál>`; lhůty převodu = konstanty serveru |
| `get_branch_calendar` | web, app | tabulka `branch_closures` (+ `branches`), volitelně RPC `branch_is_closed` |
| `get_cancel_terms` | web, app | RPC `get_booking_cancel_terms` — jen vlastní (aplikace) / plně ověřená (web) rezervace |
| `get_booking_payment_state` | web, app | `bookings` (`pay_channel`, `payment_vs`, `qr_requested_at`…), `bank_payment_requests`, `crypto_payment_requests`, `crypto_refunds`; nikdy adresa peněženky, odkaz ani token vratky |
| `get_gear_add_options` | app | RPC `get_gear_add_options` s JWT |
| `get_gear_rental_offer` (úprava) | web, app | filtr samoobslužných poboček podle `gear_rental.self_service_enabled`; parametr `codes` → `quote_gear_booking(p_codes)` |

Přepínače kanálu (`loadChannelFlags`): `feature_flags` (`subscription_<kanál>`, `crypto_payments_<kanál>`,
`eshop_visible[_web]`; iPhone = `_app` a zároveň `_app_ios`) a `app_settings.gear_rental`. Chyba čtení = vše vypnuto.

Tarify, krypto ani přepínače **nepotřebují** zvedat `ai_kb_version` — čtou se živě při každé zprávě. Verze znalostní
báze se dál zvedá jen po změně FAQ, dokumentů a podmínek (dnešní chování Velína).

## 3. Testovací harness — prompt a nástroje bez Anthropic

```ts
import { previewWebAgent } from 'supabase/functions/ai-public-agent/preview.ts'
import { previewAppAgent } from 'supabase/functions/ai-moto-agent/preview.ts'

const w = previewWebAgent({ lang: 'cs', flags: { crypto: true }, subBlock: '', company: {...}, fleet: [], branches: [], kb: '' })
const a = previewAppAgent({ request: { platform: 'ios', app_version: '5.0.5' }, flags: { subscription: true },
                            company, kb, bookingContext: '', ownSubscriptionNote: '' })
// → { system (bloky pro Anthropic, cache_control na stabilních), systemText, tools, [channel] }
```

- Obě funkce jsou čisté (žádná DB, síť ani proměnné prostředí) a volají **tytéž** skladače jako ostrý `index.ts`
  (`buildWebSystemBlocks`, `buildAppSystemBlocks`).
- `flags` = `ChannelFlags` (`subscription`, `crypto`, `eshop`, `gear.{enabled, appVisible, selfService}`); výchozí = vše
  vypnuto jako po nasazení. `subBlock` (web) = výstup `subscriptionPromptBlock(sb, 'web')`.
- Nástroje proti vlastnímu (falešnému) klientovi: web `execLiveTool(name, args, { sb, ch: WEB_CHANNEL, lang,
  resolveBooking })` z `_shared/agent-knowledge/live-tools-exec.ts`; aplikace `executeTool(name, input, sb, userId,
  lang, { ch, userSb })` z `ai-moto-agent/tools-executor.ts`; agent zpráv `executeAgentTool` z
  `ai-customer-messages-suggest/admin-tools.ts`. Falešná DB: `_tests/fake-supabase.ts` (`FakeDb`).
- Agent zpráv: `buildSystem(cfg, k, ctx)` z `ai-customer-messages-suggest/prompt.ts`.

Testy: `_tests/ai_agents_prompt_test.ts`, `ai_agents_live_tools_test.ts`, `ai_agents_channels_test.ts`
(+ `ai-agents-helpers.ts` — kontrola zastaralých formulací). Celá sada: 401 prošlo / 0 selhalo / 316 přeskočeno (před úpravou 383 / 0).

## 4. Návrhy SQL (`sql-navrhy/`, nenasazeno)

- `faq_ai_agenti_2026-12-17.sql` — 7 nových otázek do `faq_items` (jen INSERT s pevným id, `ON CONFLICT DO NOTHING`,
  bez čísel): převod / QR, provozovatel a starší doklady, výměna motorky, „Přidat kus“ — publikované; předplatné,
  kryptoměna, půjčování v zimě — **nepublikované** (FAQ je veřejné bez ohledu na přepínače; předplatné a krypto
  publikovat se spuštěním, zimu až majitel ve Velínu zruší zimní zavírací období poboček). Jen česky → po nasazení „Přeložit vše“. Ověřeno na místním Postgresu 16
  (kopie schématu + migrace `20261215*`, `20261217*`): 1. běh 7 řádků, 2. běh 0.
- `faq_kontrola_zastaralych_vet.sql` — jen čtení: které publikované otázky a uložená nastavení agentů obsahují
  zastaralé věty (platba jen kartou, ruční potvrzení převodu, zimní uzavírka, telefon „jen Po–Pá“ / „není nonstop“,
  dřívější provozovatel…)
  a zda už existují otázky k novým tématům. Obsah živých tabulek z repa vidět není — spustit před schválením návrhu.

## 5. Co zůstává otevřené

1. **Uložená nastavení ve Velínu** (`ai_moto_agent_config`, `ai_public_agent_config`, pole `knowledge_extra`) mohou
   dál obsahovat staré věty (sezóna, „zařídím odtah“, jiná doba telefonu). Výchozí hodnoty v kódu se projeví až po „Obnovit
   výchozí“ nebo ruční úpravě. Uložený text má v promptu přednost před obecnými pravidly.
2. **Časté dotazy v DB** mohou být zastaralé (jdou celé do promptu) — viz kontrolní dotaz v §4.
3. **Appka zatím neposílá `platform` / `app_version`** — do té doby agent neví, zda je zákazník na iPhonu nebo
   Androidu (mluví obecně) a přepínače čte pro `app` (iPhone-only vypnutí se neprojeví). Úprava klienta je samostatný
   úkol (oba stromy appky).
4. Dostupnost motorek čtou agenti přes `get_moto_booked_dates`, které zavírací období pobočky zohledňuje (zavřený den
   = motorka nedostupná) a rezervaci v zavřený den odmítne server (`check_booking_branch_open`). Důvod („pobočka je
   ten den zavřená“) a seznam zavřených období agent zjistí z `get_branch_calendar`.
5. Agent zpráv ve Velínu čte živé nástroje pohledem aplikace (nemá vlastní kanál) — ošetřeno pokynem, ne kódem.
6. Prompt agenta v aplikaci je výrazně delší než dřív (jádro pravidel + znalostní báze); první zpráva po 5 minutách
   nečinnosti cache platí plnou cenu, další čtou z cache.
7. Webová stránka „co je dobré vědět“ u předplatného (text o zimě) je věc webu, ne agentů — tady se neměnila.
8. **Vozík u výpůjčky z předplatného — cena:** podle SQL `20261215a*` server u rezervace z předplatného nuluje vše
   kromě dopravy (výbava, boty, i vozík). Majitel říká „za stejných podmínek jako běžná rezervace“. Agent proto cenu
   vozíku u předplatného netvrdí (odkazuje na nabídku doplňků). Je-li vozík u běžné rezervace placený, je potřeba
   srovnat server — mimo rozsah agentů.
9. **Sběr údajů totožnosti při koupi předplatného a kódy při koupi** dělá jiný agent; texty agentů to popisují jako
   hotové (prodej je po nasazení vypnutý přepínači, takže se text neprojeví dřív než koupě sama).
10. Štítky issues `sql-deploy-failed` / `backup-failed` se v této práci nepodařilo zkontrolovat (GitHub konektor se
    nepřipojil).

## 6. Otázky pro majitele (co z kódu nešlo ověřit)

Telefon / SOS, zima, vozík, kódy u předplatného a smlouva jsou zodpovězené — viz §1a.

1. **Vratka kryptoměnou:** odkaz pro zadání adresy platí podle SQL 60 dní (konstanta), interní lhůta vratky
   `refund_days` je 30 — agent čísla neříká („datum je v e-mailu“). Je to tak správně?
2. **Lhůty převodu** 4 h (rezervace) / 60 min (doplatek úpravy) / 7 dní (e-shop, poukaz) jsou konstanty serveru, ne
   nastavení Velína — agent je uvádí. Mají zůstat?
3. **Kde přesně je v aplikaci předplatné** — texty říkají „Pořídit předplatné“ / „Spravovat předplatné“ bez umístění.
4. **Slevový kód VRACENI** — agent říká „slevový kód na příští výpůjčku vzniká jen u běžné rezervace motorky v
   prvních jízdách, ne u výbavy ani předplatného“ (dle SQL). Má o něm vůbec mluvit sám od sebe?
5. **Faktura na firmu / IČO:** ponecháno dnešní pravidlo (pronájem na fyzickou osobu, podmínky z `get_policies`).
6. **Dřívější provozovatel** není v kódu jmenován (agent říká „dřívější provozovatel, doklad je platný“). Stačí to,
   nebo má agent jméno z dokladu potvrdit, když se zákazník zeptá?
7. **FAQ návrh:** publikovat 4 otázky hned a 3 nechat skryté (předplatné, krypto, zima), nebo jinak?
