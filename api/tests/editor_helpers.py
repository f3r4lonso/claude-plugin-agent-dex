"""Shared helpers for the AgentEditor (M8) tests. Everything lives under tmp_path."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from agent_dex.agent_editor import AgentEditor
from agent_dex.discovery import discover

CRLF_BOM = (
    "\ufeff---\r\nname: crlf\r\ndescription: Agente con CRLF\r\ntools: Read, Bash\r\n"
    "model: haiku\r\n---\r\nYou help.\r\n\r\n## Reglas\r\n- Sé breve.\r\n"
).encode()


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def make_editor(settings, skill_flags=None, clock=None) -> AgentEditor:
    kwargs = {"skill_flags": skill_flags}
    if clock is not None:
        kwargs["clock"] = clock
    return AgentEditor(settings, lambda: discover(settings.claude_home, settings.project_dir), **kwargs)


def agent_id(settings, name: str, source: str | None = None) -> str:
    for r in discover(settings.claude_home, settings.project_dir):
        if r.kind == "agent" and r.name == name and (source is None or r.source == source):
            return r.id
    raise AssertionError(f"agent {name} not discovered")


def user_agent(settings, filename: str, data: bytes) -> Path:
    path = settings.claude_home / "agents" / filename
    path.write_bytes(data)
    return path


def add_plugin_agent(settings, plugin: str = "myplug", name: str = "helper") -> Path:
    root = settings.claude_home / "plugins" / "cache" / plugin / "1.0.0"
    (root / ".claude-plugin").mkdir(parents=True)
    (root / ".claude-plugin" / "plugin.json").write_text(json.dumps({"name": plugin}), encoding="utf-8")
    (root / "agents").mkdir()
    path = root / "agents" / f"{name}.md"
    path.write_bytes(
        f"---\nname: {name}\ndescription: Helps with things\ntools: Read\n---\nI help.\n".encode()
    )
    return path


def reviewer_path(settings) -> Path:
    return settings.claude_home / "agents" / "reviewer.md"


def temp_leftovers(folder: Path) -> list[str]:
    return [p.name for p in folder.iterdir() if ".agentdex-" in p.name or p.name.endswith(".tmp")]
