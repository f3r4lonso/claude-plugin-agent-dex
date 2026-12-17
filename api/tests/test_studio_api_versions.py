"""Version history, external-change check and duplicate routes of the Estudio (task A5)."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from agent_dex.agent_editor import versions as vs
from agent_dex.discovery import discover
from agent_dex.main import create_app

from .conftest import AUTH, HOST, TOKEN
from .editor_helpers import CRLF_BOM, add_plugin_agent, make_editor, sha, temp_leftovers, user_agent

HEX = "a" * 64
META_KEYS = {"id", "at", "source", "note", "hash", "label", "ref", "size"}
BYPASS = (
    b"---\nname: risky\ndescription: Risky one\ntools: Read\npermissionMode: bypassPermissions\n---\nGo.\n"
)
HOOKED = (
    b"---\nname: hooked\ndescription: Has hooks\ntools: Read\nhooks:\n  PreToolUse:\n"
    b"    - matcher: Bash\n      hooks:\n        - type: command\n          command: echo hi\n---\nGo.\n"
)


def client(settings) -> TestClient:
    return TestClient(create_app(settings, TOKEN, static_dir=None), headers=AUTH)


def agent_id(c: TestClient, name: str) -> str:
    for it in c.get("/api/dex").json()["resources"]:
        if it["name"] == name and it["kind"] == "agent":
            return it["id"]
    raise AssertionError(name)


def has_agent(c: TestClient, name: str) -> bool:
    return any(it["name"] == name and it["kind"] == "agent" for it in c.get("/api/dex").json()["resources"])


def rfile(settings) -> Path:
    return settings.claude_home / "agents" / "reviewer.md"


def cur_hash(c, rid) -> str:
    return c.get(f"/api/studio/agents/{rid}").json()["hash"]


def save(c, rid, h, frontmatter=None, body=None, **extra):
    payload: dict = {"base_hash": h, **extra}
    if frontmatter is not None:
        payload["frontmatter"] = frontmatter
    if body is not None:
        payload["body"] = body
    return c.put(f"/api/studio/agents/{rid}", json=payload)


def vurl(rid, vid="") -> str:
    return f"/api/studio/agents/{rid}/versions" + (f"/{vid}" if vid else "")


def revert(c, rid, vid, h, **extra):
    return c.post(f"{vurl(rid, vid)}/revert", json={"base_hash": h, **extra})


def dup(c, rid, scope, new_name, **extra):
    return c.post(f"/api/studio/agents/{rid}/duplicate", json={"scope": scope, "new_name": new_name, **extra})


def two_saves(c, settings):
    rid = agent_id(c, "reviewer")
    r1 = save(c, rid, cur_hash(c, rid), {"description": "Uno"}, note="primero")
    r2 = save(c, rid, r1.json()["hash"], {"description": "Dos"}, note="segundo")
    assert r1.status_code == 200 and r2.status_code == 200
    return rid, r1.json(), r2.json()


# ---------------------------------------------------------------- list / get


def test_list_versions_newest_first(settings, tmp_path):
    c = client(settings)
    rid, o1, o2 = two_saves(c, settings)
    r = c.get(vurl(rid))
    assert r.status_code == 200
    items = r.json()
    assert [i["id"] for i in items[:2]] == [o2["version_id"], o1["version_id"]]
    assert len(items) == 3  # initial snapshot + two saves
    assert all(set(i) == META_KEYS for i in items)
    assert items[0]["source"] == "studio" and items[0]["note"] == "segundo"
    assert items[0]["hash"] == o2["hash"] and items[0]["size"] == len(rfile(settings).read_bytes())
    assert items[2]["source"] == "external" and items[2]["ref"] is None
    assert str(tmp_path) not in r.text


def test_get_version_content_crlf_bom(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    c = client(settings)
    rid = agent_id(c, "crlf")
    r = save(c, rid, cur_hash(c, rid), {"model": "opus"})
    assert r.status_code == 200
    initial = c.get(vurl(rid)).json()[-1]
    got = c.get(vurl(rid, initial["id"]))
    assert got.status_code == 200
    body = got.json()
    assert set(body) == {"meta", "content"}
    assert body["content"].encode("utf-8") == CRLF_BOM
    assert set(body["meta"]) == META_KEYS and body["meta"]["id"] == initial["id"]


def test_get_version_invalid_utf8_422(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    res = next(r for r in discover(settings.claude_home, settings.project_dir) if r.id == rid)
    v = vs.snapshot(settings, vs.agent_key(res, settings), b"---\n\xff\xfe\n---\n", {"source": "external"})
    r = c.get(vurl(rid, v.id))
    assert r.status_code == 422 and r.json()["code"] == "invalid"


def test_get_version_unknown_foreign_and_traversal_404(settings):
    user_agent(settings, "other.md", b"---\nname: other\ndescription: Other\ntools: Read\n---\nx\n")
    c = client(settings)
    rid, o1, _ = two_saves(c, settings)
    oid = agent_id(c, "other")
    other_save = save(c, oid, cur_hash(c, oid), {"description": "Changed"})
    foreign = other_save.json()["version_id"]
    for vid in ("..%2Fx", "20200101-000000-deadbeef", "nope", foreign):
        r = c.get(vurl(rid, vid))
        assert r.status_code == 404, vid
    assert c.get(vurl(rid, "../x")).status_code in (404, 405)
    assert c.get(vurl("nope")).status_code == 404
    assert c.get(vurl(rid, o1["version_id"])).status_code == 200


def test_list_versions_plugin_agent(settings):
    add_plugin_agent(settings)
    c = client(settings)
    rid = agent_id(c, "helper")
    r = c.get(vurl(rid))
    assert r.status_code == 200 and isinstance(r.json(), list)


# ---------------------------------------------------------------- revert


def test_revert_restores_bytes_and_records_revert(settings, tmp_path):
    user_agent(settings, "crlf.md", CRLF_BOM)
    path = settings.claude_home / "agents" / "crlf.md"
    c = client(settings)
    rid = agent_id(c, "crlf")
    r = save(c, rid, cur_hash(c, rid), {"model": "opus"})
    assert path.read_bytes() != CRLF_BOM
    initial = c.get(vurl(rid)).json()[-1]["id"]
    out = revert(c, rid, initial, r.json()["hash"])
    assert out.status_code == 200
    body = out.json()
    assert set(body) == {"hash", "version_id", "agent_id"}
    assert path.read_bytes() == CRLF_BOM and body["hash"] == sha(CRLF_BOM)
    assert body["agent_id"] == rid
    top = c.get(vurl(rid)).json()[0]
    assert top["id"] == body["version_id"] and top["source"] == "revert" and top["ref"] == initial
    assert str(tmp_path) not in out.text
    assert temp_leftovers(path.parent) == []


def test_save_and_revert_report_new_agent_id_on_rename(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    saved = save(c, rid, cur_hash(c, rid), {"name": "reviewer2"})
    assert saved.status_code == 200
    new_id = saved.json()["agent_id"]
    assert new_id != rid and new_id == agent_id(c, "reviewer2")
    initial = c.get(vurl(new_id)).json()[-1]["id"]
    out = revert(c, new_id, initial, saved.json()["hash"])
    assert out.status_code == 200
    assert out.json()["agent_id"] == rid == agent_id(c, "reviewer")


def test_revert_to_more_powerful_needs_confirmation(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    s1 = save(c, rid, cur_hash(c, rid), {"tools": ["Read", "Grep", "Bash"]}, confirmed_risks=["tool:Bash"])
    assert s1.status_code == 200
    powerful = s1.json()["version_id"]
    s2 = save(c, rid, s1.json()["hash"], {"tools": ["Read", "Grep"]})
    assert s2.status_code == 200
    before = rfile(settings).read_bytes()
    r = revert(c, rid, powerful, s2.json()["hash"])
    assert r.status_code == 428 and r.json()["code"] == "confirmation_required"
    assert [x["id"] for x in r.json()["details"]["risks"]] == ["tool:Bash"]
    assert rfile(settings).read_bytes() == before
    ok = revert(c, rid, powerful, s2.json()["hash"], confirmed_risks=["tool:Bash"])
    assert ok.status_code == 200 and b"Bash" in rfile(settings).read_bytes()


def test_revert_stale_hash_409_with_current_file(settings):
    c = client(settings)
    rid, o1, _ = two_saves(c, settings)
    external = rfile(settings).read_bytes().replace(b"Dos", b"Outside")
    rfile(settings).write_bytes(external)
    r = revert(c, rid, o1["version_id"], HEX)
    assert r.status_code == 409 and r.json()["code"] == "conflict"
    assert r.json()["details"]["current_hash"] == sha(external)
    assert r.json()["details"]["current_file"].encode("utf-8") == external
    assert rfile(settings).read_bytes() == external


def test_revert_errors_leave_file_untouched(settings):
    add_plugin_agent(settings)
    c = client(settings)
    rid, o1, o2 = two_saves(c, settings)
    before = rfile(settings).read_bytes()
    assert revert(c, rid, "nope", o2["hash"]).status_code == 404
    assert revert(c, "nope", o1["version_id"], o2["hash"]).status_code == 404
    assert revert(c, rid, o1["version_id"], "abc").status_code == 422
    assert c.post(f"{vurl(rid, o1['version_id'])}/revert", json={}).status_code == 422
    r = revert(c, agent_id(c, "helper"), o1["version_id"], o2["hash"])
    assert r.status_code in (403, 404)
    assert rfile(settings).read_bytes() == before


def test_revert_cache_invalidated(settings):
    c = client(settings)
    rid, _o1, o2 = two_saves(c, settings)
    c.get("/api/dex")
    initial = c.get(vurl(rid)).json()[-1]["id"]
    assert revert(c, rid, initial, o2["hash"]).status_code == 200
    items = [i for i in c.get("/api/dex").json()["resources"] if i["id"] == rid]
    assert items[0]["description"] == "Reviews code"


# ---------------------------------------------------------------- label


def test_label_set_and_remove(settings):
    c = client(settings)
    rid, o1, _ = two_saves(c, settings)
    u = vurl(rid, o1["version_id"])
    assert c.patch(u, json={"label": "estable"}).json() == {"ok": True}
    assert c.get(u).json()["meta"]["label"] == "estable"
    assert next(i for i in c.get(vurl(rid)).json() if i["id"] == o1["version_id"])["label"] == "estable"
    assert c.patch(u, json={"label": None}).json() == {"ok": True}
    assert c.get(u).json()["meta"]["label"] is None


def test_label_invalid(settings):
    c = client(settings)
    rid, o1, _ = two_saves(c, settings)
    u = vurl(rid, o1["version_id"])
    assert c.patch(u, json={"label": "x" * 61}).status_code == 422
    assert c.patch(u, json={"label": "x" * 60}).status_code == 200
    assert c.patch(u, json={"label": "a", "extra": 1}).status_code == 422
    assert c.patch(u, json={}).status_code == 422
    assert c.patch(vurl(rid, "20200101-000000-deadbeef"), json={"label": "a"}).status_code == 404
    assert c.patch(vurl("nope", o1["version_id"]), json={"label": "a"}).status_code == 404


# ---------------------------------------------------------------- external


def test_external_check(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = cur_hash(c, rid)
    u = f"/api/studio/agents/{rid}/external"
    assert c.get(u, params={"known_hash": h}).json() == {"changed": False, "current_hash": h}
    data = rfile(settings).read_bytes().replace(b"You review", b"You audit")
    rfile(settings).write_bytes(data)
    out = c.get(u, params={"known_hash": h}).json()
    assert out == {"changed": True, "current_hash": sha(data)}


def test_external_bad_known_hash_422(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    u = f"/api/studio/agents/{rid}/external"
    assert c.get(u).status_code == 422
    for bad in ("abc", "g" * 64, "a" * 63, "a" * 65, ""):
        assert c.get(u, params={"known_hash": bad}).status_code == 422, bad
    assert c.get("/api/studio/agents/nope/external", params={"known_hash": HEX}).status_code == 404


# ---------------------------------------------------------------- duplicate


def test_duplicate_user_to_project(settings, tmp_path):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    r = dup(c, rid, "project", "reviewer-copy")
    assert r.status_code == 200
    assert set(r.json()) == {"id"} and r.json()["id"] == agent_id(c, "reviewer-copy")
    target = settings.project_dir / ".claude" / "agents" / "reviewer-copy.md"
    assert b"name: reviewer-copy" in target.read_bytes()
    assert rfile(settings).read_bytes() == before
    assert len(c.get(vurl(r.json()["id"])).json()) == 1
    assert str(tmp_path) not in r.text


def test_duplicate_plugin_to_user(settings):
    path = add_plugin_agent(settings)
    before = path.read_bytes()
    c = client(settings)
    r = dup(c, agent_id(c, "helper"), "user", "helper-mine")
    assert r.status_code == 200
    new_id = r.json()["id"]
    doc = c.get(f"/api/studio/agents/{new_id}").json()
    assert doc["editable"] and doc["frontmatter"]["name"] == "helper-mine" and doc["scope"] == "user"
    assert len(c.get(vurl(new_id)).json()) == 1
    assert path.read_bytes() == before


def test_duplicate_name_taken_409(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = dup(c, rid, "user", "reviewer")
    assert r.status_code == 409 and r.json()["code"] == "name_taken"
    assert [p.name for p in (settings.claude_home / "agents").iterdir()].count("reviewer.md") == 1


def test_duplicate_bad_names_422(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    for bad in ("..", "CON", "a/b", "", "a" * 200):
        r = dup(c, rid, "project", bad)
        assert r.status_code == 422, bad
    assert not (settings.project_dir / ".claude" / "agents").exists() or not list(
        (settings.project_dir / ".claude" / "agents").iterdir()
    )


def test_duplicate_other_scope_403(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    for scope in ("other", "plugin", ""):
        r = dup(c, rid, scope, "copy-x")
        assert r.status_code == 403 and r.json()["code"] == "path_not_allowed", scope
    assert not has_agent(c, "copy-x")


def _project_agent(settings, name: str, data: bytes) -> None:
    folder = settings.project_dir / ".claude" / "agents"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{name}.md").write_bytes(data)


def test_duplicate_project_to_user_needs_confirmation(settings):
    _project_agent(settings, "hooked", HOOKED)
    c = client(settings)
    rid = agent_id(c, "hooked")
    r = dup(c, rid, "user", "hooked-user")
    assert r.status_code == 428 and r.json()["code"] == "confirmation_required"
    risks = r.json()["details"]["risks"]
    assert risks
    assert not (settings.claude_home / "agents" / "hooked-user.md").exists()
    assert not has_agent(c, "hooked-user")
    ok = dup(c, rid, "user", "hooked-user", confirmed_risks=[x["id"] for x in risks])
    assert ok.status_code == 200
    assert (settings.claude_home / "agents" / "hooked-user.md").exists()
    assert ok.json()["id"] == agent_id(c, "hooked-user")


def test_duplicate_project_to_user_extreme_needs_typed_name(settings):
    _project_agent(settings, "risky", BYPASS)
    c = client(settings)
    rid = agent_id(c, "risky")
    target = settings.claude_home / "agents" / "risky-user.md"
    r = dup(c, rid, "user", "risky-user")
    assert r.status_code == 428 and not target.exists()
    ids = [x["id"] for x in r.json()["details"]["risks"]]
    r2 = dup(c, rid, "user", "risky-user", confirmed_risks=ids)
    assert r2.status_code == 428 and r2.json()["details"]["needs_typed_name"] and not target.exists()
    r3 = dup(c, rid, "user", "risky-user", confirmed_risks=ids, typed_name="risky-user")
    assert r3.status_code == 200 and target.exists()


def test_duplicate_cache_invalidated(settings):
    c = client(settings)
    c.get("/api/dex")
    rid = agent_id(c, "reviewer")
    assert dup(c, rid, "project", "fresh-copy").status_code == 200
    assert has_agent(c, "fresh-copy")


def test_duplicate_unknown_agent_and_unknown_keys(settings):
    c = client(settings)
    assert dup(c, "nope", "user", "x-copy").status_code == 404
    rid = agent_id(c, "reviewer")
    assert dup(c, rid, "user", "x-copy", extra=1).status_code == 422
    assert c.post(f"/api/studio/agents/{rid}/duplicate", json={"scope": "user"}).status_code == 422
    assert not has_agent(c, "x-copy")


# ---------------------------------------------------------------- note sanitising, prune, guard


def test_note_is_sanitised(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    note = "  linea uno\r\nlinea\x00dos\x1b[31m   fin\t\tx  "
    r = save(c, rid, cur_hash(c, rid), {"description": "Nueva"}, note=note)
    assert r.status_code == 200
    stored = c.get(vurl(rid)).json()[0]["note"]
    assert stored == "linea uno lineados[31m fin x"
    long = save(c, rid, r.json()["hash"], {"description": "Otra"}, note="a\n" * 100)
    assert long.status_code == 200
    stored = c.get(vurl(rid)).json()[0]["note"]
    assert "\n" not in stored and len(stored) <= 200


def test_prune_called_after_save_and_failure_is_swallowed(settings, monkeypatch):
    from agent_dex.agent_editor import AgentEditor

    calls: list[str] = []

    def boom(self, agent_id):
        calls.append(agent_id)
        raise RuntimeError("disk on fire")

    monkeypatch.setattr(AgentEditor, "prune_versions", boom)
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = save(c, rid, cur_hash(c, rid), {"description": "Nueva"})
    assert r.status_code == 200 and calls == [rid]
    initial = c.get(vurl(rid)).json()[-1]["id"]
    out = revert(c, rid, initial, r.json()["hash"])
    assert out.status_code == 200 and len(calls) == 2


def test_prune_versions_engine_method(settings):
    ed = make_editor(settings)
    rid = agent_id(client(settings), "reviewer")
    assert ed.prune_versions(rid) == []


def test_routes_require_token(settings):
    c = TestClient(create_app(settings, TOKEN, static_dir=None))
    vid = "20200101-000000-deadbeef"
    base = "/api/studio/agents/x"
    assert c.get(f"{base}/versions", headers=HOST).status_code == 401
    assert c.get(f"{base}/versions/{vid}", headers=HOST).status_code == 401
    assert c.post(f"{base}/versions/{vid}/revert", json={"base_hash": HEX}, headers=HOST).status_code == 401
    assert c.patch(f"{base}/versions/{vid}", json={"label": None}, headers=HOST).status_code == 401
    assert c.get(f"{base}/external", params={"known_hash": HEX}, headers=HOST).status_code == 401
    assert c.post(f"{base}/duplicate", json={"scope": "user", "new_name": "n"}, headers=HOST).status_code == 401
