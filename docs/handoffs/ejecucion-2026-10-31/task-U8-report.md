# Task U8 report: save flow of the Estudio

Status: DONE_WITH_CONCERNS

## Files (web/src; Estudio files are CRLF, checked: no mixed endings)
New (views/Estudio): guardarModel.ts, deshacer.ts, sobrescribirModel.ts, Avisos.tsx, SobrescribirDialog.tsx;
tests guardarModel.test.ts, deshacer.test.ts, sobrescribirModel.test.ts, Estudio.guardar.test.tsx.
Edited: Estudio.tsx (container), EstudioParts.tsx (`avisos` slot), estudioState.ts (`risks/cancel`, load-new also for external), dialogModel.ts (+kind "sobrescribir", no backdrop close) and its test, mensajes.ts (new keys + `rescuedLabel`), navGuard.ts + navGuard.test.ts (LF), App.tsx (`useRoute` uses navGuard `setLastHash`/`onHashChange`; no more `useRef`), styles.css (appended banner CSS).
Nothing under api/src/agent_dex/static touched; no dependency added; no git command run.

## Red run
Tests first. `npx vitest run` on the 5 new/edited test files before any implementation: `Test Files 5 failed (5)`, `Tests 4 failed | 10 passed` (navGuard tests: `setLastHash is not a function`; the four new files failed at import, modules missing). Saved at scratchpad/u8/red.txt.

## Final output
`cd web && npm run typecheck` clean. `npm test`: `Test Files 24 passed (24)`, `Tests 842 passed (842)`.
Out-of-repo `npx vite build --outDir .../scratchpad/u8-build --emptyOutDir` OK (only the known chunk-size warning).

## Decisions
- Guardar: `onSave` -> `runSave(getState, deps, [], undefined)`. `saveOutcome(result, before, after)` (pure) classifies saved / risks / conflict / locked / invalid / other / aborted by identity of `lastSaved`, `pendingRisks`, `validation`, so stale 428s of an earlier attempt are not mistaken for a new one.
- Risks: a single `RiesgoDialog`; `agentName` = `state.original.frontmatter.name` (the loaded/saved name). On confirm the container sets `riskOpen=false` BEFORE calling `runSave`/`runUndo` (dialog unmounts, `submitted` is reset) and reopens it only if the outcome is "risks" again. Cancel: `risks/cancel` (reducer: no-op without risks or while a save is in flight; draft and draftVersion untouched).
- Conflict: banner `role="alert"`, tabIndex -1, focused via `focusPolicy("conflicto") === "alert"` (only conflict takes focus). Three options come from `conflictOptions`; keep-mine is offered only while the draft is dirty. Keep-mine dispatches `conflict/keep-mine` and opens `SobrescribirDialog` (kind `sobrescribir`: no backdrop close, Cancelar autofocus, aria-disabled + visible reason); confirm -> `runSave`; cancel -> dialog closes, rebased hash and draft stay. A second 409 brings the banner back (tested).
- Load new: `loadNewAfterConflict` now also applies to an external flag on an idle editor (`canLoadNew`: phase conflicto, or phase listo with `external`); dirty drafts are rescued, clean ones are not (tested). Rescued drafts: `<details>` «Tus cambios anteriores», per-draft «Copiar» using `copyToClipboard` (injected clipboard, never throws; "unavailable"/"failed" show a manual-copy message), «Quitar estos borradores» -> `conflict/dismiss-rescued`.
- Locked: banner + «Reintentar» (`retry-locked` then `runSave`). Backup failed / too large / network: `state.message` in a `role="alert"` region (`topAlert`) with «Descartar aviso». 422: errors in the Identidad summary (existing) AND the top alert, only for the draft that failed (`invalidAttempt` = its draftVersion), so live validation never raises an alert on every keystroke.
- External banner (`role="status"`): Cargar el nuevo / Ver diferencias / Descartar aviso. Not shown during a conflict (conflict banner wins).
- Rename: `navGuard` now owns the last accepted hash (`setLastHash`, `getLastHash`, `onHashChange`, `replaceCurrentHash(hash, env)`); `useRoute` does not change `route` on a programmatic replace, so `key={route.param}` stays and the editor does NOT remount (no data loss, notice/tab kept). The container uses `state.agentId ?? id` for API calls/links and keeps `id` for component keys. The replace only happens if the mounted editor still owns the hash (`isHashOf`). Pure: `hashAfterRename`, `isHashOf`.
- Saved notice: `role="status"` «Guardado. Versión creada: hace un momento.»; belongs to one `draftVersion` (`noticeVisible`), so the next edit hides it; «Descartar aviso» closes it. Deshacer is shown only after `listVersions` (prefetch) confirms an older version (`olderVersionId`).
- Undo: `runUndo(dispatch, deps, getState, confirmation?)` in deshacer.ts -> `done {agentId, reloaded}` / `risks` / `conflict` / `none` / `error` / `aborted`. 428 reopens the same RiesgoDialog wired to the revert. 409 dispatches `external/changed` (external banner) and shows the conflict text in an alert notice. It never reloads over an edit typed meanwhile (`reloaded:false`). Success shows «Cambios deshechos.» and follows a rename caused by the revert.

## Tests added (node env, no DOM libs)
guardarModel (conflictOptions, needsOverwriteConfirmation, hashAfterRename, isHashOf, focusPolicy, rescuedDraftToText, topAlert, saveOutcome, notices, olderVersionId, copyToClipboard), sobrescribirModel (canConfirm table, initial focus), deshacer (success, confirmation payload, 428, 409, none, network error on list and on revert, blocked, stale abort while listing, edit during revert, rename), navGuard (replaceCurrentHash, declined navigation restores the NEW hash), dialogModel (backdrop for sobrescribir), Estudio.guardar (static render: conflict with exact texts/3 options, locked + Reintentar, backup-failed alert, invalid list, external status banner, saved notice with/without Deshacer and hidden after edit, undone / undo-error, rescued disclosure + Copiar + copy status, SobrescribirDialog role/aria-modal/disabled reason/autofocus Cancelar, EstudioScreen with onSave and avisos slot; integration with the real reducer + `createEditorStore` + fake API: conflict flow save -> 409 -> keep-mine -> confirm -> ok, cancel keeps draft, second conflict, load-new rescue, external load-new dirty/clean; risk flow 428 -> confirm -> ok, repeated 428, `risks/cancel` cases; locked retry, backup failed, rename adopts the new id).

## Only verifiable in a browser
- Focus: conflict banner receives focus; focus return after SobrescribirDialog/RiesgoDialog close. After "Guardar los míos encima" the banner unmounts as the dialog opens, so focus restores to the page body (not to a button).
- Real `history.replaceState` on rename and the declined-navigation restore after it; Back-button behaviour.
- Real `navigator.clipboard` (secure-context/permissions) and the fallback message.
- IME/Esc/Tab inside the new dialog (same shell as U7; still no DOM tests).
- Visual look of the new banner CSS (light/dark).

## Concerns
- A rename keeps the route prop stale by design (no remount). Navigating by hand to the OLD id URL afterwards does not reload (it shows the renamed agent); navigating to the new id URL remounts and reloads cleanly.
- After cancelling the overwrite dialog the conflict knowledge is dropped as ruled: the next Guardar overwrites the external version without that confirmation.
- Undo 409 reuses the external banner; "Cargar el nuevo" there is the path to continue.
- Retry after a locked save re-asks risks if the first save had needed confirmation (stale `pendingRisks` are filtered by the server's new 428); safe, one extra dialog.
- No automated DOM interaction tests (node env): wiring of Estudio.tsx handlers is covered by typecheck, the pure helpers and the reducer/store flows, not by a mounted component.

## Fix round 1

Red run first (scratchpad/u8/red-fix1.txt): `Test Files 2 failed | 20 passed`, `Tests 9 failed | 819 passed (828)` (new overwrite-flow, unchanged-save, external-label and undo-text tests). After: `cd web && npm run typecheck` clean; `npm test` -> `Test Files 24 passed (24)`, `Tests 851 passed (851)`; out-of-repo `vite build` OK. Estudio files still pure CRLF.

Changes
- CRITICAL (silent overwrite): `keepMine` in Estudio.tsx now only checks `needsOverwriteConfirmation` and opens `SobrescribirDialog`; it dispatches nothing. Cancel/Esc only closes the dialog: phase stays `conflicto`, banner and draft stay, Guardar stays blocked (reason "Resuelve primero el cambio del archivo."), and focus returns to the «Guardar los míos encima» button (still mounted; the shared Dialog restores focus to the element that was active when it opened). Confirm calls `save([], undefined, true)`, which uses the new pure-async helper `runOverwriteSave` (guardarModel.ts): dispatch `conflict/keep-mine`, then `runSave`, which reads the live state after the rebase and sends the new base hash. Outside a conflict the rebase is a no-op.
- IMPORTANT (Deshacer after a save that wrote nothing): `saveOutcome` returns `"unchanged"` when the saved hash equals the base hash before the call. The container then shows a status notice «No había cambios que guardar.» (new Notice kind `unchanged`), no Deshacer, no prefetch of versions; the store already clears dirtiness.
- m3: Deshacer 409 now uses `MSG.undoConflict` («No se pudo deshacer: el archivo cambió fuera de la app. Carga la versión nueva y vuelve a intentarlo.»), distinct from the external banner sentence.
- External banner label: pure `externalLoadLabel(dirty)`; dirty drafts show «Cargar el nuevo (guardar mis cambios aparte)» (still rescues into «Tus cambios anteriores»); the conflict banner keeps the exact «Cargar el nuevo».

Covering tests (Estudio.guardar.test.tsx unless noted): "opening and cancelling the overwrite dialog changes nothing" (real reducer + createEditorStore + fake saveAgent: 409, store unchanged with phase conflicto and old baseHash, canSave false with the conflict reason, second runSave `{aborted:"blocked"}`, saveAgent called once, reopen + `runOverwriteSave` sends base_hash of the external file and saves); "a second 409 during the confirmed overwrite brings the banner back"; "the overwrite helper is a no-op outside a conflict"; "a save that wrote nothing ... classified as unchanged"; guardarModel.test.ts: unchanged classification, `externalLoadLabel`, "undo conflict text never repeats the external banner sentence"; static render: unchanged notice without Deshacer, external banner label dirty/clean. The old test that locked in the bug was replaced.
Esc behaves like Cancelar because Dialog calls the same `onClose={onCancel}` (keyDecision Escape -> close, already tested in dialogModel.test.ts); no mounted-component test.

Only the browser check at F1 can verify: focus returns to «Guardar los míos encima» after Cancelar/Esc; Esc inside the overwrite dialog; the conflict banner keeping focus/visibility while the dialog is open; real server answer for a no-op save (hash equal to base) producing the «No había cambios» notice; look of the notices.
