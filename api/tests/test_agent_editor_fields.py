"""Field-level edits: only the blocks of the changed keys are touched."""

from __future__ import annotations

import copy
import difflib

import pytest

from agent_dex.agent_editor import InvalidAgent, set_fields
from agent_dex.agent_editor.frontmatter import parse_values, render, split

BASE = (
    "---\n"
    "# who am I\n"
    "name: code-helper\n"
    "description: Reviews code.\n"
    "\n"
    "# allowed tools\n"
    "tools: Read, Grep\n"
    "model: haiku\n"
    "x-custom: keep me # not a comment of mine\n"
    "# trailing note\n"
    "---\n"
    "Body line 1\n"
    "Body: line 2\n"
)


def edit(text: str, changes: dict[str, object]) -> str:
    return render(set_fields(split(text), changes))


def values(text: str) -> dict:
    return parse_values(split(text))


def changed_old_lines(old: str, new: str) -> list[str]:
    """Lines of `old` that are not present at the same place in `new`."""
    a, b = old.splitlines(keepends=True), new.splitlines(keepends=True)
    out: list[str] = []
    for tag, i1, i2, _j1, _j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if tag != "equal":
            out.extend(a[i1:i2])
    return out


def test_empty_changes_identical() -> None:
    assert edit(BASE, {}) == BASE


def test_input_parts_not_mutated() -> None:
    parts = split(BASE)
    snapshot = copy.deepcopy(parts)
    result = set_fields(parts, {"name": "other", "tools": None, "skills": ["a"]})
    assert parts == snapshot
    assert result is not parts


def test_change_one_field_touches_only_its_line() -> None:
    new = edit(BASE, {"model": "sonnet"})
    assert changed_old_lines(BASE, new) == ["model: haiku\n"]
    assert new == BASE.replace("model: haiku", "model: sonnet")
    assert values(new)["model"] == "sonnet"


def test_replace_keeps_leading_comments_and_position() -> None:
    new = edit(BASE, {"tools": ["Read", "Write"]})
    assert "# allowed tools\ntools: Read, Write\nmodel: haiku\n" in new
    assert new.startswith(BASE.split("tools:")[0])
    assert new.endswith(BASE.split("tools: Read, Grep\n")[1])


def test_add_key_goes_before_trailing_comments() -> None:
    new = edit(BASE, {"color": "red"})
    assert "x-custom: keep me # not a comment of mine\ncolor: red\n# trailing note\n---\n" in new
    assert values(new)["color"] == "red"
    assert changed_old_lines(BASE, new) == []


def test_add_key_without_trailing_block_goes_last() -> None:
    new = edit("---\nname: a\n---\nbody\n", {"model": "haiku"})
    assert new == "---\nname: a\nmodel: haiku\n---\nbody\n"


def test_remove_tools_only_removes_its_block() -> None:
    new = edit(BASE, {"tools": None})
    assert "tools" not in values(new)
    assert "model: haiku\n" in new and "description: Reviews code.\n" in new
    removed = changed_old_lines(BASE, new)
    assert "tools: Read, Grep\n" in removed
    assert all(line in ("\n", "# allowed tools\n", "tools: Read, Grep\n") for line in removed)


def test_remove_multiline_list_block() -> None:
    text = "---\nname: a\ntools:\n  - Read\n  - Grep\nmodel: haiku\n---\nb\n"
    assert edit(text, {"tools": None}) == "---\nname: a\nmodel: haiku\n---\nb\n"


def test_remove_missing_key_is_noop() -> None:
    assert edit(BASE, {"color": None}) == BASE


@pytest.mark.parametrize(
    "value",
    ["a: b", "# x", "x # y", "true", "false", "yes", "no", "null", "123", "1.5", "2026-10-29",
     "", " lead", "trail ", "-dash", "?q", ":c", "[a]", "{a}", "&a", "*a", "!t", "|p", ">f",
     "'s'", '"d"', "%p", "@a", "`b", "tab\there", "ctl\x01x", "ends:", "quote \" and \\ back"],
)
def test_strings_roundtrip_through_yaml(value: str) -> None:
    new = edit(BASE, {"description": value})
    assert values(new)["description"] == value
    assert changed_old_lines(BASE, new) == ["description: Reviews code.\n"]


def test_values_with_colon_or_hash_are_quoted() -> None:
    assert 'description: "a: b"\n' in edit(BASE, {"description": "a: b"})
    assert 'description: "# x"\n' in edit(BASE, {"description": "# x"})


def test_plain_string_written_plain() -> None:
    assert "description: Just words here\n" in edit(BASE, {"description": "Just words here"})


@pytest.mark.parametrize(
    "value",
    ["line one\nline two", "a\n\nb", "first: x\n  indented\n# not comment", "ends\n", " lead\nx",
     "x\ny\n\n", "uni code\nz"],
)
def test_multiline_roundtrip(value: str) -> None:
    for text in (BASE, BASE.replace("\n", "\r\n")):
        new = edit(text, {"description": value})
        assert values(new)["description"] == value
        assert values(new)["model"] == "haiku"
        assert values(new)["x-custom"] == "keep me"


def test_multiline_uses_literal_block() -> None:
    new = edit(BASE, {"description": "one\ntwo"})
    assert "description: |-\n  one\n  two\nmodel" not in new  # blank line + comment follow
    assert "description: |-\n  one\n  two\n\n# allowed tools\n" in new


def test_tools_inline_style_preserved() -> None:
    new = edit(BASE, {"tools": ["Read", "Edit", "Bash"]})
    assert "tools: Read, Edit, Bash\n" in new
    assert values(new)["tools"] == "Read, Edit, Bash"


def test_tools_indented_list_preserved() -> None:
    text = "---\nname: a\ntools:\n    - Read\n    - Grep\nmodel: haiku\n---\nb\n"
    new = edit(text, {"tools": ["Write"]})
    assert new == "---\nname: a\ntools:\n    - Write\nmodel: haiku\n---\nb\n"
    assert values(new)["tools"] == ["Write"]


def test_tools_col0_list_preserved() -> None:
    text = "---\nname: a\ntools:\n- Read\n- Grep\nmodel: haiku\n---\nb\n"
    new = edit(text, {"tools": ["Write", "Edit"]})
    assert new == "---\nname: a\ntools:\n- Write\n- Edit\nmodel: haiku\n---\nb\n"


def test_tools_new_is_comma_string() -> None:
    new = edit("---\nname: a\n---\nb\n", {"tools": ["Read", "Grep"]})
    assert new == "---\nname: a\ntools: Read, Grep\n---\nb\n"


def test_skills_new_is_block_list() -> None:
    new = edit("---\nname: a\n---\nb\n", {"skills": ["one", "two: x"]})
    assert new == '---\nname: a\nskills:\n  - one\n  - "two: x"\n---\nb\n'
    assert values(new)["skills"] == ["one", "two: x"]


def test_skills_existing_list_style_preserved() -> None:
    text = "---\nname: a\nskills:\n- one\n---\nb\n"
    assert edit(text, {"skills": ["x", "y"]}) == "---\nname: a\nskills:\n- x\n- y\n---\nb\n"


def test_empty_skills_removes_key() -> None:
    text = "---\nname: a\nskills:\n  - one\n---\nb\n"
    assert edit(text, {"skills": []}) == "---\nname: a\n---\nb\n"


def test_empty_tools_raises() -> None:
    with pytest.raises(InvalidAgent, match="Quita la clave"):
        edit(BASE, {"tools": []})


def test_crlf_lines_written_with_crlf() -> None:
    text = BASE.replace("\n", "\r\n")
    new = edit(text, {"model": "opus", "skills": ["a"], "color": "blue"})
    assert "\n" not in new.replace("\r\n", "")
    assert new.count("\r\n") == text.count("\r\n") + 3  # color + skills(2 lines)
    assert values(new)["skills"] == ["a"]
    assert changed_old_lines(text, new) == ["model: haiku\r\n"]


def test_missing_eol_before_append() -> None:
    parts = split("---\nname: a\n---\nb\n")
    parts.front_blocks[-1].text = "name: a"
    out = render(set_fields(parts, {"model": "x"}))
    assert out == "---\nname: a\nmodel: x\n---\nb\n"


def test_bom_kept() -> None:
    text = "﻿" + BASE
    new = edit(text, {"model": "opus"})
    assert new.startswith("﻿---\n")
    assert new == text.replace("model: haiku", "model: opus")


def test_no_frontmatter_creates_one() -> None:
    new = edit("Just a body\nline\n", {"name": "n", "description": "d: e"})
    assert new == '---\nname: n\ndescription: "d: e"\n---\nJust a body\nline\n'
    assert values(new) == {"name": "n", "description": "d: e"}


def test_no_frontmatter_uses_crlf_and_bom() -> None:
    new = edit("﻿body\r\nmore\r\n", {"name": "n"})
    assert new == "﻿---\r\nname: n\r\n---\r\nbody\r\nmore\r\n"


def test_no_frontmatter_only_removals_is_noop() -> None:
    assert edit("body\n", {"tools": None}) == "body\n"


def test_invalid_frontmatter_refused() -> None:
    with pytest.raises(InvalidAgent, match="no está cerrado"):
        edit("---\nname: a\nbody never closes\n", {"name": "b"})


def test_unknown_key_raises() -> None:
    with pytest.raises(InvalidAgent, match="campos conocidos"):
        edit(BASE, {"x-custom": "v"})


def test_wrong_value_types_raise() -> None:
    with pytest.raises(InvalidAgent):
        edit(BASE, {"name": 3})
    with pytest.raises(InvalidAgent):
        edit(BASE, {"tools": "Read"})
    with pytest.raises(InvalidAgent):
        edit(BASE, {"skills": [1]})


def test_quoted_key_replaced_in_place() -> None:
    text = '---\n"name": a\nmodel: haiku\n---\nb\n'
    assert edit(text, {"name": "z"}) == "---\nname: z\nmodel: haiku\n---\nb\n"


# ---------------------------------------------------------------------------
# Fix round 1: skills never inline; no owner-written comment is dropped
# ---------------------------------------------------------------------------

SKILLS_STYLES = {
    "inline": "---\nname: a\nskills: val skills\nmodel: x\n---\nb\n",
    "flow": "---\nname: a\nskills: [one, two]\nmodel: x\n---\nb\n",
    "indented": "---\nname: a\nskills:\n    - one\n    - two\nmodel: x\n---\nb\n",
    "col0": "---\nname: a\nskills:\n- one\n- two\nmodel: x\n---\nb\n",
    "absent": "---\nname: a\nmodel: x\n---\nb\n",
    "empty_key": "---\nname: a\nskills:\nmodel: x\n---\nb\n",
}


@pytest.mark.parametrize("style", list(SKILLS_STYLES))
@pytest.mark.parametrize("items", [["q"], ["q", "r: s"], ["true", "1"]])
def test_skills_always_a_yaml_list(style: str, items: list[str]) -> None:
    new = edit(SKILLS_STYLES[style], {"skills": items})
    assert values(new)["skills"] == items
    assert values(new)["model"] == "x"


def test_skills_style_details() -> None:
    new = edit(SKILLS_STYLES["inline"], {"skills": ["q"]})
    assert "skills:\n  - q\nmodel: x\n" in new
    assert "skills:\n    - q\nmodel" in edit(SKILLS_STYLES["indented"], {"skills": ["q"]})
    assert "skills:\n- q\nmodel" in edit(SKILLS_STYLES["col0"], {"skills": ["q"]})
    assert "skills:\n  - q\nmodel" in edit(SKILLS_STYLES["flow"], {"skills": ["q"]})


def test_removed_key_leading_comments_move_to_next_block() -> None:
    new = edit("---\n# header\nname: a\nmodel: x\n---\nb\n", {"name": None})
    assert new == "---\n# header\nmodel: x\n---\nb\n"


def test_removed_last_key_comments_go_to_trailing_block() -> None:
    new = edit("---\nname: a\n# about model\n\nmodel: x\n---\nb\n", {"model": None})
    assert new == "---\nname: a\n# about model\n\n---\nb\n"
    new = edit("---\nname: a\n# about model\nmodel: x\n# end\n---\nb\n", {"model": None})
    assert new == "---\nname: a\n# about model\n# end\n---\nb\n"


def test_removed_key_comments_crlf() -> None:
    text = "---\r\n# header\r\nname: a\r\nmodel: x\r\n---\r\nb\r\n"
    assert edit(text, {"name": None}) == "---\r\n# header\r\nmodel: x\r\n---\r\nb\r\n"
    text = "---\r\nname: a\r\n# about\r\nmodel: x\r\n---\r\nb\r\n"
    assert edit(text, {"model": None}) == "---\r\nname: a\r\n# about\r\n---\r\nb\r\n"


def test_removed_list_keeps_interior_comments() -> None:
    text = "---\nname: a\ntools:\n  - a\n  # keepme\n  - b\nmodel: x\n---\nb\n"
    assert edit(text, {"tools": None}) == "---\nname: a\n  # keepme\nmodel: x\n---\nb\n"


@pytest.mark.parametrize("field", ["tools", "skills"])
def test_interior_comments_survive_rewrite(field: str) -> None:
    text = f"---\nname: a\n{field}:\n  - a\n  # keepme\n  - b\n# second\n  - c\nmodel: x\n---\nb\n"
    new = edit(text, {field: ["q", "r"]})
    assert "  # keepme\n" in new and "# second\n" in new
    assert new.index("# keepme") < new.index("# second")
    assert values(new)[field] == ["q", "r"]
    assert values(new)["model"] == "x"


def test_interior_comments_crlf() -> None:
    text = "---\r\nname: a\r\ntools:\r\n- a\r\n# keepme\r\n- b\r\n---\r\nb\r\n"
    new = edit(text, {"tools": ["z"]})
    assert new == "---\r\nname: a\r\ntools:\r\n- z\r\n# keepme\r\n---\r\nb\r\n"


def test_key_line_trailing_comment_kept() -> None:
    new = edit("---\nname: a # why\n---\nb\n", {"name": "z"})
    assert new == "---\nname: z # why\n---\nb\n"
    assert values(new)["name"] == "z"
    new = edit("---\ntools: a, b # t\n---\nb\n", {"tools": None})
    assert new == "---\n# t\n---\nb\n"


def test_random_files_keep_every_comment_and_untouched_blocks() -> None:
    import random

    rng = random.Random(20261030)
    fields = ["name", "description", "model", "color", "tools", "skills", "x-custom"]
    for case in range(500):
        eol = rng.choice(["\n", "\r\n"])
        keys = rng.sample(fields, rng.randint(0, len(fields)))
        lines: list[str] = []
        counter = 0
        expected_old: dict[str, object] = {}
        for key in keys:
            for _ in range(rng.randint(0, 2)):
                counter += 1
                lines.append(f"# c{counter}")
            if key in ("tools", "skills") and rng.random() < 0.6:
                indent = rng.choice(["", "  "])
                lines.append(f"{key}:")
                items = [f"i{n}" for n in range(rng.randint(1, 3))]
                for n, item in enumerate(items):
                    if n and rng.random() < 0.5:
                        counter += 1
                        lines.append(f"{indent}# c{counter}")
                    lines.append(f"{indent}- {item}")
                expected_old[key] = items
            elif key == "skills":
                lines.append("skills: [i0, i1]")
                expected_old[key] = ["i0", "i1"]
            else:
                lines.append(f"{key}: v{case}")
                expected_old[key] = f"v{case}"
        for _ in range(rng.randint(0, 2)):
            counter += 1
            lines.append(f"# c{counter}")
        text = "---" + eol + "".join(line + eol for line in lines) + "---" + eol + "body" + eol
        changes: dict[str, object] = {}
        for key in rng.sample(fields[:6], rng.randint(0, 4)):
            if key in ("tools", "skills"):
                changes[key] = rng.choice([None, ["n1"], ["n1", "n2"]])
            else:
                changes[key] = rng.choice([None, "new: val", "plain"])
        new = edit(text, changes)
        assert new.count("# c") == text.count("# c"), (text, changes, new)
        assert new.endswith("---" + eol + "body" + eol)
        got = values(new)
        for key, old in expected_old.items():
            if key not in changes:
                assert got[key] == old, (text, changes, new)
        for key, value in changes.items():
            if value is None:
                assert key not in got, (text, changes, new)
            elif key == "skills" or (key == "tools" and isinstance(expected_old.get("tools"), list)):
                assert got[key] == value, (text, changes, new)
            elif key == "tools":
                assert got[key] == ", ".join(value), (text, changes, new)  # type: ignore[arg-type]
            else:
                assert got[key] == value, (text, changes, new)
        assert render(split(new)) == new
