"""Validation (design 3.6) and power-increase risk detection (design 3.9).

User-facing messages are Spanish. Secret messages name the kind of secret and
never echo the matched text.
"""

from __future__ import annotations

import difflib
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from agent_dex.agent_editor.types import Draft

MAX_FILE_BYTES = 256 * 1024
MAX_DESCRIPTION = 1024


@dataclass
class Issue:
    code: str
    field: str
    message: str
    level: str  # "error" | "warning"


@dataclass
class ValidationResult:
    errors: list[Issue] = field(default_factory=list)
    warnings: list[Issue] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors


@dataclass
class Risk:
    id: str
    text: str
    level: str  # "normal" | "high" | "extreme"


# (kind shown to the user, pattern). Generic patterns only.
_SECRET_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    # Left boundary keeps hyphenated slugs ("risk-free-...") from matching.
    ("api key", re.compile(r"(?<![A-Za-z0-9])sk-[\w-]{20,}")),
    ("AWS key", re.compile(r"(?<![A-Za-z0-9])AKIA[0-9A-Z]{16}")),
    ("GitHub token", re.compile(r"(?<![A-Za-z0-9])gh[pousr]_[A-Za-z0-9]{30,}")),
    ("Slack token", re.compile(r"(?<![A-Za-z0-9])xox[baprs]-[A-Za-z0-9-]{10,}")),
    ("private key", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("bearer token", re.compile(r"(?<![A-Za-z0-9])Bearer [A-Za-z0-9._~+/=-]{25,}")),
    ("JWT", re.compile(r"(?<![A-Za-z0-9])eyJ[\w-]+\.[\w-]+\.[\w-]+")),
    # A user name followed by a separator, whitespace, quote/bracket or end of text.
    ("personal path", re.compile(r"[A-Za-z]:\\Users\\[^\\\s\"'`<>|]+")),
    ("personal path (Linux)", re.compile(r"(?<![\w.:-])/home/[^/\s]+(?=[/\s\"'`)\],;]|$)")),
    ("personal path (macOS)", re.compile(r"(?<![\w.:-])/Users/[^/\s]+(?=[/\s\"'`)\],;]|$)")),
]

_FILTERED = re.compile(r"^([^(]+)\(.*\)$")


def _base(tool: str) -> str:
    m = _FILTERED.match(tool.strip())
    return m.group(1).strip() if m else tool.strip()


def _split_entries(items: list[str]) -> list[str]:
    """Split comma-joined entries (outside parentheses), strip, drop empties."""
    out: list[str] = []
    for item in items:
        depth, cur = 0, ""
        for ch in item:
            if ch == "(":
                depth += 1
            elif ch == ")":
                depth = max(0, depth - 1)
            if ch == "," and depth == 0:
                out.append(cur)
                cur = ""
            else:
                cur += ch
        out.append(cur)
    return [e.strip() for e in out if e.strip()]


def _canon_tool(entry: str, catalog: dict[str, Any]) -> str:
    """Canonical spelling of a tool entry: known names case-fold to the catalog name."""
    entry = entry.strip()
    base = _base(entry)
    if base.casefold().startswith("mcp__"):
        return entry
    for t in catalog["tools"]:
        if t["name"].casefold() == base.casefold():
            return t["name"] + entry[len(base):]
    return entry


def _string_entries(items: list[Any]) -> list[str]:
    """Comma-split, stripped string entries; non-string entries are ignored here."""
    return _split_entries([i for i in items if isinstance(i, str)])


def _norm_tools(items: list[Any] | None, catalog: dict[str, Any]) -> list[str] | None:
    """Normalised tool list; None means 'inherits all'.

    Claude Code treats an absent, empty or blank `tools` value as inheriting every
    tool, so an empty list (or one with only blank entries) and `*` also mean None.
    Non-string entries are a validation error; they never make a list "restricted".
    """
    if items is None:
        return None
    entries = _string_entries(items)
    if not entries or "*" in entries:
        return None
    return [_canon_tool(e, catalog) for e in entries]


def _norm_mode(mode: str | None, catalog: dict[str, Any]) -> str:
    """Canonical permission mode name; absent means 'default'."""
    text = (mode or "").strip()
    if not text:
        return "default"
    for m in catalog["permission_modes"]:
        if m["name"].casefold() == text.casefold():
            return m["name"]
    return text


_EXTRA_KEYS = {"hooks": "hooks", "mcpservers": "mcpServers"}


def _norm_extra(keys: list[str]) -> set[str]:
    return {_EXTRA_KEYS[k.strip().casefold()] for k in keys if k.strip().casefold() in _EXTRA_KEYS}


def _scan_secrets(text: str) -> list[str]:
    return [kind for kind, pat in _SECRET_PATTERNS if pat.search(text)]


def _scope_label(scope: str) -> str:
    return "tu proyecto" if scope == "project" else "tu carpeta de usuario"


def validate(
    draft: Draft,
    siblings: list[tuple[str, str]],
    catalog: dict[str, Any],
    original_name: str | None = None,
) -> ValidationResult:
    res = ValidationResult()

    def err(code: str, fld: str, msg: str) -> None:
        res.errors.append(Issue(code, fld, msg, "error"))

    def warn(code: str, fld: str, msg: str) -> None:
        res.warnings.append(Issue(code, fld, msg, "warning"))

    name = draft.name.strip()
    if not name:
        err("name_missing", "name", "Falta el nombre: cada agente necesita uno.")
    else:
        rule = catalog["name_rule"]
        if not re.fullmatch(rule["pattern"], name):
            err("name_invalid", "name", f"El nombre '{name}' no es válido: {rule['verified_text']}")
        elif not re.fullmatch(rule["studio_recommended_pattern"], name):
            if original_name is None or name != original_name:
                err("name_format", "name", "Usa solo minúsculas, números y guiones.")
            else:
                warn("name_format", "name", "Usa solo minúsculas, números y guiones.")
        for sib_name, sib_scope in siblings:
            if sib_name != name:
                continue
            if sib_scope == draft.scope:
                err("name_taken", "name", f"Ya existe un agente '{name}' en {_scope_label(draft.scope)}.")
            else:
                other = "el proyecto" if sib_scope == "project" else "tu carpeta de usuario"
                warn("name_shadow", "name", f"Hay otro '{name}' en {other}; uno tapará al otro.")

    if not draft.description.strip():
        err(
            "description_missing",
            "description",
            "Falta la descripción: sin ella Claude no sabrá cuándo usar este agente.",
        )
    elif len(draft.description) > MAX_DESCRIPTION:
        warn("description_long", "description", "La descripción supera los 1.024 caracteres; es demasiado larga.")

    known_tools = {t["name"] for t in catalog["tools"]}
    if draft.tools is not None and any(not isinstance(t, str) for t in draft.tools):
        err("tools_invalid", "tools", "Cada herramienta de la lista debe ser texto (por ejemplo, Read).")
    if draft.tools is None or not _string_entries(draft.tools):
        warn("tools_absent", "tools", "Sin lista de herramientas, este agente puede usar todas.")
    else:
        for tool in _string_entries(draft.tools):
            if tool.startswith("mcp__") or _base(tool) in known_tools:
                continue
            close = difflib.get_close_matches(_base(tool), sorted(known_tools), n=1)
            hint = f" ¿Querías decir '{close[0]}'?" if close else ""
            warn("tool_unknown", "tools", f"No conozco la herramienta '{tool}'.{hint}")

    if draft.model:
        models = catalog["models"]
        if draft.model not in models["aliases"] and not re.fullmatch(models["id_pattern"], draft.model):
            warn("model_unknown", "model", "Ese modelo no está en la lista; se guardará igual.")
    if draft.color and draft.color not in catalog["colors"]:
        warn("color_unknown", "color", f"No conozco el color '{draft.color}'.")
    if draft.permission_mode is not None:
        modes = {m["name"] for m in catalog["permission_modes"]}
        if draft.permission_mode not in modes:
            err(
                "permission_mode_unknown",
                "permissionMode",
                f"El modo de permisos '{draft.permission_mode}' no existe.",
            )

    texts = {"name": draft.name, "description": draft.description, "body": draft.body}
    size = sum(len(t.encode("utf-8")) for t in texts.values())
    for items in (draft.tools, draft.skills, draft.disallowed_tools):
        size += sum(len(str(t).encode("utf-8")) for t in items or [])
    if size > MAX_FILE_BYTES:
        err("too_large", "body", "El archivo supera los 256 KB; recórtalo antes de guardar.")

    for fld, text in texts.items():
        for kind in _scan_secrets(text):
            err("secret", fld, f"Parece que hay una clave en el texto ({kind}). Quítala antes de guardar.")
    return res


def _tool_grant(tool: str, catalog: dict[str, Any]) -> str:
    if tool.casefold().startswith("mcp__"):
        return catalog["mcp_rule"]["grants"]
    for t in catalog["tools"]:
        if t["name"] == _base(tool):
            # Reading files grants nothing new; only writing does.
            return "none" if t["grants"] == "files" and t["readonly"] else t["grants"]
    return "none"


def _covered(entry: str, old_tools: list[str]) -> bool:
    """True when the old list already granted at least what `entry` grants."""
    if entry in old_tools:
        return True
    return _base(entry) in old_tools and entry != _base(entry)


_GRANT_TEXT = {
    "commands": ("Podrá ejecutar comandos en tu ordenador.", "high"),
    "files": ("Podrá crear y modificar archivos.", "normal"),
    "network": ("Podrá salir a internet / usar un servicio externo.", "normal"),
    "external": ("Podrá salir a internet / usar un servicio externo.", "normal"),
}


def risks_between(
    old: Draft,
    new: Draft,
    catalog: dict[str, Any],
    skill_flags: Callable[[str], bool] | None = None,
) -> list[Risk]:
    """Risks only when `new` has more power than `old` (also used for reverts)."""
    risks: list[Risk] = []
    seen: set[str] = set()

    def add(rid: str, text: str, level: str) -> None:
        if rid not in seen:
            seen.add(rid)
            risks.append(Risk(rid, text, level))

    # Tools (normalised here so callers need not run validate first)
    old_tools = _norm_tools(old.tools, catalog)
    new_tools = _norm_tools(new.tools, catalog)
    if new_tools is None:
        if old_tools is not None:
            add(
                "tools:inherit-all",
                "Podrá usar todas las herramientas, incluidas las que añadas en el futuro.",
                "high",
            )
    elif old_tools is not None:
        for entry in new_tools:
            if _covered(entry, old_tools):
                continue
            grant = _tool_grant(entry, catalog)
            if grant in _GRANT_TEXT:
                text, level = _GRANT_TEXT[grant]
                rid = entry if entry.casefold().startswith("mcp__") else _base(entry)
                add(f"tool:{rid}", text, level)

    # Permission mode: rank comes from the catalog (higher = more permissive).
    # Absent = "default"; a mode outside the catalog counts as the default rank.
    ranks = {m["name"]: m["rank"] for m in catalog["permission_modes"]}
    top = max(ranks.values())
    default_rank = ranks.get("default", 1)
    old_mode = _norm_mode(old.permission_mode, catalog)
    new_mode = _norm_mode(new.permission_mode, catalog)
    old_rank = ranks.get(old_mode, default_rank)
    new_rank = ranks.get(new_mode, default_rank)
    if new_rank > old_rank:
        level = "extreme" if new_rank == top else "high"
        add(f"permission:{new_mode}", "Hará cosas sin preguntarte.", level)

    # Advanced keys
    old_extra = _norm_extra(old.extra_keys)
    for key in sorted(_norm_extra(new.extra_keys) - old_extra):
        add(f"extra:{key}", "Ejecutará programas propios en tu ordenador.", "high")

    # Skills with scripts
    if skill_flags is not None:
        for skill in new.skills:
            if skill not in old.skills and skill_flags(skill):
                add(f"skill:{skill}", "Esta skill incluye programas que se pueden ejecutar.", "high")

    # Disallowed tools removed
    new_dis = set(new.disallowed_tools or [])
    for entry in old.disallowed_tools or []:
        if entry not in new_dis:
            add(f"disallowed:{entry}", "Podrá usar herramientas que antes tenía prohibidas.", "high")
    return risks
