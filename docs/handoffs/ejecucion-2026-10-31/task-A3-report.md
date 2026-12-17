# Task A3 report

Status: DONE.

Files (all under api/):
- src/agent_dex/studio_api.py: SizeLimitedRoute (route_class of the router), request models (FrontmatterIn, DraftIn, DiffIn; extra=forbid), ValidateOut/DiffOut/RiskOut, `_minimal_edit`, routes POST /agents/{id}/validate and /diff.
- src/agent_dex/agent_editor/editor.py: `plan(agent_id, edit, against=None)`, `_assess` now returns (errors, risks, warnings).
- src/agent_dex/agent_editor/types.py: EditPlan.warnings (last, defaulted).
- tests/test_studio_api_diff.py (new, 25 tests); tests/test_agent_editor_read_plan.py (+5 tests for warnings/against).

Red run: API tests 22 failed / 3 passed (404 routes) before implementing. The editor tests were added after the editor change (not seen red; the editor change was small and done first).
Final: pytest -q 689 passed, 3 skipped; ruff check src tests: all passed. Focused run (diff + read_plan + apply) green.

Decisions for A4+:
- Size limit: `SizeLimitedRoute` is the route_class of the studio router, so every route added in build_router gets it. POST/PUT/PATCH over 1 MB (header or real streamed length, header may lie) raise ed.TooLarge -> 413 `too_large` before FastAPI parses the body.
- Request models forbid unknown keys (422 code "invalid"). Frontmatter keys not sent are not touched; `_minimal_edit(draft, doc)` is reusable for the save route (A4): name/description compared stripped, skills as lists (absent == []), model/color falsy == None, tools strict (None vs [] differ). Body compared with CRLF normalised to LF (browser textareas), but the client's exact body is passed when it differs.
- `against`: "current"/None or a version id; unknown id -> NotFound 404. Validation and original_name still come from the current file; hunks/changes/risks are baseline -> new. Unparseable baseline falls back to the cautious baseline_draft.
- validate/diff call editor.read first (NotFound/TooLarge), then plan; broken current file -> InvalidAgent 422; plugin -> ReadOnly 403. Nothing writes.
- No commits made.

## Fix round 1

Changes: `AgentEditor._apply_edit` and `_render_with_block` (agent_editor/editor.py) now rewrite every CRLF/CR/LF of the incoming `body` and `lessons_block` text to the file's dominant eol (`Parts.eol`, CRLF only when CRLF lines outnumber bare LF) via `_to_eol`; so plan, set_managed_block and every caller are covered. `duplicate` only receives a validated one-line name, so it cannot introduce a foreign eol. The route's body-changed check stays eol-insensitive (`_lf`). `_minimal_edit` de-duplicates tools/skills (first occurrence, order kept).

Red run (before the fix): 6 failed (4 in test_agent_editor_read_plan.py, 2 in test_studio_api_diff.py); the lessons/set_managed_block eol tests already passed (set_block already used the body eol).
Note: the old test `test_plan_description_and_body_phrases` accepted a mixed-eol result (`---\r\nNuevo cuerpo.\n`); it now requires one consistent eol. The conftest `reviewer.md` is CRLF on Windows (write_text).

Covering tests: test_agent_editor_read_plan.py (lf body on crlf+bom, same body other endings byte-identical, crlf body on lf file, mixed dominant eol, lessons_block, set_managed_block); test_studio_api_diff.py (lf body on crlf file, lf==crlf body no change, duplicates).

Command: `cd api && .venv/Scripts/python -m pytest tests/test_studio_api_diff.py tests/test_agent_editor_read_plan.py tests/test_agent_editor_apply.py -q` -> 165 passed, 1 skipped. Full suite: 698 passed, 3 skipped. `ruff check src tests`: All checks passed.
