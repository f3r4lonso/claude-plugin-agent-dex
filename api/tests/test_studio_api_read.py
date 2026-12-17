from __future__ import annotations

import hashlib

from fastapi.testclient import TestClient

from agent_dex.main import create_app

from .conftest import AUTH, HOST, TOKEN

ALLOWED_GRANTS = {"files", "commands", "network", "external", "none"}


def client(settings) -> TestClient:
    return TestClient(create_app(settings, TOKEN, static_dir=None), headers=AUTH)


def agent_id(c: TestClient, name: str) -> str:
    for it in c.get("/api/dex").json()["resources"]:
        if it["name"] == name and it["kind"] == "agent":
            return it["id"]
    raise AssertionError(name)


def test_read_user_agent(settings, tmp_path):
    c = client(settings)
    r = c.get(f"/api/studio/agents/{agent_id(c, 'reviewer')}")
    assert r.status_code == 200
    d = r.json()
    raw = (settings.claude_home / "agents" / "reviewer.md").read_bytes()
    assert d["hash"] == hashlib.sha256(raw).hexdigest() and len(d["hash"]) == 64
    assert d["scope"] == "user" and d["editable"] is True and d["read_only_reason"] is None
    assert d["display_path"].startswith("~") or "/" not in d["display_path"]
    assert str(tmp_path) not in r.text
    fm = d["frontmatter"]
    assert fm["name"] == "reviewer" and fm["model"] == "haiku" and fm["tools"] == ["Read", "Grep"]
    assert set(fm) == {"name", "description", "model", "color", "tools", "skills", "extra_keys"}
    assert "You review code." in d["body"]
    assert isinstance(d["mtime"], float)
    for k in ("sections", "managed_blocks", "warnings"):
        assert k in d


def test_tools_null_when_absent(settings):
    (settings.claude_home / "agents" / "open.md").write_text(
        "---\nname: open\ndescription: x\n---\nb\n", encoding="utf-8"
    )
    c = client(settings)
    d = c.get(f"/api/studio/agents/{agent_id(c, 'open')}").json()
    assert d["frontmatter"]["tools"] is None


def test_plugin_agent_is_read_only(settings):
    p = settings.claude_home / "plugins" / "cache" / "mkt" / "acme" / "1.0.0"
    (p / ".claude-plugin").mkdir(parents=True)
    (p / ".claude-plugin" / "plugin.json").write_text('{"name":"acme"}', encoding="utf-8")
    (p / "agents").mkdir()
    (p / "agents" / "helper.md").write_text("---\nname: helper\ndescription: h\n---\nb", encoding="utf-8")
    c = client(settings)
    d = c.get(f"/api/studio/agents/{agent_id(c, 'helper')}").json()
    assert d["scope"] == "plugin" and d["editable"] is False and d["read_only_reason"]


def test_broken_frontmatter_returns_text_and_warning(settings):
    c = client(settings)
    r = c.get(f"/api/studio/agents/{agent_id(c, 'broken')}")
    assert r.status_code == 200
    d = r.json()
    assert d["warnings"]
    assert "body" in d["body"] or "unclosed" in d["body"]


def test_unknown_id_404(settings):
    r = client(settings).get("/api/studio/agents/nope")
    assert r.status_code == 404 and r.json()["code"] == "not_found"


def test_oversize_file_413(settings):
    big = settings.claude_home / "agents" / "big.md"
    big.write_text("---\nname: big\ndescription: x\n---\n" + "a" * (600 * 1024), encoding="utf-8")
    c = client(settings)
    r = c.get(f"/api/studio/agents/{agent_id(c, 'big')}")
    assert r.status_code == 413 and r.json()["code"] == "too_large"


def test_catalog_shape(settings):
    r = client(settings).get("/api/studio/catalog")
    assert r.status_code == 200
    d = r.json()
    for k in ("verified_on", "sources", "tools", "models", "colors", "permission_modes", "name_rule", "mcp_rule", "fields"):
        assert k in d
    assert d["tools"]
    for t in d["tools"]:
        assert set(t) == {"name", "risk", "grants", "readonly"}
        assert t["risk"].strip() and t["grants"] in ALLOWED_GRANTS
    assert all(m["status"] == "verified" for m in d["permission_modes"])
    assert "skill_fields" not in d and "scopes" not in d


def test_routes_require_token(settings):
    c = TestClient(create_app(settings, TOKEN, static_dir=None))
    assert c.get("/api/studio/catalog", headers=HOST).status_code == 401
    assert c.get("/api/studio/agents/x", headers=HOST).status_code == 401
