"""Parse agent-file text into the views the editor needs (Draft, frontmatter dict)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from agent_dex.agent_editor.body import get_block, set_block
from agent_dex.agent_editor.errors import InvalidAgent
from agent_dex.agent_editor.frontmatter import Parts, parse_values, split
from agent_dex.agent_editor.risk import _split_entries
from agent_dex.agent_editor.types import Draft

FORM_KEYS = ("name", "description", "model", "color", "tools", "skills")

UNCLOSED_MSG = "El encabezado del archivo no está cerrado; arréglalo en modo avanzado."


@dataclass
class Parsed:
    parts: Parts
    values: dict[str, Any]
    draft: Draft


def _text(value: Any) -> str:
    if value is None:
        return ""
    return value if isinstance(value, str) else str(value)


def _optional_text(value: Any) -> str | None:
    if value is None:
        return None
    return _text(value)


def as_list(value: Any) -> list[str] | None:
    """YAML list or comma-separated text as a list of stripped entries; None stays None."""
    if value is None:
        return None
    if isinstance(value, str):
        return _split_entries([value])
    if isinstance(value, list):
        return [s for s in (_text(v).strip() for v in value if v is not None) if s]
    return [_text(value).strip()]


def tool_list(value: Any) -> list[Any] | None:
    """Like `as_list`, but non-string entries are kept as they are so validate reports them."""
    if value is None or isinstance(value, str):
        return as_list(value)
    items = value if isinstance(value, list) else [value]
    out: list[Any] = []
    for item in items:
        if item is None:
            continue
        if isinstance(item, str):
            if item.strip():
                out.append(item.strip())
        else:
            out.append(item)
    return out


def parse_text(text: str, scope: str, file_stem: str) -> Parsed:
    """Split and parse a whole file; raises InvalidAgent when the header is broken."""
    parts = split(text)
    if parts.invalid:
        raise InvalidAgent(UNCLOSED_MSG)
    raw = parse_values(parts)
    values = {_text(k): v for k, v in raw.items()}
    draft = Draft(
        name=_text(values.get("name")).strip(),
        description=_text(values.get("description")),
        model=_optional_text(values.get("model")),
        color=_optional_text(values.get("color")),
        tools=tool_list(values.get("tools")) if "tools" in values else None,
        skills=as_list(values.get("skills")) or [],
        permission_mode=_optional_text(values.get("permissionMode")),
        disallowed_tools=as_list(values.get("disallowedTools")) if "disallowedTools" in values else None,
        extra_keys=[k for k in values if k not in FORM_KEYS],
        body=parts.body,
        scope=scope,
        file_stem=file_stem,
    )
    return Parsed(parts, values, draft)


def frontmatter_view(draft: Draft) -> dict[str, Any]:
    return {
        "name": draft.name,
        "description": draft.description,
        "model": draft.model,
        "color": draft.color,
        "tools": [t if isinstance(t, str) else str(t) for t in draft.tools] if draft.tools is not None else None,
        "skills": list(draft.skills),
        "extra_keys": list(draft.extra_keys),
    }


def empty_frontmatter_view() -> dict[str, Any]:
    return frontmatter_view(Draft())


BASELINE_TOOLS = ["Read"]


def baseline_draft(name: str, scope: str, file_stem: str) -> Draft:
    """Cautious "no power" stand-in: unparseable current files and scope-widening copies.

    An empty list now means "inherits everything" (as in Claude Code), so the
    baseline restricts to `Read`, which grants nothing under the risk rules: every
    granting tool, an absent/empty tool list, any non-default permission mode,
    extra key or skill with scripts in the other draft is reported as a risk.
    """
    return Draft(name=name, tools=list(BASELINE_TOOLS), scope=scope, file_stem=file_stem)


def lessons_and_rest(body: str) -> tuple[str | None, str]:
    """(lessons block text or None, body without the block). Damaged markers: (None, body)."""
    try:
        return get_block(body, "lessons"), set_block(body, "lessons", None)
    except InvalidAgent:
        return None, body
