"""Safe path handling for the agent-file editing engine.

The client never sends paths: the server maps a resource id to a path and must
prove that the (symlink-resolved) path lies inside an allowed root. Only the
user and project `agents` folders are roots; plugin folders never are.
"""

from __future__ import annotations

import re
from pathlib import Path

from agent_dex.agent_editor.errors import PathNotAllowed
from agent_dex.config import Settings
from agent_dex.discovery import Resource

PLUGIN_READ_ONLY_REASON = "Este agente viene de un plugin y no se puede cambiar. Duplícalo para editarlo."
SKILL_NOT_EDITABLE_REASON = "Las habilidades no se editan desde aquí."

_INVALID_CHARS = re.compile(r'[<>:"|?*\x00-\x1f]')
_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}


def allowed_roots(settings: Settings) -> list[Path]:
    """Resolved folders where agent files may be edited (user, then project)."""
    return [
        (settings.claude_home / "agents").resolve(strict=False),
        (settings.project_dir / ".claude" / "agents").resolve(strict=False),
    ]


def scope_of(resource: Resource) -> str:
    return resource.source


def is_editable(resource: Resource) -> tuple[bool, str | None]:
    if resource.kind != "agent":
        return False, SKILL_NOT_EDITABLE_REASON
    if resource.source == "plugin":
        return False, PLUGIN_READ_ONLY_REASON
    if resource.source in ("user", "project"):
        return True, None
    return False, PathNotAllowed.message


def _valid_part(part: str, *, is_file: bool) -> bool:
    if not part or part in (".", "..") or part.startswith("."):
        return False
    if part.endswith((".", " ")) or _INVALID_CHARS.search(part):
        return False
    if part.split(".", 1)[0].upper() in _RESERVED:
        return False
    return not is_file or part.lower().endswith(".md")


def resolve_agent_path(resource: Resource, settings: Settings) -> Path:
    """Return the real path of an editable agent file or raise PathNotAllowed."""
    if resource.kind != "agent" or resource.source not in ("user", "project"):
        raise PathNotAllowed()
    raw_name = re.split(r"[\\/]", resource.path)[-1]
    if not _valid_part(raw_name, is_file=True):
        raise PathNotAllowed()
    try:
        resolved = Path(resource.path).resolve(strict=False)
    except (OSError, RuntimeError, ValueError) as exc:
        raise PathNotAllowed() from exc
    for root in allowed_roots(settings):
        if not resolved.is_relative_to(root):
            continue
        parts = resolved.relative_to(root).parts
        if parts and all(_valid_part(p, is_file=i == len(parts) - 1) for i, p in enumerate(parts)):
            return resolved
    raise PathNotAllowed()


def display_path(path: Path, settings: Settings) -> str:
    """Printable path without the user's home directory (safe for API errors)."""
    p = Path(path)
    try:
        return "~/" + p.relative_to(Path.home()).as_posix() if p != Path.home() else "~"
    except ValueError:
        pass
    try:
        return "<project>/" + p.relative_to(settings.project_dir).as_posix()
    except ValueError:
        return p.name
