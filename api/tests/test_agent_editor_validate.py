from __future__ import annotations

import dataclasses

import pytest

from agent_dex.agent_editor import (
    Draft,
    Risk,
    ValidationResult,
    load_catalog,
    parse_values,
    risks_between,
    split,
    validate,
)

CAT = load_catalog()


def make(**kw) -> Draft:
    base = {"name": "revisor", "description": "Revisa codigo", "tools": ["Read", "Grep"], "scope": "user"}
    base.update(kw)
    return Draft(**base)


def codes(issues) -> set[str]:
    return {i.code for i in issues}


def run(draft=None, siblings=None, original_name=None, **kw):
    return validate(draft or make(**kw), siblings or [], CAT, original_name)


# ---- 3.6 validation ----


def test_valid_draft_is_ok():
    res = run()
    assert isinstance(res, ValidationResult)
    assert res.ok and not res.errors and not res.warnings


def test_missing_name_is_error():
    res = run(name="")
    assert "name_missing" in codes(res.errors) and not res.ok


def test_missing_description_is_error_with_message():
    res = run(description="  ")
    issue = next(i for i in res.errors if i.code == "description_missing")
    assert issue.message == "Falta la descripción: sin ella Claude no sabrá cuándo usar este agente."
    assert issue.field == "description" and issue.level == "error"


@pytest.mark.parametrize("name", ["a:b", "-lead", "has space", "x" * 257])
def test_name_breaking_verified_rule_is_error(name):
    assert "name_invalid" in codes(run(name=name).errors)


def test_name_format_new_name_is_error():
    res = run(name="Revisor_Uno")
    issue = next(i for i in res.errors if i.code == "name_format")
    assert issue.message == "Usa solo minúsculas, números y guiones."


def test_name_format_created_without_original_is_error():
    assert "name_format" in codes(run(name="Mixed", original_name=None).errors)


def test_name_format_unchanged_existing_is_warning_only():
    res = run(name="MixedCase", original_name="MixedCase")
    assert res.ok
    assert "name_format" in codes(res.warnings)


def test_name_format_changed_existing_is_error():
    res = run(name="OtherCase", original_name="MixedCase")
    assert "name_format" in codes(res.errors)


def test_duplicate_name_same_scope_user():
    res = run(siblings=[("revisor", "user")])
    issue = next(i for i in res.errors if i.code == "name_taken")
    assert issue.message == "Ya existe un agente 'revisor' en tu carpeta de usuario."


def test_duplicate_name_same_scope_project():
    res = run(make(scope="project"), siblings=[("revisor", "project")])
    issue = next(i for i in res.errors if i.code == "name_taken")
    assert issue.message == "Ya existe un agente 'revisor' en tu proyecto."


def test_same_name_other_scope_is_warning():
    res = run(siblings=[("revisor", "project")])
    assert res.ok
    issue = next(i for i in res.warnings if i.code == "name_shadow")
    assert "uno tapará al otro" in issue.message


def test_different_name_no_conflict():
    assert run(siblings=[("otro", "user")]).ok


def test_unknown_tool_suggests_close_match():
    res = run(tools=["Bsh"])
    issue = next(i for i in res.warnings if i.code == "tool_unknown")
    assert issue.message == "No conozco la herramienta 'Bsh'. ¿Querías decir 'Bash'?"
    assert res.ok


def test_unknown_tool_without_suggestion():
    res = run(tools=["Zzzzzzzz"])
    issue = next(i for i in res.warnings if i.code == "tool_unknown")
    assert "Querías decir" not in issue.message


def test_mcp_and_filtered_tools_accepted():
    res = run(tools=["mcp__github__create_issue", "mcp__*", "Bash(git:*)", "Read"])
    assert "tool_unknown" not in codes(res.warnings)


def test_filtered_tool_with_unknown_base_warns():
    assert "tool_unknown" in codes(run(tools=["Bsh(git:*)"]).warnings)


@pytest.mark.parametrize("model", ["sonnet", "inherit", "claude-sonnet-4-5", "claude-opus-4-1[1m]"])
def test_known_models(model):
    assert "model_unknown" not in codes(run(model=model).warnings)


def test_unknown_model_warns():
    res = run(model="gpt-9")
    issue = next(i for i in res.warnings if i.code == "model_unknown")
    assert issue.message == "Ese modelo no está en la lista; se guardará igual."
    assert res.ok


def test_unknown_color_warns():
    assert "color_unknown" in codes(run(color="magenta").warnings)
    assert "color_unknown" not in codes(run(color="red").warnings)


def test_no_tools_warns():
    res = run(tools=None)
    issue = next(i for i in res.warnings if i.code == "tools_absent")
    assert issue.message == "Sin lista de herramientas, este agente puede usar todas."


def test_long_description_warns():
    res = run(description="d" * 1025)
    assert "description_long" in codes(res.warnings) and res.ok
    assert "description_long" not in codes(run(description="d" * 1024).warnings)


def test_file_over_256kb_is_error():
    res = run(body="x" * (256 * 1024 + 1))
    assert "too_large" in codes(res.errors)
    assert "too_large" not in codes(run(body="x" * 1000).errors)


def test_invalid_permission_mode_is_error():
    res = run(permission_mode="godmode")
    assert "permission_mode_unknown" in codes(res.errors)
    assert run(permission_mode="acceptEdits").ok


# ---- secrets ----


def fake_secrets() -> dict[str, str]:
    return {
        "api key": "sk-" + "a" * 30,
        "AWS key": "AKIA" + "A1" * 8,
        "GitHub token": "ghp_" + "b" * 36,
        "Slack token": "xoxb-" + "1" * 12 + "-" + "c" * 12,
        "private key": "-----BEGIN " + "RSA " + "PRIVATE KEY-----",
        "bearer token": "Bearer " + "d" * 30,
        "JWT": "eyJ" + "e" * 12 + "." + "f" * 12 + "." + "g" * 12,
        "personal path": "C:" + "\\Users\\" + "someone" + "\\docs",
        "personal path (Linux)": "/home/" + "someone" + "/docs",
        "personal path (macOS)": "/Users/" + "someone" + "/docs",
    }


@pytest.mark.parametrize("kind", list(fake_secrets()))
def test_secret_in_body_is_error_and_never_echoed(kind):
    secret = fake_secrets()[kind]
    res = run(body=f"Use this: {secret} please")
    issues = [i for i in res.errors if i.code == "secret"]
    assert issues, kind
    for issue in issues:
        assert secret not in issue.message
        assert secret not in repr(issue)
    assert any(kind in i.message for i in issues)
    assert any("Quítala antes de guardar" in i.message for i in issues)


def test_secret_in_description_is_error():
    res = run(description="key " + "sk-" + "a" * 30)
    assert any(i.code == "secret" and i.field == "description" for i in res.errors)


def test_plain_text_has_no_secret():
    assert run(body="Revisa el código y sigue la guía de estilo. Usa sk-learn si hace falta.").ok


# ---- 3.9 risks ----


def ids(risks):
    return {r.id for r in risks}


def rb(old_kw, new_kw, **kw):
    return risks_between(make(**old_kw), make(**new_kw), CAT, **kw)


def test_add_bash_risk():
    risks = rb({}, {"tools": ["Read", "Grep", "Bash"]})
    assert ids(risks) == {"tool:Bash"}
    assert risks[0].text == "Podrá ejecutar comandos en tu ordenador."
    assert isinstance(risks[0], Risk)


def test_add_powershell_risk():
    risks = rb({}, {"tools": ["Read", "PowerShell"]})
    assert ids(risks) == {"tool:PowerShell"}
    assert risks[0].text == "Podrá ejecutar comandos en tu ordenador."


def test_add_filtered_bash_risk():
    assert ids(rb({}, {"tools": ["Read", "Bash(git:*)"]})) == {"tool:Bash"}


@pytest.mark.parametrize("tool", ["Write", "Edit", "NotebookEdit"])
def test_add_file_tools_risk(tool):
    risks = rb({}, {"tools": ["Read", tool]})
    assert ids(risks) == {f"tool:{tool}"}
    assert risks[0].text == "Podrá crear y modificar archivos."


@pytest.mark.parametrize("tool", ["WebFetch", "WebSearch", "mcp__github__issues"])
def test_add_network_tools_risk(tool):
    risks = rb({}, {"tools": ["Read", tool]})
    assert ids(risks) == {f"tool:{tool}"}
    assert risks[0].text == "Podrá salir a internet / usar un servicio externo."


def test_add_harmless_tool_no_risk():
    assert rb({}, {"tools": ["Read", "Grep", "Glob", "TodoWrite"]}) == []


def test_remove_tools_list_risk():
    risks = rb({}, {"tools": None})
    assert ids(risks) == {"tools:inherit-all"}
    assert risks[0].text == "Podrá usar todas las herramientas, incluidas las que añadas en el futuro."
    assert risks[0].level == "high"


def test_absent_to_absent_no_risk():
    assert rb({"tools": None}, {"tools": None}) == []


def test_absent_to_list_reduces_power():
    assert rb({"tools": None}, {"tools": ["Read", "Bash"]}) == []


def test_existing_tools_never_retrigger():
    assert rb({"tools": ["Bash", "Write"]}, {"tools": ["Bash", "Write", "Read"]}) == []


def test_permission_mode_more_permissive():
    risks = rb({}, {"permission_mode": "acceptEdits"})
    assert ids(risks) == {"permission:acceptEdits"}
    assert risks[0].text == "Hará cosas sin preguntarte."
    assert risks[0].level == "high"


def test_permission_mode_auto_from_default_explicit():
    assert ids(rb({"permission_mode": "default"}, {"permission_mode": "auto"})) == {"permission:auto"}


def test_bypass_is_extreme():
    risks = rb({"permission_mode": "acceptEdits"}, {"permission_mode": "bypassPermissions"})
    assert ids(risks) == {"permission:bypassPermissions"}
    assert risks[0].level == "extreme"


@pytest.mark.parametrize(
    ("old", "new"),
    [
        ("acceptEdits", "default"),
        ("bypassPermissions", "plan"),
        ("auto", "acceptEdits"),
        ("default", "dontAsk"),
        ("acceptEdits", None),
        ("plan", "plan"),
    ],
)
def test_permission_mode_not_more_permissive_no_risk(old, new):
    assert rb({"permission_mode": old}, {"permission_mode": new}) == []


@pytest.mark.parametrize("key", ["hooks", "mcpServers"])
def test_new_extra_key_risk(key):
    risks = rb({}, {"extra_keys": [key]})
    assert ids(risks) == {f"extra:{key}"}
    assert risks[0].text == "Ejecutará programas propios en tu ordenador."


def test_existing_extra_key_no_risk_and_other_keys_ignored():
    assert rb({"extra_keys": ["hooks"]}, {"extra_keys": ["hooks", "maxTurns"]}) == []
    assert rb({}, {"extra_keys": ["maxTurns"]}) == []


def test_skill_with_scripts_risk():
    flags = {"scripty": True, "plain": False}
    risks = rb({}, {"skills": ["scripty", "plain"]}, skill_flags=lambda n: flags[n])
    assert ids(risks) == {"skill:scripty"}
    assert risks[0].text == "Esta skill incluye programas que se pueden ejecutar."


def test_skill_already_assigned_no_risk():
    assert rb({"skills": ["scripty"]}, {"skills": ["scripty"]}, skill_flags=lambda n: True) == []


def test_skill_flags_default_none_no_risk():
    assert rb({}, {"skills": ["scripty"]}) == []


def test_remove_disallowed_tool_risk():
    risks = rb({"disallowed_tools": ["Bash", "Write"]}, {"disallowed_tools": ["Write"]})
    assert ids(risks) == {"disallowed:Bash"}
    assert risks[0].text == "Podrá usar herramientas que antes tenía prohibidas."


def test_remove_whole_disallowed_list_risk():
    assert ids(rb({"disallowed_tools": ["Bash"]}, {"disallowed_tools": None})) == {"disallowed:Bash"}


def test_adding_disallowed_no_risk():
    assert rb({"disallowed_tools": ["Bash"]}, {"disallowed_tools": ["Bash", "Write"]}) == []
    assert rb({}, {"disallowed_tools": ["Bash"]}) == []


def test_reduction_of_power_gives_no_risks():
    old = make(tools=None, skills=["scripty"], permission_mode="bypassPermissions", extra_keys=["hooks"])
    new = make(tools=["Read"], skills=[], permission_mode="plan", extra_keys=[], disallowed_tools=["Bash"])
    assert risks_between(old, new, CAT, skill_flags=lambda n: True) == []


def test_noop_gives_no_risks():
    d = make(tools=["Bash", "mcp__x__y"], permission_mode="auto", extra_keys=["hooks"], skills=["s"])
    assert risks_between(d, dataclasses.replace(d), CAT, skill_flags=lambda n: True) == []


def test_revert_to_stronger_version_uses_same_function():
    weak, strong = make(tools=["Read"]), make(tools=["Read", "Bash"])
    assert ids(risks_between(weak, strong, CAT)) == {"tool:Bash"}
    assert risks_between(strong, weak, CAT) == []


# ---- real fixture ----


def test_fixture_reviewer_validates_with_expected_warnings(settings):
    text = (settings.claude_home / "agents" / "reviewer.md").read_text(encoding="utf-8")
    parts = split(text)
    values = parse_values(parts)
    tools = values["tools"]
    if isinstance(tools, str):
        tools = [t.strip() for t in tools.split(",") if t.strip()]
    draft = Draft(
        name=values["name"],
        description=values["description"],
        model=values.get("model"),
        tools=tools,
        body=parts.body,
        scope="user",
        file_stem="reviewer",
    )
    res = validate(draft, [], CAT, original_name="reviewer")
    assert res.ok
    assert res.warnings == []


# ---- fix round 1 ----


@pytest.mark.parametrize("old", ["plan", "dontAsk"])
def test_strict_mode_to_absent_is_escalation(old):
    risks = rb({"permission_mode": old}, {"permission_mode": None})
    assert ids(risks) == {"permission:default"}
    assert risks[0].text == "Hará cosas sin preguntarte."


def test_plan_to_default_still_flagged():
    assert ids(rb({"permission_mode": "plan"}, {"permission_mode": "default"})) == {"permission:default"}


def test_default_to_absent_not_flagged():
    assert rb({"permission_mode": "default"}, {"permission_mode": None}) == []


def test_absent_to_absent_mode_not_flagged():
    assert rb({"permission_mode": None}, {"permission_mode": None}) == []


def test_unknown_mode_counts_as_default_rank():
    assert rb({"permission_mode": "weird"}, {"permission_mode": "default"}) == []
    assert ids(rb({"permission_mode": "plan"}, {"permission_mode": "weird"})) == {"permission:weird"}
    assert rb({"permission_mode": "weird"}, {"permission_mode": None}) == []


def test_mode_names_compared_stripped_and_casefolded():
    assert ids(rb({}, {"permission_mode": " ACCEPTEDITS "})) == {"permission:acceptEdits"}
    assert rb({"permission_mode": "acceptEdits"}, {"permission_mode": "acceptedits "}) == []


@pytest.mark.parametrize("slug", ["risk-free-looking-text-long-enough", "disk-usage-report-generator-tool-please"])
def test_hyphenated_slugs_are_not_secrets(slug):
    assert run(body=f"Mira {slug} aqui").ok
    assert run(description=slug).ok


@pytest.mark.parametrize("prefix", [" ", '"', "=", "'", "("])
def test_fake_key_after_boundary_still_caught(prefix):
    res = run(body="x" + prefix + "sk-" + "a" * 30)
    assert "secret" in codes(res.errors)


def test_other_token_patterns_need_left_boundary():
    assert run(body="zAKIA" + "A1" * 8).ok
    assert run(body="zghp_" + "b" * 36).ok
    assert run(body="zxoxb-" + "1" * 12).ok
    assert "secret" in codes(run(body="key=AKIA" + "A1" * 8).errors)


def test_windows_path_without_trailing_backslash_caught():
    res = run(body="en C:" + "\\Users\\" + "someone")
    assert "secret" in codes(res.errors)


def test_posix_home_without_trailing_slash_caught():
    assert "secret" in codes(run(body="ruta /home/" + "someone y mas").errors)
    assert "secret" in codes(run(body="ruta /Users/" + "someone").errors)


def test_url_paths_are_not_personal_paths():
    assert run(body="ver https://example.com/home/page/x y https://example.com/Users/list/all").ok


def test_tool_names_normalised_case_and_spaces():
    assert ids(rb({}, {"tools": ["Read", " BASH "]})) == {"tool:Bash"}
    assert ids(rb({}, {"tools": ["Read", "bash"]})) == {"tool:Bash"}
    assert rb({"tools": ["Bash"]}, {"tools": [" bash "]}) == []


def test_comma_joined_tools_split():
    assert ids(rb({}, {"tools": ["Bash,Write"]})) == {"tool:Bash", "tool:Write"}
    assert rb({"tools": ["Bash", "Write"]}, {"tools": ["Write, Bash"]}) == []


def test_star_is_inherit_all():
    assert ids(rb({}, {"tools": ["*"]})) == {"tools:inherit-all"}
    assert rb({"tools": ["*"]}, {"tools": None}) == []
    assert rb({"tools": ["Read", "*"]}, {"tools": ["*"]}) == []


def test_extra_keys_normalised():
    assert ids(rb({}, {"extra_keys": ["Hooks"]})) == {"extra:hooks"}
    assert ids(rb({}, {"extra_keys": ["hooks "]})) == {"extra:hooks"}
    assert ids(rb({}, {"extra_keys": ["mcpservers"]})) == {"extra:mcpServers"}
    assert rb({"extra_keys": ["hooks"]}, {"extra_keys": [" HOOKS"]}) == []


def test_filtered_to_plain_is_widening():
    assert ids(rb({"tools": ["Bash(git:*)"]}, {"tools": ["bash"]})) == {"tool:Bash"}
    assert rb({"tools": ["Bash"]}, {"tools": ["bash(git:*)"]}) == []


def test_validate_splits_comma_joined_tools():
    assert "tool_unknown" not in codes(run(tools=["Read,Grep"]).warnings)
    assert "tool_unknown" in codes(run(tools=["Read,Bsh"]).warnings)


# ---- M8 fix round 1: empty tools inherit everything; non-string entries are errors ----


@pytest.mark.parametrize("empty", [[], [""], ["  "], [" , "], ["", " "]])
def test_empty_tools_replacing_restricted_list_is_inherit_all(empty):
    risks = risks_between(make(tools=["Read"]), make(tools=empty), CAT)
    assert [r.id for r in risks] == ["tools:inherit-all"]
    assert risks[0].level == "high"


@pytest.mark.parametrize("empty", [[], [""], ["  "]])
def test_empty_tools_warns_like_absent(empty):
    res = run(tools=empty)
    issue = next(i for i in res.warnings if i.code == "tools_absent")
    assert issue.message == "Sin lista de herramientas, este agente puede usar todas."
    assert res.ok


def test_empty_to_absent_no_risk():
    assert risks_between(make(tools=[]), make(tools=None), CAT) == []
    assert risks_between(make(tools=None), make(tools=[""]), CAT) == []


def test_absent_tools_unchanged_behaviour():
    res = run(tools=None)
    assert "tools_absent" in codes(res.warnings)
    assert risks_between(make(tools=None), make(tools=["Bash"]), CAT) == []


def test_non_string_tool_entry_is_error():
    res = run(tools=["Read", {"Bash": 1}])
    issue = next(i for i in res.errors if i.code == "tools_invalid")
    assert issue.field == "tools" and "texto" in issue.message
    assert not res.ok


def test_non_string_tool_entry_does_not_crash_risks():
    risks_between(make(tools=["Read"]), make(tools=["Read", {"Bash": 1}, 5]), CAT)
