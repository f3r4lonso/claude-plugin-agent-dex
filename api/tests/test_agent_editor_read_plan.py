"""AgentEditor.read / plan / check_external (task M8)."""

from __future__ import annotations

import pytest

from agent_dex.agent_editor import (
    AgentEditor,
    InvalidAgent,
    NotFound,
    ReadOnly,
    TooLarge,
    list_versions,
)
from agent_dex.agent_editor.body import BLOCK_MARKERS
from agent_dex.agent_editor.paths import PLUGIN_READ_ONLY_REASON

from .editor_helpers import (
    CRLF_BOM,
    add_plugin_agent,
    agent_id,
    make_editor,
    reviewer_path,
    sha,
    user_agent,
)

START, END = BLOCK_MARKERS["lessons"]


def test_agent_editor_is_exported():
    import agent_dex.agent_editor as pkg

    assert pkg.AgentEditor is AgentEditor
    assert "AgentEditor" in pkg.__all__
    assert "file_hash" in pkg.__all__


# ---------------------------------------------------------------- read


def test_read_reviewer(settings, tmp_path):
    ed = make_editor(settings)
    rid = agent_id(settings, "reviewer")
    doc = ed.read(rid)
    raw = reviewer_path(settings).read_bytes()
    assert doc.id == rid
    assert doc.scope == "user"
    assert doc.editable is True and doc.read_only_reason is None
    assert doc.hash == sha(raw)
    assert doc.mtime == reviewer_path(settings).stat().st_mtime
    fm = doc.frontmatter
    assert fm["name"] == "reviewer"
    assert fm["description"] == "Reviews code"
    assert fm["model"] == "haiku"
    assert fm["color"] is None
    assert fm["tools"] == ["Read", "Grep"]
    assert fm["skills"] == []
    assert fm["extra_keys"] == []
    eol = "\r\n" if b"\r\n" in raw else "\n"  # the conftest fixture uses the OS line ending
    assert doc.body == f"You review code.{eol}"
    assert doc.sections == [{"title": None, "canonical": "rol", "text": f"You review code.{eol}"}]
    assert doc.managed_blocks == {}
    assert str(tmp_path) not in doc.display_path
    assert doc.display_path.endswith("reviewer.md")


def test_read_tools_absent_is_none_and_extra_keys(settings):
    user_agent(
        settings,
        "full.md",
        b"---\nname: full\ndescription: d\nskills:\n  - a\n  - b\npermissionMode: plan\nhooks: {}\n---\nX\n",
    )
    doc = make_editor(settings).read(agent_id(settings, "full"))
    assert doc.frontmatter["tools"] is None
    assert doc.frontmatter["skills"] == ["a", "b"]
    assert doc.frontmatter["extra_keys"] == ["permissionMode", "hooks"]


def test_read_broken_does_not_raise(settings):
    ed = make_editor(settings)
    doc = ed.read(agent_id(settings, "broken"))
    assert doc.frontmatter["name"] == ""
    assert doc.frontmatter["tools"] is None
    assert any("encabezado" in w for w in doc.warnings)
    assert doc.editable is True
    assert "body" in doc.body


def test_read_unclosed_header_returns_raw_text(settings):
    user_agent(settings, "open.md", b"---\nname: open\nno closing fence\n")
    doc = make_editor(settings).read(agent_id(settings, "open"))
    assert doc.body == "---\nname: open\nno closing fence\n"
    assert any("encabezado" in w for w in doc.warnings)


def test_read_plugin_is_readable_but_read_only(settings, tmp_path):
    add_plugin_agent(settings)
    doc = make_editor(settings).read(agent_id(settings, "helper", "plugin"))
    assert doc.scope == "plugin"
    assert doc.editable is False
    assert doc.read_only_reason == PLUGIN_READ_ONLY_REASON
    assert doc.frontmatter["name"] == "helper"
    assert str(tmp_path) not in doc.display_path


def test_read_large_file_not_editable(settings):
    user_agent(settings, "big.md", b"---\nname: big\ndescription: d\n---\n" + b"x" * (300 * 1024))
    doc = make_editor(settings).read(agent_id(settings, "big"))
    assert doc.editable is False
    assert "256" in (doc.read_only_reason or "")


def test_read_too_large(settings):
    path = user_agent(settings, "huge.md", b"---\nname: huge\ndescription: d\n---\nx\n")
    rid = agent_id(settings, "huge")
    path.write_bytes(b"---\nname: huge\ndescription: d\n---\n" + b"x" * (520 * 1024))
    with pytest.raises(TooLarge):
        make_editor(settings).read(rid)


def test_read_invalid_utf8(settings):
    user_agent(settings, "bad.md", b"---\nname: bad\ndescription: d\n---\n\xff\xfe body\n")
    with pytest.raises(InvalidAgent):
        make_editor(settings).read(agent_id(settings, "bad"))


def test_read_unknown_id(settings):
    with pytest.raises(NotFound):
        make_editor(settings).read("agent-nope-000000")


def test_read_lessons_block(settings):
    text = f"---\nname: les\ndescription: d\n---\nBody\n\n{START}\n- uno\n{END}\n"
    user_agent(settings, "les.md", text.encode())
    doc = make_editor(settings).read(agent_id(settings, "les"))
    assert doc.managed_blocks == {"lessons": "- uno\n"}


def test_read_damaged_block_is_warning(settings):
    text = f"---\nname: dam\ndescription: d\n---\nBody\n{START}\n- uno\n"
    user_agent(settings, "dam.md", text.encode())
    doc = make_editor(settings).read(agent_id(settings, "dam"))
    assert doc.managed_blocks == {}
    assert any("lecciones" in w for w in doc.warnings)


def test_read_warnings_from_validate(settings):
    user_agent(settings, "notools.md", b"---\nname: notools\ndescription: d\n---\nX\n")
    doc = make_editor(settings).read(agent_id(settings, "notools"))
    assert any("herramientas" in w for w in doc.warnings)


# ---------------------------------------------------------------- plan


def test_plan_model_change_does_not_write(settings):
    ed = make_editor(settings)
    rid = agent_id(settings, "reviewer")
    before = reviewer_path(settings).read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    assert reviewer_path(settings).read_bytes() == before
    assert list_versions(settings, "user--reviewer") == []
    assert plan.rendered_file == before.decode().replace("model: haiku", "model: sonnet")
    assert "Cambió el modelo: haiku → sonnet" in plan.changes
    assert "-model: haiku" in plan.hunks and "+model: sonnet" in plan.hunks
    assert plan.errors == [] and plan.risks == [] and plan.needs_confirmation is False


def test_plan_model_from_inherit_phrase(settings):
    user_agent(settings, "nm.md", b"---\nname: nm\ndescription: d\ntools: Read\n---\nX\n")
    plan = make_editor(settings).plan(agent_id(settings, "nm"), {"frontmatter": {"model": "sonnet"}})
    assert "Cambió el modelo: heredar → sonnet" in plan.changes


def test_plan_add_bash_is_risky(settings):
    ed = make_editor(settings)
    plan = ed.plan(agent_id(settings, "reviewer"), {"frontmatter": {"tools": ["Read", "Grep", "Bash"]}})
    assert "Añadiste la herramienta Bash" in plan.changes
    assert plan.risks == [{"id": "tool:Bash", "text": "Podrá ejecutar comandos en tu ordenador.", "level": "high"}]
    assert plan.needs_confirmation is True


def test_plan_remove_tool_and_skill_phrases(settings):
    user_agent(
        settings, "sk.md", b"---\nname: sk\ndescription: d\ntools: Read, Grep\nskills:\n  - alpha\n---\nX\n"
    )
    plan = make_editor(settings).plan(
        agent_id(settings, "sk"), {"frontmatter": {"tools": ["Read"], "skills": ["beta"]}}
    )
    assert "Quitaste la herramienta Grep" in plan.changes
    assert "Quitaste la skill alpha" in plan.changes
    assert "Añadiste la skill beta" in plan.changes
    assert plan.risks == []


def test_plan_skill_with_scripts_uses_flags(settings):
    ed = make_editor(settings, skill_flags=lambda s: s == "runner")
    plan = ed.plan(agent_id(settings, "reviewer"), {"frontmatter": {"skills": ["runner"]}})
    assert [r["id"] for r in plan.risks] == ["skill:runner"]


def test_plan_description_and_body_phrases(settings):
    ed = make_editor(settings)
    plan = ed.plan(
        agent_id(settings, "reviewer"),
        {"frontmatter": {"description": "Otra"}, "body": "Nuevo cuerpo.\n"},
    )
    assert "Cambió la descripción" in plan.changes
    assert "Cambiaron las instrucciones" in plan.changes
    eol = "\r\n" if "\r\n" in plan.rendered_file else "\n"
    assert plan.rendered_file.endswith(f"---{eol}Nuevo cuerpo.{eol}")


def test_plan_lessons_block(settings):
    ed = make_editor(settings)
    plan = ed.plan(agent_id(settings, "reviewer"), {"lessons_block": "- Lee antes de opinar.\n"})
    assert START in plan.rendered_file
    assert "Cambiaron las lecciones" in plan.changes
    assert "Cambiaron las instrucciones" not in plan.changes


def test_plan_validation_error(settings):
    plan = make_editor(settings).plan(agent_id(settings, "reviewer"), {"frontmatter": {"description": ""}})
    assert plan.errors and any("descripción" in e for e in plan.errors)


def test_plan_plugin_read_only(settings):
    add_plugin_agent(settings)
    with pytest.raises(ReadOnly):
        make_editor(settings).plan(agent_id(settings, "helper", "plugin"), {"body": "x\n"})


def test_plan_too_large(settings):
    user_agent(settings, "big.md", b"---\nname: big\ndescription: d\n---\n" + b"x" * (300 * 1024))
    with pytest.raises(TooLarge):
        make_editor(settings).plan(agent_id(settings, "big"), {"body": "x\n"})


def test_plan_broken_frontmatter_raises(settings):
    with pytest.raises(InvalidAgent):
        make_editor(settings).plan(agent_id(settings, "broken"), {"body": "x\n"})


@pytest.mark.parametrize(
    "edit",
    [
        {"color_of_sky": "blue"},
        {"frontmatter": "model: opus"},
        {"frontmatter": {"hooks": "x"}},
        {"body": 5},
        {"lessons_block": 3},
        "not a dict",
    ],
)
def test_plan_rejects_bad_edits(settings, edit):
    with pytest.raises(InvalidAgent):
        make_editor(settings).plan(agent_id(settings, "reviewer"), edit)


def test_plan_preserves_bom_and_crlf(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    plan = make_editor(settings).plan(agent_id(settings, "crlf"), {"frontmatter": {"model": "opus"}})
    data = plan.rendered_file.encode("utf-8")
    assert data.startswith(b"\xef\xbb\xbf")
    assert data.count(b"\n") == data.count(b"\r\n")
    assert data == CRLF_BOM.replace(b"model: haiku", b"model: opus")


# ---------------------------------------------------------------- check_external


def test_check_external(settings):
    ed = make_editor(settings)
    rid = agent_id(settings, "reviewer")
    doc = ed.read(rid)
    assert ed.check_external(rid, doc.hash) == {"changed": False, "current_hash": doc.hash}
    reviewer_path(settings).write_bytes(b"---\nname: reviewer\ndescription: x\n---\nchanged\n")
    result = ed.check_external(rid, doc.hash)
    assert result["changed"] is True
    assert result["current_hash"] == sha(reviewer_path(settings).read_bytes())


# ---------------------------------------------------------------- warnings and `against` (task A3)


def test_plan_fills_warnings(settings):
    plan = make_editor(settings).plan(
        agent_id(settings, "reviewer"), {"frontmatter": {"tools": ["Read", "Bsh"]}}
    )
    assert any("Bsh" in w for w in plan.warnings)
    assert plan.errors == []


def test_plan_against_current_equals_default(settings):
    ed = make_editor(settings)
    rid = agent_id(settings, "reviewer")
    edit = {"frontmatter": {"model": "sonnet"}}
    assert ed.plan(rid, edit, against="current") == ed.plan(rid, edit)
    assert ed.plan(rid, edit, against=None) == ed.plan(rid, edit)


def test_plan_against_version_uses_that_text_as_baseline(settings):
    ed = make_editor(settings)
    rid = agent_id(settings, "reviewer")
    first = ed.plan(rid, {"frontmatter": {"tools": ["Read", "Grep", "Bash"]}})
    ed.apply(rid, first, ed.read(rid).hash, ["tool:Bash"], "studio")
    initial = ed.list_versions(rid)[-1]
    # Current file already has Bash: against current there is no change; against the initial there is.
    same = ed.plan(rid, {"frontmatter": {"model": "haiku"}})
    assert same.changes == [] and same.risks == []
    plan = ed.plan(rid, {"frontmatter": {"model": "haiku"}}, against=initial.id)
    assert "Añadiste la herramienta Bash" in plan.changes
    assert [r["id"] for r in plan.risks] == ["tool:Bash"] and plan.needs_confirmation is True
    assert "+tools: Read, Grep, Bash" in plan.hunks or any(h.startswith("+tools") for h in plan.hunks)


def test_plan_against_unknown_version(settings):
    with pytest.raises(NotFound):
        make_editor(settings).plan(agent_id(settings, "reviewer"), {"body": "x\n"}, against="v-nope")


def test_plan_against_does_not_write(settings):
    ed = make_editor(settings)
    rid = agent_id(settings, "reviewer")
    ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "opus"}}), ed.read(rid).hash, [], "studio")
    initial = ed.list_versions(rid)[-1]
    before = reviewer_path(settings).read_bytes()
    n = len(ed.list_versions(rid))
    ed.plan(rid, {"body": "z\n"}, against=initial.id)
    assert reviewer_path(settings).read_bytes() == before
    assert len(ed.list_versions(rid)) == n


# ---------------------------------------------------------------- line endings (A3 fix round 1)

LF_BODY = "You help.\n\n## Reglas\n- Sé muy breve.\n"


def _only_crlf(text: str) -> bool:
    return "\n" not in text.replace("\r\n", "") and "\r" not in text.replace("\r\n", "")


def test_plan_lf_body_on_crlf_bom_file_keeps_crlf(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    plan = make_editor(settings).plan(agent_id(settings, "crlf"), {"body": LF_BODY})
    out = plan.rendered_file
    assert out.startswith("﻿---\r\n")
    assert _only_crlf(out)
    original = CRLF_BOM.decode("utf-8").split("\r\n")
    rendered = out.split("\r\n")
    assert [(a, b) for a, b in zip(original, rendered, strict=True) if a != b] == [
        ("- Sé breve.", "- Sé muy breve.")
    ]
    assert [h for h in plan.hunks if h[:1] in "+-" and not h.startswith(("+++", "---"))] == [
        "-- Sé breve.",
        "+- Sé muy breve.",
    ]


def test_plan_same_body_other_endings_is_identical(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    body = "You help.\n\n## Reglas\n- Sé breve.\n"
    plan = make_editor(settings).plan(agent_id(settings, "crlf"), {"body": body})
    assert plan.rendered_file.encode("utf-8") == CRLF_BOM
    assert plan.changes == [] and plan.hunks == []


def test_plan_crlf_body_on_lf_file_has_no_cr(settings):
    user_agent(settings, "lf.md", b"---\nname: lf\ndescription: d\ntools: Read\n---\nA\n")
    plan = make_editor(settings).plan(agent_id(settings, "lf"), {"body": "Uno.\r\nDos.\rTres.\n"})
    assert "\r" not in plan.rendered_file
    assert plan.rendered_file.endswith("---\nUno.\nDos.\nTres.\n")


def test_plan_mixed_file_uses_dominant_eol(settings):
    user_agent(
        settings, "mix.md", b"---\r\nname: mix\r\ndescription: d\r\ntools: Read\r\n---\r\nA\r\nB\r\nC\nD\r\n"
    )
    plan = make_editor(settings).plan(agent_id(settings, "mix"), {"body": "X\nY\n"})
    assert plan.rendered_file.endswith("---\r\nX\r\nY\r\n")
    user_agent(settings, "mix2.md", b"---\nname: mix2\ndescription: d\ntools: Read\n---\nA\nB\nC\r\nD\n")
    plan = make_editor(settings).plan(agent_id(settings, "mix2"), {"body": "X\r\nY\r\n"})
    assert "\r" not in plan.rendered_file


def test_plan_lessons_block_lf_on_crlf_file(settings):
    user_agent(settings, "crlf.md", CRLF_BOM)
    plan = make_editor(settings).plan(
        agent_id(settings, "crlf"), {"lessons_block": "- Uno.\n- Dos.\n"}
    )
    assert START in plan.rendered_file and _only_crlf(plan.rendered_file)


def test_set_managed_block_lf_text_on_crlf_file_stays_crlf(settings):
    path = user_agent(settings, "crlf.md", CRLF_BOM)
    ed = make_editor(settings)
    rid = agent_id(settings, "crlf")
    ed.set_managed_block(rid, "lessons", "- Uno.\n- Dos.\n", sha(path.read_bytes()), "studio")
    assert _only_crlf(path.read_bytes().decode("utf-8"))
