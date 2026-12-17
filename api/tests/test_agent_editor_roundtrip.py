"""Lossless split/render of agent files: render(split(t)) == t for any input."""

from __future__ import annotations

import random

import pytest

from agent_dex.agent_editor import InvalidAgent
from agent_dex.agent_editor.frontmatter import Parts, parse_values, render, split

REAL_AGENT = (
    "---\n"
    "name: code-helper\n"
    "description: Reviews code for small, safe improvements.\n"
    "tools: Read, Grep\n"
    "model: haiku\n"
    "---\n"
    "You are a careful reviewer.\n\n## Rules\n- Be brief.\n"
)

SAMPLES = {
    "lf": "---\nname: a\ndescription: b\n---\nbody\n",
    "crlf": "---\r\nname: a\r\ndescription: b\r\n---\r\nbody\r\n",
    "mixed": "---\r\nname: a\ndescription: b\r\n---\nbody\r\nmore\n",
    "bom_crlf": "﻿---\r\nname: a\r\n---\r\nbody\r\n",
    "comments": "---\n# top\nname: a\n\n# between\ndescription: b\n# end\n\n---\nbody\n",
    "unknown_keys": "---\nname: a\ncolor: red\nx-custom: 1\n---\nbody",
    "list_indented": "---\nname: a\ntools:\n  - Read\n  - Grep\nmodel: haiku\n---\nbody\n",
    "list_col0": "---\nname: a\ntools:\n- Read\n- Grep\nmodel: haiku\n---\nbody\n",
    "block_scalar": "---\nname: a\ndescription: >\n  line one\n\n  line two\nmodel: haiku\n---\nbody\n",
    "quoted_keys": "---\n\"name\": a\n'model': haiku\n---\nbody\n",
    "no_frontmatter": "just a body\nwith lines\n",
    "empty": "",
    "only_fences": "---\n---\n",
    "close_no_newline": "---\nname: a\n---",
    "invalid_unclosed": "---\nname: a\nbody never closes\n",
    "body_with_dashes": "---\nname: a\n---\nintro\n---\nmiddle\n---\n",
    "trailing_blank_lines": "---\nname: a\n---\nbody\n\n\n\n",
    "real_agent": REAL_AGENT,
    "real_agent_crlf": REAL_AGENT.replace("\n", "\r\n"),
    "bom_only": "﻿",
    "bom_no_frontmatter": "﻿hello\n",
    "lone_cr": "---\nname: a\rb\n---\nx\r",
}


@pytest.mark.parametrize("name", list(SAMPLES))
def test_roundtrip_samples(name: str) -> None:
    text = SAMPLES[name]
    assert render(split(text)) == text


def test_roundtrip_random_strings() -> None:
    tokens = ["---", "\n", "\r\n", "key: v", "# c", "  - x", "body", "﻿", " "]
    rng = random.Random(20261029)
    for _ in range(200):
        text = "".join(rng.choice(tokens) for _ in range(rng.randint(0, 25)))
        assert render(split(text)) == text, repr(text)


def test_block_keys_and_order() -> None:
    parts = split(SAMPLES["comments"])
    assert [b.key for b in parts.front_blocks] == ["name", "description", None]
    assert parts.front_blocks[0].text == "# top\nname: a\n"
    assert parts.front_blocks[1].text == "\n# between\ndescription: b\n"
    assert parts.front_blocks[2].text == "# end\n\n"
    assert parts.body == "body\n"
    assert parts.fence_open == "---\n" and parts.fence_close == "---\n"


def test_multiline_values_stay_in_one_block() -> None:
    for name in ("list_indented", "list_col0", "block_scalar"):
        parts = split(SAMPLES[name])
        assert parts.front_blocks[0].key == "name"
        assert len(parts.front_blocks) == 3, name
    scalar = split(SAMPLES["block_scalar"])
    assert scalar.front_blocks[1].text == "description: >\n  line one\n\n  line two\n"


def test_quoted_keys() -> None:
    parts = split(SAMPLES["quoted_keys"])
    assert [b.key for b in parts.front_blocks] == ["name", "model"]


def test_eol_detection() -> None:
    assert split("a\r\nb\r\n").eol == "\r\n"
    assert split("a\nb\n").eol == "\n"
    assert split("no break").eol == "\n"
    assert split(SAMPLES["bom_crlf"]).eol == "\r\n"


def test_bom_and_flags() -> None:
    parts = split(SAMPLES["bom_crlf"])
    assert parts.bom == "﻿"
    assert parts.has_frontmatter and not parts.invalid
    assert parts.body == "body\r\n"


def test_invalid_and_no_frontmatter_flags() -> None:
    bad = split(SAMPLES["invalid_unclosed"])
    assert bad.invalid and not bad.has_frontmatter
    assert bad.body == SAMPLES["invalid_unclosed"]
    plain = split("﻿hello\n")
    assert not plain.invalid and not plain.has_frontmatter
    assert plain.bom == "﻿" and plain.body == "hello\n"


def test_close_fence_without_newline() -> None:
    parts = split("---\nname: a\n---")
    assert parts.fence_close == "---" and parts.body == ""


def test_parts_is_mutable() -> None:
    parts = split(REAL_AGENT)
    parts.body = "new\n"
    assert render(parts).endswith("---\nnew\n")
    assert isinstance(parts, Parts)


def test_parse_values() -> None:
    values = parse_values(split(REAL_AGENT))
    assert values == {
        "name": "code-helper",
        "description": "Reviews code for small, safe improvements.",
        "tools": "Read, Grep",
        "model": "haiku",
    }
    assert parse_values(split("body only")) == {}
    assert parse_values(split("---\n---\nbody")) == {}
    assert parse_values(split(SAMPLES["list_col0"]))["tools"] == ["Read", "Grep"]


def test_parse_values_invalid_yaml() -> None:
    with pytest.raises(InvalidAgent) as info:
        parse_values(split("---\nname: [unclosed\n---\nbody"))
    assert "línea" in info.value.message
