"""Pomocné funkce `BoxController` pro kódy a události: zpracování kódu
(`submit_code`), texty pro UI (převzaté z tabletového kiosku
`kiosk_screen.dart`), mapování událostí na Supabase RPC (kontrakt §15) a výběr
zóny pro zákaznický kód.
"""
from __future__ import annotations

import logging
import secrets
import time
from datetime import datetime, timezone
from typing import TYPE_CHECKING

from . import fixed_codes, handover_gear, handover_locker, pickup_gate, return_gate, shell
from .models import ACCESSORIES_NAME, CODE_NO_GEAR, Event, EventKind, ResolveResult, ServiceDoor
from .pins import hmac_code, mask, normalize_code

log = logging.getLogger("motogo.codes")

if TYPE_CHECKING:  # pragma: no cover
    from .controller import BoxController
    from .zone import ZoneController

SUPPORT = "+420 774 256 271"

# Události zapisované přes kiosk_log_open (branch_door_events)
LOG_OPEN_KINDS = frozenset({
    EventKind.ACCESS_GRANTED, EventKind.ACCESS_DENIED, EventKind.DOOR_OPENED, EventKind.DOOR_CLOSED,
    EventKind.SESSION_COMPLETED, EventKind.OPEN_TIMEOUT, EventKind.FORCED_OPEN, EventKind.PIN_INVALID,
    EventKind.PROTOCOL_SHOWN,      # DB trigger nastaví started_at/prompted_at rezervace + push do appky (§2b)
    EventKind.GEAR_RETURN_CONFIRMED,   # 1.3.0 (§33): vrácení výbavy bez motorky potvrzeno na displeji → server dokončí
})
# Události zapisované přes kiosk_log_event (kiosk_logs) → zdroj
LOG_EVENT_SOURCES: dict[EventKind, str] = {
    EventKind.IO_OFFLINE: "modbus", EventKind.IO_ONLINE: "modbus",
    EventKind.SESSION_OVERTIME: "zone", EventKind.SESSION_OVERTIME_ALERT: "zone",
    EventKind.CONTACT_FAULT: "zone", EventKind.PIN_LOCKOUT: "pin", EventKind.STARTUP: "controller",
    EventKind.LTE_RESET: "lte", EventKind.REBOOT: "lte", EventKind.CONFIG_PROBLEM: "config",
    EventKind.RPC_ERROR: "rpc",
    EventKind.DIAGNOSTICS: "diagnostics",
    EventKind.SHELL: "shell",
    EventKind.IO_PROVISIONED: "modbus",
    EventKind.PROTOCOL_SIGNED: "protocol", EventKind.PROTOCOL_UPLOAD_FAILED: "protocol",
    EventKind.ODOMETER_RECORDED: "odometer", EventKind.ODOMETER_REJECTED: "odometer",     # stav tachometru (§30)
    EventKind.ODOMETER_UPLOAD_FAILED: "odometer", EventKind.ODOMETER_DISPUTED: "odometer",
}
# Události, které se zobrazí jako upozornění v UI
NOTICE_KINDS = frozenset({EventKind.FORCED_OPEN, EventKind.SESSION_OVERTIME, EventKind.SESSION_OVERTIME_ALERT})
# Jen neznámý kód znamená „zákazník zadal špatný kód" → počítá se do lockoutu (§10).
INVALID_CODE_ERRORS = frozenset({"invalid_code"})
# 2026-10-05: kód, který EXISTUJE, ale teď neplatí (RPC `reason` / offline shoda s prošlým řádkem cache) — srozumitelná
# hláška, ACCESS_DENIED info, do lockoutu se NEpočítá (skutečný kód zákazníka nikdy nezablokuje displej všem).
CODE_REPLACED = "code_replaced"
# Jen kód, který už nic neotevře, nebo začne platit do 24 h (DB i offline cache) — zadržený / vzdáleně budoucí kód
# a kód jiné pobočky jsou „neznámé“ (jinak by displej bez trestu prozrazoval kódy, které jednou otevřou).
# 1.2.7: kód šatny stažený, protože rezervace nemá vybranou výbavu (`no_gear`, models.CODE_NO_GEAR) — taky bez lockoutu.
KNOWN_CODE_ERRORS = frozenset({CODE_REPLACED, "code_revoked", "code_not_yet_valid", "code_expired", CODE_NO_GEAR})
# Servisní hesla z offline cache platí nejvýš 3 dny bez synchronizace — odvolání hesla ve Velíně musí dojít.
SERVICE_CACHE_MAX_AGE_S = 72 * 3600


def error_text(error: str | None, release_at: str | None = None) -> str:
    """Podtitulek chyby ověření kódu (shodné s Flutter kioskem); `release_at` jen u `pickup_too_early` (§31)."""
    if error in INVALID_CODE_ERRORS:
        return "Kód nebyl rozpoznán nebo už není platný."
    if error == "code_revoked":
        return ("Tento kód už neplatí — rezervace byla zrušena nebo ukončena, případně kód zneplatnila obsluha. "
                f"Platné kódy najdete v aplikaci MotoGo24, případně volejte podporu: {SUPPORT}.")
    if error == CODE_NO_GEAR:
        return "Rezervace nemá zapůjčenou výbavu — šatnu nepotřebujete. Zadejte kód k motorce."
    if error == "code_not_yet_valid":
        return "Kód ještě neplatí — platí až od 0:00 v den začátku vaší rezervace. Přijďte prosím v den vyzvednutí."
    if error == "code_expired":
        return "Platnost kódu skončila (rezervace už proběhla). Aktuální kódy najdete v aplikaci MotoGo24."
    if error == "network":
        return "Chyba spojení. Zkontrolujte internet a zkuste znovu."
    if error in ("unauthorized", "branch_not_found", "missing_inputs") or (error or "").startswith("api_"):
        return "Kiosk není správně spárovaný s pobočkou."
    if error == "locked":
        return f"Příliš mnoho neplatných pokusů. Zkuste to později nebo kontaktujte podporu: {SUPPORT}."
    if error == CODE_REPLACED:
        return ("Tento kód už neplatí — k rezervaci máte nový kód. "
                "Najdete ho v aplikaci MotoGo24, v poslední SMS nebo v e-mailu.")
    if error == "not_ready":
        return "Řídicí jednotka právě startuje. Zkuste to prosím za chvíli."
    if error == "service_cache_expired":
        return "Servisní heslo nelze ověřit bez spojení (offline cache je starší než 3 dny)."
    if error == "protocol_required":
        return "Nejdřív prosím podepište předávací protokol na displeji — kóje se pak otevře sama."
    if error == "locker_first":             # výzva „nejdřív šatna“ (2026-09-29, handover_locker.py)
        return ("K rezervaci máte výbavu v šatně. Zadejte nejdřív kód šatny, vezměte si výbavu a zavřete dveře — "
                "pak zadejte kód motorky. Kód šatny najdete v aplikaci MotoGo24, v e-mailu nebo v SMS. "
                "Výbavu nechcete? Zadejte kód motorky znovu.")
    if error == "odometer_required":        # vrácení motorky (2026-09-29, odometer.py)
        return "Vracíte motorku? Zadejte stav tachometru z budíku motorky — bez něj se kóje neotevře."
    if error == "odometer_invalid":
        return f"Zadaný stav tachometru není reálný. Zkontrolujte ho na budíku a zadejte znovu. Podpora: {SUPPORT}."
    if error == pickup_gate.ERROR:          # výdej až od 12:00 (sleva za pozdní vyzvednutí, 2026-10-01, pickup_gate.py)
        return pickup_gate.message(release_at)
    if error == "handover_in_progress":     # zámek přejímky (2026-09-28, handover_lock.py)
        return ("Nejprve musí být dokončena předchozí přejímka — zákazník, který právě zavřel šatnu, zadá kód své motorky. "
                "Pak přijdete na řadu.")
    return "Zkuste to prosím znovu."


def hash_legacy_payload(payload: dict, device_id: str, device_token: str) -> dict:
    """Legacy `kiosk_sync_codes` (plaintext) → tvar `kiosk_sync_config` (jen HMAC hashe).

    PIN ani servisní heslo se NIKDY neukládají v čistém textu (SPEC §10): každý
    `{"code": c}` / řetězec se převede na `{"h": hmac}` a plaintext klíč se zahodí.
    """
    out = dict(payload)
    codes: list[dict] = []
    for row in payload.get("codes") or []:
        if not isinstance(row, dict):
            continue
        if row.get("h") is None and row.get("code"):
            row = {**{k: v for k, v in row.items() if k != "code"},
                   "h": hmac_code(device_id, device_token, str(row["code"]).strip())}
        codes.append(row)
    services: list[dict] = []
    for item in payload.get("service_codes") or []:
        if isinstance(item, dict):
            meta = {k: item[k] for k in ("action", "label") if item.get(k)}    # účel hesla (service|diagnostics)
            if item.get("h") is not None:
                services.append({"h": item["h"], **meta})
            elif item.get("code"):
                services.append({"h": hmac_code(device_id, device_token, str(item["code"]).strip()), **meta})
        elif str(item).strip():
            services.append({"h": hmac_code(device_id, device_token, str(item).strip())})
    out["codes"], out["service_codes"] = codes, services
    return out


def config_part(payload: dict) -> dict:
    """Část sync payloadu bez kódů (do kv `remote_config`) — kódy patří jen do code cache;
    `protocols[]` (osobní údaje zákazníků) a `gear_sizes` také jen do cache (handover.py)."""
    return {k: v for k, v in payload.items() if k not in ("codes", "service_codes", "protocols", "gear_sizes")}


def door_name(kind: str, zc: "ZoneController | None", box_number: int | None) -> str:
    """Název dveří do hlášky na displeji. Jednotné názvosloví (2026-09-14): zóna s výbavou = „Šatna",
    kóje na motorku = „Kóje N" — stejně jako `Zone.display_name` a Velín."""
    if zc is not None:
        return zc.zone.display_name
    if kind == "accessories":
        return ACCESSORIES_NAME
    return f"Kóje {box_number}" if box_number is not None else "Dveře"


def not_configured_text(name: str) -> str:
    return (f"Kód je platný ({name}), ale relé pro tyto dveře není ve Velíně nastaveno. "
            f"Kontaktujte podporu: {SUPPORT}.")


def open_result_text(ok: bool, reason: str, kind: str, name: str, box_number: int | None = None) -> str:
    """Text overlay po pokusu o otevření (úspěch dle druhu kódu, jinak důvod). Zadání 2026-09-27: po kódu má displej
    říct, KAM jít — kóje „Dveře č. N otevřeny — běžte ke dveřím č. N.“ (N = číslo kóje), šatna „Šatna otevřena — vemte
    za kliku.“ — od 2026-10-04 s číslem dveří šatny („Šatna otevřena — dveře č. 8, vemte za kliku.“; na dveřích jsou
    jen čísla). Servisní otevření (panel, pevné kódy) zůstává „Otevřeno — {name}.“"""
    if ok:
        if kind == "accessories":
            if box_number is not None:
                return f"Šatna otevřena — dveře č. {box_number}, vemte za kliku."
            return "Šatna otevřena — vemte za kliku."
        if kind == "motorcycle":
            if box_number is not None:
                return f"Dveře č. {box_number} otevřeny — běžte ke dveřím č. {box_number}."
            return f"{name}: otevřeno — běžte ke dveřím."
        return f"Otevřeno — {name}."
    if reason in ("busy", "door_open"):
        return f"{name}: dveře jsou už otevřené — zavřete je a zadejte kód znovu."
    if reason == "fault":
        return f"{name} hlásí poruchu. Kontaktujte podporu: {SUPPORT}."
    if reason == "lock_offline":
        return f"{name}: modul zámku neodpovídá — zkontrolujte modul Waveshare (napájení, kabel)."
    if reason == "not_configured":
        return f"{name}: zámek není v HW mapě ve Velíně nastaven."
    return f"Dveře se neozvaly. Zkuste to prosím znovu nebo kontaktujte podporu: {SUPPORT}."


def service_doors(ctrl: "BoxController") -> list[dict]:
    """Nabídka dveří po servisním hesle — jedna položka na zónu (configured = má zámek)."""
    out: list[dict] = []
    for zc in sorted(ctrl.zones.values(), key=lambda z: z.number):
        out.append(ServiceDoor(
            id=zc.zone.door_id, kind=zc.zone.kind, box_number=zc.zone.box_number,
            label=zc.zone.display_name, zone=zc.number, configured=zc.zone.hw.lock is not None,
        ).to_dict())
    return out


def zone_for_code(ctrl: "BoxController", door_id: str | None, box_number: int | None,
                  kind: str = "motorcycle") -> "ZoneController | None":
    """Zóna pro zákaznický kód: nejdřív podle door_id, pak (JEN u motorky) podle box_number.

    Kód k oblečení nikdy nesmí spadnout na kóji motorky podle čísla boxu z rezervace.
    """
    zc = ctrl.find_zone(door_id=door_id) if door_id else None
    if zc is None and box_number is not None and kind != "accessories":
        zc = ctrl.find_zone(box_number=box_number)
    return zc


def open_detail(event: Event) -> dict:
    """`detail` pro kiosk_log_open/log_event: {event, zone, box_number, source} + extra. Od 1.2.8 u kiosk_log_open
    (`LOG_OPEN_KINDS`) i `ts` = čas události na jednotce (ISO UTC s ms) — server podle něj řadí a dokončuje vrácení (§32)."""
    d = {"event": event.kind.value, "zone": event.zone, "box_number": event.box_number,
         "source": event.detail.get("source")}
    d.update({k: v for k, v in event.detail.items() if v is not None})
    if event.kind in LOG_OPEN_KINDS and event.ts:
        d["ts"] = event.ts
    return d


def log_open_kind(event: Event) -> str:
    if event.kind == EventKind.PIN_INVALID:
        return "invalid"
    return event.code_kind or "unknown"


def start_diagnostics(ctrl: "BoxController", base: dict, source: str, reason: str) -> dict:
    """Kód pro diagnostiku sítě: spustí běh (nebo vrátí ten probíhající) a UI otevře přehled.

    `source` = odkud přišel kód (ui/diag_ui), `reason` = jaký kód (local_code/service_code) —
    do reportu jde jako source=local_code|service_code (Velín SOURCE_CZ), reason=ui|diag_ui.
    """
    # režim: full (výchozí), nebo hint `pending_mode` z `/api/diagnostics/run` (jen síť)
    res = ctrl.diagnostics.start(source=reason, reason=source,
                                 mode=getattr(ctrl.diagnostics, "pending_mode", None) or "full")
    running = bool(res.get("started")) or res.get("error") == "already_running"
    # `shell_token` (§27) — displej s ním otevře servisní terminál. Dveře s ním otevřít NEJDE
    # (to umí jen `service_token` ze servisního hesla), takže diagnostický kód zůstává neškodný.
    return {**base, "ok": running, "kind": "diagnostics", "error": None if running else res.get("error"),
            "message": "Diagnostika pobočky spuštěna" if res.get("started") else "Diagnostika pobočky už běží",
            "diagnostics": res, "shell_token": shell.issue_token(ctrl)}


def _cache_age_s(ctrl: "BoxController") -> float | None:
    saved = getattr(ctrl.storage, "code_cache_saved_at", lambda: None)()
    return None if saved is None else max(0.0, time.time() - float(saved))


async def resolve_code(ctrl: "BoxController", code: str) -> ResolveResult:
    """Ověření zákaznického/servisního kódu: online RPC, při výpadku offline HMAC cache.
    Sdílí ho `submit_code` a podpis protokolu (`handover_submit` — kód motorky = identita podepisujícího)."""
    raw = await ctrl.api.resolve_code(code)
    if isinstance(raw, dict):
        return ResolveResult.from_rpc(raw)
    cache = ctrl.storage.load_code_cache()
    rr = ctrl.resolver.resolve(code, cache, datetime.now(timezone.utc)) if cache else None
    if rr is None:
        return ResolveResult(ok=False, error="invalid_code" if cache else "network", offline=True)
    if rr.is_service and (_cache_age_s(ctrl) or 0) > SERVICE_CACHE_MAX_AGE_S:
        return ResolveResult(ok=False, error="service_cache_expired", offline=True)
    return rr


async def _service_during_lockout(ctrl: "BoxController", code: str, diagnostics_only: bool) -> str | None:
    """Je kód servisní přístup (lokální diagnostický kód, pevný servisní kód <prefix>A–H, servisní heslo online / z cache)?
    Vrací způsob ('diagnostics' | 'fixed' | 'service') nebo None. Zákaznický kód → None (lockout trvá)."""
    diag = getattr(ctrl, "diagnostics", None)
    if diag is not None and diag.matches_local_code(code):
        return "diagnostics"
    if not diagnostics_only and fixed_codes.target(code):
        return "fixed"
    try:
        rr = await resolve_code(ctrl, code)
    except Exception:  # noqa: BLE001 — ověření servisu nesmí shodit displej; lockout pak trvá
        log.exception("ověření servisního hesla během lockoutu selhalo")
        return None
    return "service" if rr.ok and rr.is_service else None


async def submit_code(ctrl: "BoxController", code: str, source: str, *, diagnostics_only: bool = False,
                      odometer: str | None = None) -> dict:
    """Ověří kód (online RPC → offline cache), servisní heslo vydá token, zákaznický otevře zónu.

    Diagnostický kód (lokální `diagnostics.code` nebo servisní heslo s účelem `diagnostics`)
    spustí diagnostiku sítě — funguje i před spárováním a při `not ready` (odlaďování instalace),
    ale ne během PIN lockoutu (hádání kódů). `diagnostics_only=True` (okno diagnostiky): smí jen
    spustit diagnostiku (lokální kód / kterékoli servisní heslo) — nikdy neotevře dveře ani nevydá
    servisní token; zákaznický kód se tam chová přesně jako neplatný (žádné orákulum).
    `odometer` = stav tachometru z overlaye displeje (UI po `odometer_required` pošle kód znovu i s hodnotou, §30).
    """
    code = normalize_code(code or "")
    base = {"ok": False, "kind": "invalid", "error": None, "message": "", "zone": None,
            "locked_until": None, "doors": [], "service_token": None}
    if not code:
        return {**base, "error": "empty", "message": "Zadejte přístupový kód."}
    locked = ctrl.pin_guard.locked_until()
    if locked:
        # 2026-10-05 (hlášení majitele): lockout blokoval i servisní heslo / pevné servisní kódy — technik se nedostal
        # dovnitř. Během lockoutu projde JEN servisní přístup (a lockout zruší); zákaznický kód dál „locked“ (ochrana
        # proti hádání, žádné orákulum — výsledek ověření se zákazníkovi neukáže a nepočítá).
        how = await _service_during_lockout(ctrl, code, diagnostics_only)
        if how is None:
            # 2026-10-05: i pokus během blokace do Velína (dřív bez stopy — nešlo zpětně zjistit, kdo co zadával)
            await ctrl.emit(Event(kind=EventKind.ACCESS_DENIED, success=False, level="info", code_kind="invalid",
                                  message=f"Kód {mask(code)} zadán během blokace zadávání",
                                  detail={"source": source, "code_masked": mask(code), "reason": "locked"}))
            return {**base, "error": "locked", "message": error_text("locked"), "locked_until": locked}
        ctrl.pin_guard.clear()
        await ctrl.emit(Event(kind=EventKind.PIN_LOCKOUT, success=True, level="info",
                              message="Blokace zadávání zrušena servisním přístupem na displeji",
                              detail={"source": source, "cleared": True, "via": how}))
    diag = getattr(ctrl, "diagnostics", None)
    if diag is not None and diag.matches_local_code(code):
        return start_diagnostics(ctrl, base, source, "local_code")
    if not ctrl.ready:              # §12 krok 8: PIN až po dokončení startu / přestavby HW
        return {**base, "error": "not_ready", "message": error_text("not_ready")}
    masked = mask(code)
    letter = None if diagnostics_only else fixed_codes.target(code)
    if letter:                      # pevný servisní kód <prefix>A–H (kóje 1–7, šatna) — i offline
        ctrl.pin_guard.register_success(masked)
        return await fixed_codes.open_fixed(ctrl, letter, base, source)
    rr = await resolve_code(ctrl, code)
    if diagnostics_only and not rr.is_service and (rr.ok or rr.error == pickup_gate.ERROR):
        rr = ResolveResult(ok=False, error="invalid_code", offline=rr.offline)   # zákaznický kód zde neotevírá (ani hláška 12:00)
    if rr.ok and return_gate.blocks(ctrl, rr):  # OFFLINE: vráceno v poslední den, kód doběhl (§32) — jako `revoked`, BEZ lockoutu
        await return_gate.refuse(ctrl, rr, source)
        return {**base, "error": return_gate.ERROR, "message": error_text(return_gate.ERROR)}
    if not rr.ok:
        err = rr.error or "invalid_code"
        if err == pickup_gate.ERROR:        # platný kód před 12:00 (sleva za pozdní vyzvednutí, §31) — hláška, BEZ lockoutu
            return await pickup_gate.refuse(ctrl, rr, base, source)
        if err in KNOWN_CODE_ERRORS:        # 2026-10-05: kód existuje, ale teď neplatí — hláška, BEZ lockoutu
            await ctrl.emit(Event(kind=EventKind.ACCESS_DENIED, success=False, level="info", code_kind="invalid",
                                  message=f"Kód {masked} teď neplatí ({err})",
                                  detail={"source": source, "code_masked": masked, "reason": err,
                                          "offline": rr.offline}))
            return {**base, "error": err, "message": error_text(err)}
        if err in INVALID_CODE_ERRORS:      # jen skutečně neplatný kód se počítá do lockoutu
            until = ctrl.pin_guard.register_failure(masked)
            await ctrl.emit(Event(kind=EventKind.PIN_INVALID, success=False, level="warn", code_kind="invalid",
                                  message=f"Neplatný kód {masked}",
                                  detail={"source": source, "code_masked": masked, "error": err,
                                          "offline": rr.offline}))
            if until:
                await ctrl.emit(Event(kind=EventKind.PIN_LOCKOUT, success=False, level="warn",
                                      message="Zadávání kódů dočasně zablokováno",
                                      detail={"source": source, "locked_until": until}))
                return {**base, "error": "locked", "message": error_text("locked"), "locked_until": until}
            return {**base, "error": "invalid_code", "message": error_text(err)}
        if err != "network":                # systémová chyba (párování, API) — hlásit, ne trestat
            await ctrl.emit(Event(kind=EventKind.RPC_ERROR, success=False, level="error",
                                  message=f"Ověření kódu selhalo: {err}",
                                  detail={"source": source, "error": err, "code_masked": masked}))
        return {**base, "error": err, "message": error_text(err)}
    ctrl.pin_guard.register_success(masked)
    if diag is not None and (rr.is_diagnostics or (diagnostics_only and rr.is_service)):
        return start_diagnostics(ctrl, base, source, "service_code")
    if rr.is_service:
        token = secrets.token_urlsafe(24)
        ctrl.service_tokens[token] = time.time() + ctrl.hardware.security.service_token_minutes * 60
        return {**base, "ok": True, "kind": "service", "message": "Servisní režim",
                "doors": service_doors(ctrl), "service_token": token}
    if pickup_gate.blocks(rr):          # pojistka (§31): ok s budoucím release_at — PŘED zámkem přejímky / šatnou / protokolem
        return await pickup_gate.refuse(ctrl, rr, base, source)
    handover = getattr(ctrl, "handover", None)      # hradlo protokolem (§4) + zámek přejímky (2026-09-28, §28)
    lock = getattr(handover, "lock", None)
    if lock is not None and rr.booking_id and lock.blocks(rr.booking_id):
        # Jiná rezervace právě zavřela šatnu a ještě neotevřela kóji motorky → tenhle zákazník počká. Kód je platný:
        # žádný lockout (není v INVALID_CODE_ERRORS), jen ACCESS_DENIED s důvodem handover_in_progress do Velína.
        gear_text = handover_gear.lock_message(handover)      # zámek drží výpůjčka výbavy (§33) — kód motorky nepřijde
        await ctrl.emit(Event(kind=EventKind.ACCESS_DENIED, success=False, level="warn", code_kind=rr.kind,
                              door_id=rr.door_id, booking_id=rr.booking_id, box_number=rr.box_number,
                              message=handover_gear.LOCK_EVENT_TEXT if gear_text else
                              "Kód odmítnut — probíhá přejímka jiné rezervace (nejdřív kód motorky po zavření šatny)",
                              detail={"source": source, "reason": "handover_in_progress",
                                      "locked_booking_id": lock.booking_id, "offline": rr.offline}))
        return {**base, "kind": rr.kind, "booking_id": rr.booking_id, "error": "handover_in_progress",
                "message": gear_text or error_text("handover_in_progress")}
    if lock is not None:
        lock.touch(rr.booking_id)             # přijatý kód zamčené rezervace = aktivita (zámek nevyprší zákazníkovi pod rukama)
    zc = zone_for_code(ctrl, rr.door_id, rr.box_number, rr.kind)
    name = door_name(rr.kind, zc, rr.box_number)
    if zc is None:
        await ctrl.emit(Event(kind=EventKind.ACCESS_DENIED, success=False, level="warn", code_kind=rr.kind,
                              door_id=rr.door_id, booking_id=rr.booking_id, box_number=rr.box_number,
                              message=f"Kód platný, ale zóna není nastavena ({name})",
                              detail={"source": source, "reason": "door_not_configured"}))
        return {**base, "kind": rr.kind, "error": "zone_not_configured", "message": not_configured_text(name)}
    now = handover.clock() if handover is not None else time.time()
    # Stav tachometru (2026-09-29, §30) — rozhodnutí HNED po zóně: vrácení = výzva k zadání km (bez platné hodnoty
    # kóje zavřená, bez lockoutu), hradla převzetí (šatna, protokol) se při vrácení neuplatní.
    om = getattr(ctrl, "odometer", None)
    plan = om.plan(rr, now) if om is not None else None
    if plan is not None:
        blocked = await om.gate(plan, rr, zc, source, odometer, base)
        if blocked is not None:
            return blocked
    returning = plan is not None and plan.returning
    locker_zone = handover_locker.check(ctrl, rr, now, zone_for_code) if handover is not None and not returning else None
    if locker_zone is not None:
        # Měkké hradlo: bez lockoutu a bez protokolu; opakovaný kód motorky do 10 min už pustí (výbavu nechce).
        await ctrl.emit(Event(kind=EventKind.ACCESS_DENIED, success=False, level="info", code_kind=rr.kind,
                              door_id=rr.door_id, booking_id=rr.booking_id, box_number=rr.box_number,
                              message="Výzva: nejdřív kód šatny (výbava v šatně) — kóje motorky zatím neotevřena",
                              detail={"source": source, "reason": "locker_first", "locker_zone": locker_zone,
                                      "offline": rr.offline}))
        return {**base, "kind": "motorcycle", "booking_id": rr.booking_id, "error": "locker_first",
                "message": error_text("locker_first")}
    if handover is not None and rr.kind == "motorcycle" and not returning and rr.booking_id \
            and await handover.require_before_open(rr, zc, source):
        # Bez ACCESS_DENIED a bez lockoutu (není v INVALID_CODE_ERRORS) — kód je platný, jen chybí podpis;
        # overlay protokolu přijde na displej přes snapshot (`handover.active`), kóje se po podpisu otevře sama.
        return {**base, "kind": "motorcycle", "error": "protocol_required", "zone": zc.number,
                "booking_id": rr.booking_id, "message": error_text("protocol_required")}
    extra = {"detail": om.grant_detail(plan)} if plan is not None else {}
    if rr.temp:     # krátkodobý kód z Velína (§32): bez rezervace → bez km, protokolu, šatny-první i zámku přejímky
        extra = {"detail": {k: v for k, v in (("temp", True), ("temp_code_id", rr.temp_code_id)) if v is not None}}
    ok, reason = await zc.grant_access(booking_id=rr.booking_id, kind=rr.kind, source=source, **extra)
    if ok and plan is not None:
        om.commit_open(plan, protocol=rr.protocol, now=now)    # fáze out/in (neotevřené čtení zůstane k opakování)
    if handover is not None and (ok or (rr.kind == "accessories" and reason in handover_locker.UNAVAILABLE)):
        handover_locker.mark_opened(ctrl.storage, rr.booking_id, now)   # výzva „nejdřív šatna“ už ne
    if ok and handover is not None and rr.kind == "accessories":
        handover.remember(rr)                 # protokol k rezervaci pro okamžik zavření šatny
    if ok and rr.kind == "accessories" and rr.booking_id and not returning and not rr.temp:
        if rr.gear_only:                      # výbava bez motorky (1.3.0, §33): kód motorky nepřijde — světlo zhasne s relací
            zc.light_off_on_secure = True
        else:
            zc.hold_until_moto_code = True    # šatna: hudba + relace až do kódu motorky (2026-10-10, zone_access.wardrobe_hold)
    if ok and lock is not None and rr.kind == "motorcycle" and rr.booking_id:   # None by uvolnil zámek KOHOKOLI (temp kód)
        lock.release(rr.booking_id, "kóje motorky otevřena")   # přejímka dokončena → další zákazník na řadě
    if not ok:
        await ctrl.emit(Event(kind=EventKind.ACCESS_DENIED, success=False, level="warn", code_kind=rr.kind,
                              zone=zc.number, door_id=zc.zone.door_id, booking_id=rr.booking_id,
                              box_number=zc.zone.box_number, message=f"{name}: otevření selhalo ({reason})",
                              detail={"source": source, "reason": reason, "offline": rr.offline}))
    res = {**base, "ok": ok, "kind": rr.kind, "error": None if ok else reason, "zone": zc.number,
           "message": open_result_text(ok, reason, rr.kind, name, box_number=door_number(zc))}
    reading = plan.reading if ok and plan is not None else None
    if reading:
        res["odometer"] = {"km": reading["km"], "unit": reading["unit"]}
        res["message"] += f" Stav tachometru {reading['km']} {'mth' if reading['unit'] == 'mh' else 'km'} uložen."
    return res


def door_number(zc: "ZoneController") -> int:
    """Číslo dveří pro hlášku „běžte ke dveřím č. N“ = číslo kóje (`box_number`), bez něj číslo zóny."""
    return int(zc.zone.box_number) if zc.zone.box_number is not None else int(zc.number)
