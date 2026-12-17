"""Unit tests of the appearance store (task X1). Everything lives under tmp_path."""

from __future__ import annotations

import json
import os

import pytest

from agent_dex import appearance as ap
from agent_dex.agent_editor import errors as ed
from agent_dex.discovery import ARCHETYPES, Resource, archetype_for


def res(settings, name="reviewer", path=None, source="user", plugin=None) -> Resource:
    path = path or str(settings.claude_home / "agents" / f"{name}.md")
    return Resource(
        id=f"agent-{name}", kind="agent", name=name, description="", source=source, plugin=plugin, path=path
    )


def other(name: str) -> str:
    return next(a for a in ARCHETYPES if a != archetype_for(name))


def files(settings) -> list:
    root = settings.data_dir / "appearance"
    return sorted(p for p in root.rglob("*") if p.is_file()) if root.exists() else []


def test_archetypes_reexported():
    assert ap.ARCHETYPES == ARCHETYPES


def test_round_trip(settings):
    r = res(settings)
    assert ap.read_appearance(settings, r) is None
    chosen = other("reviewer")
    written = ap.write_appearance(settings, r, chosen)
    assert written["archetype"] == chosen and isinstance(written["updated"], float)
    got = ap.read_appearance(settings, r)
    assert got is not None and got["archetype"] == chosen
    assert ap.effective_archetype(settings, r) == chosen
    [f] = files(settings)
    assert f.name == "appearance.json"
    assert json.loads(f.read_text(encoding="utf-8"))["archetype"] == chosen


def test_effective_defaults_to_derived(settings):
    r = res(settings)
    assert ap.effective_archetype(settings, r) == archetype_for("reviewer")


def test_write_rejects_unknown_archetype(settings):
    with pytest.raises(ed.InvalidAgent):
        ap.write_appearance(settings, res(settings), "dragon")
    assert files(settings) == []


def test_atomic_write_retries_permission_error_once(settings, monkeypatch):
    monkeypatch.setattr(ap, "REPLACE_DELAY", 0)
    real = os.replace
    calls = {"n": 0}

    def flaky(src, dst):
        calls["n"] += 1
        if calls["n"] == 1:
            raise PermissionError("locked")
        return real(src, dst)

    monkeypatch.setattr(os, "replace", flaky)
    r = res(settings)
    ap.write_appearance(settings, r, other("reviewer"))
    assert calls["n"] == 2
    assert ap.read_appearance(settings, r) is not None
    assert [f.name for f in files(settings)] == ["appearance.json"]


def test_atomic_write_failure_is_clean(settings, monkeypatch):
    monkeypatch.setattr(ap, "REPLACE_DELAY", 0)

    def always(src, dst):
        raise PermissionError("locked")

    r = res(settings)
    first = other("reviewer")
    ap.write_appearance(settings, r, first)
    monkeypatch.setattr(os, "replace", always)
    second = next(a for a in ARCHETYPES if a not in (first,))
    with pytest.raises(ap.AppearanceFailed):
        ap.write_appearance(settings, r, second)
    monkeypatch.undo()
    assert ap.read_appearance(settings, r)["archetype"] == first  # old file intact
    assert [f.name for f in files(settings)] == ["appearance.json"]  # no temp left


def test_failure_without_previous_file_leaves_nothing(settings, monkeypatch):
    monkeypatch.setattr(ap, "REPLACE_DELAY", 0)
    monkeypatch.setattr(os, "replace", lambda s, d: (_ for _ in ()).throw(PermissionError("x")))
    with pytest.raises(ap.AppearanceFailed):
        ap.write_appearance(settings, res(settings), "artista")
    monkeypatch.undo()
    assert files(settings) == []


def _stored_path(settings, r):
    ap.write_appearance(settings, r, "artista")
    [f] = files(settings)
    return f


@pytest.mark.parametrize(
    "content",
    [b"{not json", b"[]", b'"x"', b'{"archetype": "dragon"}', b'{"archetype": 5}', b"{}", b"\xff\xfe\x00", b""],
)
def test_corrupt_files_mean_no_override(settings, content):
    r = res(settings)
    _stored_path(settings, r).write_bytes(content)
    assert ap.read_appearance(settings, r) is None
    assert ap.effective_archetype(settings, r) == archetype_for("reviewer")


def test_oversized_file_is_ignored(settings):
    r = res(settings)
    f = _stored_path(settings, r)
    pad = "x" * (ap.MAX_BYTES + 10)
    f.write_text(json.dumps({"archetype": "artista", "pad": pad}), encoding="utf-8")
    assert ap.read_appearance(settings, r) is None


def test_clear_appearance(settings):
    r = res(settings)
    assert ap.clear_appearance(settings, r) is False
    ap.write_appearance(settings, r, "artista")
    assert ap.clear_appearance(settings, r) is True
    assert ap.read_appearance(settings, r) is None
    assert ap.clear_appearance(settings, r) is False


ODD = [
    "..", "../../evil", "a/b", "a\\b", "..\\..\\x", "CON", "nul.txt", "ñandú", "name with spaces", "trail. ",
    "x" * 60, "\u202eevil", ":", "C:evil",
]


@pytest.mark.parametrize("stem", ODD)
def test_odd_names_stay_inside_appearance_folder(settings, stem):
    r = res(settings, name="n", path=f"{settings.claude_home}/agents/{stem}.md")
    ap.write_appearance(settings, r, "guardian")
    root = (settings.data_dir / "appearance").resolve()
    found = files(settings)
    assert len(found) == 1
    assert found[0].resolve().parent.parent == root
    assert ap.read_appearance(settings, r)["archetype"] == "guardian"
    assert ap.clear_appearance(settings, r) is True


def test_plugin_and_project_keys_are_distinct(settings):
    a = res(settings, name="helper", source="plugin", plugin="../../x")
    b = res(settings, name="helper")
    ap.write_appearance(settings, a, "artista")
    ap.write_appearance(settings, b, "guardian")
    assert ap.read_appearance(settings, a)["archetype"] == "artista"
    assert ap.read_appearance(settings, b)["archetype"] == "guardian"


def test_overlong_key_fails_cleanly(settings):
    r = res(settings, name="n", path=f"{settings.claude_home}/agents/{'x' * 400}.md")
    assert ap.read_appearance(settings, r) is None
    with pytest.raises(ap.AppearanceFailed):
        ap.write_appearance(settings, r, "guardian")
    assert files(settings) == []


# ---------------------------------------------------------------- fix round 1


def test_concurrent_writes_same_agent_never_fail(settings):
    from concurrent.futures import ThreadPoolExecutor

    r = res(settings)
    values = list(ARCHETYPES)

    def job(i):
        ap.write_appearance(settings, r, values[i % len(values)])
        if i % 7 == 0:
            ap.clear_appearance(settings, r)

    with ThreadPoolExecutor(8) as pool:
        list(pool.map(job, range(60)))
    got = ap.read_appearance(settings, r)
    assert got is None or got["archetype"] in values
    assert not [f for f in (settings.data_dir / "appearance").rglob("*") if f.name.endswith(".tmp")]


def test_failed_write_removes_its_unique_temp(settings, monkeypatch):
    monkeypatch.setattr(ap, "REPLACE_DELAY", 0)
    monkeypatch.setattr(os, "replace", lambda s, d: (_ for _ in ()).throw(PermissionError("x")))
    r = res(settings)
    with pytest.raises(ap.AppearanceFailed):
        ap.write_appearance(settings, r, "artista")
    monkeypatch.undo()
    leftovers = [p for p in (settings.data_dir / "appearance").rglob("*") if p.is_file()]
    assert leftovers == []


def many(settings, n=500, overridden=10):
    rs = [res(settings, name=f"agent{i}") for i in range(n)]
    for r in rs[:overridden]:
        ap.write_appearance(settings, r, "artista")
    return rs


def test_overrides_for_scans_once_and_reads_only_overridden(settings, monkeypatch):
    rs = many(settings)
    reads, scans = [], []
    real_read, real_scan = ap._read_file, os.scandir
    monkeypatch.setattr(ap, "_read_file", lambda p: (reads.append(p), real_read(p))[1])
    monkeypatch.setattr(os, "scandir", lambda p: (scans.append(p), real_scan(p))[1])
    out = ap.overrides_for(settings, rs)
    assert len(out) == 10 and all(v["archetype"] == "artista" for v in out.values())
    assert set(out) == {r.id for r in rs[:10]}
    assert len(reads) == 10 and len(scans) == 1


def test_overrides_for_without_directory_reads_nothing(settings, monkeypatch):
    reads = []
    monkeypatch.setattr(ap, "_read_file", lambda p: reads.append(p))
    assert ap.overrides_for(settings, [res(settings, name=f"a{i}") for i in range(50)]) == {}
    assert reads == []


def test_overrides_for_ignores_corrupt_and_caps_reads(settings, monkeypatch):
    rs = many(settings, n=20, overridden=5)
    bad = ap._key_dir(settings, rs[0]) / ap.FILE_NAME
    bad.write_bytes(b"{oops")
    assert set(ap.overrides_for(settings, rs)) == {r.id for r in rs[1:5]}
    monkeypatch.setattr(ap, "MAX_READS", 3)
    assert len(ap.overrides_for(settings, rs)) <= 3


def test_read_retries_on_permission_error(settings, monkeypatch):
    import builtins

    r = res(settings)
    ap.write_appearance(settings, r, "artista")
    monkeypatch.setattr(ap.time, "sleep", lambda s: None)
    real, state = builtins.open, {"n": 0}

    def flaky(path, *a, **k):
        if str(path).endswith(ap.FILE_NAME) and state["n"] == 0:
            state["n"] += 1
            raise PermissionError("busy")
        return real(path, *a, **k)

    monkeypatch.setattr(builtins, "open", flaky)
    assert ap.read_appearance(settings, r)["archetype"] == "artista"
    assert state["n"] == 1


def test_read_gives_up_after_retries(settings, monkeypatch):
    r = res(settings)
    ap.write_appearance(settings, r, "artista")
    sleeps = []
    monkeypatch.setattr(ap.time, "sleep", sleeps.append)
    monkeypatch.setattr(ap, "_read_file", lambda p: (_ for _ in ()).throw(PermissionError("busy")))
    assert ap.read_appearance(settings, r) is None
    assert sleeps == [0.01, 0.02, 0.04]
