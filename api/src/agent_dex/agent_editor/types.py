"""Data types of the agent-file editing engine."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class AgentDoc:
    id: str
    scope: str  # "user" | "project" | "plugin"
    editable: bool
    read_only_reason: str | None
    display_path: str
    hash: str
    mtime: float
    # keys: name, description, model, color, tools (list[str] | None; None = absent),
    # skills (list[str]), extra_keys (list[str])
    frontmatter: dict[str, Any]
    body: str
    sections: list[dict[str, Any]] = field(default_factory=list)
    managed_blocks: dict[str, str] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


@dataclass
class EditPlan:
    rendered_file: str
    hunks: list[str] = field(default_factory=list)
    changes: list[str] = field(default_factory=list)  # Spanish phrases
    risks: list[dict[str, Any]] = field(default_factory=list)  # id, text, level
    errors: list[str] = field(default_factory=list)
    needs_confirmation: bool = False
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class Version:
    id: str
    at: float
    source: str  # "studio" | "gym" | "revert" | "external"
    note: str
    hash: str
    parent: str | None
    label: str | None
    ref: str | None
    size: int


@dataclass
class Draft:
    """Editable view of an agent used for validation and risk comparison."""

    name: str = ""
    description: str = ""
    model: str | None = None
    color: str | None = None
    tools: list[str] | None = None  # None = field absent = inherits all tools
    skills: list[str] = field(default_factory=list)
    permission_mode: str | None = None
    disallowed_tools: list[str] | None = None
    extra_keys: list[str] = field(default_factory=list)  # e.g. hooks, mcpServers
    body: str = ""
    scope: str = "user"
    file_stem: str = ""
