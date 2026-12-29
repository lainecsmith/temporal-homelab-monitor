import json
from types import SimpleNamespace

import pytest

from activities import host_info


@pytest.fixture(autouse=True)
def clear_systemd_services_cache(monkeypatch):
    monkeypatch.setattr(host_info, "_SYSTEMD_SERVICES_CACHE", {"polled_at": None, "result": None})


def test_systemd_services_are_absent_when_systemctl_is_missing(monkeypatch):
    monkeypatch.setattr(host_info.shutil, "which", lambda _: None)
    assert host_info._systemd_services() is None


def test_systemd_services_reports_only_jellyfin(monkeypatch):
    monkeypatch.setattr(host_info.shutil, "which", lambda _: "/usr/bin/systemctl")
    units = [
        {"unit": "jellyfin.service", "description": "Jellyfin", "active": "active", "sub": "running"},
        {"unit": "pihole-FTL.service", "description": "Pi-hole FTL", "active": "failed", "sub": "failed"},
    ]
    monkeypatch.setattr(host_info.subprocess, "run", lambda *args, **kwargs: SimpleNamespace(
        returncode=0, stdout=json.dumps(units), stderr=""))

    result = host_info._systemd_services()
    assert result["units"] == [units[0]]
    assert result["error"] is None
    assert result["checked_at"]


def test_systemd_query_errors_are_reported(monkeypatch):
    monkeypatch.setattr(host_info.shutil, "which", lambda _: "/usr/bin/systemctl")
    monkeypatch.setattr(host_info.subprocess, "run", lambda *args, **kwargs: SimpleNamespace(
        returncode=1, stdout="", stderr="System has not been booted with systemd"))

    result = host_info._systemd_services()
    assert result["units"] == []
    assert result["error"] == "System has not been booted with systemd"
    assert result["checked_at"]


def test_systemd_service_poll_is_cached_for_one_hour(monkeypatch):
    cache = {"polled_at": None, "result": None}
    monkeypatch.setattr(host_info, "_SYSTEMD_SERVICES_CACHE", cache)
    calls = []

    def query():
        calls.append(None)
        return {"units": [], "error": None}

    monkeypatch.setattr(host_info, "_query_systemd_services", query)
    first = host_info._systemd_services(now=0)
    assert host_info._systemd_services(now=3599) == first
    assert len(calls) == 1
    host_info._systemd_services(now=3600)
    assert len(calls) == 2
