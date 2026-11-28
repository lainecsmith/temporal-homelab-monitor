import json
from types import SimpleNamespace

from activities import host_info


def test_systemd_services_are_absent_when_systemctl_is_missing(monkeypatch):
    monkeypatch.setattr(host_info.shutil, "which", lambda _: None)
    assert host_info._systemd_services() is None


def test_systemd_services_returns_loaded_units(monkeypatch):
    monkeypatch.setattr(host_info.shutil, "which", lambda _: "/usr/bin/systemctl")
    units = [
        {"unit": "jellyfin.service", "description": "Jellyfin", "active": "active", "sub": "running"},
        {"unit": "pihole-FTL.service", "description": "Pi-hole FTL", "active": "failed", "sub": "failed"},
    ]
    monkeypatch.setattr(host_info.subprocess, "run", lambda *args, **kwargs: SimpleNamespace(
        returncode=0, stdout=json.dumps(units), stderr=""))

    assert host_info._systemd_services() == {
        "units": units,
        "error": None,
    }


def test_systemd_query_errors_are_reported(monkeypatch):
    monkeypatch.setattr(host_info.shutil, "which", lambda _: "/usr/bin/systemctl")
    monkeypatch.setattr(host_info.subprocess, "run", lambda *args, **kwargs: SimpleNamespace(
        returncode=1, stdout="", stderr="System has not been booted with systemd"))

    assert host_info._systemd_services() == {
        "units": [],
        "error": "System has not been booted with systemd",
    }
