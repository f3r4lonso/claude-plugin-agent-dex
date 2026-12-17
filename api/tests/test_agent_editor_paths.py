from __future__ import annotations

from pathlib import Path

import pytest

from agent_dex.agent_editor import PathNotAllowed
from agent_dex.agent_editor.paths import (
    allowed_roots,
    display_path,
    is_editable,
    resolve_agent_path,
    scope_of,
)
from agent_dex.config import Settings
from agent_dex.discovery import Resource


def make_resource(path: Path | str, *, kind: str = "agent", source: str = "user", plugin: str | None = None) -> Resource:
    return Resource(
        id="r1",
        kind=kind,
        name="x",
        description="",
        source=source,
        plugin=plugin,
        path=str(path),
    )


def test_path_inside_user_root_is_accepted(settings: Settings) -> None:
    res = make_resource(settings.claude_home / "agents" / "reviewer.md")
    assert resolve_agent_path(res, settings) == (settings.claude_home / "agents" / "reviewer.md").resolve()


def test_path_inside_project_root_is_accepted(settings: Settings) -> None:
    root = settings.project_dir / ".claude" / "agents"
    root.mkdir(parents=True)
    res = make_resource(root / "p.md", source="project")
    assert resolve_agent_path(res, settings) == (root / "p.md").resolve()


def test_dotdot_traversal_is_rejected(settings: Settings) -> None:
    outside = settings.claude_home / "agents" / ".." / "skills" / "x.md"
    with pytest.raises(PathNotAllowed):
        resolve_agent_path(make_resource(outside), settings)


def test_path_outside_roots_is_rejected(settings: Settings, tmp_path: Path) -> None:
    with pytest.raises(PathNotAllowed):
        resolve_agent_path(make_resource(tmp_path / "other" / "a.md"), settings)


def test_symlink_escaping_roots_is_rejected(settings: Settings, tmp_path: Path) -> None:
    target_dir = tmp_path / "elsewhere"
    target_dir.mkdir()
    (target_dir / "secret.md").write_text("x", encoding="utf-8")
    link = settings.claude_home / "agents" / "link.md"
    try:
        link.symlink_to(target_dir / "secret.md")
    except (OSError, NotImplementedError, PermissionError):
        pytest.skip("symlinks cannot be created on this system")
    with pytest.raises(PathNotAllowed):
        resolve_agent_path(make_resource(link), settings)


def test_plugin_resource_is_read_only(settings: Settings, tmp_path: Path) -> None:
    plugin_file = tmp_path / "plugins" / "p" / "agents" / "a.md"
    res = make_resource(plugin_file, source="plugin", plugin="p")
    editable, reason = is_editable(res)
    assert editable is False
    assert reason == "Este agente viene de un plugin y no se puede cambiar. Duplícalo para editarlo."
    with pytest.raises(PathNotAllowed):
        resolve_agent_path(res, settings)


def test_skill_is_not_editable(settings: Settings) -> None:
    res = make_resource(settings.claude_home / "skills" / "demo-skill" / "SKILL.md", kind="skill")
    editable, reason = is_editable(res)
    assert editable is False
    assert reason
    with pytest.raises(PathNotAllowed):
        resolve_agent_path(res, settings)


def test_user_and_project_agents_are_editable() -> None:
    assert is_editable(make_resource("a.md", source="user")) == (True, None)
    assert is_editable(make_resource("a.md", source="project")) == (True, None)


def test_scope_of_returns_source() -> None:
    assert scope_of(make_resource("a.md", source="project")) == "project"


@pytest.mark.parametrize("name", ["CON.md", "nul.md", "COM1.md", "LPT9.md", "a:b.md", "a<b.md", 'a"b.md',
                                  "a|b.md", "a?b.md", "a*b.md", "agent.md.", "agent.md ", "notes.txt",
                                  "noext", ".hidden.md"])
def test_invalid_file_names_are_rejected(settings: Settings, name: str) -> None:
    res = make_resource(str(settings.claude_home / "agents") + "/" + name)
    with pytest.raises(PathNotAllowed):
        resolve_agent_path(res, settings)


def test_allowed_roots_exclude_plugins(settings: Settings) -> None:
    roots = allowed_roots(settings)
    assert roots == [
        (settings.claude_home / "agents").resolve(),
        (settings.project_dir / ".claude" / "agents").resolve(),
    ]
    assert all("plugins" not in r.parts for r in roots)


def test_display_path_replaces_home(settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))
    shown = display_path(tmp_path / "claude" / "agents" / "a.md", settings)
    assert shown.startswith("~")
    assert str(tmp_path) not in shown
    assert shown.endswith("a.md")
