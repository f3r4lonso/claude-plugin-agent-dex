# Task M6 report: validation and risks

Status: DONE (one concern, see below)

## Files
- NEW api/src/agent_dex/agent_editor/catalog.py (`load_catalog`, cached)
- NEW api/src/agent_dex/agent_editor/risk.py (`Issue`, `ValidationResult`, `Risk`, `validate`, `risks_between`)
- EDIT api/src/agent_dex/agent_editor/types.py (`Draft`)
- EDIT api/src/agent_dex/agent_editor/__init__.py (re-exports)
- EDIT api/src/agent_dex/data/studio_catalog.json (added `rank` to each permission mode)
- NEW api/tests/test_agent_editor_validate.py (77 tests)

## Red run
First run, before the implementation existed: collection error (ImportError on the new names). Note: a first attempt to create the test file failed on a shell quoting error, so the red run was taken after the test file was written and before risk.py/exports existed. A second red-ish run (2 failures) found a real bug (read-only tools such as Read flagged as "files"), fixed by treating `grants: files` + `readonly` as no grant.

## Final output
- test_agent_editor_validate.py: 77 passed
- Full suite: 357 passed, 1 skipped
- ruff check src tests: All checks passed

## 3.6 / 3.9 row to test
- Frontmatter valid/closed: M3 (parse_values raises InvalidAgent); not part of validate (Draft is already parsed).
- name/description present: test_missing_name_is_error, test_missing_description_is_error_with_message
- name format: test_name_format_* (4 tests), test_name_breaking_verified_rule_is_error
- unique in scope: test_duplicate_name_same_scope_user/project
- same name other scope: test_same_name_other_scope_is_warning
- tools known: test_unknown_tool_suggests_close_match, ..._without_suggestion, test_mcp_and_filtered_tools_accepted, test_filtered_tool_with_unknown_base_warns
- model: test_known_models, test_unknown_model_warns
- no tools: test_no_tools_warns
- size: test_file_over_256kb_is_error, test_long_description_warns
- secrets: test_secret_in_body_is_error_and_never_echoed (10 kinds), test_secret_in_description_is_error, test_plain_text_has_no_secret
- color / permission mode: test_unknown_color_warns, test_invalid_permission_mode_is_error
- Risks: Bash/PowerShell/filtered (test_add_bash_risk, test_add_powershell_risk, test_add_filtered_bash_risk); files (test_add_file_tools_risk); network/mcp (test_add_network_tools_risk); remove tools list (test_remove_tools_list_risk); permission (test_permission_mode_more_permissive, ..._auto_from_default_explicit, test_bypass_is_extreme, ..._not_more_permissive_no_risk); hooks/mcpServers (test_new_extra_key_risk); skills (test_skill_with_scripts_risk, ..._already_assigned, ..._flags_default_none); disallowed (test_remove_disallowed_tool_risk, ..._whole_list, test_adding_disallowed_no_risk); reduction/no-op/revert (test_reduction_of_power_gives_no_risks, test_noop_gives_no_risks, test_revert_to_stronger_version_uses_same_function)

## Decisions M8+ must know
- Risk ids: `tool:<Base or full mcp name>`, `tools:inherit-all`, `permission:<mode>`, `extra:hooks|extra:mcpServers`, `skill:<name>`, `disallowed:<entry>`. Levels: commands tool, inherit-all, permission, extras, skills, disallowed = "high"; file/network tools "normal"; the top-ranked mode (bypassPermissions) = "extreme" (UI must require typing the agent name; M8 must check `permission:bypassPermissions`).
- Permission ranking lives in the catalog (`rank`: plan/dontAsk 0, default 1, acceptEdits 2, auto 3, bypassPermissions 4). Absent mode counts as default. Adding a mode to the catalog requires a `rank`.
- Read-only tools (Read, Grep, Glob) never create risks. Going from list to None gives only `tools:inherit-all`. From None to a list (or None to None) gives no tool risks. A filtered entry such as `Bash(git:*)` is covered by an old `Bash`; the reverse (old `Bash(git:*)`, new `Bash`) is not covered by the base-only check and still reports `tool:Bash`? No: `_covered` treats only filtered-new/unfiltered-old as covered, so widening to plain `Bash` DOES trigger. Narrowing does not.
- Name rules: `name_invalid` (verified pattern) and `name_format` (recommended pattern; error unless equal to original_name, then warning). Pass `original_name` for edits.
- Secret scan covers name, description and body (not tools/skills); message names the kind and never echoes the match. Size counts UTF-8 bytes of name, description, body, tools, skills, disallowed.
- `validate` does not parse frontmatter or know about extra keys beyond `Draft`; M8 builds the Draft.
- Ruff not an issue; no git commands run; no real credentials used.

## Concern
Red phase was not a clean per-test failure run (see Red run). `Issue` codes are new and not in any M1 error table.

## Fix round 1

Red run first: 15 failed, 86 passed (all new tests in api/tests/test_agent_editor_validate.py, section "fix round 1").

Changes in api/src/agent_dex/agent_editor/risk.py:
1. Permission comparison uses effective ranks (absent = default, unknown mode = default rank, names stripped and case-folded); no truthiness guard. plan/dontAsk -> absent is now flagged as `permission:default`; default -> absent is not.
2. Token patterns have a left boundary `(?<![A-Za-z0-9])` (sk-, AKIA, ghp_, xox, Bearer, eyJ). Slugs like risk-free-... no longer match. `C:\Users\<name>` caught without trailing backslash; /home/<name> and /Users/<name> need a token boundary on the left (not preceded by word char, dot, colon or hyphen, so URLs are skipped) and a separator, whitespace, quote/bracket or end after the name. Conservative: a bare `/home/page/x` at the start of a token is still flagged.
3. risks_between normalises internally: tools split on commas outside parentheses, stripped, known names case-folded to catalog spelling, `*` = inherit-all (`tools:inherit-all`), extra keys and modes stripped and case-folded. Risk ids unchanged. validate splits comma-joined tools before the known-tool check (case is still checked as written, so `bash` warns with a suggestion).
4. Tests added for every case above (plan/dontAsk -> None, plan -> default, default -> None, None -> None, Bash(git:*) -> bash widening, etc.).

Command: cd api && .venv/Scripts/python -m pytest tests/test_agent_editor_validate.py tests/test_studio_catalog.py -q
Output: 106 passed in 0.22s
Full suite: 381 passed, 1 skipped. ruff check src tests: All checks passed.
