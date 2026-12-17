# Task P3 report: Probar panel

Status: DONE_WITH_CONCERNS (browser-only checks pending)

## Files (web/src; all CRLF, verified by CR count = line count)
New: ChatPanel.tsx, ChatPanel.test.tsx, views/Estudio/{Probar.tsx, probarModel.ts, probarState.ts, Probar.test.tsx, probarModel.test.ts, probarState.test.ts}.
Edited: views/Resource.tsx (Chat now uses ChatPanel; Transcript moved), live.ts (useLive passes a server snapshot so static render works), views/Estudio/{EstudioParts.tsx (onTest/testOpen/testButtonRef/probar slots, exported GuardedButton), Estudio.tsx (mounts Probar), estudioApi.ts (+startTestSession), studioTypes.ts (+TestSessionRequest/Out), mensajes.ts (+PROBAR, probarCheckbox, probarLimits, probarCounter), estudioApi.test.ts}, styles.css (appended .probar block).
Nothing under api/src/agent_dex/static touched by me (build went to scratchpad/p3-build); no deps; no git write.

## Red run (scratchpad/p3-red.txt)
Tests written first: 3 files failed at import (Probar, probarModel, probarState missing), 3 estudioApi tests failed (`startTestSession is not a function`). Caveat: ChatPanel.test.tsx passed immediately because the extraction was done before it (pure refactor; its tests pin the markup/wording of the old chat).

## Final output
`npm run typecheck` clean. `npm test`: 39 files, 1124 tests passed. `npx vite build --outDir .../p3-build --emptyOutDir` OK (only the known chunk-size warning).

## Decisions
- Extraction: full. `ChatPanel` (transcript, status line, composer, finish button) takes `sid`, `intro`, `banner`, `empty`, `onSend(text,{sid,ended})`, `onMissing`, `onFinish`, `finishLabel`, `inputDisabled`, `describe`. The normal chat keeps classes, texts and behaviour (lazy session creation in `onSend`, forget on seed failure, "Terminar chat"). Pure helpers exported (`isEnded`, `isBusy`, `statusLine`, `resultNote`, `ENDED_STATUSES`) and static render tests pin the old markup. `Transcript` also lives in ChatPanel (Task still uses it).
- State machine (probarState.ts): idle, confirming, starting, running, closed, error (error = confirming keeping inputs). `requestId` bumps on open, agent change, new test, leave; outcomes with another generation or outside `starting` return the same state object. `runStart(dispatch, deps, getState, getDraft)` reads the live state, never calls the API without a valid form with the checkbox ticked or a usable draft, double click gets `blocked`; an outcome that no longer applies closes the orphan session (best effort). `runFinish`, `runNewTest`, `runLeave` close at most once. Ended session status (done/limit/error/cancelled) moves running to closed. "Nueva prueba" keeps prompt and limits but unticks the checkbox (consent is per test).
- Identity: reset/close on agent change uses the ROUTE id (a rename must not end a test); the start request uses the current saved id via `currentAgentId()`.
- Panel: always mounted inside the `probar` slot of EstudioScreen (between the editor grid and the bottom bar, so the bar is never hidden), `hidden` when closed so a live test survives hiding. It unmounts (and closes the test) only if the screen goes to loading/error view or the Estudio unmounts. Region `role="region"` + `aria-labelledby`, heading `tabIndex=-1` focused on open, close button and the bar button toggle; closing returns focus to the «Probar» button. Cost/status in a polite `role="status"`.
- Bar button: aria-disabled + sr-only reason + title for cargando/error/conflicto/guardando; `aria-expanded`/`aria-controls`.
- Effective tools: `effectiveToolsPreview` mirrors `sessions.effective_tools` (empty list = default Read, Glob, Grep; without catalog only those three can be confirmed). The conversation also shows the tools the server reported.
- Cost wording: cap shown with two decimals and decimal comma («hasta 0,25 USD»); spent cost uses 4 decimals under 0.1 USD (as `money()`); final sentence reuses `testFinished`.
- 422 shows the server message (paths scrubbed), 429 adds a hint to finish other tests, others go through `describeError`.

## Only the browser check can verify
- Focus: heading focus on open, return to «Probar» on close; Tab order inside the card.
- Real session flow: seed via GET session, WebSocket events, permission cards labelled «(prueba) name» in Bandeja and in the transcript, live cost updates, Terminar prueba / Nueva prueba closing on the server, close on agent switch and tab close.
- Layout under 900px and look of the `.probar` CSS in light/dark; number inputs with decimal comma locales.
- Rename during a running test, and the panel hiding while a test is live.

## Concerns
- No DOM interaction tests (node env): container wiring (effects, focus) is covered by typecheck, pure reducer/store tests and static renders.
- The screen's loading/error view unmounts the panel, which closes a live test.
- `ChatPanel` red run could not be captured (extraction came first, by ruling).

## Fix round 1

Red runs first: API `pytest tests/test_studio_api_test.py -k "response_model or configured_server"` -> 14 failed (scratchpad/p3-fix1-red-api.txt); web probarModel/probarState/Probar tests -> 61 failed | 80 passed (scratchpad/p3-fix1-red-web.txt).

Changes
- Model (Important 1): `Session.effective_model()` in api sessions.py (used by `_options`, same rule: settings.model, else declared model stripped and exactly haiku/sonnet/opus or `claude-` prefix, else None). `TestSessionOut.model: str | None` in studio_api.py returns it. UI: pure `previewModel` (probarModel.ts) mirrors the rule using Python `str.strip` whitespace (not JS trim: BOM is not stripped, \x1c-\x1f and \x85 are); card shows «Modelo previsto: X» or «Heredar de la conversación» plus «El servidor puede usar otro modelo si tiene uno configurado.»; the conversation header shows «Modelo: <server model | heredado>» from the response (`TestSessionOut.model` in studioTypes.ts, kept in the state).
- Tick (Important 2): `confirmationKey(form, draft, catalog)` = previewModel + effective tools + budget + turns. Reducer: `key` action clears ONLY the tick when the key changes (prompt and limits kept), `reopen` clears it every time the panel is reopened, editing cap/turns clears it. The container syncs the key after every render (also while hidden) and dispatches `reopen` on opening. `runStart` also recomputes the key from the live draft and refuses (clearing the tick) if it differs, so a stale tick can never start a paid test even before the sync ran. After a failed start the tick stays (accepted).
- Small: a cap with more than two decimals is an error («El tope admite como máximo dos decimales.»), no rounding; shown inline with the field (`aria-describedby`), Start disabled with that reason; checkbox amount always equals the value sent.

Covering tests
- API (tests/test_studio_api_test.py): response model table haiku, sonnet, opus, claude-opus-4-1, " opus ", inherit, Opus, sonnet[1m], "", None (also asserted equal to `options.model` passed to the SDK), and with `settings.model` set (4 declared values).
- Web: `previewModel` against 24 inputs whose expected values were produced by running Python's rule in a temp script (not kept); confirmationKey (stable, changes with model/tools/cap/turns, ignores what the card does not show); decimals (rejected, accepted values); state tests for tick-close-edit-reopen, stale tick refused by runStart, cap/turns change, reopen, prompt typing keeps tick, failed start keeps tick, running test unaffected; static render: «Modelo previsto» + note, ignored models shown as inherited, inline decimals error + disabled start, header «Modelo: haiku» / «Modelo: heredado»; estudioApi test with `model` in the response.

Output
- `cd web && npm run typecheck`: clean. `npm test`: Test Files 39 passed, Tests 1168 passed. Out-of-repo vite build OK.
- `cd api && pytest tests/test_studio_api_test.py -q`: 72 passed. ruff: All checks passed. Full API suite: see final line below.

Only the browser check can verify: the tick visibly clearing on reopen and when the model/tools/cap are edited while the panel is hidden; focus after those changes; inline error look; header model line with a real session and a server-configured model.
- Full API suite: 909 passed, 3 skipped (scratchpad/p3-fix1-api-full.txt).
