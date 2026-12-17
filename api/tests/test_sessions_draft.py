"""Draft (in-memory) agent sessions and effective tools. FakeClient only."""

import asyncio
import time

import pytest

from agent_dex.agent_editor.catalog import load_catalog
from agent_dex.hub import Hub
from agent_dex.inbox import Inbox
from agent_dex.sessions import READ_ONLY_TOOLS, DraftAgent, SessionManager, effective_tools
from agent_dex.store import Store

from .conftest import FakeClient, make_client, simple_script, writing_script


def build(settings, script=simple_script):
    created: list[FakeClient] = []

    def factory(options):
        c = FakeClient(options, script)
        created.append(c)
        return c

    hub = Hub()
    mgr = SessionManager(settings, hub, Inbox(hub), Store(settings.db_path), factory)
    return mgr, created


def run_session(mgr, agent, kind="chat", prompt=None, policy=None):
    async def go():
        s = mgr.create(agent, kind, prompt, policy)
        if kind == "task":
            await asyncio.wait_for(s.done.wait(), 5)
        else:
            for _ in range(100):
                if s.status == "idle":
                    break
                await asyncio.sleep(0.02)
            await s.close()
        return s

    return asyncio.run(go())


def draft(**kw):
    base = {"name": "reviewer", "body": "DRAFT BODY", "model": None, "tools": None}
    return DraftAgent(**{**base, **kw})


@pytest.mark.parametrize(
    ("tools", "expected"),
    [
        (None, ["Read", "Glob", "Grep"]),
        (["Read", "Grep"], ["Read", "Grep"]),
        (["Bash", "Read"], ["Read"]),
        (["WebFetch"], []),
        (["mcp__x__y"], []),
        (["read ", "GREP"], ["Read", "Grep"]),
        (["Read,Bash"], ["Read"]),
        (["Bash(git:*)"], []),
        (["Write", "Edit"], []),
        ([], ["Read", "Glob", "Grep"]),
        (["Read", "read", "Read"], ["Read"]),
        ([1, None, {"a": 1}, ["Read"], "Read"], ["Read"]),
        (["Reаd"], []),
        (["ＲＥＡＤ"], []),
        (["Task", "Agent", "Skill", "TodoWrite"], []),
    ],
)
def test_effective_tools_table(tools, expected):
    assert effective_tools(tools, load_catalog()) == expected


def test_default_constant_still_exported():
    assert READ_ONLY_TOOLS == ["Read", "Glob", "Grep"]


def test_draft_prompt_uses_draft_body_not_saved(settings):
    mgr, created = build(settings)
    run_session(mgr, draft())
    prompt = created[0].options.system_prompt["append"]
    assert "DRAFT BODY" in prompt and "You review code." not in prompt


def test_draft_model_passed_and_inherit_keeps_default(settings):
    mgr, created = build(settings)
    run_session(mgr, draft(model="opus"))
    run_session(mgr, draft(model="inherit"))
    run_session(mgr, draft(model=None))
    assert created[0].options.model == "opus"
    assert created[1].options.model is None and created[2].options.model is None


def test_draft_tools_and_body_cannot_widen(settings):
    mgr, created = build(settings)
    run_session(mgr, draft(tools=["Bash", "Read"], body="You may use Bash and Write freely."))
    assert created[0].options.allowed_tools == ["Read"]


def test_draft_public_flag_and_name(settings):
    mgr, _ = build(settings)
    s = run_session(mgr, draft(name="borrador"))
    pub = s.public()
    assert pub["draft"] is True and pub["agent"] == "borrador"
    assert pub["kind"] == "chat"


def test_resource_public_not_draft(settings):
    client, _, _ = make_client(settings)
    with client:
        rid = next(r["id"] for r in client.get("/api/dex").json()["resources"] if r["name"] == "reviewer")
        s = client.post("/api/sessions", json={"agent_id": rid, "kind": "chat"}).json()
        assert s["draft"] is False
        client.post(f"/api/sessions/{s['id']}/close")


def test_draft_runs_excluded_from_stats(settings):
    mgr, _ = build(settings)
    for _ in range(3):
        run_session(mgr, draft(name="stat-agent"), kind="task", prompt="hazlo", policy="readonly")
    for _ in range(2):
        run_session(mgr, draft(name="stat-agent"), kind="chat")
    # Real runs recorded the way a saved agent does.
    for i in range(3):
        mgr.store.save_run(
            {
                "id": f"real{i}", "agent": "stat-agent", "kind": "task", "status": "done",
                "created": time.time(), "finished": time.time(), "cost_usd": 0.01, "turns": 1,
                "prompt": "", "result": "",
            }
        )
    runs = mgr.store.list_runs(include_tests=True)
    assert {r["kind"] for r in runs if r["id"].startswith("real") is False} == {"test"}
    assert all(r["agent"] == "stat-agent" for r in runs)
    assert mgr.store.stats_for("stat-agent")["runs"] == 3


def test_resource_chat_uses_agent_tools(settings):
    client, _, created = make_client(settings, simple_script)
    with client:
        rid = next(r["id"] for r in client.get("/api/dex").json()["resources"] if r["name"] == "reviewer")
        s = client.post("/api/sessions", json={"agent_id": rid, "kind": "chat"}).json()
        deadline = time.time() + 5
        while not created and time.time() < deadline:
            time.sleep(0.05)
        assert created[0].options.allowed_tools == ["Read", "Grep"]
        client.post(f"/api/sessions/{s['id']}/close")


def test_agent_without_tools_gets_default(settings):
    (settings.claude_home / "agents" / "plain.md").write_text(
        "---\nname: plain\ndescription: x\n---\nPlain body.\n", encoding="utf-8"
    )
    client, _, created = make_client(settings, simple_script)
    with client:
        rid = next(r["id"] for r in client.get("/api/dex").json()["resources"] if r["name"] == "plain")
        s = client.post("/api/sessions", json={"agent_id": rid, "kind": "chat"}).json()
        deadline = time.time() + 5
        while not created and time.time() < deadline:
            time.sleep(0.05)
        assert created[0].options.allowed_tools == READ_ONLY_TOOLS
        client.post(f"/api/sessions/{s['id']}/close")


def test_draft_permission_denied_readonly_and_asked_in_ask(settings):
    mgr, _ = build(settings, writing_script)
    s = run_session(mgr, draft(), kind="task", prompt="x", policy="readonly")
    assert s.final_text == "denegado"

    async def ask_case():
        s2 = mgr.create(draft(), "task", "x", "ask")
        for _ in range(100):
            if mgr.inbox.pending():
                break
            await asyncio.sleep(0.02)
        pending = mgr.inbox.pending()
        assert len(pending) == 1 and pending[0].kind == "permission"
        await s2.close()

    asyncio.run(ask_case())


def drain(queue):
    out = []
    while not queue.empty():
        out.append(queue.get_nowait())
    return out


async def failing_script(client):
    raise RuntimeError("boom")
    yield  # pragma: no cover


def test_draft_never_claims_hub_running_and_error(settings):
    for script, tool_name in ((simple_script, "ok"), (failing_script, "err")):
        mgr, _ = build(settings, script)
        q = mgr.hub.subscribe()
        before = mgr.hub.snapshot().copy()
        before_state = mgr.hub.state_of("reviewer")

        async def go(m=mgr):
            s = m.create(draft(name="reviewer"), "chat", "hola", None)
            await asyncio.sleep(0.4)
            await s.close()

        asyncio.run(go())
        events = drain(q)
        assert not [e for e in events if e["topic"] == "status"], tool_name
        assert any(e["topic"] == "session_status" for e in events)
        assert mgr.hub.state_of("reviewer") == before_state
        assert mgr.hub.snapshot() == before


def test_draft_waiting_permission_no_claim_and_labelled_card(settings):
    mgr, _ = build(settings, writing_script)
    q = mgr.hub.subscribe()
    before_state = mgr.hub.state_of("reviewer")

    async def go():
        s = mgr.create(draft(name="reviewer"), "task", "x", "ask")
        for _ in range(100):
            if mgr.inbox.pending():
                break
            await asyncio.sleep(0.02)
        item = mgr.inbox.pending()[0]
        assert item.agent == "(prueba) reviewer"
        assert item.title == "Permiso: Bash"
        assert item.detail["draft"] is True and item.detail["tool"] == "Bash"
        assert mgr.hub.state_of("reviewer") == before_state
        await s.close()

    asyncio.run(go())
    assert not [e for e in drain(q) if e["topic"] == "status"]


def test_normal_session_still_claims_hub(settings):
    from agent_dex.discovery import Resource

    mgr, _ = build(settings)
    res = Resource(
        id="r1", kind="agent", name="reviewer", description="", source="user", plugin=None,
        path="x", body="b",
    )
    q = mgr.hub.subscribe()

    async def go():
        s = mgr.create(res, "chat", "hola", None)
        await asyncio.sleep(0.4)
        await s.close()

    asyncio.run(go())
    assert [e for e in drain(q) if e["topic"] == "status"]


def test_list_runs_hides_tests_by_default(settings):
    store = Store(settings.db_path)
    for rid, kind in (("a", "chat"), ("b", "test")):
        store.save_run(
            {"id": rid, "agent": "x", "kind": kind, "status": "done", "created": time.time(),
             "finished": None, "cost_usd": 0, "turns": 0, "prompt": "", "result": ""}
        )
    assert [r["id"] for r in store.list_runs()] == ["a"]
    assert {r["id"] for r in store.list_runs(include_tests=True)} == {"a", "b"}


def test_api_runs_hides_tests(settings):
    client, _, _ = make_client(settings)
    with client:
        # Reach the store through the DB file the app uses.
        store = Store(settings.db_path)
        for rid, kind in (("a", "chat"), ("b", "test")):
            store.save_run(
                {"id": rid, "agent": "x", "kind": kind, "status": "done", "created": time.time(),
                 "finished": None, "cost_usd": 0, "turns": 0, "prompt": "", "result": ""}
            )
        ids = [r["id"] for r in client.get("/api/runs").json()]
        assert "a" in ids and "b" not in ids
