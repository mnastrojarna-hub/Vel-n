"""Pevné servisní kódy <prefix>A–H (kóje 1–7 + šatna) v `submit_code` — bez Velína i bez sítě."""
from __future__ import annotations

from types import SimpleNamespace

import pytest

from motogo_box import controller_codes as cc
from motogo_box import fixed_codes


class FakeZone:
    def __init__(self, number: int, kind: str = "motorcycle", result: tuple[bool, str] = (True, "ok")):
        self.number, self.result, self.calls = number, result, []
        name = "Šatna" if kind == "accessories" else f"Kóje {number}"
        self.zone = SimpleNamespace(kind=kind, door_id=f"d{number}", box_number=number, display_name=name)

    async def grant_access(self, *, booking_id, kind, source):
        self.calls.append((booking_id, kind, source))
        return self.result


class FakeGuard:
    def __init__(self, locked=None):
        self.locked, self.ok = locked, []

    def locked_until(self):
        return self.locked

    def register_success(self, masked):
        self.ok.append(masked)

    def clear(self):
        was, self.locked = self.locked is not None, None
        return was


class FakeApi:
    async def resolve_code(self, code):   # pevný kód se na Velín nesmí ptát
        raise AssertionError("resolve_code nemá být volán")


class FakeCtrl:
    def __init__(self, zones, ready=True, locked=None):
        self.zones = {z.number: z for z in zones}
        self.ready, self.pin_guard, self.api, self.events = ready, FakeGuard(locked), FakeApi(), []
        self.diagnostics = None

    def find_zone(self, *, door_id=None, zone=None, box_number=None):
        return self.zones.get(int(zone)) if zone is not None else None

    async def emit(self, event):
        self.events.append(event)


@pytest.fixture(autouse=True)
def _prefix():
    """Prefix přichází jen z místní konfigurace jednotky — v testech smyšlený."""
    fixed_codes.configure("serv77")
    yield
    fixed_codes.configure("")


def brno():
    return [FakeZone(n) for n in range(1, 8)] + [FakeZone(8, "accessories")]


@pytest.mark.parametrize("code,letter", [("SERV77A", "A"), ("SERV77g", "G"), (" SERV77 H ", None), ("SERV77H", "H")])
def test_target(code, letter):
    assert fixed_codes.target(code.strip()) == letter


@pytest.mark.parametrize("code", ["SERV77", "SERV77I", "SERV77AA", "SERV771", "XERV77A", ""])
def test_target_rejects(code):
    assert fixed_codes.target(code) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("letter,zone", [(ch, i + 1) for i, ch in enumerate("ABCDEFG")])
async def test_letters_open_boxes(letter, zone):
    ctrl = FakeCtrl(brno())
    res = await cc.submit_code(ctrl, f"SERV77{letter.lower()}", "ui")
    assert res["ok"] and res["zone"] == zone and res["kind"] == "service_door"
    assert ctrl.zones[zone].calls == [(None, "service", fixed_codes.SOURCE)]
    assert res["message"] == f"Otevřeno — Kóje {zone}."


@pytest.mark.asyncio
async def test_h_opens_wardrobe_by_kind():
    zones = [FakeZone(n) for n in range(1, 9)] + [FakeZone(9, "accessories")]
    ctrl = FakeCtrl(zones)
    res = await cc.submit_code(ctrl, "SERV77H", "ui")
    assert res["ok"] and res["zone"] == 9 and ctrl.zones[9].calls
    assert not ctrl.zones[8].calls


@pytest.mark.asyncio
async def test_missing_zone_and_failure():
    ctrl = FakeCtrl([FakeZone(1, result=(False, "door_open"))])
    res = await cc.submit_code(ctrl, "SERV77C", "ui")
    assert not res["ok"] and res["error"] == "zone_not_configured"
    res = await cc.submit_code(ctrl, "SERV77A", "ui")
    assert not res["ok"] and res["error"] == "door_open" and ctrl.events


@pytest.mark.asyncio
async def test_lockout_not_ready_and_diag_window_block():
    # 2026-10-05 (hlášení majitele): pevný servisní kód projde i během PIN lockoutu a lockout zruší
    ctrl = FakeCtrl(brno(), locked="x")
    res = await cc.submit_code(ctrl, "SERV77A", "ui")
    assert res["ok"] and ctrl.pin_guard.locked is None and ctrl.zones[1].calls
    assert any(e.detail.get("cleared") and e.detail.get("via") == "fixed" for e in ctrl.events)
    assert (await cc.submit_code(FakeCtrl(brno(), ready=False), "SERV77A", "ui"))["error"] == "not_ready"
    ctrl = FakeCtrl(brno())
    ctrl.api = SimpleNamespace(resolve_code=_none)
    ctrl.storage = SimpleNamespace(load_code_cache=lambda: None)
    res = await cc.submit_code(ctrl, "SERV77A", "diag_ui", diagnostics_only=True)
    assert not res["ok"] and not ctrl.zones[1].calls


async def _none(code):
    return None


@pytest.mark.parametrize("prefix", ["", None, "   ", "abc", "12345"])
def test_disabled_without_or_with_short_prefix(prefix):
    assert fixed_codes.configure(prefix) is False
    assert fixed_codes.target("SERV77A") is None and fixed_codes.target(f"{prefix or ''}A".strip()) is None


@pytest.mark.asyncio
async def test_disabled_code_goes_the_normal_way():
    """Vypnuté pevné kódy: kód se řeší běžnou cestou (dotaz na Velín), žádné servisní otevření."""
    fixed_codes.configure("")

    class Api:
        def __init__(self):
            self.asked = []

        async def resolve_code(self, code):
            self.asked.append(code)
            raise RuntimeError("offline")

    ctrl = FakeCtrl(brno())
    ctrl.api = Api()
    try:
        res = await cc.submit_code(ctrl, "SERV77A", "ui")
    except Exception:                                  # FakeCtrl nemá zbytek běžné cesty — stačí, že se na ni šlo
        res = {}
    assert res.get("kind") != "service_door" and not any(z.calls for z in ctrl.zones.values())
    assert cc.fixed_codes.target("SERV77A") is None


def test_local_config_loads_prefix(tmp_path, monkeypatch):
    from motogo_box.config import load_local
    cfg = tmp_path / "config.yaml"
    cfg.write_text("service:\n  fixed_code_prefix: 'serv77'\n", encoding="utf-8")
    monkeypatch.delenv("MOTOGO_FIXED_CODE_PREFIX", raising=False)
    assert load_local(str(cfg)).service.fixed_code_prefix == "serv77"
    cfg.write_text("device:\n  id: ''\n", encoding="utf-8")
    assert load_local(str(cfg)).service.fixed_code_prefix == ""
    monkeypatch.setenv("MOTOGO_FIXED_CODE_PREFIX", "ENVPFX1")
    assert load_local(str(cfg)).service.fixed_code_prefix == "ENVPFX1"
