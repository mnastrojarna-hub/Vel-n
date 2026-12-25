# MotoGo Box — hardware, zapojení a uvedení do provozu (šablona: box Brno, 8 zón + venek)

Platí pro každou samoobslužnou pobočku; konkrétní počet zón, adresy a mapování se zadávají
ve Velíně. Tabulky níže popisují výchozí šablonu (Brno: 8 zón = 7 kójí + šatna; zóna 9 = venek bez dveří —
venkovní osvětlení + hudba venku, rozhodnutí 2026-09-11).

Doplněk k `README.md`; zdrojem je `SPEC.md` (§2–§8, §13). Modbus adresy začínají nulou,
fyzické značení relé/vstupů jedničkou (coil 0 = R1, input 0 = DI1). Stejné mapování je
v `config/brno-9zone.yaml` a ve Velíně (Samoobsluha → Řídicí jednotka → hardware / hw per dveře).

## 1. Síť (SPEC §4)

| zařízení | IP | pozn. |
|---|---|---|
| Teltonika TSW202 (switch) | 192.168.50.2 | PoE se nepoužívá; napájení dle štítku kusu |
| Raspberry Pi 5 — eth0 | 192.168.50.10 (+ 192.168.1.253) | **bez výchozí brány**, profil `motogo-lan`; pomocná adresa = tovární síť Waveshare (doplní ji sám controller přes pevný příkaz v `motogo-sudoers` — stačí jedna aktualizace z Velína) |
| WAV645 | 192.168.50.20 | Modbus TCP 502, unit 1 |
| WAV617-A | 192.168.50.21 | Modbus TCP 502, unit 1 |
| WAV617-B | 192.168.50.22 | Modbus TCP 502, unit 1 |
| Shelly 1–4 | 192.168.50.31–34 | HTTP RPC, profil Lights ×5 |
| internet | **VÝHRADNĚ GSM MODUL SIM7600E-H (USB) — rozhodnutí majitele 2026-09-27: NIKDY kabelem, žádné alternativy (hybrid, záložní brána, LTE router s ethernetem, Wi‑Fi) neexistují a nenavrhují se.** eth0 je jen síť modulů, žádná brána ani DNS přes kabel (hybrid/„brána kabelem“ z 26. 9. ZRUŠENY — chybná diagnóza, na pobočce router není) | profil `motogo-lte` (metrika 100) se záložním DNS 1.1.1.1/8.8.8.8 k DNS operátora (2026-09-26 — DNS Vodafone občas neodpovídalo); PIN SIM u všech poboček **1234** (výchozí install.sh; jiný = `MOTOGO_SIM_PIN`) → profil `[gsm] pin=` |

Adresu v I/O síti si Raspberry drží **samo** (NM dispatcher `50-motogo-lan-addr`: 192.168.50.10/24 + 192.168.1.253/24 na eth0 — `set-static-lan.sh` už není nutný). **Internet jde výhradně přes LTE (2026-09-26, oprava chybné diagnózy):** profil `motogo-lan` je `manual` + `never-default` + bez DNS; „záložní brána kabelem“ (`hardware.network.lan_gateway` → `/var/lib/motogo/lan_gateway` → default route eth0 metrika 50 `onlink`) i hybridní `motogo-lan` (DHCP z routeru) byly téhož dne **zrušeny**: na pobočce router není a trasa přes eth0 (50 < LTE 100) poslala internet do prázdna, health ji navíc při výpadku obnovoval → jednotka trvale offline a modem se marně resetoval. Teď platí opak: dispečer při každé události eth0 smaže **každou** výchozí trasu přes eth0 i soubor brány, health (`route_state`, každých 30 s) totéž (akce `route_fix` → událost `NET_FIX`) a po dobu cizí trasy **nekrokuje** politiku LTE (žádný reconnect/USB reset/reboot/RNDIS naprázdno); hodnota `network.lan_gateway` ze staré mapy se ignoruje (CONFIG_PROBLEM varování), Velín ji při uložení mapy vyhodí. Diagnostika: výchozí trasa přes eth0 = **fail** (hint `gateway_eth`). Ručně: `rm -f /var/lib/motogo/lan_gateway; sudo -n /etc/NetworkManager/dispatcher.d/50-motogo-lan-addr eth0 manual`. Výpadky internetu jdou do kiosk_logs jako INTERNET_DOWN/UP.

## 2. Mapa I/O (SPEC §5) a Modbus adresy (SPEC §6)

| zóna | zámek (WAV645) | kontakt (WAV617) | světlo (WAV617) | audio relé | červená (Shelly) | zelená (Shelly) |
|---|---|---|---|---|---|---|
| 1 | R1 / coil 0 | A DI1 / in 0 | A R1 / coil 0 | B R2 / coil 1 | 1 light 0 | 1 light 1 |
| 2 | R2 / coil 1 | A DI2 / in 1 | A R2 / coil 1 | B R3 / coil 2 | 1 light 2 | 1 light 3 |
| 3 | R3 / coil 2 | A DI3 / in 2 | A R3 / coil 2 | B R4 / coil 3 | 1 light 4 | 2 light 0 |
| 4 | R4 / coil 3 | A DI4 / in 3 | A R4 / coil 3 | B R5 / coil 4 | 2 light 1 | 2 light 2 |
| 5 | R5 / coil 4 | A DI5 / in 4 | A R5 / coil 4 | B R6 / coil 5 | 2 light 3 | 2 light 4 |
| 6 | R6 / coil 5 | A DI6 / in 5 | A R6 / coil 5 | B R7 / coil 6 | 3 light 0 | 3 light 1 |
| 7 | R7 / coil 6 | A DI7 / in 6 | A R7 / coil 6 | B R8 / coil 7 | 3 light 2 | 3 light 3 |
| 8 | R8 / coil 7 | A DI8 / in 7 | A R8 / coil 7 | WAV645 R10 / coil 9 | 3 light 4 | 4 light 0 |
| 9 = venek (bez zámku/kontaktu/signalizace) | – | – | **B R1 / coil 0 = venkovní osvětlení** (`outdoor.light`) | – (audio multi `out9`, volitelné enable relé) | – | – |
| rezerva | WAV645 R9, R12–R16 (coil 8, 11–15) | B DI1–DI8 | – | WAV645 R11 (coil 10) | 4 light 1, 3 | 4 light 2, 4 |

**WAV645 (zámky + audio 8)**

| operace | FC | adresa |
|---|---|---|
| čtení relé | 01 | 0x0000–0x000F |
| zapnutí/vypnutí | 05 | 0x0000–0x000F (0xFF00 / 0x0000) |
| vypnout všechna relé | 05 | 0x00FF, hodnota 0x0000 |
| **časovaný impulz zámku (flash-on)** | 05 | 0x0200 + coil, hodnota = čas/100 ms (800 ms → 8) |

**WAV617-A/B (kontakty + světla + audio 1–7)**

| operace | FC | adresa |
|---|---|---|
| čtení relé | 01 | 0x0000–0x0007 |
| čtení vstupů (kontakty) | 02 | 0x0000–0x0007 |
| ovládání relé | 05 | 0x0000–0x0007 |
| režim relé (musí být 0 = Normal) | 03/06 | 0x1000–0x1007 |

Polling: kontakty každých 100 ms, sw debounce 300 ms, Modbus timeout 500 ms, retry 100/250/500 ms,
modul offline po 3 neúspěších (→ zóna BOTH_BLINK, přístup zakázán).

### 2b. Zapojení Brno 2026-09-25 — světla přes 16CH, bez Shelly (šablona ve Velíně „Načíst výchozí mapu“)

| modul | funkce |
|---|---|
| Relay (B) `wav617a` (192.168.50.21) | R1–R8 = zámky zón 1–8 (šatna = R8), DI1–DI8 = dveřní kontakty zón 1–8 |
| 16CH `wav645` (192.168.50.20) | R1–R7 = světla kójí 1–7, R8 = světlo šatny, **R9 = venkovní osvětlení**, R10–R16 rezerva |

Chování světel: **kóje** rozsvítí kód, zhasne zavření dveří (`timings.light_after_close_s: 0`); **šatna** rozsvítí kód šatny a zhasne
ji až kód motorky (`branch_doors.hw.light_until_moto_code: true`, Velín → dveře → „Světlo: Šatna“; pojistka = `maximum_session_s`
zóny); **venek** (R9) svítí, dokud je pobočka ve Velíně otevřená (`outdoor.light_mode: branch` ← `branches.is_open`, jednotka to
dostane v `kiosk_sync_config.branch_is_open` a při přepnutí hned přes `sync_config`), ručně jde přepnout z dlaždice Venek.
Shelly (barevné neony) se doplní do mapy, až budou zapojeny — red/green u zón jsou volitelné.

### 2a. Pobočka / test s jediným modulem Modbus POE ETH Relay (B) (typ `wav617`)

Relay (B) umí HW flash-on (FC05 `0x0200`+relé) stejně jako WAV645, takže **zámky smí být i na něm**
(CH1–CH7 = kóje 1–7, CH8 = šatna; `lock: {dev: <modul>, coil: 0–7}`, kontakty DI1–DI8 = `input: 0–7`).
Povinné jsou jen **zámek + kontakt**; světlo a červená/zelená jsou volitelné. Nastavené, ale
nedostupné zařízení (např. Shelly ještě nezapojené) **blokuje přístup** (zóna `io_offline`, na displeji
bliká červená i zelená) — v testu je ve Velíně u dveří **smaž** (i nepoužitá zařízení ze seznamu).

1. IP modulu nastavovat NEMUSÍŠ: modul z výroby (192.168.1.254) jednotka do 30 s sama najde a přeadresuje
   na IP zařízení z mapy (kap. 1). Stačí ho zapojit do switche.
2. Velín → Samoobsluha → hardware: zařízení `wav617a` typ WAV617 (IP z šablony .21); u dveří šatny
   `lock {wav617a, coil 7}`, `contact {wav617a, input 7}`, světlo/signalizaci nech prázdné.
3. Zapojení zámku přes relé: +12 V → COM chX, NO chX → + zámku, − zámku → 0 V (NC nepoužívat). Zámek BEZ paměti (drží jen pod napětím): Velín → Časování → „Držet zámek do otevření“ = zapnuto (výchozí šablona) — relé drží od kódu do otevření dveří, vždy ale aspoň „Minimální držení zámku po kódu“ (`timings.lock_hold_min_s`, výchozí 60 s, 2026-10-06 — dveře jdou v té minutě otevřít i znovu), nejdéle větší z hodnot „Timeout otevření dveří“ a minima (HW časovač modulu = pojistka, +1 s); od 1.2.9 (2026-10-10) se ale 2 s po skutečném otevření dveří (kontakt) zámek vypne vždy (`timings.lock_release_after_open_s`), aby dveře šly zavřít; zámek s pamětí (IBFM 9500) → vypnuto = krátký pulz.
4. Bez magnetického kontaktu na DI8 se dveře jeví jako otevřené (`door_open`, dveře se neodjistí) —
   pro zkoušku zámku bez kontaktu nastav u dveří `closed_level: 0`, po osazení kontaktu vrať (kap. 7).
5. Zkouška: servisní heslo z Velína (nebo pevný servisní kód šatny, je-li na jednotce nastaven `service.fixed_code_prefix`) → „Otevřít“; stav `GET /api/state`.

## 3. Shelly signalizace (SPEC §7)

`POST http://192.168.50.3x/rpc` `{"id":1,"method":"Light.Set","params":{"id":<light>,"on":true,"brightness":100,"transition_duration":0.2}}`.
Z RGBW pásku je zapojeno jen **R = červená** a **G = zelená**; B a W nezapojeny. Společný +24 V.

| stav zóny | červená | zelená |
|---|---|---|
| zabezpečeno (SECURED) | 100 % | 0 |
| přístup povolen / dveře otevřené | 0 | 100 % |
| čekání na zavření (relace > 10 min) | 0 | pulzuje 15↔100 % |
| porucha kontaktu / násilné otevření | bliká 500 ms | 0 |
| I/O modul nedostupný | bliká | bliká |

## 4. Audio (SPEC §8)

**Dnešní zapojení (2026-09-28) — 1 kanál, hraje jen šatna:** Raspberry Pi 5 → USB → USB→3,5mm jack adaptér → jack →
zesilovač HW-304 / TPA3116D2 (12 V DC) → reproduktor na JEDNOM výstupním kanálu. Velín → Pobočky → Samoobsluha →
Nastavení a servis → hardware → Audio → **„Jen šatna (1 výstup)“** → Uložit = režim `multi`, výstup `out8` s kartou
**Automaticky** (jediná USB zvuková karta — jednotka ji najde sama, bez terminálu a udev) a **Mono** (reproduktor na jednom
kanálu hraje celý mix); šatna `audio.out = out8`, kóje 1–7 „bez reproduktoru“ (po kódu nehrají, diagnostika je nehlásí jako chybu).
Pak **„Test výstupu“** (3 s pípání z reproduktoru — i bez nahrané hudby) a hudba s cílem Šatna nebo Všechny. Kód šatny →
dveře šatny se otevřou a hudba hraje JEN v šatně (start hudby nezdrží pulz zámku — max. 1,5 s, pak doběhne na pozadí).
Doporučení: **izolátor zemní smyčky** na jack (brum/šum ze společné země Pi a 12V zdroje), hlasitost držet ve Velíně
(`audio.volume`) a zisk zesilovače nastavit tak, aby při 100 % neskresloval. Adaptér vytažen/přepojen → do 30 s ho jednotka
znovu najde a přestaví jen audio (diagnostika „Zvukové karty (ALSA)“ ukáže kartu i USB port).

**Budoucích 9 kanálů = jen data ve Velíně:** každý další reproduktor = vlastní USB adaptér (přes **napájený USB hub**, porty
označit štítky) + zesilovač; ve Velíně „Přidat výstup“ (nebo „Vzor 9 výstupů“), u výstupu zvolit **USB port** ze seznamu karet
(`usb:1-1.2` — stálé i pro 9 stejných adaptérů, index karty se po restartu mění, port ne) a u dveří vybrat výstup.
Udev pravidla níže (`CARD=Box1`) už nejsou potřeba — fungují dál pro starší mapy.

**Režim `selector` (výchozí, HW mapa `audio.mode`):**
Raspberry USB → AXAGON USB zvuková karta → oddělovací člen → TPA3116D2 (**jen jeden kanál, mono**)
→ SPK− všech reproduktorů spojen na výstup zesilovače, **SPK+ přes 9 samostatných NO relé** (tabulka
výše) → reproduktor kóje. Nikdy nesmí být sepnuté dva selektory (impedance ‖ → zničení zesilovače);
program to hlídá (vše off → 200 ms → jedno relé → 100 ms → hudba → fade-in; při ukončení fade-out
500 ms → stop → 200 ms → relé off). Hlasitost: `audio.volume` (0–100) ve Velíně, mixér karty `alsamixer`.
Výchozí ALSA zařízení RPi 5 je HDMI monitoru — `audio.device` MUSÍ mířit na USB kartu
(`alsa/plughw:CARD=<název z aplay -l>`); install.sh ji při založení `hardware.yaml` doplní sám, ve Velíně
ji zadej ručně (Velín má přednost).

**Režim `multi` — 9 nezávislých kanálů (2026-09-10: 7 kójí + šatna + venek, každý svůj program, venek při jakémkoli kódu):**
- **9× stereo zesilovač** (např. TPA3116D2 2×50 W — jeden na místnost, nebo vícekanálový) a reproduktory každé
  místnosti přímo na svém zesilovači — **žádný reléový selektor** (relé smí zůstat jen jako volitelné „enable“
  zesilovače: `audio: {out, dev, coil}` u dveří / `outdoor.audio` venku; nikdy cívka zámku, světla ani venkovního světla).
- **Jeden ALSA výstup na místnost:** 9× USB zvuková karta (nejjednodušší; přes napájený USB hub, RPi 5 má 4 porty)
  NEBO vícekanálové USB rozhraní (≥ 18 kanálů) rozřezané v `/home/motogo/.asoundrc` na stereo páry
  (`pcm.box1 { type plug; slave.pcm "hw:CARD=Iface"; ttable.0.0 1; ttable.1.1 1 }`, další páry přes `ttable` na
  kanály 2–3, 4–5 …) a v HW mapě `device: alsa/box1`.
- **Stálá jména USB karet podle USB portu** — ALSA čísluje karty podle pořadí detekce, po restartu/přepojení by hudba
  kóje 3 hrála v kóji 5. Pravidla v ŽIVÉM souboru `/etc/udev/rules.d/70-motogo-audio.rules` (šablona
  `systemd/70-motogo-audio.rules` je jen komentovaný vzor; `install.sh` ji nakopíruje jen když živý soubor chybí nebo nemá
  aktivní pravidla — má-li je, ponechá ho; `/opt/motogo` přepisuje update), jedno pravidlo na kartu:
  `SUBSYSTEM=="sound", KERNEL=="card*", KERNELS=="1-1.1", ATTR{id}!="Box1", ATTR{id}="Box1"`
  (`KERNELS` = cesta USB portu; `KERNEL=="card*"` jen uzel karty; `ATTR{id}!="…"` = zapsat jen když se jméno liší —
  jádro odmítá zápis už nastaveného id a udev by při každém triggeru logoval chybu; bez `ACTION=="add"`, protože
  `udevadm trigger` posílá „change“). **Jak zjistit port:** zapoj karty po jedné, `aplay -l` (která je card N),
  `udevadm info -a /dev/snd/controlC1 | grep KERNELS` → mezi nadřazenými zařízeními `KERNELS=="1-1.1"`
  (RPi 5: přední/zadní porty mají různé cesty, hub přidá další `.N`, např. `1-1.1.3`). `ATTR{id}` max 15 znaků,
  písmena/číslice/podtržítko, ne číslice na začátku, nesmí kolidovat s vestavěnými `vc4hdmi0/1`. Aktivace:
  `sudo udevadm control --reload && sudo udevadm trigger --subsystem-match=sound` (nebo restart RPi / znovu
  `sudo ./scripts/install.sh`). Ověření: `aplay -L | grep CARD=`, `cat /proc/asound/cards` (po restartu stejná jména),
  test kanálu `speaker-test -D plughw:CARD=Box1 -c2 -t wav -l1`.
- **Velín → Pobočky → Samoobsluha → hardware → Audio:** režim `multi`, výstupy `out1…out9` s ALSA zařízením
  z `aplay -L` (`alsa/plughw:CARD=Box1` … `CARD=Satna`, `CARD=Venek`; tlačítko „Vzor 9 výstupů“), u každých dveří role Audio =
  výstup; **výstup venku** (`out9`) se nastavuje v bloku **Venek** (`outdoor.audio`; starší zápis `audio.channels.outdoor` = alias,
  jednotka ho dál čte, Velín převede). Hlasitost per karta `alsamixer -c Box1`, společná `audio.volume`.
  Stav kanálů: `api/state → audio.players` (`alive`, `device`, `playlist_count`, `playing`).
- Kabeláž: repro kabel 2×0,75 z každého zesilovače ke svému reproduktoru (stereo pár nebo mono most dle zesilovače);
  zesilovače zakrytované, napájení z 12V větve dimenzovat na 9× klidový + špičkový odběr.

## 5. Napájení (SPEC §3)

| větev | zdroj | napájí |
|---|---|---|
| 230 V AC (ze střídače FVE) | hlavní jistič, RCBO, přepěťovka | Mean Well 24 V, Mean Well 12 V, USB-C zdroj RPi 27 W, servisní zásuvka |
| 24 V DC | Mean Well NDR-480-24 (20 A) | WAV645, 2× WAV617, 4× Shelly, bílé + RGBW pásky, EDATEC, TSW202 (pokud štítek dovolí 24 V) |
| 12 V DC | Mean Well NDR-240-12 (20 A) | 8× zámek IBFM 9500 (každý vlastní pojistka + TVS 1.5KE18CA; venek zámek nemá), TPA3116D2 |

Raspberry Pi 5 napájet **originálním 27W USB-C zdrojem** (5 V/5 A → plný proud pro USB modem,
dotyk a zvukovou kartu). Hlavní pojistka 12V větve zámků + pojistková svorka na každý zámek.

## 6. Komponenty (zkráceně, SPEC §2)

- **Řízení:** Raspberry Pi 5 4 GB, Active Cooler, RTC baterie, 64 GB microSD A2, 52Pi DIN pouzdro, 2× 27W zdroj.
- **Konektivita:** Waveshare SIM7600E-H (USB, micro-USB kabel), Teltonika TSW202, 5× CAT6 patch, 50 m CAT6 (plná měď).
- **I/O:** 1× Waveshare WAV645 (16 relé), 2× WAV617 (8 relé + 8 DI), 4× Shelly Pro RGBWW PM.
- **Dveře:** 8× IBFM 9500 (fail-secure s pamětí, aretaci vypnout; venek zámek nemá), 10× NC magnetický kontakt (8 dveří + 2 rezervní), 10× TVS (8 zámků + 2 rezervní), 8× pojistková svorka.
- **UI:** EDATEC ED-MONITOR-156CA (HDMI + USB-C dotyk, 24 V), micro-HDMI→HDMI, USB-A→USB-C.
- **Audio:** AXAGON USB zvuková karta, oddělovací člen, TPA3116D2 2×50 W, 10× reproduktor 8 Ω/5 W, repro kabel 2×0,75 (selector).
  Režim multi (9 kanálů, kap. 4): 9× USB zvuková karta (nebo vícekanálové USB rozhraní) + napájený USB hub + 9× stereo zesilovač.
- **Osvětlení:** 20 m bílý LED pásek 24 V IP65, RGBW pásek 24 V společný +, hliníkové profily.
- **Rozvaděč:** IP65 ≥ 600×400×200, DIN lišty, oddělený 230 V / SELV, svorkovnice +24/+12/0 V, PE, WAGO 221, průchodky, větrání.

## 7. Ověření polarity dveřních kontaktů (`closed_level`, SPEC §13.5)

**Zapojení suchého kontaktu na Waveshare Modbus POE ETH Relay (B) / RTU Relay (D) — dle wiki výrobce (ověřeno 2026-09-27):**
svorka **COM zůstává VOLNÁ (NC = nezapojená)**, kontakt se zapojí **mezi DIx a DGND**. COM slouží JEN pro aktivní vstupy:
COM na + zdroje = NPN (low active, 5–30 V), COM na − zdroje = PNP (high active). **Propojka COM–DGND je CHYBA** — přepne
vstupy do režimu PNP, který čeká kladné napětí na DI, a suchý kontakt proti DGND pak NIKDY nesepne (DI trvale 0; přesně
tak dopadla šatna Velké Němčice 26.–27. 9. 2026 podle mého dřívějšího chybného návodu „propojka COM–DGND, kontakt COM–DIx“).
Snímač musí při ZAVŘENÝCH dveřích sepnout (DI = 1) a `closed_level` = 1 — s `closed_level: 0` vypadá nezapojený i přerušený
vstup jako zavřené dveře.

**Diagnostika to hlídá sama (2026-09-27):** sekce „Zóny a periferie“ dá **fail** „Zavřeno = 0 — zavřené dveře se čtou stejně
jako nezapojený nebo přerušený vstup“ (i bez zásahu obsluhy) a **fail** „vstup DIx se od startu nezměnil ani po N× otevření
zámku“ (jednotka počítá změny syrové hodnoty `contact_changes` a otevření zámku `unlocks_since_start`; po ≥ 1 h běhu bez otevření
jen warn). Dlaždice zóny ve Velíně: „vstup wav617a DI8 = 1 · zavřeno = 1 · změn od startu: N“, tlačítko „Test kontaktu“
(20 s, dveře otevřít a zavřít → verdikt ok / otočit polaritu / vstup se nemění = zapojení), „Otočit polaritu“ uloží `closed_level` opačně.

Program vyhodnocuje `door_closed = input_value == closed_level`. Přerušený kabel se MUSÍ jevit
jako otevřeno/porucha, nikdy jako zavřeno — proto NC kontakt a správná úroveň.

1. Zapoj kontakt zóny 1 na WAV617-A DI1, dveře **zavři**, spusť controller.
2. `curl -s http://127.0.0.1:8080/api/state | python3 -m json.tool | grep -A2 '"zone": 1'` →
   sleduj `door_closed`. Musí být `true` při zavřených dveřích a `false` při otevřených.
3. Je-li to obráceně: snímač je typu NO (rozpojený při zavřených dveřích) — vyměň za NC / otoč magnet, ne `closed_level: 0`
   (ten diagnostika hlásí jako chybu, protože přerušený kabel by vypadal jako zavřené dveře).
4. **Test přerušeného kabelu:** odpoj jeden vodič kontaktu při zavřených dveřích → `door_closed` musí
   spadnout na `false` (zóna přejde do `forced_open`/RED_BLINK). Pokud zůstane `true`, je polarita nebo
   zapojení (NO místo NC) špatně.
5. Zopakuj pro všech 8 zón (venek = zóna 9 kontakt nemá; WAV617-B DI1 je rezerva). Jednotlivou zónu lze přebít `closed_level` v `hw` dveří.

## 8. Měření odběru zámku a volba pojistky (SPEC §2/§13.1)

Odběr IBFM 9500 není doložený — hodnotu pojistky **neodhadovat**:
1. Jeden zámek napájet z 12 V DC laboratorního zdroje přes ampérmetr (rozsah ≥ 5 A) nebo klešťový DC ampérmetr.
2. Změř **náběhový** špičkový proud (první ~50 ms, ideálně osciloskop/„peak hold") a **ustálený** proud po 0,5 s.
3. Pojistka na zámek: pomalá (T) ≈ 1,5–2× ustálený proud; náběhová špička během 800ms impulzu ji nesmí
   vybavit (u pomalé pojistky krátká špička 3–5× In projde; typicky vychází T1A–T2A). Hlavní pojistka 12V větve: ≥ součet 2 současně aktivních zámků + zesilovač
   (zámky se nespínají zároveň — program pulzy serializuje) s rezervou, ale menší než jmenovitý proud zdroje.
4. Ke každému zámku TVS 1.5KE18CA přímo na svorky cívky (proti indukční špičce); kabel 2×0,75 mm².
5. Zapiš naměřené hodnoty do dokumentace pobočky a nastav stejné pojistky do všech 8 svorek + náhradní.

## 9. Checklist před uvedením do provozu (SPEC §12/§13)

- [ ] Změřen odběr IBFM 9500 (náběh/ustálený), zvoleny a osazeny pojistky všech 8 zámků (venek zámek nemá) + hlavní 12V pojistka
- [ ] Ověřena polarita napájecího konektoru EDATEC (5,5×2,5 mm, 12–24 V) před připojením
- [ ] Ověřen rozsah napájení na štítku TSW202 (24 V povoleno?) — jinak samostatný zdroj
- [ ] Změřen příkon 1 m bílého a RGBW pásku, dimenzován 24V zdroj a jištění větví
- [ ] Ověřena logická polarita vstupů WAV617 s NC kontaktem (`closed_level`, kap. 7) na všech 8 zónách (venek kontakt nemá)
- [ ] Test přerušeného kabelu kontaktu → vyhodnoceno jako otevřeno/porucha
- [ ] Protiplechy IBFM v paměťovém režimu, trvalá aretace vypnutá (dveře po zavření samy zajištěné)
- [ ] Rozhodnutí o souběhu kójí zapsáno (ANO — SPEC §13.7); hudba jen v jedné kóji (režim selector) / každá místnost vlastní kanál (režim multi, SPEC §8, rozhodnutí 2026-09-10)
- [ ] Waveshare: statické IP .20/.21/.22, TCP server, Modbus TCP 502, unit 1, non-storage; WAV617 relé Normal mode
- [ ] Shelly ×4: Lights ×5, statické IP .31–.34, cloud/BT vypnut; každý kanál rozsvítí správnou barvu ve správné kóji
- [ ] eth0 = 192.168.50.10/24 bez brány (`set-static-lan.sh` OK), internet přes LTE (`mmcli -m any` connected)
- [ ] PIN SIM 1234 (u všech poboček; výchozí install.sh, jiný = `MOTOGO_SIM_PIN` → `[gsm] pin=` v `motogo-lte`); `mmcli -m any` NENÍ `locked`, health nehlásí `lte.error`
- [ ] USB zvuková karta nalezena instalátorem (`aplay -l`, shrnutí install.sh) a `audio.device` = `alsa/plughw:CARD=<název>` i ve Velíně (selector)
- [ ] Režim multi: každá karta má stálé jméno z udev pravidla (`cat /proc/asound/cards` po restartu i přepojení = stejná jména), `audio.outputs` ve Velíně odpovídá `aplay -L`, žádný výstup nesdílí dvě zóny ani zóna + venek, venek má výstup v bloku Venek; `api/state → audio.players[*].alive = true`, `config_problems` bez audio chyb
- [ ] UI naběhlo na tty7 bez „Could not activate session“ (`journalctl -u motogo-ui`; `chvt 7` v unitě + polkit pravidlo `50-motogo-kiosk.rules`)
- [ ] microSD průmyslová (pSLC/„High Endurance“, A2), UPS/záložní napájení RPi — root je rw, overlay se nezapíná (rozhodnutí SPEC §11)
- [ ] Zámek každé zóny reaguje na servisní „Otevřít" (800ms impulz, nezůstává pod napětím — změřit napětí na cívce po impulzu = 0 V)
- [ ] Bílé světlo a červená/zelená každé zóny odpovídají číslu kóje (servisní panel / `zone_test`)
- [ ] Hudba hraje jen ve vybrané kóji (`audio_test` zóna po zóně): selector — nikdy dvě relé současně; multi — tón jen na výstupu dané zóny, ostatní kanály mlčí; venek se rozehraje s první relací a doběhne po poslední
- [ ] Venkovní světlo (WAV617-B R1, blok Venek) se rozsvítí po zadání kódu a zhasne po doběhu (`light_after_close_s`); z Velína (dlaždice „Venek“) jde ručně rozsvítit/zhasnout a „Test“ ho na 1 s sepne
- [ ] Hlasitost karty (`alsamixer -c <název>`) a `audio.volume` přiměřené
- [ ] Zařízení spárováno, Velín ukazuje online, `kiosk_report_status` zobrazuje 8 zón SECURED/červená + venek (`status.outdoor`, dlaždice „Venek“)
- [ ] Aktualizace z Velína: Pobočky → „Aktualizace řídicích jednotek“ ukazuje jednotku s verzí („Aktuální“), OS a jádrem; `unattended-upgrade` nainstalován, `systemctl list-timers apt-daily-upgrade.timer` = 04:00 ± 20 min (záplaty OS bez restartu)
- [ ] Cache kódů stažena (odpojit LTE → zadat platný kód → dveře se otevřou offline)
- [ ] Po restartu RPi (výpadek 230 V) vše naběhne samo: all off → červená → UI; RTC drží čas (`timedatectl`)
- [ ] LTE watchdog vyzkoušen (vyjmout anténu → `journalctl -u motogo-health` ukáže reconnect)
- [ ] Rozvaděč: oddělené 230 V / SELV, PE, popisky všech kabelů a svorek, větrání, zakrytovaný zesilovač
- [ ] Hudba nahrána ve Velíně (Samoobsluha → „Hudba pobočky“, přiřazená kójím / šatně / venku, žádný cíl „0 — nehraje nic“) a jednotka hlásí „Jednotka: n/n staženo“ (`/var/lib/motogo/music/tracks`); servisní heslo nastaveno ve Velíně a vyzkoušeno na displeji

## Známá závada: SIM7600E-H zamrzá na USB (`Unexpected error -71`)

Pohořelice, 2026-09-20 (firmware `LE20B04SIM7600M22` / `SIM7600M22_V2.0.1`, Vodafone CZ 230-03,
EUTRAN band 20, RSRP −101 dBm, RSRQ −8,6 dB, SNR 15 — signál slabší, ale použitelný):

Síť pošle `network reject: implicitly-detached` a ve stejné sekundě kernel hlásí
`qmi_wwan 1-1:1.5: Unexpected error -71`. Modem zůstane na USB (`lsusb` ho vidí, `ttyUSB0-4` existují),
ale QMI kanál je mrtvý → ModemManager „port cdc-wdm0 no longer controllable" → „modem is unusable",
`mmcli -L` prázdné, NM dá cdc-wdm0 do unmanaged. Opakuje se po ~10–12 minutách provozu.

**Vyloučené příčiny:** napájení (EXT5V 5,12 V, `throttled=0x0`, `usb_max_current_enable=1`),
USB autosuspend (`power/control=on`), spánek modemu (`AT+CSCLK?` = 0), PIN SIM (trvale vypnutý).
Modul, SIM i anténa ověřeny samostatně na PC (registrace LTE, CSQ 17). Mód modemu
`AT+CUSBPIDSWITCH?` = 9001 (QMI), `AT+CNMP?` = 2 (auto).

**Obnova (ověřená ručně, dělá ji `motogo-usbreset`):** unbind/bind portu `1-1` → počkat na
re-enumeraci (~20 s) → `systemctl restart ModemManager` → počkat až 60 s, než MM modem nasonduje.
Bez restartu MM skončí spojení v PPP fallbacku na `ttyUSB2`.

**Netestované hypotézy k dalšímu ladění:** (a) jiný fyzický USB port Pi 5 nebo jiný kabel,
(b) přepnout modem z QMI na MBIM/ECM (`AT+CUSBPIDSWITCH`) — vyžaduje i jiný NM profil, nejdřív na dev Pi,
(c) chování QMI klienta v jádře vs. firmware modemu při „implicitly-detached".
**Test portu — VYLOUČENO (20. 9. 14:40).** Po přepojení na jiný řadič (`3-2`, černý USB 2.0, jiný
kabel) přišel `-71` znovu ve 14:32:02, ~15 min po navázání. Časová řada výpadků: 13:38:36, 13:54:30,
14:09:28, 14:32:02 — vždy 10–15 min po (re)connectu, bez ohledu na port, kabel i řadič.

### Incident 2026-09-26 — pobočka offline po síťových změnách (post-mortem, průběžně doplňováno)

**Co se stalo (potvrzeno diagnostikou z Velína 26. 9. 19:29):** jednotka testovaná mimo pobočku měla **zapnutou vestavěnou
Wi-Fi** připojenou k síti 192.168.1.0/24 (brána 192.168.1.1 přes `wlan0`). Scan LAN našel v této síti zařízení 192.168.1.2
(SSH/HTTP) a autor změn ho **bez ověření na jednotce** (`ip route`, `nmcli`) vyhodnotil jako „router Teltonika na kabelu
u modulů“. Z toho vznikly PR #2106 (hybridní `motogo-lan` s DHCP), #2109 (DNS na eth0) a #2114 („záložní brána kabelem“
= `default via 192.168.1.2 dev eth0 metric 50 onlink`, obnovovaná health každé 2 min). Na pobočce router není → trasa přes
eth0 posílala internet do prázdna; LTE (metrika 100) prohrávalo. Souběžně **LTE modem SIM7600 v režimu QMI přestal být
vidět v ModemManageru** (`no_modem` 3 h 7 min v kuse, 191 obnov za 7 dní) — bez Wi-Fi by pobočka byla offline i bez
chybných tras. Dále PR #2118 zavlekl do `update.sh` syntaktickou chybu (české uvozovky) → „Aktualizace software selhala (rc=2)“.

**Odstraněno / zavedeno:** #2118 internet výhradně LTE (dispečer + health mažou trasy přes eth0, `NET_FIX`), #2119 canary
s rollbackem v update.sh + klasifikace výpadku `net.where` + oprava syntaxe, #2117 režim RNDIS (automaticky po 3 USB
resetech/24 h nebo z Velína), Wi-Fi se považuje za legitimní cestu při testu (varování, ne chyba). **Pravidlo (CLAUDE.md):**
síťové změny jen s daty z jednotky; scan LAN nestačí. **Otevřené:** ověřit RNDIS na tomto modemu (dlouhodobý běh bez `-71`).

### Hardwarový test modemu (od 2026-09-26) — diagnostika jako měřidlo

Software už pády jen zkracuje (reconnect → reset → USB reset ≈ 2 min; `missing_modem_after: 1` = USB reset hned, jak modem
z ModemManageru zmizí). Příčinu `-71` (pád 7–15 min po každém připojení bez ohledu na port/kabel/řadič; RNDIS modem odstřihl
od USB) je nutné najít **hardwarově**. Měřidlo: Velín → Kompletní diagnostika → Historie sítě → **„Výdrž internetu mezi
výpadky (24 h)“** (průměr/nejkratší/počet úseků) + „Obnovy LTE“; každá událost `LTE_RESET`/`INTERNET_DOWN` v Hlášení a chybách
nese „modem před pádem vydržel X min“. Postup (vždy ≥ 1 h běhu, Wi-Fi jednotky vypnutá — `nmcli radio wifi off`):
1. **Výchozí hodnota** beze změny.
2. **Napájení modemu zvlášť:** Waveshare SIM7600 HAT napájet vlastním 5 V/3 A zdrojem (napájecí USB konektor HAT), nebo
   napájený USB hub mezi Pi a modem. LTE špičky až 2 A z 5 V USB Pi jsou nejčastější příčina `-71`.
3. **Kabel/port:** krátký stíněný USB kabel, černý USB 2 port přímo na Pi (ne hub).
4. **Bez zlepšení = vadný kus** → vyměnit SIM7600 (jiný kus). Jiná cesta k internetu než GSM modul **NEEXISTUJE** (rozhodnutí
   majitele 2026-09-27) — žádný LTE router s ethernetem ani kabel; viz Incident 2026-09-26.

### Oprava: RNDIS místo QMI (nasazeno 2026-09-26 — automaticky i z Velína)

Protože závada sedí na QMI kanálu (`qmi_wwan`/`cdc-wdm0`), řešení tuhle závislost odstraní:
přepnout SIM7600E-H do **RNDIS** (`AT+CUSBPIDSWITCH=9011,1,1`, zpět `9001,1,1`), kde je modem obyčejná
síťová karta `usb0` s DHCP od modemu a datové spojení startuje `AT+CGDCONT` (APN z `/etc/motogo/apn`) +
`AT$QCRMCALL=1,1`. **Přepíná se jedním root skriptem `motogo-lte-mode {rndis|qmi|status}`**
(`scripts/lte-mode.sh`; install/update ho instalují do `/usr/local/sbin`, sudoers povolují jen tyhle tři argumenty):
zálohuje QMI profil do `/etc/motogo/motogo-lte.qmi.nmconnection`, nasadí RNDIS profil pod jménem `motogo-lte`,
udev pravidlo, službu startu dat, přepíše `/etc/motogo/modem_vidpid` (1e0e:9011) a `health.lte_mode` +
`health.modem_vid_pid` v config.yaml, **vypne ModemManager** (v RNDIS by se chytal AT portů), přepne modem,
počká na re-enumeraci (~40 s), spustí data, nahodí profil a za 5 s restartuje motogo-health (přes `systemd-run`,
aby nezabil volajícího). Log `/var/log/motogo-lte-mode.log`.

**Kdo ho spouští:** JEN ručně z Velína → karta jednotky → řádek „Modem“ → „Modem → RNDIS (experimentální)“ / „Modem → QMI“
(příkaz `lte_mode`), s technikem u modemu. **Automatika (`health.rndis_auto_after`) je od 26. 9. VYPNUTÁ (0):** při testu
na Velkých Němčicích (SIM7600E-H na Waveshare HAT, Pi 5) modem po `AT+CUSBPIDSWITCH=9011,1,1` **úplně zmizel z USB**
(PWR svítil, NET blikal, `lsusb` nic; 20:11–20:28) a vrátil ho až fyzické odpojení a zapojení USB — jako **QMI (9001)**,
přepnutí se tedy ani neuložilo. Na pobočce bez obsluhy by to jednotku odstřihlo. Zbylo: config `rndis` + vypnutý ModemManager
+ modem v QMI → LTE nefungovalo ani jedním způsobem. Proto **`mode_sync`** (health, CONTRACT §17): když se config `lte_mode`
liší od režimu, ve kterém se modem skutečně hlásí na USB, po 3 cyklech (90 s) health spustí `motogo-lte-mode <režim z USB>`
a config i služby srovná podle modemu (událost `LTE_MODE`). Diagnostika sbírá `/var/log/motogo-lte-mode.log`,
`motogo-lte-rndis.log`, `motogo-usbreset.log` a `motogo-lte-mode status` (Velín → Historie sítě → tlačítka logů) — z nich se
dá zjistit, na čem RNDIS přepnutí skončilo, než se zkusí znovu (jen s fyzickým přístupem). Internet při přepnutí vypadne na ~2 min.
`usbreset-modem.sh` v RNDIS po resetu znovu spustí datové spojení a resetuje i SIMCom zařízení s neznámým PID.

| soubor | co je |
|---|---|
| `scripts/lte-mode.sh` → `/usr/local/sbin/motogo-lte-mode` | celé přepnutí `rndis` / `qmi` / `status` (výš) |
| `scripts/lte-rndis.sh` → `/usr/local/sbin/motogo-lte-rndis` | jen AT příkazy: `probe` / `enable` / `disable` / `start` / `status` — AT port si najde sám (`/dev/motogo-lte-at`, jinak zkouší ttyUSB2/3/1/0; po re-enumeraci čeká až 45 s) |
| `systemd/motogo-lte-rndis.nmconnection` | NM profil **pojmenovaný `motogo-lte`** (ethernet na `usb0`, DHCP, route-metric 100) — health, sudoers i terminál na něj sahají pod stejným jménem, takže se nic dalšího nepřenastavuje |
| `systemd/99-motogo-lte-rndis.rules` | udev pro PID 9011: symlink AT portu + jméno rozhraní `usb0`. **Číslo AT rozhraní ověřit** (`udevadm info -a /dev/ttyUSB*`) |
| `systemd/motogo-lte-rndis.service` | start datového spojení po bootu (oneshot, 15 s po startu) |
| `health.lte_mode: rndis` v `/etc/motogo/config.yaml` | přepne hlídku: mmcli se vůbec nevolá, zdraví se čte z rozhraní `usb0` (bez IPv4 + modem na USB = mrtvá cesta → USB reset), krok `mmcli --reset` se přeskočí |

**Ručně na jednotce (terminál):** `sudo /usr/local/sbin/motogo-lte-mode status` (režim v configu, PID na USB,
typ profilu, trasa); `sudo /usr/local/sbin/motogo-lte-mode rndis` / `qmi`. Po přepnutí ověřit `lsusb` (PID 9011),
`ip -br addr show usb0`, `ip route` (`default … dev usb0`) a nechat běžet přes hodinu, jestli `-71` zmizí.

**Pozor při testu na dev Pi:** když je na něm domácí Wi-Fi (`default via wlan0`, metrika 600),
maskuje výpadek LTE — sondy internetu projdou a hlídka nic neudělá. Na testování LTE ji vypnout
(`nmcli con down <wifi>`), na pobočce Wi-Fi není.

**Sekundárně:** aktualizace firmwaru modemu (Waveshare, přes Windows PC s ovladačem) a lepší
umístění / externí anténa (RSRP −101 dBm je slabší konec použitelného).

### Doporučené rozložení USB na Pi 5

- **LTE modem sám na jednom řadiči** — černý USB 2.0 port (`3-x` v `/sys/bus/usb/devices`).
  Sdílet řadič s dotykem a zvukovkou se neosvědčilo.
- **Dotykový displej EDATEC + USB zvuková karta na druhém řadiči** (`1-x`).
- Na kterém řadiči co visí, se ověří `ls -l /sys/bus/usb/devices/` (prefix `1-`, `3-`) nebo
  `lsusb -t`. Po přepojení se změní i jméno portu — skript `motogo-usbreset` si ho **hledá dynamicky
  podle `idVendor=1e0e`**, takže se nic nepřenastavuje.
- Anténu a kabel modemu vést dál od USB 3.0 kabelů (rušení v pásmu 2,4 GHz i na LTE).
