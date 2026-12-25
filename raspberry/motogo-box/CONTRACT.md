# MotoGo Box (Raspberry Pi 5) — kontrakt modulů

Tento dokument je závazné rozhraní mezi moduly programu `motogo_box`. Každý modul
se implementuje PŘESNĚ podle signatur níže (názvy, parametry, návratové typy),
aby šly moduly psát nezávisle a integrovat bez úprav. Sdílené typy jsou v
`motogo_box/models.py`, konfigurace v `motogo_box/config.py` (oba už existují —
mění se JEN aditivně a JEN se změnou tohoto kontraktu; jediné takové rozšíření: 2026-09-25 vedený tok
šatna → protokol → motorka — `EventKind.PROTOCOL_*`, `ResolveResult.protocol`, `TimingsCfg.handover_idle_s`, §28;
2026-09-28 zámek přejímky — `TimingsCfg.handover_lock_s`, §28; 2026-09-29 stav tachometru při vrácení — `EventKind.ODOMETER_*`,
`ResolveResult.odo`, `TimingsCfg.odometer_grace_min` / `odometer_idle_s`, §30; 2026-10-01 výdej až od 12:00 — `ResolveResult.release_at`,
§31; 2026-10-06 dokončení vrácení + krátkodobý kód — `ResolveResult.return_final_from` / `temp` / `temp_code_id`, `Event.ts` s ms,
`TimingsCfg.return_code_grace_min`, §32).

Zdroj požadavků: uživatelská specifikace „Implementační specifikace řídicího
systému – 9zónový MotoGo box" (§1–§13) + existující kiosk backend Supabase
(tabulky `branch_kiosk_config`, `kiosk_devices`, `branch_doors`,
`branch_service_codes`, `kiosk_commands`, `branch_door_events`, `kiosk_logs`,
RPC `kiosk_*`). Logika/flow zůstává z tabletového kiosku
(`Motogo-app-main/motogo-locker-kiosk`), mění se jen hardwarová vrstva.

Konvence: Python 3.11, `asyncio`, typové anotace, docstringy česky, identifikátory
anglicky. Žádný modul nesmí přesáhnout ~350 řádků (rozděl do více souborů).
Závislosti: `httpx`, `aiohttp`, `pyyaml`, `websockets` (viz `requirements.txt`).
Logování přes `logging.getLogger("motogo.<modul>")`.

---

## 0. Přehled procesů

| systemd unit | proces | obsah |
|---|---|---|
| `motogo-controller.service` | `python -m motogo_box controller` | Modbus I/O, Shelly signalizace, audio, stavové automaty zón, Supabase sync, lokální HTTP/WS server pro UI, vzdálené příkazy, status report, systemd watchdog |
| `motogo-health.service` | `python -m motogo_box health` | LTE watchdog (ModemManager/NetworkManager), USB reset modemu, reboot policy, teploty/disk/throttling → `POST http://127.0.0.1:8080/api/health` |
| `motogo-ui.service` | `scripts/kiosk-ui.sh` (= `cage -- chromium --kiosk http://127.0.0.1:8080/`, po `ExecStartPre=chvt 7`) | Dotykové UI na EDATEC (responzivní 100vw×100vh, §16) |

`python -m motogo_box simulate` spustí lokální simulátor hardwaru (vývoj/testy).

---

## 1. `models.py` (HOTOVO — jen používat; rozšíření jen dle §28)

Enumy `ZoneState`, `Signal`, `EventKind`; dataclassy `HwRef`, `ZoneHw`, `Zone`,
`ZoneStatus`, `ResolveResult`, `Event`, `ServiceDoor`. Viz soubor.
**Doplněno 2026-09-25 (§28):** `EventKind.PROTOCOL_SHOWN` (→ `kiosk_log_open`, v `LOG_OPEN_KINDS`; `code_kind` =
`motorcycle`|`accessories` dle kódu, který protokol vyvolal, + `booking_id`), `EventKind.PROTOCOL_SIGNED`,
`EventKind.PROTOCOL_UPLOAD_FAILED` (→ `kiosk_log_event`, source `protocol`, level error); `ResolveResult.protocol: dict | None`
= objekt `protocol` z RPC beze změny tvaru (§22; klíč chybí → `None`). Žádný nový `ZoneState` — protokol není stav zóny.
**Doplněno 2026-09-29 (§30):** `EventKind.ODOMETER_RECORDED` (info), `ODOMETER_REJECTED` (warn), `ODOMETER_UPLOAD_FAILED` (error),
`ODOMETER_DISPUTED` (warn) — vše `kiosk_log_event`, source `odometer`; `ResolveResult.odo: dict | None` = blok `odo` z RPC /
`codes[].odo` ze sync (jen kód motorky; klíč chybí → `None`).
**Doplněno 2026-10-05 (1.2.5):** `Zone.display_name` u kóje motorky (kind ≠ accessories, `box_number` známé) = VŽDY „Kóje N“ — popis dveří z Velína (`branch_doors.label`, dřív zakládaný jako „Kóje N — <model>“) se ignoruje, protože motorky se mezi kójemi přesouvají a popis pak ukazoval jinou motorku (hlášení majitele, Velké Němčice); vlastní popis platí jen u šatny. Totéž UI `MG.i18n.zoneName` (§16) a Velín `doorLabel`/`zoneName`; DB migrace `20261005b` popisy s modelem vynulovala. Snapshot `handover.active` nese i `is_child` (§14).
**Doplněno 2026-10-01 (§31):** `ResolveResult.release_at: str | None` = ISO `release_at` z `kiosk_resolve_code` (u `ok` i u chyby
`pickup_too_early`; `from_rpc`: chybí / null → `None`) / `codes[].release_at` ze sync cache (LocalResolver, `isoformat()`).
Žádný nový `EventKind` — odmítnutí jde jako `ACCESS_DENIED` (reason `pickup_too_early`).
**Doplněno 2026-10-05 (1.2.7):** `CODE_NO_GEAR = "code_no_gear"`; `ResolveResult.from_rpc` u `{error:'invalid_code', reason:
'revoked' (nebo bez `reason`), no_gear: true}` (jen přesně `true`) → `error = CODE_NO_GEAR`, jinak beze změny `RPC_REASON_ERRORS`
(§12, §16, §22).
**Doplněno 2026-10-06 (1.2.8, §32):** `now_iso_ms()`; `Event.ts` = `now_iso_ms()` (ISO UTC s ms — jde do `detail.ts`, §15);
`ResolveResult.return_final_from: str | None` (RPC / `codes[].return_final_from`; chybí → `None` = bez hradla vrácení),
`temp: bool` (RPC / řádek cache `temp is True`), `temp_code_id: str | None` (jen RPC); `TEMP_KINDS = ("motorcycle",
"accessories")`; `__post_init__`: `temp` → `booking_id`/`protocol`/`odo`/`release_at`/`return_final_from` = `None`, `ok` s druhem
mimo `TEMP_KINDS` → `ok=False, error='invalid_code', kind=''` (krátkodobý kód nikdy není servis).

## 2. `config.py` (HOTOVO — jen používat)

- `load_local(path: str | None = None) -> LocalConfig` — `/etc/motogo/config.yaml`
  (nebo env `MOTOGO_CONFIG`); env override `MOTOGO_DEVICE_ID`, `MOTOGO_DEVICE_TOKEN`.
- `load_hardware_file(path) -> dict` — výchozí HW mapa (`config/brno-9zone.yaml`).
- `merge_hardware(local: dict, remote: dict | None) -> dict` — remote (Velín
  `branch_kiosk_config.hardware`) přepisuje lokální po top-level klíčích (`devices` neprázdné z Velína
  nahrazují lokální seznam CELÝ — 2026-09-26; dřív se slučovaly a Shelly/wav617b ze šablony se přilepily všude)
  (`devices`, `timings`, `polling`, `contacts`, `security`, `audio`, `signal`, `outdoor` — venek, §26);
  klíč `zones` remote NIKDY nenese (zóny = `branch_doors.hw`). Výjimka `outdoor`: NEPRÁZDNÁ mapa z Velína
  rozhoduje i o nepřítomnosti venku (klíč chybí → venek z lokální šablony se NEpoužije — „Vymazat venek“ ve
  Velíně nesmí nechat světlo z `hardware.yaml`). `build_hardware` (controller_hw) jde ještě dál: venek z lokální
  šablony platí JEN při čistě lokální mapě — jakmile zóny přijdou z Velína (`doors[].hw`) a remote `hardware`
  sekci `outdoor` nenese (i `{}`), lokální `outdoor` se zahodí (šablona = zóny + venek jako celek).
- `HardwareConfig.from_dict(d: dict, doors: list[dict] | None = None) -> HardwareConfig`
  — zóny se berou z `doors` (řádky `branch_doors` s neprázdným `hw`); pokud žádné,
  z lokálního `d["zones"]` (door_id=None, box_number=zone). `outdoor` → `OutdoorCfg.from_dict(d["outdoor"])` +
  `apply_outdoor(audio, outdoor)` (alias venku ⇄ `audio.channels.outdoor`, §26); `hw.raw` = původní dict.
- `validate_hardware(hw: HardwareConfig) -> list[str]` — seznam problémů (prázdný = OK). Položky s prefixem
  **`Upozornění:`** (`WARNING_PREFIX`) NEblokují — controller mapu uplatní a jen je zaloguje; `blocking_problems(problems)`
  je odfiltruje (jen zbytek brání přestavbě v `resync`).
- **Audio (2026-09-10, `AudioCfg` + `config_audio.py`):** `audio {volume, fade_in_ms, fade_out_ms, selector_settle_ms,
  selector_on_ms, device, shuffle}` + **`mode`** (`selector` výchozí | `multi`), **`outputs`** (jen multi:
  `{out1: {device: "alsa/plughw:CARD=Box1"}, …}` — název → ALSA zařízení dle `aplay -L`), **`channels`** (jen multi: kanály
  bez dveří `{outdoor: {out: out9, trigger: any, dev?, coil?}}`). Metody: `engine_mode` (normalizace; neznámé → `selector`),
  `output_devices() -> {název: device|None}`, `channel_map() -> {název: {out, trigger, relay: HwRef|None}}`.
  `ZoneHw.audio_out: str | None` = `hw.audio.out` (multi: výstup zóny); `hw.audio.{dev,coil}` zůstává = relé selektoru
  (selector) / volitelné „enable“ relé zesilovače (multi); `to_dict` zapíše `audio: {dev, coil, out}`.
  `validate_audio(hw, CHANNEL_LIMITS)` (volá `validate_hardware`): **blokující** — multi bez `outputs`; výstup zóny/kanálu
  není v `outputs` nebo ho sdílí dvě zóny / zóna + kanál; kanál bez `out`; relé kanálu není Waveshare, je mimo rozsah
  modulu nebo koliduje s cívkou zóny (lock/light/audio) či jiného kanálu (§12). **Upozornění** — neznámý `audio.mode`
  (jede selector), `channels` v režimu selector („venek nelze“), výstup bez `device` (výchozí ALSA), zóna bez `audio.out`
  v multi (nehraje), `trigger` ≠ `any`.
- **Vypínač hudby (2026-09-14, zadání uživatele):** `hardware.audio.music_enabled: bool` (chybí = True) = HLAVNÍ vypínač
  hudby pobočky; `branch_doors.hw.music_enabled: bool | null` (null = dle pobočky) = přepis jedné zóny. Efektivní hodnotu
  dává `ZoneController.music_enabled` (přepis zóny vyhrává). `zone_access.grant_locked` spustí `audio.play_zone` JEN když je
  hudba povolená — jinak `detail{"music": false, "music_disabled": true}`; otevření dveří to nijak neovlivní. Venek řídí
  `OutdoorController.music_allowed` (z `hw.audio.music_enabled`, nastavuje `_build_runtime` i `update_cfg`): vypnutý hlavní
  vypínač přebije `outdoor.music_mode` na `off`. Ruční `music_on` z Velína funguje dál (servisní zkouška). Do `hw_signature`
  ani `audio_signature` se `music_enabled` NEPOČÍTÁ — vypnutí hudby nesmí vyvolat přestavbu HW. Zesilovače na pobočce jsou
  napájené trvale, takže bez tohoto přepínače nešla hudba vypnout: `music_off` zastavil jen to, co hrálo, a další kód ji
  zase spustil. Editor: zaškrtávátko v sekci „Audio — režim, výstupy“ + sloupec „Hudba“ v mapování dveří.
- **Individuální časování zóny (2026-09-14):** `branch_doors.hw.timings {door_open_timeout_s?, light_after_close_s?, music_after_close_s?, maximum_session_s?}` (`models.ZONE_TIMING_KEYS`, parser `models.zone_timings` — jiné klíče a záporné hodnoty se ignorují). `ZoneController.timings` vrací globální `hw.timings` přepsané těmito hodnotami (`dataclasses.replace`, cache se přepočítá jen při změně globálního časování — čte se každý tick). Kóje 1–7 zůstávají na společném nastavení, šatna se nastavuje individuálně. **Do `hw_signature` se `timings` ZÁMĚRNĚ nepočítá** (`controller_hw.hw_signature` klíč odfiltruje) — jinak by změna doby ve Velíně vyvolala přestavbu HW (`all_off`) a zhasla světlo v obsazené kóji. Editor: řádek „Vlastní čas“ v mapování dveří (`BranchRpiDoorHw.jsx`, `ZONE_TIMING_FIELDS`).
- **`TimingsCfg.lock_hold_min_s` (2026-10-06, zadání majitele „magnet aspoň 1 min po kódu“; výchozí 60, rozsah 0–600 s —
  `LOCK_HOLD_MIN_RANGE_S`; mimo rozsah = BLOKUJÍCÍ problém `validate_hardware` jako `lock_pulse_ms`, diagnostika `timings_problems`
  a řádek „Časování“ protokolu „zámek držet do otevření, min. N s“):** platí JEN s `lock_hold_until_open` (zámek bez paměti) —
  zámek drží od kódu ASPOŇ tolik sekund, i když se dveře mezitím otevřou; čekání na otevření = `max(door_open_timeout_s,
  lock_hold_min_s)` (`lock_hold.open_timeout_s`, re-export `zone_access`), HW časovač flash-on = to + 1 s (`hold_lock_ms`, výchozí
  61 s; `lock_held_since` = čas PŘED zápisem cívky, SW minimum nikdy nepřesáhne HW časovač). 0 = vypnout hned otevřením (chování do
  1.2.5). Impulzní zámek (`lock_hold_until_open: false`, IBFM) beze změny — nikdy se nedrží. Modul `lock_hold.py` (helpery, okno
  `lock_unlocked` = zámek drží + dozvuk `release_grace_s` = `polling.door_input_poll_ms + software_debounce_ms` + 0,5 s po vypnutí).
  Z Velína `hardware.timings.lock_hold_min_s` (volitelné; chybí = 60). Není v `ZONE_TIMING_KEYS`, nepočítá se do `hw_signature`. Automat §11.
- **`TimingsCfg.lock_release_after_open_s` (1.2.9, 2026-10-10, zadání majitele „magnet pod napětím nejde zavřít — 2 s po otevření
  proud vypnout“; výchozí 2, rozsah 0–30 s v `validate_hardware`):** jen s `lock_hold_until_open`. Při prvním otevření dveří (kontakt)
  za drženého zámku zóna uloží `lock_opened_at` (`lock_hold.mark_opened`; v WAITING_FOR_OPEN→DOOR_OPEN i v CLOSED_CONFIRMATION→DOOR_OPEN,
  znovuotevření odpočet neresetuje); `lock_min_elapsed` = minimum od kódu NEBO ≥ tato doba od `lock_opened_at` → `release_lock_if_due`
  / `tick_locked` (`min_hold`) zámek vypne. Minimum `lock_hold_min_s` tak platí jen pro čekání na otevření. Nový grant / `release_lock`
  `lock_opened_at` nuluje. Velín hodnotu neposílá (chybí = 2). Testy `test_lock_release_after_open.py`.
- **Šatna drží hudbu a relaci do kódu motorky (1.2.10, 2026-10-10, zadání majitele):** `submit_code` po úspěšném kódu šatny
  s rezervací (ne vrácení, ne `temp`) nastaví `ZoneController.hold_until_moto_code` (nuluje `reset_session`). Dokud platí
  (`zone_access.wardrobe_hold`): `music_after_close_s` hudbu nezastaví, po `light_after_close_s` zóna nejde do SECURED, ale do fáze
  `lock_wait` BEZ zastavení hudby (znovuotevření = DOOR_OPEN téže relace, nikdy FORCED_OPEN; venek zónu nepočítá). Konec: ACCESS_GRANTED
  `motorcycle` (ne temp) → `light_off_after_moto_code` hudbu hned zastaví (i při otevřených dveřích) a relace doběhne do SECURED;
  pojistka `maximum_session_s` od posledního zavření (pak i bez drženého světla). Opakovaný kód šatny téže rezervace = hudba bez
  přetáčení (`restart=False`). Znovuotevření šatny (CLOSED_CONFIRMATION→DOOR_OPEN) volá `on_session_reopened` →
  `HandoverManager.on_wardrobe_opened` schová viditelný protokol šatny (ne `then_open`, ne rozepsaný podpis); další zavření ho
  ukáže znovu (bez 2. PROTOCOL_SHOWN). Testy `test_wardrobe_music_hold.py`.
- **`TimingsCfg.handover_idle_s` (2026-09-25, výchozí 600 — od 2026-09-29 dřív 120, §28):** doba bez dotyku, po níž overlay předávacího protokolu
  zmizí z displeje (položka zůstává nevyřízená, `then_open` se ruší). Z Velína `hardware.timings.handover_idle_s` (volitelné,
  `BranchRpiHardware*.jsx`), UI ho dostane v `snap['timings']` (§14/§16) — odpočet ale vždy z `handover.active.expires_at`.
  Není v `ZONE_TIMING_KEYS` (platí pro celý displej, ne per zóna) a nepočítá se do `hw_signature`.
- **`TimingsCfg.handover_lock_s` (2026-09-28, výchozí 600 — od 2026-09-29 dřív 300, §28 zámek přejímky):** po zavření šatny zákazníkem přijímá kiosk jen
  kódy téže rezervace, dokud se neotevře její kóje motorky; bez aktivity (přijatý kód, dotyk/podpis protokolu, další zavření
  šatny) zámek po této době zaniká — zákazník, který odešel, nesmí kiosk zaseknout. Z Velína `hardware.timings.handover_lock_s`
  (volitelné), UI ho dostane v `snap['timings']` (jen informativně — konec zámku čte z `handover.lock.until`). Není
  v `ZONE_TIMING_KEYS` a nepočítá se do `hw_signature`.
- **`TimingsCfg.odometer_grace_min` (výchozí 60) a `odometer_idle_s` (výchozí 120) — 2026-09-29, §30:** opakovaný kód motorky
  do `odometer_grace_min` od poslední změny fáze (převzetí / vrácení) stav tachometru NEchce; overlay `#odometer` bez dotyku
  `odometer_idle_s` → zavřít a zapomenout kód (UI, v `snap['timings']`). Z Velína `hardware.timings.*` (volitelné); není
  v `ZONE_TIMING_KEYS`, nepočítá se do `hw_signature`. Limit km/den se NEnastavuje na jednotce — `odo.per_day` jen ze serveru.
- **`TimingsCfg.return_code_grace_min` (výchozí 15) — 2026-10-06, §32:** doběh kódů po finálním vrácení v poslední den pro OFFLINE
  hradlo `return_gate.py` (= server GRACE). Z Velína `hardware.timings.return_code_grace_min` (volitelné); není v `ZONE_TIMING_KEYS`,
  nepočítá se do `hw_signature`.
- **`SecurityCfg` (2026-09-11):** `{maximum_failed_attempts, attempt_window_minutes, lockout_minutes, service_token_minutes}` — pole
  `pin_length` a `mask_pin_on_screen` ODSTRANĚNA (kód na displeji je viditelný, §16); `_fill` staré klíče z map v DB ignoruje.
- **Venek (2026-09-11, `config_outdoor.py`, §26):** `HardwareConfig.outdoor: OutdoorCfg` z top-level klíče `outdoor {zone,
  light:{dev,coil}, audio:{out, dev?, coil?}, light_after_close_s, light_mode, music_mode}`; `validate_outdoor(hw, CHANNEL_LIMITS, seen)` volá
  `validate_hardware` PO smyčce zón (sdílí `seen` = kanály obsazené zónami; bez `seen` si zóny projde samo). **Blokující:**
  `Venek: číslo zóny 8 koliduje s dveřmi (zóna 8).`, `Venek: light odkazuje na neznámé zařízení 'x'.`, `Venek: light musí být relé
  Waveshare (je shelly_rgbww).`, `Venek: light wav617b[8] je mimo rozsah modulu wav617 (0–7).`, `Venek: light wav645[0] už používá
  zóna 1 (lock).`, `Venek: light a audio sdílí wav617b[0].` **Upozornění:** `venek nemá světlo ani audio výstup.` (klíč `outdoor`
  existuje, `configured` False), `venek: audio.channels.outdoor (out8) se liší od outdoor.audio (out9) — platí outdoor.audio.`;
  výstup venku v selectoru hlásí `validate_audio` (kanál outdoor). `__main__ check-config` vypíše řádek `venek: {…} (nastaven | bez
  světla i audio výstupu)`.

## 3. `modbus.py` — raw Modbus TCP klient (bez pymodbus)

```python
class ModbusError(Exception): ...

class ModbusTcpClient:
    def __init__(self, host: str, port: int = 502, unit_id: int = 1, *,
                 timeout_ms: int = 500, retry_delays_ms: Sequence[int] = (100, 250, 500),
                 offline_after: int = 3, name: str = "") -> None
    name: str
    online: bool                      # False po `offline_after` po sobě jdoucích neúspěšných requestech
    failures: int                     # po sobě jdoucí neúspěchy
    on_online_change: Callable[[str, bool], None] | None
    async def connect(self) -> None   # idempotentní, chybu spolkne (online se řeší při requestu)
    async def close(self) -> None
    async def request(self, pdu: bytes) -> bytes
        # MBAP (transaction id++, protocol 0, length, unit) + PDU; jeden request
        # v letu (asyncio.Lock); při timeoutu/chybě spojení reconnect + retry dle
        # retry_delays_ms; exception response (fc | 0x80) → ModbusError okamžitě
        # (bez retry). Vrací PDU odpovědi (bez MBAP). Po vyčerpání retry → ModbusError.
    async def read_coils(self, addr: int, count: int) -> list[bool]            # FC01
    async def read_discrete_inputs(self, addr: int, count: int) -> list[bool]  # FC02
    async def read_holding_registers(self, addr: int, count: int) -> list[int] # FC03
    async def write_coil(self, addr: int, on: bool) -> None                    # FC05 0xFF00/0x0000
    async def write_coil_raw(self, addr: int, value: int) -> None              # FC05 s libovolnou 16bit hodnotou (flash-on)
    async def write_register(self, addr: int, value: int) -> None              # FC06
```
Pomocné čisté funkce (testovatelné bez sítě): `build_mbap(tid, unit, pdu) -> bytes`,
`parse_response(frame: bytes, expect_tid: int) -> bytes`, `bits_from_bytes(data, count) -> list[bool]`.

## 4. `io_devices.py` — Waveshare moduly nad Modbus

```python
class RelayModule:
    name: str; client: ModbusTcpClient; coils: int; inputs: int
    online -> bool (property, = client.online)
    async def start(self) -> None                 # connect + (WAV617) set_normal_mode
    async def read_coils(self) -> list[bool]
    async def set_coil(self, idx: int, on: bool) -> bool   # zapíše a OVĚŘÍ čtením (§12: příkaz vždy ověřit); vrací skutečný stav == on
    async def all_off(self) -> bool                # FC05 na 0x00FF hodnota 0x0000, poté ověří read_coils == all False; při neúspěchu zkusí coil po coilu
    async def pulse(self, idx: int, ms: int) -> bool
        # WAV645: hardware flash-on: write_coil_raw(0x0200 + idx, max(1, round(ms/100))) (jednotka 100 ms),
        #         poté ověří, že relé je sepnuté (read_coils) — bez čekání na vypnutí.
        # WAV617: software: set_coil(idx, True); sleep(ms); set_coil(idx, False) v try/finally.
    async def read_inputs(self) -> list[bool]     # FC02 0x0000..; RelayModule bez vstupů vrací []

class Wav645(RelayModule): coils=16, inputs=0, HW_FLASH=True
class Wav617(RelayModule): coils=8, inputs=8, HW_FLASH=False
    async def set_normal_mode(self) -> bool       # FC06 0x1000+r = 0 pro r∈0..7, ověří FC03 0x1000 x8 == [0]*8

def make_module(name: str, dev: DeviceCfg, polling: PollingCfg) -> RelayModule   # dle dev.type ('wav645'|'wav617')

class IoBus:
    def __init__(self, hw: HardwareConfig) -> None       # vytvoří moduly pro devices typu wav645/wav617
    modules: dict[str, RelayModule]
    async def start(self) -> None                        # start všech modulů (chyby loguje, nepadá)
    async def stop(self) -> None
    def is_online(self, name: str) -> bool               # neznámé jméno → False
    def get(self, name: str) -> RelayModule              # KeyError při neznámém
    async def all_off(self) -> dict[str, bool]           # all_off na všech modulech (výsledek per modul)
    async def set(self, ref: HwRef, on: bool) -> bool    # set_coil dle ref.dev/ref.idx; offline/chyba → False
    async def pulse(self, ref: HwRef, ms: int) -> bool
    async def read_all_inputs(self) -> dict[str, list[bool] | None]   # None = modul offline / chyba
    def input_value(self, snapshot: dict[str, list[bool] | None], ref: HwRef) -> bool | None
```

## 5. `shelly.py` — Shelly Pro RGBWW PM (Lights ×5) + signalizace

```python
class ShellyRgbww:
    def __init__(self, name: str, host: str, *, timeout_s: float = 2.0, offline_after: int = 3) -> None
    online: bool
    async def light_set(self, light_id: int, on: bool, brightness: int | None = None,
                        transition_s: float | None = None) -> bool
        # POST http://<host>/rpc  {"id":1,"method":"Light.Set","params":{"id":light_id,"on":on,"brightness":..,"transition_duration":..}}
    async def all_off(self) -> bool                 # Light.Set off pro id 0..4
    async def close(self) -> None

class SignalController:
    def __init__(self, shellies: dict[str, ShellyRgbww], cfg: SignalCfg) -> None
    def current(self, zone: int) -> Signal          # poslední požadovaný stav (default OFF)
    async def set(self, zone_hw: ZoneHw, signal: Signal) -> None
        # zruší běžící blink/pulse task zóny a nastaví vzor:
        #  RED: red on 100 / green off; GREEN: green on 100 / red off; OFF: obojí off;
        #  GREEN_PULSE: red off, green střídá brightness 15↔100 s transition cfg.pulse_ms (loop task);
        #  RED_BLINK: green off, red on/off každých cfg.blink_ms; BOTH_BLINK: obě on/off každých cfg.blink_ms.
        # Chybějící ref (None) přeskočí. Chyby HTTP loguje, nevyhazuje.
    async def all_off(self) -> None                 # zruší tasky, all_off na všech Shelly
    async def close(self) -> None
    def online(self, name: str) -> bool
```

## 6. Audio — `audio.py` (společné + selektor), `audio_multi.py` (režim multi), `audio_build.py`, `mpv_player.py`

Engine vybírá `audio_build.build_audio(hw, local, io, library)` podle `hw.audio.mode`: **`selector`** (výchozí — jeden
mpv, jeden mono zesilovač, reléový selektor reproduktorů, hraje vždy jen jedna zóna) nebo **`multi`** (2026-09-10 —
na každý výstup z `audio.outputs` vlastní proces mpv `--audio-device=<device>`, socket `<mpv_socket>.<out>`; hudba hraje
současně v libovolném počtu místností, každá svůj playlist; kanál venek bez dveří). Zóny, UI, `commands.py` i
diagnostika používají jen společné rozhraní:

```python
# společné rozhraní obou enginů (AudioController = selector, AudioMulti = multi)
mode: str                                   # "selector" | "multi"
player_ok -> bool                           # selector: mpv alive; multi: VŠECHNY mpv alive
playing_zone -> int | None                  # selector: hrající zóna; multi: první hrající (kompatibilita UI/Velín)
playing_zones -> list[int] ; channels_playing -> list[str]      # multi: např. [3, 7] / ["outdoor"]; selector: [z] / []
def is_playing(zone: int) -> bool           # zone.py: status().music
async def start() ; async def close()       # start: mpv + playlist, hlasitost 0, pauza; close: all_off + stop mpv
async def play_zone(zone, track=None, restart=False) -> bool ; async def stop_zone(zone, fade=True) -> bool   # stop_zone zastaví JEN pokud v zóně stále hraje (§13.7)
async def stop(fade=True)                   # vše (selector: jedinou zónu; multi: všechny zóny i kanály)
async def all_off()                         # bez fade: pauza, hlasitost 0, všechna relé off (start, příkaz all_off, stop programu)
async def sync_channels(active_zones: list[int])   # multi: kanály bez dveří dle běžících relací; selector: no-op (volá tick smyčka §12)
async def reload_playlists()                # knihovna se změnila (po sync): hrající kanál NErušit — playlist se vymění až po zastavení
async def reselect_if_playing(module: str)  # po reinit modulu (all_off) znovu sepnout audio/enable relé hrajících zón a kanálů
async def test_tone(zone, seconds=5) -> bool ; async def wait_fade()   # TÓN (audio_devices.ensure_tone), ne playlist — funguje i bez hudby;
                                            # hrající hudbu nepřeruší (False), play_zone tón přebije (multi `_Channel.tone`, selector `_tone`)
def has_output(zone) -> bool                # 2026-09-28: zóna má reproduktor (multi: hw.audio.out; selector: relé); False = po kódu se
                                            # play_zone NEVOLÁ (zone_access.start_music → detail.no_speaker), status().speaker=False
def output_busy(zone) -> bool ; async def test_output(out, seconds=3) -> bool   # test výstupu tónem (i výstup bez zóny)
async def play_channel(name) -> bool ; async def stop_channel(name, fade=True) -> bool ; async def test_channel(name, seconds=3) -> bool
                                            # kanál bez dveří ručně (Velín/servis, §26): multi = audio_channels.MultiChannelOps; selector vždy False
def update_cfg(cfg: AudioCfg, timings=None) ; def status() -> dict   # → snapshot()['audio'] (§14)
```

**Zařízení výstupu (2026-09-28, `audio_devices.py`):** `device` = `auto` (jediná USB playback karta z `/proc/asound/cards`
+ `/sys/class/sound/cardN/device`) \| `usb:<port>` \| ALSA řetězec → `alsa/plughw:<index>,0`; karta chybí / `auto` s více
USB kartami → mpv `alsa/null` (nikdy HDMI ani cizí zóna) + `players[out].problem`. `outputs.<out>.mono` / `audio.mono` → mpv
`--audio-channels=mono`. `audio_build.resolved_devices(cfg)` á `status_report_s` znovu (`audio_hotplug.recheck`): změna →
přestaví se JEN audio (IO a relace běží; hrající hudbu nepřeruší, pokud karta jen přibyla). `merge_hardware`: `audio.device`
null/'' z Velína nepřepíše lokální kartu z install.sh. **Fallback:** `selector` bez jediného audio relé (nikdy by nic nehrálo) → `AudioMulti`
s jedním výstupem `jack` (`audio.device`, jinak `auto`, mono) pro zóny `kind == accessories` (šatna), kóje bez reproduktoru;
`status.audio.fallback = true` (`audio_build.fallback_zones`). Start hudby v `grant_locked` čeká nejvýš `MUSIC_WAIT_S` (1,5 s), pak pulz zámku.

**Uvítací / návrat (2026-09-28):** `play_zone(zone, track=None)` — `track` 1/2 načte JEN tu skladbu
(`MusicLibrary.track_for(target, n)`: n-tá vlastní, jinak n-tá společná, jinak první dostupná), bez míchání, dokola; klíč
načteného obsahu `target#track`. `zone_access.grant_locked` určí `zc.music_track = music_phase.track_for_grant(storage,
booking_id, kind, timings.music_return_after_min·60)` (1. otevření rezervace → 1; ≥ limit od něj → 2; servis/bez rezervace →
None = celý playlist), pozdní otevření ho převezme; událost ACCESS_GRANTED `detail.music_track`.

**Hudba od začátku (2026-10-06, zadání majitele):** `play_zone(zone, track, restart=True)` volá JEN `zone_access.start_music`
(zadání kódu i pozdní otevření) — hudba po kódu hraje VŽDY od začátku: hraje-li v zóně už tatáž skladba/playlist (2. kód v doběhu),
jen se přetočí (bez nového fade-in a bez přepínání relé); jinak se před `play()` přetočí, pokud zůstal načtený tentýž obsah
(pauza uprostřed skladby). Čerstvě načtený playlist (`load_files`) začíná od 0 a nepřetáčí se (seek během načítání by mpv
odmítl). Přetočení = `MpvPlayer.rewind()`: víc skladeb a `playlist-pos` ≠ 0 (i −1 = nic nehraje) → `set_property playlist-pos 0`
(skladba začne od 0), jinak `seek 0 absolute` — jen IPC dostupné v mpv 0.35 (bookworm). Selhání přetočení se jen zaloguje.
Ruční „Hudba ▶“ z Velína (`music_on`, servisní panel) a kanál venek (`sync_channels`, `play_channel`) volají bez `restart` —
pokračují jako dřív. Fake enginy v testech musí přijmout `track` a `restart`.

**Cíle playlistu (`target`):** zóna → `door:<uuid branch_doors.id>` (dveře z Velína) / `zone:<n>` (lokální mapa) —
`audio.zone_target(zone)`; kanál bez dveří → jeho název (`outdoor`). Playlist dodává `MusicLibrary.playlist_for(target)`
(§7a): vlastní skladby cíle, jinak společné `all` + ruční soubory v `music_dir`, jinak `[]`; bez knihovny
(`library=None`) legacy `load_playlist` = všechny soubory v `music_dir`. Do mpv se playlist načítá `load_files` jen když se
cíl liší od právě načteného (nebo je „dirty“ po `reload_playlists`).

**Selector — `AudioController(player, selector, cfg, library=None, zones=None)` + `AudioSelector(bus, zones, cfg)`:**
`play_zone`: hraje-li jiná zóna → `_stop_locked(fade)`; `ensure_running` (padlý mpv); hlasitost 0 + pauza → playlist cíle
zóny → `selector.select(zone)` (§8: všechna audio relé off ověřeně, 2 pokusy → `selector_settle_ms` → relé zóny on ověřeně,
jinak vše off + False → `selector_on_ms`; NIKDY 2 relé současně) → play → fade-in na pozadí (`_fade_task`, `wait_fade`).
`stop`: fade-out `fade_out_ms` → pauza → settle → `selector.release()`. `channels_playing = []`, `sync_channels` no-op,
`play_channel`/`stop_channel`/`test_channel` → False (mixin `SelectorChannelStubs`, `audio_channels.py`) — kanál `outdoor`
v selectoru nelze (validace §2 = upozornění; příkaz → `outdoor_requires_multi`). `reload_playlists`: zapomene načtený cíl; nehraje-li nic,
načte hned.

**Multi — `AudioMulti(players{out: MpvPlayer}, zone_out{zóna: out}, channel_out{kanál: out}, relays{zóna|kanál: HwRef}|None,
cfg, library=None, *, bus, zone_targets, timings, clock=time.monotonic)`:** stav per výstup (`_Channel`: player, lock,
`playing` (zóna|kanál|None), `target`, `dirty`, `generation`, `fade_task`, `sync_task`, `off_at`, `manual`). `play_zone(z)` = na výstupu
zóny (`zone_out`): jiný hrající klíč → zastavit; `ensure_running` (mrtvý mpv → restart, rate-limit 30 s); hlasitost 0, pauza,
`_load(target)`, **enable relé** ON (volitelné `audio: {out, dev, coil}` zóny / `channels.<k>.{dev,coil}`; `bus.set`) → play →
fade-in. Zóna bez výstupu → warning + False. `stop_zone`/`stop`: fade-out, pauza, relé OFF. Selhání jednoho mpv neovlivní
ostatní (zámek per výstup); `player = None` (kompatibilita). `test_tone` hraje jen na výstupu zóny a zastaví jen svoji
hudbu (`generation` — relace, která mezitím výstup převzala, hraje dál).
**Kanál venek (kanonicky `outdoor.audio {out, dev?, coil?}` v HW mapě, §26; legacy alias `audio.channels.outdoor: {out,
trigger: any, dev?, coil?}` zůstává podporovaný — `config_outdoor.apply_outdoor` doplní chybějící stranu oběma směry, při rozdílu
platí `outdoor.audio` + `Upozornění:`; `build_audio`/`validate_audio`/`audio_signature` tak pracují s kanálem beze změny):**
`sync_channels(active_zones)` z tick smyčky zón (§12, každých 250 ms): `active_zones` neprázdné → `manual = None`, kanál hraje
(start jako úloha na pozadí — tick na IPC/fade nečeká; dokud úloha běží, další tick nic nespouští); prázdné → `off_at = now +
timings.music_after_close_s`, po uplynutí stop (fade). Nová relace během doběhu stop zruší. Jediný podporovaný `trigger` je `any`
(„po jakémkoli kódu“). **Ruční režim (2026-09-11, `audio_channels.MultiChannelOps`):** `play_channel("outdoor")` (Velín `music_on`
zóny venku, servisní panel) → `ch.manual = True`, `off_at = None` — bez relací `sync_channels` kanál NEZASTAVÍ (hraje do
`stop_channel`); `stop_channel` → `manual = False` (bez relace se sám nespustí); první relace → `manual = None`; `_stop_locked` /
`all_off` → `manual = None`. `test_channel(name, 3)` = tón jen na výstupu kanálu (sdílený `_test_key` s `test_tone` zóny — zastaví
jen svoji hudbu; `manual` nemění); neznámý kanál / mrtvý mpv / prázdný playlist → False.
`reload_playlists`: všechny kanály `dirty`; volné výstupy načtou hned, hrající až při dalším startu. `all_off` navíc
zruší běžící `sync_task`. `status()` viz §14 (`players[out].manual`).

**Bezpečnost (§12, dvě vrstvy):** audio/enable relé nikdy nesmí být cívka zámku ani světla — `validate_hardware` to
odmítne a engine (`AudioSelector`, `audio_build._drop_reserved_relays(relays, zones, outdoor_light)` — od 2026-09-11 rezervuje
i cívku venkovního světla `hw.outdoor.light`) takové relé navíc vyřadí; relé jen Waveshare;
každý zápis ověřený (`bus.set`). Kanál venek nikdy nedrží zámek (relé kanálu je jen „enable“ zesilovače).

```python
class MpvPlayer:   # mpv_player.py — jeden proces mpv (idle, bez videa, playlist ve smyčce)
    def __init__(self, socket_path: str, music_dir: str, device: str | None = None, name: str = "mpv") -> None
    async def start(self) -> None        # spawn: mpv --idle=yes --no-video --no-terminal --input-ipc-server=<sock> --volume=0 --loop-playlist=inf [--audio-device=<device>]; bez mpv/IPC = dummy (alive False, nic nevyhazuje)
    async def stop(self) -> None ; async def command(self, *args) -> Any        # JSON IPC {"command":[...]}; timeout 2 s → přehrávač označen mrtvý (MpvError)
    async def ensure_running(self, shuffle: bool | None = None) -> bool         # mrtvý mpv → restart (max 1× za 30 s) + znovu playlist
    async def load_playlist(self, shuffle: bool = True) -> int   # legacy: VŠECHNY soubory v music_dir (MUSIC_EXTENSIONS)
    async def load_files(self, files: list[str], shuffle: bool = True) -> int   # explicitní playlist cíle z knihovny; pamatuje si ho pro restart
    async def play(self) ; async def pause(self) ; async def set_volume(self, vol: int) -> bool
    async def rewind(self) -> bool       # 2026-10-06: na začátek — playlist-pos ≠ 0 → playlist-pos 0, jinak seek 0 absolute (mpv 0.35 IPC)
    async def fade(self, to: int, ms: int, steps: int = 10) -> bool            # končí při první neúspěšné změně hlasitosti
    alive -> bool ; volume: int ; playlist_count: int ; device ; name
MUSIC_EXTENSIONS = .mp3 .ogg .oga .opus .flac .wav .m4a .aac .wma .aiff .aif .webm .mkv   # vše, co přehraje mpv/ffmpeg
```

`audio_build.py`: `build_audio(hw, local, io, library)` (selector: `MpvPlayer(mpv_socket, music_dir, cfg.device)`; multi:
`MpvPlayer(f"{mpv_socket}.{out}", music_dir, device, name=out)` per výstup, `zone_out` z `ZoneHw.audio_out`, `channel_out`
+ relé z `AudioCfg.channel_map()`), `audio_signature(cfg)` = `[engine_mode, device, output_devices(), {kanál: [out,
trigger, relay]}]` (změna = nové procesy mpv → přestavba §12), `make_music_library(storage, music_dir, supabase_url,
on_changed)` (import hlídaný — bez `music_sync` jede legacy playlist).

## 7. `storage.py` — SQLite (`<data_dir>/motogo.db`), synchronní `sqlite3`

```python
class Storage:
    def __init__(self, path: str) -> None       # vytvoří schéma (kv, code_cache, outbox, pin_attempts, events)
    def kv_get(self, key: str, default: Any = None) -> Any ; def kv_set(self, key: str, value: Any) -> None   # JSON
    def save_code_cache(self, payload: dict) -> None ; def load_code_cache(self) -> dict | None
    def outbox_add(self, kind: str, payload: dict) -> int
    def outbox_pending(self, limit: int = 50) -> list[tuple[int, str, dict]]
    def outbox_done(self, oid: int) -> None ; def outbox_fail(self, oid: int) -> None   # attempts+1; >50 pokusů → smaž
    def pin_attempt(self, ok: bool, masked: str) -> None
    def pin_failures_since(self, since_ts: float) -> int
    def lockout_until(self) -> float | None ; def set_lockout_until(self, ts: float | None) -> None
    def event_add(self, event: Event) -> None       # ring buffer max 5000
    def events_recent(self, limit: int = 100) -> list[dict]
    def close(self) -> None
    # 2026-09-25 (§28) — trvalá fronta podepsaných protokolů: tabulka protocol_queue(booking_id PK, payload_json, created_at,
    # attempts, last_error, status pending|failed). Na rozdíl od outboxu se NIKDY nemaže limitem pokusů ani přetečením.
    def protocol_queue_put(self, booking_id: str, payload: dict, kv: tuple[str, Any] | None = None) -> None
        # upsert (nový podpis přepíše starý: attempts=0, status pending); `kv=(key, value)` se zapíše v TÉŽE transakci —
        # HandoverManager posílá ('handover', state_dict()), pád mezi zápisy nenechá podpis bez stavu ani stav bez podpisu
    def protocol_queue_pending(self, limit: int = 20) -> list[dict]    # [{booking_id, payload, attempts, created_at}] nejstarší první
    def protocol_queue_done(self, booking_id: str) -> None              # DELETE (success | already_filled)
    def protocol_queue_fail(self, booking_id: str, error: str, permanent: bool) -> None
        # attempts+1, last_error (≤ 500 zn.), status 'failed' (permanent = 4xx mimo 404/408/429, řádek zůstává pro diagnostiku)
        # jinak 'pending' (síť/5xx/404 → další pokus bez limitu)
    def protocol_queue_retry_failed(self) -> int                        # failed → pending (Velín „Znovu synchronizovat“ = reload)
    def protocol_queue_status(self) -> dict                             # {pending: [booking_id…], failed: [booking_id…]} → snapshot
    # 2026-09-29 (§30) — mixin `storage_odometer.OdometerQueueMixin` (schéma `ODOMETER_SCHEMA`): tabulka odometer_queue(reading_id PK
    # = uuid4 jednotky, booking_id, moto_id, km, payload_json, created_at, attempts, last_error, status pending|failed) + index moto_id.
    # NIKDY se nemaže limitem ani přetečením (jako protocol_queue). Transakce „řádek + kv“ = sdílený `_write_with_kv(sql, params, kv)`.
    def odometer_queue_put(self, reading_id, booking_id, moto_id, km, payload, kv=None) -> None   # INSERT … ON CONFLICT DO NOTHING
    def odometer_queue_pending(self, limit=20) -> list[dict]   # [{reading_id, booking_id, moto_id, km, payload, attempts, created_at}]
    def odometer_queue_done(self, reading_id) -> None ; def odometer_queue_fail(self, reading_id, error, permanent) -> None
    def odometer_queue_retry_failed(self) -> int ; def odometer_queue_status(self) -> dict   # {pending: [booking_id…], failed: […]}
    def odometer_queue_max_km(self, moto_id) -> int | None     # nejvyšší čekající (pending) stav motorky; failed meze neovlivní
```

## 7a. `music_sync.py` — knihovna hudby pobočky (`MusicLibrary`, 2026-09-10)

```python
class MusicLibrary:
    def __init__(self, storage: Storage, music_dir: str, supabase_url: str, *,
                 on_changed: Callable[[], Awaitable[None]] | None = None) -> None
    tracks_dir: str                        # <music_dir>/tracks/<id>.<ext>  (jen program; ruční soubory přímo v music_dir = legacy)
    sync_reason: str | None                # "stahování běží" | "N skladeb se nepodařilo stáhnout" | None (vše staženo)
    def start_sync(self, tracks: list[dict]) -> asyncio.Task | None   # sync na pozadí (task `music-sync`); běží-li už, None
    async def sync(self, tracks: list[dict]) -> dict   # {added, removed, failed, unchanged}; serializované zámkem, NIKDY nevyhazuje
    def retry_failed(self) -> int          # zruší odstup opakování všech chyb („Znovu synchronizovat“ = příkaz reload/sync_config)
    def playlist_for(self, target: str) -> list[str]   # vlastní skladby cíle (sort_order, title) → jinak all + legacy_files() → jinak []
    def legacy_files(self) -> list[str]    # ruční soubory přímo v music_dir (MUSIC_EXTENSIONS, abecedně) = cíl all
    def targets(self) -> dict[str, int]    # stažené skladby po cílech (vždy klíče `all`, `legacy`)
    def status(self) -> dict               # {tracks, synced, pending, failed, last_sync_at, targets, syncing, reason} → snapshot()['audio']['library']
def normalize_track(raw) -> dict | None    # id = uuid (lower), ext ^[a-z0-9]{1,8}$, path bez "\n"; jinak None (neplatný záznam)
                                           # + end_s (2026-10-06) = music_edl.normalize_end_s: float v (0, 7200] s, jinak None
```
- Vstup = `kiosk_sync_config.music.tracks[{id, target, path, ext, size, sort_order, updated_at, end_s}]` (§22); cíl `door:<uuid>` |
  `outdoor` | `all` (lokální mapa hledá i `zone:<n>`). URL souboru = `<supabase.url>/storage/v1/object/public/branch-music/<path>`
  (bucket je public read). Neplatný záznam → `failed` se stabilním klíčem (warning jen 1×), ostatní se zpracují.
- Index `Storage.kv['music_index']` = `{tracks: {id: {target, path, ext, size, updated_at, file, sort_order, title, end_s}}, synced_at}`
  — ukládá se po KAŽDÉ stažené skladbě (přerušený sync o hotové soubory nepřijde; hotový soubor správné velikosti bez
  záznamu se při dalším syncu adoptuje). Metadata (target/sort_order/title) se u nezměněných souborů jen přepíšou.
- `sync`: stáhne nové/změněné (jiné `updated_at` nebo `size`, chybějící / špatně velký soubor) httpx streaming → `.part` →
  `os.replace`, ověří velikost; smaže skladby, které v konfiguraci nejsou, a osiřelé soubory v `tracks/`; max 3 paralelně;
  timeout = 120 s nečinnosti spojení (+ connect 15 s) a strop přenosu `120 s + size / 50 kB/s`. Chyba (HTTP ≠ 200, velikost,
  timeout, I/O) → `_failed[id] = {reason, attempts, next_at}` s exponenciálním odstupem 2 min · 2^(n−1) … max 6 h; odstup
  ruší změna path/size/updated_at nebo `retry_failed()`. Po `added`/`removed` → `await on_changed()`
  (= `controller._music_changed` → `audio.reload_playlists()`, §6). Nikdy neblokuje HW smyčky.
- **Konec skladby `end_s` (2026-10-06, `music_edl.py`, SQL `20261006a`):** Velín zkrátí skladbu na konci (`branch_music_tracks.end_s`,
  NULL = celá); soubor se NEMĚNÍ a NEstahuje znovu (`end_s` není v otisku `path|size|updated_at`). `sync` po stahování
  (`music_edl.sync_edls`) zapíše vedle souboru `tracks/<id>.edl` = `# mpv EDL v0\n%<délka cesty v B UTF-8>%<absolutní cesta>,0,<end_s>\n`
  (atomicky `.part` → `os.replace`; jen při změně obsahu = změna `end_s` nebo souboru), bez `end_s` EDL smaže; chyba zápisu →
  EDL smazat (hraje celá skladba, nikdy starý konec). `playlist_for` / `track_for` vrací u skladby s `end_s` a existujícím EDL
  cestu EDL (`music_edl.play_path`) — mpv přehraje 0 … end_s jako samostatnou skladbu (dokola, `seek 0`, `playlist-pos`;
  `end_s` delší než soubor = hraje do konce souboru). Úklid `tracks/` nechá jen EDL skladeb indexu s `end_s` (odebraná skladba →
  soubor i EDL pryč; `.edl.part` pryč). `on_changed` navíc i bez stahování, když se změnil `end_s`, `target` nebo `sort_order`
  nezměněné skladby nebo cokoli na EDL (přehrávače znovu načtou playlisty: volné hned, hrající po zastavení). Starší jednotka
  `end_s` ignoruje (hraje celou skladbu).

## 8. `pins.py`

```python
PIN_RE = re.compile(r"^\d{6}$")
def normalize_code(text: str) -> str            # strip, bez mezer
def is_pin(code: str) -> bool                   # přesně 6 číslic
def mask(code: str) -> str                      # "12••••"
def hmac_code(device_id: str, device_token: str, code: str) -> str
    # hmac.new(device_token.lower().encode(), f"{device_id.lower()}:{code}".encode(), "sha256").hexdigest()  — MUSÍ odpovídat SQL v kiosk_sync_config
class PinGuard:
    def __init__(self, storage: Storage, sec: SecurityCfg, clock: Callable[[], float] = time.time) -> None
    def locked_until(self) -> float | None       # None = neuzamčeno
    def register_failure(self, masked: str) -> float | None   # vrací lockout_until pokud právě uzamklo
    def register_success(self, masked: str) -> None
class LocalResolver:
    """Offline ověření proti cache z kiosk_sync_config (hashe) nebo kiosk_sync_codes (plaintext, legacy)."""
    def __init__(self, device_id: str, device_token: str) -> None
    def resolve(self, code: str, cache: dict | None, now: datetime) -> ResolveResult | None
        # cache = CELÝ payload kiosk_sync_config (save_code_cache). 2026-09-25 (§28): k nalezenému hashi dohledá
        # cache['protocols'][] dle booking_id → ResolveResult.protocol = protocol_for(cache, booking_id)
        # 2026-09-29 (§30): kód motorky → ResolveResult.odo = row['odo'] (dict), jinak None (šatna nikdy)
        # 2026-10-01 (§31): řádek prošel valid_from/valid_until a row['release_at'] je v budoucnu (hodiny jednotky) →
        #   ResolveResult(ok=False, error='pickup_too_early', kind, booking_id, door_id, box_number, release_at, offline=True);
        #   jinak ok + release_at (None bez klíče — stará cache = bez hradla)
        # 2026-10-06 (§32): ok navíc return_final_from (row['return_final_from'] → isoformat, None bez klíče) a
        #   temp = row['temp'] is True (krátkodobý kód: booking_id null, kind = door_kind; ResolveResult.__post_init__)
    @staticmethod
    def protocol_for(cache: dict | None, booking_id: str | None) -> dict | None
        # klíč `protocols` chybí (stará cache) → None (stav neznámý = fail-open); seznam existuje, ale rezervace v něm není
        # → {booking_id, required: False, absent: True} (nejspíš podepsáno jinde, ale i zrušeno / kód odebrán / cache mimo
        # okno) = fail-open bez hradla, které si handover.py NIKDY nepamatuje jako podpis
```

## 9. `supabase_api.py` — PostgREST RPC (anon klíč, auth zařízení = device_id+token)

```python
class ApiError(Exception): ...
class SupabaseApi:
    def __init__(self, url: str, anon_key: str, device_id: str, device_token: str,
                 storage: Storage, version: str) -> None
    online: bool                                  # výsledek posledního volání
    def set_device(self, device_id: str, device_token: str) -> None
    async def rpc(self, name: str, params: dict, timeout_s: float = 10) -> Any
        # POST {url}/rest/v1/rpc/{name}; headers apikey, Authorization: Bearer <anon>, Content-Type: application/json
        # HTTP != 2xx → ApiError(status, text). Síťová chyba → ApiError. Nastaví online.
    async def heartbeat(self) -> dict | None      # kiosk_heartbeat(p_app_version=version, p_platform='rpi'); None při chybě/unauthorized
    async def resolve_code(self, code: str) -> dict | None    # kiosk_resolve_code; None JEN při síťové chybě (ok:false vrací dict)
    async def sync_config(self) -> dict | None    # kiosk_sync_config (nová RPC); při 404 (RPC ještě není) → fallback kiosk_sync_codes a označí payload["legacy"]=True
    async def log_open(self, door_id, kind, booking_id, success, detail) -> None      # při chybě → outbox('log_open')
    async def log_event(self, level, source, message, detail=None) -> None           # při chybě → outbox('log_event')
    async def fetch_commands(self) -> list[dict]
    async def complete_command(self, command_id: str, success: bool, result: dict) -> None   # při chybě → outbox
    async def report_status(self, status: dict) -> None      # kiosk_report_status (nová RPC); 404 ignoruj
    async def report_power(self, payload: dict) -> None
    async def flush_outbox(self) -> int                       # odešle čekající; vrací počet odeslaných
    async def validate_pairing(self, device_id: str, token: str) -> str | None   # None = OK, jinak text chyby
    async def submit_protocol(self, payload: dict) -> dict   # 2026-09-25 (§28): POST {url}/functions/v1/submit-handover-protocol
        # (headers apikey anon, Authorization: Bearer <anon>, JSON; body = payload + mode:'kiosk', device_id, device_token),
        # timeout PROTOCOL_TIMEOUT_S = 45 s; mimo outbox (vlastní fronta protocol_queue) → {ok, permanent: bool, error, already_filled}
        # ok = 2xx se success:true (i already_filled); permanent = 4xx MIMO 404/408/429 (kiosk NIKDY neopakuje; 410 not_found
        # z mode kiosk = trvalé) nebo 2xx bez success; 404 (edge ještě nenasazená) / 408 / 429 / 5xx / síť = dočasné (bez limitu)
    async def submit_odometer(self, payload: dict) -> dict    # 2026-09-29 (§30): RPC kiosk_submit_odometer({auth, **payload}, 15 s),
        # mimo outbox (vlastní fronta odometer_queue) → {ok, permanent, error, status accepted|disputed, reason, duplicate};
        # permanent = ODOMETER_PERMANENT (missing_inputs, invalid_km, not_found, forbidden, conflict) nebo 4xx mimo 401/403/408/429
        # a 404/PGRST202 „RPC chybí“; `unauthorized`, síť, 5xx, nenasazená RPC = dočasné (bez limitu)
    async def close(self) -> None
```

## 10. `realtime.py`

```python
class RealtimeListener:
    def __init__(self, url: str, anon_key: str, topic: str, on_wake: Callable[[], Awaitable[None]]) -> None
        # topic = f"kiosk:{device_id}" → phoenix topic f"realtime:{topic}"
    async def run(self) -> None      # nekonečná smyčka s reconnectem (backoff 5→60 s); wss://<host>/realtime/v1/websocket?apikey=<anon>&vsn=1.0.0
        # join: {"topic":"realtime:kiosk:<id>","event":"phx_join","payload":{"config":{"broadcast":{"self":false},"presence":{"key":""},"postgres_changes":[]}},"ref":"1"}
        # heartbeat každých 25 s: {"topic":"phoenix","event":"heartbeat","payload":{},"ref":...}
        # zpráva event=="broadcast" && payload.event=="cmd" → await on_wake()
    def stop(self) -> None
    connected: bool
```

## 11. `zone.py` — stavový automat jedné zóny (§9, §12)

```python
EventSink = Callable[[Event], Awaitable[None]]
class ZoneController:
    def __init__(self, zone: Zone, io: IoBus, signals: SignalController, audio: AudioController,
                 hw: HardwareConfig, emit: EventSink, clock: Callable[[], float] = time.monotonic) -> None
    zone: Zone ; state: ZoneState ; fault: str | None ; door_closed: bool | None ; booking_id: str | None
    light_on: bool ; session_started: float | None ; overtime: bool
    on_session_closed: Callable[[ZoneController], Awaitable[None]] | None = None   # 2026-09-25 (§28): hook controlleru —
        # volá se v evaluate_locked POD `_busy` hned po DOOR_CLOSED + SESSION_COMPLETED, ještě s `booking_id` relace;
        # výjimka hooku automat nikdy neshodí (log)
    session_ctx: dict   # 1.2.8 (§15/§32): {session_id (uuid4 hex, nový při každém grantu), odometer_phase?, odometer_reading_id?};
        # zone_access.new_session(detail) v grant_locked; reset_session → {}; _late_booking = (booking_id, kind, source, ctx)
        # — OPEN_TIMEOUT a pozdní otevření pokračují TOUŽ relací. emit_event přidá ctx do detailu událostí
        # zone_access.SESSION_EVENTS (ACCESS_GRANTED, DOOR_OPENED, DOOR_CLOSED, SESSION_COMPLETED, OPEN_TIMEOUT), NE do
        # nouzového servisního ACCESS_GRANTED (`emergency`) ani událostí mimo relaci (FORCED_OPEN, DOOR_CLOSED po poruše)
    def status(self) -> ZoneStatus
    def io_ready(self) -> bool
        # online: wav645 (lock dev), modul kontaktu, modul světla; Shelly červené/zelené (pokud definované)
    async def startup(self, door_closed: bool | None) -> None
        # §12 kroky 6–7: zavřené+funkční → SECURED + RED; None → FAULT 'io_offline' + BOTH_BLINK; otevřené → FAULT 'open_at_startup' + RED_BLINK (event CONTACT_FAULT/FORCED_OPEN)
    async def on_input(self, door_closed: bool | None) -> None
        # volá poller po sw debounce (cfg.polling.software_debounce_ms). Přechody:
        #  SECURED + otevřeno (stabilní ≥ forced_open_debounce_ms) → FAULT 'forced_open', RED_BLINK, event FORCED_OPEN (success False)
        #    VÝJIMKA (paměťový zámek IBFM 9500): po OPEN_TIMEOUT zůstává zámek mechanicky odjištěný do prvního otevření
        #    (`latch_released=True`) → pozdní otevření = pokračování relace (`_late_open_locked`: obnoví booking, DOOR_OPEN,
        #    světlo, GREEN, hudba, event DOOR_OPENED late_open=True warn), NE forced_open. Latch se maže při dalším grantu/otevření.
        #  FAULT 'forced_open'/'open_at_startup' + zavřeno → SECURED, RED, event DOOR_CLOSED
        #  WAITING_FOR_OPEN + otevřeno → DOOR_OPEN, event DOOR_OPENED (zámek už bez napětí — pulz byl HW; držený zámek až po lock_hold_min_s)
        #  DOOR_OPEN + zavřeno stabilně ≥ door_close_debounce_ms → CLOSED_CONFIRMATION, RED, event DOOR_CLOSED (+ SESSION_COMPLETED)
        #  CLOSED_CONFIRMATION + otevřeno → zpět DOOR_OPEN (stejná relace)
        #  None (modul kontaktu offline) v jakémkoli stavu → FAULT 'io_offline', BOTH_BLINK, hudba stop, event IO_OFFLINE; návrat hodnoty → startup(door_closed)
        #  jiný modul offline (zámek) během aktivní relace (WAITING/DOOR_OPEN/CLOSED_CONF) → relace pokračuje; světlo/Shelly offline nikdy neblokují
        #    v režimu `degraded=True` (nový přístup zamítnut io_ready=False); io_offline až po skončení relace (evaluate po SECURED)
    async def grant_access(self, *, booking_id: str | None, kind: str, source: str,
                           detail: dict | None = None) -> tuple[bool, str]
        # `detail` (2026-09-29, §30) = klíče navíc do ACCESS_GRANTED (`zone_access.grant_locked(..., extra)`): u kódu motorky
        # `odometer_phase` out|in, u vrácení i `odometer_km` + `odometer_reading_id` → branch_door_events.detail
        # §9 „Platný PIN" kroky 4–12: io_ready? ne → (False,'io_offline'); state ∉ {SECURED, CLOSED_CONFIRMATION} → (False,'busy'/'door_open');
        # door_closed is not True → (False,'door_open'); reset_session (ukončí doběh); světlo ON (ověřeno); GREEN; audio.play_zone; io.pulse(lock, lock_pulse_ms, retry=False)
        #   timings.lock_hold_until_open (2026-09-26): místo pulzu io.hold(lock, hold_lock_ms = (open_timeout_s+1)*1000) — HW flash-on modulu = pojistka;
        #   ZoneController.lock_held + lock_held_since (clock při sepnutí). Od 2026-10-06 drží ASPOŇ timings.lock_hold_min_s (60 s) od kódu:
        #   open_timeout_s = max(door_open_timeout_s, lock_hold_min_s); otevření dveří vypne zámek JEN po minimu (release_lock_if_due),
        #   jinak ho vypne tick (důvod min_hold) v DOOR_OPEN / CLOSED_CONFIRMATION; timeout / force_secure / FAULT io_offline / startup /
        #   neúspěšný grant (lock_failed, door_open) → release_lock hned (io.set off). Mimo aktivní stav tick drží-li zámek, vypne ho
        #   („konec relace“ — pojistka). Hudba: audio.play_zone(zone, track, restart=True) — vždy od začátku (§6)
        #   2. kód v CLOSED_CONFIRMATION při `lock_unlocked` (zámek předchozí relace drží / dozvuk): dveře otevřené během pomalých
        #   kroků (světlo, Shelly, hudba) NEJSOU door_open — znovu io.hold (nové minimum) → WAITING_FOR_OPEN → DOOR_OPEN; selže-li
        #   hold, (False,'lock_failed') a relace pokračuje pozdním otevřením (latch_released + _late_booking), nikdy FORCED_OPEN.
        # — gate drží max(pulse, zaokrouhlení na kroky 100 ms WAV645); neúspěch → světlo/zelená zpět, (False,'lock_failed'); po pomalých krocích znovu kontrola dveří/modulů;
        # event ACCESS_GRANTED (booking_id, kind, source); state WAITING_FOR_OPEN; návrat (True,'ok')
    async def tick(self) -> None
        # WAITING_FOR_OPEN: > open_timeout_s (door_open_timeout_s; držený zámek aspoň lock_hold_min_s) → zámek off, hudba stop, světlo off,
        #   RED, SECURED, event OPEN_TIMEOUT („do N s“ = efektivní doba); latch_released=True + _late_booking (viz pozdní otevření)
        # DOOR_OPEN: > maximum_session_s a not overtime → overtime=True, hudba stop, GREEN_PULSE, event SESSION_OVERTIME (warn); dále každých overtime_alert_minutes → event SESSION_OVERTIME_ALERT
        # CLOSED_CONFIRMATION: po music_after_close_s hudba stop; po light_after_close_s světlo off → SECURED (RED už svítí) → evaluate (degraded → io_offline)
        #   2026-10-06: je-li po light_after_close_s ještě `lock_hold.lock_unlocked` (zámek drží minimum od kódu, nebo dozvuk
        #   release_grace_s ~0,9 s po vypnutí — kontakt dorazí až po pollu + SW debounce), zóna ZŮSTÁVÁ v CLOSED_CONFIRMATION ve fázi
        #   `lock_wait` (lock_hold.lock_wait): jinak jako dřív SECURED — hudba stop, světlo kóje off (šatna light_until_moto_code drží,
        #   dokud nepřišel kód motorky), venek ji nepočítá (`_sessions_active(lock_wait=False)` v tick_loop; aktualizace a přestavba HW
        #   ji počítají). Znovuotevření = CLOSED_CONFIRMATION → DOOR_OPEN téže relace (světlo se rozsvítí, lock_wait=False), NIKDY
        #   FORCED_OPEN. SECURED až po vypnutí zámku + dozvuku; pak je otevření opět násilné.
        #   Kód motorky (light_off_after_moto_code) v CLOSED_CONFIRMATION se zavřenými dveřmi: `light_off_on_secure` → světlo šatny
        #   zhasne s koncem doběhu (SECURED / vstup do lock_wait) místo držení maximum_session_s; ve fázi lock_wait zhasne hned.
    async def force_secure(self) -> None      # all_off pro zónu: hudba stop (pokud hraje tato zóna), světlo off, RED (nebo RED_BLINK při faultu), state dle door_closed
    async def set_light(self, on: bool) -> bool
    async def set_signal(self, signal: Signal) -> None      # ruční override (Velín)
    async def test_sequence(self) -> dict     # BEZ zámku: světlo on → GREEN 1 s → obnoví předchozí signál/světlo; audio test 3 s jen když nic nehraje;
                                              # vrací {light:bool, signal:bool, audio:bool|None}; při aktivní relaci {'error':'busy'} (nic nesepne)
```
Pravidla: nikdy nesepnout zámek mimo `grant_access`; zámek jen HW pulz; hudbu ovládat výhradně přes `audio` (exkluzivita).
**Šatna (2026-09-25, §28):** přechod DOOR_OPEN → CLOSED_CONFIRMATION hlásí zóna hookem `on_session_closed(self)`; controller
(`_session_closed`) ho pro `kind = accessories` s `booking_id` předá do `handover.on_wardrobe_closed(zc.number, zc.booking_id)`
— protokol se NEPŘEDÁVÁ, manager si ho dohledá z `remember(rr)` (odpověď RPC při grantu šatny) nebo z cache `protocols[]`.
Zóna sama o protokolu nic neví — bez `booking_id` (servis, restart uprostřed relace) ani u kójí motorek se nic nevolá.

**Souběh více zón (rozhodnutí uživatele, SPEC §13.7 = ANO):** každá zóna má nezávislou relaci, víc
kójí smí být otevřených současně. Povinné zábrany: (a) `BoxController.lock_gate: asyncio.Lock` —
`grant_access` drží gate po dobu pulzu zámku (`await io.pulse(...)` + `asyncio.sleep(lock_pulse_ms/1000)`
uvnitř gate), takže dva zámky nikdy nemají impulz zároveň; (b) audio (režim `selector`): `audio.play_zone(new)` u nové
relace převezme reproduktor (stará zóna přestane hrát, její stav zůstává DOOR_OPEN); zóna volá
`audio.stop_zone(self.number)` — zastaví jen pokud v ní stále hraje — hudba se do dřívější kóje
nevrací; v režimu `multi` (§6) má každá kóje vlastní výstup, hraje ve všech otevřených současně a `stop_zone`
utne jen její kanál; `status().music = audio.is_playing(zone)`; (c) světla/signalizace per zóna bez omezení.
`audio.stop_zone(zone)` je atomické (pod zámkem přehrávače) — zastaví jen pokud stále hraje daná zóna, takže doběh
staré relace nikdy neutne hudbu nové.

## 12. `controller.py` — `BoxController`

```python
class BoxController:
    def __init__(self, local: LocalConfig, storage: Storage, api: SupabaseApi, version: str) -> None
    ready: bool ; branch_name: str | None ; hardware: HardwareConfig ; zones: dict[int, ZoneController]
    io: IoBus ; signals: SignalController ; audio: AudioController | AudioMulti ; health: dict ; last_error: str | None
    outdoor: OutdoorController                 # venek (§26) — existuje už od __init__ (audio None), přestavuje se v _build_runtime
    music: MusicLibrary | None                 # knihovna hudby (§7a) — vzniká JEDNOU (make_music_library), přežije přestavby; None = legacy playlist z music_dir
    ui_notice: dict | None                     # {"title","subtitle","kind","ts"} pro UI (identify apod.)
    handover: HandoverManager                  # vedený tok šatna → protokol → motorka (§28, 2026-09-25)
    odometer: OdometerManager                  # stav tachometru při vrácení (§30, 2026-09-29; clock = handover.clock)
    async def start(self) -> None
        # 1) načti HW: local hardware_file + storage.kv 'remote_config' (poslední sync) → HardwareConfig
        # 2) vytvoř IoBus/Signal/Audio/zóny; 3) §12 startup: io.start → io.all_off → signals.all_off → audio.all_off
        #    → read_all_inputs → zone.startup(...) pro každou; 4) ready=True; 5) spusť tasky:
        #    poll_loop (io_poll_ms, sw debounce, zone.on_input), tick_loop (250 ms: `zc.tick()` → `audio.sync_channels(active)` →
        #    `outdoor.sync(active)`, obojí getattr-safe + try/except, §26), heartbeat_loop (intervals.heartbeat_s),
        #    sync_loop (intervals.sync_s), command_loop (intervals.command_poll_s + wake z realtime), status_loop
        #    (intervals.status_report_s), outbox_loop (60 s), realtime listener, power_loop (pokud power_status_url), watchdog (sdnotify)
    async def stop(self) -> None               # zruš tasky, audio.all_off, io.all_off, signals: zavřené zóny RED, ostatní off
    async def submit_code(self, code: str, source: str = "ui", *, diagnostics_only: bool = False,
                          odometer: str | None = None) -> dict
        # {"ok":bool,"kind":"motorcycle|accessories|service|invalid","error":str|None,"message":str,"zone":int|None,
        #  "locked_until":float|None,"doors":[ServiceDoor…] (jen service), "service_token":str|None}
        # kroky: normalize; PinGuard.locked → servisní přístup (lokální diag. kód / <prefix>A–H / servisní heslo online) lockout
        #   zruší a pokračuje, jinak error 'locked' (2026-10-05); 6 číslic nebo neprázdné (servisní heslo) ; api.resolve_code →
        # None (síť) → LocalResolver; invalid → register_failure; service → vydej service_token (10 min);
        # 2026-10-05: RPC `{error:'invalid_code', reason}` (`ResolveResult.from_rpc`, `RPC_REASON_ERRORS`; starší
        #   `replaced:true` = reason replaced) = kód, který už nic neotevře nebo začne platit do 24 h → chyba
        #   z KNOWN_CODE_ERRORS (code_replaced | code_revoked | code_not_yet_valid | code_expired | code_no_gear; offline shoda
        #   s prošlým řádkem cache = code_expired, s řádkem platným do 24 h = code_not_yet_valid, dál než 24 h = neznámý) →
        #   ACCESS_DENIED info `detail.reason` + hláška (CZ `error_text`, jinak ui/i18n-codes.js), BEZ register_failure.
        #   1.2.7: `reason:'revoked'` + `no_gear:true` (kód šatny stažený — rezervace nemá vybranou výbavu, SQL 20261005j)
        #   = code_no_gear „Rezervace nemá zapůjčenou výbavu — šatnu nepotřebujete. Zadejte kód k motorce.“ (offline se
        #   stažený kód v cache nevyskytuje = neznámý). V poli kódu protokolu (handover_submit) = code_mismatch bez trestu.
        #   Do lockoutu jde neznámý kód (INVALID_CODE_ERRORS = {invalid_code}) — DB záměrně neposílá důvod u zadrženého,
        #   vzdáleně budoucího ani cizího pobočkového kódu (žádné orákulum pro hádání); neznámý `reason` = invalid_code. Dřívější automaticky nahrazený kód živé rezervace
        #   DB přijme jako alias aktuálního (ok:true). Během lockoutu se i zákaznický pokus zapíše (ACCESS_DENIED reason
        #   'locked', code_masked) — dřív bez stopy;
        # zákazník → najdi zónu (door_id, pak box_number) → zone.grant_access; log_open(...)
        # 2026-09-25 (§28): kind motorcycle → PŘED grant_access `handover.require_before_open(rr, zc, source)`; True →
        #   {**base, ok:False, kind:'motorcycle', error:'protocol_required', zone: zc.number, booking_id, message: error_text(...)}
        #   — bez ACCESS_DENIED, bez lockoutu (není v INVALID_CODE_ERRORS); PROTOCOL_SHOWN jen při prvním zobrazení položky.
        #   kind accessories → grant_access beze změny (HandoverManager si uloží rr.protocol per booking pro on_wardrobe_closed);
        #   open_result_text accessories = „Šatna otevřena — dveře č. N, vemte za kliku.“ (N = `door_number(zc)`, od 1.2.3; 2026-09-27; motorcycle = „Dveře č. N otevřeny — běžte ke dveřím č. N.“, N = box_number)
        # 2026-09-28 (§28 zámek přejímky): po resolve zákaznického kódu (ne servisní heslo, ne pevné <prefix>A–H, ne diagnostika)
        #   `handover.lock.blocks(rr.booking_id)` → ACCESS_DENIED (success=false, warn, code_kind=rr.kind, booking_id, detail
        #   {source, reason:'handover_in_progress', locked_booking_id, offline}) + {**base, kind: rr.kind, booking_id, error:
        #   'handover_in_progress', message: error_text(...)} — bez lockoutu, nepočítá se jako neplatný kód; jinak
        #   `lock.touch(rr.booking_id)` (aktivita); po úspěšném grant_access kind motorcycle `lock.release(rr.booking_id)`.
        # 2026-09-29 (výzva „nejdřív šatna“, `handover_locker.py`): po zjištění zóny, PŘED require_before_open,
        #   `handover_locker.check(ctrl, rr, now, zone_for_code)` → číslo zóny šatny = ACCESS_DENIED (success=false, level
        #   info, detail {source, reason:'locker_first', locker_zone, offline}) + {**base, kind:'motorcycle', booking_id,
        #   error:'locker_first', message: error_text(...)} — bez lockoutu a bez protokolu. MĚKKÉ hradlo: jen kód motorky
        #   rezervace s protocol.needs_locker=true, bez gear_collected_at, která na jednotce ještě neotevřela žádné dveře;
        #   druhé zadání do REPEAT_S (10 min) projde („výbavu nechci“); fail-open při absent/neznámém protokolu, chybějícím
        #   kódu šatny v cache codes[], šatně mimo HW mapu nebo v poruše. Po úspěšném grant_access (i šatna s lock_failed /
        #   io_offline / fault) `handover_locker.mark_opened` → kv `handover_locker` {opened:{bid:ts} 60 dní, prompted:{bid:ts}}.
        # 2026-09-29 (§30 stav tachometru): HNED po nalezení zóny `plan = ctrl.odometer.plan(rr, now)` (kód motorky s rezervací)
        #   → `await odometer.gate(plan, rr, zc, source, odometer, base)`: vrácení bez hodnoty → {**base, kind:'motorcycle', zone,
        #   booking_id, error:'odometer_required', odometer:{unit,hint,min,max,days,zone}, message}; neplatná → error
        #   'odometer_invalid' + `reason` too_low|too_high|not_number + ODOMETER_REJECTED (warn) — obojí BEZ lockoutu a bez
        #   ACCESS_DENIED; platná → fronta + kv (ODOMETER_RECORDED) a pokračuje se. `plan.returning` (fáze po otevření `in`) →
        #   `handover_locker.check` i `require_before_open` se PŘESKOČÍ. grant_access s `detail=odometer.grant_detail(plan)`;
        #   ok → `odometer.commit_open(plan, protocol=rr.protocol, now)`; ok s čtením → odpověď navíc `odometer: {km, unit}`
        #   a k `message` „ Stav tachometru N km|mth uložen.“
        # 2026-10-01 (§31 výdej až od 12:00, `pickup_gate.py`): (a) `diagnostics_only` mapuje i `pickup_too_early` na
        #   `invalid_code` (žádné orákulum); (b) nok `pickup_too_early` (online RPC / offline cache) → PŘED kontrolou
        #   INVALID_CODE_ERRORS `pickup_gate.refuse` = ACCESS_DENIED (success=false, level info, code_kind=rr.kind, booking_id,
        #   detail {source, reason:'pickup_too_early', release_at, booking_id, kind, offline}) + {**base, kind: rr.kind, booking_id,
        #   error:'pickup_too_early', release_at, message: error_text('pickup_too_early', release_at)} — BEZ register_failure;
        #   (c) pojistka: po servisní větvi, PŘED zámkem přejímky / locker_first / odometrem / protokolem `pickup_gate.blocks(rr)`
        #   (jen OFFLINE ok s budoucím release_at — online rozhodl server svými hodinami) → stejné odmítnutí.
        #   `handover_locker._locker_row` ignoruje řádek šatny s budoucím `release_at`.
        # 2026-10-06 (§32): hned po okně diagnostiky, PŘED `not rr.ok`: `return_gate.blocks(ctrl, rr)` (jen OFFLINE ok s
        #   rezervací a `return_final_from`) → `return_gate.refuse` (ACCESS_DENIED info, reason `returned`) + {**base,
        #   error:'code_revoked', message: error_text('code_revoked')} — BEZ register_failure. `rr.temp` → grant_access
        #   s `detail {temp: true, temp_code_id?}` místo odometru; `require_before_open` jen s `rr.booking_id`;
        #   `lock.release` jen s `rr.booking_id` (None by uvolnil zámek přejímky KOHOKOLI).
    def check_service_token(self, token: str | None) -> bool
    async def service_open(self, door_id: str | None, zone: int | None) -> dict     # grant_access(kind='service', source='service_panel'); mimo běžný stav zóny = nouzový impulz zámku (2026-09-26, zone_access.service_unlock_locked), chyby 'lock_offline' | 'not_configured' | 'lock_failed'
    async def handle_command(self, cmd: dict) -> None    # → commands.execute → api.complete_command
    async def resync(self) -> dict          # api.sync_config → uložit kv 'remote_config' + code cache; při změně devices/zones → rebuild (all_off + nové zóny) ; vrací {changed:bool, problems:[…]}
        # podpis přestavby `_signature(hw)` = hw_signature (zařízení/zóny/polling/closed_level/audio.device + relé venkovního světla `outdoor.light`)
        # + `audio_signature(hw.audio)` (režim/device/výstupy/kanály = nové mpv procesy); beze změny podpisu jen `audio.update_cfg(hw.audio, hw.timings)`
        # + `outdoor.update_cfg(hw.outdoor, hw.timings)` (doběh / číslo zóny / výstup venku bez přestavby). Blokují jen `blocking_problems(problems)` (§2); „Upozornění:“ se zalogují.
        # `payload['music']` (§22) → po uložení remote_config `self.music.start_sync(music['tracks'])` (na pozadí; i při odložené přestavbě se
        # kódy uloží, hudba se ale synchronizuje až po uplatnění konfigurace). `_music_changed()` (on_changed knihovny) → `audio.reload_playlists()`.
        # `_rebuild`: `build_audio(hw, local, io, self.music)` — engine dle hw.audio.mode (§6); `_module_reinit` → `audio.reselect_if_playing(name)` + `outdoor.on_module_reinit(name)`;
        # `_build_runtime` → `self.outdoor = OutdoorController(hw.outdoor, self.io, hw.timings, self.audio)` (§26)
        # 2026-09-25 (§28): `_resync_locked` hned po `save_code_cache` → `_reconcile_handover(payload)` =
        # `handover.reconcile(payload.get('protocols'), payload.get('gear_sizes'))` (ať sync spustil kdokoli — příkaz i sync_loop;
        # výjimka sync neshodí); `controller_codes.config_part` vyloučí `protocols` a `gear_sizes` z kv `remote_config` (PII + růst);
        # odklad přestavby při aktivní relaci počítá i `handover.busy()` (`deferred` + `handover_busy: true`). `_sessions_active()`
        # se NEMĚNÍ (jen zóny). `_session_closed(zc)` = hook `ZoneController.on_session_closed` (§11) → `handover.on_wardrobe_closed`.
    def snapshot(self) -> dict              # viz §14 payload statusu (pro UI i kiosk_report_status); ["outdoor"] = outdoor.status()
                                            # ["handover"] = handover.status() (§14/§28); tick_loop volá i handover.tick();
                                            # `protocol_loop` (controller_loops, §28) odesílá frontu podpisů
                                            # ["odometer"] = odometer.status() (§30); `odometer_loop` (30 s + wake) frontu km
    async def all_off(self) -> None         # audio.all_off, outdoor.all_off, io.all_off (vše), signals.all_off, zóny force_secure
    async def emit(self, event: Event) -> None   # storage.event_add + return_gate.observe (§32, výjimka jen log) +
                                                 # log_open/log_event dle druhu (viz §15) + UI; šatnu „do kódu motorky“
                                                 # zhasne ACCESS_GRANTED motorky, ne krátkodobý kód (`detail.temp`)
    def find_zone(self, *, door_id: str | None = None, zone: int | None = None, box_number: int | None = None) -> ZoneController | None
```

## 13. `commands.py`

```python
async def execute(ctrl: BoxController, command: str, params: dict) -> tuple[bool, dict]
```
| command | params | akce |
|---|---|---|
| `open_door` | `door_id` / `zone` / `box_number` (+ ignoruje `relay_url`,`light_url`) | plná přístupová sekvence zóny (`grant_access(kind='service', source='velin')`); zóna mimo běžný stav (porucha, otevřené dveře, relace) → nouzový impulz zámku bez změny stavu (2026-09-26) |
| `music_on` | `zone?` / `door_id?` / `box_number?` | `audio.play_zone(zone)`; bez zóny první zóna; zadaná neexistující → `(False, {error:'zone_not_found'})` (nikdy cizí reproduktor) |
| `music_off` | `zone?` / `door_id?` / `box_number?` | se zónou `audio.stop_zone(zone)` = jen tato kóje (multi: ostatní kanály hrají dál; selector = totéž co stop); bez zóny `audio.stop()` = vše |
| `light_on` / `light_off` | `zone`/`door_id` | `zone.set_light` |
| `set_signal` | `zone`, `signal` (red/green/off/green_pulse/red_blink/both_blink) | `zone.set_signal` |
| `lte_mode` | `mode` = `rndis` \| `qmi` | **2026-09-26:** přepne modem SIM7600 mezi QMI a RNDIS (root skript `motogo-lte-mode`, ~2 min: profil NM `motogo-lte`, udev, služba startu dat, `/etc/motogo/modem_vidpid`, `health.lte_mode` v config.yaml, ModemManager vyp/zap, `AT+CUSBPIDSWITCH`, restart motogo-health). Potvrzení hned `{started, mode}`, průběh jako události `LTE_MODE` (warn na startu, info/error po doběhu — druhá dorazí z outboxu po obnově internetu). Není HW příkaz (jde i bez `ready`) |
| `contact_test` | `zone` / `door_id` / `box_number`, `seconds?` (1–120, výchozí 20) | **2026-09-26:** sleduje syrovou hodnotu DI kontaktu zóny (`ZoneController.contact_raw` z poll_loopu), obsluha dveře otevře a zavře; výsledek `{zone, verdict: ok\|polarity\|stuck_0\|stuck_1\|offline\|not_configured, raw_start, raw_end, changes[{t_ms, raw}], closed_level, suggested_closed_level?}` + událost `CONTACT_TEST` (info/warn/error) s lidskou větou do kiosk_logs; nic nespíná |
| `zone_test` | `zone` | `zone.test_sequence()` |
| `pin_unlock` | – | **2026-10-05 (1.2.5):** `PinGuard.clear()` — zruší PIN lockout displeje (Velín „Zrušit blokaci zadávání“ u `pin_locked_until`), nové okno chybných pokusů; výsledek `{cleared: bool}` + PIN_LOCKOUT info; CHECK `20261005d` |
| `audio_test` | `zone` \| `out`, `seconds?` | `zone` → `audio.test_tone` (zóna bez reproduktoru → `no_speaker`); `out` → `audio.test_output` (Velín „Test výstupu“; `output_not_found`) — generovaný tón, ne playlist |
| `all_off` | – | `ctrl.all_off()` |
| `identify` | `label?` | ui_notice „Tady jsem" + 3× bliknutí zelené všech zón, pak obnovit |
| `reload` / `sync_config` | – | nejdřív `ctrl.music.retry_failed()` (skladby v backoffu se zkusí hned znovu — Velín „Znovu synchronizovat“) a `ctrl.handover.retry_failed()` (2026-09-25: trvale odmítnuté podpisy `protocol_queue.failed` → `pending` + probuzení `protocol_loop` — cesta k opravě po nápravě na serveru) a `ctrl.odometer.retry_failed()` (2026-09-29, §30: totéž pro `odometer_queue`), pak `ctrl.resync()` → `{ok, error?, deferred?}` (stáhne konfiguraci, cache kódů i seznam hudby → sync knihovny na pozadí); při aktivní relaci se přestavba zón odloží (config se stáhne, zóny až po SECURED) |
| `restart` | – | complete_command PŘED ukončením, pak `os._exit(0)` (systemd restartuje) |
| `reboot` | `wait_idle?` (bool), `wait_idle_s?` | bez `wait_idle`: complete, pak `sudo systemctl reboot`; selhání sudo → `log_event` (Velín vidí důvod). S `wait_idle:true` (Velín „Restart OS“ v bloku Aktualizace řídicích jednotek): `ctrl.updater.start('reboot', params)` → hned `{scheduled:true, wait_idle_s}`, reboot až když je box volný (§25; `update.kind='reboot'`, `waiting` → `rebooting`, selhání `failed` `reboot_failed: rc=N`; `last` se NEpřepisuje). `restart`/`reboot` = `TERMINAL_COMMANDS` (dokončí se před ukončením procesu) |
| `update_software` | `ref?` (sha 7–40 hex), `rollout_id?`, `wait_idle_s?` (0–14400, výchozí 1800) | `ctrl.updater.start('software', params)` (§25) — jen NAPLÁNUJE a hned vrací `(True, {scheduled:true, ref, wait_idle_s})`; v klidu `sudo /usr/local/sbin/motogo-update` (root-owned kopie `scripts/update.sh`: `git fetch` + `git merge --ff-only <ref\|@{upstream}>` jako vlastník checkoutu, pip v rozsazích requirements, restart; timeout 900 s). Odmítne `invalid_ref`, `update_in_progress` (+`state`, `kind`; po timeoutu `reason:'timeout_orphan'`, `retry_after_s`). Výsledek Velín pozná z hlášené verze / `status.update`, ne z výsledku příkazu |
| `update_system` | `rollout_id?`, `wait_idle_s?`, `auto_reboot?` (bool) | `ctrl.updater.start('system', params)` → `(True, {scheduled:true, wait_idle_s, auto_reboot})`; v klidu `sudo /usr/local/sbin/motogo-sysupdate` (apt full-upgrade, timeout 2700 s), `REBOOT_REQUIRED=0\|1` z výstupu → `last.reboot_required`; chybí-li skript → `failed` `sysupdate_missing: …` (bez sudo); `auto_reboot` + nové jádro → znovu počkat na klid → `sudo systemctl reboot`. Není HW ani TERMINAL příkaz |
| `http_get` / `camera_control` | `url` | httpx GET (timeout 6 s) |
| `diagnostics` | `mode?` (`full` výchozí \| `network` = jen síť), `cameras?` (`[{name, kind, snapshot_url, stream_url}]`, max 20 — uloží se do kv `diag_cameras` i pro lokální běhy), `reason?` | `ctrl.diagnostics.start(source='velin', reason, mode=…, cameras=…)` — kompletní diagnostika pobočky na pozadí (§24), `{ok, started, id, mode}` / `already_running`; není HW příkaz (funguje i při `not ready`) |
| `screen_mirror` (2026-09-27, §29) | `session_id`, `on` (bool), `control?`, `max_fps?`, `quality?`, `max_width?`, `ttl_s?` | `ctrl.screen.start(...)` — zrcadlení obrazovky do Velína přes CDP; `on:false` = `stop`; Chromium bez DevTools → `(False, {error:'cdp_unavailable'})`; NE v HW_COMMANDS (běží i mimo `ready`) |
| `screen_input` (2026-09-27, §29) | `session_id`, `kind` = `tap` (`x`,`y` 0..1) \| `dialog` (`text` \| null), `sent_at` | `ctrl.screen.tap` / `.dialog` — jen aktivní relace s `control`, tap starší 5 s → `stale_input`, > 5/s → `rate_limited`, jiná relace → `session_mismatch` |
| `protocol_signed` (2026-09-25, §28) | `booking_id` | `handover.mark_signed_remote(booking_id, may_open=True)` → `(True, {booking_id, opened})`; bez `booking_id` → `(False, {error:'missing_booking_id'})`. Protokol podepsán jinde (appka / Velín; vkládá DB trigger `trg_handover_signed_notify_kiosk` všem aktivním zařízením pobočky): položku odstraní; kóji otevře JEN je-li overlay této rezervace právě viditelný s platným `then_open` (JEDINÁ cesta mimo `submit`, která otevírá — sync/boot mají `may_open=False`), jinak (viditelný bez then_open) DONE „Protokol potvrzen. Teď zadejte kód motorky.“; idempotentní. Není HW příkaz. Zdroj pravdy je `protocols[]` ze sync (příkaz expiruje po 10 min = jen urychlení); trigger zároveň volá `kiosk_request_sync` → dva broadcasty za sebou jsou ZÁMĚR, ne chyba dedupe. Starší software jednotky → `unknown_command` — Velín to NEmá ukazovat jako poruchu |

Příkazy `pending` nevyzvednuté do 10 min označí `kiosk_fetch_commands` jako `expired` (`20260910b_kiosk_commands_ttl.sql`) — Velín tak nečeká věčně na offline jednotku.
Neznámý příkaz → `(False, {"error":"unknown_command"})`.
**Zóna venku (2026-09-11, §26; `_is_outdoor(ctrl, params)`):** `_zone_of` vrátí None a `params.zone == ctrl.outdoor.cfg.zone` (jen když
`cfg.configured`; `door_id`/`box_number` venek neadresují) → `light_on`/`light_off` → `outdoor.set_light(on)` → `(ok, {zone, light,
outdoor: true})`; `music_on` → multi `audio.play_channel("outdoor")` → `(ok, {zone, channel: "outdoor"})`, selector / engine bez
`play_channel` → `(False, {error: "outdoor_requires_multi", zone})`; `music_off` → `audio.stop_channel("outdoor")` → `(True, {zone,
channel: "outdoor"})`; `zone_test` → `outdoor.test_sequence()` → `(ok, {zone, outdoor: true, light, audio, error?})`, ok = bez `error`
∧ `light` není False ∧ `audio` není False (None = netestováno: `light` u venku bez relé světla, `audio` selector / bez výstupu / zóna bez reproduktoru);
`open_door`/`set_signal`/`audio_test` i nenastavený venek
→ `zone_not_found` jako dosud.
Dokud běží root skript aktualizace (`updater.state == 'running'`) nebo trvá ochranná lhůta po jeho timeoutu
(`updater.script_running`), `execute` odmítá `restart`/`reboot` s `(False, {error:'update_in_progress', command, state, kind})`
(`update_blocks`) — restart unity by zabil git/pip/apt uprostřed běhu; controller v tom případě příkaz nepotvrzuje předem.

## 14. Status payload (`BoxController.snapshot()` = UI state = `kiosk_report_status`)

```json
{"ts":"2026-09-09T10:00:00+02:00","version":"1.0.0+abc123","uptime_s":123,"ready":true,"branch_name":"Brno",
 "pin_locked_until":"ISO|null",   // 2026-10-05 (1.2.5): PIN lockout displeje → Velín pruh + „Zrušit blokaci zadávání“ (pin_unlock)
 "internet":true,"config_source":"remote|local","config_problems":[],
 "modules":{"wav645":true,"wav617a":true,"wav617b":true,"shelly1":true,"shelly2":true,"shelly3":true,"shelly4":true},
 "audio":{"mode":"multi","playing_zone":3,"playing_zones":[3,7],"channels":["outdoor"],"player_ok":true,"playlist_count":27,
          "device":"out1=alsa/plughw:CARD=Box1, out9=alsa/plughw:CARD=Venek",
          "players":{"out1":{"alive":true,"playlist_count":8,"device":"alsa/plughw:CARD=Box1","playing":null,"target":"door:uuid"},
                     "out9":{"alive":true,"playlist_count":4,"device":"alsa/plughw:CARD=Venek","playing":"outdoor","target":"outdoor"}},
          "zone_out":{"8":"out8"},"cards":[{"index":2,"id":"Device","name":"USB Audio Device","usb_path":"1-1","playback":true}],
          // 2026-09-28: players[out] navíc device_cfg (auto|usb:<port>|ALSA), present, problem, mono, tone; zones[].speaker
          "library":{"tracks":20,"synced":19,"pending":1,"failed":1,"last_sync_at":"…","targets":{"all":8,"legacy":0,"outdoor":4,"door:uuid":7},
                     "syncing":false,"reason":"1 skladeb se nepodařilo stáhnout"}},
 "diagnostics":{"running":false,"id":null,"mode":"full","step":null,"step_title":null,"done":[],"steps":["system","…","summary"],
                "elapsed_s":null,"error":null,
                "last":{"id":"…","ts":"…","ok":true,"mode":"full","problems":0,"warnings":1,"hosts":7,"zones_ok":8,"zones_total":8,"duration_s":95.2,"source":"velin"}},
 "update":{"state":"idle","kind":null,"ref":null,"since":null,"error":null,
           "last":{"kind":"software","state":"done","ref":"8ceff42","rollout_id":"uuid|null","started_at":"…","finished_at":"…",
                   "error":null,"reboot_required":null,"output_tail":"…"}},
 "health":{"lte":{"state":"connected","operator":"T-Mobile CZ","rssi":-71,"rsrp":-98,"reconnects":0,"usb_resets":0},
           "sys":{"cpu_temp":48.2,"throttled":"0x0","disk_free_pct":81,"mem_free_pct":60,"load1":0.3,"uptime_s":9999,
                  "reboot_required":false,"os":"Debian GNU/Linux 12 (bookworm)","kernel":"6.6.51+rpt-rpi-2712","last_unattended_at":"…|null"},
           "internet":true,"ts":"…"},
 "zones":[{"zone":1,"door_id":"uuid|null","box_number":1,"kind":"motorcycle","label":"Kóje 1","state":"SECURED",
           "door_closed":true,"fault":null,"light":false,"signal":"red","music":false,"music_enabled":true,"latch_released":false,"degraded":false,
           "session_started_at":null,"booking_id":null,"last_event":"DOOR_CLOSED"}],
 "outdoor":{"zone":9,"configured":true,"light":true,"active":false,"manual":null,"audio_out":"out9","music":true,
            "light_ref":"wav617b[0]","off_in_s":87,"light_mode":"always","music_mode":"session","music_manual":null},
 "handover":{"active":{"booking_id":"uuid","stage":"protocol","zone":3,"zone_label":"Kóje 3","kind":"motorcycle","then_open":true,
                       "needs_code":false,"data":{"customer_name":"Petra S.","moto_model":"Honda CB500X","moto_spz":"1AB 2345",
                       "start_date":"2026-09-25","end_date":"2026-09-27","mileage":12345,
                       "gear":[{"key":"helmet","who":"rider","field":"helmet_size","size":"L"}]},
                       "sizes":{"helmet":["S","M","L","XL"],"jacket":[],"pants":[],"boots":["41","42","43"],"gloves":[]},
                       "shown_at":"…","expires_at":"…","saving":false},
             "pending":["uuid"],"failed":[],"waiting":["uuid"],
             "lock":{"booking_id":"uuid","zone":8,"until":"…","customer_name":"Petra S."}},
 "remote_screen":{"active":false,"control":false,"since":null,"session_id":null,"frames":0,"bytes":0,"last_error":null,"stop_reason":null},
 "notice":null,"last_error":null}
```

`handover` = `HandoverManager.status()` (§28, 2026-09-25; klíč VŽDY přítomen): `active` = právě viditelná položka protokolu
nebo `null` — `stage` `protocol` (formulář) | `done` (krátká hláška po podpisu jinde / bez nároku), `zone`/`zone_label`/`kind`
= zóna a druh kódu, který položku vyvolal, `then_open` (po podpisu se kóje otevře sama — kód motorky byl právě zadán),
`needs_code` (= `not then_open`: UI musí vyžádat kód motorky téže rezervace), `data` = `protocol.data` (§22; od 1.2.11 kopie
s `gear[i].size` posunutou `gear_limits.clamp` do rozsahu samoobsluhy — položka i persist drží rezervaci beze změny), `sizes` = číselník
`gear_sizes.adult|child` dle `is_child` (child chybí → adult), od 1.2.11 prohnaný `gear_limits.allowed_sizes` (§28), `expires_at` (ISO; `last_touch + handover_idle_s`, u `done`
`shown_at + 5 s`) = JEDINÝ zdroj odpočtu v UI (`last_touch` se do snapshotu nedává), `saving` (= `in_flight`: podpis z displeje se
právě ukládá/odesílá — UI drží spinner, dismiss/idle položku nezavře). Fronta podpisů (`protocol_queue_status`, §7): `pending[]`
= PODEPSANÉ na displeji, čekající na odeslání (síť/5xx/404, opakuje se každých 30 s), `failed[]` = podpis edge TRVALE odmítla
(`status = failed`; Velín „Podpis z kiosku se nepodařilo uložit“; zpět do `pending` jen `reload`/`sync_config` §13). `waiting[]`
= NEVYŘÍZENÉ položky protokolu (stage `protocol`, skryté po dismiss/idle i právě viditelná; bez podpisu) — sem se technik dívá,
když „protokol se neukázal“ (README). `lock` (2026-09-28, §28 zámek přejímky) = `null`, nebo `{booking_id, zone (šatna, která
zámek založila), until (ISO = last_activity + handover_lock_s), customer_name (z protokolu; null, není-li znám)}` — rezervace,
která právě zavřela šatnu a ještě neotevřela kóji motorky: kiosk přijímá jen její kódy, ostatní zákazníci dostanou
`handover_in_progress`; UI z něj kreslí pruh `#handover-lock`. `kiosk_report_status` nese totéž — NIKDY podpis ani formulář
(limit 256 KiB). `timings` (§16) nově i `handover_idle_s` a `handover_lock_s`.
**1.3.0 (§33, výpůjčka výbavy bez motorky) — aditivně, jen když se týká výbavy (snapshot rezervací s motorkou beze změny):**
`active.gear_only: true` (protokol jen s výbavou; `sizes` z `protocol.sizes_catalog`), `lock.gear_only: true` (zámek drží
výpůjčka výbavy — UI pruh „zákazník podepisuje protokol“) a klíč `handover.gear = {return: null | {booking_id, zone, data
{customer_name?, start_date?, end_date?}, expires_at, grace_min}, visits: {booking_id: "pickup"|"return"}}` — dotaz „Vracíš všechnu
výbavu?“ a návštěvy šatny výpůjček výbavy (≤ 24 h); bez výpůjčky výbavy klíč `gear` chybí.
`odometer` (2026-09-29, §30) = `{pending: [booking_id…], failed: [booking_id…]}` z `odometer_queue_status` — stavy tachometru
zadané na displeji a dosud NEpotvrzené serverem (`pending` = síť/5xx/RPC nenasazená, opakuje se á 30 s; `failed` = RPC trvale
odmítla, zpět jen `reload`/`sync_config`). `timings` nese i `odometer_idle_s`.

Hodnoty `state` = `ZoneState.value` (velká písmena), `signal` = `Signal.value` (malá písmena: red, green, green_pulse, red_blink, both_blink, off).

`outdoor` = `OutdoorController.status()` (§26, 2026-09-11; klíč je VŽDY přítomen): `zone` (číslo venku z HW mapy | null), `configured`
(světlo nebo audio výstup; False = jednotka bez venku), `light` (relé svítí), `active` (běží aspoň jedna relace), `manual` (null =
automaticky dle relací, true = ručně drží rozsvíceno, false = ručně zhasnuto do další relace), `audio_out` (výstup venku | null),
`music` (`"outdoor"` v `audio.channels_playing`), `light_ref` (`"wav617b[0]"` | null), `off_in_s` (sekundy do zhasnutí — jen když
svítí a běží doběh, jinak null), **`light_mode`** (`auto` | `always` | `off`) a **`music_mode`** (`session` | `always` | `off`)
— režimy venku z HW mapy (2026-09-14, §26); Velín z nich kreslí chipy na dlaždici Venek, když nejsou výchozí. `music_manual` (null = řídí `music_mode`, true/false = ruční Hudba ▶/⏹ z Velína, drží do dalšího příkazu nebo restartu). Velín `BranchRpiOutdoorTile.jsx` kreslí dlaždici „Venek“ jen při `configured === true` (§23).

`audio` = `audio.status()` (§6; 2026-09-10): `mode` selector|multi; `playing_zone` (selector: hrající zóna, multi: první hrající
— ZŮSTÁVÁ pro Velín/UI), `playing_zones` (multi: všechny), `channels` (hrající kanály bez dveří, např. `["outdoor"]`),
`player_ok` (multi: všechny mpv), `playlist_count` (multi: součet), `device` (multi: `"out=device, …"`), `players{název:{alive,
playlist_count, device}}` (selector jeden klíč `mpv`; multi navíc `playing` = zóna|kanál|null a `target` = načtený cíl),
`library` = `MusicLibrary.status()` (§7a) nebo `null` (bez knihovny). Zóna: `music` = `audio.is_playing(zone)`. Bez audio
enginu (před startem) `{mode, playing_zone:null, playing_zones:[], channels:[], player_ok:false, playlist_count:0, device:null,
players:{}, library:null}`. Velín `BranchMusicParts.jsx` (`UnitSyncStatus`) z `library` kreslí chip „Jednotka: n/m staženo /
stahuje k / k selhalo“ a z `mode` chip režimu; `panel.js` (servisní panel Hudba) bere hrající zóny z `playing_zones` / `zone.music`.

`diagnostics` = `NetworkDiagnostics.status()` (§24): `mode` full|network, `steps` = pořadí kroků dle režimu (`STEPS` / `NETWORK_STEPS`; **krok `netlog` 2026-09-26 v obou režimech: `report.netlog {samples_24h, samples_7d, outages_24h[], outages_7d[], downtime_*_s, modem_gone_24h, events[], series_24h[], logs{nm_connections, nm_devices, nm_lan_profile, nm_lte_profile, ip_route, ip_addr, resolved, mmcli, usb, journal_nm, journal_mm, journal_health, journal_kernel_usb}, gw_now}` z `storage.net_history` (vzorky `/api/health` á 30 s, 7 dní) — protokol sekce „Historie sítě“, Velín `BranchRpiDiagNetlog.jsx`**),
`step_title` ze `STEP_TITLES`, `last` = souhrn posledního reportu (`problems`/`warnings` = počty, `zones_*` jen u full). Velín
(`BranchRpiDiagnostics.jsx`) z něj během čekání na report ukazuje „krok X (n/m)“; displej průběh „(n/m, s)“.

`update` = `SoftwareUpdater.status()` (§25): `state` ∈ `idle|waiting|running|rebooting|done|failed`, `kind` ∈
`software|system|reboot|null`, `ref` (cílový commit), `since` (= `started_at`), `error`; `last` = poslední dokončený běh
software/OS (`Storage.kv['last_update']`, přežije restart i reboot; běh `reboot` ho nepřepisuje): `{kind, state, ref, rollout_id,
started_at, finished_at, error, reboot_required, output_tail, reboot_at?}` — `kiosk_rollout_tick` z něj čte výsledek OS
aktualizace (`kind='system'`, `state='done'`, `finished_at`). Velín: řádek „Aktualizace: čeká na klid / probíhá / selhalo“
(`BranchRpiZones.jsx`), tabulka jednotek (`FleetUpdates.jsx`). `health.sys` OS pole viz §17.

## 15. Události → Supabase

`kiosk_log_open(door_id, kind, booking_id, success, detail)` pro: ACCESS_GRANTED,
DOOR_OPENED, DOOR_CLOSED, SESSION_COMPLETED, OPEN_TIMEOUT, FORCED_OPEN (success=false — **2026-09-27:** DB trigger
`trg_kiosk_alert_from_door_event` z něj založí řádek `kiosk_alerts` → Velín v reálném čase: Dashboard, badge „Pobočky“, zvonek,
řádek pobočky, tab Samoobsluha; DOOR_CLOSED téže zóny doplní `closed_at`; poplach zmizí až ručním „Potvrdit“),
PIN_INVALID (kind='invalid', success=false, detail.code_masked),
PROTOCOL_SHOWN (2026-09-25, §28: `kind` = `code_kind` = `kind_origin` položky motorcycle|accessories, `booking_id`, `zone`/`door_id`/
`box_number` zóny položky, success=true, extra `detail {source:'kiosk', then_open: bool}` — jen při PRVNÍM zobrazení položky
protokolu (`shown_logged`), ne při každém dalším kódu; DB trigger `_handover_from_door_event` z něj nastaví
`bookings.handover_protocol_prompted_at` + push do appky; Velín ho v seznamech popisuje „Zobrazen protokol“ a NEpočítá jako
otevření). ACCESS_DENIED (success=false, warn) navíc z `handover_submit.open_zone`, když se kóje po podpisu neotevře
(`detail {source, reason}`), a od 2026-09-28 ze zámku přejímky (`controller_codes.submit_code`: platný zákaznický kód JINÉ
rezervace, než která právě zavřela šatnu — `code_kind` = druh kódu, `booking_id` odmítnuté rezervace, `detail {source,
reason:'handover_in_progress', locked_booking_id, offline}`; bez lockoutu) a od 2026-10-01 z výdeje až od 12:00 (§31: level info,
`code_kind` = druh kódu, `booking_id`, `detail {source, reason:'pickup_too_early', release_at, booking_id, kind, offline}`; bez
lockoutu); PIN_INVALID (`code_kind='invalid'`, `detail {source, code_masked, error:'code_mismatch'}`) a
PIN_LOCKOUT z ověření kódu motorky v overlayi protokolu (`_verify_code`). `detail` vždy
`{"event":<EventKind>, "zone":n, "box_number":.., "source":..}` + extra.
`kiosk_log_event(level, source, message, detail)` pro: IO_OFFLINE/IO_ONLINE (warn/info,
source 'modbus'|'shelly'), SESSION_OVERTIME(+ALERT) (warn 'zone'), CONTACT_FAULT (error),
PIN_LOCKOUT (warn 'pin'), STARTUP (info 'controller', verze + problémy konfigurace),
LTE_RESET/REBOOT (warn 'lte', posílá health přes controller), **LTE_MODE (2026-09-26: přepnutí režimu modemu QMI↔RNDIS — automaticky z health `actions mode_rndis|mode_qmi`, nebo ručně `commands.lte_mode`)**, **NET_FIX (2026-09-26: health odstranil cizí výchozí trasu přes eth0 — internet jen LTE; `actions route_fix`)**, CONTACT_TEST (výsledek testu kontaktu z Velína, 2026-09-26), **INTERNET_DOWN (error) / INTERNET_UP (warn, `detail.duration_s`) — přechod `health.internet` (2026-09-26; webserver `_internet_transition`, i první hlášení False po startu; outbox doručí po obnově)**, CONFIG_PROBLEM (error 'config'),
PROTOCOL_SIGNED (info 'protocol'; `booking_id` a `zone` = pole Eventu, `code_kind='motorcycle'`, detail `{source, signature_bytes,
stored}` — podpis na displeji přijat; `stored=false` = zápis do `protocol_queue` selhal (disk), zkouší se aspoň odeslat hned) a
PROTOCOL_UPLOAD_FAILED (error 'protocol', `booking_id` pole Eventu, detail `{source:'protocol_queue', error, booking_id,
signature_bytes}` — edge podpis TRVALE odmítla (4xx mimo 404/408/429), položka zůstává `failed` v `protocol_queue`; nikdy
neobsahuje PNG podpisu). Žádný klíč `attempts`/`status` v detailu není.
**2026-09-29 (§30):** ACCESS_GRANTED kódu motorky nese v detailu `odometer_phase` (`out` převzetí / vyjetí, `in` vrácení / kód po
vrácení; server z posledního z nich odvozuje `last_open_phase`) a u vrácení `odometer_km` + `odometer_reading_id`.
`kiosk_log_event` source `odometer`: ODOMETER_RECORDED (info; `booking_id`, `zone`; detail `{source, reading_id, km, unit, min, max,
days, offline, stored}` — `stored=false` + level error = zápis do fronty selhal, kóje se přesto otevře), ODOMETER_REJECTED (warn;
zákazník zadal hodnotu mimo rozsah / nečíslo — kóje zavřená; detail `{source, reason, value (≤ 12 zn.), min, max, days, unit,
offline}`), ODOMETER_UPLOAD_FAILED (error; RPC trvale odmítla; detail `{source:'odometer_queue', error, reading_id, booking_id, km}`),
ODOMETER_DISPUTED (warn; server čtení uložil jako sporné — mimo jeho rozsah, bez zápisu do rezervace; detail `{…, reason}`).

**2026-10-06 (1.2.8, §32) — `branch_door_events.detail` (kiosk_log_open), tabulka událostí.** Vše aditivní; dosavadní klíče
(`event`, `zone`, `box_number`, `source`, `odometer_*`, `late_open`, `overtime`, `reason`…) nemění význam, `odometer_km` zůstává JEN
v ACCESS_GRANTED a server dál bere `last_open_phase` jen z ACCESS_GRANTED.

| `detail.event` | `kind` / `booking_id` | `success` | `ts` | `session_id` | `odometer_phase` / `odometer_reading_id` | další |
|---|---|---|---|---|---|---|
| ACCESS_GRANTED | kód / rezervace (temp: null) | true | ano | nový (32 hex) | z grantu (kód motorky s rezervací) | `music*`, `light_failed?`, `odometer_km?`, temp: `temp: true`, `temp_code_id?`; nouzové servisní: `emergency…`, BEZ session (server ho do sledování vrácení ani párování nebere) |
| DOOR_OPENED | relace | true | ano | relace | jako grant relace | `late_open?` (pozdní otevření = TÁŽ relace); znovuotevření v potvrzovacím okně = táž relace (server: zaparkované vrácení fáze `in` → `returning`, čeká na další zavření) |
| DOOR_CLOSED | relace | true | ano | relace | jako grant relace | — (po odeznění poruchy: bez rezervace, bez session) |
| SESSION_COMPLETED | relace | true | ano | relace | jako grant relace | `overtime` |
| OPEN_TIMEOUT | relace | false | ano | relace | jako grant relace | — (server: opakovaný kód motorky po zaparkování bez otevření → řádek zpět `parked`) |
| FORCED_OPEN | `unknown` / null | false | ano | — | — | `reason` |
| ACCESS_DENIED, PIN_INVALID, PROTOCOL_SHOWN | viz výše | false/false/true | ano | — | — | `reason` (nově `returned`, §32) |
| GEAR_RETURN_CONFIRMED (1.3.0, §33) | `accessories` / rezervace výbavy, `door_id` šatny | true | ano (= čas potvrzení) | relace návštěvy šatny | — | `source:'kiosk'`, `offline`, `closed_ts` (zavření šatny té návštěvy, ISO ms) |

`ts` = `Event.ts` (vznik události na jednotce, ISO 8601 UTC s ms, `2026-10-06T16:42:05.123+00:00`) — i u události doručené
z outboxu po výpadku; server ho validuje proti času příjmu (neparsovatelné / > `created_at`+5 min / < `created_at`−30 dní →
`created_at`, `_kiosk_event_ts`). `session_id` = `uuid4().hex` při každém úspěšném grantu (zákaznický kód, servisní otevření,
kóje po podpisu protokolu). Jednotka ≤ 1.2.7 nic z toho neposílá — server páruje zavření s posledním (nenouzovým) ACCESS_GRANTED
rezervace (§32). ACCESS_GRANTED krátkodobého kódu (`booking_id` null, kóje motorky) přepne zaparkované vrácení té kóje na `out`
(§32). `kiosk_log_event` (kiosk_logs) beze změny.

Limity na straně DB (`20260910e_kiosk_log_guards.sql`, obě RPC jsou void — jednotka nic neopakuje):
`kiosk_log_event` zahodí záznamy nad **120 / zařízení / minutu** a `detail` > 64 KiB nahradí
`{truncated:true,size}` (detail události má stovky bajtů — bouři událostí řeší jednotka, ne DB);
`kiosk_log_open` uloží `door_id` jen z pobočky zařízení, jinak `door_id=NULL` +
`detail.door_mismatch=true` (+`detail.door_id`). `kiosk_logs` se v DB mažou po 90 dnech
(pg_cron `kiosk-logs-retention`), `branch_door_events` (audit) zůstávají. `kiosk_report_diagnostics`
vrací při chybě INSERTu `error:'insert_failed'` (ne SQLERRM) — outbox položku zahodí (§9 `flush_outbox`).

## 16. `webserver.py` + `ui/`

aiohttp na `local.web.host:port` (default 127.0.0.1:8080):
- `GET /` → `ui/index.html`; `GET /static/{file}` → `ui/`.
- `GET /api/state` → `ctrl.snapshot()` + `paired`, `device_id`, `timings` (blok `security {mask_pin_on_screen, pin_length}` od
  2026-09-11 ODSTRANĚN — kód na displeji je viditelný).
- `WS /ws` → po připojení a poté každou 1 s (nebo při změně) pošle `{"type":"state","state":<snapshot>}`.
- `POST /api/pin {"code", "odometer"?}` → `ctrl.submit_code(code, "ui")`; `odometer` (2026-09-29, §30; text nebo celé číslo,
  jiný typ → 400 `bad_odometer`) → `submit_code(code, "ui", odometer=str(odometer))`. Odpovědi navíc `odometer_required` /
  `odometer_invalid` (+ `reason`) s `odometer {unit, hint, min, max, days, zone}` a úspěch s `odometer {km, unit}`.
- `POST /api/service/open {"service_token","door_id"|"zone"}` → `ctrl.service_open`.
- `POST /api/service/music {"service_token","zone","on":bool}`.
- `POST /api/service/light {"service_token","zone","on":bool}`.
  Zóna venku (2026-09-11; `zone == hw.outdoor.zone` a venek nastaven — `webserver_service.outdoor_for`): `light` → `ctrl.outdoor.
  set_light(on)` → `{ok, zone, on, error: null|"light_failed"}`; `music` `on:true` → multi `audio.play_channel("outdoor")` → `{ok, on,
  zone, error: null|"audio_failed"}`, `on:false` → `stop_channel("outdoor")` → `{ok:true, on:false, zone}`; selector → `{ok:false,
  on:false, zone, error:"outdoor_requires_multi"}`; nenastavený venek → 404 `zone_not_found` (nikdy reproduktor kóje).
- `POST /api/service/all_off {"service_token"}`.
- `POST /api/service/pair {"device_id","device_token"}` → `api.validate_pairing`; OK → `storage.kv_set('device_id'/'device_token')`, `api.set_device`, `ctrl.resync()`; bez tokenu povoleno JEN když zařízení není spárované.
- `POST /api/service/restart {"service_token"}` → `os._exit(0)`.
- `POST /api/health {…}` (jen 127.0.0.1) → `ctrl.health = payload`.
- `GET /api/events?limit=` → `storage.events_recent`.
- `GET /api/diagnostics[?report=0]` (jen 127.0.0.1) → `{ok, status: diagnostics.status(), report: poslední report|null}`.
- `POST /api/diagnostics/run {"service_token"} | {"code"}` + volitelné `"mode": "full"|"network"` (jiné/chybí → full)
  → spustí diagnostiku pobočky (§24); service_token → `diagnostics.start('service_panel', mode=…)`; `code` jde přes
  `controller_codes.submit_code(ctrl, code, "diag_ui", diagnostics_only=True)` s hintem `diagnostics.pending_mode = mode`
  (ve `finally` vždy `None`): lokální diagnostický kód, servisní heslo s účelem `diagnostics` nebo běžné servisní heslo
  (spustí JEN diagnostiku, bez servisního tokenu); zákaznický PIN/kód rezervace je tu `invalid_code` a počítá se do
  lockoutu; neplatný → 403 `{ok:false, error, message, locked_until}`. Od 2026-10-05 (1.2.5) lockout NEblokuje lokální
  diagnostický kód, servisní heslo ani pevné servisní kódy <prefix>A–H — projdou a lockout zruší (`PinGuard.clear`, PIN_LOCKOUT
  info `detail {source, cleared, via}`); dřív technik u zablokovaného displeje 15 min nic nezadal. Odpověď `{ok, started, id, mode}` / `{ok:false, error:'already_running', id, mode}`.
- **Předávací protokol (2026-09-25, §28; bez service_token — zákazník):** `POST /api/protocol/submit {"booking_id","code"?,"form",
  "signature"}` (`signature` = PNG data-URL ≤ 150 kB dekódovaných bajtů; `form` = `{mileage, accessories[], moto_equipment[]}` —
  **2026-09-28** `moto_equipment` = 5 pevných položek výbavy motorky `[{key: phone_holder_key|disc_lock|accident_form|first_aid_kit|
  reflective_vest, qty (vesta 2), checked}]`, od 2026-10-02 kiosk posílá vždy všechny s `checked:true` (jen informace, bez zaškrtávání); `accessories[]`
  od 2026-10-05 `{key, who, field, size, checked}` s `checked:false` = nepřevzato (chip „✕ Neberu“, `size` = původní z rezervace; §28); od 1.2.5 navíc převzaté
  položky, které rezervace nemá (`{…, checked:true, added:true}`) a `form.gear_add: true` (výbava navíc, §28); edge `submit-handover-protocol`
  je u staršího buildu bez pole doplní jako předané) → `handover.submit(bid, form, signature, code, source='ui')`
  → `{ok, status: 'saved'|'queued'|'already_filled'|null, opened: {zone, kind, message}|null, error: null|…, locked_until?}`.
  `ok:false` (nic se neuložilo, `status:null`): `not_pending` (položka neexistuje / není stage protocol / `ctrl.handover` chybí),
  `in_progress` (podpis téže rezervace právě běží), `missing_signature` (chybí / není čistá PNG data-URL), `signature_too_large`,
  `code_mismatch` (bez platného `then_open` je `code` povinný: kód motorky TÉŽE rezervace = identita podepisujícího; cizí/neplatný
  kód → `PinGuard.register_failure` jako neplatný kód, vlastní kód šatny téže rezervace se netrestá), `locked` (+ `locked_until`;
  PIN lockout — kód se vůbec neověřuje), `storage_failed` (zápis do `protocol_queue` selhal A odeslání neprošlo — podpis se nevydá).
  `ok:true` (podpis uložen ve frontě / odeslán): `status` `saved` (edge přijala) | `already_filled` (podepsáno mezitím jinde) |
  `queued` (síť/5xx — pošle `protocol_loop`; **i trvalé 4xx hned po podpisu** — položka je `failed[]`, kóje se přesto otevře =
  fail-open, Velín badge); `opened` jen když platil `then_open`; `error` = důvod, proč se kóje po podpisu neotevřela
  (`zone_not_configured`|`busy`|`door_open`|`lock_failed`|`io_offline`|`fault` z `grant_access`) — protokol JE podepsán, UI
  „zadejte kód motorky znovu“ (další kód projde).
  `POST /api/protocol/dismiss {"booking_id"}` → `handover.dismiss` (tlačítko „Zpět“) → `{ok:true, dismissed: bool}`;
  `POST /api/protocol/touch {"booking_id"}` → `handover.touch` (UI throttle 5 s; prodlužuje `expires_at`) → `{ok:true, active: bool}`
  (false = položka není viditelná). Všechny tři: chybějící/prázdné `booking_id` → 400 `missing_booking_id`.
  `POST /api/gear/return {"booking_id", "answer": "yes"|"no"}` (1.3.0, §33; `handover_gear.http_return`, zákazník bez tokenu)
  → `{ok, confirmed, error}`: `yes` = GEAR_RETURN_CONFIRMED (jednou, dotaz se spotřebuje), `no` = nic; dotaz neexistuje / jiná
  rezervace / vypršel → `{ok:false, confirmed:false, error:'not_pending'}`; chybí `booking_id` → 400 `missing_booking_id`,
  jiná odpověď → 400 `bad_answer`.
  Limit těla je GLOBÁLNÍ `client_max_size = BODY_MAX_BYTES = 1 MiB` (webserver.py, všechny endpointy) → aiohttp 413 se pro `/api/*`
  a `/ws` mapuje na `{"ok":false,"error":"body_too_large"}` (404 `not_found`, 405 `method_not_allowed`, jinak `http_error`).
Chybové odpovědi `{"ok":false,"error":"…"}`; neplatný service_token → 403.

UI (`ui/index.html`, `ui/app.js`, `ui/style.css` + `ui/style-overlays.css`, `ui/i18n.js`, `ui/keyboard.js`, `ui/panel.js`,
`ui/diag.js` (§24), `ui/shell.js` (§27) a od 2026-09-25 `ui/i18n-handover.js` (skupiny `ho.*`/`g.*` přes `MG.i18n.extend`, načítá se
hned po `i18n.js`), `ui/signature.js` (`MG.Signature`), `ui/handover.js` (`MG.Handover`), `ui/style-handover.css`, od 2026-09-29
`ui/i18n-locker.js`, `ui/i18n-odometer.js`, `ui/odometer.js` (`MG.Odometer`, §30) a `ui/style-odometer.css`, od 2026-10-01
`ui/i18n-pickup.js` (§31), od 2026-10-05 `ui/i18n-codes.js`, od 1.3.0 (§33) `ui/i18n-gear.js` (`hg.*`), `ui/i18n-gear-return.js`
(`gr.*`), `ui/handover-gear.js` (`MG.HandoverGear`) a `ui/style-gear.css` — pořadí `<script>` v `index.html`: i18n, i18n-handover,
i18n-locker, i18n-odometer, i18n-pickup, i18n-codes, i18n-gear, i18n-gear-return, keyboard, signature, panel, diag, shell,
handover-gear, handover, odometer, app; vanilla JS,
žádné CDN, offline). **Redesign 2026-09-10 pro široký nízký dotykový displej:** rozložení **100vw × 100vh, responzivní** —
žádné pevné 1920×1080 ani `fit()` transformace (ověřeno 1920×1080, 2560×1080, 1920×720, 3840×1080, 1280×400; nic se
nepřekrývá). **Světlé téma MotoGo24** v barvách webu/appky (zelená #74FB71, tmavá #1A2E22, pozadí #F1FAF7…); technické
overlaye (servisní panel, setup, diagnostika) zůstávají tmavé, ale responzivní (`style-overlays.css`). **Hlavička:** logo
`ui/logo-light.svg` (emblém MG + „MOTO GO 24“), lišta 8 jazyků VŽDY viditelná (`i18n.js` `LANGS`: CS/EN/DE/ES/FR/NL/PL/UK, návrat do CS po
nečinnosti), **název pobočky VÝHRADNĚ z Velína** (`snapshot().branch_name` = `branches.name`; bez něj je místo prázdné —
žádný automatický text) + tečka online. **Tělo ve třech sloupcích:** (1) výzva „Zadejte přístupový kód“ + vysvětlivky
`hint1` „Kód najdete v aplikaci MotoGo24 — v detailu rezervace a ve zprávách — nebo v potvrzovacím e‑mailu.“ / `hint2`
(2026-10-23, 1.3.0) „Berete si oblečení? Nejdřív kód šatny, pak kód motorky (bez motorky stačí kód šatny). Vlastní
výbava? Rovnou kód motorky.“ (délku na nízkém displeji kontrolovat — de/uk nejdelší) + pole kódu (znaky VIDITELNÉ — rozhodnutí
2026-09-11: žádné maskování tečkami, `masked()` z `app.js` odstraněno; platí pro kód rezervace, servisní heslo i diagnostický kód
z hlavní klávesnice) + upozornění zóny; (2) klávesnice — rozměr kláves se počítá z kontejneru (CSS container query,
`--k`), numerická i QWERTY (tlačítko „ABC“ pro servisní hesla) se nikdy nepřekrývají, klávesy ≥ 48 px, ⌫, Smazat, OK;
(3) dlaždice zón na zákaznické obrazovce od 2026-09-26 NEJSOU (`#zones` odstraněn, `renderTiles` bez prvku nic nekreslí; stav zón kreslí servisní panel `panel.js` a Velín).
Texty `hint1/hint2/okAcc/acc` jsou ve všech 8 jazycích (`i18n.js`); `MG.i18n.signal(sig)` = český popis signálu pro
servisní panel; `MG.__debug` = neškodný hook (`toggleKeyboard/setLang/applyState/showStatus/hideStatus`) pro screenshot
harness. Timeout zadávání `pin_entry_timeout_s` (vymaže vstup). Overlay stavů (working/success/error, auto-hide 6 s):
„Ověřuji kód…“, úspěch (2026-09-27, zadání majitele — displej říká KAM jít; skládá se lokálně ve všech 8 jazycích přes
`successTitle`/`successSubtitle(kind, name, z)`, česká `message` ze serveru se u úspěchu použije jen bez známé zóny): kóje titulek
`openedBox` „Dveře č. N otevřeny“ + `okBox` „Běžte ke dveřím č. N.“ (N = `box_number`, bez něj číslo zóny), šatna `openedAcc`
„Šatna otevřena“ + `okAcc` „Vemte za kliku.“ — od 1.2.3 (2026-10-04) se známou zónou s číslem dveří (`MG.i18n.doorNo`, u šatny
číslo zóny): `lk.opened` „Šatna otevřena — dveře č. N“ + `lk.go` „Běžte ke dveřím č. N a vemte za kliku.“, modální hláška
`#wd-title` = `MG.i18n.wardrobeTitle(z)` → `lk.close` „Šatna — dveře č. N: vezměte si výbavu a zavřete dveře“ (8 jazyků,
`i18n-locker.js`); servisní otevření „Otevřeno“ + název; „Neplatný kód“, „Zkuste to prosím znovu nebo
kontaktujte podporu: +420 774 256 271.“.
**Vedený tok šatna → protokol → motorka (2026-09-25, §28):** hláška šatny `#wardrobe` (od 2026-09-28 MODÁLNÍ přes celý displej,
světlá karta, z-index 42 = nad `#status` 40, pod `#handover` 45; dřív nemodální pruh `#wardrobe-hint`) se kreslí ze `st.zones` —
zóna `kind: accessories` ve stavu `DOOR_OPEN` s `booking_id` (servisní otevření `booking_id` nemá → nic) → `ho.close`/`ho.closeSub`
(„Šatna: vezměte si výbavu a zavřete dveře“ / „Předávací protokol se zobrazí po zavření dveří.“) + vlastní lišta jazyků
(`#wd-lang`, `MG.i18n.renderBar` — hlavička je pod overlayem); zmizí až se stavem zóny (dveře zavřeny → CLOSED_CONFIRMATION),
nejde zavřít dotykem ani Esc, fyzické klávesy polyká (`app.js` `wardrobeUp()`). Pruh `#handover-lock` (NEmodální, nad polem kódu,
styl `.flow-hint` s 🔒) se kreslí ze `st.handover.lock` (§14), jen když není vidět hláška šatny ani protokol: `ho.lockTitle` /
`ho.lockSub` („Probíhá přejímka — kód motorky zadá zákazník, který právě zavřel šatnu“ / „Ostatní zákazníci: počkejte prosím, až
dokončí převzetí.“); klávesnice zůstává aktivní (servisní hesla, vlastní kódy zamčené rezervace). Cizí kód → `/api/pin`
`error: 'handover_in_progress'` → `#status` `et.handover_in_progress` / `es.handover_in_progress` (česky `message` ze serveru).
Výzva „nejdřív šatna“ (2026-09-29): `/api/pin` `error: 'locker_first'` → `#status` `et.locker_first` / `es.locker_first` z nového
`ui/i18n-locker.js` (8 jazyků, `MG.i18n.extend`, načítá se hned po `i18n-handover.js`; česky `message` ze serveru).
Stav tachometru při vrácení (2026-09-29, §30): `/api/pin` `error: 'odometer_required'` → app.js `hideStatus()` +
`MG.Odometer.open(code, res)` (`ui/odometer.js`) — modální `#odometer` (z-index 46, `style-odometer.css`): titulek `od.title` /
`od.titleMh`, `od.intro(Mh)`, název kóje, pole km (číslice formátované dle jazyka + jednotka; prázdné = šedý placeholder
`hint` + jednotka = poslední známý stav), řádek `od.last`, číselník `MG.Keyboard` `pin` (max 7 číslic, bez úvodní nuly), Zpět
(`ho.back`) / Potvrdit (`od.confirm`), spinner `od.saving`, odpočet `ho.autoClose*` z `timings.odometer_idle_s` (UI; vypršení =
zavřít a zapomenout kód). Potvrdit → `/api/pin {code, odometer}`: ok → `#status` successTitle + successSubtitle + `od.saved`;
`odometer_invalid` → overlay zůstává, `od.tooLow {min,u}` / `od.tooHigh {max,u}` / `od.notNumber` + `od.help`; jiná chyba →
zavřít + `#status` jako app.js. Kód drží JEN `odometer.js` v paměti. Fyzická klávesnice: terminál > diagnostika > setup >
**#odometer** > protokol > šatna. Texty `ui/i18n-odometer.js` (8 jazyků, skupina `od` + `et/es.odometer_required|invalid`),
načítá se po `i18n-locker.js`; skripty `…, handover.js, odometer.js, app.js`.
Výdej až od 12:00 (2026-10-01, §31): `/api/pin` `error: 'pickup_too_early'` + `release_at` → app.js `MG.i18n.pickup(release_at)`
→ `#status` (error) titulek `et.pickup_too_early` + text `es.pickup_too_early` se slotem `{w}` = `pk.today` „dnes od {t} (za {m} min)“ /
`pk.day` „{d} od {t}“ / `pk.any` (bez `release_at`); čas `{t}`, datum `{d}` a „dnes“ VŽDY přes `Intl.DateTimeFormat` s `timeZone:
'Europe/Prague'`; skládá se lokálně ve všech 8 jazycích (i česky — `message` serveru se nepoužije); auto-hide `PICKUP_HIDE_MS` = 25 s
(`showStatus(kind, title, sub, dismissable, hideMs)`), klepnutím zavřít. `ui/i18n-pickup.js` (`MG.i18n.extend` + `MG.i18n.pickup`)
přepisuje `MG.i18n.errorSubtitle` tak, že u `pickup_too_early` bere 2. argument jako `release_at` (obecné cesty nikdy neukážou `{w}`).
`ui/handover.js`: `submit` → `error: 'pickup_too_early'` → patička `#ho-msg` = titulek + text (`S.msg = {pickup: release_at}`,
minuty ubíhají v `tickTimer`), podpis se neuložil, overlay zůstává.
Kód, který existuje, ale teď neplatí (2026-10-05, `kiosk_resolve_code` `{ok:false, error:'invalid_code', reason}` — zpětně
kompatibilní, starší jednotka hlásí „neplatný“): `reason` `replaced` (i starší `replaced:true`) | `revoked` | `not_yet_valid` |
`expired` → `/api/pin` `error` `code_replaced` | `code_revoked` | `code_not_yet_valid` | `code_expired` (`RPC_REASON_ERRORS`);
**od 1.2.7** navíc příznak `no_gear: true` (jen s `reason:'revoked'`; kód ŠATNY stažený, protože rezervace nemá vybranou
výbavu — SQL `20261005g`/`20261005j`) → `error: 'code_no_gear'`. Neznámý `reason` = `invalid_code`. Vše BEZ PIN lockoutu
(`KNOWN_CODE_ERRORS`, §12) → `#status` (error) titulek `et.<error>` + text `es.<error>` (slot `{s}` = telefon podpory) z
`ui/i18n-codes.js` (8 jazyků, `MG.i18n.extend`, načítá se po `i18n-pickup.js`; česky `message` jednotky); `code_no_gear`:
`et` „Šatnu nepotřebujete“, `es` „Rezervace nemá zapůjčenou výbavu — šatnu nepotřebujete. Zadejte kód k motorce.“
Overlay `#handover` (modální, z-index mezi `#status` a `#service`; modul `MG.Handover` v `ui/handover.js`: `init({post, showStatus, getState})`, `onState(st)`,
`rerender()`, `isVisible()`, `keys` pro fyzickou klávesnici; podpis `MG.Signature.create(el, {onStroke})` v `ui/signature.js`)
se kreslí ze `st.handover.active` (§14): hlavička (`data`; popisky `ho.customer`/`ho.moto`/`ho.period`), řádky výbavy (ikona/název `g.helmet…gloves`,
`ho.rider`/`ho.passenger`, chipy velikostí z `active.sizes[key]` s předvybranou `size`, na konci řady chip `✕ ho.notTaking` (2026-10-05, přepínač: `S.taken[gid]=false`
→ řádek `.ho-row.off`, chip `.ho-chip.skip.on`; klepnutí na velikost → `taken=true`; stav `S.picks`/`S.taken` je klíčovaný identitou položky `gid = field || who:key`, NE indexem — `sync()` při změně `data.gear` (jednotka ho obnovuje ze sync `reconcile`, Velín mohl položku přidat) nové položky doplní jako převzaté a překreslí; stav přežije `rerender()`). **Od 1.2.5 (2026-10-05) výbava NAVÍC:** má-li zákazník přístup do šatny (`active.kind === 'accessories'` = protokol po zavření šatny, nebo rezervace s objednanou výbavou), krok 1 ukáže VŠECHNY druhy výbavy (řidič 5 + spolujezdec 5; `active.is_child` = jen řidič) — objednané předvybrané, ostatní ztlumené (`.ho-row.extra`, čárkovaný rámeček) a nepřevzaté, dokud zákazník nevybere velikost (pak převzato navíc, ✕ volbu vrátí); `S.bk[gid]` drží objednaná/navíc, aby resync (Velín položku přidal) nikdy neudělal z nově objednané položky odebrání. Protokol, který vznikl zavřením šatny (`kind`/`kind_origin` accessories) a nemá objednanou výbavu, pustí „Pokračovat“ až po výběru aspoň jedné velikosti (`ho.pickTaken`, `needsPick`) — i po „Zpět“/nečinnosti a návratu kódem motorky: položka zůstává nevyřízená a drží `kind_origin` accessories (od 1.2.5), únik „Zpět + kód motorky“ tedy NEexistuje. Od 2026-10-05 (SQL `20261005g`) dostane kód šatny jen rezervace s vybranou výbavou (`_booking_needs_locker`: velikost helmy/bundy/kalhot/rukavic řidiče bez „vlastní výbavy“, boty řidiče nebo cokoli spolujezdce; navíc ZAPLACENÁ výbava v `booking_extras` i bez velikosti — web ji do 2026-10-05 dovolil zaplatit s „vyzkoušíte na místě“), takže krok 1 po šatně má objednané položky předvybrané; povinný výběr nastane jen u zaplacené výbavy bez velikosti (zákazník vybere, co si vzal — edge velikost zapíše) a jako pojistka (výbava z rezervace odebrána až po otevření šatny). Kdo šatnu neotevřel (rovnou kód motorky, `kind_origin` motorcycle), má s `needs_locker` / objednanou výbavou výbavu navíc jen nabídnutou a pokračuje bez výběru. Bez zapůjčené výbavy a bez šatny `ho.noGear` v kroku 2 nad výbavou motorky — `#ho-own-gear`) + **vždy** skupina
„Výbava motorky“ (2026-09-28, zadání majitele: `ho.motoGear`, poznámka `ho.motoGearNote` „Najdete ji v motorce — v kufru nebo v tankvaku…“,
řádky `me.*` = klíč k držáku mobilu, kotoučový zámek, záznam o nehodě, lékárnička, 2× reflexní vesta; **od 2026-10-02 jen informativně,
bez zaškrtávání** — `form.moto_equipment[]` jde vždy celé s `checked:true`). **Od 2026-10-02 je protokol ve 2 krocích** (štítek
`ho.step` „Krok {n} ze {t}“): krok 1 = velikosti zapůjčené výbavy (`ho.intro`, tlačítko `ho.next` „Pokračovat“), krok 2 = výbava motorky
(info) + podpis + kód motorky; „Zpět“ v kroku 2 vrací na krok 1 (podpis zůstává), v kroku 1 zavře overlay; bez zapůjčené výbavy
rovnou krok 2 (bez štítku); Enter = další krok / potvrdit. Podpisový canvas
(Pointer Events; export do pomocného canvasu 800×260 px s bílým pozadím → PNG; > 150 kB → zmenšit/odmítnout `ho.sigTooLarge`;
`ho.clear`), pole „Kód motorky“ (`ho.code`/`ho.codeHint`, jen když `needs_code`; numerická klávesnice overlaye; **2026-09-28:** číslice
bez mezer s rozestupem `letter-spacing`, tabulární číslice, placeholder `••••••`, sloupec pole ≥ 200 px — dřív se 6 číslic ořezávalo), „Potvrdit a podepsat“
(`ho.confirm`, disabled bez podpisu / bez kódu / během ukládání), „Zpět“ (`ho.back`; v kroku 2 s výbavou → krok 1 a smaže chybovou hlášku kroku 2, jinak → `/api/protocol/dismiss`). Odpočet výhradně
z `active.expires_at`; každý dotyk → `/api/protocol/touch` (throttle 5 s). Submit: spinner `ho.saving` „Ukládám protokol…“, timeout
60 s; `opened` → `#status` „Dveře č. N otevřeny“ + `ho.doneMoto` „Protokol podepsán.“ + `okBox` „Běžte ke dveřím č. N.“; `saved`/`queued` bez `opened`
→ `#status` `ho.doneTitle` „Protokol potvrzen“ + `ho.done` „Teď zadejte kód motorky.“ (queued = totéž, bez zmínky o offline);
`opened = null` kvůli busy/lock_failed (`error` v odpovědi) → `ho.doneTitle` + `ho.doneNoOpen` „Kóji se nepodařilo otevřít — zadejte
kód motorky znovu.“; `code_mismatch`/`signature_too_large`/`in_progress`/`locked` → text v overlayi (`ho.codeMismatch`/
`ho.sigTooLarge`/`ho.inProgress`/`et.locked`); `storage_failed` → overlay pryč + `#status` `et.protocol_failed` + `ho.retryCode`;
timeout/síť → `ho.failed` v overlayi (běží-li podle snapshotu `saving`, UI čeká na výsledek ze snapshotu). Toast DONE ze
snapshotu (`stage:'done'`) = `ho.doneTitle` + `ho.done`; odpočet overlaye `ho.autoClose` „Zavře se za {s} s“. `submit()` hlavního
kódu: `error === 'protocol_required'` → `#status` se NEzobrazuje (overlay přijde přes WS ≤ 0,2 s); jen když do 1,5 s nepřijde
`handover.active` → `et.protocol_required` / `es.protocol_required` (žádný klíč `ho.first` neexistuje). Auto-hide `#status` ani
`LANG_IDLE` (návrat do CS) overlay nesmí rozbít; jazyk overlaye = aktuální jazyk UI (`MG.Handover.rerender()`).
Klíče i18n v 8 jazycích — `i18n.js`: `hint2`, `okAcc`, `et.protocol_required`, `es.protocol_required`, `et.protocol_failed`,
`et.handover_in_progress`, `es.handover_in_progress` (2026-09-28);
`i18n-handover.js` (`ho.*`): `close`, `closeSub`, `lockTitle`, `lockSub` (2026-09-28), `title` „Předávací protokol“, `intro`, `customer`, `moto`, `period`, `rider`,
`passenger`, `size`, `noGear`, `sign`, `signHint`, `clear`, `code` „Kód motorky“, `codeHint` „Potvrďte podpis kódem motorky z aplikace
nebo e-mailu“, `confirm` „Potvrdit a podepsat“, `back`, `saving`, `doneTitle`, `done`, `doneMoto`, `doneNoOpen`, `autoClose`,
`codeMismatch`, `sigTooLarge`, `inProgress`, `failed`, `retryCode`, `motoGear`, `motoGearNote` (2026-09-28), `next`, `step` (2026-10-02); `g.*`: `helmet/jacket/pants/boots/gloves`;
`me.*` (2026-09-28): `phone_holder_key/disc_lock/accident_form/first_aid_kit/reflective_vest`.
Servisní panel (jen po servisním heslu):
mřížka zón (stav, dveře, signál, tlačítka Otevřít/Světlo/Hudba — hrající = `audio.playing_zones` / `zone.music`), Vše
vypnout, stav zařízení (online, ID, verze, moduly, LTE), Přepárovat (formulář), Restart. Setup obrazovka když není
spárováno. Při ztrátě WS → reconnect + banner „Řídicí jednotka nedostupná“. Fyzická klávesnice (numpad) funguje také.
**Diagnostika pobočky** (`ui/diag.js`,
overlay `#diag`, z-index nad setupem): otevře se po diagnostickém kódu z hlavní klávesnice (`/api/pin` →
`kind: "diagnostics"`), tlačítkem „🔍 Diagnostika pobočky (kód z config.yaml)“ na setup obrazovce (zadání kódu
textovou klávesnicí → `/api/diagnostics/run`) nebo ze servisního panelu „🔍 Diagnostika pobočky“ (service_token);
vše `mode: 'full'`. Zobrazuje průběh (`snapshot().diagnostics`: krok, n/m, s) a po dokončení report z
`GET /api/diagnostics`: souhrn („✔ Pobočka/Síť je v pořádku“ / „⚠ N problémů, M varování“ + režim, zóny OK x/y,
moduly, LAN, kontrol, seznam problémů), sekce **Protokol** (za každou sekci `protocol` badge stavu + tabulka
Kontrola | Stav | Zjištění | Co s tím; hint jen u warn/fail), pak detail (systém, rozhraní/brány/DNS, LTE, internet,
Velín, konfigurovaná zařízení, hosty v LAN, ARP, **Zóny a periferie** (stav, dveře, kontakt z modulu, test
světlo/signál/audio, zámek, Shelly, problémy), **Napájení (FV)**, **Kamery**, **Software**, kroky); starší report bez
`protocol` = jen detail. „↻ Spustit znovu“ = full; hláška „Diagnostika spuštěna — trvá 1–4 min.“

## 17. `health.py`

```python
class HealthMonitor:
    def __init__(self, cfg: HealthCfg, controller_url: str = "http://127.0.0.1:8080") -> None
    async def run(self) -> None   # smyčka každých cfg.check_interval_s (30):
        # internet = HTTP GET cfg.probe_url (timeout 8 s) ; LTE info: `mmcli -m any -J` (signal/operator/state), `nmcli -t -f GENERAL.STATE dev show <iface>`;
        # sys: /sys/class/thermal/thermal_zone0/temp, `vcgencmd get_throttled`, shutil.disk_usage('/'), /proc/meminfo, os.getloadavg(), /proc/uptime ;
        #      OS (2026-09-10): /run/reboot-required, PRETTY_NAME z /etc/os-release, os.uname().release, mtime /var/lib/apt/periodic/upgrade-stamp
        # politika (2026-09-20): failures>=cfg.reconnect_after (3) → `nmcli con up <cfg.nm_connection>` ; reconnect_failures>=cfg.usb_reset_after (2) → nejdřív `sudo mmcli -m any --reset`, pak `sudo <cfg.usb_reset_script>` (bez argumentů; VID:PID bere skript z `/etc/motogo/modem_vidpid`) ; SIM locked/missing → `lte.error`, politika se přeskočí ;
        # modem chybí v MM, ale na USB je (`modem_gone`) → reconnecty se PŘESKOČÍ a po cfg.missing_modem_after (2) sondách jde rovnou usb_reset ; po každé akci cooldown cfg.action_cooldown_s (120 s), kdy se jen sonduje ;
        # dále >= cfg.reboot_after (3 USB resety bez úspěchu) a uptime > cfg.min_uptime_before_reboot_s (1800) → `sudo systemctl reboot`
        # I/O síť (2026-09-20): lan_state() — cfg.lan_interface (eth0) musí mít IPv4; `no_address` (link je, adresa ne)
        #      → `sudo nmcli -w 20 con up <cfg.lan_connection>` nejvýš 1× za cfg.lan_recover_s (300; 0 = vypnuto),
        #      `no_link` / `missing` = HW závada (kabel, switch, port) — jen se hlásí, nic se nespouští
        # každý cyklus POST controller_url/api/health {internet, lte, lan, sys, ts, actions:[…]} ; sd_notify WATCHDOG=1
def read_cpu_temp() -> float | None ; def read_throttled() -> str | None ; def disk_free_pct(path='/') -> float ; def mem_free_pct() -> float
async def run_cmd(*args, timeout: float = 20) -> tuple[int, str]   # subprocess, nikdy nevyhazuje
```
`HealthCfg` v `config.py` (sekce `health` v config.yaml): `check_interval_s, probe_url,
nm_connection ('motogo-lte'), modem_vid_pid ('1e0e:9001'), usb_reset_script, reconnect_after (3),
usb_reset_after (2), missing_modem_after (2), reboot_after (3), min_uptime_before_reboot_s,
action_cooldown_s (120), usb_reset_timeout_s (180), lte_mode ('qmi'|'rndis'), lte_interface
(prázdné = wwan0/usb0), rndis_auto_after (3), rndis_revert_after_s (1800), lte_mode_script
('/usr/local/sbin/motogo-lte-mode'), lan_connection ('motogo-lan'), lan_interface ('eth0'), lan_recover_s (300)`.

**Režim `rndis` (2026-09-20; od 2026-09-26 nasazeno se samoopravou):** modem je síťová karta, ModemManager
se nevolá vůbec (skript `motogo-lte-mode rndis` ho vypne) — `lte_info_rndis()` čte stav z rozhraní (`usb0`),
`modem_gone` = modem na USB je, ale rozhraní nemá IPv4, a krok `mmcli --reset` se přeskakuje
(`LtePolicy.skip_modem_reset`). Bez tohohle přepínače by `modem_gone` bylo v RNDIS trvale pravdivé a jednotka
by se resetovala dokola. `usbreset-modem.sh` restartuje ModemManager jen když běží; v RNDIS po re-enumeraci
znovu spustí datové spojení (`motogo-lte-rndis start`). **Automatika (`LtePolicy.mode_step`, volá se jen když
`step` nic nevrátil):** v QMI ≥ `rndis_auto_after` USB resetů za 24 h → akce `mode_rndis` (health nejdřív
POSTne payload → událost LTE_MODE, pak `sudo motogo-lte-mode rndis`; skript na konci odloženě restartuje
motogo-health); nejvýš 1× za 24 h (`mode_switch_at/_to` v health.json). V RNDIS po automatickém přepnutí bez
jediné úspěšné sondy ≥ `rndis_revert_after_s` → `mode_qmi`. `lte` payload nese `mode` (config), `usb_mode`
(PID na USB: 9001 qmi / 9011 rndis / None), `mode_auto_after`, `mode_switch_at`, `mode_switch_to`;
`last24h.mode_switch`. Ručně z Velína: příkaz `lte_mode` (karta jednotky „Modem → RNDIS (experimentální)“ / „→ QMI“). **`rndis_auto_after` je od 26. 9. výchozí 0 (automatika vypnutá — modem po přepnutí zmizel z USB, HARDWARE.md).** **`mode_sync` (2026-09-26):** config `lte_mode` ≠ `usb_mode` (`qmi`/`rndis` z PID na USB) po 3 cyklech a mimo cooldown → akce `mode_sync` = `motogo-lte-mode <usb_mode>` (config a služby podle modemu; health POSTne payload → událost LTE_MODE, pak skript, který health restartuje). `other:*`/None → nic. Diagnostika `netlog` navíc sbírá `lte_mode_log`, `lte_rndis_log`, `lte_mode_status`, `usbreset_log`. **LTE se udržuje vždy (2026-09-27):** politika dostává `lte_ok = internet and (žádná jiná výchozí trasa or lte.healthy)` — když internet jde jinou cestou (Wi-Fi při testu) a LTE není zdravé (`modem_gone`/error/bez IPv4/ne connected), obnova modemu běží dál (reconnect → reset → USB reset), jen `reboot` se zahodí; payload `net.internet_via` (dev výchozí trasy), `net.lte_only_recovery`, `lte.healthy`.

**Sondy (2026-09-20):** o „internet down" rozhodují jen `DECIDING_TARGETS` = google `generate_204`
a TCP 1.1.1.1; `probe_url` (Supabase) se měří a hlásí, ale nerozhoduje.

**`health.lte` navíc:** `usb_present` (`health_probe.usb_device_present`, sysfs `/sys/bus/usb/devices`),
`modem_gone` (`modem_gone()` = stav `no_modem`/`unavailable` a zároveň modem NENÍ pryč ze sběrnice),
`modem_resets`, `last24h` = `{reconnect, modem_reset, usb_reset, reboot}` z `LtePolicy.history`
(24 h, max `HISTORY_MAX` 200 položek, persistuje v `health.json`).

**`health.lte` (2026-09-20):** navíc `unlock_required` (mmcli `unlock-required`: `sim-pin`, `sim-puk`, …) a
`unlock_retries` (zbývající pokusy). `lte_error()` je bere PŘED `state` → `sim_locked` / `sim_puk`, takže
politika obnovy stojí i tehdy, když se zamčený modem tváří jako `searching` (po restartu si SIM řekne o PIN).
Protokol diagnostiky má vlastní řádek „Zámek SIM karty“ s radou (`sim_pin` / `sim_puk` v `diag_hints`).

**`health.lan` (NEW 2026-09-20)** = `{interface, state, ipv4, ok, problem, action}` — hlídka I/O sítě.
`problem`: `no_link` (rozhraní bez linku — mrtvý kabel / vypnutý switch / vadný port; software to neopraví,
jen hlásí), `no_address` (link je, ale chybí IPv4 → jednotka nejdřív doplní adresy dispečerem `50-motogo-lan-addr` a pak zkusí `nmcli con up motogo-lan`, `action` =
`lan_up` \| `lan_up_failed`), `missing` (rozhraní neexistuje). `ok=null` = nezjištěno (výpis rozhraní selhal)
— Velín to NEbere jako poruchu. Do logu jde jen ZMĚNA stavu (cyklus běží každých 30 s). Sudoers povoluje
výhradně `nmcli -w 20 con up motogo-lan` a dispečer `50-motogo-lan-addr eth0 manual` (žádné `con down` — to by shodilo funkční LAN). Internet jde VÝHRADNĚ přes GSM modul (2026-09-26; hybrid i „záložní brána kabelem“ z téhož dne zrušeny; **rozhodnutí majitele 2026-09-27: NIKDY kabelem, žádné alternativy neexistují a nenavrhují se**): health každý cyklus `route_state()` — výchozí trasa přes jiné rozhraní než modem (`wwan*`/`usb*`/`ppp*`, `lte_interface`) = cizí → dispečer ji smaže (akce `route_fix`, nejvýš 1×/60 s; payload `net.foreign_default: [dev…]`), a dokud trvá, politika LTE se nekrokuje (výpadek není modemu). Webserver: `route_fix` → událost **NET_FIX** (warn). Payload `net.where` (jen při výpadku): `route` cizí trasa · `no_route` LTE bez výchozí trasy · `modem` modem chybí/bez adresy/chyba · `carrier` lokálně OK, nejde to za modemem — INTERNET_DOWN nese text „kde to vězí“ (`_WHERE_TEXT`). **Síťový canary update.sh** (`scripts/lib/netcanary.sh`): internet OK před síťovými změnami a 3× FAIL po nich → profily NM zpět ze zálohy (`nmcli con reload/up`) + značka `/var/lib/motogo/net_rollback`, kterou controller při startu (`lan_guard.take_rollback_marker`) nahlásí jako NET_FIX (error). HW mapa `network.lan_gateway` se ignoruje (CONFIG_PROBLEM varování; `lan_guard.py` při startu smaže `/var/lib/motogo/lan_gateway`); brána přes eth0 je v diagnostice FAIL (`gateway_eth`). Velín z toho
kreslí červený chip „I/O síť: eth0 bez linku“ (`BranchRpiZones.jsx`), takže je na první pohled vidět rozdíl
mezi vadným modulem a mrtvou cestou ke všem modulům.

**Resync po návratu spojení (2026-09-20):** `controller_loops.resync_on_reconnect()` — jakmile
`api.online` přejde z False na True, heartbeat smyčka hned zavolá `ctrl.resync()`. Offline cache kódů
je tím aktuální do několika sekund po obnovení spojení, ne až dalším `sync_loop` (60 s): požadavek
uživatele „výpadek do 2 minut nesmí být na pobočce poznat, výměna motorky se propíše do 2 minut".

**`/api/state` navíc (2026-09-20):** `code_cache {codes, service_codes, saved_at, age_s}` a `outbox_pending`
— zdálky jinak nebylo poznat, jestli má jednotka při výpadku čím ověřovat kódy. Čte se přes `_safe()`,
takže chybějící metoda ve `Storage` stav neshodí.

`health_probe.sys_metrics()` = `health.sys` `{cpu_temp, throttled, disk_free_pct, mem_free_pct, load1, uptime_s, reboot_required,
os, kernel, last_unattended_at}` — OS pole se čtou jen ze souborů (bez rootu, bez apt): `reboot_required` = existuje
`/run/reboot-required`, `os` = `PRETTY_NAME` z `/etc/os-release`, `kernel` = `os.uname().release`, `last_unattended_at` = ISO mtime
`/var/lib/apt/periodic/upgrade-stamp` (poslední běh unattended-upgrades), jinak `null`. **`/run/reboot-required` na Debianu/RPi OS
nevzniká sám** (píše ho jen ubuntí `update-notifier-common`) — zakládá ho `motogo-sysupdate` (po `full-upgrade`) a hook
`DPkg::Post-Invoke` v `/etc/apt/apt.conf.d/52motogo-unattended` (po každém běhu apt/dpkg vč. unattended-upgrades), když je
v `/lib/modules` nainstalované novější jádro běžící varianty (přípona za poslední pomlčkou, např. `rpi-2712`) než `uname -r`
(sysupdate navíc když apt nastavil linux-image/raspberrypi-kernel/libc6/libssl/systemd/dbus); názvy balíků do
`/run/reboot-required.pkgs`. Velín z toho ukazuje chip „Restart OS potřebný“; restart jen z Velína (§25).

## 18. `sdnotify.py`

`def notify(state: str) -> None` (datagram na `NOTIFY_SOCKET`, bez socketu no-op),
`async def watchdog_loop(interval_s: float, healthy: Callable[[], bool]) -> None`
(posílá `WATCHDOG=1` jen když `healthy()`).

## 19. `__main__.py` (HOTOVO — jen používat)

`controller` | `health` | `simulate` | `check-config <hardware.yaml>`.

## 20. `tools/simulator.py`

`async def run_simulator(host='127.0.0.1', base_port=15020, shelly_base_port=18031, control_port=18099)`:
Modbus TCP servery WAV645 (port base) a WAV617-A/B (base+1, base+2): implementují FC01/02/03/05/06,
0x00FF all on/off, 0x0200+n flash-on (auto vypnutí po n×100 ms), 0x1000–0x1007 mode registry,
vstupy nastavitelné přes `POST http://127.0.0.1:18099/sim/input {"dev":"wav617a","input":0,"value":true}`
a `GET /sim/state` (stav coils/inputs/lights). Fake Shelly (4×, porty 18031–18034): `POST /rpc` Light.Set/Light.GetStatus.
`config/sim-9zone.yaml` = brno mapa s localhost adresami/porty (stejné zóny).
Třídy `SimRelayModule`, `SimShelly` použitelné v testech in-process (`await start()` / `await stop()`).

## 21. Testy (`tests/`, pytest + pytest-asyncio, `asyncio_mode=auto` v `pytest.ini`)

- `test_config.py`: brno mapa načte 8 zón + venek (`outdoor.configured`, světlo `wav617b[0]`); každá zóna má lock/contact/light/audio/red/green; žádné dva zámky/audio relé/signál kanály nesdílí stejný coil; `merge_hardware` remote přepíše timings; `validate_hardware` hlásí neznámé zařízení.
- `test_modbus.py`: MBAP framing/parsing; exception response; klient proti simulátoru (read/write/flash-on); offline po 3 selháních na neexistující port.
- `test_io.py`: `all_off` ověřený; `pulse` na WAV645 = flash (coil se sám vypne); WAV617 `set_normal_mode`.
- `test_zone.py`: fake IoBus/Signal/Audio (in-memory); průchod SECURED→ACCESS_GRANTED→WAITING→DOOR_OPEN→CLOSED_CONFIRMATION→SECURED s falešnými hodinami; open timeout; forced open; io offline → přístup zamítnut; overtime.
- `test_pins.py`: hmac shoda s referenční hodnotou; lockout 5 pokusů/5 min → 15 min; LocalResolver na hashované i legacy cache.
- `test_audio.py`: selector nikdy nesepne 2 relé, pořadí kroků, fade; playlist cíle zóny z knihovny (`load_files`).
- `test_audio_multi.py` (2026-09-10): dvě zóny hrají současně každá svůj playlist; venek startuje s první relací a
  stopne po `music_after_close_s` od poslední; fallback `all` + prázdný playlist; mrtvý mpv jednoho výstupu neovlivní
  ostatní; `test_tone` jen na výstupu zóny a neutne hudbu převzatou relací; `reload_playlists` u hrajícího odloženo;
  enable relé + `all_off`; `build_audio`/`audio_signature`; `sync_channels` neblokuje na pomalém přehrávači; relé na
  cívce zámku/světla se vyřadí.
- `test_music_sync.py` (2026-09-10, lokální aiohttp „bucket“): první sync stáhne, druhý nic; změna velikosti = nové
  stažení, odebraná skladba smazána; chyba stahování → `failed` + backoff + `retry_failed`; timeout = nečinnost, ne
  wall-clock; přerušený sync nepřijde o hotové soubory; souběžné `sync` serializované; legacy soubory + fallback
  `playlist_for`; `start_sync` dedup; sanitizace id/ext/URL.
- `test_config.py` (doplněno): multi — neznámý výstup, sdílený výstup, kanál bez výstupu (blokují); `channels` v
  selectoru = jen „Upozornění:“; kolize relé kanálu s cívkou zóny blokuje. (2026-09-11) `OutdoorCfg.from_dict/to_dict` + merge klíče
  `outdoor`; alias `outdoor.audio` ⇄ `audio.channels.outdoor` oběma směry + upozornění při rozdílu; `validate_outdoor` všechny
  blokující chyby + upozornění.
- `test_outdoor.py` (2026-09-11, §26; fake clock/io): světlo dle relací s doběhem (vlastní `light_after_close_s` má přednost před
  timings); ruční režim (`set_light` drží / zhasne do další relace, relace ruční režim ruší); `on_module_reinit` + `all_off`;
  `test_sequence` busy/ok/not_configured + obnova původního stavu světla, bez relé světla → `light: None` (relé se nesahá); chyba
  relé → další pokus až za 5 s; tvar `status()`.
- `test_audio_multi.py` (doplněno 2026-09-11): šablona 8 zón; `play_channel`/`stop_channel` (`manual`, relace ruční režim ruší),
  `test_channel`, selector stubs → False.
- `test_commands.py` / `test_webserver.py` / `test_integration.py` (2026-09-11): zóna venku — `light_on/off`, `music_on` (selector →
  `outdoor_requires_multi`), `music_off`, `zone_test`, `set_signal` → `zone_not_found`; servisní endpointy `light`/`music` pro venek;
  `/api/state` bez `security`; end-to-end venkovní světlo svítí během relace a zhasne po doběhu, `snap["outdoor"]`.
- `test_updater.py` (2026-09-10, §25): čekání na klid (relace / diagnostika) a strop `wait_idle_s`; `update_ref` zápis/smazání;
  `invalid_ref` / `update_in_progress` (+ `timeout_orphan` lhůta software 900 s / system 2700 s); `script_running`; rc≠0 →
  `failed` + `kiosk_log_event`; system: `REBOOT_REQUIRED` parsování, `sysupdate_missing`, `auto_reboot` až po klidu, selhání
  rebootu; kind `reboot` (`wait_idle`) nepřepisuje `last`; `last` z kv přežije restart.
- `test_webserver.py`: `GET /` + všechny statické soubory z `index.html` (`app.js`, `diag.js`, `i18n.js`, `keyboard.js`,
  `panel.js`, `shell.js`, `style.css`, `style-overlays.css`, `logo*.svg` + 2026-09-25 `i18n-handover.js`, `signature.js`,
  `handover.js`, `style-handover.css`), path traversal 403/404, PIN, service_token, párování, WS push,
  `/api/health` jen z localhostu + `actions` reconnect/usb_reset/reboot/mode_rndis/mode_qmi/route_fix → události LTE_RESET/REBOOT/LTE_MODE/NET_FIX (§15).
- `test_commands.py`, `test_health.py`, `test_audit_fixes.py`: příkazy §13 (vč. `update_blocks`, `zone_not_found`, timeout
  sudo potomka bez EPERM), politika LTE watchdogu (3 sondy, SIM locked → `lte.error`, USB reset / reboot prahy), regresní
  testy nálezů bezpečnostní revize.
- `test_handover.py` (2026-09-25, §28; `handover_fakes.py` = FakeClock/FakeZone/FakeApi/FakeCtrl + skutečný `Storage` v tmp):
  stavový automat položky (wardrobe_closed → visible, PROTOCOL_SHOWN jen jednou; required=false → toast `done`; protokol z cache
  + fail-open při None); hradlo `require_before_open`; `then_open` platí jen u viditelné položky (dismiss/idle/restart ho ruší);
  `mark_signed_remote` po dismiss NEotevře, s viditelným then_open otevře právě jednou, bez then_open → DONE; nová položka skryje
  ostatní, položky po 24 h expirují; `reconcile` (podepsané → signed bez otevření, `absent` nikdy neotevře ani nezapíše signed,
  `required=true` ruší zastaralé lokální signed); tvar `status()`. Zámek přejímky (2026-09-28, `handover_lock.py`): nastaví se
  při KAŽDÉM zákaznickém zavření šatny (protocol / done / neznámý stav), persist přes restart manageru; přes
  `controller_codes.submit_code` cizí kód → `handover_in_progress` + ACCESS_DENIED bez lockoutu, vlastní kód šatny i motorky
  projde a obnoví aktivitu; uvolnění grantem kóje motorky, podpisem z displeje i `protocol_signed` s then_open; neúspěšné
  otevření zámek nechává; vypršení po `handover_lock_s` bez aktivity (dotyk protokolu prodlužuje); servisní heslo a pevný
  kód <prefix>H nikdy neblokuje; `release(None)` = servisní all_off.
- `test_handover_submit.py`: `submit` s then_open uloží + otevře; `submit` + `protocol_signed` = jedno otevření (atomický pop);
  kód motorky téže rezervace povinný (`code_mismatch` + register_failure, vlastní kód šatny se netrestá, `locked`); validace
  podpisu (`missing_signature`/`signature_too_large`); fronta `protocol_queue` přežije síť (pending) i 4xx (failed +
  PROTOCOL_UPLOAD_FAILED, nic se nemaže), `flush` při síti končí a drží pořadí; selhání otevření po podpisu vrací důvod;
  hradlo v `controller_codes.submit_code` (`protocol_required` bez ACCESS_DENIED/lockoutu).
- Dále `test_commands.py` (`protocol_signed` → `mark_signed_remote(may_open=True)`, `missing_booking_id`, `reload` volá
  `handover.retry_failed`), `test_pins.py` (`protocol` z `protocols[]` / `None` / `absent`), `test_webserver.py` (`/api/protocol/*`
  vč. 400 `missing_booking_id`, 413 nad `BODY_MAX_BYTES`, `timings.handover_idle_s`). Soubor `test_controller.py` NEEXISTUJE —
  `config_part` bez `protocols`/`gear_sizes` a snapshot `handover` pokrývá `test_handover.py`/`test_webserver.py`.
- `test_odometer.py` (2026-09-29, §30): převzetí bez výzvy, opakovaný kód v grace, vrácení → `odometer_required` (bez lockoutu,
  bez ACCESS_DENIED) → platná hodnota ve frontě PŘED grantem + detail ACCESS_GRANTED; too_low / too_high / not_number (hranice
  včetně); dny v Praze přes půlnoc; mth 24/den; zastaralý start_km; parkování přes noc (km při zaparkování, ne při vyjetí,
  spodní mez z neodeslaného čtení, po potvrzení jen server); kód po vrácení v grace; grace z Velína; důkazy serveru (out / in /
  grace / přistavení / bez důkazu / bez `odo`); offline `codes[].odo` a stará cache; neotevřená kóje → opakování bez nové výzvy;
  bez známých km bez mezí; stará DB (meze z lokálního převzetí); vrácení přeskočí `protocol_required` i `locker_first`; km do
  protokolu převzetí z neodeslaného vrácení; šatna po vrácení bez zámku; skutečný `ZoneController` detail.
  `test_odometer_queue.py`: dočasná / trvalá chyba / retry / disputed / probuzení smyčky, trvanlivost a idempotence fronty,
  atomičnost s kv, mapování `SupabaseApi.submit_odometer`. `test_webserver.py`: `/api/pin {code, odometer}` + `bad_odometer`,
  statické soubory a pořadí skriptů.
- `test_pickup_gate.py` (2026-10-01, §31): česká hláška v čase Prahy (dnes s minutami / jiný den s datem / zimní čas / po půlnoci),
  `too_early`/`blocks` (tolerance online, offline přesně, servis bez hradla); online `pickup_too_early` šatny i motorky bez
  lockoutu ani po N+2 pokusech (ACCESS_DENIED info + detail); offline cache před / po `release_at`; hradlo PŘED výzvou šatny,
  protokolem a zámkem přejímky; okno diagnostiky = `invalid_code`; `_locker_row` ignoruje budoucí `release_at`; podpis protokolu
  s kódem téže rezervace před 12:00 → `pickup_too_early` bez trestu, cizí → `code_mismatch` + failure, po 12:00 otevře.
  `test_pins.py` (offline hradlo `release_at`), `test_api.py` (`ResolveResult.from_rpc` + `release_at`), `test_webserver.py`
  (`i18n-pickup.js` mezi `i18n-odometer.js` a `keyboard.js`). Tamtéž (2026-10-05) `reason` z RPC → KNOWN_CODE_ERRORS bez lockoutu.
- `test_lock_hold.py` (2026-10-06, 1.2.7): držený zámek otevřený v 5. s drží do 60. s (min_hold); zavřeno ve 20. s → CLOSED_CONFIRMATION
  až do vypnutí zámku, znovuotevření ve 45. s = stejná relace (žádný FORCED_OPEN), po 60. s zámek off, po dozvuku 0,9 s SECURED a otevření = forced_open;
  bez otevření OPEN_TIMEOUT „do 60 s“ (door_open_timeout_s 30) + zámek off; door_open_timeout_s 90 → drží do otevření; `lock_hold_min_s: 0`
  = chování do 1.2.5; impulzní zámek beze změny; all_off / io_offline / neúspěšný nový grant zámek vypnou; 2. kód v okně = nové minimum;
  `hold_lock_ms` 61 s; rozsah 0–600 v `validate_hardware` + řádek protokolu. `test_zone.py` (starý test držení) s `lock_hold_min_s: 0`.
  `test_lock_hold_window.py` (review 2026-10-06): 2. kód v okně + dveře zatažené během hudby → DOOR_OPEN b-2 (i při selhání hold
  `lock_failed` bez FORCED_OPEN); dozvuk po vypnutí zámku (kontakt v 60,4 s = stejná relace); `lock_wait` s výchozím Velínem
  (light 0 / music 10) = hudba i světlo off hned po zavření, venek zónu nepočítá; šatna: kód motorky ve 42. s zhasne hned, v doběhu
  zhasne s jeho koncem i po znovuotevření; `lock_held_since` = čas před zápisem cívky.
- `test_music_restart.py` (2026-10-06): kód i pozdní otevření volají `play_zone(..., restart=True)`; selector i multi přetočí pozastavený
  playlist před play a při 2. kódu jen přetočí (bez fade); ruční start / venek nepřetáčí; čerstvě načtený playlist nepřetáčí;
  `MpvPlayer.rewind` = `playlist-pos 0` / `seek 0 absolute`.
- `test_music_edl.py` (2026-10-06): `normalize_end_s`; obsah EDL (cesta s čárkou/diakritikou, délka v B); `end_s` → EDL bez nového
  stahování + `on_changed`, změna / zrušení konce, index přežije restart, změna `sort_order` taky `on_changed`; úklid (cizí EDL, EDL
  skladby bez `end_s`, `.part`, odebraná skladba); chyba zápisu → celá skladba (a trvalá chyba nevolá `on_changed` znovu); soubor
  skladby s příponou `.edl` se nikdy nepřepíše ani nesmaže. Integrace s reálným mpv `--ao=null` přes IPC
  (přeskočí se bez mpv/ffmpeg): 10 s tón → EDL 4 s má `duration` 4, `seek 0 absolute`, `playlist-pos 0` mezi dvěma EDL, smyčka.
- `test_code_no_gear.py` (2026-10-05, 1.2.7): `from_rpc` `no_gear:true` (+ `reason` revoked / bez reason) → `code_no_gear`, jinak
  beze změny (false, „true“ jako text, jiný reason, jiná chyba než invalid_code); `code_no_gear` v KNOWN, ne v INVALID; česká hláška;
  N+2 pokusů bez lockoutu (ACCESS_DENIED info, reason `code_no_gear`); v poli kódu protokolu `code_mismatch` bez PIN_INVALID.
- `test_session_events.py` (2026-10-06, 1.2.8): relace vrácení — ACCESS_GRANTED/DOOR_OPENED/DOOR_CLOSED/SESSION_COMPLETED se stejným
  `session_id` (32 hex), `odometer_phase` + `odometer_reading_id`, `odometer_km` jen v grantu; `detail.ts` = `Event.ts` (ms, UTC);
  znovuotevření v doběhu = táž relace; nový grant = nový `session_id`, servis bez fáze; OPEN_TIMEOUT + pozdní otevření = táž relace;
  nouzový servisní grant ani FORCED_OPEN relaci nenesou; `ts` jen u kiosk_log_open.
- `test_return_gate.py` (2026-10-06, 1.2.8): `observe` (vrácení `in` → bay, pozdější zavření posune, převzetí `out` / temp /
  emergency / neúspěch / bez rezervace / DOOR_CLOSED nic, šatna → locker, grant fáze `in` nic, vyjetí `out` i bez fáze maže
  bay i locker); `blocks` (online, bez `return_final_from`, zaparkováno před posledním dnem, jiná rezervace, servis, temp = ne;
  motorka po grace; vlastní grace; šatna bez zavření platí, ranní šatna > 90 min se nepočítá, výbava před motorkou = od kóje,
  šatna po motorce = od šatny); šatna zavřená při PŘEVZETÍ ≤ 90 min před vrácením se nepočítá (`blocks` i řetěz `submit_code`
  offline: kód šatny projde, kód motorky doběhne); restart + úklid > 3 dny; `submit_code` offline `code_revoked` bez lockoutu
  (ACCESS_DENIED `returned`), v grace / zaparkováno otevře, online rozhoduje server; řetěz zóna → `BoxController.emit` → záznam + kiosk_log_open s `ts`/`session_id`/fází.
- `test_temp_code.py` (2026-10-06, 1.2.8): `from_rpc` temp (rezervace/hradla vynulována, druh `service` → `invalid_code`),
  `return_final_from`; online temp kód motorky otevře jen kóji — bez km, protokolu, kv výzvy šatny, zámek JINÉ přejímky zůstává;
  offline temp šatna (cache `temp:true`) bez handoveru, hradlo vrácení ho neblokuje; `_session_closed` bez rezervace nic nevolá.

---

## 22. Backend (SQL) — `supabase/migrations/20260909_kiosk_rpi_controller.sql`

Idempotentní; přidává: `branch_kiosk_config.hardware jsonb DEFAULT '{}'`, `branch_doors.hw jsonb DEFAULT '{}'`,
`kiosk_devices.status jsonb DEFAULT '{}'` + `status_at timestamptz`; CHECK `kiosk_commands.command` rozšířený o
`light_on, light_off, set_signal, zone_test, audio_test, all_off, reboot, sync_config, update_software`;
RPC `kiosk_sync_config(p_device_id uuid, p_device_token uuid) RETURNS jsonb` → `{ok, synced_at, branch_name, hardware,
timings{door_open_seconds,light_seconds,music_seconds}, music_on_url, music_off_url, power_status_url, power_poll_seconds,
doors:[{id,door_kind,box_number,label,hw,relay_url,light_url}], service_codes:[{h}], codes:[{h,kind,booking_id,valid_from,valid_until,door_id,box_number}]}`
kde `h = encode(extensions.hmac(convert_to(p_device_id::text||':'||code,'UTF8'), convert_to(p_device_token::text,'UTF8'),'sha256'),'hex')`
(`SET search_path = public, extensions`); RPC `kiosk_report_status(p_device_id, p_device_token, p_status jsonb) RETURNS void`
(upsert `kiosk_devices.status/status_at`, touch last_seen). GRANT anon/authenticated/service_role, REVOKE public.

**`supabase/migrations/20260910_kiosk_diagnostics.sql`** (idempotentní): `branch_service_codes.action text
NOT NULL DEFAULT 'service'` CHECK (`service` | `diagnostics`); CHECK `kiosk_commands.command` + `diagnostics`;
tabulka `kiosk_diagnostics (id, device_id FK, branch_id FK, report_id, source, ok, problems jsonb, summary jsonb,
report jsonb, app_version, started_at, finished_at, created_at)` + indexy (branch_id/device_id, created_at DESC),
RLS `kiosk_diagnostics_admin FOR ALL is_admin()`; RPC `kiosk_report_diagnostics(p_device_id, p_device_token,
p_report jsonb) RETURNS jsonb` (`{ok, id}` / `{ok:false, error}`, drží JEN poslední report na zařízení — 2026-09-28, dřív 30);
`kiosk_sync_config.service_codes` nově `[{h, action, label}]`; `kiosk_resolve_code` u servisního hesla vrací
i `action` a `label` (tablety ignorují).

**`supabase/migrations/20260910d_branch_music.sql`** (2026-09-10, idempotentní, PG16 validace, hudba pobočky §6/§7a):
tabulka **`branch_music_tracks`** `(id uuid PK, branch_id FK→branches CASCADE, target text NOT NULL DEFAULT 'all' CHECK
(all | outdoor | ^door:[0-9a-f-]{36}$), title, file_path text UNIQUE (cesta v bucketu), ext, mime, size_bytes, duration_s,
sort_order, is_active, created_by, created_at, updated_at)` + index `idx_branch_music_tracks_branch (branch_id, target,
sort_order)`, trigger `trg_branch_music_tracks_touch` (`touch_updated_at`), RLS `branch_music_tracks_admin FOR ALL is_admin()`.
Storage bucket **`branch-music`** (public read — cesty jsou uuid; `file_size_limit` 200 MB) + politiky `storage.objects`:
`branch_music_admin_insert/update/delete` (authenticated ∧ `bucket_id='branch-music'` ∧ `is_admin()`),
`branch_music_public_select` (public SELECT). Cesta objektu `<branch_id>/<track_id>.<ext>`.
`kiosk_sync_config` (tělo 1:1 z 20260910 + nový klíč) vrací **`music: {updated_at, tracks:[{id, target, path (=file_path),
ext, size, sort_order, updated_at}]}`** — jen `is_active`, ORDER BY target, sort_order, created_at; **`tracks[].updated_at`
= čas SOUBORU** (`storage.objects.updated_at` LEFT JOIN dle `name = file_path`, fallback `created_at` řádku) — jednotka podle
něj stahuje znovu, takže přejmenování / přesun / změna pořadí soubor nemění a nic nestahuje; `music.updated_at` =
`max(updated_at)` řádků (jakákoli změna metadat, pro Velín/diagnostiku). Režim audia (selector|multi) NENÍ sloupec —
je součástí HW mapy `branch_kiosk_config.hardware.audio.mode`. **`20261006a_branch_music_track_end.sql`** (2026-10-06):
`branch_music_tracks.end_s numeric` (NULL = celá skladba, CHECK `0 < end_s <= 7200`) a `music.tracks[].end_s` v `kiosk_sync_config`
— jednotka ≥ 1.2.7 hraje jen 0 … end_s přes EDL (§7a), soubor se nemění.

**`supabase/migrations/20260925a_locker_codes_own_gear.sql` + `20260925b_kiosk_handover_protocol.sql`** (2026-09-25, vedený tok
šatna → protokol → motorka, §28; detail v `SUPABASE_BACKEND_STATE_*.md`). Pro jednotku závazné: (a) kód `accessories` vzniká jen
když `_booking_needs_locker(booking)` (půjčená výbava řidiče / boty / výbava spolujezdce; `bookings.own_gear`; od 2026-10-05
`20261005g` jen s VYBRANOU velikostí nebo ZAPLACENOU výbavou v `booking_extras` (ta i bez velikosti → po šatně povinný výběr
velikosti, §16) — `own_gear=false` bez výbavy = bez šatny), jinak řádek
`is_active=false, withheld_reason='Vlastní výbava'` → kiosk dostane `invalid_code` (už odeslaný a později stažený kód šatny:
`reason:'revoked', no_gear:true`, `20261005j` → jednotka ≥ 1.2.7 `code_no_gear`, §16); (b) **`kiosk_resolve_code` v3** — u zákaznického
kódu navíc `protocol: _kiosk_protocol(booking_id)` = `{booking_id, required (filled_at IS NULL), filled_at, needs_locker,
gear_collected_at, prompted_at, is_child (motorcycles.license_required='N'), data: {customer_name (jméno + iniciála, nikdy NULL),
moto_model, moto_spz, start_date, end_date, mileage, gear: [{key: helmet|jacket|pants|boots|gloves, who: rider|passenger, field:
<sloupec bookings>, size}]}}` (jen neprázdné velikosti); kind/door/booking_id beze změny; (c) **`kiosk_sync_config` v3** (blok
`music` zachován) — navíc `protocols: [<protocol>…]` JEN pro rezervace s kódem v `codes[]` (aktivní, `valid_until >= now() − 1 day`),
`handover_protocol_filled_at IS NULL`, status reserved|active, `is_test IS NOT TRUE` a `valid_from <= now() + 1 day` (osobní údaje
v SQLite jednotky minimalizovat; do kv `remote_config` se neukládají) a `gear_sizes: {adult: {helmet: [...], jacket, pants, boots,
gloves}, child: {…}}` z `accessory_types` (is_active, neprázdné `sizes`, jen těch 5 klíčů): `adult` = řádky `audience` adult|both,
`child` = adult PŘEPSANÉ řádky child|both (dětská motorka bez dětského řádku tedy vidí velikosti pro dospělé); (d) CHECK
`kiosk_commands.command` + **`protocol_signed`** (všech 20 stávajících
zůstává); (e) trigger `trg_handover_from_door_event` (AFTER INSERT `branch_door_events`, success + booking_id): accessories
`DOOR_CLOSED` → `bookings.gear_collected_at` (první zavření); to NEBO `PROTOCOL_SHOWN` → `handover_protocol_started_at`
(COALESCE) + `handover_protocol_prompted_at = now()` + push „Předávací protokol“ do appky (throttle 10 min) dokud není podepsáno;
(f) trigger `trg_handover_signed_notify_kiosk` (`filled_at` NULL → hodnota, jen samoobslužné rezervace) → `kiosk_commands
protocol_signed {booking_id}` každému aktivnímu zařízení pobočky + `kiosk_request_sync`; (g) edge `submit-handover-protocol`
**`mode: kiosk`**: body `{mode:'kiosk', device_id, device_token, booking_id, form, signature (PNG data-URL ≤ 150 kB), signed_at?}`,
auth `kiosk_device_branch` (401 `unauthorized`) + rezervace musí mít VYDANÝ (`sent_to_customer`, bez ohledu na `is_active` —
podpis z fronty po výpadku musí projít i po zániku kódu) kód motorky téže pobočky (jinak 403 `forbidden`); pořadí: auth → rezervace
(kiosk: chybí → **410** `not_found` = trvalé; 404 si kiosk vykládá jako „edge nenasazená“ = dočasné) → idempotence `filled_at` →
`{success:true, already_filled:true}` (= úspěch pro kiosk, ještě PŘED kontrolou kódu) → kontrola kódu → status: kiosk
reserved|active|**completed** (podpis pořízený při výpadku dorazí i po nočním auto-complete), appka reserved|active, jinak 400
`wrong_status` → 400 `missing_signature` / 413 `signature_too_large` (kiosk 150 kB, appka 2 MB dekódovaných bajtů; týž vzorec jako
`handover_submit.signature_bytes` / `ui/signature.js`) / 400 `invalid_signature`; atomický claim `filled_at` PŘED INSERTem
dokumentu → druhý podpis `already_filled`; `form.accessories[] = {key, who, field?, label?, size, checked}` propíše změněné velikosti
do `bookings`; **od 2026-10-05 `checked:false` = NEPŘEVZATO** (kiosk chip „✕ Neberu“): u položky s vazbou `field` edge nastaví `bookings.<field> = NULL`
(položka z rezervace odebrána, `gear_changes {from, to:null}` do historie) a `size` (kiosk posílá PŮVODNÍ z rezervace) nikdy nepropisuje;
ceny / `booking_extras` beze změny; odebrání je opt-in klienta — režim `kiosk` vždy (jednotky < 1.2.4 posílají vždy `checked:true`), režim `customer` jen s `form.gear_remove: true` (nová appka; starší buildy odškrtnutím rezervaci nemění); `removed` v dokumentu až dle výsledku (i při opakovaném podpisu po 5xx, kdy je sloupec NULL už z 1. pokusu), selhání UPDATE → `debug_log` `handover_gear_update_failed`; **od 1.2.5 výbava NAVÍC** (`checked:true` u položky, kterou rezervace nemá): dokument „(navíc)“ + poznámka, do rezervace se velikost zapíše (`gear_changes {from:null, to}`) JEN s `form.gear_add: true` z kiosku a jen rezervaci s přístupem do šatny (`gear_collected_at` nebo vydaný kód šatny — jinak by přidání vydalo nový kód šatny uprostřed převzetí) a s velikostí z číselníku; ceny / `booking_extras` se nemění (doúčtování ručně ve Velíně); **kiosk posílá jen `form = {mileage: String(data.mileage ?? ''), accessories: [{key, who, field, size, checked, added?}…], gear_add: true, moto_equipment}`**
(`ui/handover.js`), zbytek doplní edge (`checks: {clean, docs, keys, instructed: true, gear: accessories.some(a => a.checked)}`, `damage: {checked:false,
desc:''}`, `notes:''`); do PDF „Podepsáno na displeji pobočky (zařízení <device_id>) <signed_at>“, `filled_data._signed_by:'kiosk'`,
`_device_id`; odpověď `{success, already_filled?, doc_id?, email_sent?, error?, detail?}`; **4xx MIMO 404/408/429 = trvalé** (kiosk
neopakuje → `failed[]`; vč. 410/403/400/413), 404/408/429/5xx/síť = dočasné; `mode: auto` → 403 (autofill zrušen, cron
`autofill-handover-protocols` odstraněn). Kiosk je i tady fail-open: trvalé odmítnutí hned po podpisu kóji NEZABRÁNÍ otevřít
(`submit` vrátí `status:'queued'`, položka `failed[]`, Velín badge). Každá nová interní DB funkce (`_kiosk_protocol`,
`_booking_needs_locker`, triggery) má `REVOKE ALL … FROM PUBLIC, anon, authenticated` (volají ji jen SECURITY DEFINER `kiosk_*`
funkce/triggery); výjimka = wrapper `booking_needs_locker(uuid)` pro Velín (`GRANT EXECUTE TO authenticated, service_role`, uvnitř
`is_admin()`). Nasazení: SQL + edge jsou pro starší jednotku aditivní (pole `protocol`/`protocols` ignoruje, `protocol_signed` =
`unknown_command`) — starší software NEhradluje až do hromadné aktualizace z Velína (§25).

**`supabase/migrations/20260929c_odometer_readings.sql` … `20260929e_kiosk_odo_sync.sql`** (2026-09-29, stav tachometru při vrácení,
§30; detail v `SUPABASE_BACKEND_STATE_*.md`). Pro jednotku závazné: (a) tabulka `moto_odometer_readings` (kind return | transfer
| correction, source kiosk | velin, status accepted | disputed, reason, prev_km/min_km/max_km, recorded_at, detail; čte admin,
zapisují jen SECURITY DEFINER RPC); (b) interní `_kiosk_odometer(booking, branch, at?)` → blok **`odo`** = `{booking_id, moto_id,
unit km|mh, per_day (1000 | 24), hint (= motorcycles.mileage, 0 → NULL), min (= hint), max (start_km + per_day × dny; ≤ hint →
hint + per_day; hint NULL → NULL), start_km (mileage_start, jinak hint), start_at (nejdřív z picked_up_at | 1. ACCESS_GRANTED
kóje | začátek dne startu), days (Praha, včetně), last_reading_km/at, last_open_at + last_open_phase (poslední ACCESS_GRANTED
kódu motorky této rezervace na pobočce, `detail.odometer_phase`, starší = 'out'), delivered (+ delivered_at = COALESCE(picked_up_at,
začátek dne startu)), computed_at}` (chyba → NULL = fail-open); (c) `kiosk_resolve_code` navíc `odo` (jen kód motorky s rezervací)
a `_kiosk_protocol` navíc top-level `moto_id`, `data.mileage = _handover_pickup_km(booking)` a `data.mileage_unit`;
(d) `kiosk_sync_config` — `codes[].odo` (jen kód motorky s `valid_from <= now() + 1 day`; žádný nový top-level klíč, protože
starší jednotky ukládají payload bez `codes` do kv `remote_config`); (e) **`kiosk_submit_odometer(p_device_id, p_device_token,
p_reading_id uuid, p_booking_id, p_km int, p_recorded_at?, p_detail?)`** → `{ok:true, id, status accepted|disputed, reason,
duplicate}` | `{ok:false, error unauthorized|missing_inputs|invalid_km|not_found|forbidden|conflict}`; auth zařízení + rezervace
s VYDANÝM kódem motorky pobočky; idempotentní dle `p_reading_id` (jiné zařízení = `conflict`); `p_recorded_at` oříznuto na
≤ now() a ≥ now() − 30 dní; server přepočte `_kiosk_odometer` k času čtení — v rozsahu `accepted` → `bookings.mileage_end`
(nejnovější čtení) + `motorcycles.mileage` GREATEST, mimo rozsah `disputed` → jen evidence + `debug_log` (nikdy neodmítne čtení,
kvůli kterému jednotka už otevřela kóji). Starší jednotka nové klíče ignoruje a km nechce; nová jednotka na staré DB chce km jen
z lokálního stavu a čtení čekají ve frontě (404/PGRST202 = dočasné). Žádný nový vzdálený příkaz (CHECK beze změny).

**`supabase/migrations/20261001h_selfservice_late_pickup_kiosk_gate.sql`** (2026-10-01, výdej až od 12:00, §31; detail
v `SUPABASE_BACKEND_STATE_*.md`). Pro jednotku závazné: (a) interní `_kiosk_release_at(p_booking_id) → timestamptz | NULL`
(jen service_role) = 12:00 Europe/Prague dne `start_date` (Praha), když `late_pickup_discount_amount > 0` ∧ status reserved|active ∧
`picked_up_at IS NULL` ∧ ne `sos_replacement` ∧ převzetí na pobočce (`pickup_method <> 'delivery'` ∧ prázdná `pickup_address`) ∧
`_is_self_service_booking`; jinak NULL; (b) `kiosk_resolve_code` — zákaznický kód (šatna i motorka) s rezervací před `release_at` →
`{ok:false, error:'pickup_too_early', kind, booking_id, box_number, release_at}` (servisní heslo beze změny); úspěšná odpověď navíc
`release_at` (NULL nebo ISO); (c) `kiosk_sync_config` — každý řádek `codes[]` navíc `release_at` (NULL bez rezervace / bez hradla;
žádný nový top-level klíč); (d) `get_handover_protocol_state` (appka) navíc `release_at` a `can_fill` až od něj; (e) trigger
`trg_booking_kiosk_release_sync` (AFTER UPDATE slevy / začátku / `picked_up_at` / převzetí / statusu / motorky) → `kiosk_request_sync`
poboček s kódy rezervace (offline cache se srovná hned). Starší jednotka `release_at` ignoruje a online hradlo dostane od serveru jako
neznámou chybu (`pickup_too_early` není v INVALID_CODE_ERRORS → bez lockoutu, ale RPC_ERROR + obecná hláška; offline bez hradla)
až do hromadné aktualizace (§25). Žádný nový vzdálený příkaz (CHECK beze změny).

## 23. Velín

`velin/src/pages/BranchRpiZones.jsx` (živý stav zón + příkazy per zóna/celek) a
`velin/src/pages/BranchRpiHardware.jsx` (editor `hardware` + `hw` per dveře, tlačítko
„Načíst výchozí mapu (šablona Brno, 8 zón + venek)“ — `BRNO_DEFAULT_HARDWARE` včetně `outdoor = {zone: 9, light: {dev: 'wav617b',
coil: 0}}`, `BRNO_DEFAULT_ZONES` = 8 položek, `security` bez `pin_length`/`mask_pin_on_screen`). Napojení v `BranchSelfService.jsx` (import + render
bloků). **Rozložení záložky Samoobsluha (2026-09-28, zjednodušení na zadání majitele):** hlavička `[Obnovit]` (jediné pro celou záložku) +
přepínač **„🔧 Servisní režim“** (localStorage `velin_samoobsluha_servis`, `usePersistentFlag` v `BranchRpiUi.jsx`). Viditelné vždy: poplach
`KioskAlertsBanner`, karta jednotky se zónami (`RpiStatusBlock`; provozní tlačítka Vše vypnout / Obrazovka / Restart služby, na dlaždici
Otevřít / Světlo / Hudba), poslední protokol diagnostiky, Hudba pobočky, Kamery a FV jen když jsou nastavené. Sbalený blok **„Nastavení a
servis“** (`RpiSection collapsible` s čipy v zavřené hlavičce: chyby za 24 h, dveře bez HW mapy, restart OS): Hlášení a chyby (`kiosk_logs`),
Log otevření, Zařízení (párování), Dveře, Řídicí jednotka — hardware, Servisní hesla, Kamery/FV (když nejsou nastavené). Servisní režim
zároveň odkryje technická tlačítka karty jednotky (modem QMI/RNDIS, Synchronizovat, Identifikuj, Aktualizovat software, Reboot, Terminál —
„Zamknout terminál“ je vidět vždy, když je odemčený) a dlaždic (Signál…, Test zóny, Test kontaktu, Otočit polaritu, venek Test). Bez jednotky se
servis otevře sám. **Odstraněno (tablet neexistuje):** ovládací panel pobočky, „Hudba & časování (jen tablet)“ (URL/interval FV přesunuty do
bloku Solární elektrárna), OTA APK, pole URL relé/světla u dveří, řádek „Na dálku“ u zařízení. Příkazy přes existující `kiosk_commands` insert.
`velin/src/pages/BranchRpiDiagnostics.jsx` — blok „Kompletní diagnostika pobočky (Raspberry)": tlačítko
„🔍 Kompletní diagnostika — <jednotka>“ (příkaz `diagnostics {mode:'full', cameras, reason:'velin'}`; `cameras` z props
`BranchSelfService.jsx`) + malé „jen síť“ (`mode:'network'`), pak polling `kiosk_diagnostics` á 5 s do 300 s a průběh
„krok X (n/m)“ z `kiosk_devices.status.diagnostics`; **jen poslední report každé jednotky** (2026-09-28: bez historie, mazání
a exportu; DB drží jen poslední — `20260928_kiosk_diag_latest_only.sql`; report s problémy se otevře sám; „jen síť“ jen v servisu) —
řádek (chip OK / N problémů / M varování, režim, zóny x/y, moduly, LAN, trvání) + „Protokol“ (`BranchRpiDiagProtocol.jsx`: hlavička, „Kde je problém“, „Varování“, sekce s tabulkou
a sbalenými OK kontrolami, sbalený „Technický detail sítě“ = `BranchRpiDiagNetwork.jsx`, **Kopírovat** (textový protokol do schránky;
„Stáhnout .txt“ 2026-09-28 odstraněno)); starší report bez `protocol` → jen síťový detail (§24).
`ServiceCodesBlock` má select „Účel“ (`action`: servisní panel | jen diagnostika).

**Blok „Hudba pobočky“ (2026-09-10; `velin/src/pages/BranchMusic.jsx` + `BranchMusicParts.jsx` + `branchMusicHelpers.js`,
mount v `BranchSelfService.jsx`; blok „Hudba & časování (jen tablet)“ 2026-09-28 odstraněn):** drop zóna „Přetáhněte hudbu z PC“
(+ klik = výběr více souborů; `ACCEPT` = `audio/*` + přípony mp3/wav/flac/ogg/oga/opus/m4a/aac/wma/aiff/aif/webm/mkv/mp4a,
max 200 MB/soubor) se selectem cíle **Všechny kóje (společná)** / **Šatna** (`door_kind` accessories) / **Kóje N**
(motorcycle dle `box_number`) / **Venek**; upload `supabase.storage.from('branch-music').upload('<branch_id>/<uuid>.<ext>')`
(`contentType` z `file.type` nebo dle přípony) → INSERT `branch_music_tracks` (title = název bez přípony, ext, mime,
size_bytes, target, `sort_order` = max+1, created_by); chyba insertu → objekt se smaže; průběh n/m. Seznam skladeb po
cílech (pořadí Venek, Šatna, Kóje 1–N, Společná; „smazané dveře“ chip u cíle bez dveří): ▲▼ (přečísluje `sort_order`
celé skupiny), přejmenování (`title`), zapnout/vypnout (`is_active`), přesun do jiného cíle (select → `target` +
nový `sort_order`), smazat (confirm; smaže objekt v bucketu i řádek), přehrát v prohlížeči (`<audio>` z public URL),
stáhnout (public URL s `download=`). Souhrn per cíl: „N skladeb (vlastní)“ / „společná hudba (M)“ / „0 — nehraje nic“
(varování). `UnitSyncStatus`: per RPi jednotka chip z `kiosk_devices.status.audio.library` („Jednotka: n/m staženo“ /
„stahuje k“ / „k selhalo“, title = počty po cílech) + chip režimu (`status.audio.mode`), tlačítko **„Znovu synchronizovat“**
= příkaz `sync_config` (jednotka zruší backoff a stáhne znovu). Hint vysvětluje trigger kódem, společnou hudbu, formáty a
že venek + souběžné přehrávání vyžadují režim multi v HW mapě.
**HW editor — sekce Audio (`BranchRpiAudioHw.jsx`, `BranchRpiDoorHw.jsx`, `BranchRpiHardwareDefaults.js`):** režim
(`hardware.audio.mode` selector|multi), seznam výstupů (název + ALSA zařízení dle `aplay -L`, tlačítko „Vzor 9 výstupů“
= `BRNO_AUDIO_OUTPUTS_EXAMPLE` out1–out9 bez přepnutí režimu; select „Kanál venek → výstup“ se 2026-09-11 PŘESUNUL do bloku Venek,
`save()` audio editoru `audio.channels` nemění, obsazenost výstupů bere venek z `outdoorOutOf(hardware)`); u dveří role **Audio** = v selectoru relé `{dev, coil}`, v multi select výstupu `hw.audio.out` (+ volitelné
enable relé). Validace zrcadlí `validate_audio`: multi bez výstupu, venek mimo multi, neznámý / sdílený výstup (zóna ×
zóna, zóna × venek) blokují uložení; v selectoru se `out` nekontroluje ani neukazuje (zachová se pro pozdější multi).
**Blok „Venek (zóna bez dveří) — venkovní osvětlení + hudba venku“ (2026-09-11; `BranchRpiOutdoorHw.jsx` `OutdoorHwEditor({hardware,
doors, disabled, onSave})`, helpery `BranchRpiOutdoorHelpers.js`; mount v `BranchRpiHardware.jsx` mezi Audio a mapováním dveří):** pole
Zóna (povinné kladné číslo; invalid při kolizi s `doors[].hw.zone`), Světlo (select jen zařízení wav645/wav617 + coil), Audio výstup
a Enable relé (dev + coil) — v multi select z `audio.outputs` / relé, v selectoru obě pole `disabled` (ani klávesnicí; title „Hudba venku
hraje jen v režimu multi“) + chip „hudba venku jen v multi“, Doběh světla (s; prázdné = globální `timings.light_after_close_s`);
„Uložit venek“ → kanonický `hardware.outdoor` bez null klíčů (`draftToOutdoor`) a zároveň `hardware.audio` bez legacy `channels.outdoor`
(`audioWithoutOutdoorChannel`, migrace); „Vymazat venek“ (aktivní i když existuje jen legacy kanál) → `onSave({outdoor: null, audio})`
= klíč `outdoor` se SMAŽE (jednotka `present=False`) + legacy kanál pryč. Validace 1:1 s texty jednotky (`validate_outdoor`/
`validate_audio`): světlo (typ, rozsah, cívka dveří) a číslo zóny v obou režimech; výstup a enable relé proti dveřím jen v multi
(`outdoorRefs(o, multi)` — v selectoru je jednotka nevaliduje); světlo × enable relé na téže cívce (`outdoorShareError`) blokuje vždy;
venek bez světla i výstupu Velín neuloží. Čtení `outdoorOf(hardware)` (kanonický `outdoor.audio` má přednost, fallback legacy
`audio.channels.outdoor`); `BranchRpiDoorHw.jsx` hlídá duplicitu zóny („Zónu N má venek“), kanálů proti světlu venku (vždy) / enable
relé venku (jen multi) a sdílený výstup; `AudioOutputsEditor.save()` při přepnutí na multi odmítne enable relé venku na cívce dveří
(`outdoorRelayError`) a `audio.channels` nemění. „Načíst výchozí mapu (šablona Brno, 8 zón + venek)“ (`loadBrnoDefaults`): dveřím mimo
šablonu, jejichž mapa koliduje s venkem (`doorsCollidingWithOutdoor` — zóna 9 / světlo wav617b R1 ze staré 9zónové šablony), se mapa
vymaže (`hw: {}`); uživatel je vidí v potvrzení. Živý stav: `BranchRpiZones.jsx` za mřížkou zón → `BranchRpiOutdoorTile.jsx` (jen
`status.outdoor.configured === true`): zóna, světlo svítí/zhasnuto (+ „(ručně)“ / „(ručně vypnuto)“, „zhasne za N s“), hudba, výstup,
relé; tlačítka Světlo ▶/⏹ (`light_on`/`light_off {zone}`), Hudba ▶/⏹ (`music_on`/`music_off {zone}`), Test (`zone_test {zone}`) — bez
`status.outdoor.zone` (lokální YAML bez `zone`) jsou tlačítka vypnutá (jednotka příkaz bez čísla neadresuje); bez Otevřít a signálu.

## 24. Diagnostika pobočky — `diagnostics.py` + `diag_steps.py` + `diag_protocol.py` + `diag_hints.py` + `net_scan.py`

```python
class NetworkDiagnostics:
    def __init__(self, ctrl: BoxController)       # cfg = ctrl.local.diagnostics (DiagnosticsCfg); mode="full"; pending_mode=None
    def matches_local_code(self, code: str) -> bool   # diagnostics.code (normalize, case-insensitive, compare_digest)
    def start(self, source: str, reason: str | None = None, *, mode: str | None = None, cameras: list | None = None) -> dict
        # {ok, started, id, mode} | {ok:false, error:'already_running', id, mode}; mode None → pending_mode nebo "full",
        # neznámý → "full"; cameras (list dictů, max MAX_CAMERAS=20) se VŽDY uloží do Storage.kv['diag_cameras']
    def status(self) -> dict   # {running, id, mode, step, step_title, done[], steps[] (NETWORK_STEPS|STEPS dle mode), elapsed_s, error,
                               #  last:{id, ts, ok, mode, problems:int, warnings:int, hosts, zones_ok, zones_total, duration_s, source}|null}
    def last_report(self) -> dict | None          # Storage.kv 'last_diagnostics'
    def cameras_list(self) -> list[dict]          # kamery z parametrů běhu, jinak kv 'diag_cameras' (max 20)
    def time_left(self) -> float | None           # deadline − now (None mimo běh); diag_steps.zones podle něj HW test nespustí
    async def run(self, source, reason) -> dict   # kroky dle mode, každý izolovaně; pak protocol + summary, uložení, odeslání, událost
    async def cancel(self) / async def wait(self)
```
**Režimy** `MODES = ("full", "network")`, výchozí **full** všude (Velín, kód z displeje, servisní heslo, `/api/diagnostics/run`).
`STEPS` (full): system → interfaces → lte → internet → supabase → devices → **software → config → zones → power → cameras**
→ lan → arp → summary (HW testy zón před dlouhým scanem LAN, aby se stihly v limitu). `NETWORK_STEPS` = bez
`FULL_ONLY = (software, config, zones, power, cameras)`. Limit běhu `timeout_s` (network, 120 s) / `full_timeout_s`
(full, 240 s), min. 20 s; `deadline` (monotonic) — každý krok dostane `wait_for(zbytek)`; timeout kroku → `report[name] =
_partial[name]` (rozpracované `lan`/`zones` zůstávají), `steps[name] = {ok:false, error:'timeout', partial:bool, ms}`;
výjimka kroku → `report[name] = None`, `{ok:false, error:str, ms}`. Jeden běh najednou.

**Zdroje spuštění** (vše full, není-li `mode` řečen): lokální kód (`submit_code`: lockout → lokální diag. kód → `not_ready`
→ resolve; `kind:"diagnostics"`; offline servisní heslo z cache starší než 72 h → `service_cache_expired`), servisní heslo
`action == "diagnostics"` (`ResolveResult.is_diagnostics`) nebo běžné servisní heslo v okně diagnostiky (`diagnostics_only`)
— obojí přes `controller_codes.start_diagnostics` → `start(mode = diagnostics.pending_mode or "full")`; `POST
/api/diagnostics/run {service_token|code, mode?}` (§16: service_token → `start('service_panel', mode=…)`, code → hint
`pending_mode = mode`, po návratu vždy `None`); příkaz `diagnostics {mode?, cameras?, reason?}` (§13, source `velin`).

**Report** `{id, ts, source, reason, mode, version, device_id, branch_name, paired, steps{name:{ok, ms, error?, partial?}},
system{hostname, kernel, machine, python, time, ntp_synced, metrics, controller_uptime_s, ready, config_source, config_problems[]},
interfaces{interfaces[], default_routes[], dns[]}, lte, internet{dns[], tcp, http[], ok}, supabase{url, paired, device_id,
outbox_pending, ok, ms, branch_name, error}, devices[{name, type, host, port, reachable, ms, error, ping_ms, identified,
online}], software, config, zones[], power, cameras[] (jen full), lan{subnets[], skipped_subnets[], skipped[], ports[],
scanned_hosts, hosts[{ip, mac, ports{port:ms}, configured_as, modbus, shelly, http}], partial}, arp[≤256], duration_s,
protocol[], summary, finished_at}` → kv `last_diagnostics`, `api.report_diagnostics` (outbox → RPC `kiosk_report_diagnostics`,
limit 512 KiB: `max_hosts`, arp ≤ 256, `recent_errors` ≤ 10, `raw_keys` ≤ 64, kamery ≤ 20), událost `EventKind.DIAGNOSTICS`
(`kiosk_log_event`, zdroj `diagnostics`, level info|warn, `success = summary.ok`): message „Diagnostika pobočky: OK | N problémů,
M varování (Z/Ztot zón OK, H zařízení v LAN, D s)“ (zóny jen když krok `zones` běžel), `detail{source, report_id, mode,
problems[≤20], warnings[≤20], hosts, internet, checks}`.

**Nové kroky (`diag_steps.py`, `async fn(diag, report)`, vše jen čtení, bez rootu):**
- `software`: `{version, uptime_s, ready, config_source, config_problems[], services{"motogo-controller"|"motogo-health"|"motogo-ui":
  active|inactive|failed|activating|deactivating|null} (systemctl is-active), failed_units:int|null, audio{player_ok, playlist_count,
  device, music_files:int|null}, realtime{connected:bool|null}, api{online, paired}, outbox_pending, events_total,
  recent_errors[{ts, kind, message}] (≤10, level error/crash za 24 h), lockout_until:iso|null, code_cache{saved_at, age_s, codes,
  service_codes}, last_update:dict|null (updater.last), reboot_required:bool|null (/run/reboot-required), health_age_s:float|null}`.
- `config`: `{branch_name, source, zones_total, zones[{zone, label, kind, door_id, box_number, roles{lock,contact,light,audio,red,green:
  "dev:idx"|null}, missing[role]}], doors_without_hw[label] (jen source remote: kv remote_config.doors bez hw.zone), duplicates[str]
  (stejný dev:idx ve dvou rolích téhož druhu coil/input/light), timings{…}, timings_problems[str] (lock_pulse_ms mimo 100–5000,
  door_open_timeout_s < 5, maximum_session_s < 60, light_after_close_s < music_after_close_s), devices{name:{type, host, port}},
  power_status_url, cameras_provided:int, security{…}, outdoor{**OutdoorCfg.to_dict(), configured, present} (2026-09-11; jednotka bez
  venku → `{configured:false, present:false}`)}`.
- `zones` (list dle čísla zóny, **SEKVENČNĚ** — audio selektor je exkluzivní; `_partial['zones']` přežije timeout): per `ZoneController`
  `{zone, label, kind, door_id, box_number, state, fault, door_closed, session_active, contact_raw:bool|null (io.read_all_inputs()
  jednou + input_value; True = zavřeno dle closed_level), contact_consistent:bool|null (== door_closed), contact_changes:int|null
  (změny syrové DI od startu), unlocks_since_start:int, contact_last_change_s, contact_inputs[8], contact_same_as_unused:bool
  (2026-09-27: nálezy `contact` s hint `contact_closed_zero` = closed_level 0 → fail; `contact_stuck` = 0 změn po ≥ 1 otevření zámku → fail,
  po ≥ 1 h bez otevření warn; ZoneStatus nese contact_changes/contact_last_change_s/unlocks_since_start), io_problems[], lock{configured,
  module_online, coil_off:bool|null, held:bool} (read_coils — JEN ČTENÍ; `held` = zámek bez paměti právě drží po kódu, 2026-10-06), tested, skipped_reason, light, signal, audio (bool|null),
  shelly{red{on, brightness}|null, green{…}|null, expected: red|green|off|…, matches:bool|null}, findings[{key, status, message, dev?,
  ch?}], problems[str] (= messages)}`. **Bezpečnost HW testu** (`zc.test_sequence()`: světlo ON → zelená 1 s → `finally` obnova
  signálu i světla → tón 3 s; `audio.test_tone` tón zastaví i při zrušení) — kontroly v tomto pořadí dávají `skipped_reason`:
  `zone_test_disabled` (cfg.zone_test False) · `not_ready` (ctrl.ready False) · `fault` · `session_active` (state ∈ ACTIVE_STATES, nebo test
  vrátil `{error:'busy'}`) · `io_offline` (`zc.io_ready()` False) · `timeout` (`time_left() < ZONE_TEST_BUDGET_S = 15 s` → test se vůbec
  nespustí; nebo test nedoběhl do `ZONE_TEST_TIMEOUT_S = 30 s` — běží pod `asyncio.shield`, dokončí se na pozadí, nález `test` warn).
  **Zámek se NIKDY nespíná.** `audio = None`, když reproduktor hraje jinde. `findings.key`: `contact` (modul nečte vstup / nenastaven /
  program × modul nesouhlasí — fail), `lock` (nenastaven / modul offline / relé SEPNUTÉ v klidu — fail; ne když `held`), `fault` (io_offline fail, jinak
  warn), `io` (fail), `test` (warn), `light` (fail, + `dev`, `ch`), `signal`, `audio` (fail), `shelly` (Light.GetStatus neodpovídá /
  stav ≠ `signals.current(zone)` — fail; blikání → `matches None`).
- `outdoor` (2026-09-11, `diag_outdoor.py`; krok `zones` po smyčce zón — i bez dveřních zón — jen když `ctrl.outdoor.cfg.configured`,
  jinak klíč chybí; dict vzniká PŘED HW testem a plní se průběžně → při timeoutu kroku zůstane částečný v `_partial`): `{zone,
  light{ref:"wav617b[0]"|null, module_online, coil_on (JEN ČTENÍ)}, audio_out, mode: selector|multi, active, tested, skipped_reason:
  zone_test_disabled|not_ready|session_active|io_offline|timeout|not_configured|null, light_ok (null = bez světla / netestováno),
  audio_ok (null = selector / bez výstupu / kanál právě hraje), findings[{key: light|audio|io|test, status, message, dev?, ch?}],
  problems[]}`. HW test = `ctrl.outdoor.test_sequence()` pod stejným `_hw_test` (shield + `ZONE_TEST_TIMEOUT_S`); světlo se NIKDY
  nespíná při `active`; modul světla offline → nález `io` fail; venek nemá zámek ani kontakt.
- `power`: `{configured, url, ok:bool|null, status, ms, error, values{battery_soc, battery_voltage, battery_power_w, pv_power_w,
  load_power_w, grid_present}|null, raw_keys[≤64]}` — GET `ctrl.power_status_url` (timeout `camera_timeout_s`), JSON zploštěný o 1
  úroveň, klíče přes aliasy `POWER_KEYS`; nenastaveno → `configured False, ok None`.
- `cameras`: pro každou kameru (`cameras_list()`, ≤ 20) a každé http(s) `snapshot_url` / `stream_url`: `{name, kind, url_kind:
  snapshot|stream, url, ok, status, ms, error, content_type}`; stream = `client.stream("GET")` bez čtení těla; `control_url` se netestuje.

**Protokol (`diag_protocol.py`)** — JEDINÝ formát, který displej i Velín vykreslují: `build_protocol(report) -> [section]`, sekce
v pořadí `system, software*, network, lte, internet, velin, modules, config*, zones*, power*, cameras*, lan, steps` (* jen když krok
v reportu je = full; krok běžel a selhal → 1 položka `<key>.step` skip). `section = {key, title, status, items[]}`, `item = {id, label,
status: ok|warn|fail|skip, value, message, hint? (jen warn/fail; `diag_hints.hint(key, **fmt)` z tabulky `HINTS` — modul, kanál, IP
doplněné), group?: true}`. `group: true` = souhrnná položka zóny `zone.N` (value „stav, dveře, test: světlo ✔ zelená ✔ tón –“, message
„N nálezů: …“ / „Test přeskočen: <SKIP_CZ>.“ / „Vše v pořádku.“) — do `summary.checks/problems/warnings` se NEPOČÍTÁ; každý nález má
vlastní položku `zone.N.<key>[.n]` (label „Kóje 3 — světlo“). **Venek (2026-09-11):** za zónami skupina `outdoor` (group, label „Venek
(zóna N)“, value „světlo wav617b[0] svítí|zhasnuté|?[, relace][, test: světlo ✔ hudba –]“) + `outdoor.light` (skip bez světla v mapě /
fail|warn z nálezů light/io/test s radou `outdoor_light` resp. `zone.io`/`zone.test` / ok „relé … sepnulo a obnovilo se“ / skip „Test
přeskočen: …“) + `outdoor.audio` (skip bez výstupu / skip v selectoru „Venek hraje jen v režimu multi …“ / fail s radou `outdoor_audio`
/ ok / skip „Hudba venku právě hraje — tón se netestoval.“); sekce config položka `config.outdoor` „Venek“ (ok „zóna 9 — světlo wav617b
R1, audio out9[ (relé …)][, doběh světla N s]“ / skip „Venek není nastaven …“ / warn „Venek je v HW mapě, ale nemá světlo ani audio
výstup.“ + rada `outdoor_config`). Rady `outdoor_light` ({dev} R{ch}), `outdoor_audio`, `outdoor_config` v `diag_hints.HINTS`. `section_status` = nejhorší z položek (fail > warn > ok), skip
neovlivňuje, bez položek = skip; vadná data jedné sekce → položka `<sec>.error` warn (protokol nespadne). `STEP_TITLES` zde.
**Summary** `build_summary(report, protocol)`: `{ok: bool (žádný fail), problems[str] („label: message“ fail položek), warnings[str],
checks{total, ok, warn, fail, skip}, mode, zones_total (při timeoutu kroku zones ≥ config.zones_total), zones_tested, zones_ok (zóny bez
fail nálezu), sections{key: status}, outdoor: null|"ok"|"fail"|"skip" (2026-09-11: null = report bez venku; fail = nález fail;
ok = otestováno bez fail; skip = jen čtení / přeskočeno; venek se do `zones_total/zones_ok/zones_tested` NEPOČÍTÁ, fail položky venku jdou
do `problems`)}` + legacy klíče `hosts, internet, lte, devices_ok, devices_total` (RPC `kiosk_report_diagnostics`
z `ok/problems/summary` plní sloupce — beze změny).

**`DiagnosticsCfg`** (`config.yaml` → `diagnostics:`): `code`, `scan_ports`, `scan_timeout_ms`, `scan_concurrency`, `scan_subnets`,
`max_hosts`, `internet_urls`, `timeout_s = 120` (network), **`full_timeout_s = 240`**, **`zone_test = True`** (False = zóny se jen čtou,
nic se nespíná), **`camera_timeout_s = 6`** (HTTP sondy kamer i měniče FV).

**Displej** (`ui/diag.js`, §16) a **Velín** (`BranchRpiDiagnostics.jsx` blok + `BranchRpiDiagProtocol.jsx` protokol + Kopírovat +
`BranchRpiDiagNetwork.jsx` technický detail sítě; §23) vykreslují `protocol` shodně; starší reporty bez `protocol` = jen síťový detail.

`net_scan`: `interfaces()` (`ip -j addr`, fallback ioctl), `routes()`, `dns_servers()`, `arp_table()`, `resolve()`, `tcp_probe()`,
`subnet_hosts()`, `scan_hosts()` (semafor `scan_concurrency`), `http_info()`, `ping()`, `modbus_identify()` (FC01 16/8 + FC02 8 →
wav645/wav617/modbus), `shelly_identify()` (`/rpc/Shelly.GetDeviceInfo`, Gen1 `/shelly`), `lte_info()`; nic nezapisuje do zařízení.
Testy: `tests/test_diagnostics.py` (síť, kódy, web API, příkaz), `tests/test_diag_protocol.py` + `tests/diag_fakes.py` (full běh,
bezpečnostní pravidla zón, Shelly, power/kamery, rozpočet a shield HW testu, agregace protokolu, hinty), `tests/test_diag_outdoor.py`
(2026-09-11: venek — nálezy světla/hudby v multi, přeskočení při relaci / offline modulu / vypnutém testu, prázdný venek, jednotka
bez venku; `diag_fakes.FakeCtrl.outdoor` = `FakeOutdoor`, `FakeOutdoorCfg`).

## 25. Hromadná aktualizace z Velína (rollout) — `updater.py` + `supabase/migrations/20260910c_kiosk_fleet_updates.sql`

Zadání (2026-09-10): Velín rozešle „aktualizuj se“ všem RPi jednotkám a ohlídá výsledek podle hlášené verze
(`kiosk_heartbeat.p_app_version` = `"<__version__>+<git sha7>"`, `full_version()`). Pojistky: (1) NIKDY slepě při každém
pushi — vědomě tlačítkem, nebo noční automatika (`nightly_hour`, výchozí 03:00 Prahy); box sám odloží restart programu,
dokud je v kóji zákazník (`wait_idle_s`); (2) postupně: kanárek → soak → zbytek; (3) OS: bezpečnostní záplaty
`unattended-upgrades` (04:00 ± 20 min, bez restartu), `apt full-upgrade` + restart po jádru jen z Velína.

**Tabulky** (RLS `<tabulka>_admin` FOR ALL `is_admin()`): `kiosk_releases(id, commit UNIQUE 40 hex, version, message, author,
committed_at, files_changed, created_at)`; `kiosk_fleet_settings` singleton `id=true` (`nightly_enabled`, `nightly_hour` 0–23,
`canary_device_id`, `soak_minutes` 5–1440, `wait_idle_s` 0–14400, `system_enabled`, `system_every_days` 1–365,
`system_auto_reboot`, `last_nightly_date`, `last_system_date`); `kiosk_rollouts(id, kind software|system, mode manual|nightly,
status canary|soak|rollout|done|failed|cancelled, release_id, target_commit, canary_device_id, soak_minutes, wait_idle_s,
auto_reboot, created_by, canary_started_at, canary_done_at, soak_until, rollout_started_at, finished_at, error, result jsonb,
note)`; `kiosk_rollout_devices(rollout_id, device_id, role canary|fleet, status pending|commanded|updated|failed|offline|skipped,
command_id, commanded_at, version_before, version_after, detail)`. `kiosk_commands.command` CHECK + `update_system`.

**RPC** (SECURITY DEFINER, GRANT authenticated + service_role, REVOKE public; guard `auth.uid() IS NOT NULL AND NOT is_admin()`
→ `{ok:false, error:'forbidden'}` — cron bez uid a service_role projdou; advisory lock = max. 1 aktivní rollout):
- `kiosk_version_matches(p_app_version, p_commit) → boolean` (IMMUTABLE, GRANT i anon): sha za `+` ≥ 7 hex a prefix commitu.
- `kiosk_rollout_start(p_kind, p_release_id, p_canary_device_id, p_soak_minutes, p_wait_idle_s, p_auto_reboot, p_mode='manual')`
  → `{ok:true, id, status:'canary'|'soak'}` | `{ok:false, error: forbidden|invalid_kind|invalid_mode|rollout_active(+id)|
  release_not_found|no_canary|canary_not_found}`. Kanárek NULL = naposledy viděná online (< 90 s) aktivní RPi jednotka; zadaný
  musí být aktivní RPi (tablet ne). Flotila = ostatní aktivní RPi → `pending` (nikdy neviděné `skipped` `{reason:'never_seen'}`).
  Kanárek už na cíli → rovnou `soak`; jinak INSERT `kiosk_commands` (`update_software {ref, rollout_id, wait_idle_s}` /
  `update_system {rollout_id, wait_idle_s, auto_reboot}`) → řádek `commanded` + `version_before`. Hodnoty ořezány na CHECK rozsahy.
- `kiosk_rollout_cancel(p_id)` → `{ok:true, id, status:'cancelled', expired_commands}` | `not_found` | `not_active(+status)`;
  pending příkazy rolloutu → `expired` (`result.error='cancelled'`).
- `kiosk_rollout_tick()` → `{ok:true, ticked:[ids], started: id|null, nightly_error?}` — pg_cron `kiosk-fleet-update-tick`
  (`*/5 * * * *`) + Velín „Zkontrolovat teď“; každý rollout ve vlastním bloku (chyba jednoho nezastaví ostatní).
- Interní (REVOKE public, bez GRANT): `kiosk_rollout_jts`, `kiosk_device_updated` (software = shoda verze s `target_commit`;
  system = `status.update.last` kind system / state done / `finished_at` ≥ od), `kiosk_device_update_error` (`update_failed: …`
  z `status.update.last` failed, nebo `command_failed|command_expired: …`), `kiosk_rollout_send_command`, `kiosk_rollout_counts`.

**Tick:** `canary` — kanárek aktualizován → řádek `updated`, rollout `soak` (`soak_until = now + soak_minutes`); chyba →
`failed` (`canary_failed: <detail>`, `canary_missing`); `now > canary_started_at + wait_idle_s + 45 min` → `canary_timeout`.
`soak` — `kiosk_logs` kanárka level error/crash od `canary_done_at` (mimo STARTUP událost controlleru) → `failed`
`canary_errors: N` (`result.errors` = posledních 5 zpráv); kanárek neviděn > 10 min → `canary_offline`; `now ≥ soak_until`
→ `rollout`. `rollout` — `pending/offline` online (< 90 s) → příkaz + `commanded`, jinak `offline`; `commanded` → `updated`
/ `failed` (chyba, nebo `timeout` po wait_idle_s + 45 min). Konec: nic otevřeného, nebo 24 h od `rollout_started_at`, nebo
po 2 h zbývají-li jen jednotky mrtvé už před rozesíláním → zbylé řádky `offline` (`{error:'unreachable'}`,
`result.offline_ids`), rollout `done`, resp. `failed` `devices_failed: N`. `result` vždy `{updated, failed, offline, skipped,
commanded, pending, total}`.
**Noční automatika** (hodina `Europe/Prague` = `nightly_hour`, žádný aktivní rollout): `nightly_enabled` ∧ `last_nightly_date
< dnes` ∧ nejnovější release (`committed_at DESC NULLS LAST, created_at DESC`) ∧ aspoň jedna aktivní RPi jednotka viděná
< 24 h není na jeho commitu → `kiosk_rollout_start('software', …, 'nightly')`; `last_nightly_date = dnes` i při neúspěchu
(žádné opakování téže noci). **OS:** `system_enabled` ∧ `last_system_date ≤ dnes − system_every_days` ∧ software dnes
nestartoval ani neselhal → `kiosk_rollout_start('system', NULL, …, system_auto_reboot, 'nightly')`; `last_system_date` se
posune až po ÚSPĚŠNÉM startu.

**Box (`SoftwareUpdater`, kinds `software|system|reboot`):** `start()` (§13) → jeden task: čeká na klid
(`ctrl._sessions_active()` prázdné, `diagnostics.running` False a od 2026-09-25 i `ctrl.handover.busy()` False — zákazník právě
podepisuje protokol na displeji, §28; skryté nevyřízené protokoly klid NEblokují; poll 5 s, max `wait_idle_s`, pak pokračuje s varováním).
software: zapíše `<data_dir>/update_ref` (`<ref>\n`; bez ref soubor smaže → větev) → `sudo /usr/local/sbin/motogo-update`
(900 s) → rc 0 = `done` (proces se restartuje sám; `kiosk_log_event` jde přes outbox, nový proces ho pošle). system: chybí-li
`/usr/local/sbin/motogo-sysupdate` → `failed` `sysupdate_missing: …` (bez sudo); jinak `sudo …/motogo-sysupdate` (2700 s),
`REBOOT_REQUIRED=0|1` → `last.reboot_required`; `auto_reboot` ∧ reboot_required → znovu klid → `sudo systemctl reboot`
(`last` = done + `reboot_at` uloženo PŘED rebootem; selhání → `last` failed `reboot_failed: rc=N`). reboot (`wait_idle`):
klid → `rebooting` → `sudo systemctl reboot`; `last` se nepřepisuje. Timeout zabije jen sudo → ochranná lhůta (= timeout
skriptu): další `start()` i `restart`/`reboot` → `update_in_progress` (`reason:'timeout_orphan'`, `retry_after_s`). Výsledek:
`Storage.kv['last_update']`, `Event` (REMOTE_COMMAND, `detail.source` = `update`|`sysupdate`), `kiosk_log_event` (info/error).

**Skripty:** `motogo-update` (= `scripts/update.sh`, root, sudoers bez argumentů): flock `/run/lock/motogo-update.lock`
(souběh → „už běží“, exit 2); re-exec ve vlastním transientním scope (`systemd-run --scope --unit=motogo-update-<pid>`,
marker `MOTOGO_UPDATE_SCOPE`; bez systemd-run pokračuje na místě) — restart/pád `motogo-controller.service` nezabije
rsync/pip; čte `/var/lib/motogo/update_ref` jen jako regulární soubor (ne symlink), obsah `^[0-9a-f]{7,40}$` (jinak varování
bez echa hodnoty, jede na větev), soubor VŽDY smaže; `git fetch origin` jako vlastník checkoutu → `git merge --ff-only
<ref|@{upstream}>` → HEAD musí být přesně cíl (předek HEAD = „Already up to date“ → chyba). Exit 0 OK; 2 vstup/zdroj/souběh;
3 fetch selhal / ff-merge selhal / cíl není dopředný potomek HEAD (starší commit, jiná větev, neznámý sha) → rollback = revert
commit v main, ne couvání checkoutu. Instaluje i `motogo-sysupdate`, `52motogo-unattended`, drop-in timeru a chybí-li
`unattended-upgrades`, doinstaluje ho (max 240 s). `motogo-sysupdate` (= `scripts/sysupdate.sh`, žádné argumenty ani od roota):
flock `/run/lock/motogo-sysupdate.lock`, scope `motogo-sysupdate-<pid>` (`MOTOGO_SYSUPDATE_SCOPE`), `apt-get update` →
`full-upgrade` (`--force-confdef/--force-confold`, `DPkg::Lock::Timeout=600`) → `autoremove --purge` → `clean`; příznak
`/run/reboot-required` zakládá SÁM (§17); poslední dva řádky výstupu `REBOOT_REQUIRED=0|1` a `UPGRADED=<n>`; nikdy nerestartuje
služby ani systém; exit 0 / 2. Logy `/var/log/motogo-update.log`, `/var/log/motogo-sysupdate.log` (root-owned, symlink → /dev/null).

**Systém:** `systemd/52motogo-unattended` → `/etc/apt/apt.conf.d/` (`#clear Origins-Pattern` + jen `Debian-Security`,
`Automatic-Reboot "false"`, `Periodic` 1, `DPkg::Post-Invoke` hook → `/run/reboot-required`); `systemd/apt-daily-upgrade-override.conf`
→ `/etc/systemd/system/apt-daily-upgrade.timer.d/motogo.conf` (`OnCalendar=*-*-* 04:00`, `RandomizedDelaySec=20m`,
`Persistent=false`); `systemd/motogo-sudoers` `MOTOGO_SCRIPTS` + `/usr/local/sbin/motogo-sysupdate ""`; `install.sh` krok 10/14 (sudoers + polkit) a 11/14 (apt konfigurace + timer).

**Release evidence:** `.github/workflows/release-motogo-box.yml` — push do `main` v `raspberry/motogo-box/**` (nebo ručně,
vstup `commit` = plný sha z `main`; commit mimo main / neznámý se odmítne) → `INSERT INTO kiosk_releases (commit, version =
__version__ z daného commitu, message, author, committed_at, files_changed) ON CONFLICT DO NOTHING` přes `SUPABASE_DB_URL`
(psql, hodnoty jen přes `:'x'`); na tabulku čeká až ~5 min, jinak jen varování; commit starší (`committed_at`) než nejnovější
evidovaný se neeviduje (varování). Boxům nic nerozesílá.

**Velín:** `velin/src/pages/FleetUpdates.jsx` (+ `FleetUpdatesParts.jsx`, `fleetUpdateHelpers.js`) — sbalený blok
„Aktualizace řídicích jednotek (všechny pobočky)“ na stránce Pobočky: releasy, tabulka jednotek (verze/aktuálnost, `status.update`,
OS/jádro, „Restart OS potřebný“, tlačítka „Restart OS“ = `reboot {wait_idle:true, wait_idle_s}` a „Aktualizovat OS“ =
`update_system {auto_reboot:false, wait_idle_s}`), spuštění rolloutu (dialog: kanárek, soak, čekání na klid, u OS auto-reboot),
průběh (auto-refresh 15 s jen dokud běží; „Zrušit“, „Zkontrolovat teď“), nastavení (`kiosk_fleet_settings` upsert), historie 10.

**První rollout na stávajících boxech:** příkaz `update_software` vykoná ještě STARÝ controller + STARÝ `motogo-update`
(hned, bez čekání na klid, `git pull --ff-only` na větev; starý controller čeká na skript max 120 s — trvá-li déle, ohlásí
příkaz `failed` s `error: timeout`; `kiosk_device_update_error` tento výsledek IGNORUJE, rollout zůstává `canary` a rozhodne
hlášená verze nebo celkový timeout). Nový `update.sh` se tím stane `motogo-update`, ale `motogo-sysupdate`, `52motogo-unattended` a
`unattended-upgrades` se nainstalují až jeho DALŠÍM během. OS aktualizace před ním selže `sysupdate_missing`; náprava = znovu
„Aktualizovat software“.

---

**Signalizace (2026-09-25) a světlo (2026-09-26):** výpadek/nezapojení Shelly ani modulu SVĚTLA zóny NENÍ porucha — `io_problems()` zahrnuje jen zámek/kontakt, `signal_problems()` (světlo + Shelly) → `ZoneStatus.signal_offline[]` (Velín žlutě „světlo / signalizace nedostupné“), `ZoneStatus.io_problems[]` říká, který modul chybí (Velín u poruchy v závorce).

**Světla (2026-09-25):** zóna s `hw.light_until_moto_code: true` (šatna) po SECURED světlo NEzhasne — drží ho `ZoneController.light_hold_since`, zhasne `light_off_after_moto_code()` (controller.emit při ACCESS_GRANTED kind=motorcycle, jen když v šatně nikdo není) nebo pojistka `maximum_session_s` zóny v `tick`. Venek `light_mode: branch` — `OutdoorController.branch_open` z `kiosk_sync_config.branch_is_open` (kv `branch_is_open` pro start offline), ruční příkaz má přednost, `status().branch_open`.

## 26. `outdoor.py` — venek (zóna bez dveří; rozhodnutí uživatele 2026-09-11)

Zóna 9 v šabloně Brno = **venek**: prostor před displejem + venkovní osvětlení. NENÍ řádek `branch_doors` (bez zámku, kontaktu,
signalizace, dlaždice na displeji ani rezervace) — je to top-level sekce HW mapy `outdoor` (`branch_kiosk_config.hardware` i lokální
YAML, `HW_TOP_KEYS`), konfigurace `config_outdoor.OutdoorCfg` (§2), hudba = kanál `outdoor` enginu multi (§6). Velín §23, diagnostika §24.

```python
@dataclass
class OutdoorCfg:            # config_outdoor.py — from_dict tolerantní (None/ne-dict → OutdoorCfg()), to_dict kanonický bez None klíčů
    zone: int | None ; light: HwRef | None (relé Waveshare) ; audio: HwRef | None (enable relé, multi) ; audio_out: str | None
    light_after_close_s: int | None ; present: bool          # present = klíč `outdoor` v mapě existoval (i prázdný)
    light_mode: str = "auto"                                 # auto | always | off  (2026-09-14; neznámá hodnota → auto)
    music_mode: str = "session"                              # session | always | off (2026-09-14; neznámá hodnota → session)
    configured -> bool                                       # light is not None or bool(audio_out); jinak je vše no-op
    light_always / light_disabled -> bool                    # light_mode == always / off
    def light_ref(self) -> str | None                        # "wav617b[0]"
def apply_outdoor(audio_cfg: AudioCfg, outdoor: OutdoorCfg) -> list[str]   # alias oběma směry (kopie channels), vrací upozornění
def validate_outdoor(hw, channel_limits=None, seen=None) -> list[str]      # texty viz §2

class OutdoorController:     # outdoor.py; RETRY_S = 5.0, TEST_LIGHT_S = 1.0
    def __init__(self, cfg: OutdoorCfg, io, timings, audio, clock=time.monotonic)
    light_on: bool ; active: bool ; manual: bool | None ; off_at: float | None
    async def sync(self, active_zones: list[int]) -> None    # tick smyčka 250 ms (§12); nikdy nečeká déle než jeden io.set
        # VŽDY nejdřív _sync_music_mode() (viz níže), pak: light_mode != auto → _sync_light_mode() a konec (relace/doběh se neřeší)
        # relace: active=True, manual=None, off_at=None, nesvítí → io.set(light, True)
        # bez relací: active=False; manual není None → nic; svítí → off_at = now + (cfg.light_after_close_s ?? timings.light_after_close_s);
        # now >= off_at → io.set(light, False). Chyba/False z io.set → log.warning, další pokus nejdřív za RETRY_S (ruční/servisní volání
        # backoff obcházejí, force=True). Bez cfg.configured return.
    async def _sync_light_mode(self, active_zones) -> None   # always/off: active dle relací, off_at=None, want = manual ?? light_always
    async def _sync_music_mode(self) -> None                 # music_mode always → play_channel("outdoor", hold=True) když nehraje;
        # off → stop_channel("outdoor") když hraje; session = beze změny (řídí AudioMulti.sync_channels). Relace `manual` kanálu ruší,
        # proto se režim vyhodnocuje při každém ticku. Bez cfg.audio_out no-op. `music_manual is not None` → režim se NEuplatní
        # (ruční příkaz z Velína má přednost, jinak by v režimu off šla hudba zapnout jen na 250 ms).
        # V selectoru vrací play_channel False → backoff RETRY_S (jinak by se pokus opakoval 4×/s a zaplavil log).
    def set_music_manual(self, on: bool | None) -> None      # commands._music_on/_music_off (venek); None = zpět na režim
    async def set_light(self, on: bool) -> bool              # Velín/servis: manual=on, off_at=None (True drží bez relací, False zhasne do další relace)
        # chyba relé → False (Velín ok:false) a NEopakuje se (sync při manual nic nedělá) — příkaz zopakovat; retry po RETRY_S
        # platí jen pro automatické přechody (relace / doběh)
    async def on_module_reinit(self, name: str) -> None      # modul světla obnoven po all_off a light_on → znovu set(True)
    async def all_off(self) -> None                          # manual = False při light_mode=always (jinak None; jinak by tick za 250 ms znovu
        # rozsvítil a „Vše vypnout“ by venku nic neudělalo — drží do dalšího light_on nebo restartu), off_at=None, active=False,
        # světlo off (jen když svítilo), light_on=False
    async def test_sequence(self) -> dict                    # {"light": bool|None, "audio": bool|None, "error"?: "busy"|"not_configured"}
        # busy když active; světlo jen s cfg.light: on 1 s → obnovit předchozí stav (try/finally, i při zrušení), bez relé None;
        # audio jen multi + cfg.audio_out + kanál
        # nehraje → audio.test_channel("outdoor", 3); selector / bez výstupu / kanál hraje → None; výjimka testu → False
    def update_cfg(self, cfg: OutdoorCfg, timings=None)     # změna bez přestavby HW (relé světla je v hw_signature → přestavba)
    def status(self) -> dict                                 # → snapshot()["outdoor"], tvar §14
```

Chování (výchozí `light_mode: auto`, `music_mode: session`): světlo svítí od zadání kódu (první relace kterékoli zóny) do
`light_after_close_s` po poslední relaci; hudba venku hraje při jakémkoli kódu (`AudioMulti.sync_channels`, doběh
`music_after_close_s`) — jen režim multi, v selectoru `outdoor_requires_multi`.

**Režimy venku (2026-09-14, zadání uživatele):** venek se nastavuje JINAK než kóje 1–7 a šatna — ty se řídí `timings`, venek má
vlastní `light_mode` a `music_mode`. `light_mode: always` = venkovní osvětlení svítí NONSTOP bez ohledu na relace (doběh se
neuplatní — `validate_outdoor` na souběh s `light_after_close_s` upozorní), `off` = trvale zhasnuto (ani relace nerozsvítí).
Ruční příkaz z Velína/servisu (`set_light`) má přednost i v těchto režimech a drží do zrušení nebo restartu jednotky; `all_off`
ukládá v režimu `always` `manual=False`, aby „Vše vypnout“ venku opravdu zhasnulo. `music_mode: always` = hudba venku hraje
nonstop, `off` = venku nehraje nic. Neblokující upozornění: režim bez relé světla / bez audio výstupu nemá co ovládat.
Bezpečnost: relé světla nikdy na cívce zámku/světla/audia zóny (`validate_outdoor` blokuje), enable relé venku nikdy na cívce
venkovního světla (`_drop_reserved_relays`), změna relé světla z Velína = bezpečná přestavba (`hw_signature`). Žádné nové `EventKind`.
Příkazy §13, servisní endpointy §16, testy `tests/test_outdoor.py` (§21). Šablony `config/brno-9zone.yaml` + `sim-9zone.yaml`: 8 zón
+ `outdoor: {zone: 9, light: {dev: wav617b, coil: 0}, light_after_close_s: null}` (audio zakomentované jako vzor multi).

## 27. `shell.py` — servisní terminál na displeji (rozhodnutí uživatele 2026-09-20)

Technik u skříně potřeboval příkazovou řádku (Pohořelice: mrtvá I/O síť + zamčená SIM se řešily
klávesnicí připojenou k Raspberry). Displej ji proto nabízí sám — ve dvou úrovních:

| úroveň | kdy | co spustí |
|---|---|---|
| **připravené příkazy** (`shell.PRESETS`) | vždy po zadání diagnostického kódu / servisního hesla | pevné `argv`, BEZ shellu (`ip`, `nmcli`, `mmcli`, `systemctl`, `journalctl`, `ping`, nahození `motogo-lan`/`motogo-lte`, USB reset, restart služeb, reboot) |
| **volné psaní** | po zadání **servisního hesla** (i OFFLINE), nebo když ho Velín odemkl příkazem `shell_unlock` (5–240 min, výchozí 30) — samotný diagnostický kód nestačí | `bash -c <text>` pod uživatelem `motogo` |

**Offline je hlavní případ použití (rozhodnutí uživatele 2026-09-20).** Terminál je potřeba přesně tehdy,
když pobočka nevidí Velín — příkaz `shell_unlock` by tam nikdy nedorazil. Servisní heslo se proto počítá
jako oprávnění samo o sobě: ověří se i offline z HMAC cache (nejvýš 3 dny bez synchronizace,
`SERVICE_CACHE_MAX_AGE_S`) a kdo ho zná, už teď umí servisním panelem otevřít každou kóji, takže shell
BEZ rootu jeho oprávnění nerozšiřuje. Když je pobočka offline déle než 3 dny (cache hesel propadla),
zůstává lokální `diagnostics.code` a s ním **připravené příkazy** — a ty obnovu sítě pokrývají
(`nmcli con up motogo-lan`/`motogo-lte`, `mmcli`, USB reset, restart služeb, reboot, `journalctl`).

```python
menu() -> list[dict]                      # nabídka pro displej — BEZ argv
issue_token(ctrl) -> str | None ; check_token(ctrl, token) -> bool
unlock(ctrl, minutes) -> dict ; free_seconds(ctrl) -> int ; state(ctrl) -> {"free": bool, "free_s": int}
async run(ctrl, *, preset_id=None, command=None, arg=None) -> dict
#   → {ok, rc, output, truncated, label, command, took_ms, free_s} | {ok: False, error: …}
#   error: unknown_preset | invalid_arg | locked | empty
```

**Hranice oprávnění:** terminál běží jako `motogo`, tedy BEZ rootu — root smí jen to, co je vyjmenované
v `systemd/motogo-sudoers`. Root shell z displeje udělat nejde. Parametr připraveného příkazu (jediný,
`{arg}`) projde `_arg_ok()`: písmena, číslice a `.:-_`, max 64 znaků — tedy žádná mezera ani shell
metaznak. Displej posílá `preset` (id), nikdy `argv`.

**Token:** diagnostický kód vrací z `submit_code` / `POST /api/diagnostics/run` nový **`shell_token`**
(20 min, `ctrl.shell_tokens`), který platí VÝHRADNĚ pro `POST /api/service/shell`. Záměrně to není
`service_token` — ten otevírá kóje a diagnostický kód dveře otevřít nesmí. Servisní panel (servisní
heslo) používá svůj `service_token`.

**Endpoint** `POST /api/service/shell` `{service_token|shell_token, preset?, arg?, command?}`;
bez `preset`/`command` vrátí `{ok, menu, service, free, free_s}` (`service` = přihlášeno servisním
heslem → volné psaní i bez `free`). Limity: `CMD_TIMEOUT_S` 25 s (pak `rc=124`),
výstup `OUTPUT_LIMIT` 8000 znaků na displej a 2000 do logu.

**Audit:** každé spuštění → `EventKind.SHELL` → `kiosk_logs` (`source='shell'`, level `warn` při nenulovém
`rc`), v detailu `preset`, `free_text`, `rc`, `took_ms` a začátek výstupu. Ve Velíně je to v bloku
„Diagnostika (chyby & události)“.

**Stav ve Velíně:** `snapshot().shell` = `{free, free_s}` → `kiosk_devices.status.shell`; `BranchRpiZones.jsx`
kreslí chip „⌨ Terminál odemčen (N min)“ a tlačítko, které pošle `shell_unlock` (`{minutes: 30}` /
`{minutes: 0}` = zamknout). **Příkaz `shell_unlock` musí být v CHECK `kiosk_commands.command`** —
bez migrace ho Velín do fronty nevloží.

**Displej:** `ui/shell.js` (overlay `#shell`), otevírá se tlačítkem „⌨ Terminál“ v patičce diagnostiky
a „⌨ Servisní terminál“ v servisním panelu; klávesnice `MG.Keyboard` v režimu `shell` (písmena, číslice
a řádek `-_./:|>*~` + mezera). Fyzická klávesnice míří do terminálu, dokud je otevřený (`app.js`).

## 28. `handover.py` — vedený tok šatna → protokol → motorka (rozhodnutí uživatele 2026-09-25)

Zadání (SPEC §9 odstavec „Šatna“, §10, §13 rozhodnutí 2026-09-25): kód šatny dostane jen rezervace s výbavou k vyzvednutí;
po zavření šatny (nebo po kódu motorky u vlastní výbavy) se na displeji podepisuje předávací protokol; **nikdo nedostane motorku
bez podepsaného protokolu** a **podpis se nikdy neztratí**. Kiosk vede zákazníka krok za krokem, špatné pořadí nepustí.

Tři moduly: `handover.py` (stavový automat + snapshot), `handover_submit.py` (podpis z displeje, odeslání fronty, otevření kóje)
a od 2026-09-28 `handover_lock.py` (zámek přejímky, níže). Signatury odpovídají implementaci 1:1 (kontrola 2026-09-28):

```python
# handover.py
KV_HANDOVER = "handover" ; ITEM_MAX_AGE_S = SIGNED_KEEP_S = 24*3600 ; DONE_TTL_S = 5.0 ; DEFAULT_IDLE_S = 120
STAGE_PROTOCOL, STAGE_DONE = "protocol", "done" ; GEAR_KEYS = ("helmet","jacket","pants","boots","gloves")
@dataclass
class HandoverItem:
    booking_id: str ; kind_origin: str = "accessories"   # 'accessories' | 'motorcycle' (kód, který položku vyvolal → code_kind PROTOCOL_SHOWN)
    zone: int | None = None ; data: dict = {} ; is_child: bool = False
    stage: str = "protocol"                     # protocol (formulář) | done (toast 5 s, jen v paměti)
    visible: bool = False ; then_open: dict | None = None   # {zone, booking_id, kind, source} — JEN dokud je overlay viditelný
    shown_at: float | None = None ; last_touch: float = 0.0 ; dismissed_at: float | None = None
    shown_logged: bool = False ; created_at: float = 0.0 ; in_flight: bool = False   # in_flight = submit právě běží
    moto_id: str | None = None                  # 2026-09-29 (§30): `protocol.moto_id` — km převzetí z neodeslaného vrácení téže motorky
    needs_locker: bool = False ; gear_only: bool = False ; sizes_catalog: dict | None = None   # 1.3.0 (§33): výbava bez motorky
    # persist (PERSISTED): booking_id, kind_origin, zone, data, is_child, shown_at, last_touch, dismissed_at, shown_logged, created_at, moto_id,
    #   needs_locker, gear_only, sizes_catalog
    def persisted(self) -> dict ; @classmethod def from_dict(cls, d) -> HandoverItem | None   # vždy visible=False, then_open=None

class HandoverManager:
    def __init__(self, ctrl: BoxController, clock: Callable[[], float] = time.time) -> None
        # storage/timings bere z ctrl (ctrl.storage; idle_s = ctrl.hardware.timings.handover_idle_s, jinak 600). _load():
        # kv 'handover' = {items: [persisted…], signed: {booking_id: ts}, lock: {…}|null} (jen stage protocol, bez in_flight,
        # BEZ then_open/podpisů), gear_sizes z load_code_cache()['gear_sizes'], refresh_queue(). Po startu je vše skryté
        # (restart nikdy neotevře kóji); zámek přejímky restart přežije (vyprší po lock_s jako jindy).
    items: dict[str, HandoverItem] ; signed: dict[str, float]     # signed = potvrzené podpisy (server / úspěšný upload), TTL 24 h
    protocols: dict[str, dict]                   # rr.protocol z grantu šatny (remember) — pro okamžik zavření dveří
    gear_sizes: dict ; queue_state: dict         # číselník ze sync; {pending, failed} z protocol_queue_status (§7)
    inflight: set[str] ; wake: asyncio.Event     # per-booking zámek podpisu; probuzení protocol_loop
    lock: HandoverLock                           # 2026-09-28 zámek přejímky (handover_lock.py, níže); on_change = _save
    idle_s: int  (property) ; lock_s: int (property = ctrl.hardware.timings.handover_lock_s, jinak DEFAULT_LOCK_S 300)
    def active(self) -> HandoverItem | None      # nejvýš JEDNA viditelná; zviditelnění jiné skryje ostatní (priorita: nově vyvolaná)
    def remember(self, rr: ResolveResult) -> None   # controller_codes po úspěšném grantu accessories
    def signed_local(self, booking_id: str) -> bool  # v `signed` NEBO v protocol_queue pending/failed (podpis čeká → hradlo neplatí)
    def then_open_valid(self, item, now=None) -> bool   # visible ∧ stage protocol ∧ then_open ∧ now − last_touch < idle_s
    async def on_wardrobe_closed(self, zone: int, booking_id: str | None, protocol: dict | None = None) -> str | None
        # hook §11 (controller volá BEZ protocol → protocols[bid] / cache protocol_for): signed nebo required=False (i `absent`)
        # → toast 'done'; protocol None → None (warning protocol_state_unknown); signed_local → None; jinak položka visible
        # (kind_origin accessories, then_open None) → 'protocol' (PROTOCOL_SHOWN při prvním zobrazení).
        # 2026-09-28: PŘED tím vždy `lock.set(bid, zone, customer_name z protokolu)` — při KAŽDÉM zákaznickém zavření
        # (protocol / done / neznámý stav); booking_id None (servisní relace) zámek nemění.
    async def require_before_open(self, rr: ResolveResult, zc: ZoneController, source: str) -> bool
        # kind motorcycle & rr.protocol.required & not signed_local → položka visible (kind_origin motorcycle, zone = zc.number)
        # + then_open {zone, booking_id, kind:'motorcycle', source} → True (kóje se NEotevře); rr.protocol None → False (FAIL-OPEN,
        # warning 'protocol_state_unknown'); required=False / `absent` → False (bez paměti)
    async def submit(self, booking_id, form, signature, code, source: str = "ui") -> dict   # = handover_submit.submit (níže)
    async def mark_signed_remote(self, booking_id: str, *, may_open: bool = False) -> dict | None
        # podpis potvrzený serverem: signed[bid]=now, protocols.pop, položku odstranit (in_flight → nechat, otevření řeší submit);
        # may_open=True (JEN příkaz protocol_signed) a then_open_valid → atomický pop then_open → open_zone → opened;
        # jinak je-li visible → toast DONE. reconcile volá may_open=False → z cesty sync/boot se kóje NIKDY neotevře. Idempotentní.
    async def forget(self, booking_id: str) -> None   # rezervace v protocols[] sync chybí → jen odstranit (visible → DONE), bez signed
    def dismiss(self, booking_id: str) -> bool   # visible=False, then_open=None, dismissed_at (done toast → smazat); False = neznámá
    def touch(self, booking_id: str) -> bool     # last_touch=now jen u viditelné (+ lock.touch téže rezervace); False = není viditelná
    def tick(self, now: float | None = None) -> None   # tick_loop 250 ms: lock.expire(now); idle_s → visible=False, then_open=None
                                                 #   (ne při in_flight); toast po DONE_TTL_S a položky po ITEM_MAX_AGE_S smazat; signed po SIGNED_KEEP_S
    async def reconcile(self, protocols: Any, gear_sizes: Any = None) -> None   # po KAŽDÉM syncu (§12): gear_sizes uložit; protocols
        # ne-list (starý backend) → nic; protocols[bid] obnovit (chybí → {required:False, absent:True}); required=true → smazat
        # zastaralé lokální `signed` (server je zdroj pravdy); položky: chybí → forget, required=false → mark_signed_remote(may_open=False),
        # required=true → obnovit data/is_child
    def busy(self, now=None) -> bool             # active() stage protocol a (in_flight nebo last_touch < idle_s) NEBO lock.active(now)
                                                 #   → updater._idle_reasons 'protocol' (§25) a odklad přestavby HW (§12) — skryté položky NEblokují
    def retry_failed(self) -> int                # protocol_queue failed → pending + wake (příkaz reload/sync_config §13)
    async def flush(self) -> int                 # = handover_submit.flush (protocol_loop)
    def refresh_queue(self) -> None ; def state_dict(self) -> dict ; def status(self) -> dict   # snapshot['handover'] (§14) vč. `lock`
        # 1.2.11: active.sizes = _sizes(is_child) přes gear_limits.allowed_sizes; active.data = kopie, gear = gear_limits.clamp_gear

# gear_limits.py (1.2.11, 2026-10-10, zadání majitele) — velikosti výbavy na samoobsluze (jednotka je VŽDY samoobsluha)
ORDER = ("XXS","XS","S","M","L","XL","2XL","3XL","4XL","5XL","6XL") ; ALIASES = {"XXL":"2XL","XXXL":"3XL","XXXXL":"4XL",…}
LIMITS = {"helmet": ("S","3XL"), "jacket": (None,"4XL"), "pants": (None,"4XL"), "gloves": (None,"4XL")}   # boots/kukla bez meze
FALLBACK = {"helmet": S..3XL, "jacket"|"pants"|"gloves": S..4XL}   # klíč chybí / prázdný v gear_sizes (živě chybí `jacket`)
def rank(size) -> int | None                 # trim + upper + alias; None = pořadí hodnotu nezná (čísla bot, dětské texty)
def size_ok(key, size, is_child=False) -> bool   # dětská motorka, klíč bez meze a neznámá hodnota → vždy True
def allowed_sizes(key, sizes, is_child=False) -> list   # dospělý: prázdno → FALLBACK; filtr size_ok; pořadí/zápis z číselníku
def clamp(key, size, offered, is_child=False)    # mimo rozsah → NEJBLIŽŠÍ dle pořadí z `offered` (shoda vzdálenosti → dřívější),
                                                 #   bez kandidáta mez (4XL / S / 3XL); NIKDY prázdno; v rozsahu / neznámé beze změny
def clamp_gear(gear, sizes, is_child=False)      # kopie data.gear se clamp velikostmi (vstup nemění); deterministické (UI gearSig)
# UI (handover.js) beze změny: předvybraná velikost je po clamp v nabídce, `unshift` tak přidá jen hodnotu v rozsahu mimo číselník.
# Podpis zapíše posunutou velikost do rezervace (edge gear.ts tutéž mez vynucuje i pro appku). Testy test_gear_limits.py.

# handover_lock.py (2026-09-28) — zámek přejímky: po zavření šatny jen kódy téže rezervace, dokud se neotevře kóje motorky
DEFAULT_LOCK_S = 300 ; def iso_ts(ts) -> str | None
class HandoverLock:
    def __init__(self, clock, lock_s: Callable[[], int], on_change: Callable[[], None])   # on_change = persist (HandoverManager._save)
    state: dict | None                           # {booking_id, zone, since, last_activity, customer_name} — kv 'handover' klíč 'lock'
    lock_s: int (property) ; booking_id: str | None (property)
    def load(self, raw) -> None ; def to_dict(self) -> dict | None
    def active(self, now=None) -> bool           # state a now − last_activity < lock_s
    def blocks(self, booking_id, now=None) -> bool   # active a booking_id ≠ state.booking_id → submit_code odmítne (handover_in_progress)
    def set(self, booking_id, zone, customer_name=None) -> None   # on_wardrobe_closed: nová rezervace = nový zámek (since=now, aktivní
                                                 #   zámek jiné rezervace přebírá — latest close wins), táž = jen last_activity (+zone)
    def touch(self, booking_id) -> bool          # aktivita téže rezervace (přijatý kód, dotyk/podpis protokolu) → last_activity=now
    def release(self, booking_id=None, reason="") -> bool   # kóje motorky otevřena (submit_code grant, open_zone po podpisu /
                                                 #   protocol_signed); None = bez ohledu na rezervaci (BoxController.all_off = servisní „Vše vypnout“)
    def expire(self, now=None) -> bool           # tick: bez aktivity ≥ lock_s → state=None (warning) — walk-away kiosk nezasekne
    def status(self, now=None) -> dict | None    # snapshot: None | {booking_id, zone, until (ISO last_activity+lock_s), customer_name}

# handover_submit.py
SIGNATURE_MAX_BYTES = 150*1024 ; QUEUE_BATCH = 20
def signature_bytes(signature) -> int | None    # dekódované bajty PNG data-URL (týž vzorec jako edge util.ts a ui/signature.js); None = neplatná
async def open_zone(hm, then_open, item=None) -> tuple[dict | None, str | None]   # zc.grant_access(kind, source) → ({zone, kind, message}, None)
                                                 #   2026-09-29 (§30): kind motorcycle = PŘEVZETÍ → detail {odometer_phase:'out'} a po ok
                                                 #   `ctrl.odometer.on_pickup_opened(bid, item.data, item.moto_id)` (fáze out, start_km)
                                                 #   | (None, 'zone_not_configured'|busy|door_open|lock_failed|io_offline|fault) + ACCESS_DENIED
                                                 #   ok a kind motorcycle → hm.lock.release(bid) (2026-09-28; submit i protocol_signed)
async def submit(hm, booking_id, form, signature, code, source="ui") -> dict   # {ok, status, opened, error, locked_until?} (§16)
    # kontroly: not_pending → in_progress → missing_signature → signature_too_large → then_open_valid? jinak _verify_code
    #   (lockout → locked; resolve_code online/offline: týž booking_id ∧ (error pickup_too_early ∨ pickup_gate.blocks) →
    #   {error:'pickup_too_early', release_at} bez trestu (2026-10-01, §31; podpis se neuloží); kind motorcycle & týž booking_id →
    #   then_open, jinak code_mismatch + register_failure/PIN_INVALID (vlastní kód šatny bez trestu; platný kód JINÉ rezervace
    #   vč. jejího pickup_too_early = hádání)); pak in_flight=True, then_open pryč z položky (atomicky),
    #   hm.lock.touch(bid) (podpis = aktivita zámku). 2026-09-29 (§30): `form.mileage` určuje JEDNOTKA —
    #   `ctrl.odometer.pickup_mileage(item.data, item.moto_id)` = max(data.mileage, neodeslané vrácení téže motorky, vrácení přijaté
    #   serverem < 5 min) (UI hodnota se přepíše).
    # pořadí: (1) storage.protocol_queue_put(bid, {booking_id, form, signature, signed_at, lang?}, kv=('handover', state_dict()))
    #   — JEDNA transakce (§7); výjimka → stored=False; Event PROTOCOL_SIGNED; (2) upload_one → saved | already_filled |
    #   queued (síť/5xx/404) | failed (4xx trvale); položka pryč z items; not stored ∧ result ∈ {queued, failed} → error
    #   'storage_failed' (podpis se NEVYDÁ); (3) signed[bid]=now → open_zone(then_open) → opened | error = důvod;
    #   status = already_filled | saved | queued (POZOR: i `failed` se hlásí jako 'queued' a kóje se otevře — fail-open,
    #   položka `failed[]`, Velín badge)
async def upload_one(hm, booking_id, payload) -> str   # api.submit_protocol: ok → protocol_queue_done + signed → 'saved'/'already_filled';
                                                 #   permanent → protocol_queue_fail(failed) + PROTOCOL_UPLOAD_FAILED → 'failed'; jinak fail(pending) + wake → 'queued'
async def flush(hm) -> int                       # protocol_loop: pending nejstarší první (batch 20), přeskočí inflight; první 'queued' = konec (síť)
```

**Jazyk protokolu (1.2.12, 2026-10-11, audit EDGE-DOC-10):** UI posílá v `POST /api/protocol/submit` volitelné pole `lang` =
jazyk obrazovky při podpisu (`MG.i18n.lang`, jeden z `cs en de es fr nl pl uk`); webserver ho vloží do KOPIE formuláře
(`form.lang`, řetězec; jiný typ / prázdné se ignoruje) a `handover_submit.doc_lang` ho z formuláře vyjme a ověří: platný jazyk
≠ `cs` → `payload.lang` (trvalá fronta i tělo edge — `submit_protocol` rozbaluje payload, takže edge dostane `body.lang`
a `form` bez `lang`); `cs` (výchozí obrazovka, po nečinnosti se na ni displej vrací) i neplatná hodnota → pole se neposílá a edge
vezme jazyk rezervace (`detect_customer_language`). Edge `submit-handover-protocol` (mode `kiosk`) pak vytvoří protokol
„jazyk zákazníka / česky“ se závazným českým zněním (cs = jen česky, beze změny) a e-mail zákazníkovi pošle s `language` téhož
jazyka. Položky fronty ze starších verzí (bez `lang`) se odesílají beze změny (= jazyk rezervace). Žádný nový příkaz, žádná
změna sítě ani DB.

`protocol_loop` (`controller_loops`, každých `PROTOCOL_FLUSH_S` = 30 s + hned po `handover.wake` — nový podpis, obnovené spojení
v heartbeat smyčce, `retry_failed`): `handover.flush()`. `success`/`already_filled` → řádek smazat + `signed`, 4xx mimo 404/408/429 →
`status='failed'` + `PROTOCOL_UPLOAD_FAILED` (`kiosk_log_event`, Velín badge) — řádek zůstává pro diagnostiku, síť/5xx/404 → další
pokus bez limitu. Fronta je oddělená od outboxu (§9 `flush_outbox`): žádné `break` sdílené fronty, žádné mazání po N pokusech ani
při přetečení.

**Pravidla (z recenze návrhu):** (1) `then_open` platí VÝHRADNĚ dokud je overlay viditelný — `dismiss`, idle i start procesu ho
ruší; kóje se otevře jen v odpovědi na `submit` z displeje nebo na příkaz `protocol_signed` (`may_open=True`) doručený během
viditelného overlaye s platným `then_open` (stejná podmínka jako u `submit`); `reconcile` po syncu volá `may_open=False` a při
startu se `then_open` maže → z cesty sync/boot se nikdy neotevře. (2) Pruh CLOSE_DOOR není položka — UI ho odvozuje ze živého stavu
zóny (§16). (3) Dismissnutá položka se sama znovu neukáže — jen kódem motorky téže rezervace nebo dalším DOOR_CLOSED šatny téže
rezervace. (4) `protocol is None` → hradlo se neuplatní (fail-open, offline filosofie SPEC); `absent` (v seznamu `protocols[]` chybí)
→ fail-open BEZ paměti (nikdy se nezapíše do `signed`); `required=true` s prázdným `data.gear` → hradlo ANO (jen podpis).
(5) Zdroj pravdy o podpisu odjinud je `protocols[]` ze sync; `protocol_signed` (expirace 10 min) je urychlení. (6) `_sessions_active()`
se nemění; klid pro aktualizace/přestavbu = zóny ∨ `handover.busy()`. (7) Servisní kódy <prefix>A–H, servisní heslo a `open_door`
z Velína protokol nespouští ani nevyžadují (`booking_id=None`). (8) Aktivace rezervace zůstává při `ACCESS_GRANTED` kódem motorky
(DB `_activate_booking_on_door_open`) — podpis ji nespouští. (9) Snapshot/status ani `kiosk_logs` nikdy nenesou PNG podpisu; cache
`protocols[]` drží jen blízké nepodepsané rezervace (§22). (10) Podpis pořízený na displeji se nikdy neztratí, ale kóje se otevře
i když ho edge později (nebo hned) trvale odmítne — náprava = oprava na serveru + Velín „Znovu synchronizovat“ (`retry_failed`).
(11) **Zámek přejímky (rozhodnutí majitele 2026-09-28, `handover_lock.py`):** po zavření šatny zákazníkem (KAŽDÉ zákaznické
`on_wardrobe_closed` — protocol, done i neznámý stav) přijímá kiosk JEN kódy téže rezervace (kód motorky, případně znovu kód
šatny), dokud se neotevře její kóje motorky (grant v `submit_code`, `open_zone` po podpisu z displeje i po `protocol_signed`);
platný kód JINÉ rezervace → `handover_in_progress` („Nejprve musí být dokončena předchozí přejímka…“) + ACCESS_DENIED, bez
lockoutu. Cíl: nikdo se nehromadí v šatně, každý podepíše a jde jeden po druhém. Zámek NIKDY nezasekne kiosk: bez aktivity
(kód, dotyk/podpis protokolu, další zavření šatny) vyprší po `handover_lock_s` (300 s, `tick`); servisní hesla, pevné kódy
<prefix>A–H a diagnostika ho neberou v potaz; servisní „Vše vypnout“ (`BoxController.all_off`) ho uvolní; HW přestavba/aktualizace
se během něj odkládá (`busy()`); neúspěšné otevření kóje ho nechává (zákazník zadá kód znovu). Persist v kv `handover` (`lock`),
snapshot `handover.lock` (§14), UI pruh `#handover-lock` (§16). Hláška šatny (dveře otevřené se zákaznickou relací) je od téhož
dne MODÁLNÍ přes celý displej až do zavření dveří (§16) — dál odvozená jen ze živého stavu zóny, ne položka.
(12) **Vrácení (2026-09-29, §30):** `on_wardrobe_closed` rezervace, jejíž motorka je podle jednotky v kóji
(`ctrl.odometer.returned(bid)` = lokální fáze `in`), vrací `None` HNED — šatna je vrácení výbavy: žádný zámek přejímky, žádný
toast „teď zadejte kód motorky“ ani protokol převzetí. Kód motorky při vrácení hradla převzetí (`locker_first`,
`protocol_required`) nevolá vůbec (§12).

Endpointy §16, snapshot §14, příkaz §13, události §15, storage §7, RPC/edge §22, testy §21 (`test_handover.py`).


**Diagnostika — krok `lte` (2026-09-26, RNDIS-aware):** report `lte` nese kromě polí z `mmcli`/`nmcli` i `mode`
(`health.lte_mode` z config.yaml), `usb_mode` (`qmi` = PID 1e0e:9001 na USB, `rndis` = 9011, `null` = modem na USB není),
`iface` + `ipv4` (wwan0/usb0), `mm_active`. Protokol: v RNDIS je stav OK podle adresy `usb0` (mmcli se ignoruje; bez adresy
fail `rndis_no_ip`); v QMI je `unavailable` s modemem NA USB **fail** („MM ho nevidí — mrtvý QMI kanál“, hint `modem_gone`),
bez modemu na USB fail/warn dle internetu; řádek „Modem na USB“ (fail bez modemu, warn při nesouladu režimů `lte_mode_mismatch`)
a „Režim modemu“. Souhrn `lte` = `connected`/`no_address` v RNDIS.

## 29. `screen_mirror.py` — zrcadlení obrazovky kiosku ve Velíně + vzdálený tap (rozhodnutí uživatele 2026-09-27)

Zadání: „Ve Velíně zrcadlit obrazovku kiosku a na dálku ji ovládat, nebo jen zrcadlit.“ Rozhodnutí 2026-09-27: obojí hned
(ovládání za přepínačem „Ovládat“), kiosk během relace NIC nezobrazuje.

**Jak:** Chromium na displeji má `--remote-debugging-port=9222` (`scripts/kiosk-ui.sh`, `CDP_PORT`; JEN 127.0.0.1 — nikdy
`--remote-debugging-address`/`--remote-allow-origins`; politika `RemoteDebuggingAllowed: true`). `ScreenMirror(api, local.screen)`
(`ctrl.screen`) se na žádost Velína připojí na WS stránky (`GET /json/list` → `type=page`), `Page.startScreencast {jpeg, quality 45,
maxWidth 960, maxHeight 540}`; Chromium posílá snímek jen při překreslení, navíc SHA-1 dedup + limit `max_fps` (výchozí 1;
poslední snímek vždy dojde) → RPC `kiosk_push_screen_frame(session_id, seq, frame b64, w, h, meta)` PŘÍMO (bez outboxu). Bez
změny obrazu jen ping á `ping_s` (10 s, `frame=NULL`), z odpovědi `{active, control}` se řídí konec relace a ovládání.
Konec: `active:false` (Velín zavřel panel / keepalive vypršel), TTL `max_session_s` (600), `stall_s` (60 s bez úspěšného pushe),
Chromium nedostupné (po reloadu UI 3× reconnect). Ack snímku a `stopScreencast` se posílají bez čekání na odpověď (`send`) —
odpovědi rozděluje smyčka příjmu. Bez relace = 0 dat; typicky 5–8 MB / 10 min (~50 kB/snímek).

**Vstup:** `tap(x, y)` (0..1, ořez) → `Page.getLayoutMetrics` (cssVisualViewport) → `Input.dispatchMouseEvent` moved/pressed/released
(= klik, stejná cesta jako dotyk: klávesnice `keyboard.js` i podpis). Nativní `window.prompt` terminálu (§27) screencast nevidí →
`Page.javascriptDialogOpening` → `meta.dialog {type, message}` v dalším pushi; Velín odpoví `screen_input {kind:'dialog', text|null}`
→ `Page.handleJavaScriptDialog`. Pojistky: jen `control`, jen aktivní relace, `sent_at` starší 5 s → `stale_input`, max 5/s.
`command_loop` polluje 1 s, dokud běží relace s `control` (jinak 10 s + realtime wake).

**Konfigurace** `config.yaml screen: {cdp_port, max_fps, quality, max_width, max_session_s, ping_s, stall_s}` (`ScreenCfg`).
**Snapshot** `remote_screen {active, control, since, session_id, frames, bytes, last_error, stop_reason}`.
**Diagnostika** (Program a služby): „Vzdálená obrazovka (CDP)“ — `ss -ltnH` + `/json/version`: ok jen na loopbacku; mimo loopback =
**fail** (hint `cdp_exposed`); bez portu = fail (`cdp_missing`, po aktualizaci se motogo-ui restartuje s přepínačem).
**Backend** `20260927b_kiosk_screen_mirror.sql`: `kiosk_screen_sessions` (1 aktivní / zařízení, `control`, `expires_at` keepalive,
`ended_at` → trigger smaže snímek), `kiosk_screen_frames` (1 řádek / zařízení, realtime), RPC `kiosk_push_screen_frame` (auth
zařízení, ≤ 256 KiB, ≥ 200 ms mezi snímky, vrací `{ok, active, control, expires_at}`), CHECK `kiosk_commands` + `screen_mirror`,
`screen_input`. **Velín** `BranchRpiScreen.jsx` (tlačítko „🖥 Obrazovka“ na kartě jednotky → overlay přes celou obrazovku, stavový
řádek stáří/počet/MB/zbývá, přepínač „Ovládat“, klik = tap v procentech, dialog), `screenMirrorHelpers.js` (start = insert relace +
příkaz, keepalive á 30 s, stop = `ended_at` + `screen_mirror {on:false}`, realtime `kiosk_screen_frames` + polling 4 s → `fetchFrame`
nejdřív `seq`, celý snímek jen nový). **Testy** `tests/test_screen_mirror.py` (falešný CDP server aiohttp).

## 30. `odometer.py` — stav tachometru při vrácení (rozhodnutí majitele 2026-09-29)

Zadání: (1) km do protokolu PŘEVZETÍ doplní kiosk sám (nikdy se neptá) = stav, který zadal předchozí zákazník při vrácení;
(2) při VRÁCENÍ na samoobslužné pobočce po kódu MOTORKY displej chce stav tachometru (číselník) — bez platné hodnoty se kóje
NEotevře; jen při vrácení, nikdy při převzetí ani v appce; (3) nápověda / placeholder = poslední známý stav (`odo.hint`);
(4) věrohodnost: hodnota v [poslední známý, start_km + 1000 km/den × dny pronájmu] (mth: 24/den), mimo → displej žádá opravu,
kóje zavřená. Výchozí volby: grace 60 min (`timings.odometer_grace_min`), striktní rozsah (žádné „přijmout po N pokusech“),
bez známých km bez mezí, celá čísla, fail-open bez důkazu o převzetí.

Moduly: `odometer.py` (`OdometerManager` = `ctrl.odometer`), `odometer_rules.py` (čisté funkce: `evidence`, `bounds`,
`validate`, `rental_days`, `OdoPrompt`, `OdoPlan`), `odometer_queue.py` (`upload_one`, `flush`), `storage_odometer.py`
(fronta §7), UI `ui/odometer.js` + `ui/i18n-odometer.js` + `ui/style-odometer.css` (§16).

```python
# odometer.py
KV = "odometer" ; KEEP_S = 60*86400 ; RETRY_GRANT_S = 600 ; RECENT_ACK_S = 300 ; DEFAULT_GRACE_MIN = 60
class OdometerManager:
    def __init__(self, ctrl, clock=time.time) -> None    # wake: asyncio.Event (odometer_loop), inflight: set[reading_id]
    grace_s: float                                       # 60 × timings.odometer_grace_min (≥ 0)
    def plan(self, rr, now=None) -> OdoPlan | None       # jen kind motorcycle s booking_id; výjimka → None (fail-open)
    async def gate(self, plan, rr, zc, source, value, base) -> dict | None   # None = dál; jinak odpověď odometer_required|invalid
    async def record(self, plan, km, source, offline) -> dict    # {reading_id, km, unit}: fronta + kv v JEDNÉ transakci → event → wake
    @staticmethod def grant_detail(plan) -> dict          # {odometer_phase[, odometer_km, odometer_reading_id]}
    def commit_open(self, plan, *, protocol=None, now=None) -> None   # po úspěšném grantu kódu motorky
    def on_pickup_opened(self, booking_id, data=None, moto_id=None, now=None) -> None   # kóje po podpisu protokolu = převzetí
    def pickup_mileage(self, data, moto_id) -> int | None   # max(data.mileage, odometer_queue_max_km(moto_id), recent < RECENT_ACK_S)
    def note_accepted(self, moto_id, km) -> None           # upload_one: server čtení přijal → `recent[moto_id]` (jen km převzetí)
    def returned(self, booking_id) -> bool                # lokální fáze 'in' (handover.on_wardrobe_closed)
    def status(self) -> dict ; def retry_failed(self) -> int ; async def flush(self) -> int
# odometer_rules.py
@dataclass class OdoPrompt: booking_id, unit ('km'|'mh'), hint, min, max, days, zone ; def public() -> {unit, hint, min, max, days, zone}
@dataclass class OdoPlan: booking_id, phase ('out'|'in'|None), at, phase_after='out', moto_id, unit, prompt, reading ; returning = phase_after == 'in'
def evidence(odo) -> (phase, at) ; def bounds(odo, local, unit, unacked, now) -> (hint, min, max, days)
def validate(prompt, raw) -> (km, None) | (None, 'not_number'|'too_low'|'too_high') ; def rental_days(start_ts, now_ts) -> int
```

**Fázový automat** (kv `odometer` = `{b: {booking_id: {phase, at, moto_id, unit, start_km?, start_at?, last_km?, last_at?,
unopened?: {km, rid, ts}}}}`, záznamy starší 60 dní se zahazují). Stav rezervace = lokální záznam; bez něj důkaz serveru
(`evidence`: `last_open_at` + `last_open_phase`, jinak `delivered` + `delivered_at`); bez důkazu = převzetí. Rozhodnutí `plan`:
`unopened` mladší 10 min (čtení uloženo, kóje se neotevřela) → bez výzvy, totéž čtení, fáze `in`; bez důkazu → převzetí
(`out`, bez výzvy); `now − at < grace` → bez výzvy, fáze beze změny (zapomenutá věc — po převzetí i po vrácení); fáze `in`
(zaparkováno přes noc) → vyjetí `out` bez výzvy; fáze `out` → **vrácení = výzva** (`OdoPrompt`). `commit_open` po úspěšném
grantu: fáze = `phase_after`, `at` = teď jen při změně fáze / prvním lokálním záznamu (jinak čas důkazu), při převzetí
`start_at` a `start_km` (= `pickup_mileage` z protokolu), `unopened` pryč. Důsledek: vícedenní pronájem s parkováním v kóji
chce km při KAŽDÉM zaparkování, nikdy při vyjetí; server bere nejnovější přijaté čtení jako `mileage_end`.

**Hranice** (`bounds`, shodně se SQL `_kiosk_odometer` §22): hint = min = max(`odo.hint`, NEodeslané čtení téže motorky z fronty);
max = (`odo.start_km` ∨ hint) + `odo.per_day` × `rental_days(odo.start_at, now)` (dny přepočítává jednotka SVÝMI hodinami —
offline cache má `days` ze syncu); max ≤ min → min + per_day; `hint` NULL → min = neodeslané čtení (nebo nic), max NULL. Bez bloku
`odo` (stará DB): per_day 1000 / 24 dle jednotky, hint = lokální `start_km` z protokolu převzetí, dny od lokálního `start_at`.
Potvrzená (odeslaná) čtení se do meze NEpočítají — Velín „Korekce nájezdu“ (snížení motorcycles.mileage) tak zákazníka odblokuje.
Validace: celé číslo 1–7 číslic (mezery uvnitř se ignorují), meze včetně.

**Hradlo v `submit_code`** (§12): hned po zóně; `odometer_required` / `odometer_invalid` bez lockoutu a bez ACCESS_DENIED
(neplatná hodnota = ODOMETER_REJECTED warn — Velín vidí, že zákazník u kóje neprošel); platná hodnota → `record` (fronta PŘED
otevřením; disk selže → `stored=false`, level error, kóje se přesto otevře) → při vrácení se přeskočí `locker_first` i
`protocol_required` (SOS výměna bez podpisu nesmí při vrácení ukázat protokol převzetí) → `grant_access(detail=…)` →
`commit_open`. Kód motorky drží mezi dvěma POSTy jen UI (`odometer.js`, v paměti) — jednotka je bezstavová, restart nic
neotevře. Opakovaný kód do 10 min po neotevřené kóji (porucha, dveře otevřené) použije uložené čtení bez nové výzvy.

**Odesílání** (`odometer_loop`, á `ODOMETER_FLUSH_S` = 30 s + `wake` po zadání, obnově spojení a `retry_failed`): `flush` →
`upload_one` → `api.submit_odometer(payload)`; payload = `{p_reading_id, p_booking_id, p_km, p_recorded_at (ISO, UTC), p_detail
{source, offline, zone, min, max, days, unit}}`. `ok` (accepted i disputed, i `duplicate`) → řádek smazat (disputed → ODOMETER_DISPUTED
warn; accepted → `note_accepted`: km převzetí téže motorky drží ještě `RECENT_ACK_S` = 5 min, než sync přinese nové `data.mileage` —
po obnově LTE jde sync PŘED odesláním fronty a protokol na displeji má km z doby před zápisem; mez vrácení se tím NEmění); trvalé → `failed` + ODOMETER_UPLOAD_FAILED (error), řádek zůstává (zpět `reload`), ale mez ani km převzetí už NEzvedá (server ho odmítl — korekce nájezdu ve Velíně musí platit); dočasné →
`pending`, konec kola. Fronta je oddělená od outboxu (outbox by 404 „RPC chybí“ bral jako trvalé a po 50 pokusech zahazoval).

**Převzetí a šatna:** `handover_submit.submit` přepíše `form.mileage` hodnotou `pickup_mileage(item.data, item.moto_id)` (offline
fronta předchozího zákazníka / vrácení dřív než podpis); edge v `mode: kiosk` bere hodnotu jednotky, je-li kladné celé číslo.
Kóje po podpisu = `odometer_phase: out` + `on_pickup_opened`. `on_wardrobe_closed` po vrácení nic nezamyká (§28 pravidlo 12).

**Nasazení:** SQL první (aditivní; starší jednotka `odo` ignoruje a km nechce), pak canary jednotka přes rollout (§25), verze
1.1.0. Known risks (heuristika grace): vrácení do 60 min od převzetí se nezeptá (bez `mileage_end`); kóje otevřená při převzetí,
ale motorka v ní ponechaná > 60 min → při dalším kódu výzva (placeholder pomůže); SOS výměna vyzvednutá z kóje (ne přistavená)
by se brala jako vrácení. Zákazník s reálnou hodnotou mimo rozsah → telefon podpory, Velín „Korekce nájezdu“ + `open_door`,
nebo pevné servisní kódy.

---

## 31. `pickup_gate.py` — výdej až od 12:00 při slevě za pozdní vyzvednutí (rozhodnutí majitele 2026-10-01)

**Pravidlo:** na samoobslužné pobočce si zákazník znovu volí čas vyzvednutí (čas vrácení ne — smlouva do 24:00). Vyzvednutí od
12:00 u výpůjčky ≥ 2 dny = sleva 50 % na 1. den (`late_pickup_discount_amount`). Rezervaci SE SLEVOU (převzetí na pobočce, ještě
nevyzvednutou, reserved/active, ne SOS) jednotka vydá — šatnu i kóji motorky — až od `release_at` = 12:00 Europe/Prague dne
začátku (server `_kiosk_release_at`, §22). Kód zadaný dřív = hláška „Vyzvednutí až od 12:00“ + kdy (dnes za N min / datum) +
výzva změnit v appce nebo na motogo24.cz/upravit-rezervaci čas vyzvednutí na dřívější (sleva zanikne, doplatek, kód platí hned —
server přepočte `release_at`, trigger vyžádá resync). Legacy rezervace s časem `00:01` slevu nemají → bez hradla.

```python
ERROR = "pickup_too_early" ; TITLE = "Vyzvednutí až od 12:00"
def too_early(release_at, now=None, slack_s=0.0) -> bool     # ISO/datetime v budoucnu o víc než slack; chybí/nevalidní → False
def blocks(rr: ResolveResult, now=None) -> bool             # rr.ok ∧ rr.offline ∧ ne servis ∧ release_at v budoucnu (online ok = rozhodl server svými hodinami)
def minutes_left(release_at, now=None) -> int | None        # ceil, min 1
def message(release_at, now=None) -> str                    # česky; čas/datum v Europe/Prague (odometer_rules.PRAGUE)
async def refuse(ctrl, rr, base, source) -> dict            # ACCESS_DENIED (info) + {**base, kind, booking_id, error, release_at, message}
```

**Pořadí kontrol v `submit_code`** (§12): prázdný kód → lockout → lokální diagnostický kód → `not_ready` → pevné <prefix>A–H →
`resolve_code` (online RPC; síť → `LocalResolver` s hradlem z `codes[].release_at`) → okno diagnostiky (`pickup_too_early` →
`invalid_code`) → **nok `pickup_too_early` → `refuse` (bez `register_failure`)** → neplatný kód (lockout) / systémová chyba →
servisní heslo / diagnostika → **pojistka `blocks(rr)` → `refuse`** → zámek přejímky → zóna → stav tachometru → „nejdřív šatna“ →
protokol → `grant_access`. Hradlo tedy předchází zámku přejímky, výzvě šatny i protokolu; servisní kódy (heslo, <prefix>A–H,
`open_door` z Velína) ho nemají.

**Podpis protokolu z displeje** (`handover_submit._verify_code`, §28): kód TÉŽE rezervace s `pickup_too_early` (nebo ok s budoucím
`release_at`) → `{error:'pickup_too_early', release_at}`, bez trestu, podpis se neuloží a kóje se neotevře (overlay zůstává,
patička ukáže hlášku); platný kód jiné rezervace (i před 12:00) = hádání (`code_mismatch` + failure) jako dosud.

**Offline:** `LocalResolver` porovná `release_at` s hodinami jednotky (UTC, přesně); řádek bez klíče (stará cache) = bez hradla.
Změna rezervace (dřívější čas → sleva 0 → `release_at` NULL) se do cache dostane resyncem (`trg_booking_kiosk_release_sync` →
`kiosk_request_sync`); offline jednotka až po obnově spojení (do té doby hradlo z poslední cache — konzervativní).

**UI:** `ui/i18n-pickup.js` (§16) — `et/es.pickup_too_early`, skupina `pk` (`today`, `day`, `any`), `MG.i18n.pickup(releaseAt)`;
`app.js` hláška 25 s; `handover.js` patička. Žádné CDN.

**Nasazení:** SQL 20261001h první (aditivní), pak jednotky přes rollout (§25), verze **1.2.0**. Starší jednotka: online hradlo
funguje (server kód odmítne), ale ukáže obecnou chybu a zapíše RPC_ERROR; offline hradlo nemá.

---

## 32. `return_gate.py` — dokončení vrácení, 2026-10-06

**Rozhodnutí majitele (D1–D4, 2026-10-06):** vrácení na kiosku (kód motorky → km → kóje → motorka uvnitř → dveře zavřeny)
v POSLEDNÍ den pronájmu (Praha) nebo později rezervaci dokončí — SERVER (`booking_kiosk_returns` + pg_cron
`kiosk-return-completion` → `kiosk_process_returns()` každou minutu, migrace `20261006b/c`): `returned_at` = čas FINÁLNÍHO
zavření kóje podle hodin jednotky (`detail.ts`); dřívější vrácení = jen zaparkování (kódy platí dál; zůstane-li motorka v kóji
do konce termínu, dokončí se o půlnoci s časem toho zavření). Kódy dobíhají 15 min: motorka po finálním zavření kóje; šatna po
zavření ŠATNY při vrácení (šatna zavřená ≤ 90 min PŘED kójí → od zavření kóje; šatnu po vrácení nezavřel → běžná platnost,
výbava nesmí zůstat venku). Zavřením šatny „při vrácení“ se rozumí jen zavření PO posledním vyjetí motorky — zavření šatny při
převzetí výbavy se nikdy nepočítá (server `_kiosk_return_locker_close`, jednotka `observe`). Znovuotevření tímtéž kódem v okně
a nové zavření posune čas. Obsluha může vydat krátkodobý kód (D4, níže).

**Jednotka (1.2.8):** (1) události s `ts` / `session_id` / fází relace (§15 tabulka, `zone_access.new_session`);
(2) OFFLINE hradlo `return_gate.py` — online rozhoduje VÝHRADNĚ server (zneplatněný kód → `reason:'revoked'` → `code_revoked`);
(3) krátkodobý kód (`ResolveResult.temp`).

```python
KV = "return_gate"            # {"b": {booking_id: {"bay": ts, "locker": ts}}} — unixové časy jednotky; záznam > 3 dny pryč
KEEP_S = 3*86400 ; VISIT_S = 90*60 ; DEFAULT_GRACE_MIN = 15 ; ERROR = "code_revoked" ; REASON = "returned"
def grace_s(ctrl) -> float                         # 60 × timings.return_code_grace_min (≥ 0)
def observe(storage, event: Event) -> None         # BoxController.emit: SESSION_COMPLETED (success, booking_id) kódu motorky
    # s detail.odometer_phase 'in' → bay = ts události; kódu šatny → locker = ts; ACCESS_GRANTED motorky s fází ≠ 'in'
    # (out / bez fáze = vyjetí) → záznam pryč, bay i locker (šatna se počítá jen po posledním vyjetí, shodně se serverem
    # `_kiosk_return_locker_close`); temp / emergency / bez rezervace / neúspěch → nic
def blocks(ctrl, rr, now=None) -> bool             # rr.ok ∧ rr.offline ∧ ne servis ∧ ne temp ∧ booking_id ∧ return_final_from
    # ≤ bay; motorka: now > bay + grace; šatna: locker ≥ bay − VISIT_S ∧ now > max(locker, bay) + grace; jinak False (fail-open)
async def refuse(ctrl, rr, source) -> None         # ACCESS_DENIED info: code_kind=rr.kind, booking_id, detail {source,
    # reason:'returned', error:'code_revoked', closed_at, return_final_from, offline:true}
def record(storage, booking_id) -> dict            # {bay?, locker?} (testy / diagnostika)
```

**Pořadí v `submit_code`** (§12, §31): … `resolve_code` → okno diagnostiky → **`return_gate.blocks` → refuse + `code_revoked`
(bez `register_failure`)** → nok (`pickup_too_early`, známé chyby, lockout) → servis → `pickup_gate.blocks` → zámek přejímky → …
Hláška = `error_text('code_revoked')` („Tento kód už neplatí — rezervace byla … ukončena… volejte podporu“, UI `i18n-codes.js`).
`return_final_from` = `_door_code_valid_from(end_date)` (pražská půlnoc začátku posledního dne) z `kiosk_resolve_code` (úspěch kódu
s rezervací) / `codes[].return_final_from` (`kiosk_sync_config`, migrace `20261006e/f`); chybí (stará DB / cache) = bez hradla.
Pro SOS náhradu (`sos_replacement`), rezervaci s vozíkem (`trailer_moto_id`) a testovací (`is_test`) server `return_final_from`
NEPOSÍLÁ (NULL) — takové rezervace automaticky nedokončuje (řádek `skipped`, dokončí obsluha), takže ani jednotka hradlo neuplatní.
Hodiny jednotky bez RTC po restartu mohou jít pozadu → záznam / porovnání vyjde dřív → kód spíš projde (fail-open).
Změna termínu (prodloužení `end_date`) se do cache dostane resyncem (`trg_sync_door_code_window` → `branch_door_codes.valid_until`
→ `trg_door_codes_kiosk_sync` → `kiosk_request_sync`; `codes[].return_final_from` se přepočte). OFFLINE jednotka ji uvidí až po
obnově spojení. Do té doby platí hradlo z poslední cache (konzervativní, stejně jako §31): rezervace prodloužená během výpadku,
jejíž motorka byla zaparkována v PŮVODNÍ poslední den, ji offline 15 min po zavření kóje nevydá (`code_revoked`, bez lockoutu).
Resync po obnově LTE to napraví. Platnost kódu ze staré cache (`valid_until`) by ji stejně odmítla od půlnoci po původním
posledním dni (stejné chování jako v 1.2.7). Fail-open podle stáří cache se záměrně NEDĚLÁ (krátký výpadek nepokryje a po prahu
by offline pustil skutečně vrácenou motorku znovu ven — proti D2).

**Server ↔ jednotka (shoda pravidel, migrace `20261006b`):** trigger `_kiosk_return_from_door_event` (`branch_door_events` →
`booking_kiosk_returns`) a hradlo jednotky vycházejí z týchž událostí:
- **šatna jen po vyjetí** — `_kiosk_return_locker_close` bere poslední zavření šatny ≥ zavření kóje − 90 min a zároveň PO
  posledním ACCESS_GRANTED motorky s fází ≠ `in` (bez fáze = `out`); jednotka: takový grant smaže celý záznam (bay i locker);
- **vyjetí až po otevření dveří** (migrace `20261007`): grant motorky s fází ≠ `in` po zaparkování server jen poznamená
  (`detail.pending_out`); řádek přepne na `out` teprve DOOR_OPENED / zavření relace vyjetí (≥ 1.2.8 podle `session_id`
  a fáze, i pozdní otevření po OPEN_TIMEOUT; ≤ 1.2.7 jen s čekajícím grantem). Kód vyjetí, po kterém zákazník kóji
  NEotevře (OPEN_TIMEOUT), tak motorku nechá „zaparkovanou“ a po konci termínu se rezervace dokončí s časem zavření kóje;
  jednotka sama tento grant bere jako vyjetí (lokální fáze `out`, záznam `return_gate` pryč) — beze změny;
- **nouzové servisní otevření** (ACCESS_GRANTED s `detail.emergency`) server ignoruje a do párování zavření (≤ 1.2.7) nebere;
  jednotka ho v `observe` taky ignoruje;
- **opakovaný kód motorky po zaparkování** (fáze `in`, v grace odometru) přepne řádek na `returning`; neotevře-li zákazník
  dveře, OPEN_TIMEOUT relace toho kódu vrátí řádek zpět na `parked` (motorka pořád stojí v kóji, dokončení proběhne); jednotka:
  grant fáze `in` ani OPEN_TIMEOUT záznam nemění;
- **znovuotevření v potvrzovacím okně** (DOOR_OPENED téže relace, fáze `in`, jen ≥ 1.2.8) přepne zaparkovaný řádek na
  `returning` — dokončení počká na DALŠÍ zavření (`closed_at` = pozdější, D3); nezavře-li dveře, nedokončí se (obsluha,
  SESSION_OVERTIME). Jednotka zapisuje `bay` jen ze SESSION_COMPLETED: další zavření téže relace `bay` posune, do té doby hradlo
  počítá s prvním zavřením (dveře jsou otevřené v téže relaci, kód není potřeba);
- **krátkodobý kód na kóji** (ACCESS_GRANTED `booking_id` null, kind `motorcycle`, ne nouzový) přepne zaparkovaný řádek té kóje
  (`returning`/`parked`, starší čas) na `out` — motorka mohla odjet, automatika ji nedokončí (Velín: obsluha). Záznam hradla
  jednotky temp grant nemění — na hradlo to vliv nemá: zaparkování před posledním dnem hradlo nemá a vrácení v poslední den
  server do ~2 min (QUIET) dokončí (dokončený řádek je terminální, temp grant ho nemění);
- **`ts`** server validuje proti `created_at` (> +5 min / < −30 dní → `created_at`, `_kiosk_event_ts`) — trigger i cron
  vyhodnotí tutéž událost stejně.

**Krátkodobý kód (D4):** Velín → detail rezervace → „Vydat krátkodobý kód“ (`admin_issue_temp_door_code`, tabulka
`branch_temp_codes`, 6 číslic, 5–240 min, lze zrušit). Online `kiosk_resolve_code` → `{ok, kind: door_kind, booking_id: null,
temp: true, temp_code_id, box_number, door{…}, door_configured: true, release_at/protocol/odo: null}`; prošlý (24 h) / zrušený →
`reason 'expired'|'revoked'` (bez lockoutu); offline `codes[]` řádek stejného tvaru s `temp: true` (HMAC `h`, bez id).
Jednotka: `__post_init__` vynuluje rezervaci a hradla, druh mimo kóji/šatnu = `invalid_code`; `submit_code` otevře JEN zónu dle
`door_id` (motorka i `box_number`) — bez odometru, `locker_first`, protokolu, zámku přejímky (neblokuje, nedotkne se, neuvolní)
a hradla vrácení; ACCESS_GRANTED `detail {temp: true, temp_code_id?}`; zavření šatny bez rezervace handover nespouští.

**Kompatibilita / nasazení:** SQL jde dřív než rollout jednotek. Jednotka ≤ 1.2.7: online i offline (řádek `booking_id: null`)
krátkodobý kód otevře správné dveře bez km / protokolu / výzvy šatny a bez výjimky (ověřeno sondou nad 1.2.7: kóje 3 i šatna,
online i offline) — vedlejší účinky (jen úspěšný krátkodobý kód MOTORKY): (a) zavolá `lock.release(None)` a uvolní zámek
přejímky JINÉ rezervace, pokud právě běží (měkké hradlo, sám by vypršel do 10 min; + varování `protocol_state_unknown` v logu;
kóji té rezervace bez jejího podepsaného protokolu stejně neotevře — nanejvýš se překryjí dvě přejímky a zákazník zadá kód motorky
znovu); (b) zhasne světlo šatny držené „do kódu motorky“ (1.2.7 `emit` zhasíná na KAŽDÝ ACCESS_GRANTED motorky, 1.2.8 hlídá
`not detail.temp`) — kosmetické. Opraveno v 1.2.8 (`and rr.booking_id` u `require_before_open` i `lock.release`) → rollout 1.2.8
hned po nasazení `20261006d/e/f`; do té doby obsluha ví, že krátkodobý kód na kóji může ukončit cizí rozběhnutou přejímku. Hradlo
krátkodobých kódů podle `kiosk_devices.app_version` v SQL záměrně NENÍ (vypnulo by D4 celé flotile a textové porovnání verzí
`1.2.10` < `1.2.8` je chybné). Nové klíče (`return_final_from`, `temp`, `temp_code_id`) 1.2.7 ignoruje → bez offline hradla
vrácení (offline kód platí do půlnoci po posledním dni / do dalšího syncu) a bez `ts`/`session_id` (server páruje zavření
s posledním nenouzovým ACCESS_GRANTED rezervace do 12 h; `ts` := `created_at`).

---

## 33. `handover_gear.py` — výpůjčka výbavy bez motorky (1.3.0, rozhodnutí majitele 2026-10-22)

**Zadání (DESIGN výpůjčky výbavy, rozhodnutí 1.3–1.5):** výpůjčka výbavy je řádek `bookings` s `booking_kind='gear'` (`moto_id`
NULL, pobočka = `bookings.branch_id`). Na samoobslužné pobočce dostane zákazník JEN kód brány (mimo kiosk) a kód ŠATNY — nikdy
kód motorky. Šatna je celé převzetí i vrácení:
1. **Převzetí:** kód šatny → šatna (bez držení hudby/relace „do kódu motorky“ — `hold_until_moto_code` se nenastaví, místo toho
   `light_off_on_secure = True`, světlo zhasne s koncem relace) → zavření → protokol JEN s výbavou: objednané položky (sloupce
   řidiče; bez spolujezdce a bez výbavy navíc — každá položka je placená), velikosti z `protocol.sizes_catalog` (ceník výpůjčky
   ∩ meze samoobsluhy, znovu prohnané `gear_limits.allowed_sizes`), „✕ Neberu“ smí, ale aspoň jedna položka musí zůstat
   převzatá (`hg.pickOne`, edge poslední položku taky neodebere); krok 2 = podpis + **„Kód šatny“** (identita = kód šatny TÉŽE
   rezervace, `handover_submit._verify_code`; kód jiné rezervace = hádání jako dosud). Kóje se neotvírá; **zámek přejímky končí
   podpisem** (displej `submit`, Velín/appka `mark_signed_remote`) nebo vypršením `handover_lock_s` jako dosud („Zpět“ ho nechává —
   zákazník protokol vyvolá dalším zavřením šatny). Podepsáno jinde (Velín / appka — i příkaz `protocol_signed`, který plní
   `hm.signed`) a výbava ještě nevyzvednutá → zavření šatny = převzetí → jen toast `hg.signed`, bez zámku a bez dotazu.
2. **Vrácení (varianta B):** zavření šatny PODEPSANÉ výpůjčky (`signed` / fronta podpisů / `protocol.required=false` / offline
   `absent`), jejíž výbava byla vyzvednutá PŘED touto návštěvou — rozhoduje stav při grantu kódu (`visit`), takže znovuzavření
   v téže relaci ani druhé zavření při převzetí dotaz nevyvolá. Důkaz vyzvednutí (`_returning`): šatna výpůjčky už byla na TÉTO
   jednotce zavřena (`picked`, kv `handover_gear`, drží max(40 dní, konec výpůjčky + 2 dny), přežije restart i výpadek LTE),
   podpis z displeje ve frontě (`pending`/`failed`), nebo server `protocol.gear_collected_at` (jen nenulová hodnota; null nic
   nevyvrací — událost zavření může čekat ve frontě). `hm.signed` se jako důkaz NEPOUŽÍVÁ (plní ho i podpis ve Velíně před
   převzetím). Nová návštěva do `PICKUP_GRACE_S` (30 min) od zavření šatny PŘI PŘEVZETÍ na této jednotce (`picked.at`) je ještě
   převzetí (zákazník se vrátil pro zapomenutý kus → toast, bez dotazu); bylo-li první zavření na jednotce už vrácením
   (`at` = 0), lhůta neplatí. Bez důkazu (offline `absent` bez záznamu jednotky, zastaralá cache) = převzetí s toastem — fail-safe: nikdy
   nedokončí výpůjčku omylem, v nejhorším ji dokončí obsluha. Dotaz: modální **„Vracíš všechnu výbavu?“** (`#gear-return`,
   Ano / Ne, `ASK_S` = 60 s bez odpovědi = Ne), BEZ zámku přejímky. **Ano** → událost `GEAR_RETURN_CONFIRMED` → server
   rezervaci hned dokončí (`returned_at` = čas potvrzení) a kód šatny nechá doběhnout 15 min po zavření šatny; **Ne** / bez odpovědi / znovuotevření šatny → nic (výpůjčka běží, další zavření se zeptá
   znovu). Restart procesu dotaz zahodí (nepersistuje se — nikdy nic nedokončí sám). „Ano“, které jednotka odmítne `not_pending`
   (dotaz mezitím vypršel), UI ohlásí `gr.expiredTitle`/`gr.expired` („zadej znovu kód šatny, otevři a zavři dveře“).

```python
# handover_gear.py — stav v HandoverManager.gear (GearState); persist jen `picked` (kv `handover_gear`)
ASK_S = 60 ; VISIT_KEEP_S = 24*3600 ; KV = "handover_gear" ; PICKED_KEEP_S = 40*86400 ; PICKUP_GRACE_S = 30*60
LOCK_TEXT = "Nejprve musí být dokončena předchozí přejímka — … podepisuje protokol. …"   # zákazník (handover_in_progress)
LOCK_EVENT_TEXT = "Kód odmítnut — probíhá přejímka jiné rezervace (zákazník podepisuje protokol výbavy)"   # ACCESS_DENIED
def protocol_gear(p) -> bool                      # p.gear_only is True
def catalog(p) -> dict | None                     # p.sizes_catalog {klíč: [velikosti]} | None
def sizes_for(item, fallback) -> dict             # gear_only + katalog → {k: gear_limits.allowed_sizes(k, cat[k])}; jinak fallback (_sizes)
class GearState:
    visits: dict[str, dict]                       # booking_id → {returning, offline, at, end} — z grantu kódu šatny (remember → visit)
    picked: dict[str, dict]                       # booking_id → {at: zavření při převzetí | 0, until} (unix, persist kv)
    ask: dict | None                              # {booking_id, zone, door_id, box_number, session_id, closed_ts, shown_at, offline, data}
    def is_gear(self, booking_id, p=None) -> bool # visits ∨ p.gear_only ∨ protocols[bid].gear_only ∨ položka gear_only
    def visit(self, rr) -> None                   # rr.gear_only: returning = _returning(bid, rr.protocol) (stav PŘED návštěvou)
    async def closed(self, zone, bid, p) -> tuple[bool, str | None]
        # zapíše picked; podepsáno → returning ? (dotaz, 'return_ask') : (_show_done gear_only, 'done'); p None → (True, None);
        # nepodepsáno → (False, None) = běžná cesta on_wardrobe_closed (zámek + protokol s gear_only/sizes_catalog)
    def reopened(self, zone, booking_id) -> bool  # on_wardrobe_opened: dotaz téže rezervace a šatny pryč
    async def answer(self, booking_id, yes) -> dict   # {ok, confirmed, error}; Ano → ctrl.emit(GEAR_RETURN_CONFIRMED) jednou
    def asking(self, now) -> bool ; def tick(self, now) -> None   # busy() ∨ asking; tick: dotaz po ASK_S, visits po 24 h, picked po až
    def lock_status(self, lock) -> dict | None    # + gear_only:true, drží-li zámek výpůjčka výbavy
    def status(self, now) -> dict | None          # snapshot handover.gear (§14) | None bez výpůjčky výbavy
def lock_message(handover) -> str | None          # submit_code: CZ hláška handover_in_progress při zámku výbavy (+ LOCK_EVENT_TEXT)
async def http_return(server, request)            # POST /api/gear/return (§16)
```

**Háčky v existujících modulech (minimální, motorkový tok beze změny — testy `test_gear_only.py::test_moto_booking_flow_unchanged`
a celá dosavadní sada):** `models.ResolveResult.gear_only` (RPC top-level `gear_only` ∨ `protocol.gear_only`; krátkodobý kód vždy
False), `pins.LocalResolver` (`codes[].gear_only` ∨ `protocols[].gear_only`), `controller_codes.submit_code` (bez
`hold_until_moto_code`, CZ hláška zámku výbavy), `LOG_OPEN_KINDS` + `GEAR_RETURN_CONFIRMED`, `handover.HandoverItem.gear_only /
sizes_catalog` (persist), `on_wardrobe_closed` / `on_wardrobe_opened` / `mark_signed_remote` / `tick` / `busy` / `status`,
`handover_submit` (identita kód šatny, bez km a výbavy motorky, `form.gear_add=false`, payload `gear_only: true`, PROTOCOL_SIGNED a
PROTOCOL_UPLOAD_FAILED s `code_kind='accessories'`, podpis = `lock.release`, odpověď `{…, opened: null, gear_only: true}`),
`return_gate` (klíč `gear`), `webserver` (route).

**Událost `GEAR_RETURN_CONFIRMED`** (`kiosk_log_open`, §15): `door_id` = dveře šatny, `kind` = `accessories`, `booking_id`,
`success=true`, `detail = {event:'GEAR_RETURN_CONFIRMED', session_id: <relace návštěvy šatny, která dotaz vyvolala>, ts: <čas
potvrzení na jednotce>, zone, box_number, source:'kiosk', offline: bool (kód ověřen z cache ∨ jednotka bez spojení), closed_ts:
<zavření šatny té návštěvy, ISO ms>}`. Jde přes outbox (offline se doručí po obnově spojení, `ts` zůstává). Server (DB-B,
`_kiosk_return_from_door_event` → `booking_kiosk_returns` → `kiosk_process_returns`) dokončí jen aktivní výpůjčku výbavy
s podepsaným protokolem; nezaplacená → `skipped` (obsluha). Žádný nový vzdálený příkaz (podpis odjinud dál `protocol_signed`).

**Offline hradlo (`return_gate`):** `observe` z `GEAR_RETURN_CONFIRMED` (kind accessories) zapíše `gear` = `detail.closed_ts` (jinak
`ts` události); `blocks(rr)` pro OFFLINE `ok` kód šatny výpůjčky výbavy (`rr.gear_only`) = `now > max(gear, locker) + grace`
(`timings.return_code_grace_min`, 15) — bez pravidla posledního dne a bez `return_final_from`; další zavření šatny v okně (`locker`)
čas posune; odmítnutí = `code_revoked` bez lockoutu + ACCESS_DENIED `reason: returned`. Online rozhoduje server.

**Payload podpisu pro edge `submit-handover-protocol` (mode kiosk):** `{booking_id, form, signature, signed_at, lang?, gear_only:
true}`; `form = {accessories: [{key, who:'rider', field, size, checked}], gear_add: false}` — BEZ `moto_equipment` a `mileage`
(edge pro výpůjčku výbavy nesmí doplnit výbavu motorky ani km; identita = odeslaný kód `accessories` téže rezervace na pobočce
zařízení; typ pobočky z `bookings.branch_id`). `gear_only` v těle je jen nápověda — edge rozhoduje podle `bookings.booking_kind`.

**UI (§16):** `ui/handover-gear.js` (`MG.HandoverGear`: varianta protokolu — třída `#handover.gear-only`, `data-i18n` popisků
přepíná na `hg.*`, řádky jen objednané výbavy bez skupin; dotaz `#gear-return` z `st.handover.gear.return`, POST `/api/gear/return`,
zodpovězený dotaz se ze snapshotu znovu neotevře; modální hláška šatny při vrácení `gr.close(No)`/`gr.closeSub` dle
`gear.visits`; pruh zámku `hg.lockTitle` dle `lock.gear_only`; podtitulek `handover_in_progress` mimo češtinu), `ui/i18n-gear.js`
(`hg`, oslovení jako zbytek protokolu v daném jazyce) a `ui/i18n-gear-return.js` (`gr`, tykání dle zadání majitele) v 8 jazycích,
`ui/style-gear.css` (z-index `#gear-return` 44 = nad `#wardrobe` 42, pod `#handover` 45; dvě velká tlačítka, nízký displej bez
ikony). Fyzická klávesnice během dotazu nic nedělá (Enter za zákazníka neodpoví). Háčky: `handover.js` (rowsOf, renderMeta,
renderGear, needsPick, confirm, showDone, resolveWait, onState, init, rerender), `app.js` (renderWardrobe, chyba zámku, klávesnice).

**Nasazení / kompatibilita:** SQL DB-B (`gear_only` v `_kiosk_protocol` / `kiosk_resolve_code` / `codes[]`, `sizes_catalog`,
vydávání kódu šatny výpůjčkám výbavy, zpracování `GEAR_RETURN_CONFIRMED`) a edge (EDGE-B gear varianta protokolu) jdou PŘED
rolloutem 1.3.0. Jednotka ≤ 1.2.12 klíče ignoruje → u výpůjčky výbavy po zavření šatny ukáže protokol s „Kód motorky“, který
zákazník nemá (podpis nejde, zámek přejímky 10 min) — výpůjčky výbavy na samoobslužné pobočce proto zapnout (vydávat jim kód šatny)
až po rolloutu 1.3.0 na jednotku pobočky (ne podle `kiosk_devices.app_version` v SQL — textové porovnání verzí je chybné, §32).
**Pořadí nasazení (checklist):** (1) SQL + edge do `main` — vydávání kódu šatny výpůjčkám výbavy na samoobslužné pobočce musí
zůstat VYPNUTÉ (přepínač ve Velíně, viz CONTRACT ISSUE pro DB-B) nebo se web/appka pro samoobslužnou pobočku nezapnou;
(2) release 1.3.0 (`kiosk_releases`) → Velín: aktualizace jednotky pobočky (canary), ověřit `app_version` 1.3.0 na kartě jednotky;
(3) teprve pak vydávání kódů šatny výpůjčkám výbavy na té pobočce zapnout; (4) zkušební výpůjčka (`is_test`): převzetí, podpis
kódem šatny, vrácení „Ano“.
Jednotka 1.3.0 se starou DB (bez `gear_only`) se chová přesně jako 1.2.12. Testy `tests/test_gear_only.py`, `tests/test_gear_return.py`,
`tests/test_gear_pickup_detect.py` (převzetí vs. vrácení).
