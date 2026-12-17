"""POST /api/studio/agents/{id}/validate and /diff (task A3). Nothing here writes."""

from __future__ import annotations

from fastapi.testclient import TestClient

from agent_dex.agent_editor import list_versions
from agent_dex.main import create_app

from .conftest import AUTH, HOST, TOKEN
from .editor_helpers import CRLF_BOM, add_plugin_agent, make_editor, user_agent

REVIEWER = {
    "name": "reviewer",
    "description": "Reviews code",
    "model": "haiku",
    "color": None,
    "tools": ["Read", "Grep"],
    "skills": [],
}


def client(settings) -> TestClient:
    return TestClient(create_app(settings, TOKEN, static_dir=None), headers=AUTH)


def agent_id(c: TestClient, name: str) -> str:
    for it in c.get("/api/dex").json()["resources"]:
        if it["name"] == name and it["kind"] == "agent":
            return it["id"]
    raise AssertionError(name)


def reviewer_file(settings):
    return settings.claude_home / "agents" / "reviewer.md"


def reviewer_text(settings) -> str:
    return reviewer_file(settings).read_bytes().decode("utf-8")


def full_draft(settings, **fm) -> dict:
    body = reviewer_text(settings).split("---", 2)[2].lstrip("\r\n")
    return {"frontmatter": {**REVIEWER, **fm}, "body": body}


# ---------------------------------------------------------------- validate


def test_validate_unchanged_draft(settings, tmp_path):
    c = client(settings)
    r = c.post(f"/api/studio/agents/{agent_id(c, 'reviewer')}/validate", json=full_draft(settings))
    assert r.status_code == 200
    d = r.json()
    assert d["ok"] is True and d["errors"] == []
    assert d["rendered_file"] == reviewer_text(settings)
    assert set(d) == {"ok", "errors", "warnings", "rendered_file"}
    assert str(tmp_path) not in r.text


def test_validate_empty_description(settings):
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'reviewer')}/validate", json=full_draft(settings, description="")
    )
    d = r.json()
    assert r.status_code == 200 and d["ok"] is False
    assert any("descripción" in e for e in d["errors"])


def test_validate_unknown_tool_warns_with_hint(settings):
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'reviewer')}/validate",
        json=full_draft(settings, tools=["Read", "Bsh"]),
    )
    d = r.json()
    assert d["ok"] is True
    assert any("Bsh" in w and "Querías decir" in w for w in d["warnings"])


def test_validate_empty_request_is_unchanged(settings):
    c = client(settings)
    r = c.post(f"/api/studio/agents/{agent_id(c, 'reviewer')}/validate", json={})
    assert r.status_code == 200 and r.json()["rendered_file"] == reviewer_text(settings)


def test_unchanged_keys_keep_their_bytes(settings):
    original = (
        b"\xef\xbb\xbf---\r\n# keep me\r\nname: crlf\r\ndescription: Agente con CRLF\r\n"
        b"tools: Read, Bash   # trailing\r\nmodel: haiku\r\n---\r\nYou help.\r\n"
    )
    user_agent(settings, "crlf.md", original)
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'crlf')}/validate",
        json={
            "frontmatter": {
                "name": "crlf",
                "description": "Agente con CRLF",
                "model": "opus",
                "color": None,
                "tools": ["Read", "Bash"],
                "skills": [],
            },
            "body": "You help.\r\n",
        },
    )
    assert r.status_code == 200
    assert r.json()["rendered_file"].encode("utf-8") == original.replace(b"model: haiku", b"model: opus")


def test_crlf_fixture_roundtrip_is_untouched(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'crlf')}/diff",
        json={"frontmatter": {"tools": ["Read", "Bash"], "skills": [], "color": None}},
    )
    assert r.json()["changes"] == [] and r.json()["hunks"] == []


# ---------------------------------------------------------------- diff


def test_diff_add_bash(settings):
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'reviewer')}/diff",
        json=full_draft(settings, tools=["Read", "Grep", "Bash"]),
    )
    assert r.status_code == 200
    d = r.json()
    assert set(d) == {"changes", "hunks", "risks", "needs_confirmation"}
    assert "Añadiste la herramienta Bash" in d["changes"]
    assert [x["id"] for x in d["risks"]] == ["tool:Bash"]
    assert set(d["risks"][0]) == {"id", "text", "level"}
    assert d["needs_confirmation"] is True


def test_diff_description_edit_no_risk(settings):
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'reviewer')}/diff",
        json=full_draft(settings, description="Otra descripción"),
    )
    d = r.json()
    assert d["changes"] == ["Cambió la descripción"]
    assert d["risks"] == [] and d["needs_confirmation"] is False


def test_diff_name_edit_no_risk(settings):
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'reviewer')}/diff", json=full_draft(settings, name="reviewer2")
    )
    d = r.json()
    assert any(x.startswith("Cambió el nombre") for x in d["changes"]) and d["risks"] == []


def test_diff_identical_draft_is_empty(settings):
    c = client(settings)
    r = c.post(f"/api/studio/agents/{agent_id(c, 'reviewer')}/diff", json=full_draft(settings))
    assert r.json() == {"changes": [], "hunks": [], "risks": [], "needs_confirmation": False}


def test_diff_body_change(settings):
    c = client(settings)
    d = c.post(f"/api/studio/agents/{agent_id(c, 'reviewer')}/diff", json={"body": "Nuevo cuerpo.\n"}).json()
    assert "Cambiaron las instrucciones" in d["changes"]


def test_diff_against_version(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    ed = make_editor(settings)
    plan = ed.plan(rid, {"frontmatter": {"tools": ["Read", "Grep", "Bash"]}})
    ed.apply(rid, plan, ed.read(rid).hash, ["tool:Bash"], "studio")
    initial = ed.list_versions(rid)[-1]
    current = full_draft(settings, tools=["Read", "Grep", "Bash"])
    assert c.post(f"/api/studio/agents/{rid}/diff", json=current).json()["changes"] == []
    d = c.post(f"/api/studio/agents/{rid}/diff", json={**current, "against": initial.id}).json()
    assert "Añadiste la herramienta Bash" in d["changes"]
    assert [x["id"] for x in d["risks"]] == ["tool:Bash"]
    same = c.post(f"/api/studio/agents/{rid}/diff", json={**current, "against": "current"})
    assert same.json()["changes"] == []


def test_diff_unknown_version_404(settings):
    c = client(settings)
    r = c.post(f"/api/studio/agents/{agent_id(c, 'reviewer')}/diff", json={"against": "nope-version"})
    assert r.status_code == 404 and r.json()["code"] == "not_found"


# ---------------------------------------------------------------- errors


def test_unknown_agent_404(settings):
    c = client(settings)
    for route in ("validate", "diff"):
        r = c.post(f"/api/studio/agents/nope/{route}", json={})
        assert r.status_code == 404 and r.json()["code"] == "not_found"


def test_plugin_agent_403(settings):
    add_plugin_agent(settings)
    c = client(settings)
    for route in ("validate", "diff"):
        r = c.post(f"/api/studio/agents/{agent_id(c, 'helper')}/{route}", json={"body": "x\n"})
        assert r.status_code == 403 and r.json()["code"] == "read_only"


def test_broken_frontmatter_agent_422(settings):
    c = client(settings)
    for route in ("validate", "diff"):
        r = c.post(f"/api/studio/agents/{agent_id(c, 'broken')}/{route}", json={"body": "x\n"})
        assert r.status_code == 422 and r.json()["code"] == "invalid"


def test_unknown_frontmatter_key_422(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    for route in ("validate", "diff"):
        r = c.post(f"/api/studio/agents/{rid}/{route}", json={"frontmatter": {"hooks": "x"}})
        assert r.status_code == 422 and r.json()["code"] == "invalid"
    assert c.post(f"/api/studio/agents/{rid}/validate", json={"nope": 1}).status_code == 422


def test_wrong_types_422(settings):
    c = client(settings)
    r = c.post(f"/api/studio/agents/{agent_id(c, 'reviewer')}/validate", json={"body": 5})
    assert r.status_code == 422


def test_no_writes(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    before = reviewer_file(settings).read_bytes()
    for route in ("validate", "diff"):
        c.post(f"/api/studio/agents/{rid}/{route}", json=full_draft(settings, tools=["Read", "Bash"]))
    assert reviewer_file(settings).read_bytes() == before
    assert list_versions(settings, "user--reviewer") == []
    assert not (settings.data_dir / "versions").exists() or not any((settings.data_dir / "versions").iterdir())


def test_no_absolute_paths_in_responses(settings, tmp_path):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    responses = [
        c.post(f"/api/studio/agents/{rid}/{route}", json=full_draft(settings, description=""))
        for route in ("validate", "diff")
    ]
    responses.append(c.post(f"/api/studio/agents/{rid}/diff", json={"against": "zzz"}))
    responses.append(c.post(f"/api/studio/agents/{agent_id(c, 'broken')}/validate", json={}))
    assert all(str(tmp_path) not in r.text for r in responses)


# ---------------------------------------------------------------- size limit


def test_body_over_1mb_413(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    big = {"body": "a" * (1024 * 1024 + 10)}
    for route in ("validate", "diff"):
        r = c.post(f"/api/studio/agents/{rid}/{route}", json=big)
        assert r.status_code == 413 and r.json()["code"] == "too_large"


def test_body_under_limit_reaches_editor(settings):
    c = client(settings)
    r = c.post(f"/api/studio/agents/{agent_id(c, 'reviewer')}/validate", json={"body": "a" * (300 * 1024)})
    # Over the editor's 256 KB file cap: reported as a validation error, not as 413.
    assert r.status_code == 200 and r.json()["ok"] is False


def test_content_length_header_lying_small(settings):
    c = client(settings)
    payload = ('{"body": "' + "a" * (1024 * 1024 + 10) + '"}').encode()
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'reviewer')}/validate",
        content=payload,
        headers={"Content-Length": "10", "Content-Type": "application/json"},
    )
    assert r.status_code == 413 and r.json()["code"] == "too_large"


def test_content_length_header_declares_huge(settings):
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'reviewer')}/validate",
        content=b"{}",
        headers={"Content-Length": str(5 * 1024 * 1024), "Content-Type": "application/json"},
    )
    assert r.status_code == 413 and r.json()["code"] == "too_large"


# ---------------------------------------------------------------- auth


def test_routes_require_token(settings):
    c = TestClient(create_app(settings, TOKEN, static_dir=None))
    assert c.post("/api/studio/agents/x/validate", json={}, headers=HOST).status_code == 401
    assert c.post("/api/studio/agents/x/diff", json={}, headers=HOST).status_code == 401


# ---------------------------------------------------------------- line endings and duplicates (fix round 1)


def test_lf_body_on_crlf_file_renders_crlf(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'crlf')}/validate",
        json={"body": "You help.\n\n## Reglas\n- Sé muy breve.\n"},
    )
    out = r.json()["rendered_file"]
    assert out.startswith("﻿---\r\n")
    assert "\n" not in out.replace("\r\n", "")
    assert out.encode("utf-8") == CRLF_BOM.replace("Sé breve".encode(), "Sé muy breve".encode())


def test_lf_body_equal_to_crlf_body_changes_nothing(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    c = client(settings)
    r = c.post(
        f"/api/studio/agents/{agent_id(c, 'crlf')}/diff",
        json={"body": "You help.\n\n## Reglas\n- Sé breve.\n"},
    )
    assert r.json() == {"changes": [], "hunks": [], "risks": [], "needs_confirmation": False}


def test_duplicates_in_tools_and_skills_are_removed(settings):
    c = client(settings)
    rid = agent_id(c, "reviewer")
    r = c.post(
        f"/api/studio/agents/{rid}/diff",
        json={"frontmatter": {"tools": ["Read", "Grep", "Bash", "Bash"], "skills": ["a", "b", "a"]}},
    )
    changes = r.json()["changes"]
    assert changes.count("Añadiste la herramienta Bash") == 1
    assert changes.count("Añadiste la skill a") == 1
    text = c.post(
        f"/api/studio/agents/{rid}/validate",
        json={"frontmatter": {"tools": ["Read", "Grep", "Bash", "Bash"], "skills": ["a", "b", "a"]}},
    ).json()["rendered_file"]
    assert "Bash, Bash" not in text and text.count("- a") <= 1
