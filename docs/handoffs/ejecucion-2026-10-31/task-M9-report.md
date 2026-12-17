# M9 report: DONE
Files: api/src/agent_dex/discovery.py (public() +scope/editable/read_only_reason via lazy import of agent_editor.paths; parse_markdown strips leading BOM for parsing only), api/src/agent_dex/main.py (AppState.editor, AppState.skill_flags, SCRIPT_SUFFIXES; ruff import-order autofix), tests/test_discovery.py (+3 tests), tests/test_app_editor_wiring.py (new, 4 tests).
Red run: 7 failed, 3 passed before implementation. Final: targeted 10 passed; full 608 passed, 3 skipped; ruff clean.
Notes for A1+:
- state.editor = AgentEditor(settings, resources=state.resources, skill_flags=state.skill_flags).
- state.resources() uses a 2 s monotonic cache around discover(); invalidate with state._cache = None (as glossary capture/release do). Editor write routes should do the same after a write/create/delete/restore.
- skill_flags(name) matches discovered skills by name (case-insensitive), True if frontmatter has `hooks`, a `hooks` folder exists, or any non-SKILL.md file (recursive) has a script suffix; any error gives False.
- Resource.public() calls is_editable only; on-disk read-only and size limits are editor-level.
