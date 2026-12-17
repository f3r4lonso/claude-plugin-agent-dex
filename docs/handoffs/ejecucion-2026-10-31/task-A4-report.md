# Task A4 report

Status: DONE

Files: api/src/agent_dex/studio_api.py (SaveIn, SaveOut, PUT /agents/{id}); api/tests/test_studio_api_save.py (22 tests).

Red run: 20 of 22 failed with 405 (route missing). Final: save tests 22 passed; full suite 720 passed, 3 skipped; ruff clean.

Decisions for A5+:
- Route reads doc, builds the minimal edit with `_minimal_edit`, plans, applies with source "studio" (not client-controlled). Body model is `SaveIn(DraftIn)`: extra keys forbidden, base_hash 64 hex, note <= 200, typed_name <= 200, confirmed_risks <= 50 items.
- Empty edit: apply returns the base version (editor may create an "initial version" backup snapshot the first time, but no agent write and no studio version). Response hash is that version's hash (equals the current file).
- 409: Conflict details get `current_file` (via plan(id, {}).rendered_file); omitted if the file cannot be parsed. If planning fails with InvalidAgent and doc.hash != base_hash, the route raises Conflict directly (current_hash only; the editor's external-change archive is skipped in that case).
- Extreme risk (bypassPermissions) cannot be triggered from the form keys (permissionMode is not an editable key), so typed_name is only tested as a pass-through (spy on AgentEditor.apply); the editor's own tests cover the 428 logic.
- Cache invalidated only after success.
