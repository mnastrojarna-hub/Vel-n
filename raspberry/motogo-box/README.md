# MotoGo Box — řídicí jednotka samoobslužné pobočky (Raspberry Pi 5)

Univerzální řídicí program pro VŠECHNY samoobslužné pobočky MotoGo24 (nástupce tabletového
kiosku). Každá pobočka má vlastní řídicí jednotku; počet kójí, zařízení a mapování I/O se
nastavují výhradně ve Velíně (první nasazení: box Brno — 8 zón (7 kójí + šatna) + venek; jeho mapa je výchozí šablona).
**Flow zákazníka, texty, servisní heslo i napojení na Velín zůstávají stejné** — mění se
hardwarová vrstva: místo Shelly relé volaných z tabletu řídí Raspberry Pi přes Modbus TCP
(Waveshare WAV645/WAV617) zámky, světla a dveřní kontakty, přes Shelly Pro RGBWW PM
červenou/zelenou signalizaci a hudbu v konkrétní kóji (mpv + reléový selektor, nebo v režimu `multi`
vlastní zvukový výstup každé místnosti — 7 kójí, šatna, venek; skladby z Velína, viz „Hudba“).
Zadání: `SPEC.md`; rozhraní modulů: `CONTRACT.md`; zapojení a tabulky I/O: `HARDWARE.md`.

## Co program dělá

Vedený tok **šatna → předávací protokol → motorka** (rozhodnutí uživatele 2026-09-25, SPEC §9/§13, CONTRACT §28):

1. Zákazník, který má v šatně co vyzvednout (půjčená výbava řidiče, boty nebo výbava spolujezdce), zadá **kód šatny** →
   otevře se šatna (kind `accessories`); displej ukáže přes celý displej hlášku „Šatna: vezměte si výbavu a zavřete dveře —
   protokol se zobrazí po zavření“ (od 2026-09-28 modální — zmizí až se zavřením dveří šatny; jazyk jde přepnout lištou v ní).
   Zákazník s vlastní výbavou kód šatny nedostane (šatna mu nejde otevřít) a začíná rovnou kódem motorky.
   Kdo má výbavu v šatně a zadá jako první kód motorky, dostane výzvu „Nejdřív zadejte kód šatny“ (2026-09-29); když výbavu
   nechce, zadá kód motorky znovu (do 10 min) a pokračuje na protokol. Výzva se neukáže při vracení ani při poruše šatny.
2. Po zavření dveří šatny kiosk přijímá **jen kódy téže rezervace** (zámek přejímky, 2026-09-28): zákazník, který právě zavřel
   šatnu, podepíše protokol a zadá kód své motorky; kód kohokoli jiného displej odmítne s „Nejprve musí být dokončena předchozí
   přejímka — zákazník, který právě zavřel šatnu, zadá kód své motorky. Pak přijdete na řadu.“ (nad polem kódu svítí pruh 🔒
   „Probíhá přejímka…“; bez lockoutu). Zámek končí otevřením kóje motorky té rezervace, servisním „Vše vypnout“, nebo po
   `handover_lock_s` (600 s = 10 min, 2026-09-29) bez aktivity zákazníka — kiosk se nikdy nezasekne; servisní hesla a pevné servisní kódy
   procházejí vždy. Zároveň se přes celý displej ukáže **předávací protokol**: výbava s velikostmi (upravitelné chipy z číselníku;
   od 2026-10-05 na konci řady chip **„✕ Neberu“** = zákazník si položku nevzal → edge ji z rezervace odebere, velikost se nepropisuje;
   od 1.2.5 s přístupem do šatny i **výbava navíc** — všechny druhy výbavy, neobjednané ztlumené, výběrem velikosti převzato navíc
   a edge to do rezervace doplní; bez objednané výbavy po zavření šatny nejde dál bez výběru aspoň jedné velikosti),
   vždy i skupina **Výbava motorky** (klíč k držáku mobilu, kotoučový zámek, záznam o nehodě, lékárnička, 2× reflexní vesta —
   leží v motorce v kufru nebo v tankvaku; od 2026-10-02 jen informativně, bez zaškrtávání),
   podpis prstem a potvrzení **kódem motorky** téže rezervace (identita podepisujícího). Od 2026-10-02 ve **2 krocích**:
   1) velikosti zapůjčené výbavy → „Pokračovat“, 2) výbava motorky + podpis + kód (bez zapůjčené výbavy rovnou krok 2). Bez podepsaného protokolu se kóje
   motorky NEOTEVŘE — kód motorky bez podpisu protokol zobrazí a po podpisu kóji otevře sám (`then_open`). Bez dotyku 120 s
   nebo tlačítkem „Zpět“ (v kroku 2 nejdřív zpět na krok 1) protokol zmizí a znovu ho vyvolá jen kód motorky (nebo další zavření šatny) téže rezervace. Podpis se
   nikdy neztratí (trvalá fronta `protocol_queue`, odešle se i po výpadku LTE); podpis ve Velíně (nebo ve starší verzi appky)
   protokol z displeje odstraní real-time (příkaz `protocol_signed`). Automatické vyplnění po 1 h je zrušeno. **Od 2026-10-10
   se protokol samoobsluhy podepisuje JEN na displeji pobočky** — appka ho k vyplnění nenabízí, podepsaný ukáže v dokumentech.
3. Zadá **kód k motorce** → otevře se kóje konkrétní motorky (`box_number` → zóna). Rezervace se aktivuje při otevření kóje
   (jako dosud), ne podpisem.
4. Při otevření se v kóji **rozsvítí bílé světlo, signalizace přejde na zelenou a začne hrát hudba**
   (skladby přiřazené té kóji ve Velíně → „Hudba pobočky“; v režimu `multi` hraje zároveň i venek).
   Po zavření dveří hudba doběhne (10 s) a světlo zhasne (30 s), svítí červená.
5. **Servisní heslo** (Velín → Samoobsluha → Servisní hesla) otevře servisní panel: otevřít
   libovolné dveře, světlo/hudba per zóna, Vše vypnout, stav zařízení, přepárování, restart.
6. **Pevné servisní kódy dveří** (`motogo_box/fixed_codes.py`; od 1.3.1 **ve výchozím stavu vypnuté**): prefix není
   v programu ani v repu — nastavuje se jen v místním `/etc/motogo/config.yaml` jednotky (`service.fixed_code_prefix`,
   min. 6 znaků, tajný; po změně restart služby). Prázdný = pevné kódy nefungují a servis na místě jde servisním heslem
   z Velína (bod 5). Když je nastaven: `<prefix>A` → kóje 1 … `<prefix>G` → kóje 7, `<prefix>H` → šatna (zóna
   `kind: accessories`, jinak zóna 8). Otevřou dveře kdykoli — bez
   rezervace, Velína i internetu — plnou sekvencí zóny jako „Otevřít" v servisním panelu (audit `kind=service`,
   `source=fixed_service_code`). Platí pro ně PIN lockout; v okně diagnostiky nic neotevřou. Servisní kódy, servisní heslo ani
   `open_door` z Velína předávací protokol nespouští ani nevyžadují.

Kódy zákazníků jsou existující `branch_door_codes` (generují se při aktivaci rezervace; kód šatny jen když má rezervace
v šatně co vyzvednout — DB `_booking_needs_locker`). Kód se nespotřebovává: platí opakovaně po celý termín včetně
posledního dne do 24:00. Program je ověří přes RPC `kiosk_resolve_code` (zákaznický kód nese i objekt `protocol` — zda je
předávací protokol podepsán + data pro displej); při výpadku internetu proti **lokální cache** (hashe HMAC + `protocols[]`
z `kiosk_sync_config`) — otevírání funguje i bez LTE. Chybí-li `protocol` úplně (starší backend / cache), hradlo protokolu se
neuplatní (fail-open); podpis pořízený offline odejde z fronty po obnovení spojení.

### Stavový automat zóny (SPEC §9)

`SECURED → (platný PIN) → WAITING_FOR_OPEN → (kontakt otevřen) → DOOR_OPEN → (zavřeno ≥ 1 s)
→ CLOSED_CONFIRMATION → (doběh světla/hudby) → SECURED`. Zámek dostane jen **hardwarový
800ms impulz** (WAV645 flash-on) — nikdy nezůstane pod napětím, ani při pádu programu.
Dveře neotevřené do 30 s → relace končí (OPEN_TIMEOUT, kód lze použít znovu). Dveře
otevřené > 10 min → zelená pulzuje, hudba stop, upozornění do Velína (10/20/30 min).
Více kójí smí být otevřených současně (rozhodnutí §13.7); v režimu `selector` hraje hudba jen v poslední
otevřené, v režimu `multi` v každé otevřené kóji (+ venek); pulzy zámků se nikdy nepřekrývají.

### Venek (zóna 9)

Zóna 9 v šabloně Brno je **venek** — prostor před displejem + venkovní osvětlení (rozhodnutí 2026-09-11). Není to řádek
`branch_doors`: bez zámku, dveřního kontaktu, signalizace, rezervací i dlaždice na displeji. Nastavuje se ve Velíně → Samoobsluha →
hardware → blok **„Venek (zóna bez dveří) — venkovní osvětlení + hudba venku“** (sekce `outdoor` HW mapy: číslo zóny, relé světla
Waveshare — v Brně WAV617-B R1, v režimu `multi` audio výstup + volitelné enable relé zesilovače, doběh světla; „Vymazat venek“ sekci
odstraní). Ve VÝCHOZÍM nastavení se **světlo** rozsvítí při zadání jakéhokoli kódu (první relace) a zhasne `light_after_close_s`
po skončení poslední relace (vlastní doběh venku má přednost před globálním); **hudba venku** hraje při jakémkoli kódu (jen režim
`multi`, doběh `music_after_close_s`).

**Vypnutí hudby (2026-09-14):** hudba se spouští po zadání kódu, jinak je ticho. Protože jsou zesilovače napájené trvale,
má pobočka softwarový vypínač: zaškrtávátko **„Hudba na pobočce"** v sekci Audio umlčí všechno (kóje, šatnu i venek) a sloupec
**„Hudba"** u každých dveří (mapování dveří → zóny) umlčí jen tu jednu zónu — „Podle pobočky" u kójí 1–7, „Nehraje" třeba jen
u šatny. Dveře se otevírají úplně stejně; ruční „Hudba ▶" ve Velíně funguje dál jako servisní zkouška. V HW mapě jde o
`audio.music_enabled` a `zones[].music_enabled`.

**Individuální časování zóny (2026-09-14):** kóje 1–7 mají společné nastavení (sekce „Časování“), ale jedna zóna si smí přepsat
doby `door_open_timeout_s`, `light_after_close_s`, `music_after_close_s` a `maximum_session_s` — typicky ŠATNA, kde se zákazník
převléká déle, než parkuje motorku. Nastavuje se v řádku dveří („Vlastní čas“) v mapování dveří → zóny, prázdné pole = globální
hodnota. Uloží se do `branch_doors.hw.timings`; změna se projeví hned a BEZ přestavby hardwaru (není v `hw_signature`), takže
nezhasne světlo v právě obsazené kóji.

**Zámek bez paměti drží aspoň 1 min (2026-10-06, zadání majitele):** s „Držet zámek do otevření“ zůstane zámek (magnet) po kódu
odjištěný aspoň `timings.lock_hold_min_s` (Velín → Časování „Minimální držení zámku po kódu“, výchozí 60 s, 0–600; 0 = vypnout hned
otevřením) — i když zákazník dveře mezitím otevře a zavře, může je v té minutě otevřít znovu (stejná relace, žádný poplach); relace
skončí až po vypnutí zámku (+ dozvuk ~0,9 s). Hudba, světlo kóje a venek se po zavření řídí jako dřív („Hudba/Světlo po zavření“),
kód motorky zhasne světlo šatny i v této minutě. Na otevření se čeká větší z „Timeout otevření dveří“ a tohoto minima. Impulzní zámek (IBFM) beze změny.

**Vypnutí zámku 2 s po otevření (1.2.9, 2026-10-10, zadání majitele):** magnet pod napětím nešel zavřít — jakmile kontakt hlásí
otevřeno, držený zámek se vypne `timings.lock_release_after_open_s` (výchozí 2 s, 0–30; jen v mapě, Velín ho neposílá) po PRVNÍM
otevření, i před uplynutím minima. Minimum tak platí jen pro čekání na otevření; po vypnutí lze dveře zavřít a do konce doběhu
(„Světlo po zavření“) znovu otevřít v téže relaci jako dřív.

**Šatna drží hudbu do kódu motorky (1.2.10, 2026-10-10, zadání majitele):** po kódu šatny s rezervací (ne vrácení, ne krátkodobý
kód) hraje hudba šatny bez ohledu na dveře, dokud zákazník nezadá kód motorky (kóje motorky se otevře) — dveře šatny lze mezitím
libovolně otevírat a zavírat (táž relace, žádný poplach „otevřeno bez kódu“). Protokol převzetí se ukáže při každém zavření šatny
a při jejím otevření se schová. Pojistka: bez kódu motorky relace skončí `maximum_session_s` po posledním zavření.

**Velikosti výbavy na samoobsluze + protokol jen na displeji (1.2.11, 2026-10-10, zadání majitele):** protokol nabízí helmu
jen S–3XL a bundu, kalhoty a rukavice nejvýš 4XL (boty, kukla a dětská motorka beze změny; modul `gear_limits.py`, CONTRACT §28).
Chybí-li typ v číselníku (živě bunda), použije se záložní řada S–4XL. Rezervovaná velikost mimo rozsah (např. bunda 6XL, helma XS)
se na displeji předvybere jako nejbližší povolená (4XL, S) a podpisem se tak zapíše do rezervace (edge mimo rozsah nic nezapíše).
Hláška „Kóje se otevře až po podpisu“ už nezmiňuje appku — protokol samoobsluhy se podepisuje jen na displeji pobočky.

**Režimy venku (2026-09-14):** venek se nastavuje JINAK než kóje 1–7 a šatna — ty se řídí společným časováním (sekce „Časování“),
venek má v bloku „Venek“ vlastní dvojici přepínačů. **Venkovní světlo:** `Podle relací` (výchozí) \| **`NONSTOP`** (svítí pořád bez
ohledu na zákazníky — pro venkovní prostor u pobočky; doběh se pak neuplatní) \| `Trvale zhasnuto` (nerozsvítí ani relace).
**Hudba venku:** `Při zadání kódu` (výchozí) \| `NONSTOP` \| `Venku nehraje nic`. V HW mapě jde o klíče `outdoor.light_mode`
(`auto`/`always`/`off`) a `outdoor.music_mode` (`session`/`always`/`off`); výchozí hodnoty se do mapy nezapisují. Ruční příkaz
z Velína má přednost i v těchto režimech a drží do zrušení nebo restartu jednotky; „Vše vypnout“ venek zhasne i v režimu nonstop. Z Velína (dlaždice „Venek“ v živém stavu zón) lze světlo ručně rozsvítit (drží do vypnutí) / zhasnout (do
další relace), hudbu spustit / zastavit a spustit test (světlo 1 s + tón 3 s; venek bez relé světla = jen tón; při běžící relaci
jednotka test odmítne). Ruční příkaz světla jednotka při chybě relé neopakuje — Velín dostane `ok:false`, příkaz zopakovat (jen
automatické přechody relace/doběh se po chybě zkoušejí znovu po 5 s). Stav:
`kiosk_devices.status.outdoor` (`api/state → outdoor`). Diagnostika pobočky venek kontroluje (skupina „Venek (zóna 9)“ v protokolu:
relé světla, hudba venku; světlo nikdy nespíná při relaci) a nepočítá ho mezi zóny. Starší zápis výstupu venku
`audio.channels.outdoor` jednotka dál čte (alias); Velín ho při uložení bloku Venek převede na `outdoor.audio`.

## Architektura procesů

| systemd unit | proces | obsah |
|---|---|---|
| `motogo-controller.service` | `python -m motogo_box controller` | Modbus I/O, Shelly, audio, stavové automaty zón, Supabase (heartbeat, sync, příkazy, status), lokální web+WS pro UI (`127.0.0.1:8080`), systemd watchdog |
| `motogo-health.service` | `python -m motogo_box health` | LTE watchdog (ModemManager/NetworkManager → reconnect → USB reset modemu → reboot), teplota/throttling/disk/RAM → `POST /api/health` |
| `motogo-ui.service` | `cage -- chromium --kiosk http://127.0.0.1:8080/` | Dotykové UI na EDATEC (responzivní 100vw×100vh, světlé téma MotoGo24 — viz „Displej“; Wayland kiosk na tty7, skript `scripts/kiosk-ui.sh`) |

Lokální data: SQLite `/var/lib/motogo/motogo.db` (cache kódů, fronta neodeslaných událostí,
PIN lockout, posledních 5000 událostí, trvalá fronta podepsaných protokolů `protocol_queue` — nikdy se nemaže
limitem pokusů), stav health `/var/lib/motogo/health.json`.

## Displej (dotykové UI)

`motogo_box/ui/` (vanilla JS, offline). Od 2026-09-10 **responzivní rozložení 100vw × 100vh** pro široké a nízké
dotykové displeje (žádné pevné 1920×1080; ověřeno 1920×1080, 2560×1080, 1920×720, 3840×1080, 1280×400) a **světlý
design MotoGo24** (barvy webu/appky, logo `ui/logo-light.svg`). Hlavička: logo, lišta 8 jazyků (vždy viditelná, návrat
do češtiny po nečinnosti), **název pobočky** a tečka online. Tělo ve třech sloupcích: výzva + vysvětlivky („Kód najdete
v aplikaci MotoGo24 — v detailu rezervace a ve zprávách — nebo v potvrzovacím e‑mailu.“ / od 2026-10-23 (1.3.0, výpůjčka výbavy) „Berete si oblečení?
Nejdřív kód šatny, pak kód motorky (bez motorky stačí kód šatny). Vlastní výbava? Rovnou kód motorky.“) + pole kódu (**zadávané znaky
jsou viditelné** — žádné maskování tečkami, rozhodnutí 2026-09-11; platí pro kód rezervace, servisní heslo i diagnostický kód)
| klávesnice (numerická / „ABC“ pro servisní hesla, velikost kláves podle místa, vždy ≥ 48 px, nic se nepřekrývá). Dlaždice zón
na zákaznické obrazovce NEJSOU (odstraněny 2026-09-26 — zákazníka rušily; stav zón = servisní panel a Velín). **Vedený tok (2026-09-25):** dokud jsou dveře šatny otevřené, svítí přes celý displej modální hláška
„Šatna: vezměte si výbavu a zavřete dveře — protokol se zobrazí po zavření“ (od 2026-09-28; nejde zavřít, jazyk jde přepnout
lištou v ní); po zavření platí zámek přejímky (jen kódy téže rezervace — ostatním se ukáže „Nejprve musí být dokončena předchozí
přejímka…“ a nad polem kódu pruh 🔒 „Probíhá přejímka — kód motorky zadá zákazník, který právě zavřel šatnu“) a (nebo po
kódu motorky bez podpisu) se přes celý displej otevře **předávací protokol** — hlavička (jméno zkráceně, motorka, období), ve 2 krocích (od 2026-10-02): 1) výbava
řidič/spolujezdec s chipy velikostí + chip „✕ Neberu“ (2026-10-05: položka z rezervace odebrána; řádek přeškrtnutý, klepnutí na velikost ji bere zpět; od 1.2.5 i neobjednané druhy výbavy = výbava navíc) → „Pokračovat“, 2) výbava motorky (jen informace), podpisový canvas, pole „Kód motorky“ (jen když kód
nebyl právě zadán), „Potvrdit a podepsat“; „Zpět“ (v kroku 2 vrací na krok 1); odpočet 120 s bez dotyku („Zavře se za N s“). Po podpisu: „Otevřeno“ + „Protokol podepsán.“ (kóje se otevře sama), nebo
„Protokol potvrzen“ + „Teď zadejte kód motorky.“ (kóji se nepodařilo otevřít → „Kóji se nepodařilo otevřít — zadejte kód motorky
znovu.“). Po kódu displej říká, KAM jít (2026-09-27): kóje „Dveře č. N otevřeny — Běžte ke dveřím č. N.“, šatna „Šatna otevřena —
Vemte za kliku.“ (8 jazyků, `i18n.js` `openedBox/okBox/openedAcc/okAcc`); od 1.2.3 (2026-10-04, na dveřích jsou jen čísla) šatna
s číslem dveří = číslo zóny šatny: „Šatna otevřena — dveře č. 8“ + „Běžte ke dveřím č. 8 a vemte za kliku.“ a modální hláška
„Šatna — dveře č. 8: vezměte si výbavu a zavřete dveře“ (`i18n-locker.js` skupina `lk`, bez známé zóny původní texty). Soubory protokolu: `ui/handover.js`
(overlay, `MG.Handover`), `ui/signature.js` (podpis prstem, PNG 800×260 ≤ 150 kB), `ui/style-handover.css` a texty `ho.*`/`g.*`
v 8 jazycích v `ui/i18n-handover.js` (slučuje se do `MG.i18n`; v `i18n.js` jsou jen `hint2`, texty úspěchu a chyby `protocol_required`/
`protocol_failed`/`handover_in_progress`); PDF protokolu je česky, od 1.2.12 u jiného jazyka dvojjazyčně „jazyk zákazníka / česky“ (závazné české znění;
jazyk obrazovky jde jako `lang`, u češtiny jazyk rezervace — CONTRACT §28).
**Stav tachometru při vrácení (2026-09-29, CONTRACT §30):** kód motorky při VRACENÍ (motorka je po převzetí u zákazníka
≥ 60 min) otevře přes displej kartu „Stav tachometru při vrácení“ (u motorek na motohodiny „Stav motohodin“): název kóje, pole
s šedým placeholderem = poslední známý stav (např. „10 000 km“), řádek „Poslední známý stav…“, číselník, „Zpět“ a „Potvrdit
a otevřít kóji“; odpočet 120 s bez dotyku (`timings.odometer_idle_s`). Hodnota mimo rozsah → „Zadaný stav je nižší než poslední
známý …“ / „… příliš vysoký (nejvýš N km)“ + telefon podpory, kóje zůstává zavřená; platná → „Dveře č. N otevřeny — Běžte ke
dveřím č. N. Stav N km uložen.“ Při převzetí se km nikdy nezadávají (do protokolu je dá jednotka). Soubory `ui/odometer.js`
(`MG.Odometer`), `ui/style-odometer.css`, texty `od.*` v 8 jazycích v `ui/i18n-odometer.js`.
Servisní panel, setup a diagnostika zůstávají tmavé overlaye (`ui/style-overlays.css`), použitelné i na nízkém displeji.
**Název pobočky se bere VÝHRADNĚ z Velína → Pobočky (`name`)** — není-li vyplněný, zůstává místo v hlavičce prázdné
(žádný náhradní text). Texty všech 8 jazyků: `ui/i18n.js` + `ui/i18n-handover.js` (+ `ui/i18n-locker.js`, `ui/i18n-odometer.js`,
`ui/i18n-pickup.js`).
**Výdej až od 12:00 (2026-10-01, CONTRACT §31):** rezervace se slevou 50 % na 1. den za vyzvednutí od 12:00 (samoobsluha, převzetí
na pobočce) se vydává — šatna i motorka — až od 12:00 Prahy v den začátku. Kód zadaný dřív ukáže „Vyzvednutí až od 12:00“ s časem
a minutami (25 s nebo do klepnutí) a výzvu upravit čas vyzvednutí v appce / na motogo24.cz/upravit-rezervaci (sleva zanikne,
rozdíl doplatí, kód platí hned); do PIN lockoutu se nepočítá (`pickup_gate.py`, texty `ui/i18n-pickup.js`).
**Dokončení vrácení a krátkodobý kód (2026-10-06, 1.2.8, CONTRACT §32):** vrácení motorky do kóje v POSLEDNÍ den pronájmu (Praha)
nebo později rezervaci dokončí server sám (`returned_at` = čas finálního zavření dveří kóje podle hodin jednotky); dřívější vrácení
je jen zaparkování. Kód motorky pak platí ještě 15 min po zavření kóje, kód šatny 15 min po zavření šatny při vrácení (bez zavření
šatny platí dál; počítá se jen zavření šatny PO posledním vyjetí motorky — vyzvednutí výbavy při převzetí ne). Jednotka proto posílá u každé události do `branch_door_events` čas na jednotce `ts` (ms, UTC), u událostí relace
`session_id` a fázi tachometru grantu (`odometer_phase`, `odometer_reading_id`). Offline (kód z cache) totéž hlídá
`return_gate.py` (záznam zavření v kv `return_gate`, 3 dny): doběhlý kód = hláška „Tento kód už neplatí…“ bez lockoutu,
ACCESS_DENIED `reason: returned`. Zapomenutá věc po doběhu: obsluha ve Velíně vydá **krátkodobý kód** (6 číslic, 15–120 min,
online i offline) — otevře jen zvolené dveře, bez km, protokolu, výzvy šatny a zámku přejímky.
**Výpůjčka výbavy bez motorky (1.3.0, CONTRACT §33):** rezervace jen výbavy má na pobočce jen kód šatny (+ kód brány). Po zavření
šatny protokol bez motorky (objednané položky, velikosti z ceníku výpůjčky, podpis, pole „Kód šatny“ — identita = kód šatny téže
rezervace), kóje se neotvírá a zámek přejímky končí podpisem. Při další návštěvě (nový kód šatny) podepsané výpůjčky, jejíž šatna
už byla zavřena (záznam jednotky / server), se displej po zavření zeptá „Vracíš všechnu výbavu?“ (Ano / Ne, 60 s; podpis ve Velíně
před převzetím = převzetí, ne vrácení): Ano → událost `GEAR_RETURN_CONFIRMED`, server rezervaci dokončí a kód šatny doběhne
15 min po zavření (offline hlídá `return_gate`); modální hláška šatny při vrácení říká „vrať výbavu a zavři dveře“. Soubory
`handover_gear.py`, `ui/handover-gear.js`, `ui/i18n-gear.js`, `ui/i18n-gear-return.js`, `ui/style-gear.css`.

## Co se nastavuje kde (Velín vs. Raspberry)

**Vše o hardwaru se nastavuje ve Velíně** → Pobočky → Samoobsluha → **„Řídicí jednotka (Raspberry)"**:
- `branch_kiosk_config.hardware` (jsonb) — zařízení (IP Waveshare/Shelly), časování, polling,
  polarita kontaktů (`contacts.closed_level`), bezpečnost (PIN lockout), **audio** (sekce „Audio“: režim `audio.mode`
  `selector`/`multi`, `device` selektoru, `outputs` = pojmenované ALSA výstupy dle `aplay -L`), signalizace, **venek** (sekce
  `outdoor` — blok „Venek“: číslo zóny, relé světla, audio výstup (multi), doběh světla; viz „Venek (zóna 9)“);
- `branch_doors.hw` (jsonb per dveře) — mapa zóny: zámek (coil), kontakt (input), světlo, audio (relé selektoru, v režimu
  `multi` výstup `audio.out` + volitelné enable relé), červená/zelená (Shelly light id). Tlačítko „Načíst výchozí mapu
  (šablona Brno, 8 zón + venek)" předvyplní SPEC §5 — jiná pobočka si mapu upraví (jiný počet zón, jiné adresy);
- **hudba** — blok **„Hudba pobočky“**: nahrání skladeb přetažením a přiřazení kóji / šatně / venku / společné
  (`branch_music_tracks` + bucket `branch-music`); jednotka si soubory stáhne sama (viz „Hudba“);
- servisní hesla, zařízení (ID + token), kamery, měnič FV (URL a interval v bloku Solární elektrárna) — vše v sbaleném bloku **„Nastavení a servis“**
  (přepínač „🔧 Servisní režim“ v hlavičce záložky; v běžném provozu je vidět jen poplach, karta jednotky se zónami, poslední protokol
  diagnostiky, hudba, nastavené kamery/FV — 2026-09-28).
- časování stavu tachometru při vrácení (2026-09-29) v `hardware.timings`: `odometer_grace_min` (60 — opakovaný kód motorky do
  této doby od převzetí / vrácení km nechce) a `odometer_idle_s` (120 — zavření karty km bez dotyku); limit km/den (1000 km,
  24 mth) je na serveru (`_kiosk_odometer`), na jednotce se nenastavuje.
- doběh kódů po finálním vrácení pro offline hradlo (2026-10-06) v `hardware.timings`: `return_code_grace_min` (15 = server GRACE;
  měnit jen spolu se serverem).
Program si konfiguraci stahuje každých 60 s (`kiosk_sync_config`) a při změně zařízení/zón
bezpečně přestaví I/O (vše vypnout → nové zóny).

**Na Raspberry se lokálně nastavuje jen:**
- `/etc/motogo/config.yaml` — Supabase URL/anon key, ID + token zařízení (nebo párování z UI),
  cesty, intervaly, sekce `health` (LTE watchdog) a `diagnostics` (kód pro diagnostiku pobočky
  z displeje, porty/podsítě scanu, limity běhu, `zone_test`); vzor `config/config.example.yaml`;
- `/etc/motogo/hardware.yaml` — **výchozí** HW mapa (kopie `config/brno-9zone.yaml`), použije se
  jen dokud Velín nepošle vlastní; Velín má vždy přednost.

## Instalace krok za krokem

1. **Image:** Raspberry Pi OS **Bookworm 64-bit Lite** (Raspberry Pi Imager: nastav hostname
   `motogo-<pobocka>`, uživatele pro SSH, lokalizaci `cs_CZ`, časovou zónu Europe/Prague). Nabootuj, `sudo apt update && sudo apt full-upgrade -y`.
2. **Rozbal program** (např. `git clone` repa nebo `scp` složky `raspberry/motogo-box`) a spusť:
   ```bash
   cd raspberry/motogo-box
   sudo MOTOGO_APN=internet.t-mobile.cz ./scripts/install.sh
   ```
   Instalátor je idempotentní (14 kroků): nainstaluje balíčky (python3-venv, mpv, cage, chromium,
   network-manager, modemmanager, alsa-utils, rsync, kbd, polkitd, unattended-upgrades), vytvoří uživatele `motogo`,
   zkopíruje program do `/opt/motogo` (venv + pip — bez internetu jen varuje a pokračuje) a root-owned kopie
   `motogo-update` / `motogo-usbreset` / `motogo-sysupdate` do `/usr/local/sbin` (krok 3; zdroj aktualizací
   `/etc/motogo/source_dir`), založí `/etc/motogo/config.yaml` a `hardware.yaml` (existující nepřepisuje),
   `/var/lib/motogo/music` + `music/tracks` + root-owned logy `/var/log/motogo-*.log` (krok 6), **Audio** (krok 7:
   šablona udev pravidel `systemd/70-motogo-audio.rules` → `/etc/udev/rules.d/` pro stálá jména USB zvukovek — živý
   soubor s aktivními pravidly se NEpřepisuje; reload udev; výpis karet `aplay -l` a zařízení pro `audio.outputs`
   `aplay -L`), udev pravidlo modemu (krok 8), `/etc/motogo/modem_vidpid`, NM profily (krok 9), sudoers (krok 10:
   reboot, restart motogo-*, motogo-update / -usbreset / -sysupdate BEZ argumentů, nmcli lte, mmcli signal-setup) +
   polkit pravidlo pro UI, **OS záplaty** (krok 11:
   `/etc/apt/apt.conf.d/52motogo-unattended` = jen Debian-Security, bez automatického restartu, + drop-in
   `apt-daily-upgrade.timer` 04:00 ± 20 min, `Persistent=false`; `MOTOGO_SKIP_APT=1` → jen varování, že balík chybí),
   systemd unity, dobíjení RTC baterie (`dtparam=rtc_bbat_vchg=3000000`), vypne `getty@tty7`, služby spustí.
   Zadává se interaktivně nebo přes env: `MOTOGO_DEVICE_ID`, `MOTOGO_DEVICE_TOKEN`, `MOTOGO_APN`,
   **`MOTOGO_SIM_PIN`** (PIN SIM je u všech poboček **1234** — výchozí hodnota install.sh; jiný PIN = `MOTOGO_SIM_PIN`; při
   opakované instalaci má přednost PIN už uložený v profilu `motogo-lte` (bez env se ponechá); explicitně prázdné `MOTOGO_SIM_PIN=`
   = SIM bez PINu a uložený PIN z profilu odstraní; zapíše se do `[gsm] pin=` profilu `motogo-lte`, jinak zůstane modem ve stavu
   `locked` a LTE nikdy nenaběhne), `MOTOGO_DIAG_CODE`
   (při založení `config.yaml` se jinak vygeneruje náhodný kód `diagNNNN` — žádný veřejný default z repa;
   existující kód se bez této proměnné nemění; kód se zadává na zákaznické klávesnici a chybné pokusy se
   počítají do lockoutu) a `MOTOGO_MODEM_VIDPID` (výchozí `1e0e:9001`).
   **USB zvuková karta:** instalátor ji najde přes `aplay -l` (název obsahuje `USB`/`AXAGON`) a při založení
   `hardware.yaml` nastaví `audio.device: alsa/plughw:CARD=<název>`; není-li karta připojená, varuje
   (bez toho hraje hudba z HDMI monitoru). Výsledný diagnostický kód, PIN, kartu i VID:PID vypíše shrnutí.
   **UI na tty7:** unit `motogo-ui` před startem přepne VT (`ExecStartPre=-+/usr/bin/chvt 7`) a instalátor
   nainstaluje `/etc/polkit-1/rules.d/50-motogo-kiosk.rules` (motogo smí `org.freedesktop.login1.chvt`);
   bez toho logind odmítne `Session.Activate` pro neaktivní session a cage se restartuje do nekonečna.
3. **Diagnostika pobočky hned po nahrání:** na displeji (setup obrazovka → „🔍 Diagnostika pobočky", nebo hlavní
   klávesnice) zadej diagnostický kód → kompletní běh: rozhraní/routy/DNS, LTE, internet, spojení s Velínem,
   dostupnost všech modulů z HW mapy, software a služby, konfigurace zón, HW test každé prázdné kóje (světlo,
   zelená, tón, dveřní kontakt, klidový stav zámku, Shelly), **scan celé LAN** (TCP porty 502/80/443/22/8080…,
   identifikace Waveshare přes Modbus a Shelly přes RPC, MAC z ARP) a **protokol „kde je problém a co s tím“ na
   displeji i ve Velíně** (blok „Kompletní diagnostika pobočky"; před spárováním se odešle po spárování, zóny se
   berou z lokální `hardware.yaml`). Viz níže.
4. **Párování:** ve Velíně → Samoobsluha → Řídicí jednotka → přidat zařízení → ID + token.
   Zadej do `config.yaml` (`device.id/token`) nebo na dotykovém UI (setup obrazovka / servisní panel → Přepárovat).
5. **Síť (SPEC §4):** internet jde **výhradně přes GSM modul** (`motogo-lte`, metrika 100, záložní DNS 1.1.1.1/8.8.8.8) — **NIKDY kabelem, žádné alternativy neexistují (rozhodnutí majitele 2026-09-27)**; profil `motogo-lan`
   = eth0 jen pro moduly: statické `192.168.50.10/24` + `192.168.1.253/24`, `never-default`, bez DNS. Hybrid s DHCP z routeru a „záložní
   brána kabelem“ (26. 9.) byly zrušeny — router na pobočce není a trasa přes eth0 blokovala LTE; dispečer i health ji teď mažou (`NET_FIX`).
   Ruční nasazení: `sudo /opt/motogo/scripts/set-static-lan.sh` (NM nahradí aktivní profil atomicky, konkurenčním
   profilům vypne autoconnect). **Přes SSH na eth0 spojení spadne** (IP se
   mění) — skript se sám odpojí od terminálu, doběhne a výstup nechá v `/var/log/motogo-set-static-lan.log`;
   připoj se znovu na `192.168.50.10`.
   Kontrola LTE: `mmcli -m any`, `nmcli con show motogo-lte`
   (stav `locked` = chybí PIN → `sudo ./scripts/install.sh`; PIN SIM je u všech poboček **1234** — výchozí hodnota install.sh,
   jiný PIN = `MOTOGO_SIM_PIN`).
6. **Waveshare (SPEC §4/§6)** — ve webovém rozhraní modulu (výchozí IP viz manuál Waveshare):
   statická IP `192.168.50.20` (WAV645), `.21` (WAV617-A), `.22` (WAV617-B), maska `/24`, bez brány;
   `mode: TCP server`, `protocol: Modbus TCP`, `port 502`, `unit id 1`, `gateway type: multi-host
   non-storage`, interní sériovka `115200-8-N-1`. WAV617: všech 8 relé v režimu **Normal** (program
   si to při startu vynutí zápisem `0x1000–0x1007 = 0`).
7. **Shelly Pro RGBWW PM (SPEC §5/§7):** profil **Lights ×5**, statická IP `192.168.50.31–34`,
   cloud vypnout, Bluetooth vypnout, autentizaci RPC nezapínat (LAN je izolovaná). Ověření:
   `curl -s http://192.168.50.31/rpc/Shelly.GetStatus`.
8. **Zvuková karta:** instalátor USB kartu (AXAGON) najde sám a při založení `hardware.yaml` nastaví
   `audio.device` (viz krok 2); zkontroluj shrnutí instalace nebo `aplay -l` → název karty (např. `Device`)
   a do Velína zadej `audio.device` = `alsa/plughw:CARD=Device` (Velín má přednost před `hardware.yaml`).
   Hlasitost karty `alsamixer -c Device`. Test bez zón: `speaker-test -D plughw:CARD=Device -c 1 -t wav -l 1`.
   **Režim `multi` (9 nezávislých kanálů):** každá místnost vlastní kartu/výstup — kartám dej stálá jména podle USB
   portu (`/etc/udev/rules.d/70-motogo-audio.rules`, `HARDWARE.md` §4), pak ve Velíně → hardware → Audio: režim
   `multi`, výstupy `alsa/plughw:CARD=<jméno>` z `aplay -L`, u dveří role Audio = výstup, výstup venku v bloku Venek.
9. **Hudba:** ve Velíně → Samoobsluha → **„Hudba pobočky“** — přetáhnout soubory, zvolit cíl (společná / kóje /
   šatna / venek); jednotka si je stáhne sama do `/var/lib/motogo/music/tracks`. Ruční soubory přímo v
   `/var/lib/motogo/music` (vlastník `motogo`) = společná hudba. Náhodné míchání, smyčka, jen během relace (viz „Hudba“).
10. **Ověření na místě:** servisní heslo → servisní panel → u každé zóny „Otevřít" (světlo, zelená,
   hudba, zámek) a zkontrolovat, že po zavření dveří přejde stav na `CLOSED_CONFIRMATION → SECURED`.
   Checklist před provozem je v `HARDWARE.md`.

## Provoz

```bash
systemctl status motogo-controller motogo-health motogo-ui
journalctl -u motogo-controller -f          # události zón, Modbus, Supabase
journalctl -u motogo-health -f              # LTE, teploty, reconnecty
curl -s http://127.0.0.1:8080/api/state | python3 -m json.tool   # živý stav (= kiosk_report_status)
curl -s 'http://127.0.0.1:8080/api/events?limit=50'              # posledních N událostí
sudo systemctl restart motogo-controller    # bezpečný restart (all relays off při startu i stopu)
sudo /usr/local/sbin/motogo-update          # aktualizace software ručně (viz Aktualizace; log /var/log/motogo-update.log)
sudo /usr/local/sbin/motogo-sysupdate       # apt full-upgrade ručně (nikdy nerestartuje; REBOOT_REQUIRED=/UPGRADED= na konci)
systemctl list-timers apt-daily-upgrade.timer   # záplaty OS: další běh 04:00 ± 20 min; log /var/log/unattended-upgrades/
ls /run/reboot-required* 2>/dev/null        # existuje = OS čeká na restart (Velín chip „Restart OS potřebný“)
```
Watchdog: controller posílá `WATCHDOG=1` jen pokud běží čtení kontaktů (jinak restart do 60 s,
`WatchdogSec=60`); health má `WatchdogSec=300` (jeden cyklus s nmcli/USB resetem trvá až ~100 s).

**Hlídka I/O sítě (health, NEW 2026-09-20):** každý cyklus se kontroluje, že `health.lan_interface` (eth0) má
IPv4. Když má LINK, ale ne adresu (`no_address` — profil `motogo-lan` nenaskočil), health nejdřív doplní adresy
I/O sítě dispečerem (`sudo /etc/NetworkManager/dispatcher.d/50-motogo-lan-addr eth0 manual`) a pak profil nahodí
(`sudo nmcli -w 20 con up motogo-lan`), nejvýš 1× za `lan_recover_s`, výchozí 300 s; `0` = jen hlásit.
Chybějící LINK (`no_link`) je HW závada — kabel, switch, port — a **nic se nespouští**, aby se neutápěla
skutečná příčina; jde jen hlášení do `health.lan` (a tím do Velína) a JEDEN řádek do logu při změně stavu.
Při startu program VŽDY vypne všechna relé, Shelly a audio, načte kontakty, zavřeným zónám rozsvítí
červenou a teprve pak povolí zadávání kódů (SPEC §12).

Health sonduje internet na **třech nezávislých cílech** (`health.probe_url` = Supabase, `google.com/generate_204`,
TCP 1.1.1.1:443) a za výpadek považuje jen stav, kdy selžou všechny — výpadek Supabase nebo DNS operátora
tedy nespustí reconnect/USB reset/reboot. Hlásí-li modem `locked` (SIM PIN) nebo `failed` kvůli SIM, politika
obnovy stojí a v payloadu je `lte.error` (`sim_locked`/`sim_puk`/`sim_missing`/`sim_error`) — viz Řešení problémů.
Sonda na Supabase vrací **401** (bez `apikey`) — a je to tak správně: jakákoli HTTP odpověď dokazuje,
že se tam jednotka dosáhla, takže se počítá jako dostupné. O výpadku internetu rozhodují jen **google generate_204 a TCP 1.1.1.1**; `probe_url` (Supabase) se měří
dál, ale nerozhoduje — hlásila „nedostupné" i když internet fungoval, a výpadek Supabase není důvod
resetovat modem. V payloadu je nově `lte.usb_present` / `lte.modem_gone` (modem na USB vs. v MM) a
`lte.last24h` = kolikrát se za 24 h dělal reconnect / modem_reset / usb_reset / reboot (celková
počítadla rostou donekonečna — 1584 reconnectů nikomu nic neřeklo).
Zámek SIM se pozná z mmcli `unlock-required` NEZÁVISLE na `state` (zamčená SIM se po restartu modemu umí tvářit
jako `searching`); `lte.unlock_retries` říká, kolik pokusů o PIN zbývá. **Doporučené nastavení pobočky: PIN na SIM
vypnutý** — jinak LTE po každém restartu závisí na tom, že PIN v profilu `motogo-lte` pořád sedí.

**Souborový systém — rozhodnutí (SPEC §11):** root zůstává **read-write, overlay se nezapíná**. `/var/lib/motogo`
(SQLite cache kódů + fronta událostí, `health.json`, hudba), `/var/log` a NM profily musí přežít restart a oddělený
rw oddíl program nepodporuje. Ochrana dat: SQLite WAL, průmyslová microSD (pSLC/„High Endurance“, A2) a záložní
napájení RPi (UPS); overlay nikdy nezapínat před go-live ani bez přesunu dat na jiný oddíl.

**Simulátor pro vývoj (bez hardwaru):**
```bash
python3 -m venv venv && venv/bin/pip install -r requirements-dev.txt
venv/bin/python -m motogo_box simulate &                 # WAV645/WAV617 Modbus + 4× Shelly na localhostu
cat > /tmp/motogo-sim.yaml <<'Y'
paths: { data_dir: /tmp/motogo-sim, music_dir: /tmp/motogo-sim/music, hardware_file: config/sim-9zone.yaml, mpv_socket: /tmp/motogo-sim/mpv.sock }
Y
MOTOGO_CONFIG=/tmp/motogo-sim.yaml venv/bin/python -m motogo_box controller   # UI na http://127.0.0.1:8080/
curl -X POST http://127.0.0.1:18099/sim/input -d '{"dev":"wav617a","input":0,"value":false}'  # „otevři dveře" zóny 1
venv/bin/python -m pytest -q                                                 # testy (bez sítě)
venv/bin/python -m motogo_box check-config config/brno-9zone.yaml            # validace HW mapy
```

## Hudba

Hudba se nahrává **ve Velíně** → Pobočky → Samoobsluha → blok **„Hudba pobočky“**: přetažením souborů z PC do drop
zóny (nebo kliknutím vybrat víc souborů) a volbou cíle — **Všechny kóje (společná)**, **Kóje 1–N**, **Šatna**, **Venek**.
Formát libovolný, co přehraje mpv/ffmpeg (mp3, wav, flac, ogg/oga/opus, m4a/aac, wma, aiff, webm/mkv), max 200 MB na
soubor, nic se nepřekódovává. V seznamu lze měnit pořadí (▲▼), název, cíl, skladbu vypnout, přehrát v prohlížeči,
stáhnout nebo smazat (smaže i soubor v úložišti).

**Uvítací a návratová skladba (2026-09-28):** po zákaznickém kódu (šatna i kóje) hraje dokola **1. skladba** cíle (uvítací) —
i když zákazník otevře 2–3× nebo se za hodinu vrátí pro zapomenutou věc. Když od **prvního otevření rezervace** uplyne
`timings.music_return_after_min` (Velín → Časování „Hudba návratu po“, výchozí 180 min), zákazník přijel vracet → hraje **2. skladba**.
Pořadí = ▲▼ v Hudbě pobočky (štítky „Uvítací“ / „Návrat“); chybí-li cíli 1./2. skladba, vezme se ze Společné, má-li jen jednu,
hraje i při návratu. Servisní otevření a ruční „Hudba ▶“ hrají celý seznam (`music_phase.py`, kv `booking_first_open`).

**Co hraje po zadání kódu:** kód kóje → skladby té kóje; kód šatny → skladby šatny; **venek hraje při jakémkoli kódu**
(dokud běží aspoň jedna relace, + doběh `timings.music_after_close_s` po poslední). Cíl bez vlastních skladeb hraje
**společnou** hudbu (Všechny kóje + ruční soubory přímo v `/var/lib/motogo/music`); nemá-li ani tu, nehraje nic
(Velín u cíle ukáže „0 — nehraje nic“). Náhodné míchání (`audio.shuffle`), smyčka, fade-in/out; po zavření dveří
doběh `music_after_close_s` (10 s). **Od 2026-10-06 hraje hudba po každém kódu (i pozdním otevření) vždy OD ZAČÁTKU** — dřív
pokračovala tam, kde se minule pozastavila; druhý kód během hraní ji jen přetočí na začátek (bez nového náběhu). Ruční „Hudba ▶“
z Velína a venek pokračují jako dřív. **Zkrácení skladby na konci** (Velín → Hudba pobočky → Konec, např. 4:02 =
`branch_music_tracks.end_s` 242 s): soubor se nemění ani znovu nestahuje, jednotka si vedle něj vytvoří `tracks/<id>.edl` a mpv
přehraje jen 0 … 4:02 (dokola i od začátku); zrušený konec EDL smaže (`music_edl.py`, CONTRACT §7a).

**Režimy (Velín → hardware → sekce Audio, `audio.mode`):**
- `selector` (výchozí, dosavadní zapojení): 1 mono zesilovač + reléový přepínač reproduktorů — hraje vždy jen **jedna**
  kóje (poslední otevřená), ale už s vlastním playlistem; **venek v tomto režimu nefunguje** (jednotka to hlásí jako
  „Upozornění:“ v `config_problems`).
- `multi` (7 kójí + šatna + venek = 9 nezávislých kanálů): každá místnost má **vlastní zvukový výstup** (USB zvukovka
  nebo pár vícekanálové karty, `HARDWARE.md` §4) a vlastní proces mpv → hraje současně v libovolném počtu kójí, každá
  svůj playlist, venek při jakémkoli kódu. Ve Velíně: režim `multi`, seznam výstupů (název → ALSA zařízení dle
  `aplay -L`, např. `alsa/plughw:CARD=Box1`; tlačítko „Vzor 9 výstupů“), výstup venku v bloku **Venek** (sekce `outdoor`), u každých dveří role
  Audio = výstup (volitelně + „enable“ relé zesilovače). Změna režimu/výstupů = bezpečná přestavba jednotky (počká,
  až v žádné kóji nikdo není).

**Jednoduché zapojení (2026-09-28, 1 reproduktor v šatně):** Velín → hardware → Audio → **„Jen šatna (1 výstup)“** → Uložit
→ **„Test výstupu“** (pípnutí 3 s, funguje i bez hudby) → nahrát skladby s cílem Šatna/Všechny → kód šatny = hudba v šatně.
Zařízení výstupu **Automaticky** = jediná USB zvuková karta, u více adaptérů **USB port** ze seznamu, který jednotka hlásí sama
(`status.audio.cards`); **Mono** pro reproduktor na jednom kanálu zesilovače. Dveře bez výstupu = **bez reproduktoru** — po kódu
nehrají a diagnostika to nehlásí jako chybu; rozšíření na 9 kanálů = jen další výstupy ve Velíně (`HARDWARE.md` §4).
Diagnostika: „Hudba — zapojení“, „Zvukové karty (ALSA)“ (karta nenalezena = červeně), „Přehrávač outN“, „Hudba — Šatna: N skladeb“.

**Synchronizace na jednotce:** seznam skladeb přichází s konfigurací (`kiosk_sync_config.music`, á 60 s); jednotka si
soubory sama stáhne z bucketu `branch-music` do `/var/lib/motogo/music/tracks/<id>.<ext>` (max 3 najednou, index
v SQLite kv `music_index`), odebrané smaže, hrající kanál nikdy neutne (nový playlist až po zastavení). Nestažená
skladba se opakuje s rostoucím odstupem (2 min … 6 h); ve Velíně chip **„Jednotka: n/m staženo / stahuje k /
k selhalo“** a tlačítko **„Znovu synchronizovat“** (= `sync_config`, selhané zkusí hned). Stav: `api/state → audio`
(`mode`, `playing_zones`, `channels`, `players`, `library`), log `journalctl -u motogo-controller | grep motogo.music`.

## Vzdálené příkazy z Velína (`kiosk_commands`)

| příkaz | parametry | akce |
|---|---|---|
| `open_door` | `door_id` / `zone` / `box_number` | plná přístupová sekvence zóny (servisní otevření) |
| `music_on` / `music_off` | `zone?` / `door_id?` / `box_number?` | hudba v zóně (bez zóny první) / stop — se zónou jen tato kóje (multi: ostatní hrají dál), bez zóny vše; `zone` = venek → hudba venku ručně (jen multi, jinak `outdoor_requires_multi`) |
| `light_on` / `light_off` | `zone` / `door_id` | bílé světlo; `zone` = číslo venku → venkovní světlo ručně (on drží, off zhasne do další relace) |
| `set_signal` | `zone`, `signal` (`red/green/off/green_pulse/red_blink/both_blink`) | ruční signalizace |
| `zone_test` | `zone` | test bez zámku: světlo → zelená 1 s → červená → světlo off; audio 3 s; `zone` = venek → světlo 1 s (jen s relé světla) + tón venku 3 s (jen multi), při relaci `busy` |
| `audio_test` | `zone` \| `out`, `seconds?` | testovací tón (ne hudba) v zóně / na výstupu N s |
| `all_off` | – | vše vypnout (relé, Shelly, audio), zóny zabezpečit |
| `identify` | `label?` | „Tady jsem" na displeji + 3× bliknutí zelené |
| `reload` / `sync_config` | – | stáhnout konfiguraci, cache kódů a seznam hudby (sync knihovny na pozadí; selhané stahování zkusí hned — Velín „Znovu synchronizovat“); zároveň vrátí trvale odmítnuté podpisy protokolů (`protocol_queue` `failed`) do fronty a hned je zkusí odeslat |
| `restart` | – | restart procesu controlleru |
| `reboot` | `wait_idle?`, `wait_idle_s?` | `systemctl reboot`; s `wait_idle:true` (Velín „Restart OS“ v bloku Aktualizace) až když je box volný — hned vrací `{scheduled}`, průběh v `status.update` |
| `update_software` | `ref?` (sha 7–40), `rollout_id?`, `wait_idle_s?` (výchozí 1800) | naplánuje `sudo /usr/local/sbin/motogo-update` (root-owned kopie `scripts/update.sh`: git fetch + ff-merge na `ref` / větev, pip, restart) — provede se, až je box volný; hned vrací `{scheduled}`; odmítne `invalid_ref` / `update_in_progress` |
| `update_system` | `rollout_id?`, `wait_idle_s?`, `auto_reboot?` | naplánuje `sudo /usr/local/sbin/motogo-sysupdate` (apt full-upgrade, bez restartu); `auto_reboot` = po novém jádru `systemctl reboot`, až je box volný |
| `http_get` / `camera_control` | `url` | HTTP GET na LAN (kamery, měnič) |
| `diagnostics` | `mode?` (`full` výchozí / `network` = jen síť), `cameras?` (seznam z Velína), `reason?` | kompletní diagnostika pobočky na pozadí (1–4 min; `network` 10–60 s); report + protokol → `kiosk_report_diagnostics` (Velín blok „Kompletní diagnostika pobočky") |
| `screen_mirror` / `screen_input` | `session_id`, `on`, `control` / `kind` tap\|dialog, `x`, `y`, `text` | **2026-09-27:** zrcadlení obrazovky do Velína přes Chrome DevTools (jen 127.0.0.1:9222) + klepnutí z Velína („Ovládat“); karta jednotky → „🖥 Obrazovka“; jen dokud je panel ve Velíně otevřený (max 10 min, ≤ 1 fps, jen změny, ~50 kB/snímek), kiosk nic nezobrazuje — CONTRACT §29 |
| `protocol_signed` | `booking_id` | předávací protokol podepsán jinde (Velín / starší verze appky — vkládá DB trigger po podpisu): jednotka ho sundá z displeje; kóji otevře jen když zákazník právě u displeje čeká s právě zadaným kódem motorky. Pojistka = `protocols[]` při dalším `sync_config`. Starší software hlásí `unknown_command` — není to porucha |

Příkazy chodí přes Supabase Realtime (broadcast) s pojistkou pollingu každých 10 s; výsledek
se hlásí přes `kiosk_complete_command`. Živý stav zón vidí Velín z `kiosk_report_status` (30 s).
Dokud běží aktualizační skript (git/pip/apt), jednotka odmítá `restart` i `reboot` s `update_in_progress`.

## Diagnostika pobočky

Jeden běh (`motogo_box/diagnostics.py` + `diag_steps.py` + `diag_protocol.py` + `diag_hints.py` + `net_scan.py`)
prověří celou pobočku a vydá **protokol „kde je problém a co s tím“**. Režim **kompletní** (`full`, výchozí,
1–4 min, limit 240 s) kontroluje:
- **Řídicí jednotka:** verze, uptime, teplota CPU, throttling/podpětí, disk, RAM, NTP, ready, chyby HW mapy.
- **Program a služby:** `motogo-controller/health/ui` (systemctl), selhané jednotky, stáří health hlášení, mpv + hudba
  (soubory/playlist), fronta neodeslaných RPC, cache kódů (stáří), PIN lockout, chyby za 24 h, poslední aktualizace,
  „restart OS potřebný“.
- **Síť:** rozhraní + IP/MAC, výchozí brána (chybí / vede přes eth0), DNS; **LTE** (mmcli/nmcli: stav, operátor,
  RSSI/RSRP/RSRQ/SNR); **internet** (DNS překlad, TCP 1.1.1.1:443, HTTP sondy); **Velín** (párování, heartbeat, realtime).
- **Moduly Waveshare/Shelly:** každé zařízení z HW mapy — TCP, ping, identifikace (WAV645/WAV617 přes Modbus FC01/FC02,
  Shelly přes `Shelly.GetDeviceInfo`), shoda typu s konfigurací, IP konflikt, online v programu.
- **Konfigurace pobočky:** zóny/dveře s HW mapou, chybějící role (zámek/kontakt = chyba, ostatní varování), dveře ve
  Velíně bez mapy, duplicitní kanály, časování mimo rozsah.
- **Zóny a periferie (každá kóje):** dveřní kontakt — hodnota z modulu vs. stav programu; zámek — modul online a relé
  v klidu ROZEPNUTÉ (**jen čtení, zámek se nikdy nespíná**); HW test světlo → zelená 1 s → obnova → tón 3 s a
  skutečný stav Shelly (`Light.GetStatus`) vs. požadovaná barva.
- **Venek (zóna 9, je-li nastaven):** modul relé venkovního světla online a stav relé (jen čtení), HW test světlo 1 s → obnova
  + tón venku 3 s (jen `multi`; nikdy při běžící relaci); v konfiguraci položka „Venek“. Do počtu zón se nepočítá.
- **Napájení (FV):** `power_status_url` pobočky (HTTP + JSON: SOC, napětí, výkony, síť) — nenastaveno = přeskočeno.
- **Kamery:** snapshot/stream URL předané Velínem (HTTP, tělo streamu se nečte); bez seznamu = přeskočeno.
- **Ostatní zařízení v LAN:** scan podsítí vlastních rozhraní + `diagnostics.scan_subnets` (porty `scan_ports`,
  identifikace Modbus/Shelly/HTTP, MAC z ARP) — cizí Modbus/Shelly mimo mapu = varování; tabulka ARP; průběh kroků.

Režim **jen síť** (`network`, 10–60 s, limit 120 s) = jen síťové kroky (systém, rozhraní, LTE, internet, Velín, moduly, LAN, ARP).

**Bezpečnost HW testu:** světlo/zelená/tón se spíná JEN v kóji bez relace, bez poruchy, s online I/O a připravenou
jednotkou; obsazená kóje se jen přečte (`session_active`). Zámek se **nikdy** nepulzuje. Test má rozpočet (nespustí
se, když by se do limitu nevešel; při přerušení se světlo a signalizace vždy obnoví a tón zastaví). Pobočka, kde technik
nechce blikat: `diagnostics.zone_test: false` v `config.yaml` (zóny se jen čtou).

**Spuštění:** (a) Velín → Samoobsluha → „Kompletní diagnostika pobočky (Raspberry)“ → **🔍 Kompletní diagnostika**
(příkaz `diagnostics {mode:'full', cameras}`) nebo malé **jen síť**; Velín ukazuje průběh „krok X (n/m)“ a čeká na
report až 5 min; (b) na displeji zadat `diagnostics.code` z `config.yaml` (hlavní klávesnice nebo setup obrazovka →
„🔍 Diagnostika pobočky“; funguje i před spárováním a při startu HW); (c) servisní heslo z Velína s účelem „diagnostika"
(jen diagnostika, nic neotevírá) nebo běžné servisní heslo → servisní panel → „🔍 Diagnostika pobočky". Displej i hesla
spouští vždy kompletní běh; jeden běh najednou (`already_running`).

**Protokol** (stejný na displeji i ve Velíně): hlavička (pobočka, jednotka, verze, datum, trvání, režim, výsledek
„Pobočka je v pořádku“ / „N problémů, M varování“, počty kontrol), blok **Kde je problém** (každá chyba: kontrola —
zjištění — „→ Co s tím“ = konkrétní rada s modulem/kanálem/IP), **Varování**, pak sekce Řídicí jednotka, Program a
služby, Síť, LTE, Internet, Spojení s Velínem, Moduly Waveshare / Shelly, **Historie sítě (2026-09-26: vzorky health á 30 s
7 dní v `net_history`, výpadky internetu za 24 h / 7 dní s délkou a stavem LTE/modemu/kabelu, události INTERNET_DOWN/UP a
LTE_RESET, časová osa; Velín navíc ukáže syrové logy NetworkManager/ModemManager/jádra/health, profily nmcli, trasy a DNS —
„Technický detail sítě“)**, Automatické zřízení modulů (adresy jednotky
vč. 192.168.1.253, vyhledávání ZLAN UDP 1092 — které moduly odpověděly, na jaké IP, zda jsou v mapě / čekají na
přiřazení / chybí), Konfigurace pobočky, Zóny a periferie
(souhrn kóje + položka na každý nález), Napájení (FV), Kamery, Ostatní zařízení v LAN, Průběh diagnostiky (kontroly OK
sbalené). Velín: jen **poslední protokol každé jednotky** (2026-09-28: bez historie a exportu) + **Kopírovat** (textový protokol do
schránky); sbalený „Technický detail sítě“ (syrové tabulky, celý JSON).
Uložení: overlay na displeji + `GET /api/diagnostics` (localhost), Supabase `kiosk_diagnostics` (jen poslední na
zařízení, přes `kiosk_report_diagnostics` z outboxu — před spárováním se odešle po spárování), souhrn do `kiosk_logs`
(zdroj `diagnostics`), SQLite kv `last_diagnostics`. Starší reporty bez protokolu se zobrazí jako dřív (jen síťový detail).

**Konfigurace (`config.yaml` → `diagnostics:`):** `code`, `scan_ports`, `scan_timeout_ms`, `scan_concurrency`,
`scan_subnets`, `max_hosts`, `internet_urls`, `timeout_s` (jen síť, 120), `full_timeout_s` (kompletní, 240),
`zone_test` (true), `camera_timeout_s` (6 — kamery i měnič FV).

## Aktualizace

**Verze a release.** Jednotka hlásí `<verze>+<git sha7>` (heartbeat); Velín porovnává sha s nejnovějším releasem. Release =
commit v `main`, který změnil `raspberry/motogo-box/**` — po merge ho workflow `.github/workflows/release-motogo-box.yml`
zapíše do `kiosk_releases` (verze, sha, zpráva, autor, datum). **Push do main NIKDY jednotky neaktualizuje sám.** Ruční běh
workflow (Actions → Run workflow, vstup `commit` = plný sha z main) slouží jen k doplnění chybějícího NOVĚJŠÍHO commitu (např.
tabulka při prvním nasazení ještě neexistovala — workflow na ni čeká ~5 min a pak skončí varováním); starší commit workflow
odmítne; červený běh = chyba psql (issue se nezakládá).

- **Jedna jednotka:** Velín → Samoobsluha → Řídicí jednotka → „Aktualizovat software“ (`update_software`). Příkaz se jen
  NAPLÁNUJE a provede se, až v boxu nikdo není (žádná relace, neběží diagnostika — nejdéle „čekání na klid“ `wait_idle_s`,
  výchozí 30 min, pak i tak). Výsledek poznáte z hlášené verze a řádku „Aktualizace: čeká na klid / probíhá / selhalo“
  (`status.update`). Během běhu skriptu se `restart`/`reboot` odmítají (`update_in_progress`).
- **Všechny pobočky:** Velín → Pobočky → „Aktualizace řídicích jednotek (všechny pobočky)“: seznam releasů, tabulka jednotek
  (verze, Aktuální/Zastaralá, stav aktualizace, OS + jádro + datum záplat, chip „Restart OS potřebný“, tlačítka „Restart OS“
  a „Aktualizovat OS“ pro jednu jednotku), „Aktualizovat všechny pobočky“ → dialog (kanárek, sledování min, čekání na klid s)
  → **kanárek → sledování (soak: bez chyb v `kiosk_logs`, online) → zbytek poboček**; průběh po jednotkách, „Zrušit“,
  „Zkontrolovat teď“ (jinak vyhodnocení každých 5 min přes pg_cron); nastavení automatiky; historie posledních 10. Chyba,
  výpadek nebo timeout kanárka rollout zastaví — ostatní jednotky se netknou. Offline jednotky se zkouší až 24 h.
- **Noční automatika:** v nastavenou hodinu (výchozí 03:00 Prahy) se sama spustí aktualizace na nejnovější release, pokud
  nějaká jednotka viděná za posledních 24 h zaostává — stejný postup přes kanárka, nejvýš jednou za noc.
- **OS (Debian):** bezpečnostní záplaty instaluje `unattended-upgrades` sám v noci ve **04:00 ± 20 min** (jen Debian-Security,
  bez restartu, zmeškaná noc se nedohání v provozní době). Úplný `apt full-upgrade` = „Aktualizovat OS“ (jedna jednotka, bez
  restartu), „Aktualizovat OS na všech pobočkách“ (kanárek → soak → zbytek, volba „automatický restart po novém jádru“) nebo
  automaticky každých N dní (nastavení; stejná noční hodina, software má přednost). Restart OS: tlačítko „Restart OS“
  (`reboot` s `wait_idle` — provede se, až je box volný), nebo automaticky po jádru, když je box volný. Chip „Restart OS
  potřebný“ = `/run/reboot-required` (na Debianu ho zakládá až motogo-sysupdate / hook po unattended-upgrades).
- **Rollback:** revert commit v `main` + nový rollout. Jednotka se posouvá jen dopředu (`git merge --ff-only` na cílový
  commit; starší commit / jiná větev = kód 3).
- **Jak to běží na jednotce:** `sudo /usr/local/sbin/motogo-update` (root-owned kopie `scripts/update.sh`, sudoers jen bez
  argumentů; změna v `/opt/motogo/scripts/update.sh` se projeví až dalším během): cíl z `/var/lib/motogo/update_ref` (zapíše
  controller z `ref`, jinak větev; soubor se vždy smaže), `git fetch origin` + `git merge --ff-only` **jako vlastník checkoutu**
  (`/etc/motogo/source_dir`; credential helper / deploy key bez hesla — root žádné nemá), rsync do `/opt/motogo`, pip jen v
  mezích `requirements.txt` (`MOTOGO_PIP_UPGRADE=1` povýší v rámci rozsahů), obnova změněných unit/sudoers/polkit/apt
  konfigurace, doinstalování `unattended-upgrades`, restart controller + health (za 2 s přes systemd-run). Skript drží flock
  (souběh = „už běží“, kód 2) a běží ve vlastním systemd scope, takže restart/pád controlleru ho nezabije. Ručně jako root:
  `sudo /usr/local/sbin/motogo-update` (nebo `sudo /opt/motogo/scripts/update.sh /cesta/k/nove/verzi` — argument jen při
  ručním spuštění rootem, ne přes sudo od `motogo`). OS: `sudo /usr/local/sbin/motogo-sysupdate` (žádné argumenty; apt update
  → full-upgrade → autoremove → clean; nikdy nerestartuje; na konci vypíše `REBOOT_REQUIRED=0|1` a `UPGRADED=<n>`). Logy
  `/var/log/motogo-update.log`, `/var/log/motogo-sysupdate.log` (root-owned). Venv patří uživateli `motogo`, root ho nespouští.
- **První rollout na stávajících jednotkách:** provede ho ještě starý controller a starý `motogo-update` (hned, bez čekání na
  klid, na větev; starý controller čeká na skript max 120 s — trvá-li pip déle, ohlásí příkaz timeout, což rollout
  ignoruje: čeká dál na hlášenou novou verzi). `motogo-sysupdate` a
  `unattended-upgrades` se nainstalují až dalším během — „Aktualizovat OS“ do té doby hlásí `sysupdate_missing` → spusťte
  znovu „Aktualizovat software“.
- **Staré prahy LTE v `config.yaml` se při aktualizaci samy odstraní** (2026-09-20): jednotky instalované dřív mají
  v `health:` natvrdo `reconnect_after: 5` / `usb_reset_after: 5`, tedy STARÉ výchozí hodnoty, a nová rychlá eskalace by
  se u nich nikdy nespustila (software aktuální, chování staré). `update.sh` smaže JEN řádky přesně s těmito hodnotami
  (vlastní nastavení zůstává) a udělá zálohu `config.yaml.bak-<čas>`. Ostatní klíče (`missing_modem_after`,
  `action_cooldown_s`, `usb_reset_timeout_s`, `lte_mode`) se nedoplňují — chybějící berou výchozí hodnotu z kódu.
- **Cokoli, co dělá SÁM `update.sh`, se projeví až DRUHÝM během.** Běžící (starý) `motogo-update` sice nainstaluje nový
  skript, ale pracuje podle své vlastní staré kopie. Týká se to úklidu provizorního LTE watchdogu
  (`/etc/cron.d/motogo-lte-tmpwatch` + `/usr/local/sbin/motogo-lte-tmpwatch`, 2026-09-20) i přidání uživatele `motogo` do
  skupiny `systemd-journal` (logy v servisním terminálu). Buď pusťte „Aktualizovat software“ **dvakrát**, nebo to po prvním
  běhu dorovnejte ručně (`sudo rm -f /etc/cron.d/motogo-lte-tmpwatch /usr/local/sbin/motogo-lte-tmpwatch`,
  `sudo usermod -a -G systemd-journal motogo`). Věci z `install.sh` (např. `usb_max_current_enable=1` v `config.txt`)
  aktualizace nedělá vůbec — ty patří do běhu `sudo ./scripts/install.sh`.

## Řešení problémů

| projev | příčina | co dělat |
|---|---|---|
| **VŠECHNY** moduly offline naráz, diagnostika hlásí u všech `Network is unreachable`, „zařízení v LAN: 0“, „bez podsítě“ | Raspberry nemá IP na I/O síti — `eth0` je `down` (mrtvý kabel do switche, vypnutý switch nebo jeho zdroj, vadný port), nebo nenaskočil profil `motogo-lan` | `ip -br addr` (eth0 musí mít `192.168.50.10/24`), `nmcli dev status` (`unavailable` = chybí LINK → hardware; `disconnected`/`unmanaged` = profil → `sudo nmcli con up motogo-lan`), LED na RJ45 RPi i na portu switche, napájení switche (štítek TSW202 — může mít vlastní zdroj); test portu RPi = kabel přímo do notebooku, link musí naskočit. Health to hlásí sám do `health.lan` (chip ve Velíně „I/O síť: eth0 bez linku“) a `no_address` si zkusí opravit sám, `no_link` neopraví nikdo jiný než technik |
| zóna bliká **červená i zelená** (BOTH_BLINK), UI hlásí `io_offline`, kódy pro zónu odmítá | Modbus modul zóny (WAV645/WAV617) nebo Shelly nedostupné | `ping 192.168.50.20/21/22`, `curl http://192.168.50.31/rpc/Shelly.GetStatus`, kabel/switch/napájení 24 V; po návratu modulu se zóna sama obnoví (`IO_ONLINE`) |
| **červená bliká** (RED_BLINK), `forced_open` / `open_at_startup` | dveře otevřené bez přístupu, přerušený kabel kontaktu, špatná polarita (`closed_level`) | zkontrolovat dveře a kontakt; ověřit polaritu podle `HARDWARE.md`; po zavření se zóna vrátí do SECURED |
| výměna motorky / nový kód se musí projevit na pobočce „hned" | jednotka jede z offline cache | Online: změna kódů spustí `kiosk_request_sync` → realtime příkaz `sync_config` → jednotka má nový kód do několika sekund. Při výpadku: cache platí dál a **po návratu spojení se synchronizuje okamžitě** (`resync_on_reconnect` v heartbeat smyčce, ne až dalším `sync_loop` po 60 s). Nejhorší případ = délka výpadku + pár sekund. |
| zákazník u boxu čeká na ověření kódu při výpadku LTE | RPC `kiosk_resolve_code` čeká na timeout, než se sáhne do offline cache | Od 2026-09-20 je timeout ověření **6 s**, a když poslední volání selhalo (probíhá výpadek), jen **2,5 s** → pak hned offline cache. Displej po celou dobu hlásí „Ověřuji kód…“ (všech 8 jazyků). Kód v cache tedy otevře i při výpadku; cache se plní z `kiosk_sync_config` (kódy aktivní + vydané + platné, sync á 60 s). |
| kód odmítnut „Chyba spojení" | není internet ani cache | `journalctl -u motogo-health`, `mmcli -m any`; cache se plní po prvním úspěšném `kiosk_sync_config` |
| „Příliš mnoho neplatných pokusů" | PIN lockout (5 pokusů / 5 min → 15 min) | počkat nebo restart controlleru (lockout je v SQLite — přežije restart) |
| kód (šatna i motorka) odmítnut hláškou „Vyzvednutí až od 12:00“ (`error: pickup_too_early`, Velín: ACCESS_DENIED s důvodem `pickup_too_early`) | rezervace má slevu za vyzvednutí od 12:00 → kiosk ji vydá až od `release_at` = 12:00 Prahy v den začátku (CONTRACT §31) — správné chování, do lockoutu se nepočítá | zákazník počká do 12:00, nebo změní čas vyzvednutí na dřívější (appka / motogo24.cz/upravit-rezervaci; sleva zanikne, doplatí rozdíl) — DB trigger `trg_booking_kiosk_release_sync` vyžádá resync a kód platí hned (offline jednotka až po obnově spojení); kontrola v SQL editoru Supabase `select _kiosk_release_at('<booking_id>')` (NULL = bez hradla); nouzově Velín „Otevřít dveře“ |
| kód motorky kóji neotevře, na displeji se objeví předávací protokol | rezervace nemá podepsaný protokol (`protocol.required`) — správné chování vedeného toku (CONTRACT §28) | zákazník podepíše na displeji (potvrdí kódem motorky; appka od 2026-10-10 podpis nenabízí); po podpisu se kóje otevře sama / další kód motorky projde. Servisní heslo, pevné servisní kódy <prefix>A–H (jsou-li zapnuté) a `open_door` z Velína protokol obcházejí |
| zákazník nemůže vrátit motorku — displej odmítá stav tachometru („nižší než poslední známý“ / „příliš vysoký“) | zadává špatně, nebo je chybný poslední známý stav motorky (`motorcycles.mileage`, překlep ve Velíně) či start rezervace; Velín vidí události `ODOMETER_REJECTED` (Hlášení, source `odometer`) s hodnotou a mezemi | ověřit stav po telefonu; chybný stav opravit ve Velíně „Korekce nájezdu“ (projeví se do 60 s — sync, online hned), případně kóji otevřít z Velína („Otevřít dveře“) nebo pevným servisním kódem; mez se počítá jako poslední známý stav až start + 1000 km × dny (24 mth/den) |
| stav tachometru se nedostal do Velína (`api/state → odometer.pending[]` / `failed[]`, událost `ODOMETER_UPLOAD_FAILED`) | `pending` = bez internetu nebo RPC `kiosk_submit_odometer` ještě není nasazená (404) — opakuje se samo á 30 s bez limitu; `failed` = server čtení trvale odmítl (`forbidden` rezervace bez kódu motorky pobočky, `not_found`, `conflict`) | internet / nasazení SQL; po opravě Velín „Znovu synchronizovat“ (vrátí `failed` do fronty). Čtení se nikdy nezahodí; čekající (`pending`) zvedá spodní mez i km dalšího převzetí téže motorky, `failed` už ne |
| protokol se po zavření šatny neukázal | restart jednotky uprostřed relace šatny (zóna bez `booking_id`), šatna otevřená servisním kódem, nebo `protocol` chybí (starší backend / cache → fail-open) | nic nehrozí: kód motorky protokol vynutí sám (`protocol_required`); nevyřízené (skryté) položky = `api/state → handover.waiting[]` (`pending[]` jsou naopak už PODEPSANÉ podpisy čekající na odeslání), `journalctl -u motogo-controller \| grep motogo.handover` |
| Velín: „Podpis z kiosku se nepodařilo uložit“ (`status.handover.failed`, událost `PROTOCOL_UPLOAD_FAILED`) | edge `submit-handover-protocol` podpis TRVALE odmítla (4xx MIMO 404/408/429: 400 rezervace mimo reserved/active/completed, 403 kód motorky jiné pobočky nebo nevydaný, 401 deaktivované zařízení, 410 rezervace neexistuje, 413 podpis > 150 kB) | podpis je uložen v SQLite `protocol_queue` (status `failed`, neztrácí se); příčinu ukáže `last_error`; kóje se přesto otevřela (fail-open). Po nápravě na serveru Velín → „Znovu synchronizovat“ (`reload`) vrátí položku do fronty a odešle ji; jinak protokol doplnit v appce / Velíně (`already_filled` fronta bere jako úspěch). 404 (edge ještě nenasazená), 408/429, síťové chyby a 5xx se opakují samy každých 30 s bez limitu — položka zůstává v `pending` |
| **LTE spadne po pár minutách provozu, v `dmesg` je `qmi_wwan … Unexpected error -71`** (typicky hned po `network reject: implicitly-detached`), `mmcli -L` = „No modems were found", ale `lsusb` modem VIDÍ | Modem zůstal enumerovaný na USB, ale QMI kanál (cdc-wdm0) je mrtvý → ModemManager ho zahodí („port no longer controllable" → „modem is unusable") a NM dá cdc-wdm0 do unmanaged. **Reconnect (`nmcli con up`) v tomhle stavu NIKDY neuspěje** — vrací „No suitable device found". Pozorováno v Pohořelicích 2026-09-20 opakovaně (~10–12 min po startu i po obnově). Vyloučeno: napájení (5,12 V, throttled 0x0, `usb_max_current_enable=1`), USB autosuspend (`power/control=on`), spánek modemu (`AT+CSCLK?`=0), PIN SIM | **Health to od 2026-09-20 řeší sám:** pozná „modem je na USB, ale v MM není" (`lte.modem_gone`), přeskočí reconnecty a po 2 sondách (~1 min) pustí USB reset, jehož součástí je restart ModemManageru — obnova do ~2 min bez rebootu Pi. Ručně: `sudo /usr/local/sbin/motogo-usbreset`. **Bez restartu MM** po unbind/bind skončí ModemManager v PPP fallbacku (primary port `ttyUSB2`, „unhandled port type" pro cdc-wdm0) — pomalé a nestabilní; skript proto restart dělá sám a `primary port` loguje. Jiný port/kabel/řadič vyloučen (20. 9.). **Režim RNDIS** (`motogo-lte-mode rndis`: modem = síťová karta `usb0`, QMI kanál se nepoužije, ModemManager vypnut) je od 26. 9. **jen ruční a experimentální** (karta jednotky → „Modem → RNDIS (experimentální)“, s technikem u modemu): při testu modem po přepnutí zmizel z USB a vrátilo ho až fyzické přepojení. Nesoulad nastavení a modemu jednotka srovná sama (`mode_sync`). Stav: řádek „Modem: QMI/RNDIS · USB resetů za 24 h“ na kartě, log `/var/log/motogo-lte-mode.log` |
| LTE offline dlouhodobě | slabý signál / modem zamrzl | health sám (žebříček zkrácen 2026-09-20): 3× výpadek → `nmcli con up`, 2× reconnect → `mmcli -m any --reset`, pak USB reset modemu (s restartem ModemManageru), 3× reset → reboot (jen při uptime ≥ 30 min). Po každé akci platí **cooldown 120 s**, během kterého se jen sonduje. Chybí-li modem v ModemManageru, jdou reconnecty stranou (viz řádek výš). Ručně: `sudo /usr/local/sbin/motogo-usbreset` (VID:PID z `/etc/motogo/modem_vidpid`; jako root přímo lze `usbreset-modem.sh 1e0e:9001`); `mmcli -m any --signal-get` |
| **LTE nenaskočí PO RESTARTU** (předtím jelo), diagnostika hlásí „Zámek SIM karty“ / `lte.error=sim_locked` | SIM má zapnutý PIN a profil `motogo-lte` ho nezná nebo je špatný. **SIM si o PIN řekne jen při startu modemu**, takže se to projeví až po rebootu — a modem se přitom tváří jako `searching`, ne `locked` (Pohořelice 2026-09-19) | **Nejlépe PIN na SIM úplně VYPNOUT** (SIM do mobilu → Nastavení → SIM → PIN vypnout) a v profilu nechat `pin=` prázdné (`install.sh` s `MOTOGO_SIM_PIN=`) — jednotka pak po každém restartu naběhne sama. Jinak musí PIN sedět: `sudo nmcli con modify motogo-lte gsm.pin <PIN> && sudo nmcli con up motogo-lte`. **Špatný uložený PIN po 3 pokusech SIM zablokuje** (pak PUK — `lte.error=sim_puk`). Health v tomto stavu záměrně nedělá reconnect/USB reset/reboot |
| modem je `connected`, ale health píše „obnova pozastavena" a nic neřeší | **PIN2/PUK2** na SIM. ModemManager hlásí `unlock-required: sim-pin2` i na plně funkčním modemu (PIN2 chrání jen FDN a servisní funkce, data neblokuje). Do 2026-09-20 to health bral jako `sim_locked` a **vypnul tím celou politiku obnovy** — ověřeno živě na pobočce, žádný z šesti výpadků toho dne health neřešil | Opraveno: blokátor je jen PIN1/PUK1, PIN2 zůstává v `lte.unlock_required` jako informace. Na starší jednotce se to pozná z logu health („modem hlásí sim_locked … obnova pozastavena“) při současném `mmcli -m any` = `connected` → doinstalovat aktualizaci |
| `mmcli -m any` = `locked`, health hlásí `lte.error=sim_locked` (nebo `sim_missing`) | SIM má PIN a profil ho nezná / SIM chybí | viz řádek výš; `sudo ./scripts/install.sh` — `MOTOGO_SIM_PIN` zapíše `[gsm] pin=` do `motogo-lte`, prázdná hodnota PIN z profilu odstraní |
| Velín: `update_software` selhal (kód 3) | `git fetch` / `git merge --ff-only` ve zdrojovém checkoutu selhal: síť, přihlášení, větev bez upstreamu, nebo cíl z Velína (`/var/lib/motogo/update_ref`) není dopředný potomek HEAD — starší commit, jiná větev, neznámý sha | `sudo cat /var/log/motogo-update.log`; jako vlastník checkoutu ověř `git fetch origin` (credential helper / deploy key); rollback = revert commit v main a nový rollout (checkout se nikdy necouvá); ručně `sudo /usr/local/sbin/motogo-update` (kód 2 = „už běží“ / chybný zdroj) |
| Velín: `update_software` / `update_system` / `restart` / `reboot` → `update_in_progress` | běží jiná aktualizace, nebo předchozí běh vypršel a root skript možná ještě běží (`reason: timeout_orphan`, `retry_after_s`) | počkat (řádek „Aktualizace“ / `status.update`), `sudo cat /var/log/motogo-update.log /var/log/motogo-sysupdate.log`; lhůta = délka timeoutu skriptu (15 / 45 min), restart controlleru ji zruší |
| Velín: „Aktualizovat OS“ selhalo `sysupdate_missing` | starší instalace bez `/usr/local/sbin/motogo-sysupdate` (nainstaluje ho až nový `motogo-update`) | spustit „Aktualizovat software“, pak OS aktualizaci znovu |
| Velín: rollout `Selhalo` | `canary_failed: update_failed …` (kanárek nahlásil chybu — `status.update.last.error`, např. `rc=3`) / `command_failed` / `command_expired` (příkaz selhal nebo nebyl vyzvednut do 10 min); `canary_timeout` (kanárek se do čekání na klid + 45 min neaktualizoval — offline, dlouhá relace, pomalý git/pip); `canary_errors: N` (během sledování chyby error/crash v `kiosk_logs` — `result.errors`); `canary_offline` (kanárek > 10 min neviděn); `devices_failed: N` (po rozeslání selhaly jednotky — detail u řádků) | historie v bloku Aktualizace + logy kanárka (Samoobsluha → Logy), na jednotce `journalctl -u motogo-controller`, `/var/log/motogo-update.log`; opravit a spustit nový rollout (jednotky už na cíli přeskočí rovnou do soak / `updated`) |
| OS záplaty se neinstalují / chip „Restart OS potřebný“ nezmizí | timer nebo balík `unattended-upgrades` chybí; nové jádro čeká na restart | `systemctl list-timers apt-daily-upgrade.timer` (04:00 ± 20 min), `unattended-upgrade --dry-run -d`, `/var/log/unattended-upgrades/unattended-upgrades.log`, `cat /run/reboot-required.pkgs`; restart z Velína („Restart OS“ — provede se, až je box volný) |
| UI černé / „Řídicí jednotka nedostupná" | controller neběží nebo startuje | `systemctl status motogo-controller`; UI se samo připojí po startu |
| UI černé, `journalctl -u motogo-ui` opakuje „Could not activate session“ | session motogo na tty7 není aktivní (VT nepřepnuto / chybí polkit pravidlo) | `chvt 7` ručně, ověř `/etc/polkit-1/rules.d/50-motogo-kiosk.rules` a balík `kbd` (unit dělá `chvt 7` v `ExecStartPre`); `loginctl session-status` |
| bez zvuku (režim selector) | špatný `audio.device`, hlasitost karty, sepnuté relé jiné zóny | `aplay -l`, `alsamixer`, servisní panel → Hudba v zóně; `api/state` → `audio.playing_zone`, `audio.players.mpv.alive` |
| kanál (kóje / šatna / venek) mlčí v režimu multi | zóna nemá výstup, špatné ALSA zařízení výstupu, mpv výstupu neběží, prázdný playlist | `api/state → audio.players[out]` (`alive`, `device`, `playlist_count`, `playing`); `aplay -L` → jméno karty musí odpovídat `audio.outputs[out].device` (`alsa/plughw:CARD=…`), stálá jména podle USB portu viz `HARDWARE.md` §4; `speaker-test -D plughw:CARD=<jméno> -c2 -t wav -l1`; `config_problems` („Zóna N: nemá audio výstup“) |
| skladba z Velína se na jednotce nestáhla (chip „k selhalo“ / dlouho „stahuje“) | výpadek LTE, timeout, chyba velikosti, neplatný záznam — opakuje se s odstupem 2 min … 6 h | `api/state → audio.library` (`failed`, `reason`, `last_sync_at`); Velín → Hudba pobočky → „Znovu synchronizovat“ (zruší odstup); `journalctl -u motogo-controller \| grep motogo.music`; volné místo v `/var/lib/motogo/music/tracks` |
| venek nehraje | jednotka běží v režimu `selector` (hudba venku jen v `multi`), venek nemá audio výstup, nebo nemá vlastní ani společnou hudbu | Velín → hardware → Audio: režim `multi`; blok **Venek** → Audio výstup (`outdoor.audio.out`); `config_problems` „Upozornění: kanál outdoor (venek) nelze v režimu selector“, příkaz z Velína `outdoor_requires_multi`; u cíle Venek nesmí být „0 — nehraje nic“ |
| venkovní světlo nesvítí / nezhasne | relé venku (WAV617-B R1) neodpovídá nebo modul offline, ruční režim z Velína, chybí sekce `outdoor` | dlaždice „Venek“ ve Velíně (světlo „(ručně)“ → Světlo ⏹ vrátí automatiku po další relaci), `api/state → outdoor` (`light`, `manual`, `off_in_s`), diagnostika → „Venek (zóna 9) — venkovní světlo“; `journalctl -u motogo-controller \| grep motogo.outdoor` |
| Velín hlásí zařízení offline | LTE / token | `nmcli con show motogo-lte`; přepárovat v servisním panelu |
| potřebuju na místě příkazovou řádku (síť, LTE, služby) | — | Na displeji: diagnostický kód / servisní heslo → **⌨ Terminál** (nebo servisní panel → „⌨ Servisní terminál"). Připravená tlačítka (ip, nmcli, mmcli, systemctl, journalctl, ping, nahození `motogo-lan`/`motogo-lte`, USB reset, restart) jsou vždy; **volné psaní příkazů má rovnou servisní heslo** (funguje i offline — kvůli tomu terminál vznikl); s pouhým diagnostickým kódem ho povolí Velín (Samoobsluha → „⌨ Terminál na displeji", 30 min, pak se samo zamkne). Běží pod uživatelem `motogo` (ne root), každý příkaz jde do Hlášení a chyb. Detail: CONTRACT §27 |
| nevím, co na pobočce nefunguje | — | Velín → Samoobsluha → „Kompletní diagnostika pobočky“ → 🔍 (nebo diagnostický kód na displeji); protokol má blok „Kde je problém“ s radou „Co s tím“ u každé chyby, .txt ke stažení pro technika; rychlý přehled sítě = „jen síť“ |
| protokol: „dveřní kontakt: program hlásí zavřeno, modul wav617a DI3 čte otevřeno“ (Kóje N — dveřní kontakt) | NC kontakt, vodič do DI vstupu WAV617 nebo obrácená polarita `closed_level` | podle rady v protokolu: kontakt / vodič / `closed_level` v HW mapě (Velín → Samoobsluha → Zóny); polarita viz `HARDWARE.md` |
| protokol: „světlo: relé wav617a R2 nepotvrdilo sepnutí“ (Kóje N — světlo) | vodič ke světlu / svorky relé daného kanálu, modul není v režimu Normal | zkontrolovat vodič a svorky relé R<N>; Normal mode si program vynucuje při startu → restart controlleru |
| protokol: „červená signalizace má svítit, Shelly shelly1 světlo 0 je vypnuté“ / „… neodpovídá na Light.GetStatus“ (Kóje N — Shelly signalizace) | LED pásek bez napájení, špatný `light id` kanálu v HW mapě, Shelly offline | napájení pásku, kanál (light id) v HW mapě, `curl http://<ip>/rpc/Shelly.GetStatus`; offline Shelly viz první řádek |
| protokol: „zámek: relé wav645 R3 je SEPNUTÉ v klidu — NEBEZPEČÍ, odpojte modul“ (Kóje N — zámek) | relé zámku drží v klidu sepnuto = zámek pod proudem (program relé zámku nikdy nedrží) | **ihned odpojit modul / napájení zámku**, zkontrolovat konfiguraci relé (flash-on 800 ms) a zapojení; do opravy kóji nepoužívat |
| protokol: „Kamera X (snapshot) neodpovídá: …“ | kamera bez napájení / LAN, špatná URL ve Velíně | napájení, LAN, URL kamery (Velín → Samoobsluha → Kamery); z RPi `curl -I <url>` |
| protokol: „Stav napájení nelze stáhnout z <url> (…)“ | měnič/monitor FV nedostupný nebo URL nevrací JSON | `power_status_url` pobočky musí vracet JSON v LAN jednotky; z RPi `curl <url>` |
| pobočka byla bez internetu a chci vědět kdy / jak dlouho | výpadek LTE (modem z USB), DNS operátora, nebo cizí trasa přes eth0 | Velín → Samoobsluha → Servisní režim → Nastavení a servis → Hlášení a chyby: `INTERNET_DOWN` (error) / `INTERNET_UP` (warn, délka výpadku) — jednotka je uloží do outboxu a pošle po obnově; `NET_FIX` = health odstranil trasu přes eth0; `LTE_RESET`/`LTE_MODE` = obnova modemu. Historie sítě 7 dní: Velín diagnostika → „Historie sítě“ |
| aktualizace software sáhla na síť a internet spadl | chyba v síťové migraci update.sh | **Canary v update.sh** to řeší sám: internet před změnou OK a po ní 3× ne → profily NM zpět ze zálohy, v Hlášení a chybách `NET_FIX` (error) „profily vráceny“; výpadky nesou i „kde to vězí“ (`INTERNET_DOWN — cizí trasa / bez trasy / modem / za modemem`) |
| karta jednotky „Internet přes wlan0 · LTE nefunkční“ (test mimo pobočku na Wi-Fi) | modem mrtvý, internet jde Wi-Fi | Hlídka od 27. 9. modem obnovuje i tak (dřív ho při internetu přes Wi-Fi nechala ležet — 10 h bez resetu); jen nerestartuje celou jednotku. Na pobočce Wi-Fi není |
| karta jednotky: „Modem: RNDIS (USB: QMI)“ / diagnostika „Modem se na USB hlásí jako qmi, konfigurace rndis“ | nepovedené přepnutí režimu (modem se po restartu vrátil v jiném režimu) | Jednotka to **srovná sama** do 2 min (`mode_sync` → `LTE_MODE` v Hlášení a chybách); ručně: karta → „Modem → QMI“. Přepnutí do RNDIS je od 26. 9. jen ruční a experimentální (modem po něm zmizel z USB) |
| **internet dole, `ip -4 route` má `default … dev eth0`** (diagnostika: Výchozí brána FAIL „blokuje LTE“) | pozůstatek zrušené „záložní brány kabelem“ / DHCP cizího routeru na switchi — trasa s metrikou 50 přebije LTE a provoz mizí | Jednotka ji **sama smaže** (health `route_fix` do 60 s, dispečer při každé události eth0) a po tu dobu modem neresetuje. Ručně na displeji: `rm -f /var/lib/motogo/lan_gateway; sudo -n /etc/NetworkManager/dispatcher.d/50-motogo-lan-addr eth0 manual`; ve Velíně smazat pole „Síť pobočky“ (staré mapy), „Aktualizovat software“ vrátí profil `motogo-lan` na `manual`/`never-default` |
| světlo šatny zhasne po zavření dveří (má svítit do kódu motorky) | v HW mapě dveří šatny chybí `light_until_moto_code` (pole „Světlo“ = „Jako kóje“) | Velín → mapování dveří → Šatna → Světlo = „Šatna — svítí do kódu motorky“ → Uložit; diagnostika (Konfigurace pobočky) i dlaždice zóny to od 27. 9. hlásí samy |
| dveře hlásí opačný stav než skutečnost (zavřené = „otevřeno“) nebo stav nemění (trvale „zavřeno“) | `closed_level: 0` (nastavený v době bez kontaktu — nezapojený vstup 0 = „zavřeno“) nebo zapojení: **propojka COM–DGND** přepne vstupy Relay (B) do režimu PNP a suchý kontakt nikdy nesepne | **Diagnostika to hlásí sama** (od 27. 9.): „Zavřeno = 0 …“ (fail) a „vstup DIx se nezměnil ani po N× otevření zámku“ (fail). Oprava: COM VOLNÝ, kontakt mezi DIx a DGND, „Zavřeno =“ prázdné/1. Velín → dlaždice zóny: „vstup wav617a DI8 = 1 · zavřeno = 1 · změn od startu: N“, **Test kontaktu** (20 s) a **Otočit polaritu** — nic nepotřebuje terminál |
| dveře jsou v poruše (otevřené při startu, forced_open, io_offline) a je potřeba je otevřít | kontakt nezapojený / vypadlý modul | servisní heslo (servisní panel → Otevřít) nebo „Otevřít“ z Velína = NOUZOVÝ impulz zámku bez ohledu na stav (od 2026-09-26; jen modul zámku musí být online); zákaznický kód poruchu neobejde |
| protokol: „Test přeskočen: …“ u kóje | relace v kóji, porucha, I/O offline, `zone_test: false`, došel limit běhu | spustit diagnostiku znovu, až bude kóje volná / porucha odezní; u limitu zkontrolovat odezvu modulů a Shelly (ping) |

## Bezpečnostní chování (SPEC §12)

**1.3.1 (2026-12-25, bezpečnost):** pevné servisní kódy dveří už nejsou v programu — prefix se čte jen z místního
`config.yaml` (`service.fixed_code_prefix`, výchozí prázdný = vypnuto). Dřívější kód byl ve veřejném repu, proto se
považuje za prozrazený a NESMÍ se znovu použít; po aktualizaci jednotky přestane fungovat. Servis na místě: servisní
heslo z Velína (Samoobsluha → Servisní hesla).

Po každém startu: WAV645 all off → WAV617-A/B all off → Shelly all off → audio off → načíst kontakty →
zavřené+funkční zóny červená, otevřené = porucha → teprve pak PINy. Nikdy nedržet zámek pod napětím
(jen HW flash-on 800 ms), nikdy dva zámky ani dva audio selektory současně, každý příkaz relé se
ověřuje zpětným čtením, při ztrátě Modbus komunikace je přístup do zóny zakázán, při zastavení
programu se vše vypne (dveře zůstávají mechanicky zamčené — fail-secure IBFM 9500). GPIO Raspberry
se pro výkonové/bezpečnostní funkce nepoužívá.
