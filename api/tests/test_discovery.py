from agent_dex.discovery import discover

from .conftest import make_client


def test_discovers_agents_and_skills_and_flags_invalid(settings):
    found = {(r.kind, r.name): r for r in discover(settings.claude_home, settings.project_dir)}
    assert ("agent", "reviewer") in found
    assert ("skill", "demo-skill") in found
    reviewer = found[("agent", "reviewer")]
    assert reviewer.tools == ["Read", "Grep"]
    assert reviewer.model == "haiku"
    assert reviewer.body == "You review code."
    broken = found[("agent", "broken")]
    assert broken.valid is False and broken.error


def test_project_resources_and_plugin_dedupe(settings):
    proj = settings.project_dir / ".claude" / "agents"
    proj.mkdir(parents=True)
    (proj / "local.md").write_text("---\nname: local\ndescription: x\n---\nbody", encoding="utf-8")
    for version in ("1.0.0", "1.1.0"):
        d = settings.claude_home / "plugins" / "cache" / "mkt" / "acme" / version
        (d / ".claude-plugin").mkdir(parents=True)
        (d / ".claude-plugin" / "plugin.json").write_text('{"name":"acme"}', encoding="utf-8")
        (d / "agents").mkdir()
        (d / "agents" / "helper.md").write_text("---\nname: helper\ndescription: h\n---\nb", encoding="utf-8")
    found = discover(settings.claude_home, settings.project_dir)
    assert [r.source for r in found if r.name == "local"] == ["project"]
    helpers = [r for r in found if r.name == "helper"]
    assert len(helpers) == 1 and helpers[0].plugin == "acme"


def test_dex_endpoint_does_not_leak_body_in_list(settings):
    client, _, _ = make_client(settings)
    data = client.get("/api/dex").json()
    assert data["counts"] == {"agents": 2, "skills": 1}
    assert all("body" not in r for r in data["resources"])
    rid = next(r["id"] for r in data["resources"] if r["name"] == "reviewer")
    detail = client.get(f"/api/resources/{rid}").json()
    assert detail["body"] == "You review code."
    assert detail["stats"]["runs"] == 0


def _by_name(settings, kind, name):
    return next(r for r in discover(settings.claude_home, settings.project_dir) if (r.kind, r.name) == (kind, name))


def test_public_exposes_scope_and_editable_for_user_agent_and_skill(settings):
    user = _by_name(settings, "agent", "reviewer").public()
    assert user["scope"] == "user" and user["editable"] is True and user["read_only_reason"] is None
    assert user["source"] == "user" and user["clients"] == ["claude"]
    skill = _by_name(settings, "skill", "demo-skill").public()
    assert skill["scope"] == "user" and skill["editable"] is False and skill["read_only_reason"]


def test_public_editable_for_project_and_plugin_agents(settings):
    proj = settings.project_dir / ".claude" / "agents"
    proj.mkdir(parents=True)
    (proj / "local.md").write_text("---\nname: local\ndescription: x\n---\nbody", encoding="utf-8")
    d = settings.claude_home / "plugins" / "cache" / "mkt" / "acme" / "1.0.0"
    (d / ".claude-plugin").mkdir(parents=True)
    (d / ".claude-plugin" / "plugin.json").write_text('{"name":"acme"}', encoding="utf-8")
    (d / "agents").mkdir()
    (d / "agents" / "helper.md").write_text("---\nname: helper\ndescription: h\n---\nb", encoding="utf-8")
    local = _by_name(settings, "agent", "local").public()
    assert local["scope"] == "project" and local["editable"] is True and local["read_only_reason"] is None
    helper = _by_name(settings, "agent", "helper").public()
    assert helper["scope"] == "plugin" and helper["editable"] is False
    assert "plugin" in helper["read_only_reason"]


def test_parse_tolerates_bom_and_crlf(settings):
    raw = "---\r\nname: bommy\r\ndescription: With BOM\r\ntools: Read, Grep\r\n---\r\nBody here.\r\n"
    path = settings.claude_home / "agents" / "bommy.md"
    path.write_bytes(b"\xef\xbb\xbf" + raw.encode("utf-8"))
    r = _by_name(settings, "agent", "bommy")
    assert r.description == "With BOM" and r.tools == ["Read", "Grep"] and r.valid
    assert r.body == "Body here."
    assert path.read_bytes().startswith(b"\xef\xbb\xbf")
