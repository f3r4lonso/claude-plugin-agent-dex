# Task U2 report: editor state (Estudio)

Status: DONE

## Files
- Created `web/src/views/Estudio/estudioState.ts` (reducer, selectors, async helpers)
- Created `web/src/views/Estudio/estudioState.test.ts`
- Edited `web/src/views/Estudio/mensajes.ts` (added to MSG: statusClean, statusSaving, statusReadOnly, statusConflict, statusLocked, statusExternal, saveDisabledReadOnly/Saving/Locked/Conflict/MissingName/MissingDescription/NotReady)

## Red run
Before implementing, the new test file failed at import (module `./estudioState` did not exist): "1 failed, no tests".

## Final output
`npm run typecheck` clean. `npm test`: 3 files, 83 tests passed (includes the new store tests, with deep-frozen state for the purity test).

## API for U3+
Exports of `estudioState.ts`:
- Types: `EditorState`, `EditorAction`, `Phase`, `FieldKey`, `Dispatch`, `EditorDeps`.
- `initialState()`, `reduce(state, action)`. Use with `useReducer(reduce, undefined, initialState)`.
- Actions: `load/start {agentId}`, `load/ok {doc}`, `load/error {error}`, `edit/field {key: name|description|model|color, value}`, `edit/tools {tools: string[]|null}`, `edit/skills {skills}`, `edit/body {body}`, `validate/ok {result: ValidateOut}`, `validate/error {error}`, `discard`, `save/start`, `save/ok {result: SaveOut, at?}`, `save/risks {risks}`, `save/conflict {currentHash, currentFile?}`, `save/locked`, `save/backup-failed`, `save/invalid {errors}`, `save/error {error}`, `conflict/load-new {doc}`, `conflict/keep-mine`, `conflict/dismiss-rescued`, `external/changed {currentHash}`, `external/dismiss`, `retry-locked`, `message/clear`.
- Selectors: `isReadOnly`, `changedFields` (keys: name, description, model, color, tools, skills, body), `changeCount`, `isDirty`, `canSave -> {ok, reason?}`, `draftForRequest -> Draft|null`, `statusLabel`, `shouldWarnOnLeave`, `hasRescued`.
- Helpers (dispatch + injected deps `{saveAgent, validateDraft, getAgent, now?}`; pass the real functions from `estudioApi.ts`):
  - `loadAgent(dispatch, deps, id)`
  - `loadNewAfterConflict(dispatch, deps, id)` (on failure it dispatches `validate/error`, so the conflict stays)
  - `runValidate(dispatch, deps, state)` (the component debounces)
  - `runSave(dispatch, deps, state, confirmedRisks, typedName?)` (does nothing when `canSave` is not ok; sends `base_hash`, the full draft, `confirmed_risks` and `typed_name` only if given)

## Behaviour decisions beyond the brief
- Edits are also ignored in `error`; they stay allowed in `conflicto` and `bloqueado`. Any accepted edit clears `pendingRisks` (the risks belonged to the previous draft).
- `save/ok` also sets `agentId` from `agent_id` (a rename changes the id) and `external` is cleared; `savedAt` comes from `at` (runSave passes `now()`).
- A 409 without `current_hash` is mapped to `save/error`, to avoid rebasing onto an empty hash.
- `conflict/keep-mine` is a no-op without a conflict; `retry-locked` only acts in `bloqueado`.
- `canSave` order: read-only, saving, locked, conflict, not ready (loading/error), no changes, validation errors, missing name, missing description.
- `validate/ok` replaces validation; edits do not clear stale validation (the component revalidates after its debounce).
- `statusClean` is "Sin cambios" (distinct from the existing `MSG.noChanges` = "Todo guardado").

## Concerns
- None blocking. Sketch of the save loop for the component: `canSave` -> `runSave` -> if `pendingRisks` is set, show the confirmation and call `runSave` again with the ids (and typed name).

## Fix round 1

Red run first: after writing the new tests, `npx vitest run src/views/Estudio/estudioState.test.ts` showed 27 failing tests (all new scenarios plus the ones adapted to the new action shapes). After the implementation: `cd web && npm run typecheck && npm test` -> typecheck clean; `Test Files 3 passed (3), Tests 106 passed (106)`.

Covering tests (describe blocks in estudioState.test.ts): "fix 1: save/ok only cleans what was sent" (edit after snapshot stays dirty, changedFields ["body"]; reducer-level slip), "fix 2: stale loads" (A slow/B fast, late load/error ignored, same-agent dirty skipped, different agent keeps rescuedDrafts, request id mismatch ignored), "fix 3: rescued drafts" (two in a row newest first, clean not rescued, max 5, dismiss), "fix 4: validation versions" (version counter, save/invalid stops blocking after edit, stale validation neither blocks nor allows, late validate ignored, runValidate tags call-time version), "minor fixes" (risk intersection, trimmed name/description, model/color "" = null, skills trimmed ordered, doc coherent after save/ok), plus the deep-freeze purity test updated with the new actions.

Updated API for U3+ (changes only; the rest is as in the first section):
- State: `rescuedDraft` is now `rescuedDrafts: Draft[]` (newest first, max `MAX_RESCUED` = 5). New fields: `requestId`, `draftVersion`, `saving: {draft, version} | null`. `validation` now has `forVersion`.
- Actions: `load/start {agentId, requestId}`, `load/ok {doc, requestId}`, `load/error {error, requestId}` (ok/error ignored when requestId differs from the state's); `validate/ok {result, version}` and `validate/error {error, version}` (ignored when version != state.draftVersion); `save/start {draft?, version?}` (snapshot sent; defaults to current draft); `conflict/dismiss-rescued` clears all. `save/ok` now uses the sent snapshot as baseline, keeps the live draft (editor stays dirty if it differs) and refreshes doc (id, hash, frontmatter, body).
- `load/start` for another agent resets the editor but keeps `rescuedDrafts`.
- `conflict/load-new` pushes the user's draft only when dirty.
- Selectors: new `currentValidation(s)` (validation only when forVersion == draftVersion; use it in the UI to show validation errors); `canSave` uses it; `hasRescued` = rescuedDrafts.length > 0. `changedFields` trims name/description, treats "" == null for model/color, trims skills entries.
- Helpers: `loadAgent(dispatch, deps, id, state) -> Promise<{skipped?: "dirty"}>` (same agent while dirty: nothing dispatched; discard first); `loadNewAfterConflict(dispatch, deps, id, state)`; `runValidate(dispatch, deps, state)` (version captured at call time); `runSave(dispatch, deps, state, confirmedRisks, typedName?)` now sends only ids present in `state.pendingRisks` (so the first save sends `[]`, the 428 sets pendingRisks, the confirmed save sends the ids), and dispatches `save/start` with the exact snapshot it sends.

## Fix round 2

Red run first: `cd web && npx vitest run src/views/Estudio/estudioState.test.ts` -> `18 failed | 71 passed (89)` (new stale-outcome tests plus the helper tests that now expect `generation`). After the fix: `cd web && npm run typecheck && npm test` -> typecheck clean; `Test Files 3 passed (3), Tests 120 passed (120)`.

Covering tests (describe "fix round 2: stale async outcomes" in estudioState.test.ts): every save outcome (ok, risks, conflict, locked, backup-failed, invalid, error) arriving after a switch to B, both while B loads and after B loaded and is dirty -> state returned unchanged (toBe/toEqual, deep-frozen input), B draft and dirty flag intact; generation guard alone (B has its own save in flight); outcome without save in flight ignored; stale conflict/load-new and load-new-error after the switch -> no change, nothing rescued; load-new outside a conflict ignored; validate outcome of another generation ignored; end to end with deferred promises (slow runSave of A resolving or failing with 409 after loadAgent B); second runSave while saving rejected (saveAgent called once); duplicate save/start keeps the first snapshot; load-new failure after the user edited sets message and keeps conflicto; successful load-new helper; save/ok after discard-during-save as in round 1. The test file wraps the real reducer so older tests fill in `generation` and an in-flight save automatically; the new tests call the real reducer.

Final API changes (rest as in Fix round 1):
- Generation: every async OUTCOME action carries `generation`, the state's `requestId` captured when the operation started. Components do not pass it: `runSave`, `runValidate` and `loadNewAfterConflict` read `state.requestId` from the `state` they receive (the state at call time) and tag their outcomes. `loadAgent` creates a new requestId on `load/start`.
- Actions with `generation: number` (required): `validate/ok`, `validate/error`, `save/ok`, `save/risks`, `save/conflict`, `save/locked`, `save/backup-failed`, `save/invalid`, `save/error`, `conflict/load-new`, and the new `conflict/load-new-error {error, generation}`.
- Reducer rules: `save/*` outcomes apply only when `generation === state.requestId` and `state.saving !== null`, otherwise the same state object is returned. `conflict/load-new` and `conflict/load-new-error` apply only when `generation === state.requestId` and `phase === "conflicto"`; the failure sets `message` (describeError) and keeps `conflicto`, whatever the draft version. `validate/*` need generation AND version to match. `save/start` is ignored while a save is already in flight (`saving !== null`), keeping the first snapshot.
- `loadNewAfterConflict` now dispatches `conflict/load-new-error` on failure (no longer `validate/error`).
- Unchanged: `loadAgent(dispatch, deps, id, state)`, `runSave(dispatch, deps, state, confirmedRisks, typedName?)`, `runValidate(dispatch, deps, state)`, selectors, `requestId` on `load/*`, `draftVersion` guards.

## Fix round 3

Red run first: `cd web && npx vitest run src/views/Estudio/estudioState.test.ts` -> `28 failed | 73 passed (101)` (existing tests moved to the getter signatures plus the new round-3 tests). After the fix: `cd web && npm run typecheck && npm test` -> typecheck clean; `Test Files 3 passed (3), Tests 132 passed (132)`.

Covering tests (describe "fix round 3: helpers read the live state through a getter"): runSave aborts (saveAgent never called, no dispatch, `{aborted: "stale"}`) when the live state switches to B between capture and re-check; the original repro with a getter (B stays `listo`, nothing saved); abort when canSave stops holding at the re-check; `{aborted: "blocked"}` when it cannot save at the start; `save/start` with an old generation returns the same B object; happy path returns `{}`; every outcome (428, 409, 423, backup failure, 422, network) reaches the live state with a stable getter and never leaves `guardando`; runValidate and loadNewAfterConflict abort without calling the API when the live state moved, and late results after a switch to B leave B untouched (toBe); loadAgent reads the live state (dirty same agent skipped, allowed after discard). Existing tests were moved to the getter signatures; "an edit made after the request snapshot stays dirty" uses a getter that yields the stale snapshot first and the live state afterwards.

### FINAL API for U3 (live-state contract)

IMPORTANT: every async helper takes `getState: () => EditorState`, a getter that returns the LIVE state, never a snapshot. In React keep a ref updated on every render (`const ref = useRef(state); ref.current = state; const getState = () => ref.current;`) or use the store's current-state accessor. Do not pass `state` from a closure of an old render.

Each helper reads `getState()` once to capture what it needs (agentId, baseHash, generation = `state.requestId`, draft snapshot, draftVersion, pendingRisks) and again right before the network call; if the live `requestId` changed (or `canSave` no longer holds for runSave, or the phase is no longer `conflicto` for loadNewAfterConflict) it aborts without calling the API and without dispatching.

Helpers (`dispatch: (a: EditorAction) => void`, deps from `estudioApi.ts`):
- `runSave(dispatch, deps{saveAgent, now?}, getState, confirmedRisks, typedName?) -> Promise<{aborted?: "stale" | "blocked"}>` ("blocked" = cannot save at the start, e.g. already saving; "stale" = live state moved on before the call). Sends only risk ids present in `pendingRisks`.
- `runValidate(dispatch, deps{validateDraft}, getState) -> Promise<{aborted?: "stale" | "blocked"}>`
- `loadNewAfterConflict(dispatch, deps{getAgent}, id, getState) -> Promise<{aborted?: "stale"}>`
- `loadAgent(dispatch, deps{getAgent}, id, getState) -> Promise<{skipped?: "dirty"}>`

Reducer changes: `save/start` now requires `generation` (ignored when it differs from `state.requestId`, and while a save is in flight). All other outcome actions keep `generation` (round 2). The helpers set generation themselves; components never build these actions by hand except `load/*`-free ones (edit/*, discard, retry-locked, conflict/keep-mine, conflict/dismiss-rescued, external/*, message/clear).
Selectors unchanged: `isReadOnly`, `changedFields`, `changeCount`, `isDirty`, `canSave`, `currentValidation`, `draftForRequest`, `statusLabel`, `shouldWarnOnLeave`, `hasRescued`; plus `initialState`, `reduce`, `MAX_RESCUED`, types `EditorState`, `EditorAction`, `Phase`, `FieldKey`, `Dispatch`, `GetState`, `Aborted`, `EditorDeps`.
