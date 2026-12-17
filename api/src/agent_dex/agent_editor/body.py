"""Lossless handling of the Markdown body of an agent file.

The body is split only at level-2 headings (`## ` at column 0) that are not inside
a fenced code block. Every piece keeps its original text and line endings, so
`join_sections(split_sections(body)) == body` for any string. The Gimnasio writes
only the managed "lessons" block, delimited by two HTML comment lines.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from agent_dex.agent_editor.errors import InvalidAgent
from agent_dex.agent_editor.frontmatter import _content, _detect_eol, _lines

BLOCK_MARKERS = {
    "lessons": (
        "<!-- agent-dex:lessons:start (no editar a mano; lo gestiona el Gimnasio) -->",
        "<!-- agent-dex:lessons:end -->",
    ),
}

_ALIASES = {
    "rol": "rol",
    "role": "rol",
    "reglas": "reglas",
    "rules": "reglas",
    "formato de salida": "formato",
    "output format": "formato",
    "limites": "limites",
    "limits": "limites",
    "funciones": "funciones",
    "capabilities": "funciones",
}

_FENCE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")


@dataclass
class Section:
    title: str | None  # None for the preamble before the first "##" heading
    canonical: str | None  # rol | reglas | formato | limites | funciones | None
    text: str  # raw text, heading line and line endings included


def _canonical(title: str) -> str | None:
    folded = unicodedata.normalize("NFKD", title.strip().casefold())
    plain = "".join(c for c in folded if not unicodedata.combining(c))
    return _ALIASES.get(" ".join(plain.split()))


def _scan(text: str) -> list[tuple[str, bool]]:
    """Each line paired with whether it is inside (or is a delimiter of) a code fence."""
    return _scan_state(text)[0]


def _scan_state(text: str) -> tuple[list[tuple[str, bool]], str | None]:
    """Like `_scan`, plus the fence still open at the end of the text (or None)."""
    out: list[tuple[str, bool]] = []
    fence: str | None = None
    for line in _lines(text):
        match = _FENCE.match(_content(line))
        if fence is None:
            if match and not (match.group(1)[0] == "`" and "`" in match.group(2)):
                fence = match.group(1)
                out.append((line, True))
            else:
                out.append((line, False))
        else:
            out.append((line, True))
            if (
                match
                and match.group(1)[0] == fence[0]
                and len(match.group(1)) >= len(fence)
                and match.group(2).strip() == ""
            ):
                fence = None
    return out, fence


def split_sections(body: str) -> list[Section]:
    sections: list[Section] = []
    current: list[str] = []
    title: str | None = None
    started = False

    def flush() -> None:
        text = "".join(current)
        if started:
            assert title is not None
            sections.append(Section(title, _canonical(title), text))
        elif text:
            sections.append(Section(None, "rol", text))

    for line, fenced in _scan(body):
        if not fenced and _content(line).startswith("## "):
            flush()
            current = [line]
            title = _content(line)[3:].strip()
            started = True
        else:
            current.append(line)
    flush()
    return sections


def join_sections(sections: list[Section]) -> str:
    return "".join(section.text for section in sections)


def _blank_separated(body: str, eol: str) -> str:
    """Body followed by exactly the line endings needed to end on a blank line."""
    if not body:
        return ""
    if not body.endswith("\n"):
        body += eol
    lines = _lines(body)
    if _content(lines[-1]) != "":
        body += eol
    return body


def replace_section(body: str, canonical: str, new_text: str) -> str:
    sections = split_sections(body)
    for index, section in enumerate(sections):
        if section.canonical == canonical:
            sections[index] = Section(section.title, section.canonical, new_text)
            return join_sections(sections)
    return _blank_separated(body, _detect_eol(body)) + new_text


# ---------------------------------------------------------------------------
# Managed block
# ---------------------------------------------------------------------------


def _markers(block: str) -> tuple[str, str]:
    if block not in BLOCK_MARKERS:
        raise InvalidAgent(f"Bloque gestionado desconocido: '{block}'.")
    return BLOCK_MARKERS[block]


def _find_block(body: str, block: str) -> tuple[int, int, int, int] | None:
    """Offsets (start_line_begin, start_line_end, end_line_begin, end_line_end) or None."""
    start_mark, end_mark = _markers(block)
    starts: list[tuple[int, int]] = []
    ends: list[tuple[int, int]] = []
    offset = 0
    for line, fenced in _scan(body):
        begin, offset = offset, offset + len(line)
        if fenced:
            continue
        content = _content(line).rstrip(" \t")
        if content == start_mark:
            starts.append((begin, offset))
        elif content == end_mark:
            ends.append((begin, offset))
    if not starts and not ends:
        return None
    if len(starts) > 1 or len(ends) > 1:
        raise InvalidAgent(
            "El bloque de lecciones aparece más de una vez; arréglalo en modo avanzado."
        )
    if not starts:
        raise InvalidAgent(
            "Al bloque de lecciones le falta la marca de inicio; arréglalo en modo avanzado."
        )
    if not ends:
        raise InvalidAgent(
            "Al bloque de lecciones le falta la marca de final; arréglalo en modo avanzado."
        )
    if ends[0][0] < starts[0][0]:
        raise InvalidAgent(
            "El bloque de lecciones tiene la marca de final antes de la de inicio; "
            "arréglalo en modo avanzado."
        )
    return starts[0][0], starts[0][1], ends[0][0], ends[0][1]


def get_block(body: str, block: str) -> str | None:
    found = _find_block(body, block)
    if found is None:
        return None
    _, start_end, end_begin, _ = found
    return body[start_end:end_begin]


def _with_eol(text: str, eol: str) -> str:
    """Normalise every line ending of `text` to `eol` and end it with one."""
    if text == "":
        return ""
    normalised = text.replace("\r\n", "\n").replace("\n", eol)
    return normalised if normalised.endswith(eol) else normalised + eol


_HEADING = re.compile(r"^#{1,6}(\s|$)")
_LONE_CR = re.compile(r"\r(?!\n)")


def _ends_in_fence(text: str) -> bool:
    return _scan_state(text)[1] is not None


def _check_text(text: str, block: str) -> None:
    start_mark, end_mark = _markers(block)
    prefix = start_mark.split(":start", 1)[0]  # "<!-- agent-dex:lessons"
    problem = None
    if _LONE_CR.search(text):
        problem = "contiene un retorno de carro suelto"
    else:
        for line in text.replace("\r\n", "\n").split("\n"):
            if line.rstrip() in (start_mark, end_mark) or prefix + ":" in line:
                problem = "contiene una marca del bloque gestionado"
            elif _HEADING.match(line):
                problem = "contiene un título de Markdown"
            elif _FENCE.match(line):
                problem = "abre un bloque de código"
            if problem:
                break
    if problem:
        raise InvalidAgent(
            f"El texto del bloque de lecciones no es válido: {problem}. "
            "Escríbelo como viñetas simples."
        )


def set_block(body: str, block: str, text: str | None) -> str:
    start_mark, end_mark = _markers(block)
    if text is not None:
        _check_text(text, block)
    found = _find_block(body, block)
    eol = _detect_eol(body)
    if found is None:
        if text is None:
            return body
        if _ends_in_fence(body):
            raise InvalidAgent(
                "El archivo termina dentro de un bloque de código sin cerrar; "
                "arréglalo en modo avanzado antes de guardar lecciones."
            )
        if body:
            body = body if body.endswith("\n") else body + eol
            body += eol  # the single blank line that removal will take back
        return f"{body}{start_mark}{eol}{_with_eol(text, eol)}{end_mark}{eol}"
    start_begin, start_end, end_begin, end_end = found
    if text is not None:
        return body[:start_end] + _with_eol(text, eol) + body[end_begin:]
    before = body[:start_begin]
    lines = _lines(before)
    if lines and _content(lines[-1]) == "" and lines[-1].endswith("\n"):
        before = before[: len(before) - len(lines[-1])]
    return before + body[end_end:]
