from __future__ import annotations

import dataclasses
import hashlib
import itertools
import json
import os
import re
from pathlib import Path

import pytest

from agent_dex.agent_editor import versions as vmod
from agent_dex.agent_editor.errors import BackupFailed, NotFound, PathNotAllowed
from agent_dex.agent_editor.versions import (
    agent_key,
    folder_size,
    get_version,
    has_versions,
    label_version,
    list_versions,
    prune,
    snapshot,
)
from agent_dex.discovery import Resource

DAY = 86400.0
T0 = 1_700_000_000.0
KEY = "user--reviewer"


def res(path: str, source: str = "user", plugin: str | None = None, name: str = "x") -> Resource:
    return Resource(
        id="r", kind="agent", name=name, description="", source=source, plugin=plugin, path=path
    )


def vdir(settings) -> Path:
    return settings.data_dir / "versions"


def files_in(settings, key: str = KEY) -> list[str]:
    d = vdir(settings) / key
    return sorted(p.name for p in d.iterdir()) if d.exists() else []


@pytest.mark.parametrize(
    "content",
    [b"---\nname: a\n---\nbody\n", b"---\r\nname: a\r\n---\r\nbody\r\n", b"\xef\xbb\xbf---\nx\n", b"\xff\xfe\x00bad\x80"],
)
def test_snapshot_copy_matches_bytes_and_hash(settings, content):
    v = snapshot(settings, KEY, content, {"source": "studio"}, now=T0)
    d = vdir(settings) / KEY
    assert (d / f"{v.id}.md").read_bytes() == content
    assert v.hash == hashlib.sha256(content).hexdigest()
    assert v.size == len(content)
    meta = json.loads((d / f"{v.id}.json").read_text(encoding="utf-8"))
    assert meta["hash"] == v.hash and meta["size"] == len(content) and meta["at"] == T0
    got, data = get_version(settings, KEY, v.id)
    assert got == v and data == content


def test_id_format_and_collision_counter(settings):
    a = snapshot(settings, KEY, b"same", {}, now=T0)
    b = snapshot(settings, KEY, b"same", {}, now=T0)
    c = snapshot(settings, KEY, b"same", {}, now=T0)
    h8 = hashlib.sha256(b"same").hexdigest()[:8]
    assert re.fullmatch(r"\d{8}-\d{6}-[0-9a-f]{8}", a.id)
    assert a.id == f"20231114-221320-{h8}"
    assert b.id == f"20231114-221320-1-{h8}"
    assert c.id == f"20231114-221320-2-{h8}"


def test_parent_chaining_and_override(settings):
    a = snapshot(settings, KEY, b"1", {}, now=T0)
    b = snapshot(settings, KEY, b"2", {}, now=T0 + 5)
    c = snapshot(settings, KEY, b"3", {"parent": a.id}, now=T0 + 9)
    assert a.parent is None and b.parent == a.id and c.parent == a.id


def test_meta_fields_and_note_truncated(settings):
    v = snapshot(
        settings,
        KEY,
        b"x",
        {"source": "gym", "note": "n" * 500, "label": "L", "ref": "round-3", "scope": "user"},
        now=T0,
    )
    assert (v.source, v.label, v.ref) == ("gym", "L", "round-3")
    assert len(v.note) == 200
    raw = json.loads((vdir(settings) / KEY / f"{v.id}.json").read_text(encoding="utf-8"))
    assert raw["scope"] == "user"


def test_json_is_utf8_not_ascii_escaped(settings):
    v = snapshot(settings, KEY, b"x", {"note": "ñandú ✓"}, now=T0)
    text = (vdir(settings) / KEY / f"{v.id}.json").read_bytes().decode("utf-8")
    assert "ñandú ✓" in text


def test_backup_failed_on_write_error_leaves_nothing(settings, monkeypatch):
    def boom(*a, **k):
        raise OSError("disk full")

    monkeypatch.setattr(vmod.os, "replace", boom)
    with pytest.raises(BackupFailed) as ei:
        snapshot(settings, KEY, b"data", {}, now=T0)
    assert str(settings.data_dir) not in ei.value.message
    assert files_in(settings) == []


def test_backup_failed_on_second_file_removes_first(settings, monkeypatch):
    real = os.replace
    calls = {"n": 0}

    def flaky(src, dst):
        calls["n"] += 1
        if calls["n"] == 2:
            raise OSError("nope")
        return real(src, dst)

    monkeypatch.setattr(vmod.os, "replace", flaky)
    with pytest.raises(BackupFailed):
        snapshot(settings, KEY, b"data", {}, now=T0)
    assert files_in(settings) == []


def test_backup_failed_when_reread_differs(settings, monkeypatch):
    monkeypatch.setattr(vmod, "_read_bytes", lambda p: b"different")
    with pytest.raises(BackupFailed):
        snapshot(settings, KEY, b"data", {}, now=T0)
    assert files_in(settings) == []


def test_failed_snapshot_keeps_earlier_versions(settings, monkeypatch):
    a = snapshot(settings, KEY, b"one", {}, now=T0)
    monkeypatch.setattr(vmod, "_read_bytes", lambda p: b"different")
    with pytest.raises(BackupFailed):
        snapshot(settings, KEY, b"two", {}, now=T0 + 1)
    monkeypatch.undo()
    assert [v.id for v in list_versions(settings, KEY)] == [a.id]


def test_list_newest_first_and_has_versions(settings):
    assert has_versions(settings, KEY) is False
    assert list_versions(settings, KEY) == []
    a = snapshot(settings, KEY, b"1", {}, now=T0)
    b = snapshot(settings, KEY, b"2", {}, now=T0 + 10)
    assert [v.id for v in list_versions(settings, KEY)] == [b.id, a.id]
    assert has_versions(settings, KEY) is True


def test_corrupt_json_skipped_and_not_found(settings):
    a = snapshot(settings, KEY, b"1", {}, now=T0)
    b = snapshot(settings, KEY, b"2", {}, now=T0 + 10)
    (vdir(settings) / KEY / f"{b.id}.json").write_text("{not json", encoding="utf-8")
    assert [v.id for v in list_versions(settings, KEY)] == [a.id]
    with pytest.raises(NotFound):
        get_version(settings, KEY, b.id)
    (vdir(settings) / KEY / f"{a.id}.json").write_text('{"id": 3}', encoding="utf-8")
    assert list_versions(settings, KEY) == []


def test_get_missing_and_tampered_md(settings):
    v = snapshot(settings, KEY, b"orig", {}, now=T0)
    with pytest.raises(NotFound):
        get_version(settings, KEY, "20200101-000000-deadbeef")
    (vdir(settings) / KEY / f"{v.id}.md").write_bytes(b"tampered")
    with pytest.raises(NotFound):
        get_version(settings, KEY, v.id)


def test_label_version_only_touches_json(settings):
    v = snapshot(settings, KEY, b"body", {"note": "n"}, now=T0)
    d = vdir(settings) / KEY
    md_before = (d / f"{v.id}.md").read_bytes()
    out = label_version(settings, KEY, v.id, "x" * 100)
    assert out.label == "x" * 60 and out.note == "n" and out.hash == v.hash
    assert (d / f"{v.id}.md").read_bytes() == md_before
    assert get_version(settings, KEY, v.id)[0].label == "x" * 60
    assert label_version(settings, KEY, v.id, None).label is None
    assert files_in(settings) == sorted([f"{v.id}.md", f"{v.id}.json"])
    with pytest.raises(NotFound):
        label_version(settings, KEY, "20200101-000000-deadbeef", "a")


def test_folder_size(settings):
    assert folder_size(settings, KEY) == 0
    v = snapshot(settings, KEY, b"x" * 1000, {}, now=T0)
    d = vdir(settings) / KEY
    expected = (d / f"{v.id}.md").stat().st_size + (d / f"{v.id}.json").stat().st_size
    assert folder_size(settings, KEY) == expected > 1000


# ---- prune ----


def make_many(settings, n: int, start: float = T0, step: float = 60.0):
    return [snapshot(settings, KEY, f"v{i}".encode(), {}, now=start + i * step) for i in range(n)]


def test_prune_keeps_recent_always(settings):
    vs = make_many(settings, 60)
    assert prune(settings, KEY, now=T0 + 3600) == []
    assert len(list_versions(settings, KEY)) == len(vs)


def test_prune_keeps_initial_labelled_and_last_50(settings):
    vs = make_many(settings, 60)
    label_version(settings, KEY, vs[5].id, "keep me")
    deleted = prune(settings, KEY, now=T0 + 100 * DAY)
    left = {v.id for v in list_versions(settings, KEY)}
    expected = {vs[0].id, vs[5].id} | {v.id for v in vs[10:]}
    assert left == expected
    assert set(deleted) == {v.id for v in vs} - expected
    for vid in deleted:
        assert not (vdir(settings) / KEY / f"{vid}.md").exists()
        assert not (vdir(settings) / KEY / f"{vid}.json").exists()


def test_prune_mixed_ages(settings):
    old = snapshot(settings, KEY, b"old", {}, now=T0)
    mid = snapshot(settings, KEY, b"mid", {}, now=T0 + DAY)
    new = snapshot(settings, KEY, b"new", {}, now=T0 + 40 * DAY)
    deleted = prune(settings, KEY, now=T0 + 45 * DAY, keep_last=1)
    assert deleted == [mid.id]
    assert {v.id for v in list_versions(settings, KEY)} == {old.id, new.id}


def test_prune_never_empties_a_key(settings):
    only = snapshot(settings, KEY, b"a", {}, now=T0)
    assert prune(settings, KEY, now=T0 + 999 * DAY, keep_last=0) == []
    vs = make_many(settings, 3, start=T0 + 1000)
    prune(settings, KEY, now=T0 + 9999 * DAY, keep_last=0, keep_days=0)
    left = {v.id for v in list_versions(settings, KEY)}
    assert left == {only.id}
    assert vs  # newer ones pruned, initial survives


def test_prune_ignores_delete_failure(settings, monkeypatch):
    vs = make_many(settings, 5)

    def boom(self, *a, **k):
        raise OSError("locked")

    monkeypatch.setattr(Path, "unlink", boom)
    assert prune(settings, KEY, now=T0 + 100 * DAY, keep_last=1) == []
    monkeypatch.undo()
    assert len(list_versions(settings, KEY)) == len(vs)


# ---- keys ----


def test_key_user_and_plugin(settings):
    p = str(settings.claude_home / "agents" / "reviewer.md")
    assert agent_key(res(p), settings) == "user--reviewer"
    assert agent_key(res("/x/p/agents/helper.md", "plugin", "my plugin"), settings) == "plugin-my_plugin--helper"


def test_key_does_not_change_when_name_changes(settings):
    p = str(settings.claude_home / "agents" / "reviewer.md")
    assert agent_key(res(p, name="a"), settings) == agent_key(res(p, name="renamed"), settings)


def test_key_project_differs_by_dir(settings, tmp_path):
    other = tmp_path / "other"
    other.mkdir()
    s2 = dataclasses.replace(settings, project_dir=other)
    p1 = str(settings.project_dir / ".claude" / "agents" / "rev.md")
    p2 = str(other / ".claude" / "agents" / "rev.md")
    k1, k2 = agent_key(res(p1, "project"), settings), agent_key(res(p2, "project"), s2)
    assert re.fullmatch(r"project-[0-9a-f]{8}--rev", k1)
    assert k1 != k2
    assert k1 == agent_key(res(p1, "project"), settings)


@pytest.mark.parametrize(
    "fname", ["my agent.md", "..md", "...md", "ñandú.md", "a..b.md", "a:b*c.md", "x\x00y.md", "sub\\dir\\f g.md", ".md"]
)
def test_key_sanitising(settings, fname):
    k = agent_key(res("/some/dir/" + fname), settings)
    assert re.fullmatch(r"[A-Za-z0-9._-]+", k)
    assert k not in (".", "..")
    assert "/" not in k and "\\" not in k
    assert vmod._valid_key(k)


def test_key_sanitising_values(settings):
    assert agent_key(res("/d/clean_name-1.md"), settings) == "user--clean_name-1"
    h = hashlib.sha1("ñandú".encode()).hexdigest()[:6]
    assert agent_key(res("C:\\d\\ñandú.md"), settings) == f"user--_and_-{h}"


# ---- containment ----

BAD = ["../x", "..\\x", "a/b", "a\\b", "/etc/passwd", "C:\\Windows", "x\x00y", "..", ".", "", "a b", "ñ"]


@pytest.mark.parametrize("bad", BAD)
def test_bad_keys_never_touch_fs(settings, bad):
    with pytest.raises(PathNotAllowed):
        snapshot(settings, bad, b"x", {}, now=T0)
    with pytest.raises(NotFound):
        get_version(settings, bad, "20200101-000000-deadbeef")
    with pytest.raises(NotFound):
        label_version(settings, bad, "20200101-000000-deadbeef", "a")
    with pytest.raises(NotFound):
        list_versions(settings, bad)
    assert has_versions(settings, bad) is False
    assert folder_size(settings, bad) == 0
    assert prune(settings, bad, now=T0) == []
    assert not vdir(settings).exists() or all(p.is_dir() for p in vdir(settings).iterdir())
    assert sorted(p.name for p in settings.data_dir.iterdir()) in ([], ["versions"])


@pytest.mark.parametrize(
    "bad",
    [
        "../x",
        "..\\x",
        "a/b",
        "/abs/path",
        "C:\\x",
        "20200101-000000-deadbeef\x00",
        "20200101-000000-DEADBEEF",
        "20200101-000000-deadbeef/../..",
        "20200101-000000-deadbeef.md",
        "",
        "20200101-000000-1-2-deadbeef",
    ],
)
def test_bad_vids_are_not_found(settings, bad):
    snapshot(settings, KEY, b"x", {}, now=T0)
    with pytest.raises(NotFound):
        get_version(settings, KEY, bad)
    with pytest.raises(NotFound):
        label_version(settings, KEY, bad, "a")


def test_key_dir_symlink_escape_blocked(settings, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    (vdir(settings)).mkdir()
    try:
        os.symlink(outside, vdir(settings) / KEY, target_is_directory=True)
    except (OSError, NotImplementedError):
        pytest.skip("symlinks not available")
    with pytest.raises(PathNotAllowed):
        snapshot(settings, KEY, b"x", {}, now=T0)
    assert list(outside.iterdir()) == []


def test_layout_under_data_dir(settings):
    v = snapshot(settings, KEY, b"x", {}, now=T0)
    assert (settings.data_dir / "versions" / KEY / f"{v.id}.md").is_file()
    assert (settings.data_dir / "versions" / KEY / f"{v.id}.json").is_file()


# ---- fix round 1: tie ordering and key aliasing ----


def test_same_second_ordering_is_numeric_and_chained(settings):
    made = [snapshot(settings, "same", b"c", {}, now=T0) for _ in range(30)]
    assert len({v.id for v in made}) == 30
    assert made[0].parent is None
    for prev, cur in itertools.pairwise(made):
        assert cur.parent == prev.id
    listed = list_versions(settings, "same")
    assert listed[0].id == made[-1].id
    assert [v.id for v in listed] == [v.id for v in reversed(made)]


def test_prune_same_second_keeps_true_initial(settings):
    made = [snapshot(settings, "same", b"c", {}, now=T0) for _ in range(30)]
    deleted = prune(settings, "same", now=T0 + 100 * DAY, keep_last=3)
    left = {v.id for v in list_versions(settings, "same")}
    assert left == {made[0].id, *(v.id for v in made[-3:])}
    assert set(deleted) == {v.id for v in made} - left


def test_counter_ordering_two_vs_ten(settings):
    d = vdir(settings) / "k"
    d.mkdir(parents=True)
    h = hashlib.sha256(b"x").hexdigest()
    for n in ("", "-2", "-10", "-1"):
        vid = f"20231114-221320{n}-deadbeef"
        (d / f"{vid}.md").write_bytes(b"x")
        meta = {"id": vid, "at": T0, "hash": h, "parent": None, "source": "studio", "note": "", "size": 1}
        (d / f"{vid}.json").write_text(json.dumps(meta), encoding="utf-8")
    ids = [v.id for v in list_versions(settings, "k")]
    assert [i.split("-")[2] if i.count("-") == 3 else "0" for i in ids] == ["10", "2", "1", "0"]


def test_trailing_dots_and_spaces_do_not_alias(settings):
    keys = {agent_key(res("/d/" + f), settings) for f in ("x.md", "x..md", "x .md", "x...md", "x  .md")}
    assert len(keys) == 5
    assert agent_key(res("/d/x.md"), settings) == "user--x"
    for k in keys:
        assert not k.endswith((".", " "))


@pytest.mark.parametrize("stem", ["CON", "con", "NUL", "COM1", "lpt9", "aux.tmp", "PRN"])
def test_reserved_names_get_usable_keys(settings, stem):
    k = agent_key(res(f"/d/{stem}.md"), settings)
    assert k != f"user--{stem}" and re.fullmatch(r"user--.+-[0-9a-f]{6}", k)
    snapshot(settings, k, b"x", {}, now=T0)
    assert has_versions(settings, k)


def test_unchanged_stems_have_no_suffix(settings):
    assert agent_key(res("/d/code-reviewer_2.v1.md"), settings) == "user--code-reviewer_2.v1"
    assert agent_key(res("/d/clean_name-1.md"), settings) == "user--clean_name-1"


# ---- fix round 2: any change to the stem adds a suffix ----


@pytest.mark.parametrize(
    ("a", "b"),
    [("a b", "a_b"), ("a b", "a:b"), ("é", "e"), ("日本", "中文"), ("a b", "a  b"), ("x", "x.")],
)
def test_distinct_stems_never_share_a_key(settings, a, b):
    assert agent_key(res(f"/d/{a}.md"), settings) != agent_key(res(f"/d/{b}.md"), settings)


def test_replaced_chars_get_suffix_from_original_stem(settings):
    k = agent_key(res("/d/a b.md"), settings)
    assert re.fullmatch(r"user--a_b-[0-9a-f]{6}", k)
    assert k.endswith(hashlib.sha1(b"a b").hexdigest()[:6])
    assert agent_key(res("/d/a_b.md"), settings) == "user--a_b"


@pytest.mark.parametrize("stem", ["code-reviewer", "A_b.c-1", "v1.2.3", "x"])
def test_clean_stems_unchanged(settings, stem):
    assert agent_key(res(f"/d/{stem}.md"), settings) == f"user--{stem}"
