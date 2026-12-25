# Implementační specifikace řídicího systému – 9zónový MotoGo box (Brno)

> Zadání uživatele (2026-09-09), doslovně. Program v tomto adresáři ji implementuje;
> logika/flow zůstává z tabletového kiosku (`Motogo-app-main/motogo-locker-kiosk`),
> mění se hardwarová vrstva + drobný upgrade (stavový automat s dveřními kontakty,
> bezpečnostní pravidla, LTE watchdog, PIN lockout).

## 1. Základní architektura

Raspberry Pi je jediný nadřazený řídicí počítač.

* zámky, světla a kontakty dveří nejsou připojené přímo na GPIO;
* průmyslové vstupy a relé komunikují přes Ethernet a Modbus TCP;
* signalizační LED ovládají Shelly přes lokální HTTP RPC;
* LTE modem, dotykový monitor a zvuková karta jsou připojené přes USB;
* systém musí fungovat lokálně i při výpadku internetu;
* internet slouží pro ověřování rezervací, synchronizaci, monitoring a vzdálenou správu;
* elektrické protiplechy pouze uvolní západku – dveře fyzicky neotevírají ani nezavírají.

## 2. Kompletní seznam komponent

### A. Již vlastněné komponenty

| Počet | Komponenta | Funkce |
|---|---|---|
| 1 | Raspberry Pi 5, 4 GB | Hlavní řídicí počítač |
| 1 | Waveshare SIM7600E-H 4G HAT | Mobilní internet, případně SMS/GPS/AT diagnostika |
| 1 | EDATEC ED-MONITOR-156CA | Dotykové zákaznické rozhraní |
| 8 | IBFM 9500 | Elektrické protiplechy jednotlivých dveří (7 kójí + šatna; venek zámek nemá) |
| 8 | Dveře/zóny | Samostatně ovládané kóje (7 kójí + šatna); zóna 9 = venek bez dveří (§5) |

EDATEC má rozlišení 1920 × 1080, HDMI typu A, USB-C pro dotyk, napájení 12–24 V DC přes konektor 5,5 × 2,5 mm a nepotřebuje speciální dotykový ovladač.

IBFM 9500 je fail-secure protiplech s pamětí: elektrický impulz jej odblokuje, zůstane odblokovaný do otevření dveří a po následném zavření se mechanicky znovu zajistí. Má také mechanickou aretaci, která musí být při běžném provozu vypnutá.

### B. Komponenty vybrané na RPishopu

| Počet | Komponenta | Funkce |
|---|---|---|
| 1 | Waveshare WAV645 / Modbus POE ETH Relay 16CH | 8 zámků (R1–R8), 1 audio relé (R10), 7 rezervních (R9, R11–R16) |
| 2 | Waveshare WAV617 / Modbus POE ETH Relay (B) | Celkem 16 digitálních vstupů a 16 reléových výstupů |
| 4 | Shelly Pro RGBWW PM | 20 nezávislých PWM kanálů pro červenou/zelenou signalizaci |
| 1 | Teltonika TSW202 | Centrální řízený Ethernet switch |
| 1 | 52Pi DIN pouzdro pro Raspberry Pi 5 | Montáž Raspberry na DIN lištu |
| 1 | Originální Raspberry Pi 5 Active Cooler | Trvalé chlazení Raspberry |
| 1 | Raspberry Pi 64GB microSD A2 | Operační systém, databáze a hudba |
| 1 | Raspberry Pi 5 RTC baterie | Zachování času bez napájení a internetu |
| 2 | Originální Raspberry Pi 27W USB-C zdroj | Jeden provozní, jeden servisní náhradní |
| 1 | Micro-HDMI → HDMI kabel 1 m | Obraz Raspberry → EDATEC |
| 1 | USB-A → USB-C datový kabel | Dotyk EDATEC → Raspberry |
| 1 | USB-A → micro-USB datový kabel | SIM7600E-H → Raspberry |
| 1 | AXAGON USB zvuková karta | Audio výstup Raspberry |
| 1 | Audio oddělovací/odrušovací člen | Potlačení zemních smyček a rušení |
| 1 | 3,5mm audio kabel | Zvuková karta → zesilovač |
| 1 | TPA3116D2 Class-D zesilovač 2×50 W | Centrální audio zesilovač |
| 10 | Waveshare reproduktor 8 Ω / 5 W | 8 zón v selektoru (7 kójí + šatna) + venek (jen režim multi) + 1 náhradní |
| 5 | CAT6 patch kabel | Síťové propojení modulů |

WAV645 má 16 přepínacích relé 1NO/1NC, zatížitelnost maximálně 10 A při 30 V DC, napájení 7–36 V a podporuje Modbus TCP, Modbus RTU přes Ethernet, HTTP a MQTT.

WAV617 obsahuje osm relé a osm opticky oddělených digitálních vstupů. Vstupy podporují aktivní i pasivní kontakt, takže lze přímo použít beznapěťové NC dveřní kontakty.

Shelly Pro RGBWW PM má pět PWM výstupů, Ethernet, MQTT a lokální HTTP RPC. V režimu Lights × 5 lze každý z pěti výstupů ovládat samostatně. Limit je 5 A na kanál a 16 A celkem na zařízení.

### C. Komponenty nutné koupit jinde

**Napájení**

| Počet | Přesná specifikace | Účel |
|---|---|---|
| 1 | Mean Well NDR-480-24, 230 V AC → 24 V DC, 20 A, 480 W, DIN | Světla, Shelly, Waveshare, monitor a switch |
| 1 | Mean Well NDR-240-12, 230 V AC → 12 V DC, 20 A, 240 W, DIN | Zámky a audiozesilovač |
| 1 | Hlavní dvoupólový jistič/odpínač | Odpojení rozvaděče |
| 1 | Proudový chránič nebo RCBO podle zapojení měniče | Ochrana 230V části |
| 1 | Přepěťová ochrana pro 230V rozvod | Ochrana elektroniky |
| 1 | Servisní zásuvka 230 V uvnitř rozvaděče | Napájení Raspberry zdroje a servis |

Raspberry Pi napájet originálním 27W USB-C zdrojem ze 230 V. Raspberry Pi 5 pro plné napájení USB periferií používá 5 V / 5 A; při slabším zdroji omezuje dostupný proud USB.

**Dveřní kontakty a ochrany**

| Počet | Specifikace |
|---|---|
| 10 | Povrchový nebo zadlabací magnetický kontakt, NC, beznapěťový, průmyslový (8 dveří + 2 rezervní; venek kontakt nemá) |
| 10 | TVS dioda 1.5KE18CA nebo ekvivalent pro 12V zámek (8 zámků + 2 rezervní) |
| 8 | DIN pojistková svorka pro každý zámek (venek zámek nemá) |
| 8 | Provozní pojistka – hodnotu určit měřením odběru zámku |
| min. 8 | Náhradní pojistky |
| 1 | Samostatná hlavní pojistka 12V větve zámků |

U zámků zatím není doložený proud cívky. Proto se hodnota pojistky nesmí určit odhadem. Nejdříve změřit náběhový a ustálený proud jednoho zámku při 12 V DC.

**Osvětlení**

| Počet | Specifikace |
|---|---|
| 20 m | Bílý LED pásek 24 V, přibližně 8–10 W/m, IP65, 4000–5000 K |
| 20 m nebo kratší úseky podle konstrukce | RGB/RGBW pásek 24 V se společným kladným pólem |
| 9 | Samostatně jištěná větev bílého světla (8 zón + venkovní osvětlení WAV617-B R1) |
| 9 | Hliníkový profil s difuzorem pro hlavní světlo (8 zón + venkovní osvětlení) |
| 8 | Profil/kryt pro stavovou signalizaci (venek signalizaci nemá) |

Z RGBW pásku se v současném zapojení používá pouze: R = červená signalizace; G = zelená signalizace; B a W zůstanou nezapojené.

Plné nezávislé RGBW pro všech osm zón by potřebovalo 32 PWM kanálů, tedy nejméně sedm Shelly modulů. Současné čtyři moduly poskytují 20 kanálů, což stačí na červenou a zelenou signalizaci osmi zón (16 kanálů) plus čtyři rezervní kanály (Shelly 4 light 1–4); venek signalizaci nemá.

**Kabeláž**

| Množství | Kabel |
|---|---|
| 100 m | Cu 2×0,75 mm² pro zámky |
| 100 m | Cu 2×0,34 mm² stíněný nebo průmyslový signální kabel pro kontakty |
| 100 m | Cu 2×1,0 mm² pro bílé osvětlení |
| 100 m | Reproduktorový kabel 2×0,75 mm² |
| 100 m | Cu 5×0,5 až 0,75 mm² pro RGBW |
| 50 m | Instalační CAT6, plná měď, ne CCA |
| 20+ | RJ45 konektory odpovídající použitému kabelu |
| 1 | Krimpovací kleště RJ45 |

**Rozvaděč:** IP65 minimálně 600 × 400 × 200 mm; DIN lišty; oddělený prostor 230 V a SELV 12/24 V; DIN svorkovnice +24 V, +12 V a 0 V; samostatné pojistkové svorky jednotlivých větví; ochranná PE svorkovnice; WAGO 221; dutinky 0,25–1,5 mm²; kabelové průchodky; kabelové žlaby; označení všech kabelů a svorek; ventilace nebo termostatické větrání rozvaděče; mechanické zakrytování audiozesilovače.

## 3. Napájecí rozdělení

**230 V AC** (ze střídače solární elektrárny): Mean Well 24 V; Mean Well 12 V; originální USB-C zdroj Raspberry Pi; případně servisní zásuvka.

**24 V DC** napájí: WAV645; oba WAV617; čtyři Shelly Pro RGBWW PM; bílé a stavové LED pásky; EDATEC monitor; Teltonika TSW202, pouze pokud rozsah napětí na štítku konkrétního kusu dovoluje 24 V.

U TSW202 se objevují dvě specifikace. Aktuální rychlý návod uvádí napájení switche 7–57 V, ale PoE výstup funguje pouze při 44–57 V. Některé starší datasheety uvádějí pouze 44–57 V. Rozhodující je štítek konkrétního kusu. PoE se v tomto systému nepoužívá.

**12 V DC** napájí: osm zámků IBFM (venek zámek nemá); audiozesilovač. Všech osm zámků musí mít samostatnou pojistku a vlastní ochranu proti indukční špičce.

## 4. Síťová konfigurace

Použít samostatnou lokální síť (2026-09-26: profil `motogo-lan` je `manual` + `never-default` bez DNS — eth0 je jen síť modulů, internet jde VÝHRADNĚ přes LTE; výchozí trasu přes eth0 dispečer i health mažou — HARDWARE.md §1):

| Zařízení | IP adresa |
|---|---|
| Teltonika switch | 192.168.50.2 |
| Raspberry Pi – eth0 | 192.168.50.10 |
| WAV645 | 192.168.50.20 |
| WAV617-A | 192.168.50.21 |
| WAV617-B | 192.168.50.22 |
| Shelly 1 | 192.168.50.31 |
| Shelly 2 | 192.168.50.32 |
| Shelly 3 | 192.168.50.33 |
| Shelly 4 | 192.168.50.34 |

```yaml
lan:
  subnet: 192.168.50.0/24
  raspberry_ip: 192.168.50.10
  default_gateway_on_eth0: null
  internet_interface: LTE
```

Na eth0 nenastavovat výchozí bránu. Výchozí internetová trasa musí vést přes SIM7600. I/O síť tak zůstane funkční i bez LTE.
**Rozhodnutí majitele 2026-09-27: internet kiosku jde VŽDY A POUZE přes GSM modul, NIKDY kabelem — žádné alternativy (hybrid, záložní
brána, LTE router s ethernetem, Wi‑Fi) neexistují a nenavrhují se.**

Waveshare moduly nastavit:

```yaml
mode: TCP server
protocol: Modbus TCP
port: 502
unit_id: 1
gateway_type: multi-host non-storage
internal_serial: 115200-8-N-1
```

Waveshare výslovně doporučuje pro Modbus TCP port 502 a režim non-storage gateway.

## 5. Kompletní mapa vstupů a výstupů

Číslování Modbus adres začíná nulou, fyzické označení relé začíná jedničkou.

| Zóna | Zámek | Dveřní kontakt | Bílé světlo |
|---|---|---|---|
| 1 | WAV645 R1 / coil 0 | WAV617-A DI1 / input 0 | WAV617-A R1 / coil 0 |
| 2 | WAV645 R2 / coil 1 | WAV617-A DI2 / input 1 | WAV617-A R2 / coil 1 |
| 3 | WAV645 R3 / coil 2 | WAV617-A DI3 / input 2 | WAV617-A R3 / coil 2 |
| 4 | WAV645 R4 / coil 3 | WAV617-A DI4 / input 3 | WAV617-A R4 / coil 3 |
| 5 | WAV645 R5 / coil 4 | WAV617-A DI5 / input 4 | WAV617-A R5 / coil 4 |
| 6 | WAV645 R6 / coil 5 | WAV617-A DI6 / input 5 | WAV617-A R6 / coil 5 |
| 7 | WAV645 R7 / coil 6 | WAV617-A DI7 / input 6 | WAV617-A R7 / coil 6 |
| 8 | WAV645 R8 / coil 7 | WAV617-A DI8 / input 7 | WAV617-A R8 / coil 7 |
| 9 = venek (bez dveří) | — (WAV645 R9 rezerva) | — (WAV617-B DI1 rezerva) | WAV617-B R1 / coil 0 = venkovní osvětlení (`outdoor.light`) |

**Audio selektory**

| Zóna | Audio relé |
|---|---|
| 1 | WAV617-B R2 |
| 2 | WAV617-B R3 |
| 3 | WAV617-B R4 |
| 4 | WAV617-B R5 |
| 5 | WAV617-B R6 |
| 6 | WAV617-B R7 |
| 7 | WAV617-B R8 |
| 8 | WAV645 R10 |
| 9 = venek | — (WAV645 R11 rezerva; režim multi: výstup `out9` v bloku Venek) |

WAV645 R9 a R11–R16 zůstávají rezervní (rozhodnutí 2026-09-11: zóna 9 = venek bez zámku a selektoru).

Použít pouze jeden kanál zesilovače jako mono: všechny záporné vodiče reproduktorů na jeden výstup SPK−; kladný výstup SPK+ vést přes osm samostatných NO relé (WAV617-B R2–R8 + WAV645 R10; venek v selektoru nehraje — jen režim multi, §8); současně smí být sepnutý maximálně jeden audio selektor.

**Stavová červená/zelená signalizace** — Shelly nastavit do režimu Lights x 5.

| Zóna | Červená | Zelená |
|---|---|---|
| 1 | Shelly 1, light:0 | Shelly 1, light:1 |
| 2 | Shelly 1, light:2 | Shelly 1, light:3 |
| 3 | Shelly 1, light:4 | Shelly 2, light:0 |
| 4 | Shelly 2, light:1 | Shelly 2, light:2 |
| 5 | Shelly 2, light:3 | Shelly 2, light:4 |
| 6 | Shelly 3, light:0 | Shelly 3, light:1 |
| 7 | Shelly 3, light:2 | Shelly 3, light:3 |
| 8 | Shelly 3, light:4 | Shelly 4, light:0 |
| 9 = venek | — (Shelly 4 light 1–2 rezerva) | — |
| rezerva | Shelly 4, light:1, light:3 | Shelly 4, light:2, light:4 |

## 6. Modbus rozhraní pro program

**WAV645 – zámky a audio**

| Operace | Funkce | Adresa |
|---|---|---|
| Čtení relé | FC01 | 0x0000–0x000F |
| Zapnutí/vypnutí relé | FC05 | 0x0000–0x000F |
| Vypnutí všech relé | FC05 | 0x00FF |
| Bezpečný časovaný impulz | FC05 | 0x0200–0x020F |

Nejbezpečnější způsob otevření zámku je funkce flash-on: `adresa = 0x0200 + číslo_zóny - 1`, `hodnota = 8`, `čas = 8 × 100 ms = 800 ms`. Modul sepne relé na 800 ms a potom jej sám vypne. Zámek tedy nezůstane pod proudem ani při pádu procesu Raspberry. Waveshare definuje adresy 0x0200–0x020F jako časované sepnutí s krokem 100 ms.

Pozor: jde o nestandardní použití FC05 s časovou hodnotou. Některé knihovny pymodbus dovolují u write_coil() pouze boolean. Programátor proto musí použít raw Modbus PDU nebo samostatnou implementaci příkazu.

**WAV617 – vstupy a světla**

| Operace | Funkce | Adresa |
|---|---|---|
| Čtení relé | FC01 | 0x0000–0x0007 |
| Čtení dveřních kontaktů | FC02 | 0x0000–0x0007 |
| Ovládání relé | FC05 | 0x0000–0x0007 |
| Režim relé | FC03/FC06 | 0x1000–0x1007 |

Všechna relé WAV617 nastavit na `0x1000–0x1007 = 0x0000`, tedy Normal mode. Nepoužívat hardware linkage, toggle ani edge trigger. Veškerou logiku musí řídit Raspberry.

**Polling**

```yaml
door_input_poll_ms: 100
software_debounce_ms: 300
modbus_timeout_ms: 500
retry_delays_ms: [100, 250, 500]
device_offline_after_failures: 3
```

NC kontakt musí být v programu konfigurovatelný: `door_closed = input_value == configured_closed_level`. Při přerušeném kabelu musí systém stav vyhodnotit stejně jako otevřené dveře nebo poruchu, nikdy jako bezpečně zavřené.

## 7. Shelly HTTP API

Primární ovládání přes lokální HTTP RPC, ne přes cloud.

```http
POST http://192.168.50.31/rpc
Content-Type: application/json
{"id": 1, "method": "Light.Set", "params": {"id": 1, "on": true, "brightness": 100, "transition_duration": 0.2}}
```
Vypnutí: `{"id": 2, "method": "Light.Set", "params": {"id": 1, "on": false}}`

Doporučená signalizace:

| Stav | Červená | Zelená |
|---|---|---|
| Kóje zabezpečená | 100 % | 0 % |
| Přístup povolen | 0 % | 100 % |
| Dveře otevřené | 0 % | 100 % |
| Čekání na zavření | 0 % | 100 % |
| Porucha kontaktu | blikání | 0 % |
| I/O modul nedostupný | blikání | blikání |
| Raspberry nenaběhlo | stav podle posledního hardwarového stavu; při startu se resetuje | |

Rozhodnutí 2026-09-11: zelená svítí trvale od zadání kódu až do zavření; pulzuje jen při překročení maximální doby (§9).

## 8. Připojení periferií Raspberry

**SIM7600E-H** — připojit přes micro-USB datový kabel, ne přes GPIO. Linux typicky vytvoří `/dev/ttyUSB0`–`/dev/ttyUSB3`. AT port bývá `/dev/ttyUSB2`, ale program jej nesmí natvrdo předpokládat. Použít udev pravidlo podle USB VID/PID a čísla rozhraní. Doporučení: NetworkManager + ModemManager; automatické obnovení LTE; kontrola internetu každých 30 sekund; po pěti neúspěšných reconnectech USB reset modemu; po dalších neúspěších restart Raspberry; logovat RSSI/RSRP/operátora a počet reconnectů.

**EDATEC** — Raspberry micro-HDMI → HDMI Type-A monitoru; Raspberry USB-A → USB-C USB TOUCH monitoru; 24 V DC → DC IN monitoru. Kiosk aplikace má běžet na 1920 × 1080, celoobrazovkově, bez systémových lišt.

**Audio** — Raspberry USB → AXAGON USB zvuková karta → oddělovací filtr → TPA3116D2 → reléový selektor → jeden z osmi reproduktorů (7 kójí + šatna; venek jen v režimu multi).

Sekvence přepnutí reproduktoru: 1. ztlumit audio; 2. vypnout všechna audio relé; 3. čekat 200 ms; 4. zapnout relé požadované zóny; 5. čekat 100 ms; 6. spustit hudbu; 7. plynule zvýšit hlasitost.

Při ukončení: 1. fade-out 500 ms; 2. zastavit přehrávač; 3. čekat 200 ms; 4. vypnout selektor.

Současně smí hrát pouze jedna kóje. Zapnutí více reproduktorů paralelně by snížilo výslednou impedanci a mohlo poškodit zesilovač.

**Režim `multi` (doplněno 2026-09-10, viz „Rozhodnutí uživatele (2026-09-10)“):** sekvence selektoru výše a omezení „současně jen jedna kóje“ platí pro režim `selector` (HW mapa `audio.mode`, výchozí). V režimu `multi` má každá místnost (7 kójí, šatna, venek = 9 kanálů) VLASTNÍ zvukový výstup (USB zvuková karta nebo pár vícekanálového rozhraní se stálým jménem podle USB portu — HARDWARE.md §4), vlastní stereo zesilovač a vlastní proces přehrávače; reléový selektor se nepoužívá (relé smí být jen volitelné „enable“ zesilovače). Hudba hraje současně v libovolném počtu kójí, každá svůj playlist z Velína (blok „Hudba pobočky“ — nahrání přetažením v libovolném formátu, přiřazení kóji / šatně / venku / společné); kóje a šatna se spouští svým kódem, venek jakýmkoli kódem (hraje, dokud běží aspoň jedna relace, + doběh `music_after_close_s`). Cíl bez vlastních skladeb hraje společnou hudbu.

## 9. Stavový automat jedné zóny

```
SECURED
   ↓ platný PIN
ACCESS_GRANTED
   ↓ zámek 800 ms + světlo + zelená + hudba
WAITING_FOR_OPEN
   ↓ kontakt otevřen
DOOR_OPEN
   ↓ kontakt zavřen minimálně 1 s
CLOSED_CONFIRMATION
   ↓ doběhnutí světla/hudby
SECURED
```

Doporučená časování:

```yaml
lock_pulse_ms: 800
lock_hold_min_s: 60        # jen lock_hold_until_open: zámek bez paměti drží od kódu aspoň 60 s (2026-10-06) — okno pro otevření
lock_release_after_open_s: 2   # jen lock_hold_until_open: po otevření dveří (kontakt) vypnout zámek za 2 s i před minimem (2026-10-10)
door_open_timeout_s: 30
door_close_debounce_ms: 1000
light_after_close_s: 30
music_after_close_s: 10
maximum_session_s: 600
forced_open_debounce_ms: 500
pin_entry_timeout_s: 20
```

**Platný PIN:** 1. Ověřit kód dle Velína (`kiosk_resolve_code`, offline HMAC cache): rezervace = 6 číslic, servisní a diagnostické kódy alfanumerické — délku jednotka nekontroluje (`pin_length` odstraněno, §13 rozhodnutí 2026-09-11). 2. Ověřit rezervaci a časové okno. 3. Zjistit zone_id. 4. Ověřit dostupnost modulu zámku a kontaktu (Shelly signalizace od 2026-09-25 a modul světla od 2026-09-26 NEblokují — výpadek se jen hlásí jako `signal_offline`). 5. Ověřit, že dveře nejsou už otevřené. 6. Zapnout bílé světlo. 7. Přepnout signalizaci červená → zelená. 8. Vybrat reproduktor. 9. Spustit hudbu. 10. Poslat zámku 800ms hardware impulz — nebo s `timings.lock_hold_until_open: true` (2026-09-26, zámky bez paměti) držet zámek pod napětím přes HW časovač modulu až `door_open_timeout_s`; vypne se, jakmile kontakt hlásí otevřeno (nebo při timeoutu / all-off) — od 2026-10-06 (zadání majitele „magnet aspoň 1 min“) ale nejdřív `timings.lock_hold_min_s` (výchozí 60 s) od kódu: čekání na otevření = větší z `door_open_timeout_s` a `lock_hold_min_s`, otevřené a znovu zavřené dveře jdou v tomto okně otevřít znovu (stejná relace, žádný poplach), relace skončí (SECURED) až po vypnutí zámku a krátkém dozvuku (~0,9 s, zpoždění kontaktu) — hudba, světlo kóje a venek se ale řídí jako dřív (konec doběhu = jako SECURED), kód motorky zhasne světlo šatny i v tomto okně; druhý kód v okně: dveře otevřené během jeho zpracování nejsou poplach; od 2026-10-10 (1.2.9, magnet pod napětím nešel zavřít) se ale zámek vypne `timings.lock_release_after_open_s` (výchozí 2 s) po PRVNÍM otevření dveří i před uplynutím minima — minimum tak platí jen pro čekání na otevření; `0` = vypnout hned otevřením. Impulzní zámek se nikdy nedrží. Hudba (krok 9) po kódu hraje vždy od začátku. 11. Zapsat událost ACCESS_GRANTED. 12. Čekat na otevření kontaktu.

**Platný PIN — krok 2a (2026-10-01, výdej až od 12:00):** zákaznický kód (šatna i motorka) rezervace se slevou za pozdní
vyzvednutí (samoobslužná pobočka, převzetí na pobočce, `late_pickup_discount_amount > 0`, ještě nevyzvednutá) platí až od
`release_at` = 12:00 Europe/Prague v den začátku. Dřív → `submit_code` vrátí `error: pickup_too_early` + `release_at` (online
rozhodne `kiosk_resolve_code`, offline `codes[].release_at` z cache), displej ukáže „Vyzvednutí až od 12:00“ s časem, minutami
a výzvou upravit rezervaci; kód je platný → BEZ PIN lockoutu, jen `ACCESS_DENIED` (info, `reason: pickup_too_early`). Krok 2a
předchází zámku přejímky, výzvě „nejdřív šatna“ i hradlu protokolu (krok 2b). Servisní kódy hradlo nemají.

**Platný PIN — krok 2b (2026-09-25, kód motorky = hradlo předávacího protokolu):** odpověď `kiosk_resolve_code` (i offline
cache z `kiosk_sync_config`) nese u zákaznického kódu objekt `protocol` (§10). Je-li `kind = motorcycle`, `protocol.required = true`
(protokol dosud nepodepsán) a jednotka ho sama ještě nepodepsala, kóje se NEOTEVŘE: `submit_code` vrátí `error: protocol_required`
(bez události `ACCESS_DENIED`, bez PIN lockoutu) a displej přes celý displej ukáže předávací protokol s příznakem `then_open` — po
podpisu pokračují kroky 3–12 samy (kóje se otevře bez dalšího zadávání). `protocol` chybí (`None` — starší cache nebo backend)
→ hradlo se NEuplatní (fail-open, log `protocol_state_unknown`); `required = false` → kroky 3–12 jako dosud. Servisní kódy
(<prefix>A–H, servisní heslo, `open_door` z Velína) protokol nikdy nespouští ani nevyžadují (`booking_id = None`). **Servisní otevření je vždy možné (2026-09-26):** mimo běžný stav zóny (porucha, dveře otevřené / kontakt nezapojený, běžící relace, offline kontakt či světlo) jde o NOUZOVÝ impulz zámku — jediná podmínka je online modul zámku; stav zóny se nemění, událost ACCESS_GRANTED nese `emergency: true`. Zákaznické kódy všechny pojistky kroků 4–5 zachovávají.

**Dveře se do 30 sekund neotevřou** (držený zámek bez paměti: do `max(door_open_timeout_s, lock_hold_min_s)`, výchozí 60 s)**:** zámek už nesmí být napájen; vypnout hudbu; po 30 sekundách vypnout bílé světlo; vrátit červenou signalizaci; ukončit relaci; stejný PIN může být podle rezervace znovu použit.

**Dveře se otevřou:** zapsat přesný čas; zámek musí být bez napětí; ponechat světlo; ponechat zelenou signalizaci; spustit maximální čas otevření.

**Dveře se zavřou:** vyžadovat stabilní NC stav alespoň 1 sekundu; IBFM se po zavření mechanicky znovu zajistí; zastavit hudbu po 10 sekundách; vypnout bílé světlo po 30 sekundách; rozsvítit červenou; zapsat SESSION_COMPLETED.

**Šatna (zóna `kind: accessories`) — vedený tok šatna → protokol → motorka (rozhodnutí 2026-09-25):** kód šatny dostane jen
rezervace, která má v šatně co vyzvednout (půjčená výbava řidiče, boty nebo výbava spolujezdce — rozhoduje DB `_booking_needs_locker`,
§10); čistě vlastní výbava = žádný kód šatny, šatna nejde otevřít. Po otevření šatny displej vede MODÁLNĚ (rozhodnutí 2026-09-28,
§13 bod 7; dřív nemodální pruh) — hláška přes celý displej, dokud se dveře šatny nezavřou: „Šatna: vezměte si výbavu a zavřete
dveře — protokol se zobrazí po zavření.“ Hláška se odvozuje ŽIVĚ ze stavu zóny (`DOOR_OPEN` + `booking_id`), ne z uložené fáze
(restart jednotky ji tedy nikdy nenechá viset). Přechod DOOR_OPEN → CLOSED_CONFIRMATION se `booking_id` (událost `DOOR_CLOSED`)
zároveň zakládá **zámek přejímky** (§13 bod 7b): kiosk přijímá jen kódy téže rezervace, dokud se neotevře její kóje motorky
(ostatní: „Nejprve musí být dokončena předchozí přejímka“; vyprší po `handover_lock_s` bez aktivity). Protokol nepodepsán → modální
overlay PROTOCOL přes celý displej (hlavička: jméno zkráceně, motorka, období; výbava řidič/spolujezdec s velikostmi — chipy z
číselníku, upravitelné, od 2026-10-05 na konci řady chip „✕ Neberu“ = položka z rezervace odebrána (`checked:false`, řádek přeškrtnutý); od 1.2.5 s přístupem do šatny všechny druhy výbavy — neobjednané = výbava navíc (`added`, edge doplní do rezervace s `gear_add`); bez objednané výbavy po zavření šatny je výběr aspoň jedné velikosti povinný; od 2026-10-02 ve 2 krocích: velikosti → výbava motorky (info) + podpis; podpis prstem; „Potvrdit a podepsat“ + pole „Kód motorky“ = identita podepisujícího, bez správného kódu
motorky téže rezervace nejde podepsat); podepsán dřív v appce → jen hláška „Teď zadejte kód motorky.“ (5 s). Overlay zmizí bez
dotyku po `handover_idle_s` (600 s = 10 min, 2026-09-29; dřív 120 s) nebo tlačítkem „Zpět“ (dismiss = jiný zákazník; od 2026-10-02
v kroku 2 vrací „Zpět“ nejdřív na krok 1 s velikostmi) — položka zůstává NEVYŘÍZENÁ a znovu se ukáže
JEN kódem motorky téže rezervace nebo dalším zavřením šatny téže rezervace; `then_open` platí výhradně dokud je overlay viditelný
(dismiss/idle/restart ho ruší — kóje se nikdy neotevře bez zákazníka u displeje). Zákazník s vlastní výbavou (bez šatny) dostane
protokol po zadání kódu motorky, PŘED otevřením (krok 2b). Nikdo nedostane motorku bez podepsaného protokolu; podpis se NIKDY
neztratí (trvalá fronta `protocol_queue`, odeslání i po výpadku LTE); po podpisu kdekoli (kiosk / Velín / starší appka) protokol zmizí
z displeje real-time (příkaz `protocol_signed`, pojistka `protocols[]` při syncu). Automatické vyplnění po 1 h je zrušeno.
Od 2026-10-10 appka protokol samoobsluhy k podpisu nenabízí (§13, rozhodnutí 2026-10-10); chipy velikostí jen v rozsahu samoobsluhy.

**Dveře zůstanou otevřené déle než 10 minut:** hudbu vypnout; bílé světlo lze ponechat; zelenou rozblikat; zobrazit chybu na displeji; odeslat vzdálené upozornění; opakovat upozornění například po 10, 20 a 30 minutách.

## 10. PIN a komunikace s rezervačním systémem

Minimální odpověď serveru:

```json
{"valid": true, "reservation_id": "uuid", "zone_id": 4, "valid_from": "2026-09-09T08:00:00+02:00", "valid_until": "2026-09-09T18:00:00+02:00", "customer_id": "uuid", "offline_allowed": true}
```

Raspberry musí mít lokální cache aktuálních rezervací, aby šlo dveře otevřít při výpadku LTE.

**Dva kódy a předávací protokol (2026-09-25):** rezervace má kód motorky (`kind: motorcycle`) a — jen má-li v šatně co
vyzvednout — kód šatny (`kind: accessories`; jinak řádek `branch_door_codes` s `withheld_reason = 'Vlastní výbava'` a kiosk
dostane `invalid_code`). Kód se nespotřebovává: platí opakovaně po celé okno `valid_from`–`valid_until` (= do půlnoci po posledním
dni) — **výjimka (2026-10-01):** rezervace se slevou za pozdní vyzvednutí se v den začátku vydává až od 12:00 (`release_at`,
§9 krok 2a, rozhodnutí níže). Zákaznická odpověď `kiosk_resolve_code` i položka `protocols[]` z `kiosk_sync_config` nesou JEDINÝ tvar objektu `protocol`
(DB `_kiosk_protocol`): `{booking_id, required (= nepodepsán), filled_at, needs_locker, gear_collected_at, prompted_at, is_child,
data: {customer_name (jméno + iniciála, nikdy prázdné), moto_model, moto_spz, start_date, end_date, mileage, gear: [{key: helmet|
jacket|pants|boots|gloves, who: rider|passenger, field: <sloupec bookings>, size}]}}`; číselník velikostí `gear_sizes {adult:
{helmet: […], jacket, pants, boots, gloves}, child: {…}}` z `accessory_types` (dětská motorka → `child`). Cache `protocols[]`
obsahuje jen rezervace s nepodepsaným protokolem, stavem reserved/active a `valid_from ≤ now + 1 den` (osobní údaje na zařízení
minimalizovat); do kv `remote_config` se `protocols`/`gear_sizes` neukládají. Podpis z displeje = PNG (≤ 150 kB) do edge funkce
`submit-handover-protocol` (`mode: kiosk`, auth `device_id` + `device_token`, rezervace musí mít vydaný kód motorky téže pobočky;
stav reserved/active/completed — podpis pořízený při výpadku dorazí i po nočním dokončení rezervace); 4xx MIMO 404/408/429 = trvalé
odmítnutí (položka `failed`, Velín vidí `PROTOCOL_UPLOAD_FAILED`; kóje se po podpisu přesto otevře — fail-open; náprava = oprava
na serveru + Velín „Znovu synchronizovat“), 404 (edge nenasazená)/408/429/5xx/síť = opakovat bez limitu pokusů; `already_filled`
= úspěch (podepsáno mezitím jinde).

**Stav tachometru při vrácení (2026-09-29, CONTRACT §30):** kód MOTORKY při vracení (jednotka to pozná sama: motorka je po
převzetí u zákazníka ≥ 60 min, `timings.odometer_grace_min`) kóji neotevře, dokud zákazník na displeji nezadá stav tachometru
(číselník; placeholder = poslední známý stav). Hodnota musí ležet v [poslední známý stav, start_km + 1000 km × dny pronájmu]
(motorky na motohodiny: 24 mth/den, celá čísla); mimo rozsah displej žádá opravu a kóje zůstává zavřená (bez lockoutu).
Platný stav se nejdřív trvale uloží (`odometer_queue`), pak se kóje otevře; na server jde RPC `kiosk_submit_odometer`
(idempotentní dle `reading_id`, opakuje se bez limitu). Online odpověď `kiosk_resolve_code` i offline `codes[].odo` nesou blok
`odo {unit, per_day, hint, min, max, start_km, start_at, days, last_open_at, last_open_phase, delivered, delivered_at}`. Při
převzetí se km nikdy nezadávají — do protokolu je dá jednotka (`data.mileage`, případně vyšší NEodeslané čtení vrácení téže
motorky z vlastní fronty).

PIN neukládat v čistém textu. Protože šest číslic lze snadno projet hrubou silou, nestačí obyčejný hash. Použít například `HMAC-SHA256(secret_key, terminal_id + PIN)`.

```yaml
maximum_failed_attempts: 5
attempt_window_minutes: 5
lockout_minutes: 15
store_plain_pin: false
```

## 11. Softwarové části Raspberry

| Služba | Funkce |
|---|---|
| motogo-ui.service | Dotykové zákaznické rozhraní |
| motogo-controller.service | Stavový automat všech zón (kóje, šatna) + venek |
| motogo-modbus.service | WAV645/WAV617 komunikace |
| motogo-lighting.service | Shelly HTTP řízení |
| motogo-audio.service | Hudba a audio selektor |
| motogo-sync.service | Server, rezervace a odesílání událostí |
| motogo-health.service | Watchdog, teploty, disk, LTE a dostupnost modulů |

**Skutečná implementace (`raspberry/motogo-box`, viz CONTRACT.md §0):** tři systemd jednotky —
`motogo-ui.service` (Chromium kiosk), `motogo-controller.service` (v JEDNOM procesu asyncio: Modbus,
Shelly, audio, stavové automaty zón, Supabase sync + příkazy, lokální web/WS pro UI, systemd watchdog)
a `motogo-health.service` (LTE watchdog, teploty, disk). Sloučení modbus/lighting/audio/sync do
controlleru je záměrné zjednodušení (sdílený stav zón a relé bez IPC); jeho důsledek: pád nebo
watchdog-restart controlleru projde §12 startem (all-off, zóny zavřené → SECURED) pro všechny zóny
najednou. Rozdělení na samostatné služby zůstává otevřené rozhodnutí (viz níže).

Doporučené technologie: Raspberry Pi OS 64-bit; Python; asyncio; pymodbus plus raw PDU pro hardware impulz; httpx pro Shelly; SQLite pro lokální frontu událostí; NetworkManager/ModemManager; mpv nebo GStreamer pro audio; systemd watchdog; read-only nebo overlay root filesystem, pokud to aplikace dovolí.

## 12. Povinné bezpečné chování

Po každém startu Raspberry: 1. WAV645 – vypnout všechna relé; 2. WAV617-A/B – vypnout všechna relé; 3. Shelly – vypnout všechny výstupy; 4. vypnout audio; 5. načíst dveřní kontakty; 6. zavřeným a funkčním zónám rozsvítit červenou; 7. otevřené zóny označit jako chybu; 8. teprve potom povolit zadávání PINů.

Další pravidla: nikdy nedržet zámek trvale pod napětím; nikdy neaktivovat více zámků současně; nikdy neaktivovat více audio selektorů současně; po ztrátě Modbus komunikace všechny zámky považovat za vypnuté a přístup zakázat; při restartu programu vždy provést hardwarový all relays off; příkaz na relé vždy následně ověřit čtením jeho stavu; hlavní relé zámků zapojit přes NO kontakt; při výpadku systému zůstávají dveře uzamčené; nepoužívat GPIO Raspberry pro výkonové nebo bezpečnostní funkce.

## 13. Parametry, které se musí fyzicky zjistit před konečným zapojením

1. Odběr jednoho IBFM 9500 při 12 V DC.
2. Skutečná polarita napájecího konektoru EDATEC.
3. Rozsah napájení uvedený na štítku konkrétního TSW202.
4. Skutečný příkon jednoho metru bílého a RGBW pásku.
5. Logická polarita vstupů WAV617 při připojeném NC kontaktu.
6. Zda jsou dveřní protiplechy mechanicky nastavené na paměťový režim a nemají zapnutou trvalou aretaci.
7. Zda má být povoleno současné otevření více kójí. Současný audio systém podporuje bezpečně jen jednu aktivní audiozónu (režim `selector`; režim `multi` s vlastním výstupem na místnost viz §8 a rozhodnutí 2026-09-10).

### Rozhodnutí uživatele (2026-09-09)

- **13.7 — ANO, současné otevření více kójí je povoleno.** Každá zóna má vlastní nezávislou relaci
  (stavový automat), takže několik zákazníků může mít otevřené své kóje zároveň. Zůstávají tvrdá
  pravidla §12: zámkové pulzy se nikdy nepřekrývají (globální zámek pulzu — další zámek dostane
  impulz až po doběhnutí předchozího 800ms pulzu) a hudba hraje vždy jen v JEDNÉ kóji: reproduktor
  přebírá nejnovější povolený přístup; po skončení této relace se hudba vypne (do dřívější kóje se
  nevrací). Světla a signalizace jsou plně nezávislé per zóna.

### Rozhodnutí uživatele (2026-09-10) — hudba: 9 nezávislých kanálů

- **§8 / §13.7 — hudba v každé místnosti zvlášť (režim `multi`).** Zadání uživatele: „samoobslužná pobočka bude mít
  7 kójí s motorkami, šatnu a jeden venek = celkem 9 zvukových kanálů místností řízených skrze stereo zesilovače; každý
  se spouští individuálně po zadání kódu: kóje 1–7 po zadání kódu kóje, šatna po zadání kódu šatny, venek VŽDY po zadání
  jakéhokoliv kódu. Hudba musí jít snadno nahrát v jakémkoliv formátu skrze Velín jen přetažením z PC a přiřadit ji
  kóji.“ Implementace: HW mapa `audio.mode: multi` + `audio.outputs` (9 pojmenovaných ALSA výstupů) + kanál
  `audio.channels.outdoor` (trigger `any`), dveře `hw.audio.out`; skladby ve Velíně (blok „Hudba pobočky“, tabulka
  `branch_music_tracks`, bucket `branch-music`, `kiosk_sync_config.music`), jednotka je stahuje sama do
  `/var/lib/motogo/music/tracks`. **V režimu `multi` toto rozhodnutí NAHRAZUJE pravidlo z 13.7 „hudba hraje vždy jen
  v JEDNÉ kóji“** — hraje ve všech otevřených kójích zároveň, každá svůj program, venek při jakémkoli kódu (doběh
  `music_after_close_s` po poslední relaci). Režim `selector` (jeden mono zesilovač + relé, výchozí pro stávající
  zapojení) pravidlo jedné kóje zachovává (jen s playlistem dané kóje) a venek v něm nefunguje.

### Doplněné body z revize (2026-09-10) — implementované chování a otevřená rozhodnutí

- **Paměťový zámek IBFM 9500 po timeoutu (§9 „Dveře se do 30 s neotevřou“):** zámek zůstává po impulzu
  mechanicky odjištěný až do prvního otevření. Program proto po OPEN_TIMEOUT drží příznak
  `latch_released` a pozdní otevření dveří bere jako pokračování téže relace (světlo, zelená, hudba,
  událost `DOOR_OPENED` s `late_open=true`, úroveň warn) — NE jako `FORCED_OPEN`. Násilné otevření se
  hlásí jen u zóny, která žádný impulz nedostala.
- **Výpadek modulu během relace (§12):** offline modul kontaktu = okamžitá porucha `io_offline`
  (stav dveří nelze zjistit). Offline modul zámku/světla/Shelly během otevřené kóje = relace pokračuje
  (`degraded`, zákazník není zamčen uvnitř bez světla kvůli sítí), nový přístup je zamítnut; porucha
  se vyhlásí po skončení relace.
- **Rozhodnuto 2026-09-11 — signalizace při otevřených dveřích: trvale (program beze změny).** Zelená svítí
  trvale od zadání kódu až do zavření dveří a pulzuje až při překročení maximální doby (overtime); §7 tabulka upravena.
- **Rozhodnuto 2026-09-27 — vzdálené upozornění na FORCED_OPEN: ANO, ve Velíně v reálném čase.** FORCED_OPEN jde přes
  `kiosk_log_open` do `branch_door_events`; DB trigger `trg_kiosk_alert_from_door_event` z něj založí `kiosk_alerts` (realtime)
  → Velín: červený blok na hlavní stránce, badge u „Pobočky“, zvonek, 🚨 v řádku pobočky, banner v tabu Samoobsluha; poplach
  zmizí až ručním „Potvrdit“ (zavření dveří se jen dopíše). Overtime zůstává jen v `kiosk_logs`; push/e-mail/SMS zatím ne.
- **K rozhodnutí — jedna služba místo sedmi (§11):** controller sdružuje modbus/lighting/audio/sync
  (viz poznámka pod tabulkou §11). Chce-li uživatel izolaci (pád audio/sync vrstvy bez restartu
  stavových automatů), je třeba rozdělit aspoň sync/web a audio do samostatných unit s IPC.

### Rozhodnutí uživatele (2026-09-11)

- **Kód na displeji je viditelný** — zadávané znaky se zobrazují (žádné maskování tečkami; platí pro kód rezervace, servisní
  heslo i diagnostický kód). `security.mask_pin_on_screen` a `security.pin_length` odstraněny z konfigurace (délku kódů určuje
  Velín / `kiosk_resolve_code`); starší mapy s těmito klíči jednotka ignoruje.
- **Zelená signalizace svítí trvale** od zadání kódu až do zavření dveří (pulzuje jen při překročení maximální doby, §7/§9).
- **Vzdálené upozornění obsluze:** FORCED_OPEN od 2026-09-27 v reálném čase ve Velíně (`kiosk_alerts`, viz výše); overtime jen `kiosk_logs`.
- **8 jazyků displeje je finální** (CS/EN/DE/ES/FR/NL/PL/UK, bez slovenštiny).
- **Zóna 9 = venek** — venkovní prostor před displejem + venkovní osvětlení. Není to dveře (bez zámku, kontaktu, signalizace,
  rezervací a dlaždice na displeji): nová sekce HW mapy `outdoor {zone: 9, light: {dev: wav617b, coil: 0}, audio: {out: out9},
  light_after_close_s}` (Velín → hardware → blok „Venek“). Světlo svítí od prvního zadaného kódu do doběhu po poslední relaci,
  hudba venku hraje při jakémkoli kódu (jen režim `multi`; starší `audio.channels.outdoor` z rozhodnutí 2026-09-10 = alias).
  Šablona Brno = 8 zón (7 kójí + šatna) + venek; WAV645 R9/R11, WAV617-B DI1 a Shelly 4 light 1–2 jsou rezerva (§5).
- **PIN SIM je u všech poboček vždy 1234** (výchozí hodnota `install.sh`, `MOTOGO_SIM_PIN`).
- **Limit Storage 200 MB na soubor hudby potvrzen.**
- **Secrety zálohy (GitHub Actions) doplní uživatel sám.**
- **Jedna služba místo sedmi (§11)** zůstává otevřené — uživatel si vyžádal seznam služeb.

### Rozhodnutí uživatele (2026-09-25) — vedený tok šatna → protokol → motorka

1. **Kód šatny** dostane každý, kdo má v šatně co vyzvednout (půjčená výbava řidiče NEBO boty NEBO výbava spolujezdce). Čistě
   „mám svoje“ bez doplňků = žádný kód šatny, šatna mu nejde otevřít. Pojmenování všude „šatna / kód šatny“ (místo „příslušenství /
   kód k příslušenství“).
2. **Zákazník s vlastní výbavou** (bez šatny): protokol se ukáže po zadání kódu motorky, PŘED otevřením; po podpisu se kóje otevře.
   Nikdo nedostane motorku bez podepsaného protokolu.
3. **Podpis na kiosku = kresba prstem** (PNG), jako v appce a Velíně; potvrzení je vázané na kód motorky téže rezervace (identita
   podepisujícího — protokol na displeji nemůže podepsat cizí zákazník).
4. **Automatické vyplnění protokolu po 1 h** (cron `autofill-handover-protocols`, edge `mode=auto`) se RUŠÍ.
5. **(2026-09-28) Výbava motorky v protokolu na displeji:** každý protokol obsahuje skupinu „Výbava motorky“ — klíč k držáku
   mobilu, kotoučový zámek, záznam o nehodě, lékárnička, 2× reflexní vesta — s poznámkou, že leží v motorce (v kufru nebo
   v tankvaku). **Od 2026-10-02 jen informativně (bez zaškrtávání) a protokol je ve 2 krocích:** 1) velikosti zapůjčené výbavy,
   2) výbava motorky + podpis prstem + kód motorky (bez zapůjčené výbavy rovnou krok 2). Zobrazuje se i u zákazníka s vlastní výbavou (šatna → protokol → motorka
   i kód motorky → protokol). Do dokumentu jde sekce „Výbava motorky“ (`form.moto_equipment[]`, edge `submit-handover-protocol`).
6. **(2026-09-28) „Vydáno“ až po kódu A podpisu:** appka i Velín ukazují „Vydáno“ na pobočce (samoobslužná i obslužná) jen
   s podepsaným protokolem (čas = pozdější z převzetí a podpisu); Velín na samoobsluze odbaví odjezd až po podpisu zákazníkem.
   DB strana — rezervace se na samoobsluze neaktivuje platbou v den začátku ani cronem, jen otevřením kóje motorky kódem po
   podepsaném protokolu (strážce `trg_gate_obsluzna_activation` rozšířen i na samoobsluhu mimo svoz/SOS) — je SQL
   `20260928b_selfservice_activation_gate.sql`: NAVRŽENO, čeká na aplikaci a ověření (do té doby DB aktivuje jako dřív).
7. **(2026-09-28) Hláška šatny modálně + zámek přejímky:** (a) po otevření šatny kódem zákazníka je hláška „Šatna: vezměte si
   výbavu a zavřete dveře — předávací protokol se zobrazí po zavření dveří“ MODÁLNÍ přes celý displej (světlá karta jako protokol,
   nejde zavřít dotykem ani klávesou, jazyk jde přepnout lištou v kartě) a zmizí až se zavřením dveří šatny (stav zóny
   DOOR_OPEN → CLOSED_CONFIRMATION); servisní otevření šatny hlášku nemá. (b) Po zavření šatny přijímá kiosk JEN kódy téže
   rezervace (kód motorky, případně znovu kód šatny), dokud se neotevře její kóje motorky: zákazník, který právě zavřel šatnu,
   podepíše protokol a zadá kód své motorky; platný kód KOHOKOLI jiného kiosk odmítne s hláškou „Nejprve musí být dokončena
   předchozí přejímka — zákazník, který právě zavřel šatnu, zadá kód své motorky. Pak přijdete na řadu.“ (bez lockoutu; nad
   polem kódu svítí pruh 🔒 „Probíhá přejímka…“). Cíl: nikdo se nehromadí v šatně, každý podepíše a jde jeden po druhém. Zámek
   nesmí kiosk zaseknout — bez aktivity zákazníka (kód, dotyk/podpis protokolu) vyprší po `handover_lock_s` (600 s, 2026-09-29; dřív 300 s); servisní
   hesla, pevné servisní kódy a diagnostika procházejí vždy; servisní „Vše vypnout“ zámek uvolní (CONTRACT §28 pravidlo 11).
8. **(2026-09-28) Samoobsluha bez přistavení a odvozu:** motorky ze samoobslužné pobočky nejde rezervovat s přistavením na
   adresu ani s odvozem z adresy (appka, web, úprava rezervace); volby jsou vidět zabalené s vysvětlením, rezervace, které
   přistavení už mají, si ho ponechají. V budoucnu se zapne ve Velíně (Texty webu → Feature flags → `self_service_delivery`;
   řádek flagu + DB trigger = SQL `20260928c_self_service_delivery_flag.sql`, NAVRŽENO). Na kiosk to nemá vliv.

Zásady: kiosk vede zákazníka krok za krokem, špatné pořadí nepustí (§9 krok 2b, odstavec „Šatna“; od 2026-09-29 kód motorky
rezervace s výbavou v šatně nejdřív vyzve „Nejdřív zadejte kód šatny“ — měkce: druhé zadání do 10 min projde, `handover_locker.py`); protokol po podpisu zmizí
z kiosku i appky real-time, podepsané PDF v Dokumentech zůstává; aktivace rezervace (reserved → active) zůstává při otevření kóje
motorky (`ACCESS_GRANTED` kind motorcycle), ne při podpisu; PDF česky, kiosk/appka vícejazyčně (8 jazyků; od 1.2.12 PDF u jiného jazyka
dvojjazyčně se závazným českým zněním — `lang` obrazovky / jazyk rezervace, CONTRACT §28); offline filosofie
zůstává fail-open (jednotka otevírá i bez LTE, `protocol` bez dat = bez hradla), ale podpis se NIKDY neztratí (trvalá fronta,
§10). Známé okno nasazení: starší software jednotky po nasazení DB/edge NEhradluje (motorka bez protokolu) až do hromadné
aktualizace z Velína (§25 CONTRACT) — SQL/edge jsou pro něj aditivní.

### Rozhodnutí majitele (2026-10-22) — výpůjčka výbavy bez motorky na kiosku (1.3.0)

1. Výpůjčka jen výbavy (rezervace `booking_kind='gear'`, bez motorky) dostane na samoobslužné pobočce jen kód brány a kód šatny
   — nikdy kód motorky. Šatna je celé převzetí i vrácení; hudba ani relace šatny „nečekají na kód motorky“.
2. **Převzetí:** po zavření šatny protokol jen s výbavou (velikosti z ceníku výpůjčky v mezích samoobsluhy, „✕ Neberu“ smí, aspoň
   jedna položka zůstane) a podpis prstem; identita = **kód šatny** téže rezervace; kóje se neotvírá, zámek přejímky končí podpisem.
3. **Vrácení (varianta B):** zavření šatny u podepsané výpůjčky, jejíž výbava už byla vyzvednutá před touto návštěvou (šatna už
   zavřena na jednotce / server `gear_collected_at`) → displej se zeptá „Vracíš všechnu výbavu?“ — **Ano** = rezervace se hned
   dokončí (server; čas vrácení = potvrzení) a kód šatny doběhne 15 min po zavření šatny (offline totéž hlídá jednotka),
   **Ne** / bez odpovědi (60 s) = nic. Bez zámku přejímky. Bez důkazu dřívějšího vyzvednutí (podpis ve Velíně před převzetím,
   offline bez záznamu) je zavření převzetí — jen toast, nikdy dotaz.
Detail CONTRACT §33 (událost `GEAR_RETURN_CONFIRMED`, offline hradlo `return_gate`, `/api/gear/return`, UI `handover-gear.js`).

### Rozhodnutí majitele (2026-10-10) — protokol převzetí jen na displeji + velikosti výbavy (1.2.11)

1. **Protokol převzetí na samoobsluze se podepisuje JEN na displeji pobočky** — platí to, co zákazník podepíše na kiosku. Appka
   ho k vyplnění nenabízí (banner, vynucená výzva i obrazovka protokolu zrušeny) a podepsaný ukáže až dle reality (PDF
   v Dokumentech rezervace); push po zavření šatny vyzývá k podpisu na displeji pobočky. Hláška `protocol_required` na kiosku
   (8 jazyků) bez „nebo v aplikaci“. Edge `submit-handover-protocol` dál přijímá `mode: customer` (starší buildy appky v telefonech)
   a takový podpis kiosk převezme příkazem `protocol_signed` jako dosud (CONTRACT §28 beze změny).
2. **Velikosti výbavy na samoobsluze:** helma S–3XL, bunda, kalhoty a rukavice nejvýš 4XL (větší velikosti nabízí Mezná);
   boty, kukla a dětská motorka beze změny. Kiosk nabízí jen velikosti v rozsahu (`gear_limits.py`, pořadí XXS < XS < S < … <
   2XL = XXL < 3XL < 4XL < 5XL < 6XL), chybějící řádek číselníku (živě `jacket`) doplní záložní řadou S–4XL; rezervovaná velikost
   mimo rozsah se na displeji předvybere jako nejbližší povolená (5XL/6XL → 4XL, helma XS → S, nikdy prázdná) a podpisem se tak
   zapíše do rezervace. Edge velikost mimo rozsah do rezervace nezapíše; totéž pravidlo uplatňuje web, appka i úprava rezervace.

### Rozhodnutí majitele (2026-10-06) — dokončení vrácení na kiosku + krátkodobý kód

1. **Jen poslední den (D1):** vrácení na kiosku (kód motorky → km → kóje → motorka uvnitř → dveře zavřeny) v POSLEDNÍ den
   pronájmu (Praha) nebo později rezervaci dokončí automaticky (server). Dřívější vrácení = zaparkování, kódy platí dál; zůstane-li
   motorka v kóji do konce termínu, dokončí se o půlnoci s časem toho zavření.
2. **Kódy dobíhají 15 min (D2):** kód motorky 15 min po finálním zavření kóje; kód šatny 15 min po zavření šatny při vrácení,
   výbava vrácená PŘED motorkou (šatna ≤ 90 min před kójí) → 15 min po zavření kóje; šatnu po vrácení nezavřel → běžná platnost.
   Zavření šatny se počítá jen PO posledním vyjetí motorky (zavření při převzetí výbavy není její vrácení — server i jednotka).
3. **Reálný čas (D3):** `returned_at` = čas finálního zavření dveří kóje podle hodin jednotky; znovuotevření v okně ho posune.
4. **Krátkodobý kód (D4):** Velín → detail rezervace → „Vydat krátkodobý kód“ (dveře, 15/30/60/120 min, poznámka), 6 číslic,
   online i offline, bez km / protokolu / hradel, rezervaci nemění, lze zrušit; obsluha ho nadiktuje do telefonu.

Jednotka 1.2.8: `ts` (čas na jednotce, ms) u každé události `branch_door_events`, `session_id` a fáze grantu na všech událostech
relace; offline hradlo `return_gate.py` (online rozhoduje server); krátkodobý kód otevře jen své dveře. Detail CONTRACT §15, §32.

### Rozhodnutí majitele (2026-10-01) — výdej až od 12:00 při slevě za pozdní vyzvednutí (kiosk)

1. Na samoobslužné pobočce si zákazník (web, appka, AI) znovu volí **čas vyzvednutí**; čas vrácení se nevolí (smlouva do 24:00).
   Vyzvednutí od 12:00 u výpůjčky na 2 a více dní = sleva 50 % na 1. den (stejné pravidlo jako na obsluhované pobočce).
2. Rezervaci **se slevou** (`late_pickup_discount_amount > 0`, převzetí na pobočce, ještě nevyzvednutou) kiosk vydá —
   **šatnu i motorku** — až od **12:00 Europe/Prague v den začátku** (`release_at`, server `_kiosk_release_at`).
3. Kód zadaný dřív: srozumitelná hláška „Vyzvednutí až od 12:00“ (kdy, za kolik minut) a výzva změnit v aplikaci MotoGo24 nebo na
   motogo24.cz/upravit-rezervaci čas vyzvednutí na dřívější — sleva zanikne, rozdíl doplatí a kód platí hned (server přepočte
   `release_at`, trigger `trg_booking_kiosk_release_sync` vyžádá resync jednotky). Hláška se do lockoutu nepočítá.
4. Rezervace bez slevy (vyzvednutí před 12:00, výpůjčka na 1 den, starší rezervace s časem `00:01`) se vydávají od půlnoci jako dosud.
5. Offline: hradlo z `codes[].release_at` sync cache podle hodin jednotky; stará cache bez klíče = bez hradla. Podpis protokolu na
   displeji s kódem motorky před `release_at` kóji nevydá (`pickup_too_early`, podpis se neuloží); appka protokol před 12:00
   podepsat nedovolí (`get_handover_protocol_state.can_fill`). Detail CONTRACT §31.

### Rozhodnutí majitele (2026-09-29) — stav tachometru při vrácení (kiosk)

1. **Převzetí:** km do předávacího protokolu vyplní kiosk sám (nikdy se neptá) = stav, který zadal předchozí zákazník při
   vrácení; zákazník km nezadává ani v appce (tam je vidí jen pro čtení).
2. **Vrácení na samoobsluze:** po zadání kódu MOTORKY displej vyžaduje stav tachometru (číselník); bez platné hodnoty se dveře
   kóje NEotevřou. Ptá se jen při vrácení — nikdy při převzetí, nikdy v appce.
3. **Nápověda / placeholder** v poli = poslední známý stav tachometru (`odo.hint`).
4. **Věrohodnost na kiosku:** hodnota v [poslední známý stav, start_km + 1000 km/den × dny pronájmu] (motohodiny: 24/den);
   mimo → displej požádá o opravu, kóje zůstává zavřená.
5. **Velín:** přesun motorky mezi obslužnou a samoobslužnou pobočkou vyžaduje aktuální stav tachometru (mimo tento modul).

Výchozí volby (bez jiného zadání): grace 60 min (`timings.odometer_grace_min`, nastavitelné z Velína) — opakovaný kód motorky
do 60 min od převzetí / vrácení km nechce (zapomenutá věc); striktní rozsah (žádné „přijmout po N pokusech“); motorka bez
známých km = bez mezí; celá čísla; bez důkazu o převzetí (převzato před aktualizací a server nic neví, reinstalace) se kóje
otevře bez km (fail-open jako dosud). Vícedenní pronájem s parkováním v kóji: km při KAŽDÉM zaparkování, nikdy při vyjetí; server
bere nejnovější přijatý stav. Při vrácení se neuplatní hradla převzetí („nejdřív šatna“, protokol) a zavření šatny po vrácení
nezamyká kiosk (vrácení výbavy není přejímka). Známá rizika: vrácení do 60 min od převzetí se nezeptá; SOS výměna vyzvednutá
z kóje (ne přistavená) by se brala jako vrácení; zákazník s reálným stavem mimo rozsah → podpora, Velín „Korekce nájezdu“ + „Otevřít
dveře“, nebo pevné servisní kódy.
