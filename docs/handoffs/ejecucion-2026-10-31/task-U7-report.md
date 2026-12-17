# Task U7 report

Status: DONE_WITH_CONCERNS

## Files (web/src/views/Estudio, all CRLF)
New: diffModel.ts, riesgosModel.ts, diffPanelState.ts, Dialog.tsx, Diff.tsx, RiesgoDialog.tsx, VerCambios.tsx,
plus tests diffModel.test.ts, riesgosModel.test.ts, diffPanelState.test.ts, Diff.test.tsx, RiesgoDialog.test.tsx.
Edited: Estudio.tsx (wires onViewChanges), mensajes.ts (new MSG keys + diffMoreLines), web/src/styles.css (dialog/diff CSS, appended).

## Results
npm run typecheck clean; npm test: 19 files, 744 tests passed; out-of-repo vite build OK.
Red run: the first attempt to create the tests failed (shell heredoc error), then tests were written via Write, and
the implementation followed in the same pass; a separate red run was not captured (modules did not exist when tests were written).

## What U8 must use
- `<RiesgoDialog open agentName={name} risks={state.pendingRisks ?? []} onConfirm={(p)=>...} onCancel={...} />`
- onConfirm payload: `{ confirmedRiskIds: string[]; typedName?: string }` (all risk ids, typedName only for extreme).
- `toSaveConfirmation(payload)` (riesgosModel) gives `{ confirmed_risks, typed_name? }` to spread into SaveRequest.
- `needsTypedName`, `canConfirm`, `confirmPayload`, `nextFocusIndex`, `riskLevelLabel` live in riesgosModel.ts.
- Dialog shell: `Dialog` (open, title, description, onClose, closeOnBackdrop). Risk dialog never closes on backdrop.
- Ver cambios: local useReducer (diffPanelState) in Estudio.tsx; stale responses dropped by panel sequence and state.requestId.

## Concerns
- No DOM/interaction tests for the focus trap, Esc and focus restore (node env); only the pure nextFocusIndex is tested.
- RiesgoDialog is not yet mounted anywhere (U8).
- Esc/Tab listener is on document, so with two dialogs open both would react (only one opens at a time today).
- Estudio.tsx fragment children are not re-indented.


## Fix round 1

Red runs (tests first, before any implementation):
- dialogModel.test.ts: `Cannot find module './dialogModel'` (file failed to load).
- riesgosModel.test.ts: riskSetKey (2 tests) `TypeError: riskSetKey is not a function`; canConfirm with no risks `expected true to be false`.
- RiesgoDialog.test.tsx: empty risk set rendered a dialog (expected ''); riskSetKey not a function; `data-autofocus` present for a non-extreme risk.
Total red: 6 failed in the two edited files plus the new dialogModel file failing to load.

Fixes:
1. Stale acknowledgement: `riskSetKey(risks)` (sorted, deduplicated ids) keys the dialog body; the body also mounts only while open, so both the tick and the typed name reset when the set changes or the dialog reopens.
2. Pure `dialogModel.ts`: `keyDecision`, `backdropDecision`, `restoreTarget`, `initialFocusTarget`, `shouldSubmit`, `FOCUSABLE_SELECTOR`, `HIDDEN_ANCESTOR_SELECTOR`. `Dialog.tsx` is only DOM glue and calls them. Dialog now takes `kind: "verCambios" | "riesgos"` instead of `closeOnBackdrop`.
3. IME: the keydown handler passes `e.isComposing || composing` (tracked via compositionstart/end) and `keyCode`; Escape while composing does nothing.
4. Small: `submitted` guard with `shouldSubmit`; `risks: []` renders nothing and `canConfirm` returns not ok with reason `MSG.riskNone`; focus restore uses `restoreTarget(previous, document.body)`; selector includes `summary`, excludes `[hidden]`, and aria-hidden/hidden subtrees are filtered in the glue. Non-extreme risks now focus the dialog title first; extreme risks focus Cancelar.

Commands: `cd web && npm run typecheck` clean; `npm test`: 20 files, 763 tests passed; out-of-repo `vite build` OK.

Final props for U8 (unchanged): `<RiesgoDialog open agentName risks onConfirm({confirmedRiskIds, typedName?}) onCancel />`; send `toSaveConfirmation(payload)` as `confirmed_risks` / `typed_name`. Pass the risks from `state.pendingRisks`; the dialog handles changing sets itself.
