"""PUT /api/studio/agents/{id} (task A4): the only Studio route that writes an agent file."""

from __future__ import annotations

import os
import stat
import threading
import time
from pathlib import Path

from fastapi.testclient import TestClient

from agent_dex.main import create_app

from .conftest import AUTH, HOST, TOKEN
from .editor_helpers import CRLF_BOM, add_plugin_agent, make_editor, sha, temp_leftovers, user_agent

REVIEWER = {
    "name": "reviewer",
    "description": "Reviews code",
    "model": "haiku",
    "color": None,
    "tools": ["Read", "Grep"],
    "skills": [],
}
HEX = "a" * 64


def client(settings) -> TestClient:
    return TestClient(create_app(settings, TOKEN, static_dir=None), headers=AUTH)


def agent_id(c: TestClient, name: str) -> str:
    for it in c.get("/api/dex").json()["resources"]:
        if it["name"] == name and it["kind"] == "agent":
            return it["id"]
    raise AssertionError(name)


def rfile(settings) -> Path:
    return settings.claude_home / "agents" / "reviewer.md"


def full_draft(settings, **fm) -> dict:
    text = rfile(settings).read_bytes().decode("utf-8")
    return {"frontmatter": {**REVIEWER, **fm}, "body": text.split("---", 2)[2].lstrip("\r\n")}


def current_hash(c, rid) -> str:
    return c.get(f"/api/studio/agents/{rid}").json()["hash"]


def put(c, rid, base_hash, draft=None, **extra):
    return c.put(f"/api/studio/agents/{rid}", json={"base_hash": base_hash, **(draft or {}), **extra})


# ---------------------------------------------------------------- success


def test_save_ok(settings, tmp_path):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    before = rfile(settings).read_bytes()
    r = put(c, rid, h, full_draft(settings, description="Otra descripción"), note="cambio")
    assert r.status_code == 200
    out = r.json()
    assert set(out) == {"hash", "version_id", "agent_id"}
    assert out["agent_id"] == rid
    after = rfile(settings).read_bytes()
    assert out["hash"] == sha(after)
    assert after == before.replace(b"Reviews code", "Otra descripción".encode())
    versions = make_editor(settings).list_versions(rid)
    assert versions[0].id == out["version_id"]
    assert versions[0].source == "studio" and versions[0].note == "cambio"
    assert str(tmp_path) not in r.text
    assert temp_leftovers(rfile(settings).parent) == []


def test_save_keeps_crlf_bom_bytes(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    c = client(settings)
    rid = agent_id(c, "crlf")
    r = put(c, rid, current_hash(c, rid), {"frontmatter": {"model": "opus"}})
    assert r.status_code == 200
    data = (settings.claude_home / "agents" / "crlf.md").read_bytes()
    assert data == CRLF_BOM.replace(b"model: haiku", b"model: opus")
    assert r.json()["hash"] == sha(data)


def test_save_cache_invalidated(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    c.get("/api/dex")  # warm the cache
    r = put(c, rid, current_hash(c, rid), full_draft(settings, description="Descripción nueva"))
    assert r.status_code == 200
    items = [i for i in c.get("/api/dex").json()["resources"] if i["id"] == rid]
    assert "Descripción nueva" in items[0]["description"]


def test_empty_edit_is_noop(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    before = rfile(settings).read_bytes()
    ed = make_editor(settings)
    r = put(c, rid, h, full_draft(settings))
    assert r.status_code == 200
    assert r.json()["hash"] == h == sha(before)
    assert rfile(settings).read_bytes() == before
    versions = ed.list_versions(rid)
    assert all(v.source != "studio" for v in versions)
    assert r.json()["version_id"] == versions[0].id
    n = len(versions)
    assert put(c, rid, h, {}).status_code == 200
    assert len(ed.list_versions(rid)) == n


# ---------------------------------------------------------------- conflict


def test_conflict_with_current_file(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    external = rfile(settings).read_bytes().replace(b"Reviews code", b"Edited elsewhere")
    rfile(settings).write_bytes(external)
    r = put(c, rid, h, full_draft(settings, description="Mine"))
    assert r.status_code == 409
    body = r.json()
    assert body["code"] == "conflict"
    assert body["details"]["current_hash"] == sha(external)
    assert body["details"]["current_file"].encode("utf-8") == external
    assert rfile(settings).read_bytes() == external


def test_conflict_when_file_unparseable_omits_current_file(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    broken = b"---\nname: reviewer\ndescription: [unclosed\n---\nBody\n"
    rfile(settings).write_bytes(broken)
    r = put(c, rid, h, {"body": "x\n"})
    assert r.status_code == 409
    assert "current_file" not in r.json()["details"]
    assert r.json()["details"]["current_hash"] == sha(broken)
    assert rfile(settings).read_bytes() == broken


# ---------------------------------------------------------------- risks


def test_confirmation_required_even_if_client_forgets(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    before = rfile(settings).read_bytes()
    draft = full_draft(settings, tools=["Read", "Grep", "Bash"])
    r = put(c, rid, h, draft)
    assert r.status_code == 428
    body = r.json()
    assert body["code"] == "confirmation_required"
    assert [x["id"] for x in body["details"]["risks"]] == ["tool:Bash"]
    assert rfile(settings).read_bytes() == before
    ok = put(c, rid, h, draft, confirmed_risks=["tool:Bash"])
    assert ok.status_code == 200
    assert b"Bash" in rfile(settings).read_bytes()


def test_typed_name_passed_through(settings, monkeypatch):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    seen = {}
    from agent_dex.agent_editor import AgentEditor

    real = AgentEditor.apply

    def spy(self, agent_id, plan, base_hash, confirmed, source, note="", ref=None, typed_name=None):
        seen.update(source=source, typed_name=typed_name, confirmed=confirmed, note=note)
        return real(self, agent_id, plan, base_hash, confirmed, source, note, ref, typed_name)

    monkeypatch.setattr(AgentEditor, "apply", spy)
    r = put(c, rid, current_hash(c, rid), full_draft(settings, model="opus"), typed_name="reviewer", note="n")
    assert r.status_code == 200
    assert seen == {"source": "studio", "typed_name": "reviewer", "confirmed": [], "note": "n"}


# ---------------------------------------------------------------- validation errors


def test_invalid_empty_description_lists_errors(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    r = put(c, rid, current_hash(c, rid), full_draft(settings, description=""))
    assert r.status_code == 422
    body = r.json()
    assert body["code"] == "invalid"
    assert any("descripción" in e for e in body["details"]["errors"])
    assert rfile(settings).read_bytes() == before


def test_invalid_secret_in_body_not_echoed(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    secret = "sk-ant-api03-" + "A1b2C3d4" * 6
    r = put(c, rid, current_hash(c, rid), {"body": f"Use this key {secret}\n"})
    assert r.status_code == 422
    assert secret not in r.text
    assert rfile(settings).read_bytes() == before


def test_body_over_1mb_413(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    r = put(c, rid, current_hash(c, rid), {"body": "a" * (1024 * 1024 + 10)})
    assert r.status_code == 413 and r.json()["code"] == "too_large"
    assert rfile(settings).read_bytes() == before


def test_file_too_large_for_editor(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    r = put(c, rid, current_hash(c, rid), {"body": "a" * (300 * 1024)})
    assert r.status_code in (413, 422)
    assert rfile(settings).read_bytes() == before


def test_unknown_keys_rejected(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    before = rfile(settings).read_bytes()
    for extra in (
        {"source": "gym"},
        {"rendered_file": "---\nname: x\n---\n"},
        {"nope": 1},
        {"ref": "abc"},
    ):
        r = put(c, rid, h, {"body": "x\n"}, **extra)
        assert r.status_code == 422 and r.json()["code"] == "invalid", extra
    r = put(c, rid, h, {"frontmatter": {"hooks": "x"}})
    assert r.status_code == 422
    assert rfile(settings).read_bytes() == before


def test_note_too_long_422(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    r = put(c, rid, current_hash(c, rid), {"body": "x\n"}, note="n" * 201)
    assert r.status_code == 422
    assert rfile(settings).read_bytes() == before
    assert put(c, rid, current_hash(c, rid), {"body": "x\n"}, note="n" * 200).status_code == 200


def test_bad_base_hash_422(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    for bad in ("abc", "g" * 64, "a" * 63, "a" * 65, ""):
        assert put(c, rid, bad, {"body": "x\n"}).status_code == 422
    assert c.put(f"/api/studio/agents/{rid}", json={"body": "x\n"}).status_code == 422
    assert rfile(settings).read_bytes() == before


# ---------------------------------------------------------------- access errors


def test_plugin_agent_403(settings):
    path = add_plugin_agent(settings)
    before = path.read_bytes()
    c = client(settings)
    r = put(c, agent_id(c, "helper"), HEX, {"body": "x\n"})
    assert r.status_code == 403 and r.json()["code"] == "read_only"
    assert path.read_bytes() == before


def test_read_only_file_on_disk_403(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    path = rfile(settings)
    before = path.read_bytes()
    os.chmod(path, stat.S_IREAD)
    try:
        r = put(c, rid, h, full_draft(settings, description="Nope"))
        assert r.status_code == 403 and r.json()["code"] == "read_only"
    finally:
        os.chmod(path, stat.S_IREAD | stat.S_IWRITE)
    assert path.read_bytes() == before


def test_unknown_agent_404(settings):
    c = client(settings)
    r = put(c, "nope", HEX, {"body": "x\n"})
    assert r.status_code == 404 and r.json()["code"] == "not_found"


def test_locked_423_file_untouched(settings, monkeypatch):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    path = rfile(settings)
    before = path.read_bytes()
    real_replace = os.replace
    target = os.path.normcase(str(path.resolve()))

    def fake_replace(src, dst):
        if os.path.normcase(str(Path(dst).resolve())) == target:
            raise PermissionError(13, "in use")
        return real_replace(src, dst)

    monkeypatch.setattr(os, "replace", fake_replace)
    monkeypatch.setattr(time, "sleep", lambda s: None)
    r = put(c, rid, h, full_draft(settings, description="Locked"))
    assert r.status_code == 423 and r.json()["code"] == "locked"
    assert path.read_bytes() == before
    assert temp_leftovers(path.parent) == []


# ---------------------------------------------------------------- concurrency, paths, auth


def test_two_concurrent_puts_one_wins(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    results: list[int] = []
    barrier = threading.Barrier(2)

    def go(desc: str) -> None:
        barrier.wait()
        results.append(put(c, rid, h, full_draft(settings, description=desc)).status_code)

    threads = [threading.Thread(target=go, args=(d,)) for d in ("Uno", "Dos")]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(results) == [200, 409]


def test_no_absolute_paths_in_error_responses(settings, tmp_path):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = current_hash(c, rid)
    responses = [
        put(c, rid, h, full_draft(settings, description="")),
        put(c, rid, h, full_draft(settings, tools=["Read", "Bash"])),
        put(c, rid, HEX, {"body": "x\n"}),
        put(c, "nope", HEX, {"body": "x\n"}),
    ]
    assert all(str(tmp_path) not in r.text for r in responses)


def test_save_requires_token(settings):
    c = TestClient(create_app(settings, TOKEN, static_dir=None))
    r = c.put("/api/studio/agents/x", json={"base_hash": HEX}, headers=HOST)
    assert r.status_code == 401
