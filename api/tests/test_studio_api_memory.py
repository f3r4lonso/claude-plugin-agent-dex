"""Memory (lessons) routes, live events and the external-change watcher of the Estudio (task A6)."""

from __future__ import annotations

import asyncio
import hashlib
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from agent_dex.agent_editor import errors as ed
from agent_dex.agent_editor.body import BLOCK_MARKERS
from agent_dex.hub import Hub
from agent_dex.main import create_app
from agent_dex.studio_api import ExternalWatcher

from .conftest import AUTH, TOKEN
from .editor_helpers import CRLF_BOM, add_plugin_agent, sha, user_agent

START, END = BLOCK_MARKERS["lessons"]
EMPTY_HASH = hashlib.sha256(b"").hexdigest()


def client(settings) -> TestClient:
    return TestClient(create_app(settings, TOKEN, static_dir=None), headers=AUTH)


def agent_id(c: TestClient, name: str) -> str:
    for it in c.get("/api/dex").json()["resources"]:
        if it["name"] == name and it["kind"] == "agent":
            return it["id"]
    raise AssertionError(name)


def cur_hash(c, rid) -> str:
    return c.get(f"/api/studio/agents/{rid}").json()["hash"]


def rfile(settings):
    return settings.claude_home / "agents" / "reviewer.md"


def mem_url(rid) -> str:
    return f"/api/studio/agents/{rid}/memory"


def put_mem(c, rid, h, lessons, **extra):
    return c.put(mem_url(rid), json={"base_hash": h, "lessons": lessons, **extra})


def L(*texts):
    return [{"text": t} for t in texts]


# ------------------------------------------------------------------ GET


def test_get_memory_without_block(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = c.get(mem_url(rid))
    assert r.status_code == 200
    assert r.json()["lessons"] == []
    assert r.json()["block_hash"] == EMPTY_HASH


def test_get_memory_unknown_agent_404(settings):
    assert client(settings).get(mem_url("nope")).status_code == 404


def test_get_memory_requires_token(settings):
    c = TestClient(create_app(settings, TOKEN, static_dir=None), headers={"Host": AUTH["Host"]})
    assert c.get(mem_url("x")).status_code == 401


# ------------------------------------------------------------------ PUT


def test_put_two_lessons_writes_bullets_and_version(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = put_mem(c, rid, cur_hash(c, rid), L("Sé breve", "Cita fuentes"), ref="gym:s1:2", note="n")
    assert r.status_code == 200, r.text
    data = rfile(settings).read_bytes()
    text = data.decode()
    assert START in text and "- Sé breve" in text and "- Cita fuentes" in text
    assert r.json()["hash"] == sha(data)
    vers = c.get(f"/api/studio/agents/{rid}/versions").json()
    match = [v for v in vers if v["id"] == r.json()["version_id"]]
    assert match and match[0]["ref"] == "gym:s1:2"


def test_put_without_gym_ref_uses_studio_source(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = put_mem(c, rid, cur_hash(c, rid), L("Una"), ref="manual")
    vers = c.get(f"/api/studio/agents/{rid}/versions").json()
    assert next(v for v in vers if v["id"] == r.json()["version_id"])["source"] == "studio"


@pytest.mark.parametrize("ref,source", [("gym:s1:2", "gym"), (None, "studio")])
def test_put_changes_only_the_block(settings, ref, source):
    path = user_agent(settings, "crlf.md", CRLF_BOM)
    c = client(settings)
    rid = agent_id(c, "crlf")
    extra = {"ref": ref} if ref else {}
    r = put_mem(c, rid, cur_hash(c, rid), L("Una", "Dos"), **extra)
    assert r.status_code == 200, r.text
    new = path.read_bytes()
    assert new.startswith(CRLF_BOM) and new != CRLF_BOM
    vers = c.get(f"/api/studio/agents/{rid}/versions").json()
    assert next(v for v in vers if v["id"] == r.json()["version_id"])["source"] == source
    r2 = put_mem(c, rid, r.json()["hash"], [], **extra)
    assert r2.status_code == 200
    assert path.read_bytes() == CRLF_BOM


def test_put_empty_list_removes_block(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    original = rfile(settings).read_bytes()
    r = put_mem(c, rid, cur_hash(c, rid), L("Una"))
    assert START in rfile(settings).read_text(encoding="utf-8")
    r2 = put_mem(c, rid, r.json()["hash"], [])
    assert r2.status_code == 200
    assert rfile(settings).read_bytes() == original


def test_inactive_lessons_not_rendered_and_roundtrip(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    lessons = [{"text": "Activa uno"}, {"text": "Apagada", "active": False}, {"text": "Activa dos", "active": True}]
    assert put_mem(c, rid, cur_hash(c, rid), lessons).status_code == 200
    assert "Apagada" not in rfile(settings).read_text(encoding="utf-8")
    got = c.get(mem_url(rid)).json()
    assert got["lessons"] == [
        {"id": "b1", "text": "Activa uno", "round": None, "active": True},
        {"id": "b2", "text": "Activa dos", "round": None, "active": True},
    ]
    after_start = rfile(settings).read_bytes().decode().split(START)[1]
    block = after_start.split(END)[0].split(chr(10), 1)[1]
    assert got["block_hash"] == hashlib.sha256(block.encode()).hexdigest()


@pytest.mark.parametrize(
    "bad",
    ["uno\ndos", "# Título", "## Título", "```py", "~~~", f"x {START}", "x agent-dex:lessons:end", "a\rb", "vacía\x00"],
)
def test_put_rejects_injection(settings, bad):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    r = put_mem(c, rid, cur_hash(c, rid), L(bad))
    assert r.status_code == 422
    assert r.json()["code"] == "invalid"
    assert rfile(settings).read_bytes() == before


def test_put_rejects_empty_text(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    assert put_mem(c, rid, cur_hash(c, rid), L("   ")).status_code == 422


def test_put_rejects_too_many_and_too_long(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = cur_hash(c, rid)
    before = rfile(settings).read_bytes()
    assert put_mem(c, rid, h, L(*[f"l{i}" for i in range(31)])).status_code == 422
    assert put_mem(c, rid, h, L("x" * 201)).status_code == 422
    assert rfile(settings).read_bytes() == before
    assert put_mem(c, rid, h, L(*[f"l{i}" for i in range(30)])).status_code == 200
    h2 = cur_hash(c, rid)
    assert put_mem(c, rid, h2, L("x" * 200)).status_code == 200


@pytest.mark.parametrize("key", ["frontmatter", "body", "source", "rendered_file", "plan"])
def test_put_forbidden_keys_are_403(settings, key):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = rfile(settings).read_bytes()
    r = c.put(mem_url(rid), json={"base_hash": cur_hash(c, rid), "lessons": [], key: {"name": "x"}})
    assert r.status_code == 403
    assert r.json()["code"] == "forbidden_for_source"
    assert rfile(settings).read_bytes() == before


def test_put_unknown_key_is_422(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = c.put(mem_url(rid), json={"base_hash": cur_hash(c, rid), "lessons": [], "extra": 1})
    assert r.status_code == 422


def test_put_stale_hash_conflict(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    h = cur_hash(c, rid)
    path = rfile(settings)
    path.write_bytes(path.read_bytes() + b"\nmore\n")
    r = put_mem(c, rid, h, L("Una"))
    assert r.status_code == 409
    assert r.json()["details"]["current_hash"] == sha(path.read_bytes())


def test_put_plugin_agent_403(settings):
    add_plugin_agent(settings)
    c = client(settings)
    rid = agent_id(c, "helper")
    r = put_mem(c, rid, cur_hash(c, rid), L("Una"))
    assert r.status_code == 403
    assert r.json()["code"] == "read_only"


def test_put_requires_token(settings):
    c = TestClient(create_app(settings, TOKEN, static_dir=None), headers={"Host": AUTH["Host"]})
    assert c.put(mem_url("x"), json={"base_hash": "a" * 64, "lessons": []}).status_code == 401


def test_put_invalidates_cache(settings, monkeypatch):
    from agent_dex import studio_api

    calls = []
    real = studio_api.invalidate_resources
    monkeypatch.setattr(studio_api, "invalidate_resources", lambda st: (calls.append(1), real(st))[1])
    c = client(settings)
    rid = agent_id(c, "reviewer")
    assert put_mem(c, rid, cur_hash(c, rid), L("Una")).status_code == 200
    assert calls


# ------------------------------------------------------------------ events over /ws


class Live:
    """A TestClient with a connected WebSocket; `drain()` returns the events published so far."""

    def __init__(self, settings):
        self.client = client(settings)
        self.hub = self.client.app.state.dex.hub

    def __enter__(self):
        self.client.__enter__()
        self.cm = self.client.websocket_connect(f"/ws?t={TOKEN}")
        self.ws = self.cm.__enter__()
        assert self.ws.receive_json()["topic"] == "hello"
        return self

    def __exit__(self, *exc):
        self.cm.__exit__(*exc)
        self.client.__exit__(*exc)

    def drain(self) -> list[dict]:
        self.hub.publish({"topic": "sentinel"})
        out = []
        while True:
            ev = self.ws.receive_json()
            if ev["topic"] == "sentinel":
                return out
            out.append(ev)


def by_topic(events, topic):
    return [e for e in events if e["topic"] == topic]


def test_event_changed_after_save(settings):
    with Live(settings) as lv:
        c = lv.client
        rid = agent_id(c, "reviewer")
        r = c.put(
            f"/api/studio/agents/{rid}", json={"base_hash": cur_hash(c, rid), "frontmatter": {"description": "Nuevo"}}
        )
        assert r.status_code == 200
        ev = by_topic(lv.drain(), "agent.changed")
        assert ev == [
            {"topic": "agent.changed", "id": rid, "hash": r.json()["hash"], "source": "studio",
             "version_id": r.json()["version_id"]}
        ]


def test_event_changed_uses_new_id_after_rename(settings):
    with Live(settings) as lv:
        c = lv.client
        rid = agent_id(c, "reviewer")
        r = c.put(f"/api/studio/agents/{rid}", json={"base_hash": cur_hash(c, rid), "frontmatter": {"name": "renamed"}})
        assert r.status_code == 200
        new_id = r.json()["agent_id"]
        ev = by_topic(lv.drain(), "agent.changed")
        assert len(ev) == 1 and ev[0]["id"] == new_id


def test_event_changed_after_memory_put_and_source(settings):
    with Live(settings) as lv:
        c = lv.client
        rid = agent_id(c, "reviewer")
        r = put_mem(c, rid, cur_hash(c, rid), L("Una"), ref="gym:s1:1")
        ev = by_topic(lv.drain(), "agent.changed")
        assert ev == [
            {"topic": "agent.changed", "id": rid, "hash": r.json()["hash"], "source": "gym",
             "version_id": r.json()["version_id"]}
        ]


def test_event_changed_after_revert(settings):
    with Live(settings) as lv:
        c = lv.client
        rid = agent_id(c, "reviewer")
        r1 = put_mem(c, rid, cur_hash(c, rid), L("Una"))
        vid = next(v["id"] for v in c.get(f"/api/studio/agents/{rid}/versions").json() if v["hash"] != r1.json()["hash"])
        lv.drain()
        r = c.post(f"/api/studio/agents/{rid}/versions/{vid}/revert", json={"base_hash": r1.json()["hash"]})
        assert r.status_code == 200, r.text
        ev = by_topic(lv.drain(), "agent.changed")
        assert len(ev) == 1 and ev[0]["hash"] == r.json()["hash"] and ev[0]["version_id"] == r.json()["version_id"]


def test_event_changed_after_duplicate_uses_new_id(settings):
    with Live(settings) as lv:
        c = lv.client
        rid = agent_id(c, "reviewer")
        r = c.post(f"/api/studio/agents/{rid}/duplicate", json={"scope": "user", "new_name": "copy-one"})
        assert r.status_code == 200, r.text
        new_id = r.json()["id"]
        ev = by_topic(lv.drain(), "agent.changed")
        assert len(ev) == 1
        assert ev[0]["id"] == new_id and ev[0]["source"] == "studio"
        copy = settings.claude_home / "agents" / "copy-one.md"
        assert ev[0]["hash"] == sha(copy.read_bytes())
        assert "version_id" in ev[0]


def test_event_conflict_on_each_write_route(settings):
    with Live(settings) as lv:
        c = lv.client
        rid = agent_id(c, "reviewer")
        h = cur_hash(c, rid)
        path = rfile(settings)
        path.write_bytes(path.read_bytes() + b"\nmore\n")
        assert put_mem(c, rid, h, L("Una")).status_code == 409
        assert c.put(f"/api/studio/agents/{rid}", json={"base_hash": h, "body": "otro\n"}).status_code == 409
        evs = lv.drain()
        assert by_topic(evs, "agent.conflict") == [{"topic": "agent.conflict", "id": rid}] * 2
        assert by_topic(evs, "agent.changed") == []


# ------------------------------------------------------------------ watcher


class FakeEditor:
    def __init__(self):
        self.hashes: dict[str, str] = {}
        self.calls: list[tuple[str, str]] = []
        self.fail: dict[str, Exception] = {}

    def check_external(self, agent_id, known_hash):
        self.calls.append((agent_id, known_hash))
        if agent_id in self.fail:
            raise self.fail[agent_id]
        cur = self.hashes[agent_id]
        return {"changed": cur != known_hash, "current_hash": cur}


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def make_watcher(ttl=60.0):
    state = SimpleNamespace(editor=FakeEditor(), hub=Hub())
    queue = state.hub.subscribe()
    clock = Clock()
    return ExternalWatcher(state, interval=3.0, ttl=ttl, clock=clock), state, queue, clock


def queued(queue):
    out = []
    while not queue.empty():
        out.append(queue.get_nowait())
    return out


def test_watcher_reports_external_change_once():
    w, state, q, _ = make_watcher()
    state.editor.hashes["a"] = "h1"
    w.touch("a", "h1")
    asyncio.run(w.poll_once())
    assert queued(q) == []
    state.editor.hashes["a"] = "h2"
    asyncio.run(w.poll_once())
    assert queued(q) == [{"topic": "agent.external_change", "id": "a", "current_hash": "h2"}]
    asyncio.run(w.poll_once())
    assert queued(q) == []
    state.editor.hashes["a"] = "h3"
    asyncio.run(w.poll_once())
    assert queued(q) == [{"topic": "agent.external_change", "id": "a", "current_hash": "h3"}]


def test_watcher_ignores_own_writes():
    w, state, q, _ = make_watcher()
    state.editor.hashes["a"] = "h1"
    w.touch("a", "h1")
    state.editor.hashes["a"] = "h2"
    w.record_write("a", "a", "h2")  # the app wrote it
    asyncio.run(w.poll_once())
    assert queued(q) == []


def test_watcher_follows_a_rename():
    w, state, q, _ = make_watcher()
    state.editor.hashes.update({"a": "h1", "b": "h2"})
    w.touch("a", "h1")
    w.record_write("a", "b", "h2")
    asyncio.run(w.poll_once())
    assert [c[0] for c in state.editor.calls] == ["b"]
    assert queued(q) == []


def test_watcher_expires_idle_watches():
    w, state, q, clock = make_watcher(ttl=60.0)
    state.editor.hashes["a"] = "h1"
    w.touch("a", "h1")
    clock.now += 61
    state.editor.hashes["a"] = "h2"
    asyncio.run(w.poll_once())
    assert state.editor.calls == [] and queued(q) == []
    state.editor.hashes["a"] = "h3"
    asyncio.run(w.poll_once())
    assert state.editor.calls == []  # dropped for good


def test_watcher_touch_refreshes_ttl():
    w, state, q, clock = make_watcher(ttl=60.0)
    state.editor.hashes["a"] = "h1"
    w.touch("a", "h1")
    clock.now += 50
    w.touch("a", "h1")
    clock.now += 50
    state.editor.hashes["a"] = "h2"
    asyncio.run(w.poll_once())
    assert len(queued(q)) == 1


def test_watcher_drops_not_found():
    w, state, _q, _ = make_watcher()
    state.editor.hashes["a"] = "h1"
    state.editor.fail["a"] = ed.NotFound()
    w.touch("a", "h1")
    asyncio.run(w.poll_once())
    asyncio.run(w.poll_once())
    assert len(state.editor.calls) == 1


def test_watcher_survives_errors():
    w, state, q, _ = make_watcher()
    state.editor.hashes.update({"a": "h1", "b": "h1"})
    state.editor.fail["a"] = RuntimeError("boom")
    w.touch("a", "h1")
    w.touch("b", "h1")
    state.editor.hashes["b"] = "h2"
    asyncio.run(w.poll_once())  # must not raise
    assert queued(q) == [{"topic": "agent.external_change", "id": "b", "current_hash": "h2"}]


def test_get_agent_registers_a_watch_and_external_refreshes_it(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    watcher = c.app.state.dex.watcher
    h = cur_hash(c, rid)
    assert watcher._watches[rid].known_hash == h
    watcher._watches.clear()
    assert c.get(f"/api/studio/agents/{rid}/external", params={"known_hash": h}).status_code == 200
    assert watcher._watches[rid].known_hash == h


def test_app_writes_update_the_watch(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    watcher = c.app.state.dex.watcher
    r = put_mem(c, rid, cur_hash(c, rid), L("Una"))
    assert watcher._watches[rid].known_hash == r.json()["hash"]


def test_lifespan_starts_and_stops_the_watcher_task(settings):
    app = create_app(settings, TOKEN, static_dir=None)
    watcher = app.state.dex.watcher
    assert watcher._task is None
    with TestClient(app, headers=AUTH):
        task = watcher._task
        assert task is not None and not task.done()
    assert task.done()
    assert watcher._task is None


# ------------------------------------------------------------------ fix round 1


def test_get_memory_healthy_has_no_warnings(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    assert c.get(mem_url(rid)).json()["warnings"] == []


@pytest.mark.parametrize("shape", ["start_only", "two_blocks"])
def test_get_memory_damaged_block_warns(settings, shape):
    one = f"{START}\n- Una\n{END}\n"
    tail = f"{START}\n- Una\n" if shape == "start_only" else f"{one}\n{one}"
    user_agent(
        settings, "damaged.md", f"---\nname: damaged\ndescription: D\ntools: Read\n---\nBody.\n\n{tail}".encode()
    )
    c = client(settings)
    rid = agent_id(c, "damaged")
    r = c.get(mem_url(rid))
    assert r.status_code == 200
    assert r.json()["lessons"] == []
    assert len(r.json()["warnings"]) == 1 and "bloque de lecciones" in r.json()["warnings"][0]


def _in_flight_write(settings, monkeypatch, kind):
    """Run one app write whose post-write step is blocked; poll while it is in flight."""
    import threading

    app = create_app(settings, TOKEN, static_dir=None)
    with TestClient(app, headers=AUTH) as c:
        state = app.state.dex
        rid = agent_id(c, "reviewer")
        h = cur_hash(c, rid)  # registers the watch
        extra = None
        if kind == "revert":
            r0 = put_mem(c, rid, h, L("Una"))
            h = r0.json()["hash"]
            c.get(f"/api/studio/agents/{rid}")  # watch now knows h
            vid = next(v["id"] for v in c.get(f"/api/studio/agents/{rid}/versions").json() if v["hash"] != h)
            extra = vid
        queue = state.hub.subscribe()
        entered, release = threading.Event(), threading.Event()

        def blocked(_agent_id):
            entered.set()
            assert release.wait(10)
            return []

        monkeypatch.setattr(state.editor, "prune_versions", blocked)
        results = {}

        def do():
            if kind == "save":
                results["r"] = c.put(f"/api/studio/agents/{rid}", json={"base_hash": h, "frontmatter": {"description": "Z"}})
            elif kind == "memory":
                results["r"] = put_mem(c, rid, h, L("Una"))
            else:
                results["r"] = c.post(f"/api/studio/agents/{rid}/versions/{extra}/revert", json={"base_hash": h})

        t = threading.Thread(target=do)
        t.start()
        try:
            assert entered.wait(10)
            c.portal.call(state.watcher.poll_once)  # the file is already on disk here
        finally:
            release.set()
            t.join(10)
        assert results["r"].status_code == 200, results["r"].text
        c.portal.call(state.watcher.poll_once)
        return queued(queue), results["r"].json()


@pytest.mark.parametrize("kind", ["save", "memory", "revert"])
def test_own_write_in_flight_is_not_reported_as_external(settings, monkeypatch, kind):
    events, _body = _in_flight_write(settings, monkeypatch, kind)
    assert [e for e in events if e["topic"] == "agent.external_change"] == []
    assert len([e for e in events if e["topic"] == "agent.changed"]) == 1


def test_duplicate_is_not_reported_as_external(settings):
    app = create_app(settings, TOKEN, static_dir=None)
    with TestClient(app, headers=AUTH) as c:
        state = app.state.dex
        rid = agent_id(c, "reviewer")
        queue = state.hub.subscribe()
        new_id = c.post(f"/api/studio/agents/{rid}/duplicate", json={"scope": "user", "new_name": "copy-two"}).json()["id"]
        c.get(f"/api/studio/agents/{new_id}")  # the UI opens the copy
        c.portal.call(state.watcher.poll_once)
        assert [e for e in queued(queue) if e["topic"] == "agent.external_change"] == []


def test_external_edit_after_own_write_is_reported_once():
    w, state, q, _ = make_watcher()
    state.editor.hashes["a"] = "h1"
    w.touch("a", "h1")
    state.editor.hashes["a"] = "h2"
    w.note_own_write("a", "h2")
    asyncio.run(w.poll_once())
    state.editor.hashes["a"] = "h3"
    asyncio.run(w.poll_once())
    asyncio.run(w.poll_once())
    assert queued(q) == [{"topic": "agent.external_change", "id": "a", "current_hash": "h3"}]


def test_external_edit_matching_own_hash_is_ignored():
    # Documented limitation: bytes identical to something the app wrote in the last 60 s are
    # indistinguishable from the app's own write, so they are not reported.
    w, state, q, _ = make_watcher()
    state.editor.hashes["a"] = "h1"
    w.touch("a", "h1")
    w.note_own_write("a", "h2")
    state.editor.hashes["a"] = "h3"
    asyncio.run(w.poll_once())
    assert len(queued(q)) == 1
    state.editor.hashes["a"] = "h2"  # external edit reproduces the app's bytes
    asyncio.run(w.poll_once())
    assert queued(q) == []
    state.editor.hashes["a"] = "h4"
    asyncio.run(w.poll_once())
    assert len(queued(q)) == 1


def test_own_hash_records_expire():
    w, state, q, clock = make_watcher(ttl=1000.0)
    state.editor.hashes["a"] = "h1"
    w.touch("a", "h1")
    w.note_own_write("a", "h2")
    clock.now += 61
    w.touch("a", "h1")
    state.editor.hashes["a"] = "h2"
    asyncio.run(w.poll_once())
    assert queued(q) == [{"topic": "agent.external_change", "id": "a", "current_hash": "h2"}]


def test_rename_moves_the_watch_without_firing_on_the_old_id():
    w, state, q, _ = make_watcher()
    state.editor.hashes.update({"a": "h1", "b": "h2"})
    w.touch("a", "h1")
    w.note_own_write("a", "h2")  # right after the editor call
    state.editor.hashes["a"] = "h2"  # old id still resolves for a moment
    asyncio.run(w.poll_once())
    assert queued(q) == []
    w.record_write("a", "b", "h2")  # new id known
    assert "a" not in w._watches and w._watches["b"].known_hash == "h2"
    asyncio.run(w.poll_once())
    assert queued(q) == []
