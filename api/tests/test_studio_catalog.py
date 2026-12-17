import json
import re
from importlib import resources

GRANTS = {"none", "files", "commands", "network", "external"}
STATUSES = {"verified", "observed_only"}


def load_catalog() -> dict:
    text = resources.files("agent_dex").joinpath("data/studio_catalog.json").read_text(encoding="utf-8")
    return json.loads(text)


def test_catalog_has_date_and_sources():
    cat = load_catalog()
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", cat["verified_on"])
    assert cat["sources"] and all(s.startswith("https://") for s in cat["sources"])


def test_tools_have_spanish_risk_and_valid_grants():
    cat = load_catalog()
    names = {t["name"] for t in cat["tools"]}
    for required in ["Read", "Grep", "Glob", "Edit", "Write", "NotebookEdit", "Bash", "WebFetch",
                     "WebSearch", "Agent", "TodoWrite"]:
        assert required in names
    for tool in cat["tools"]:
        assert tool["risk"].strip()
        assert tool["grants"] in GRANTS
        assert isinstance(tool["readonly"], bool)
    assert cat["mcp_rule"]["pattern"] == "mcp__*"
    assert cat["mcp_rule"]["grants"] == "external"


def test_fields_have_valid_status():
    cat = load_catalog()
    assert cat["fields"]
    for field in cat["fields"]:
        assert field["name"] and field["status"] in STATUSES and field["notes"].strip()
    names = {f["name"] for f in cat["fields"]}
    assert {"name", "description", "tools", "disallowedTools", "model", "color", "permissionMode",
            "skills", "mcpServers", "hooks"} <= names


def test_permission_modes_are_verified_and_described():
    cat = load_catalog()
    assert cat["permission_modes"]
    for mode in cat["permission_modes"]:
        assert mode["status"] == "verified"
        assert mode["description"].strip()


def test_models_colors_name_rule_scopes():
    cat = load_catalog()
    assert {"sonnet", "opus", "haiku", "inherit"} <= set(cat["models"]["aliases"])
    assert re.fullmatch(cat["models"]["id_pattern"], "claude-sonnet-5-5")
    assert cat["colors"]
    assert re.fullmatch(cat["name_rule"]["pattern"], "code-reviewer")
    assert not re.fullmatch(cat["name_rule"]["pattern"], "Bad:Name")
    assert cat["scopes"]["agents"]
