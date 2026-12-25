"""Konfigurace MotoGo Boxu.

Dvě vrstvy:
1. **Lokální** (`/etc/motogo/config.yaml`) — Supabase, identita zařízení, cesty, intervaly, health.
2. **Hardwarová** — výchozí mapa z YAML (`config/brno-9zone.yaml`), kterou přepisuje
   konfigurace z Velína (`branch_kiosk_config.hardware` + `branch_doors.hw`).

Lokální sekce `diagnostics` (kód pro diagnostiku sítě z displeje, porty a podsítě scanu)
patří do vrstvy 1 — je vázaná na konkrétní Raspberry, ne na pobočku.
"""
from __future__ import annotations

import copy
import logging
import os
from dataclasses import dataclass, field
from typing import Any

import yaml

from .config_audio import AUDIO_MODES, validate_audio
from .config_outdoor import OutdoorCfg, apply_outdoor, validate_outdoor
from .models import HwRef, Zone, ZoneHw

log = logging.getLogger("motogo.config")

DEFAULT_CONFIG_PATH = "/etc/motogo/config.yaml"
HW_TOP_KEYS = ("devices", "timings", "polling", "contacts", "security", "audio", "signal", "outdoor", "network")


# ─── Lokální konfigurace ─────────────────────────────────────────────────────
@dataclass
class SupabaseCfg:
    url: str = "https://vnwnqteskbykeucanlhk.supabase.co"
    anon_key: str = ""


@dataclass
class DeviceCfgLocal:
    id: str = ""
    token: str = ""
    name: str = ""


@dataclass
class PathsCfg:
    data_dir: str = "/var/lib/motogo"
    music_dir: str = "/var/lib/motogo/music"
    hardware_file: str = "/etc/motogo/hardware.yaml"
    mpv_socket: str = "/run/motogo/mpv.sock"


@dataclass
class WebCfg:
    host: str = "127.0.0.1"
    port: int = 8080


@dataclass
class IntervalsCfg:
    heartbeat_s: int = 30
    sync_s: int = 60
    command_poll_s: int = 10
    status_report_s: int = 30
    outbox_flush_s: int = 60
    io_poll_ms: int = 100


@dataclass
class HealthCfg:
    check_interval_s: int = 30
    probe_url: str = "https://vnwnqteskbykeucanlhk.supabase.co/auth/v1/health"
    nm_connection: str = "motogo-lte"
    modem_vid_pid: str = "1e0e:9001"
    usb_reset_script: str = "/usr/local/sbin/motogo-usbreset"
    # Žebříček obnovy LTE. Zkráceno 2026-09-20 podle reálného výpadku (Pohořelice: modem zamrzl na USB
    # po „implicitly-detached" + kernel `Unexpected error -71`; reconnecty vracely „No suitable device
    # found" a USB reset by přišel až po ~15 min).
    reconnect_after: int = 3        # neúspěšných sond → nmcli con down/up (jen když modem v MM JE)
    usb_reset_after: int = 2        # neúspěšných reconnectů → mmcli --reset, pak USB reset
    missing_modem_after: int = 1    # sond bez modemu v MM (ale na USB je) → rovnou USB reset; 1 = hned (stav je jednoznačný, 2026-09-26)
    reboot_after: int = 3
    min_uptime_before_reboot_s: int = 1800
    action_cooldown_s: int = 120    # po akci se jen sonduje (USB reset + restart MM trvá ~90 s)
    usb_reset_timeout_s: int = 180  # skript čeká na re-enumeraci a na ModemManager
    # Režim modemu: `qmi` (výchozí — SIM7600 přes qmi_wwan/cdc-wdm0 + ModemManager) nebo `rndis`
    # (modem je síťová karta usb0, ModemManager se nepoužívá — zvažováno kvůli opakovanému
    # `Unexpected error -71`, viz HARDWARE.md). V `rndis` se zdraví pozná z rozhraní, ne z mmcli —
    # BEZ tohohle přepínače by `modem_gone` bylo trvale pravdivé a jednotka by se resetovala pořád.
    lte_mode: str = "qmi"
    lte_interface: str = ""         # prázdné = wwan0 (qmi) / usb0 (rndis)
    # Přepnutí režimu (2026-09-26): ≥ `rndis_auto_after` USB resetů za 24 h → health spustí `lte_mode_script rndis`.
    # VÝCHOZÍ 0 = VYPNUTO: test 26. 9. (SIM7600E-H na Waveshare HAT, Pi 5) — po AT+CUSBPIDSWITCH=9011 modem z USB
    # úplně zmizel a vrátil ho až fyzické přepojení; na pobočce bez obsluhy by to jednotku odstřihlo. RNDIS jen ručně
    # z Velína s technikem u modemu. V RNDIS bez jediné úspěšné sondy po `rndis_revert_after_s` → zpět `qmi`.
    # `mode_sync` (nezávisle na tomhle): config ≠ režim modemu na USB déle než 3 cykly → srovnat config podle USB.
    rndis_auto_after: int = 0
    rndis_revert_after_s: int = 1800
    lte_mode_script: str = "/usr/local/sbin/motogo-lte-mode"
    # I/O síť (SPEC §4): profil `motogo-lan` na eth0 — statická 192.168.50.10/24 bez výchozí brány.
    # Health hlídá, že rozhraní má adresu; když má LINK, ale ne adresu (profil nenaskočil), zkusí ho
    # nahodit nejvýš jednou za `lan_recover_s` (0 = obnova vypnutá, jen hlášení). Chybějící LINK
    # (mrtvý kabel/switch/port) software neopraví — jen se hlásí do stavu a do logu.
    lan_connection: str = "motogo-lan"
    lan_interface: str = "eth0"
    lan_recover_s: int = 300


@dataclass
class DiagnosticsCfg:
    """Diagnostika sítě (`diagnostics.py`): kód z displeje + parametry scanu LAN."""

    code: str = ""                  # kód zadaný na displeji (install.sh generuje náhodný); prázdný = jen Velín/servisní heslo
    scan_ports: list = field(default_factory=lambda: [502, 4196, 80, 443, 22, 8080, 8443, 1883])   # 4196 = tovární RTU přes TCP Waveshare
    scan_timeout_ms: int = 600
    scan_concurrency: int = 96
    scan_subnets: list = field(default_factory=list)   # CIDR navíc k podsítím rozhraní, např. 192.168.50.0/24
    max_hosts: int = 1024            # strop hostů na jednu podsíť (větší než /22 se přeskočí)
    internet_urls: list = field(default_factory=lambda: [
        "https://vnwnqteskbykeucanlhk.supabase.co/auth/v1/health", "https://www.google.com/generate_204"])
    timeout_s: int = 120             # limit běhu v režimu `network` (jen síť)
    full_timeout_s: int = 240        # limit kompletního běhu (`full`: síť + software, zóny, napájení, kamery)
    zone_test: bool = True           # False = zóny se jen čtou, nic se nespíná (technik nechce blikat)
    camera_timeout_s: int = 6        # timeout HTTP sond kamer a měniče FV


@dataclass
class ServiceCfg:
    """Servis na místě — pevné servisní kódy dveří (`fixed_codes.py`). Tajné, jen v místním config.yaml jednotky."""

    fixed_code_prefix: str = ""     # prázdný = pevné kódy vypnuté; min. 6 znaků, kód = prefix + A–G (kóje 1–7) / H (šatna)


@dataclass
class ScreenCfg:
    """Zrcadlení obrazovky do Velína (`screen_mirror.py`, CONTRACT §29) — Chromium s `--remote-debugging-port` jen na loopbacku."""

    cdp_port: int = 9222            # musí sedět s scripts/kiosk-ui.sh (MOTOGO_CDP_PORT)
    max_fps: float = 1.0            # snímky jen při změně obrazu, nejvýš tolikrát za sekundu
    quality: int = 45               # JPEG kvalita
    max_width: int = 960            # šířka snímku (výška 9/16)
    max_session_s: int = 600        # tvrdý limit relace; Velín ji drží keepalivem, po zavření panelu končí do ~10 s
    ping_s: int = 10                # bez změny obrazu jen ping (dozví se konec relace / ovládání)
    stall_s: int = 60               # bez úspěšného odeslání → konec relace


@dataclass
class LocalConfig:
    supabase: SupabaseCfg = field(default_factory=SupabaseCfg)
    device: DeviceCfgLocal = field(default_factory=DeviceCfgLocal)
    paths: PathsCfg = field(default_factory=PathsCfg)
    web: WebCfg = field(default_factory=WebCfg)
    intervals: IntervalsCfg = field(default_factory=IntervalsCfg)
    health: HealthCfg = field(default_factory=HealthCfg)
    diagnostics: DiagnosticsCfg = field(default_factory=DiagnosticsCfg)
    screen: ScreenCfg = field(default_factory=ScreenCfg)
    service: ServiceCfg = field(default_factory=ServiceCfg)
    log_level: str = "INFO"


_BOOL_TRUE = ("1", "true", "yes", "on", "ano")
_BOOL_FALSE = ("0", "false", "no", "off", "ne", "")


def _coerce(cur: Any, v: Any) -> Any:
    """Převede `v` na typ výchozí hodnoty `cur` (None/dict/list = beze změny); neplatné → ValueError.

    bool bere i řetězce "true"/"false"/"1"/"0"/"ano"/"ne"; int odmítne desetinnou část.
    """
    if cur is None or isinstance(cur, (dict, list)):
        return v
    if isinstance(cur, bool):
        if isinstance(v, (bool, int, float)):
            return bool(v)
        sv = str(v).strip().lower()
        if sv in _BOOL_TRUE or sv in _BOOL_FALSE:
            return sv in _BOOL_TRUE
        raise ValueError(f"neplatná logická hodnota {v!r}")
    if isinstance(cur, int):
        f = float(v)
        if not f.is_integer():
            raise ValueError(f"očekáváno celé číslo, je {v!r}")
        return int(f)
    return type(cur)(v)


def _fill(dc_cls, d: Any):
    """Vytvoří dataclass z dictu; neznámé klíče ignoruje, chybějící nechá default.

    Neplatná hodnota (např. text v číselném poli z Velína) NIKDY neshodí start —
    zaloguje se a pole si ponechá výchozí hodnotu.
    """
    obj = dc_cls()
    if isinstance(d, dict):
        for k, v in d.items():
            if not hasattr(obj, k) or v is None:
                continue
            cur = getattr(obj, k)
            try:
                setattr(obj, k, _coerce(cur, v))
            except (TypeError, ValueError) as exc:
                log.warning("%s.%s: hodnota %r neplatná (%s) — ponechávám výchozí %r",
                            dc_cls.__name__, k, v, exc, cur)
    return obj


def load_local(path: str | None = None) -> LocalConfig:
    """Načte lokální konfiguraci; env `MOTOGO_CONFIG`, `MOTOGO_DEVICE_ID`, `MOTOGO_DEVICE_TOKEN` mají přednost."""
    path = path or os.environ.get("MOTOGO_CONFIG") or DEFAULT_CONFIG_PATH
    raw: dict = {}
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            raw = yaml.safe_load(f) or {}
    cfg = LocalConfig(
        supabase=_fill(SupabaseCfg, raw.get("supabase")),
        device=_fill(DeviceCfgLocal, raw.get("device")),
        paths=_fill(PathsCfg, raw.get("paths")),
        web=_fill(WebCfg, raw.get("web")),
        intervals=_fill(IntervalsCfg, raw.get("intervals")),
        health=_fill(HealthCfg, raw.get("health")),
        diagnostics=_fill(DiagnosticsCfg, raw.get("diagnostics")),
        service=_fill(ServiceCfg, raw.get("service")),
        log_level=str(raw.get("log_level") or "INFO"),
    )
    if os.environ.get("MOTOGO_DIAG_CODE"):
        cfg.diagnostics.code = os.environ["MOTOGO_DIAG_CODE"]
    if os.environ.get("MOTOGO_FIXED_CODE_PREFIX"):
        cfg.service.fixed_code_prefix = os.environ["MOTOGO_FIXED_CODE_PREFIX"]
    cfg.service.fixed_code_prefix = str(cfg.service.fixed_code_prefix or "")
    if os.environ.get("MOTOGO_DEVICE_ID"):
        cfg.device.id = os.environ["MOTOGO_DEVICE_ID"]
    if os.environ.get("MOTOGO_DEVICE_TOKEN"):
        cfg.device.token = os.environ["MOTOGO_DEVICE_TOKEN"]
    return cfg


# ─── Hardwarová konfigurace ──────────────────────────────────────────────────
@dataclass
class DeviceCfg:
    name: str
    type: str                 # wav645 | wav617 | shelly_rgbww
    host: str
    port: int = 502
    unit_id: int = 1
    protocol: str = "auto"    # Waveshare: auto (Modbus TCP 502, jinak RTU přes TCP 4196) | tcp | rtu


@dataclass
class TimingsCfg:
    lock_pulse_ms: int = 800
    lock_hold_until_open: bool = False   # True (2026-09-26): zámek pod napětím od kódu do otevření dveří (max door_open_timeout_s)
    # Jen s lock_hold_until_open (2026-10-06, zadání majitele): zámek (magnet) drží od kódu ASPOŇ tolik sekund, i když se
    # dveře mezitím otevřou; čekání na otevření = max(door_open_timeout_s, tato hodnota). 0 = vypnout hned otevřením.
    lock_hold_min_s: int = 60
    # Jen s lock_hold_until_open (2026-10-10, zadání majitele): po skutečném otevření dveří (kontakt) se zámek vypne
    # za tolik sekund, i když minimum od kódu ještě neuplynulo — zámek pod napětím nejde zavřít. 0 = hned otevřením.
    lock_release_after_open_s: float = 2
    door_open_timeout_s: int = 30
    door_close_debounce_ms: int = 1000
    light_after_close_s: int = 30
    music_after_close_s: int = 10
    music_return_after_min: int = 180   # od 1. otevření rezervace: dřív = uvítací skladba (č. 1), potom návrat (č. 2)
    maximum_session_s: int = 600
    forced_open_debounce_ms: int = 500
    pin_entry_timeout_s: int = 20
    overtime_alert_minutes: list = field(default_factory=lambda: [10, 20, 30])
    handover_idle_s: int = 600     # předávací protokol na displeji bez dotyku → skrýt (handover.py; 2026-09-29: 10 min dle majitele)
    # Zámek přejímky (handover_lock.py, 2026-09-28): po zavření šatny přijímá kiosk jen kódy téže rezervace, dokud se
    # neotevře kóje motorky; bez aktivity (kód, dotyk/podpis protokolu) zámek po této době zaniká — kiosk se nesmí zaseknout.
    handover_lock_s: int = 600     # 2026-09-29: 10 min — zámek musí trvat aspoň jako protokol na displeji
    # Stav tachometru při vrácení (odometer.py, 2026-09-29): opakovaný kód motorky do této doby od převzetí / vrácení
    # km NEchce (zapomenutá věc); overlay zadávání km na displeji bez dotyku → zavřít a zapomenout kód.
    odometer_grace_min: int = 60
    odometer_idle_s: int = 120
    # Dokončení vrácení (return_gate.py, 2026-10-06): kód motorky / šatny doběhne po finálním zavření kóje (šatny) v poslední
    # den pronájmu ještě tolik minut (zapomenutá věc) — offline hradlo jednotky; online rozhoduje server (GRACE 15 min).
    return_code_grace_min: int = 15


@dataclass
class PollingCfg:
    door_input_poll_ms: int = 100
    software_debounce_ms: int = 300
    modbus_timeout_ms: int = 500
    retry_delays_ms: list = field(default_factory=lambda: [100, 250, 500])
    device_offline_after_failures: int = 3


@dataclass
class SecurityCfg:
    maximum_failed_attempts: int = 5
    attempt_window_minutes: int = 5
    lockout_minutes: int = 15
    service_token_minutes: int = 10      # kód na displeji je viditelný (2026-09-11) — bez pin_length/mask_pin_on_screen


@dataclass
class AudioCfg:
    volume: int = 70
    fade_in_ms: int = 1500
    fade_out_ms: int = 500
    selector_settle_ms: int = 200
    selector_on_ms: int = 100
    device: str | None = None     # selector: mpv --audio-device (None = výchozí; auto / usb:<port> viz audio_devices)
    mono: bool = False            # selector: mono (reproduktor na jednom kanálu zesilovače hraje celý mix)
    shuffle: bool = True
    mode: str = "selector"        # selector (1 zesilovač + relé) | multi (výstup + mpv na každou místnost)
    outputs: dict = field(default_factory=dict)    # multi: {out1: {device: "alsa/plughw:CARD=Box1"}, …}
    channels: dict = field(default_factory=dict)   # multi: kanály bez dveří {outdoor: {out: out9, trigger: any}}
    # HLAVNÍ VYPÍNAČ hudby pro celou pobočku (2026-09-14, zadání uživatele). False = po zadání kódu
    # se hudba nespustí nikde (kóje, šatna ani venek) — zesilovače jsou napájené trvale, takže bez
    # tohoto přepínače nešla hudba vůbec vypnout. Jednotlivé zóny si to smí přepsat (`ZoneHw.music_enabled`).
    # Ruční „Hudba ▶“ z Velína (servisní zkouška) funguje dál i při vypnuté hudbě.
    music_enabled: bool = True

    @property
    def engine_mode(self) -> str:
        """Normalizovaný režim: 'multi' nebo 'selector' (neznámé → selector)."""
        m = str(self.mode or "").strip().lower()
        return m if m in AUDIO_MODES else "selector"

    def output_devices(self) -> dict[str, str | None]:
        """Výstupy multi režimu: název → ALSA zařízení (None = výchozí). Vadné položky se přeskočí."""
        out: dict[str, str | None] = {}
        if isinstance(self.outputs, dict):
            for name, item in self.outputs.items():
                dev = item.get("device") if isinstance(item, dict) else item
                if str(name or "").strip():
                    out[str(name).strip()] = str(dev).strip() if dev not in (None, "") else None
        return out

    def output_opts(self) -> dict[str, dict]:
        """Výstupy multi režimu včetně voleb: název → {device, mono} (`outputs.<out>.mono`, výchozí False)."""
        devs = self.output_devices()
        raw = self.outputs if isinstance(self.outputs, dict) else {}
        return {name: {"device": dev, "mono": bool(raw.get(name, {}).get("mono")) if isinstance(raw.get(name), dict) else False}
                for name, dev in devs.items()}

    def channel_map(self) -> dict[str, dict]:
        """Kanály bez dveří: název → {out, trigger, relay: HwRef|None}."""
        out: dict[str, dict] = {}
        if isinstance(self.channels, dict):
            for name, item in self.channels.items():
                if not str(name or "").strip():
                    continue
                item = item if isinstance(item, dict) else {}
                o = item.get("out")
                out[str(name).strip()] = {"out": str(o).strip() if o not in (None, "") else None,
                                          "trigger": str(item.get("trigger") or "any").strip().lower(),
                                          "relay": HwRef.from_dict(item, "coil")}
        return out


@dataclass
class SignalCfg:
    brightness: int = 100
    blink_ms: int = 500
    pulse_ms: int = 1500
    transition_s: float = 0.2


@dataclass
class NetworkCfg:
    """Sekce `network` HW mapy — ZRUŠENO 2026-09-26: „záložní brána kabelem" (`lan_gateway`) vznikla z chybné
    diagnózy a bez routeru poslala internet do prázdna. Hodnota se načte jen kvůli starým mapám v DB a IGNORUJE
    (validate_hardware hlásí varování; lan_guard.py smaže soubor a trasu). Internet jde výhradně přes LTE."""
    lan_gateway: str = ""


@dataclass
class HardwareConfig:
    devices: dict[str, DeviceCfg]
    timings: TimingsCfg
    polling: PollingCfg
    contacts_closed_level: int
    security: SecurityCfg
    audio: AudioCfg
    signal: SignalCfg
    zones: list[Zone]
    source: str = "local"          # local | remote
    raw: dict = field(default_factory=dict)
    outdoor: OutdoorCfg = field(default_factory=OutdoorCfg)   # venek (zóna bez dveří) — `config_outdoor.py`
    network: NetworkCfg = field(default_factory=NetworkCfg)   # zrušeno, jen načtení starých map (lan_guard.py)

    @classmethod
    def from_dict(cls, d: dict, doors: list[dict] | None = None) -> "HardwareConfig":
        d = d or {}
        devices: dict[str, DeviceCfg] = {}
        for name, dv in (d.get("devices") or {}).items():
            if not isinstance(dv, dict):
                continue
            devices[str(name)] = DeviceCfg(
                name=str(name), type=str(dv.get("type") or ""), host=str(dv.get("host") or ""),
                port=int(dv.get("port") or 502), unit_id=int(dv.get("unit_id") or 1),
                protocol=str(dv.get("protocol") or "auto").lower(),
            )
        zones = zones_from_doors(doors) if doors else []
        if not zones:
            zones = zones_from_local(d.get("zones") or [])
        zones.sort(key=lambda z: z.number)
        contacts = d.get("contacts") or {}
        audio, outdoor = _fill(AudioCfg, d.get("audio")), OutdoorCfg.from_dict(d.get("outdoor"))
        apply_outdoor(audio, outdoor)      # alias outdoor.audio ⇄ audio.channels.outdoor (upozornění hlásí validate_outdoor)
        return cls(
            devices=devices,
            timings=_fill(TimingsCfg, d.get("timings")),
            polling=_fill(PollingCfg, d.get("polling")),
            contacts_closed_level=int(contacts.get("closed_level", 1)),
            security=_fill(SecurityCfg, d.get("security")),
            audio=audio,
            signal=_fill(SignalCfg, d.get("signal")),
            zones=zones,
            raw=copy.deepcopy(d),
            outdoor=outdoor,
            network=_fill(NetworkCfg, d.get("network")),
        )

    def zone_by_number(self, n: int) -> Zone | None:
        return next((z for z in self.zones if z.number == n), None)

    def zone_by_door(self, door_id: str) -> Zone | None:
        return next((z for z in self.zones if z.door_id and z.door_id == door_id), None)

    def zone_by_box(self, box_number: int) -> Zone | None:
        z = next((z for z in self.zones if z.box_number == box_number), None)
        return z or self.zone_by_number(box_number)

    def modbus_devices(self) -> dict[str, DeviceCfg]:
        return {n: d for n, d in self.devices.items() if d.type in ("wav645", "wav617")}

    def shelly_devices(self) -> dict[str, DeviceCfg]:
        return {n: d for n, d in self.devices.items() if d.type == "shelly_rgbww"}


def zones_from_local(items: list) -> list[Zone]:
    """Zóny z lokálního YAML (bez door_id; box_number = číslo zóny)."""
    out: list[Zone] = []
    for i, item in enumerate(items, start=1):
        hw = ZoneHw.from_dict(item, default_zone=i)
        if hw:
            out.append(Zone(hw=hw, door_id=None, box_number=hw.zone,
                            kind=str(item.get("kind") or "motorcycle"),
                            label=str(item.get("label") or "")))
    return out


def zones_from_doors(doors: list[dict]) -> list[Zone]:
    """Zóny z řádků `branch_doors` (bere jen dveře s neprázdným `hw`)."""
    out: list[Zone] = []
    for d in doors or []:
        hw_raw = d.get("hw") if isinstance(d, dict) else None
        if not isinstance(hw_raw, dict) or not hw_raw:
            continue
        hw = ZoneHw.from_dict(hw_raw, default_zone=d.get("box_number"))
        if not hw:
            continue
        out.append(Zone(hw=hw, door_id=d.get("id"), box_number=d.get("box_number"),
                        kind=str(d.get("door_kind") or "motorcycle"), label=str(d.get("label") or "")))
    return out


def load_hardware_file(path: str) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        return yaml.safe_load(f) or {}


def merge_hardware(local: dict, remote: dict | None) -> dict:
    """Remote (Velín) přepisuje lokální po top-level klíčích; `zones` remote nikdy nenese.

    Sekce `outdoor` (venek) je výjimka: neprázdná mapa z Velína má poslední slovo i o její
    NEPŘÍTOMNOSTI — jinak by „Vymazat venek“ ve Velíně nechalo venek (světlo!) z lokální šablony.
    `{}` z Velína = lokální výchozí mapa včetně venku.
    `devices` z Velína (neprázdné) NAHRAZUJÍ lokální seznam celý (2026-09-26): Velín je jediný zdroj
    pravdy o tom, jaká zařízení pobočka má — dřív se slučovaly a Shelly/wav617b ze šablony
    brno-9zone.yaml se přilepily ke každé pobočce (falešné chyby v diagnostice, marné sondy).
    Ostatní sekce (timings, polling, …) se dál doplňují lokálními výchozími hodnotami po klíčích.
    """
    out = copy.deepcopy(local or {})
    if not isinstance(remote, dict):
        return out
    if remote:
        out.pop("outdoor", None)
    for key in HW_TOP_KEYS:
        if key == "outdoor":
            if isinstance(remote.get(key), dict):
                out[key] = copy.deepcopy(remote[key])
            continue
        if key == "devices" and isinstance(remote.get(key), dict) and remote[key]:
            out[key] = copy.deepcopy(remote[key])
            continue
        if key in remote and remote[key] is not None:
            if isinstance(remote[key], dict) and isinstance(out.get(key), dict):
                merged = copy.deepcopy(out[key])
                upd = copy.deepcopy(remote[key])
                if key == "audio" and upd.get("device") in (None, ""):
                    upd.pop("device", None)      # null z Velína nesmí smazat USB kartu z install.sh (hrálo by do HDMI)
                merged.update(upd)
                out[key] = merged
            else:
                out[key] = copy.deepcopy(remote[key])
    return out


# Počet kanálů modulů (index je 0-based): WAV645 16 relé, WAV617 8 relé + 8 vstupů, Shelly 5 světel.
WARNING_PREFIX = "Upozornění:"
CHANNEL_LIMITS = {"wav645": {"coil": 16, "input": 0}, "wav617": {"coil": 8, "input": 8}, "shelly_rgbww": {"light": 5}}
LOCK_PULSE_RANGE_MS = (100, 5000)
LOCK_HOLD_MIN_RANGE_S = (0, 600)      # timings.lock_hold_min_s (minimální držení zámku po kódu, 2026-10-06)
LOCK_RELEASE_AFTER_OPEN_RANGE_S = (0, 30)   # timings.lock_release_after_open_s (vypnutí zámku po otevření, 2026-10-10)


def validate_hardware(hw: HardwareConfig) -> list[str]:
    """Vrátí seznam problémů konfigurace (prázdný = OK).

    §12: zámek VÝHRADNĚ na relé s HW flash-on (WAV645 i WAV617 = Relay (B) — nezůstane pod napětím
    ani při pádu procesu);
    žádný kanál nesdílí dvě role ani uvnitř jedné zóny (lock==audio by držel zámek pod
    proudem po dobu hudby, light==audio by obcházel exkluzivitu audio selektoru).
    """
    problems: list[str] = []
    if not hw.zones:
        problems.append("Žádné zóny (branch_doors.hw ani lokální zones).")
    seen: dict[tuple[str, str, int], tuple[int, str]] = {}
    for z in hw.zones:
        refs = {"lock": z.hw.lock, "contact": z.hw.contact, "light": z.hw.light,
                "audio": z.hw.audio, "red": z.hw.red, "green": z.hw.green}
        for role, ref in refs.items():
            if ref is None:
                if role in ("lock", "contact"):
                    problems.append(f"Zóna {z.number}: chybí {role}.")
                continue
            dev = hw.devices.get(ref.dev)
            if dev is None:
                problems.append(f"Zóna {z.number}: {role} odkazuje na neznámé zařízení '{ref.dev}'.")
                continue
            if role in ("red", "green") and dev.type != "shelly_rgbww":
                problems.append(f"Zóna {z.number}: {role} musí být na Shelly (je {dev.type}).")
            if role == "lock" and dev.type not in ("wav645", "wav617"):
                problems.append(f"Zóna {z.number}: lock musí být relé Waveshare s HW flash-on (je {dev.type}).")
            if role in ("light", "audio") and dev.type not in ("wav645", "wav617"):
                problems.append(f"Zóna {z.number}: {role} musí být relé Waveshare (je {dev.type}).")
            if role == "contact" and dev.type != "wav617":
                problems.append(f"Zóna {z.number}: contact musí být vstup WAV617 (je {dev.type}).")
            if ref.idx < 0:
                problems.append(f"Zóna {z.number}: {role} má záporný index {ref.idx}.")
            kind = "input" if role == "contact" else ("light" if role in ("red", "green") else "coil")
            limit = CHANNEL_LIMITS.get(dev.type, {}).get(kind)
            if limit is not None and ref.idx >= limit:
                problems.append(f"Zóna {z.number}: {role} {ref.dev}[{ref.idx}] je mimo rozsah modulu {dev.type} (0–{limit - 1}).")
            key = (ref.dev, kind, ref.idx)
            if key in seen:
                other_zone, other_role = seen[key]
                if other_zone == z.number:
                    problems.append(f"Zóna {z.number}: {role} a {other_role} sdílí {ref.dev}[{ref.idx}].")
                else:
                    problems.append(f"Zóna {z.number}: {role} {ref.dev}[{ref.idx}] už používá "
                                    f"zóna {other_zone} ({other_role}).")
                continue
            seen[key] = (z.number, role)
    nums = [z.number for z in hw.zones]
    if len(nums) != len(set(nums)):
        problems.append("Duplicitní čísla zón.")
    gw = str(getattr(hw.network, "lan_gateway", "") or "").strip()
    if gw:
        problems.append(f"{WARNING_PREFIX}network.lan_gateway '{gw}' se IGNORUJE — internet jde jen přes LTE, "
                        "brána na kabelu byla zrušena (2026-09-26); pole v mapě smažte.")
    lo, hi = LOCK_PULSE_RANGE_MS
    if not lo <= int(hw.timings.lock_pulse_ms) <= hi:
        problems.append(f"timings.lock_pulse_ms {hw.timings.lock_pulse_ms} je mimo rozsah {lo}–{hi} ms "
                        f"(WAV645 flash-on v krocích 100 ms).")
    lo, hi = LOCK_HOLD_MIN_RANGE_S
    if not lo <= int(hw.timings.lock_hold_min_s) <= hi:
        problems.append(f"timings.lock_hold_min_s {hw.timings.lock_hold_min_s} je mimo rozsah {lo}–{hi} s "
                        f"(minimální držení zámku po kódu).")
    lo, hi = LOCK_RELEASE_AFTER_OPEN_RANGE_S
    if not lo <= float(hw.timings.lock_release_after_open_s) <= hi:
        problems.append(f"timings.lock_release_after_open_s {hw.timings.lock_release_after_open_s} je mimo rozsah "
                        f"{lo}–{hi} s (vypnutí zámku po otevření dveří).")
    problems.extend(validate_audio(hw, CHANNEL_LIMITS))
    problems.extend(validate_outdoor(hw, CHANNEL_LIMITS, seen))   # venek: světlo nikdy na kanálu zóny
    return problems


def blocking_problems(problems: list[str]) -> list[str]:
    """Problémy bez nezávazných upozornění (prefix „Upozornění:") — jen ty blokují uplatnění mapy."""
    return [p for p in problems if not str(p).startswith(WARNING_PREFIX)]
