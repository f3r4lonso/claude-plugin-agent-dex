# Task P2 report

Status: DONE

## Files
- api/src/agent_dex/config.py: STUDIO_TEST_* constants (0.25 / 5.0 / 5 / 25).
- api/src/agent_dex/studio_api.py: `CostConfirmationRequired` (code confirmation_required, 400, "Confirma el coste antes de probar."), `TestSessionIn`/`TestSessionOut`, `_draft_name`, `_test_limits`, route `POST /api/studio/agents/{agent_id}/test-sessions`.
- api/tests/test_studio_api_test.py (new, 44 tests).

## Red run
Before implementing: `42 failed, 1 passed` (route did not exist -> 404). Saved at scratchpad/sdd/p2-red.txt.

## Final
- test_studio_api_test.py + test_sessions_draft.py: 74 passed (44 + 30).
- Full suite: 881 passed, 3 skipped. ruff: all checks passed.

## Contract for P3
Request (unknown keys -> 422 `invalid`; 1 MB limit; token + Host guard):
```
POST /api/studio/agents/{agent_id}/test-sessions
{ frontmatter?: {name?, description?, model?, color?, tools?, skills?}, body?: string,
  prompt: string (trim, 1-4000), max_budget_usd?: number >= 0 finite, max_turns?: int >= 0,
  confirmed: true }
```
- `confirmed` missing, null or false -> 400 `{code:"confirmation_required", message:"Confirma el coste antes de probar."}`; nothing created. Non-boolean ("yes") -> 422.
- Draft = saved agent (editor.read) overridden per key present in the request (`tools: null` or `model: null` sent = absent). Only name/description/model/tools/body matter.
- Name: trimmed, 1-100 chars, no control chars -> else 422 `invalid` (Spanish message). Unknown agent -> 404 `not_found`. Plugin/read-only agents work.
- Caps: budget default 0.25, clamped to [0.01, 5.0] (0 -> 0.01); turns default 5, clamped to [1, 25] (0 -> 1, 1000 -> 25). Negative, NaN, Infinity, non-integer turns -> 422.
- Response 200: `{session_id, max_budget_usd, max_turns, tools: [...effective], draft: true}`.
- Session: kind chat, policy `ask`, first user message = trimmed prompt (already queued). Follow-up via existing `/api/sessions/{id}/message|interrupt|close`, WebSocket session events, and inbox permission cards (agent labelled "(prueba) <name>", detail.draft true). Recorded with kind `test`, not counted in stats, never claims the Sala hub.
- SessionError -> 422 `invalid` with the message.
- Nothing is written: agent file, versions folder, memory untouched (asserted by byte snapshot of claude_home + data_dir).

## Concerns
- `clamp_limits` not reused: its `or default` makes 0 fall back to the default and it uses the normal caps (50 turns), so a local helper `_test_limits` was added.
- Pydantic classes named `TestSession*` carry `__test__ = False` to avoid pytest collection warnings.
- Hub test uses `app.state.dex.hub`.

## Fix round 1
- Concurrency cap: config `STUDIO_TEST_MAX_LIVE_PER_AGENT = 3`, `STUDIO_TEST_MAX_LIVE_GLOBAL = 5`; `Session.draft_of` (saved agent id, set by the route); `_check_test_capacity` counts draft sessions with status starting/running/idle. Order: confirmation -> capacity -> editor.read -> capacity again (synchronous, no await before `create`, so concurrent requests cannot exceed the cap) -> create.
- 429 `{code:"too_many_tests", message:"Ya hay pruebas en curso. Espera a que terminen o ciérralas.", details:{live, limit}}` (per-agent check first: limit 3; then global: limit 5). Nothing created.
- Small 1: if `send` fails after creation, the session is closed before the error is translated (422 `invalid`).
- Small 2: regression tests for `confirmed` "true"/1/"1"/0 -> 422; no-write test with AgentEditor.apply/set_managed_block/duplicate and os.replace patched to raise on a BOM+CRLF file.
- Tests: per-agent cap + details + no absolute paths + nothing created + slot freed after close; global cap with another agent; finished statuses (done/limit/error/cancelled) free slots; confirmation before cap; 8 concurrent requests with 2 slots left -> exactly 2x200, 6x429; send failure closes session.
- Red run (before fix): 8 failed, 14 passed on the new tests (scratchpad/sdd/p2-red2.txt). Final: test_studio_api_test.py + test_sessions_draft.py 88 passed; full suite and ruff: see below.
- Final full suite: 895 passed, 3 skipped; ruff: all checks passed.
