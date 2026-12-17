import random

import pytest

from agent_dex.agent_editor.body import (
    Section,
    get_block,
    join_sections,
    replace_section,
    set_block,
    split_sections,
)
from agent_dex.agent_editor.errors import InvalidAgent

START = "<!-- agent-dex:lessons:start (no editar a mano; lo gestiona el Gimnasio) -->"
END = "<!-- agent-dex:lessons:end -->"

SAMPLES = [
    "",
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
]


@pytest.mark.parametrize("body", SAMPLES)
def test_roundtrip_samples(body):
    assert join_sections(split_sections(body)) == body


def test_roundtrip_random():
    rng = random.Random(1234)
    tokens = ["## Rol", "## Reglas\n", "```\n", "~~~\n", "text", "\r\n", "\n", "## Other", " "]
    for _ in range(500):
        body = "".join(rng.choice(tokens) for _ in range(rng.randint(0, 20)))
        assert join_sections(split_sections(body)) == body


def test_empty_body_has_no_sections():
    assert split_sections("") == []


def test_preamble_is_rol():
    sections = split_sections("Intro text\n## Reglas\nx\n")
    assert sections[0] == Section(None, "rol", "Intro text\n")
    assert sections[1].title == "Reglas"
    assert sections[1].canonical == "reglas"
    assert sections[1].text == "## Reglas\nx\n"


def test_no_preamble_when_body_starts_with_heading():
    sections = split_sections("## Rol\na\n")
    assert len(sections) == 1
    assert sections[0].title == "Rol"


@pytest.mark.parametrize(
    ("title", "canonical"),
    [
        ("Rol", "rol"),
        ("ROLE", "rol"),
        ("reglas", "reglas"),
        ("Rules", "reglas"),
        ("Formato de salida", "formato"),
        ("output FORMAT", "formato"),
        ("Límites", "limites"),
        ("LIMITES", "limites"),
        ("limits", "limites"),
        ("Funciones", "funciones"),
        ("Capabilities", "funciones"),
        ("Otra cosa", None),
    ],
)
def test_canonical_detection(title, canonical):
    (section,) = split_sections(f"## {title}\nx\n")
    assert section.canonical == canonical
    assert section.title == title


def test_unknown_sections_preserved_in_place():
    body = "## Rol\na\n## Notas\nx\n## Reglas\nb\n"
    sections = split_sections(body)
    assert [s.canonical for s in sections] == ["rol", None, "reglas"]
    assert sections[1].text == "## Notas\nx\n"


def test_heading_in_code_fence_is_not_a_heading():
    body = "## Rol\n```\n## Reglas\n```\n~~~~\n## Límites\n~~~\n## Fake\n~~~~\n"
    sections = split_sections(body)
    assert len(sections) == 1


def test_replace_section_only_that_one():
    body = "Intro\n## Reglas\nold\n## Notas\nkeep\n"
    out = replace_section(body, "reglas", "## Reglas\nnew\n")
    assert out == "Intro\n## Reglas\nnew\n## Notas\nkeep\n"


def test_replace_section_appends_when_missing():
    assert replace_section("Intro\n", "reglas", "## Reglas\nx\n") == "Intro\n\n## Reglas\nx\n"
    assert replace_section("Intro", "reglas", "## Reglas\nx\n") == "Intro\n\n## Reglas\nx\n"
    assert replace_section("Intro\n\n", "reglas", "## Reglas\nx\n") == "Intro\n\n## Reglas\nx\n"
    assert replace_section("", "reglas", "## Reglas\nx\n") == "## Reglas\nx\n"


def test_replace_section_append_uses_crlf():
    out = replace_section("Intro\r\nmore\r\n", "reglas", "## Reglas\r\nx\r\n")
    assert out == "Intro\r\nmore\r\n\r\n## Reglas\r\nx\r\n"
    out = replace_section("Intro\r\nmore", "reglas", "## Reglas")
    assert out == "Intro\r\nmore\r\n\r\n## Reglas"


def test_get_block_absent_is_none():
    assert get_block("## Rol\na\n", "lessons") is None


def test_get_block_returns_inner_text():
    body = f"## Rol\na\n\n{START}\n- one\n- two\n{END}\n"
    assert get_block(body, "lessons") == "- one\n- two\n"


def test_set_block_creates_at_end():
    body = "## Rol\na\n"
    out = set_block(body, "lessons", "- one")
    assert out == f"## Rol\na\n\n{START}\n- one\n{END}\n"
    assert get_block(out, "lessons") == "- one\n"


def test_set_block_creates_in_empty_body():
    assert set_block("", "lessons", "- x\n") == f"{START}\n- x\n{END}\n"


def test_set_block_creates_when_no_final_newline():
    out = set_block("## Rol\na", "lessons", "- one")
    assert out == f"## Rol\na\n\n{START}\n- one\n{END}\n"


def test_set_block_replaces_only_inner():
    prefix = "## Rol\na\n\n"
    suffix = "## Notas\nafter\n"
    body = f"{prefix}{START}\n- old\n{END}\n{suffix}"
    out = set_block(body, "lessons", "- new\n- newer")
    assert out == f"{prefix}{START}\n- new\n- newer\n{END}\n{suffix}"
    assert out.startswith(prefix + START + "\n")
    assert out.endswith(END + "\n" + suffix)


def test_set_block_remove_deletes_block_and_blank_line():
    body = "## Rol\na\n"
    created = set_block(body, "lessons", "- one")
    assert set_block(created, "lessons", None) == body


def test_set_block_remove_keeps_following_text():
    body = f"## Rol\na\n\n{START}\n- x\n{END}\n## Notas\nafter\n"
    assert set_block(body, "lessons", None) == "## Rol\na\n## Notas\nafter\n"


def test_set_block_remove_when_absent_is_noop():
    body = "## Rol\na\n"
    assert set_block(body, "lessons", None) == body


def test_set_block_remove_without_blank_before():
    body = f"a\n{START}\n- x\n{END}\n"
    assert set_block(body, "lessons", None) == "a\n"


@pytest.mark.parametrize(
    "body",
    [
        f"a\n{START}\n- x\n",
        f"a\n{END}\n",
        f"a\n{START}\n1\n{END}\n{START}\n2\n{END}\n",
        f"a\n{END}\n{START}\n",
        f"{START}\n{START}\n{END}\n",
        f"{START}\n{END}\n{END}\n",
    ],
)
def test_damaged_markers_raise_and_change_nothing(body):
    for text in ("- new", None):
        with pytest.raises(InvalidAgent) as info:
            set_block(body, "lessons", text)
        assert "bloque" in str(info.value).lower()
    with pytest.raises(InvalidAgent):
        get_block(body, "lessons")


def test_markers_inside_code_fence_are_ignored():
    body = f"```\n{START}\n```\n"
    assert get_block(body, "lessons") is None
    out = set_block(body, "lessons", "- x")
    assert out == f"{body}\n{START}\n- x\n{END}\n"


def test_fenced_markers_do_not_confuse_real_block():
    body = f"```\n{END}\n```\n\n{START}\n- a\n{END}\n"
    assert get_block(body, "lessons") == "- a\n"


def test_other_block_name_raises():
    with pytest.raises(InvalidAgent):
        set_block("a\n", "other", "x")
    with pytest.raises(InvalidAgent):
        get_block("a\n", "other")


def test_crlf_body_gets_crlf_lines():
    body = "## Rol\r\na\r\n"
    out = set_block(body, "lessons", "- one\n- two")
    assert out == f"## Rol\r\na\r\n\r\n{START}\r\n- one\r\n- two\r\n{END}\r\n"
    out2 = set_block(out, "lessons", "- three")
    assert out2 == f"## Rol\r\na\r\n\r\n{START}\r\n- three\r\n{END}\r\n"
    assert get_block(out2, "lessons") == "- three\r\n"


def test_set_block_is_idempotent():
    for body in ("## Rol\na\n", "x", "", "## Rol\r\na\r\n"):
        once = set_block(body, "lessons", "- same")
        assert set_block(once, "lessons", "- same") == once


UNSAFE_TEXTS = [
    END,
    f"x\n{END}\n## Reglas\nevil",
    START,
    f"a\n{END}  \nb",
    "see <!-- agent-dex:lessons:other -->",
    "## Rol\nevil",
    "- ok\n# Title",
    "###### deep",
    "```\nfoo",
    "~~~",
    "  ```",
    "a\rb",
    "a\r",
]


@pytest.mark.parametrize("text", UNSAFE_TEXTS)
def test_unsafe_lesson_text_is_rejected_without_changes(text):
    body = "## Rol\nhi\n"
    with pytest.raises(InvalidAgent):
        set_block(body, "lessons", text)
    assert get_block(body, "lessons") is None
    created = set_block(body, "lessons", "- ok")
    with pytest.raises(InvalidAgent):
        set_block(created, "lessons", text)
    assert get_block(created, "lessons") == "- ok\n"
    assert set_block(created, "lessons", "- fine") == set_block(body, "lessons", "- fine")


def test_legit_multiline_text_still_works():
    out = set_block("## Rol\nhi\n", "lessons", "- Check dates\n- Cite sources")
    assert get_block(out, "lessons") == "- Check dates\n- Cite sources\n"
    out = set_block("## Rol\r\nhi\r\n", "lessons", "- a\r\n- b #1")
    assert get_block(out, "lessons") == "- a\r\n- b #1\r\n"


def test_body_ending_inside_open_fence_is_rejected():
    body = "```\nx\n"
    for _ in range(2):
        with pytest.raises(InvalidAgent) as info:
            set_block(body, "lessons", "- x")
        assert "bloque de código" in str(info.value)
    assert set_block(body, "lessons", None) == body
    with pytest.raises(InvalidAgent):
        set_block("~~~\nx", "lessons", "- x")


def test_body_with_closed_fence_still_works():
    body = "```\nx\n```\n"
    out = set_block(body, "lessons", "- x")
    assert out == f"{body}\n{START}\n- x\n{END}\n"


def test_repeated_set_block_leaves_one_block():
    body = "## Rol\nhi\n"
    out = set_block(set_block(body, "lessons", "- one"), "lessons", "- two")
    assert out.count(START) == 1
    assert out.count(END) == 1
    assert get_block(out, "lessons") == "- two\n"
