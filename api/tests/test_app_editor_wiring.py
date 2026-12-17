from __future__ import annotations

from agent_dex.agent_editor import AgentEditor

from .conftest import make_client


def test_state_exposes_editor_and_reads_through_app_resources(settings):
    _, app, _ = make_client(settings)
    state = app.state.dex
    assert isinstance(state.editor, AgentEditor)
    rid = next(r.id for r in state.resources() if r.name == "reviewer")
    assert state.editor.read(rid).editable is True


def test_new_agent_visible_to_editor_after_rescan(settings):
    _, app, _ = make_client(settings)
    state = app.state.dex
    state.resources()
    (settings.claude_home / "agents" / "fresh.md").write_text(
        "---\nname: fresh\ndescription: new\n---\nbody", encoding="utf-8"
    )
    state._cache = None  # same invalidation the capture/release routes use
    rid = next(r.id for r in state.resources() if r.name == "fresh")
    assert state.editor.read(rid) is not None


def test_skill_flags(settings):
    _, app, _ = make_client(settings)
    state = app.state.dex
    flags = state.skill_flags
    skills = settings.claude_home / "skills"
    (skills / "risky").mkdir()
    (skills / "risky" / "SKILL.md").write_text("---\nname: risky\ndescription: r\n---\nx", encoding="utf-8")
    (skills / "risky" / "run.py").write_text("print(1)", encoding="utf-8")
    (skills / "hooked").mkdir()
    (skills / "hooked" / "SKILL.md").write_text(
        "---\nname: hooked\ndescription: h\nhooks:\n  PreToolUse: []\n---\nx", encoding="utf-8"
    )
    state._cache = None
    assert flags("risky") is True
    assert flags("hooked") is True
    assert flags("demo-skill") is False
    assert flags("nope") is False


def test_dex_items_have_scope_and_editable_and_old_keys(settings):
    client, _, _ = make_client(settings)
    items = client.get("/api/dex").json()["resources"]
    old = {"id", "kind", "name", "description", "source", "plugin", "path", "model", "tools",
           "valid", "error", "archetype", "hobby", "clients"}
    for item in items:
        assert old <= item.keys() and {"scope", "editable", "read_only_reason"} <= item.keys()
    skill = next(i for i in items if i["kind"] == "skill")
    assert skill["editable"] is False
