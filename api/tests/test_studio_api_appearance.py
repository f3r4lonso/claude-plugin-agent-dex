"""Appearance routes of the Estudio (task X1): GET/PUT /api/studio/agents/{id}/appearance."""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from agent_dex.discovery import ARCHETYPES, HOBBIES, archetype_for
from agent_dex.main import create_app

from .conftest import AUTH, TOKEN
from .editor_helpers import add_plugin_agent, reviewer_path

LABELS = {
    "investigador": "Investigador",
    "constructor": "Constructor",
    "guardian": "Guardián",
    "mensajero": "Mensajero",
    "artista": "Artista",
}


def client(settings) -> TestClient:
    return TestClient(create_app(settings, TOKEN, static_dir=None), headers=AUTH)


def item(c, name, kind="agent"):
    for it in c.get("/api/dex").json()["resources"]:
        if it["name"] == name and it["kind"] == kind:
            return it
    raise AssertionError(name)


def url(rid) -> str:
    return f"/api/studio/agents/{rid}/appearance"


def other(name="reviewer") -> str:
    return next(a for a in ARCHETYPES if a != archetype_for(name))


def tree(path) -> dict:
    return {str(p.relative_to(path)): p.read_bytes() for p in sorted(path.rglob("*")) if p.is_file()}


def test_get_without_override(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    body = c.get(url(rid)).json()
    derived = archetype_for("reviewer")
    assert body["archetype"] == derived and body["derived"] == derived and body["overridden"] is False
    assert body["options"] == [{"id": a, "label": LABELS[a]} for a in ARCHETYPES]


def test_put_valid_then_get(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    chosen = other()
    r = c.put(url(rid), json={"archetype": chosen})
    assert r.status_code == 200
    body = r.json()
    assert body["archetype"] == chosen and body["overridden"] is True
    assert body["derived"] == archetype_for("reviewer")
    assert c.get(url(rid)).json() == body


def test_put_null_restores_default(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    c.put(url(rid), json={"archetype": other()})
    r = c.put(url(rid), json={"archetype": None})
    assert r.status_code == 200
    assert r.json()["overridden"] is False and r.json()["archetype"] == archetype_for("reviewer")
    assert not list((settings.data_dir / "appearance").rglob("appearance.json"))
    assert c.put(url(rid), json={"archetype": None}).status_code == 200  # idempotent


def test_put_invalid_archetype_422(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    r = c.put(url(rid), json={"archetype": "dragon"})
    assert r.status_code == 422
    assert "apariencia" in r.json()["message"].lower()
    assert c.get(url(rid)).json()["overridden"] is False


def test_put_bad_bodies_422(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    for body in ({}, {"archetype": "artista", "color": "red"}, {"archetype": 5}, {"archetype": ["artista"]}):
        assert c.put(url(rid), json=body).status_code == 422, body


def test_unknown_id_404(settings):
    c = client(settings)
    assert c.get(url("nope")).status_code == 404
    assert c.put(url("nope"), json={"archetype": "artista"}).status_code == 404


def test_skill_is_422(settings):
    c = client(settings)
    sid = item(c, "demo-skill", "skill")["id"]
    for r in (c.get(url(sid)), c.put(url(sid), json={"archetype": "artista"})):
        assert r.status_code == 422
        assert r.json()["message"] == "Solo los agentes tienen apariencia."
    assert not (settings.data_dir / "appearance").exists()


def test_plugin_agent_can_be_customised(settings):
    plugin_file = add_plugin_agent(settings)
    before = plugin_file.read_bytes()
    c = client(settings)
    rid = item(c, "helper")["id"]
    chosen = other("helper")
    r = c.put(url(rid), json={"archetype": chosen})
    assert r.status_code == 200 and r.json()["archetype"] == chosen
    assert plugin_file.read_bytes() == before
    assert item(c, "helper")["archetype"] == chosen


def test_agent_file_and_versions_untouched(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    path = reviewer_path(settings)
    before, mtime = path.read_bytes(), path.stat().st_mtime_ns
    claude_before = tree(settings.claude_home)
    c.get(url(rid))
    c.put(url(rid), json={"archetype": other()})
    c.put(url(rid), json={"archetype": "artista"})
    c.put(url(rid), json={"archetype": None})
    c.put(url(rid), json={"archetype": "dragon"})
    assert path.read_bytes() == before and path.stat().st_mtime_ns == mtime
    assert tree(settings.claude_home) == claude_before
    assert not (settings.data_dir / "versions").exists()


def test_dex_and_detail_reflect_override_same_request(settings):
    c = client(settings)
    before = item(c, "reviewer")
    chosen = other()
    c.put(url(before["id"]), json={"archetype": chosen})
    after = item(c, "reviewer")
    assert after["id"] == before["id"]
    assert after["archetype"] == chosen and after["hobby"] == HOBBIES[chosen]
    detail = c.get(f"/api/resources/{before['id']}").json()
    assert detail["archetype"] == chosen and detail["hobby"] == HOBBIES[chosen]
    c.put(url(before["id"]), json={"archetype": None})
    restored = item(c, "reviewer")
    assert restored["archetype"] == archetype_for("reviewer")
    assert restored["hobby"] == HOBBIES[archetype_for("reviewer")]


def test_skill_listing_keeps_derived_archetype(settings):
    c = client(settings)
    s = item(c, "demo-skill", "skill")
    assert s["archetype"] == archetype_for("demo-skill")


def test_corrupt_files_do_not_break_dex(settings):
    app = create_app(settings, TOKEN, static_dir=None)
    c = TestClient(app, headers=AUTH)
    rid = item(c, "reviewer")["id"]
    c.put(url(rid), json={"archetype": other()})
    [f] = (settings.data_dir / "appearance").rglob("appearance.json")
    for content in (b"{oops", b'{"archetype": "dragon"}', json.dumps({"archetype": "artista", "p": "x" * 5000}).encode()):
        f.write_bytes(content)
        app.state.dex._cache = None
        got = item(c, "reviewer")
        assert got["archetype"] == archetype_for("reviewer")
        assert c.get("/api/dex").status_code == 200
        assert c.get(url(rid)).json()["overridden"] is False


def test_hub_event_published(settings):
    app = create_app(settings, TOKEN, static_dir=None)
    c = TestClient(app, headers=AUTH)
    rid = item(c, "reviewer")["id"]
    q = app.state.dex.hub.subscribe()
    chosen = other()
    c.put(url(rid), json={"archetype": chosen})
    assert q.get_nowait() == {"topic": "agent.appearance", "id": rid, "archetype": chosen}
    c.put(url(rid), json={"archetype": None})
    assert q.get_nowait() == {"topic": "agent.appearance", "id": rid, "archetype": archetype_for("reviewer")}
    c.put(url(rid), json={"archetype": "dragon"})
    assert q.empty()


def test_no_absolute_paths_in_responses(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    texts = [
        c.get(url(rid)).text,
        c.put(url(rid), json={"archetype": other()}).text,
        c.put(url(rid), json={"archetype": "dragon"}).text,
        c.get(url("nope")).text,
    ]
    for t in texts:
        assert str(settings.data_dir) not in t and str(settings.claude_home) not in t
        assert "\\\\" not in t and ":/" not in t


def test_requires_token(settings):
    c = TestClient(create_app(settings, TOKEN, static_dir=None), headers={"Host": AUTH["Host"]})
    assert c.get(url("x")).status_code == 401
    assert c.put(url("x"), json={"archetype": None}).status_code == 401


def test_body_over_1mb_413(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    r = c.put(url(rid), content=json.dumps({"archetype": "x" * (1024 * 1024 + 10)}),
              headers={"Content-Type": "application/json"})
    assert r.status_code == 413


def test_only_get_and_put(settings):
    c = client(settings)
    rid = item(c, "reviewer")["id"]
    assert c.post(url(rid), json={}).status_code == 405
    assert c.delete(url(rid)).status_code == 405
    assert c.patch(url(rid), json={}).status_code == 405


def test_concurrent_puts_all_succeed(settings):
    from concurrent.futures import ThreadPoolExecutor

    c = client(settings)
    rid = item(c, "reviewer")["id"]

    def job(i):
        return c.put(url(rid), json={"archetype": ARCHETYPES[i % len(ARCHETYPES)]}).status_code

    with ThreadPoolExecutor(3) as pool:
        codes = list(pool.map(job, range(45)))
    assert set(codes) == {200}
    with ThreadPoolExecutor(8) as pool:
        codes = list(pool.map(job, range(8)))
    assert set(codes) == {200}
    final = c.get(url(rid)).json()
    assert final["archetype"] in ARCHETYPES and final["overridden"] is True
    folder = settings.data_dir / "appearance"
    assert [p.name for p in folder.rglob("*") if p.is_file()] == ["appearance.json"]
