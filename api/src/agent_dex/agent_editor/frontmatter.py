"""Lossless split/render of agent files (YAML frontmatter + Markdown body).

Works on `str` decoded from bytes as UTF-8 with newlines untouched. Nothing here
normalises line endings: every piece keeps its original text, so
`render(split(t)) == t` for any input. `parse_values` is read-only; edits never
go through a YAML round trip.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

import yaml

from agent_dex.agent_editor.errors import InvalidAgent

BOM = "﻿"

# A line (with its "\n" or "\r\n" ending kept). A lone "\r" is not a line break.
_LINE = re.compile(r"[^\n]*\n|[^\n]+")
# Top-level key at column 0: quoted or plain, followed by ":" and a space or EOL.
_KEY = re.compile(
    r"""^(?:"(?P<dq>(?:[^"\\]|\\.)*)"|'(?P<sq>(?:[^']|'')*)'|(?P<plain>[^\s#\-"'][^:]*?))[ \t]*:(?:\s|$)"""
)


@dataclass
class Block:
    key: str | None  # None marks the trailing comments/blank lines block
    text: str  # original text including its own line endings


@dataclass
class Parts:
    bom: str = ""
    eol: str = "\n"
    has_frontmatter: bool = False
    front_blocks: list[Block] = field(default_factory=list)
    fence_open: str = ""
    fence_close: str = ""
    body: str = ""
    invalid: bool = False


def _lines(text: str) -> list[str]:
    return _LINE.findall(text)


def _content(line: str) -> str:
    """Line without its line ending."""
    if line.endswith("\r\n"):
        return line[:-2]
    if line.endswith("\n"):
        return line[:-1]
    return line


def _is_fence(line: str) -> bool:
    return _content(line).rstrip(" \t") == "---"


def _detect_eol(text: str) -> str:
    crlf = text.count("\r\n")
    lf_only = text.count("\n") - crlf
    return "\r\n" if crlf > lf_only else "\n"


def _key_of(line: str) -> str | None:
    match = _KEY.match(_content(line))
    if not match:
        return None
    if match.group("dq") is not None:
        return match.group("dq")
    if match.group("sq") is not None:
        return match.group("sq").replace("''", "'")
    return match.group("plain")


def _is_filler(line: str) -> bool:
    """Blank or comment line at column 0 (attaches to the next key)."""
    content = _content(line)
    return content.strip() == "" or content.startswith("#")


def _split_blocks(lines: list[str]) -> list[Block]:
    blocks: list[Block] = []
    pending = ""
    for line in lines:
        key = _key_of(line)
        if key is not None:
            blocks.append(Block(key, pending + line))
            pending = ""
        elif _is_filler(line):
            pending += line
        elif blocks:
            # indented content, list item or scalar continuation of the current block
            blocks[-1].text += pending + line
            pending = ""
        else:
            pending += line  # stray content before any key: kept for the first block
    if pending:
        blocks.append(Block(None, pending))
    return blocks


def split(text: str) -> Parts:
    bom = BOM if text.startswith(BOM) else ""
    rest = text[len(bom):]
    parts = Parts(bom=bom, eol=_detect_eol(text), body=rest)
    lines = _lines(rest)
    if not lines or not _is_fence(lines[0]):
        return parts
    for index in range(1, len(lines)):
        if _is_fence(lines[index]):
            parts.has_frontmatter = True
            parts.fence_open = lines[0]
            parts.front_blocks = _split_blocks(lines[1:index])
            parts.fence_close = lines[index]
            parts.body = "".join(lines[index + 1 :])
            return parts
    parts.invalid = True
    return parts


def render(parts: Parts) -> str:
    if not parts.has_frontmatter:
        return parts.bom + parts.body
    blocks = "".join(block.text for block in parts.front_blocks)
    return parts.bom + parts.fence_open + blocks + parts.fence_close + parts.body


def parse_values(parts: Parts) -> dict[str, Any]:
    """Read-only YAML view of the frontmatter. Raises InvalidAgent when it is broken."""
    if not parts.has_frontmatter:
        return {}
    raw = "".join(block.text for block in parts.front_blocks)
    try:
        data = yaml.safe_load(raw)
    except yaml.YAMLError as exc:
        mark = getattr(exc, "problem_mark", None)
        if mark is not None:
            line = mark.line + 2  # +1 for 1-based, +1 for the opening fence
            raise InvalidAgent(
                f"El frontmatter no es YAML válido (línea {line}).", {"line": line}
            ) from exc
        raise InvalidAgent("El frontmatter no es YAML válido.") from exc
    if data is None:
        return {}
    if not isinstance(data, dict):
        raise InvalidAgent("El frontmatter debe ser un mapa de claves y valores.")
    return data


# ---------------------------------------------------------------------------
# Field edits
# ---------------------------------------------------------------------------

_STRING_FIELDS = ("name", "description", "model", "color")
_LIST_FIELDS = ("tools", "skills")
_FIELDS = _STRING_FIELDS + _LIST_FIELDS
_FIRST_CHARS = set("-?:,[]{}#&*!|>'\"%@`")
_LIST_ITEM = re.compile(r"^(\s*)-(?:\s|$)")


def _has_control(value: str) -> bool:
    return any(ord(c) < 32 or ord(c) == 127 or c in "\x85\u2028\u2029" for c in value)


def _needs_quotes(value: str) -> bool:
    if value == "" or value != value.strip(" ") or "\n" in value or "\r" in value:
        return True
    if value[0] in _FIRST_CHARS or ": " in value or " #" in value or value.endswith(":"):
        return True
    if _has_control(value):
        return True
    try:
        loaded = yaml.safe_load(value)
    except yaml.YAMLError:
        return True
    return not isinstance(loaded, str) or loaded != value


def _double_quote(value: str) -> str:
    out = ['"']
    for char in value:
        if char == '"':
            out.append('\\"')
        elif char == "\\":
            out.append("\\\\")
        elif char == "\n":
            out.append("\\n")
        elif char == "\r":
            out.append("\\r")
        elif char == "\t":
            out.append("\\t")
        elif _has_control(char):
            out.append("\\u" + f"{ord(char):04x}")
        else:
            out.append(char)
    out.append('"')
    return "".join(out)


def _scalar(value: str) -> str:
    """Single-line YAML scalar: plain when safe, double-quoted otherwise."""
    return _double_quote(value) if _needs_quotes(value) else value


def _can_use_literal(value: str) -> bool:
    if "\n" not in value or value.endswith("\n"):
        return False
    if any(_has_control(c) for c in value.replace("\n", "")):
        return False
    first = value.split("\n", 1)[0]
    return first != "" and not first.startswith(" ")


def _string_block(key: str, value: str, eol: str) -> str:
    if _can_use_literal(value):
        body = "".join(f"  {line}{eol}" if line else eol for line in value.split("\n"))
        return f"{key}: |-{eol}{body}"
    return f"{key}: {_scalar(value)}{eol}"


def _list_item(value: str) -> str:
    return _double_quote(value) if _needs_quotes(value) or "\n" in value else value


_QUOTED_THEN_COMMENT = re.compile(r"""^(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*')\s*(#.*)$""")


@dataclass
class _Analysis:
    prefix: str  # leading comments/blank lines (before the key line)
    style: str  # 'inline' | 'flow' | 'list' | 'none'
    indent: str  # indentation of the list markers when style == 'list'
    interior: str  # comment lines between list items, verbatim
    key_comment: str  # trailing "# ..." on the key line, without the line ending


def _key_line_comment(rest: str) -> str:
    if rest.startswith("#"):
        return rest
    if rest.startswith("["):
        tail = rest[rest.rfind("]") + 1 :].strip()
        return tail if tail.startswith("#") else ""
    if rest.startswith(("|", ">")):
        return ""
    quoted = _QUOTED_THEN_COMMENT.match(rest)
    if quoted:
        return quoted.group(1)
    if rest.startswith(('"', "'")):
        return ""
    index = rest.find(" #")
    return rest[index + 1 :] if index >= 0 else ""


def _analyze(block: Block) -> _Analysis:
    lines = _lines(block.text)
    start = next(i for i, line in enumerate(lines) if _key_of(line) is not None)
    prefix = "".join(lines[:start])
    rest = _content(lines[start]).split(":", 1)[1].strip()
    comment = _key_line_comment(rest)
    style, indent = "none", ""
    if rest.startswith("["):
        style = "flow"
    elif rest and not rest.startswith("#"):
        style = "inline"
    else:
        for line in lines[start + 1 :]:
            match = _LIST_ITEM.match(_content(line))
            if match:
                style, indent = "list", match.group(1)
                break
    interior = ""
    if style == "list":
        interior = "".join(
            line for line in lines[start + 1 :] if _content(line).strip().startswith("#")
        )
    return _Analysis(prefix, style, indent, interior, comment)


def _with_eol(text: str, eol: str) -> str:
    return text if not text or text.endswith("\n") else text + eol


def _add_key_comment(text: str, comment: str) -> str:
    if not comment:
        return text
    pos = text.index("\n")
    if text[pos - 1] == "\r":
        pos -= 1
    return f"{text[:pos]} {comment}{text[pos:]}"


def _list_block(key: str, items: list[str], style: str, indent: str, eol: str) -> str:
    if style == "list":
        lines = "".join(f"{indent}- {_list_item(item)}{eol}" for item in items)
        return f"{key}:{eol}{lines}"
    if style == "flow":
        return f"{key}: [{', '.join(_list_item(i) for i in items)}]{eol}"
    joined = ", ".join(items)
    return f"{key}: {_scalar(joined)}{eol}"


def _validate_changes(changes: dict[str, object]) -> None:
    for key, value in changes.items():
        if key not in _FIELDS:
            raise InvalidAgent(
                f"El formulario del Estudio solo edita campos conocidos ({', '.join(_FIELDS)}); "
                f"'{key}' se cambia en modo avanzado."
            )
        if value is None:
            continue
        if key in _STRING_FIELDS:
            if not isinstance(value, str):
                raise InvalidAgent(f"El campo '{key}' debe ser texto.")
        elif not isinstance(value, list) or not all(isinstance(i, str) for i in value):
            raise InvalidAgent(f"El campo '{key}' debe ser una lista de textos.")
        if key == "tools" and value == []:
            raise InvalidAgent("Quita la clave para heredar todas las herramientas.")


def set_fields(parts: Parts, changes: dict[str, object]) -> Parts:
    """Return a new Parts with only the blocks of the changed keys replaced/added/removed.

    `None` removes a key; an empty `skills` list removes it too. Other blocks, fences,
    BOM and body are kept byte for byte. Raises InvalidAgent for unknown keys, bad
    values or a frontmatter that is not closed.
    """
    _validate_changes(changes)
    if parts.invalid:
        raise InvalidAgent("El encabezado del archivo no está cerrado; arréglalo en modo avanzado.")
    blocks = [Block(b.key, b.text) for b in parts.front_blocks]
    result = Parts(
        bom=parts.bom,
        eol=parts.eol,
        has_frontmatter=parts.has_frontmatter,
        front_blocks=blocks,
        fence_open=parts.fence_open,
        fence_close=parts.fence_close,
        body=parts.body,
        invalid=False,
    )
    eol = parts.eol
    for key, value in changes.items():
        if key == "skills" and value == []:
            value = None
        index = next((i for i, b in enumerate(blocks) if b.key == key), None)
        old = blocks[index] if index is not None else None
        info = _analyze(old) if old is not None else None
        if value is None:
            if index is None or info is None:
                continue
            # Owner-written comments are never dropped: they move to the next block.
            moved = _with_eol(info.prefix, eol) + _with_eol(info.interior, eol)
            if info.key_comment:
                moved += info.key_comment + eol
            del blocks[index]
            if moved:
                if index < len(blocks):
                    blocks[index].text = moved + blocks[index].text
                else:
                    blocks.append(Block(None, moved))
            continue
        if isinstance(value, str):
            text = _string_block(key, value, eol)
        else:
            style, indent = (info.style, info.indent) if info else ("none", "")
            if key == "skills" and style != "list":
                style, indent = "list", "  "  # skills is always a YAML list
            elif style == "none":
                style, indent = "inline", ""
            text = _list_block(key, list(value), style, indent, eol)  # type: ignore[call-overload]
        if info is not None and index is not None:
            text = _add_key_comment(text, info.key_comment)
            blocks[index] = Block(key, info.prefix + text + _with_eol(info.interior, eol))
            continue
        position = len(blocks)
        if blocks and blocks[-1].key is None:
            position -= 1
        if position > 0 and not blocks[position - 1].text.endswith("\n"):
            blocks[position - 1].text += eol
        blocks.insert(position, Block(key, text))
    if not result.has_frontmatter and blocks:
        result.has_frontmatter = True
        result.fence_open = f"---{eol}"
        result.fence_close = f"---{eol}"
    return result
