"""POST /api/studio/agents/{id}/test-sessions (task P2): the Estudio test chat. FakeClient only."""

from __future__ import annotations

import time
from pathlib import Path

import pytest

from agent_dex.store import Store

from .conftest import HOST, make_client, simple_script, writing_script
from .editor_helpers import add_plugin_agent

URL = "/api/studio/agents/{}/test-sessions"
SAVED_BODY = "You review code."


def rid_of(c, name="reviewer"):
    return next(r["id"] for r in c.get("/api/dex").json()["resources"] if r["name"] == name and r["kind"] == "agent")


def rfile(settings) -> Path:
    return settings.claude_home / "agents" / "reviewer.md"


def snapshot(settings) -> dict:
    """Every file under claude_home and data_dir (except the sqlite store) with its bytes."""
    out = {}
    for root in (settings.claude_home, settings.data_dir):
        for p in sorted(root.rglob("*")):
            if p.is_file() and not p.name.startswith("agent-dex.sqlite3"):
                out[str(p)] = p.read_bytes()
    return out


def post(c, rid, **body):
    body.setdefault("prompt", "Revisa esto")
    body.setdefault("confirmed", True)
    return c.post(URL.format(rid), json=body)


def wait_client(created, n=1):
    deadline = time.time() + 5
    while len(created) < n and time.time() < deadline:
        time.sleep(0.02)
    assert len(created) >= n
    return created[n - 1]


def close(c, sid):
    c.post(f"/api/sessions/{sid}/close")


# ------------------------------------------------------------ confirmation


@pytest.mark.parametrize("extra", [{"confirmed": False}, {"confirmed": None}, {"confirmed": "yes"}])
def test_unconfirmed_is_400_and_creates_nothing(settings, extra):
    client, _, created = make_client(settings)
    with client:
        rid = rid_of(client)
        before = snapshot(settings)
        body = {"prompt": "hola", **extra}
        r = client.post(URL.format(rid), json=body)
        if extra["confirmed"] == "yes":
            assert r.status_code == 422
        else:
            assert r.status_code == 400
            assert r.json()["code"] == "confirmation_required"
            assert r.json()["message"] == "Confirma el coste antes de probar."
        assert client.get("/api/sessions").json() == []
        assert created == []
        assert snapshot(settings) == before


def test_missing_confirmed_is_400(settings):
    client, _, created = make_client(settings)
    with client:
        r = client.post(URL.format(rid_of(client)), json={"prompt": "hola"})
        assert r.status_code == 400 and r.json()["code"] == "confirmation_required"
        assert client.get("/api/sessions").json() == [] and created == []


# ------------------------------------------------------------ draft semantics


def test_confirmed_uses_saved_values_when_nothing_overridden(settings):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client))
        assert r.status_code == 200
        out = r.json()
        assert out["draft"] is True and out["tools"] == ["Read", "Grep"]
        assert out["max_budget_usd"] == 0.25 and out["max_turns"] == 5
        opts = wait_client(created).options
        assert SAVED_BODY in opts.system_prompt["append"]
        assert opts.model == "haiku" and opts.allowed_tools == ["Read", "Grep"]
        assert opts.max_turns == 5 and opts.max_budget_usd == 0.25
        s = client.get(f"/api/sessions/{out['session_id']}").json()
        assert s["policy"] == "ask" and s["kind"] == "chat" and s["draft"] is True
        close(client, out["session_id"])


def test_draft_body_model_tools_override_saved(settings):
    client, _, created = make_client(settings)
    with client:
        r = post(
            client,
            rid_of(client),
            body="DRAFT BODY",
            frontmatter={"model": "opus", "tools": ["Read", "Glob"], "name": "borrador"},
        )
        assert r.status_code == 200 and r.json()["tools"] == ["Read", "Glob"]
        opts = wait_client(created).options
        assert "DRAFT BODY" in opts.system_prompt["append"] and SAVED_BODY not in opts.system_prompt["append"]
        assert opts.model == "opus" and opts.allowed_tools == ["Read", "Glob"]
        assert client.get(f"/api/sessions/{r.json()['session_id']}").json()["agent"] == "borrador"
        close(client, r.json()["session_id"])


def test_partial_override_keeps_other_saved_fields(settings):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client), frontmatter={"model": "opus"})
        opts = wait_client(created).options
        assert SAVED_BODY in opts.system_prompt["append"] and opts.allowed_tools == ["Read", "Grep"]
        assert opts.model == "opus"
        close(client, r.json()["session_id"])


def test_draft_adding_bash_does_not_get_bash(settings):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client), frontmatter={"tools": ["Read", "Bash", "Write"]})
        assert r.status_code == 200 and r.json()["tools"] == ["Read"]
        assert wait_client(created).options.allowed_tools == ["Read"]
        close(client, r.json()["session_id"])


def test_tools_null_means_no_list(settings):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client), frontmatter={"tools": None})
        assert r.json()["tools"] == ["Read", "Glob", "Grep"]
        assert wait_client(created).options.allowed_tools == ["Read", "Glob", "Grep"]
        close(client, r.json()["session_id"])


def test_prompt_is_first_user_message(settings):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client), prompt="  Dime hola  ")
        c = wait_client(created)
        deadline = time.time() + 5
        while not c.prompts and time.time() < deadline:
            time.sleep(0.02)
        assert c.prompts == ["Dime hola"]
        close(client, r.json()["session_id"])


# ------------------------------------------------------------ caps


@pytest.mark.parametrize(
    ("sent", "budget", "turns"),
    [
        ({}, 0.25, 5),
        ({"max_budget_usd": 100}, 5.0, 5),
        ({"max_budget_usd": 0}, 0.01, 5),
        ({"max_budget_usd": 0.001}, 0.01, 5),
        ({"max_budget_usd": 1.5}, 1.5, 5),
        ({"max_turns": 1000}, 0.25, 25),
        ({"max_turns": 0}, 0.25, 1),
        ({"max_turns": 3}, 0.25, 3),
    ],
)
def test_caps_are_enforced(settings, sent, budget, turns):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client), **sent)
        assert r.status_code == 200
        assert r.json()["max_budget_usd"] == budget and r.json()["max_turns"] == turns
        opts = wait_client(created).options
        assert opts.max_budget_usd == budget and opts.max_turns == turns
        close(client, r.json()["session_id"])


@pytest.mark.parametrize(
    "raw",
    [
        '{"prompt":"x","confirmed":true,"max_budget_usd":NaN}',
        '{"prompt":"x","confirmed":true,"max_budget_usd":Infinity}',
        '{"prompt":"x","confirmed":true,"max_budget_usd":-1}',
        '{"prompt":"x","confirmed":true,"max_turns":-1}',
        '{"prompt":"x","confirmed":true,"max_turns":2.5}',
    ],
)
def test_bad_numbers_are_422(settings, raw):
    client, _, created = make_client(settings)
    with client:
        r = client.post(URL.format(rid_of(client)), content=raw, headers={"Content-Type": "application/json"})
        assert r.status_code == 422 and r.json()["code"] == "invalid"
        assert created == [] and client.get("/api/sessions").json() == []


# ------------------------------------------------------------ validation


@pytest.mark.parametrize("prompt", ["", "   \n\t ", "x" * 4001])
def test_prompt_length_422(settings, prompt):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client), prompt=prompt)
        assert r.status_code == 422 and r.json()["code"] == "invalid"
        assert created == [] and client.get("/api/sessions").json() == []


def test_prompt_4000_ok(settings):
    client, _, _ = make_client(settings)
    with client:
        r = post(client, rid_of(client), prompt="x" * 4000)
        assert r.status_code == 200
        close(client, r.json()["session_id"])


@pytest.mark.parametrize("name", ["a\nb", "x" * 101, "", "   ", "a\x00b", "tab\there"])
def test_draft_name_422(settings, name):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client), frontmatter={"name": name})
        assert r.status_code == 422 and r.json()["code"] == "invalid"
        assert created == [] and client.get("/api/sessions").json() == []


def test_name_100_ok(settings):
    client, _, _ = make_client(settings)
    with client:
        r = post(client, rid_of(client), frontmatter={"name": "n" * 100})
        assert r.status_code == 200
        close(client, r.json()["session_id"])


def test_unknown_keys_422(settings):
    client, _, created = make_client(settings)
    with client:
        rid = rid_of(client)
        assert post(client, rid, extra=1).status_code == 422
        assert post(client, rid, frontmatter={"permissionMode": "x"}).status_code == 422
        assert created == []


def test_unknown_agent_404(settings):
    client, _, created = make_client(settings)
    with client:
        r = post(client, "nope")
        assert r.status_code == 404 and r.json()["code"] == "not_found"
        assert created == []


# ------------------------------------------------------------ nothing written


def test_nothing_written_to_disk(settings):
    client, _, created = make_client(settings)
    with client:
        rid = rid_of(client)
        before = snapshot(settings)
        r = post(client, rid, body="DRAFT", frontmatter={"description": "otra", "model": "opus"})
        assert r.status_code == 200
        wait_client(created)
        close(client, r.json()["session_id"])
        assert snapshot(settings) == before
        assert not (settings.data_dir / "versions").exists()


def test_plugin_agent_is_testable_and_untouched(settings):
    path = add_plugin_agent(settings)
    client, _, created = make_client(settings)
    with client:
        rid = rid_of(client, "helper")
        before_bytes, before = path.read_bytes(), snapshot(settings)
        r = post(client, rid, body="PLUGIN DRAFT")
        assert r.status_code == 200 and r.json()["tools"] == ["Read"]
        assert "PLUGIN DRAFT" in wait_client(created).options.system_prompt["append"]
        close(client, r.json()["session_id"])
        assert path.read_bytes() == before_bytes and snapshot(settings) == before


# ------------------------------------------------------------ recording and hub


def test_recorded_as_test_and_not_counted(settings):
    client, _, created = make_client(settings, simple_script)
    with client:
        r = post(client, rid_of(client))
        sid = r.json()["session_id"]
        wait_client(created)
        deadline = time.time() + 5
        while client.get(f"/api/sessions/{sid}").json()["status"] != "idle" and time.time() < deadline:
            time.sleep(0.02)
        close(client, sid)
        deadline = time.time() + 5
        store = Store(settings.db_path)
        while not store.list_runs(include_tests=True) and time.time() < deadline:
            time.sleep(0.02)
        runs = store.list_runs(include_tests=True)
        assert [x["kind"] for x in runs] == ["test"] and runs[0]["agent"] == "reviewer"
        assert store.list_runs() == []
        assert store.stats_for("reviewer")["runs"] == 0
        assert client.get(f"/api/resources/{rid_of(client)}").json()["stats"]["runs"] == 0


def test_draft_does_not_touch_hub_of_saved_agent(settings):
    client, app, created = make_client(settings, writing_script)
    with client:
        hub = app.state.dex.hub
        before = hub.snapshot().copy()
        r = post(client, rid_of(client))
        wait_client(created)
        time.sleep(0.3)  # the script asks for a Bash permission; the draft must not claim the hub
        assert hub.snapshot() == before
        close(client, r.json()["session_id"])


def test_permission_card_is_labelled_draft(settings):
    client, _, created = make_client(settings, writing_script)
    with client:
        r = post(client, rid_of(client))
        wait_client(created)
        deadline = time.time() + 5
        items = []
        while not items and time.time() < deadline:
            items = client.get("/api/inbox").json() if client.get("/api/inbox").status_code == 200 else []
            time.sleep(0.05)
        assert items and items[0]["agent"] == "(prueba) reviewer"
        close(client, r.json()["session_id"])


# ------------------------------------------------------------ guard and size


def test_no_token_401(settings):
    from fastapi.testclient import TestClient

    _, app, _ = make_client(settings)
    with TestClient(app, headers=HOST) as anon:
        r = anon.post(URL.format("x"), json={"prompt": "x", "confirmed": True})
        assert r.status_code == 401


def test_body_over_1mb_413(settings):
    client, _, created = make_client(settings)
    with client:
        rid = rid_of(client)
        r = client.post(URL.format(rid), json={"prompt": "x", "confirmed": True, "body": "y" * (1024 * 1024 + 10)})
        assert r.status_code == 413 and r.json()["code"] == "too_large"
        assert created == []


def test_no_absolute_paths_in_responses(settings, tmp_path):
    client, _, _ = make_client(settings)
    with client:
        rid = rid_of(client)
        texts = [
            post(client, rid, confirmed=False).text,
            post(client, "nope").text,
            post(client, rid, prompt="").text,
        ]
        ok = post(client, rid)
        texts.append(ok.text)
        close(client, ok.json()["session_id"])
        for t in texts:
            assert str(tmp_path) not in t and str(tmp_path).replace("\\", "/") not in t


# ------------------------------------------------------------ fix round 1


@pytest.mark.parametrize("value", ["true", 1, "1", 0])
def test_confirmed_must_be_strict_bool(settings, value):
    client, _, created = make_client(settings)
    with client:
        r = client.post(URL.format(rid_of(client)), json={"prompt": "x", "confirmed": value})
        assert r.status_code == 422 and r.json()["code"] == "invalid"
        assert created == [] and client.get("/api/sessions").json() == []


def test_no_write_path_is_ever_called(settings, monkeypatch):
    import os

    from agent_dex.agent_editor.editor import AgentEditor

    def boom(*a, **k):
        raise AssertionError("the test chat must never write")

    path = rfile(settings)
    path.write_bytes(b"\xef\xbb\xbf---\r\nname: reviewer\r\ndescription: Reviews code\r\ntools: Read, Grep\r\n---\r\nYou review code.\r\n")
    client, _, created = make_client(settings)
    with client:
        rid = rid_of(client)
        before = snapshot(settings)
        for attr in ("apply", "set_managed_block", "duplicate"):
            monkeypatch.setattr(AgentEditor, attr, boom)
        monkeypatch.setattr(os, "replace", boom)
        r = post(client, rid, body="DRAFT", frontmatter={"description": "otra"})
        assert r.status_code == 200
        wait_client(created)
        close(client, r.json()["session_id"])
        time.sleep(0.2)
        assert path.read_bytes().startswith(b"\xef\xbb\xbf---\r\n")
        assert snapshot(settings) == before
        assert not (settings.data_dir / "versions").exists()


def test_send_failure_closes_created_session(settings, monkeypatch):
    from agent_dex.sessions import Session, SessionError

    def bad_send(self, text):
        raise SessionError("no")

    monkeypatch.setattr(Session, "send", bad_send)
    client, app, _ = make_client(settings)
    with client:
        r = post(client, rid_of(client))
        assert r.status_code == 422 and r.json()["code"] == "invalid"
        sessions = list(app.state.dex.sessions.sessions.values())
        assert len(sessions) == 1
        deadline = time.time() + 5
        while sessions[0].status not in ("done", "cancelled") and time.time() < deadline:
            time.sleep(0.02)
        assert sessions[0].status in ("done", "cancelled")


def live(app):
    return [s for s in app.state.dex.sessions.sessions.values() if s.status in ("starting", "running", "idle")]


def wait_closed(app, sid, client):
    close(client, sid)
    s = app.state.dex.sessions.sessions[sid]
    deadline = time.time() + 5
    while not s.done.is_set() and time.time() < deadline:
        time.sleep(0.02)
    assert s.done.is_set()


def other_agent(settings, name):
    (settings.claude_home / "agents" / f"{name}.md").write_text(
        f"---\nname: {name}\ndescription: x\n---\nBody {name}.\n", encoding="utf-8"
    )


def test_per_agent_cap_then_429(settings):
    client, app, _ = make_client(settings)
    with client:
        rid = rid_of(client)
        ids = [post(client, rid).json()["session_id"] for _ in range(3)]
        sessions_before = len(app.state.dex.sessions.sessions)
        runs_before = Store(settings.db_path).list_runs(include_tests=True)
        r = post(client, rid)
        assert r.status_code == 429
        assert r.json() == {
            "code": "too_many_tests",
            "message": "Ya hay pruebas en curso. Espera a que terminen o ciérralas.",
            "details": {"live": 3, "limit": 3},
        }
        assert len(app.state.dex.sessions.sessions) == sessions_before
        assert Store(settings.db_path).list_runs(include_tests=True) == runs_before
        assert str(settings.claude_home) not in r.text and str(settings.data_dir) not in r.text
        wait_closed(app, ids[0], client)
        again = post(client, rid)
        assert again.status_code == 200
        for sid in [*ids[1:], again.json()["session_id"]]:
            close(client, sid)


def test_global_cap_and_other_agent(settings):
    other_agent(settings, "second")
    other_agent(settings, "third")
    client, _, _ = make_client(settings)
    with client:
        a, b, c = rid_of(client), rid_of(client, "second"), rid_of(client, "third")
        ok = [post(client, a).json()["session_id"] for _ in range(3)]
        ok.append(post(client, b).json()["session_id"])  # other agent still allowed
        ok.append(post(client, b).json()["session_id"])  # global 5
        r = post(client, c)
        assert r.status_code == 429 and r.json()["details"] == {"live": 5, "limit": 5}
        assert post(client, a).status_code == 429
        for sid in ok:
            close(client, sid)


@pytest.mark.parametrize("status", ["done", "limit", "error", "cancelled"])
def test_finished_sessions_do_not_count(settings, status):
    client, app, _ = make_client(settings)
    with client:
        rid = rid_of(client)
        ids = [post(client, rid).json()["session_id"] for _ in range(3)]
        assert post(client, rid).status_code == 429
        app.state.dex.sessions.sessions[ids[0]].status = status
        r = post(client, rid)
        assert r.status_code == 200
        for sid in [*ids, r.json()["session_id"]]:
            close(client, sid)


def test_confirmation_checked_before_cap(settings):
    client, _, _ = make_client(settings)
    with client:
        rid = rid_of(client)
        ids = [post(client, rid).json()["session_id"] for _ in range(3)]
        r = post(client, rid, confirmed=False)
        assert r.status_code == 400 and r.json()["code"] == "confirmation_required"
        for sid in ids:
            close(client, sid)


def test_concurrent_requests_never_exceed_cap(settings):
    from concurrent.futures import ThreadPoolExecutor

    client, app, _ = make_client(settings)
    with client:
        rid = rid_of(client)
        post(client, rid)  # one slot used, two left
        with ThreadPoolExecutor(8) as pool:
            codes = list(pool.map(lambda _: post(client, rid).status_code, range(8)))
        assert codes.count(200) == 2 and codes.count(429) == 6
        assert len(live(app)) == 3
        for s in list(app.state.dex.sessions.sessions):
            close(client, s)


# ------------------------------------------------------------ effective model in the response

MODEL_TABLE = [
    ("haiku", "haiku"),
    ("sonnet", "sonnet"),
    ("opus", "opus"),
    ("claude-opus-4-1", "claude-opus-4-1"),
    (" opus ", "opus"),
    ("inherit", None),
    ("Opus", None),
    ("sonnet[1m]", None),
    ("", None),
    (None, None),
]


@pytest.mark.parametrize(("declared", "expected"), MODEL_TABLE)
def test_response_model_is_the_one_passed_to_the_sdk(settings, declared, expected):
    client, _, created = make_client(settings)
    with client:
        r = post(client, rid_of(client), frontmatter={"model": declared})
        assert r.status_code == 200
        out = r.json()
        assert out["model"] == expected
        assert getattr(wait_client(created).options, "model", None) == expected
        close(client, out["session_id"])


@pytest.mark.parametrize("declared", ["haiku", "inherit", None, "claude-opus-4-1"])
def test_configured_server_model_wins_in_the_response(settings, declared):
    import dataclasses

    configured = dataclasses.replace(settings, model="claude-sonnet-4-5")
    client, _, created = make_client(configured)
    with client:
        r = post(client, rid_of(client), frontmatter={"model": declared})
        out = r.json()
        assert out["model"] == "claude-sonnet-4-5"
        assert wait_client(created).options.model == "claude-sonnet-4-5"
        close(client, out["session_id"])
