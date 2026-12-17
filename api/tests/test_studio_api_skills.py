"""GET /api/studio/skills (task K1) and the end-to-end skill risk (K3) through PUT /agents/{id}."""

from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agent_dex.main import create_app

from .conftest import AUTH, HOST, TOKEN

URL = "/api/studio/skills"
SPANISH_SOURCE = "Por ahora solo se pueden buscar skills instaladas."


def make_skill(root: Path, name: str, description: str = "d", extra_fm: str = "") -> Path:
    folder = root / "skills" / name
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "SKILL.md").write_text(
        f"---\nname: {name}\ndescription: {description}\n{extra_fm}---\nBody secret text.\n", encoding="utf-8"
    )
    return folder


def user_root(settings) -> Path:
    return settings.claude_home


def project_root(settings) -> Path:
    return settings.project_dir / ".claude"


def client(settings) -> TestClient:
    return TestClient(create_app(settings, TOKEN, static_dir=None), headers=AUTH)


def listing(c, **params) -> list[dict]:
    r = c.get(URL, params=params)
    assert r.status_code == 200, r.text
    return r.json()


def by_name(items: list[dict], name: str, scope: str | None = None) -> dict:
    return next(i for i in items if i["name"] == name and (scope is None or i["scope"] == scope))


# ------------------------------------------------------------------ listing


def test_lists_demo_skill_without_attention(settings, tmp_path):
    c = client(settings)
    items = listing(c)
    demo = by_name(items, "demo-skill")
    assert demo == {
        "name": "demo-skill",
        "description": "A demo",
        "scope": "user",
        "plugin": None,
        "installed": True,
        "needs_attention": False,
        "attention": [],
        "files": ["SKILL.md"],
    }


def test_python_file_means_scripts(settings):
    make_skill(user_root(settings), "risky").joinpath("run.py").write_text("print(1)", encoding="utf-8")
    item = by_name(listing(client(settings)), "risky")
    assert item["needs_attention"] is True
    assert item["attention"] == ["scripts"]


def test_uppercase_suffix_means_scripts(settings):
    make_skill(user_root(settings), "shouty").joinpath("RUN.PY").write_text("x", encoding="utf-8")
    assert by_name(listing(client(settings)), "shouty")["attention"] == ["scripts"]


def test_hooks_key_in_frontmatter(settings):
    make_skill(user_root(settings), "hooked", extra_fm="hooks:\n  PreToolUse: []\n")
    item = by_name(listing(client(settings)), "hooked")
    assert item["attention"] == ["hooks"] and item["needs_attention"] is True


def test_hooks_folder(settings):
    (make_skill(user_root(settings), "hookdir") / "hooks").mkdir()
    assert by_name(listing(client(settings)), "hookdir")["attention"] == ["hooks"]


def test_scripts_and_hooks_together(settings):
    folder = make_skill(user_root(settings), "both", extra_fm="hooks: {}\n")
    (folder / "x.sh").write_text("echo", encoding="utf-8")
    assert by_name(listing(client(settings)), "both")["attention"] == ["scripts", "hooks"]


def test_walk_is_bounded_in_depth(settings):
    # Bound: directories up to depth 4 below the skill folder are examined (depth 0 = the folder).
    shallow = make_skill(user_root(settings), "shallow") / "a" / "b" / "c"
    shallow.mkdir(parents=True)
    (shallow / "run.py").write_text("x", encoding="utf-8")  # depth 3: found
    deep = make_skill(user_root(settings), "deep") / "a" / "b" / "c" / "d" / "e" / "f"
    deep.mkdir(parents=True)
    (deep / "run.py").write_text("x", encoding="utf-8")  # depth 6: not examined
    items = listing(client(settings))
    assert by_name(items, "shallow")["attention"] == ["scripts"]
    assert by_name(items, "deep")["attention"] == ["incomplete"]  # a bound was hit: never clean
    exact = make_skill(user_root(settings), "exactdepth") / "a" / "b" / "c" / "d"
    exact.mkdir(parents=True)
    (exact / "notes.txt").write_text("x", encoding="utf-8")  # depth 4: still inspected
    assert by_name(listing(client(settings)), "exactdepth")["attention"] == []


def _make_dir_link(link: Path, target: Path) -> bool:
    try:
        os.symlink(target, link, target_is_directory=True)
        return True
    except (OSError, NotImplementedError):
        pass
    if sys.platform == "win32":
        res = subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], check=False, capture_output=True)
        return res.returncode == 0 and link.exists()
    return False


def test_links_are_not_followed(settings, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "evil.py").write_text("x", encoding="utf-8")
    folder = make_skill(user_root(settings), "linked")
    if not _make_dir_link(folder / "ext", outside):
        pytest.skip("this OS refuses to create a directory link")
    item = by_name(listing(client(settings)), "linked")
    assert item["attention"] == ["links"]
    assert not any("evil" in f or f.startswith("ext") for f in item["files"])


def test_shebang_file_without_extension(settings):
    folder = make_skill(user_root(settings), "shebang")
    (folder / "runme").write_bytes(b"#!/bin/sh\necho hi\n")
    (folder / "notes").write_bytes(b"just text\n")
    make_skill(user_root(settings), "plain").joinpath("notes").write_bytes(b"just text\n")
    items = listing(client(settings))
    assert by_name(items, "shebang")["attention"] == ["scripts"]
    assert by_name(items, "plain")["attention"] == []


def test_huge_folder_is_fast_and_incomplete(settings):
    folder = make_skill(user_root(settings), "huge")
    for i in range(2500):
        (folder / f"f{i}.txt").touch()
    c = client(settings)
    start = time.monotonic()
    item = by_name(listing(c), "huge")
    assert time.monotonic() - start < 5
    assert item["attention"] == ["incomplete"] and item["needs_attention"] is True
    assert len(item["files"]) <= 50


# ------------------------------------------------------------------ filtering


def test_query_by_name_and_description_case_insensitive(settings):
    make_skill(user_root(settings), "Pdf-Tools", "Handles documents")
    make_skill(user_root(settings), "other", "Works with PDF files too")
    c = client(settings)
    names = {i["name"] for i in listing(c, q="pdf")}
    assert names == {"Pdf-Tools", "other"}
    assert {i["name"] for i in listing(c, q="DOCUMENTS")} == {"Pdf-Tools"}


def test_query_unicode_and_no_match(settings):
    make_skill(user_root(settings), "cocina", "Recetas de ñandú y café")
    c = client(settings)
    assert [i["name"] for i in listing(c, q="ÑANDÚ")] == ["cocina"]
    assert listing(c, q="zzz-nothing") == []


def test_query_too_long_is_422(settings):
    r = client(settings).get(URL, params={"q": "x" * 101})
    assert r.status_code == 422
    assert client(settings).get(URL, params={"q": "x" * 100}).status_code == 200


def test_other_source_is_422_with_spanish_message(settings):
    r = client(settings).get(URL, params={"source": "catalog"})
    assert r.status_code == 422
    assert r.json()["message"] == SPANISH_SOURCE
    assert client(settings).get(URL, params={"source": "installed"}).status_code == 200


def test_sorted_by_name_then_scope_and_same_name_in_two_scopes(settings):
    make_skill(user_root(settings), "twin", "user copy")
    make_skill(project_root(settings), "twin", "project copy")
    make_skill(user_root(settings), "aaa-first")
    items = listing(client(settings))
    names = [(i["name"], i["scope"]) for i in items]
    assert names == sorted(names, key=lambda p: (p[0].lower(), p[1]))
    twins = [i for i in items if i["name"] == "twin"]
    assert {t["scope"] for t in twins} == {"user", "project"}


def test_each_listed_skill_reports_its_own_attention(settings):
    make_skill(user_root(settings), "twin")
    make_skill(project_root(settings), "twin").joinpath("a.py").write_text("x", encoding="utf-8")
    items = listing(client(settings))
    assert by_name(items, "twin", "user")["attention"] == []
    assert by_name(items, "twin", "project")["attention"] == ["scripts"]


def test_files_capped_and_sanitised(settings):
    folder = make_skill(user_root(settings), "many")
    for i in range(60):
        (folder / f"file{i:02d}.txt").touch()
    (folder / "sub").mkdir()
    (folder / "sub" / "inner.txt").touch()
    if sys.platform != "win32":
        (folder / "bad\x07name.txt").touch()
    item = by_name(listing(client(settings)), "many")
    assert len(item["files"]) == 50
    for name in item["files"]:
        assert "\\" not in name and not name.startswith("/") and ":" not in name
        assert all(ord(ch) >= 32 for ch in name)
    small = make_skill(user_root(settings), "small")
    (small / "sub").mkdir()
    (small / "sub" / "inner.txt").touch()
    assert by_name(listing(client(settings)), "small")["files"] == ["SKILL.md", "sub/inner.txt"]


def test_description_truncated(settings):
    make_skill(user_root(settings), "wordy", "y" * 600)
    desc = by_name(listing(client(settings)), "wordy")["description"]
    assert len(desc) == 500 and desc.endswith("…")


def test_no_absolute_path_or_body_in_response(settings, tmp_path):
    make_skill(user_root(settings), "hooked", extra_fm="hooks: {}\n").joinpath("a.py").write_text("x", encoding="utf-8")
    r = client(settings).get(URL)
    assert str(tmp_path) not in r.text
    assert str(tmp_path).replace("\\", "/") not in r.text
    assert "Body secret text" not in r.text


def test_requires_token_and_is_read_only(settings):
    app = create_app(settings, TOKEN, static_dir=None)
    anon = TestClient(app, headers=HOST)
    assert anon.get(URL).status_code == 401
    c = TestClient(app, headers=AUTH)
    assert c.post(URL, json={}).status_code == 405
    assert c.put(URL, json={}).status_code == 405
    assert c.delete(URL).status_code == 405


# ------------------------------------------------------------------ end to end risk (K3)


def agent_id(c: TestClient, name: str) -> str:
    for it in c.get("/api/dex").json()["resources"]:
        if it["name"] == name and it["kind"] == "agent":
            return it["id"]
    raise AssertionError(name)


def rfile(settings) -> Path:
    return settings.claude_home / "agents" / "reviewer.md"


def save(c, settings, rid, skills, **extra):
    h = c.get(f"/api/studio/agents/{rid}").json()["hash"]
    body = rfile(settings).read_bytes().decode("utf-8").split("---", 2)[2].lstrip("\r\n")
    fm = {"name": "reviewer", "description": "Reviews code", "model": "haiku", "color": None,
          "tools": ["Read", "Grep"], "skills": skills}
    return c.put(f"/api/studio/agents/{rid}", json={"base_hash": h, "frontmatter": fm, "body": body, **extra})


def test_e2e_script_skill_needs_confirmation(settings):
    make_skill(user_root(settings), "risky").joinpath("run.py").write_text("x", encoding="utf-8")
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    r = save(c, settings, rid, ["risky"])
    assert r.status_code == 428
    assert "skill:risky" in str(r.json()["details"])
    assert rfile(settings).read_bytes() == before
    ok = save(c, settings, rid, ["risky"], confirmed_risks=["skill:risky"])
    assert ok.status_code == 200
    assert "risky" in rfile(settings).read_text(encoding="utf-8")


def test_e2e_clean_skill_needs_no_confirmation(settings):
    make_skill(user_root(settings), "clean")
    c = client(settings)
    r = save(c, settings, agent_id(c, "reviewer"), ["clean"])
    assert r.status_code == 200
    assert "clean" in rfile(settings).read_text(encoding="utf-8")


def test_e2e_removing_skill_needs_no_confirmation(settings):
    make_skill(user_root(settings), "risky").joinpath("run.py").write_text("x", encoding="utf-8")
    c = client(settings)
    rid = agent_id(c, "reviewer")
    assert save(c, settings, rid, ["risky"], confirmed_risks=["skill:risky"]).status_code == 200
    rid = agent_id(c, "reviewer")
    assert save(c, settings, rid, []).status_code == 200


def test_e2e_union_across_scopes(settings):
    make_skill(user_root(settings), "twin")  # clean copy
    make_skill(project_root(settings), "twin").joinpath("run.py").write_text("x", encoding="utf-8")
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = save(c, settings, rid, ["twin"])
    assert r.status_code == 428
    assert "skill:twin" in str(r.json()["details"])
    state = c.app.state.dex
    assert state.skill_attention("TWIN") == ["scripts"]


# ------------------------------------------------------------------ fix round 1


def test_exactly_2000_entries_is_clean(settings):
    folder = make_skill(user_root(settings), "limit")  # SKILL.md + 1999 files = 2000 entries
    for i in range(1999):
        (folder / f"f{i}.txt").touch()
    assert by_name(listing(client(settings)), "limit")["attention"] == []


def test_script_beyond_entry_bound_is_not_hidden(settings):
    folder = make_skill(user_root(settings), "sneaky")
    for i in range(2100):
        (folder / f"f{i}.txt").touch()
    (folder / "zz").mkdir()
    (folder / "zz" / "run.sh").write_text("x", encoding="utf-8")
    assert by_name(listing(client(settings)), "sneaky")["attention"] == ["incomplete"]


@pytest.mark.parametrize(
    "fname",
    ["a.rb", "a.PL", "a.php", "a.lua", "a.vbs", "a.wsf", "a.jar", "a.exe", "a.dll", "a.so", "a.dylib",
     "a.msi", "a.bin", "a.com", "a.scr", "a.zsh", "a.fish", "a.pyw", "a.psm1", "a.psd1", "a.ps1xml",
     "a.app", "a.apk", "a.vb", "a.applescript", "a.awk", "a.tcl", "a.groovy", "a.kts"],
)
def test_more_executable_suffixes(settings, fname):
    make_skill(user_root(settings), "suf").joinpath(fname).write_bytes(b"x")
    assert by_name(listing(client(settings)), "suf")["attention"] == ["scripts"]


@pytest.mark.parametrize(
    "magic",
    [b"\x7fELF\x02", b"MZ\x90\x00", b"\xfe\xed\xfa\xce", b"\xfe\xed\xfa\xcf", b"\xce\xfa\xed\xfe",
     b"\xcf\xfa\xed\xfe", b"\xca\xfe\xba\xbe"],
)
def test_magic_bytes_without_extension(settings, magic):
    make_skill(user_root(settings), "bin").joinpath("tool").write_bytes(magic + b"\x00" * 20)
    assert by_name(listing(client(settings)), "bin")["attention"] == ["scripts"]


def test_unparseable_skill_md_with_hooks_is_not_clean(settings):
    folder = user_root(settings) / "skills" / "broken"
    folder.mkdir(parents=True)
    (folder / "SKILL.md").write_text("---\nname: [unclosed\nhooks:\n  x: 1\n---\nbody", encoding="utf-8")
    att = by_name(listing(client(settings)), "broken")["attention"]
    assert "incomplete" in att and "hooks" in att


def test_oversized_skill_md_is_incomplete_and_raw_hooks_found(settings):
    folder = user_root(settings) / "skills" / "big"
    folder.mkdir(parents=True)
    (folder / "SKILL.md").write_text(
        "---\nname: big\ndescription: d\nhooks:\n  a: 1\n---\n" + "x" * (300 * 1024), encoding="utf-8"
    )
    att = by_name(listing(client(settings)), "big")["attention"]
    assert att == ["hooks", "incomplete"]


@pytest.mark.parametrize("key", ["Hooks", "HOOKS"])
def test_hooks_key_case_insensitive(settings, key):
    make_skill(user_root(settings), "ci", extra_fm=f"{key}: {{}}\n")
    assert "hooks" in by_name(listing(client(settings)), "ci")["attention"]


def test_nested_hooks_key_one_level_down(settings):
    make_skill(user_root(settings), "nest", extra_fm="metadata:\n  hooks:\n    a: 1\n")
    assert "hooks" in by_name(listing(client(settings)), "nest")["attention"]


@pytest.mark.parametrize("dirname", ["HOOKS", "Hooks", ".hooks"])
def test_hooks_folder_case_insensitive(settings, dirname):
    (make_skill(user_root(settings), "hd") / dirname).mkdir()
    assert by_name(listing(client(settings)), "hd")["attention"] == ["hooks"]


@pytest.mark.parametrize(
    "fm", ["allowed-tools: Bash\n", "allowed_tools:\n  - Bash\n", "allowedTools: [Bash]\n", "Allowed-Tools: Read\n"]
)
def test_allowed_tools_key(settings, fm):
    make_skill(user_root(settings), "pre", extra_fm=fm)
    assert by_name(listing(client(settings)), "pre")["attention"] == ["tools"]


def test_empty_allowed_tools_is_clean(settings):
    make_skill(user_root(settings), "pre", extra_fm="allowed-tools: []\n")
    assert by_name(listing(client(settings)), "pre")["attention"] == []


def test_link_inside_folder_adds_links_token(settings, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    folder = make_skill(user_root(settings), "lnk")
    if not _make_dir_link(folder / "ext", outside):
        pytest.skip("this OS refuses to create a directory link")
    assert by_name(listing(client(settings)), "lnk")["attention"] == ["links"]


def test_file_names_drop_format_characters_and_truncate(settings):
    folder = make_skill(user_root(settings), "names")
    (folder / ("d" * 55)).mkdir()
    (folder / ("d" * 55) / ("f" * 70)).touch()  # 126 chars relative (kept short for Windows MAX_PATH)
    bad = [chr(0x202E), chr(0x200B), chr(0xFEFF)]
    for i, ch in enumerate(bad):
        (folder / f"x{i}{ch}name.txt").touch()
    files = by_name(listing(client(settings)), "names")["files"]
    assert not any(ch in name for name in files for ch in bad)
    assert any(n.startswith("x") is False for n in files)
    assert all(len(n) <= 120 for n in files)
    assert any(n.startswith("ddd") and len(n) == 120 for n in files)


def test_attention_stable_order(settings):
    folder = make_skill(user_root(settings), "ord", extra_fm="allowed-tools: Bash\nhooks: {}\n")
    (folder / "a.py").touch()
    (folder / "a" / "b" / "c" / "d" / "e").mkdir(parents=True)
    assert by_name(listing(client(settings)), "ord")["attention"] == ["scripts", "hooks", "tools", "incomplete"]


def test_just_installed_skill_is_seen_despite_cache(settings):
    c = client(settings)
    listing(c)  # warms the 2 s resource cache
    make_skill(user_root(settings), "fresh").joinpath("run.py").write_text("x", encoding="utf-8")
    state = c.app.state.dex
    assert state.skill_flags("fresh") is True
    assert state.skill_attention("fresh") == ["scripts"]


def test_e2e_just_installed_skill_triggers_428(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    listing(c)
    make_skill(user_root(settings), "fresh2").joinpath("run.py").write_text("x", encoding="utf-8")
    r = save(c, settings, rid, ["fresh2"])
    assert r.status_code == 428
    assert "skill:fresh2" in str(r.json()["details"])


def test_unknown_skill_rescans_at_most_once(settings, monkeypatch):
    import agent_dex.main as m

    c = client(settings)
    state = c.app.state.dex
    state.resources()
    scans: list[int] = []
    orig = m.discover
    monkeypatch.setattr(m, "discover", lambda *a, **k: (scans.append(1), orig(*a, **k))[1])
    assert state.skill_attention("nope") == []
    assert len(scans) == 1  # warm cache dropped, exactly one rescan


@pytest.mark.parametrize("kind", ["scripts", "hooks", "incomplete", "tools"])
def test_e2e_each_token_kind_needs_confirmation(settings, kind):
    folder = make_skill(user_root(settings), "tk", extra_fm="allowed-tools: Bash\n" if kind == "tools" else "")
    if kind == "scripts":
        (folder / "a.py").touch()
    elif kind == "hooks":
        (folder / "hooks").mkdir()
    elif kind == "incomplete":
        (folder / "a" / "b" / "c" / "d" / "e").mkdir(parents=True)
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = save(c, settings, rid, ["tk"])
    assert r.status_code == 428
    assert save(c, settings, rid, ["tk"], confirmed_risks=["skill:tk"]).status_code == 200


def test_e2e_links_needs_confirmation(settings, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    folder = make_skill(user_root(settings), "tk")
    if not _make_dir_link(folder / "ext", outside):
        pytest.skip("this OS refuses to create a directory link")
    c = client(settings)
    assert save(c, settings, agent_id(c, "reviewer"), ["tk"]).status_code == 428
