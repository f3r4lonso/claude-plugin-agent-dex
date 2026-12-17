"""Curated bodies and the server's answers for them: the data behind the TS splitter parity test.

The web tab (web/src/views/Estudio/instruccionesModel.ts) ports `split_sections` and the managed block
detection. `build()` runs the SERVER code over `BODIES`; tests/test_body_ts_parity.py compares it with the
committed JSON, and web/src/views/Estudio/splitterParity.test.ts checks the TS port against that JSON.
"""

from __future__ import annotations

import random
from typing import Any

from agent_dex.agent_editor.body import get_block, split_sections
from agent_dex.agent_editor.errors import InvalidAgent

START = "<!-- agent-dex:lessons:start (no editar a mano; lo gestiona el Gimnasio) -->"
END = "<!-- agent-dex:lessons:end -->"

# Python 3 str.isspace() characters that JS trim()/\s disagree with, plus the reverse case (U+FEFF).
ODD_SPACES = ["\x1c", "\x1f", "\x85", "\xa0", "\u1680", "\u2003", "\u2028", "\u2029", "\u3000", "\ufeff", "\u200b"]


def _bodies() -> list[str]:
    out: list[str] = [
        "",
        "\n",
        "   \n\n  ",
        "Just a preamble.\nMore text.\n",
        "Intro\n## Rol\na\n## Reglas\nb\n## Formato de salida\nc\n## Límites\nd\n## Funciones\ne\n",
        "## Role\na\n## Rules\nb\n## Output format\nc\n## Limits\nd\n## Capabilities\ne\n",
        "## Rol\na\n## Notas\nx\n## Reglas\nb\n",
        "## Rol\n```\n## Reglas\n```\ntext\n## Reglas\nb\n",
        "~~~\n## Rol\n~~~\n",
        "## Rol\r\na\r\n## Reglas\r\nb\r\n",
        "## Rol\na\r\n## Reglas\nb",
        "no newline at end",
        "## Rol",
        "##Rol\n ## Rol\n### Rol\n",
        "a\rb\r## Rol\rx\r",
        "\r",
        "## Rol\r",
        "## Rolx\r",
        "## Rol\na\n## Rol\nb\n",
        "## ROL\n## rOlE\n## RULES\n## OUTPUT   FORMAT\n## CAPABILITIES\n",
        "## Límites\nx\n## Limites\ny\n## LIMITES\nz\n",
        "## Li\u0301mites\nx\n",  # NFD accent
        "## Formato  de\tsalida\nx\n",
        "## \t Rol \t\nx\n",
        "##  Rol\nx\n",
        "## \n",
        "## ",
        "##\n",
    ]
    # Unicode whitespace in titles, fence closers and fence info strings.
    for ch in ODD_SPACES:
        out += [
            f"## {ch}Rol\nx\n",
            f"## Rol{ch}\nx\n",
            f"## {ch}\nx\n",
            f"## Formato{ch}de salida\nx\n",
            f"## Reglas\n```\n## Rol\n```{ch}\n## Funciones\nz\n",
            f"```{ch}\n## Rol\n```\n## Reglas\n",
            f"```\n## Rol\n```\n{ch}\n## Reglas\n",
            f"a\n{START}\n- x\n{END}\n{ch}\n",
            f"a\n{START}\n- x\n{END}\n{ch}x\n",
            f"a\n{ch}\n{START}\n- x\n{END}\n",
            f"{ch}\n## Rol\nx\n",
        ]
    # Fences: both characters, lengths 3-5, indentation, info strings, unclosed.
    for ch in ("`", "~"):
        for n in (3, 4, 5):
            f = ch * n
            out += [
                f"{f}\n## Rol\n{f}\n## Reglas\nx\n",
                f"{f}\n## Rol\n{ch * (n - 1)}\n## Reglas\n",  # closer too short
                f"{f}\n## Rol\n{ch * (n + 1)}\n## Reglas\n",  # longer closer
                f"{f}\n## Rol\n{f} \n## Reglas\n",  # closer with trailing space
                f"{f}\n## Rol\n{f} x\n## Reglas\n",  # not a closer
                f"{f}js\n## Rol\n{f}\n## Reglas\n",
                f"{f} a`b\n## Rol\n{f}\n## Reglas\n",  # backtick info with backtick
                f"  {f}\n## Rol\n  {f}\n## Reglas\n",
                f"   {f}\n## Rol\n{f}\n## Reglas\n",
                f"    {f}\n## Rol\n## Reglas\n",  # four spaces: not a fence
                f"{f}\n## Rol\n",  # unclosed
                f"x\n{f}\n{START}\n{END}\n{f}\n",
                f"x\n{f}\n{START}\n",
                f"{f}\n{END}\n{f}\n\n{START}\n- a\n{END}\n",
            ]
    out += [
        "~~~\n```\n## Rol\n```\n~~~\n## Reglas\n",
        "```\n~~~\n## Rol\n```\n## Reglas\n",
        "````\n```\n## Rol\n````\n## Reglas\nx",
    ]
    # Managed block: valid, partial, duplicated, reversed, moved, with text after, line endings.
    out += [
        f"## Rol\na\n\n{START}\n- one\n{END}\n",
        f"## Rol\na\n{START}\n- one\n{END}",
        f"## Rol\na\n\n{START}\n- one\n{END}\n\n\n",
        f"## Rol\na\n\n{START}\n- one\n{END}\n## Notas\nafter\n",
        f"## Rol\na\n\n{START}\n- one\n{END}\ntrailing\n",
        f"{START}\n{END}\n",
        f"{START}\n{END}",
        f"a\n{START}\n- x\n",
        f"a\n{END}\n",
        f"a\n{START}\n1\n{END}\n{START}\n2\n{END}\n",
        f"a\n{END}\n{START}\n",
        f"{START}\n{START}\n{END}\n",
        f"{START}\n{END}\n{END}\n",
        f"## Rol\r\na\r\n\r\n{START}\r\n- one\r\n{END}\r\n",
        f"## Rol\na\n\n{START}  \t\n- one\n{END} \t\n",
        f"## Rol\na\n\n {START}\n- one\n{END}\n",
        f"## Rol\na\n\n{START}\n## Reglas\n- one\n{END}\n",
        f"a\r{START}\r{END}\r",
        f"a\n\n\n{START}\n{END}\n",
        f"a\n  \n\t\n{START}\n{END}\n",
        f"a\n{START} x\n{END}\n",
    ]
    # Seeded combinations over a rich alphabet.
    rnd = random.Random(20261030)
    tokens = [
        "## Rol\n", "## Reglas\r\n", "## Límites\n", "## Funciones\n", "## Otra\n", "```\n", "~~~\n", "````\n",
        START + "\n", END + "\n", "texto\n", "\n", "\r\n", "x", "\x85\n", "\u3000\n",
    ]
    for _ in range(60):
        out.append("".join(rnd.choice(tokens) for _ in range(rnd.randint(1, 12))))
    seen: set[str] = set()
    unique = []
    for body in out:
        if body not in seen:
            seen.add(body)
            unique.append(body)
    return unique


BODIES = _bodies()


def _block(body: str) -> dict[str, Any]:
    try:
        inner = get_block(body, "lessons")
    except InvalidAgent:
        return {"error": True}
    return {"error": False, "inner": inner}


def build() -> list[dict[str, Any]]:
    cases = []
    for body in BODIES:
        sections = [
            {"title": s.title, "canonical": s.canonical, "text": s.text} for s in split_sections(body)
        ]
        cases.append({"body": body, "sections": sections, "block": _block(body)})
    return cases
