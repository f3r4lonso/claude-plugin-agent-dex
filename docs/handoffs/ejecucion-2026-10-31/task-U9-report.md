# Task U9 report: Versiones tab

Status: DONE_WITH_CONCERNS (minor, see below). No git write command was run. api/src/agent_dex/static untouched, no new dependencies, `npm run build` not run.

## Files
New (all CRLF): web/src/views/Estudio/versionesModel.ts, Versiones.tsx, revertir.ts, versionesModel.test.ts, revertir.test.ts, Versiones.test.tsx.
Edited (CRLF kept): Estudio.tsx (only the Versiones panel + wiring), deshacer.ts (now delegates to the shared core), diffPanelState.ts (start action carries optional title/intro), VerCambios.tsx (title/intro from the panel), guardarModel.ts (Notice kinds restored, revert-error), Avisos.tsx (renders them; revert-error is an alert), mensajes.ts (strings and small text helpers).

## Red run
Before implementing, the three new test files failed at import: `Cannot find module './revertir'` (Versiones.test.tsx), `Cannot find module './versionesModel'` (versionesModel.test.ts); `Test Files 3 failed (3), Tests no tests`.

## Final output
- `npm run typecheck`: clean.
- `npm test`: 27 files, 917 tests passed (the 4 files touched by U9 plus deshacer: 76 passed).
- Out-of-repo bundle check (vite build to scratchpad u9-build): built OK (only the usual chunk-size warning).

## Decisions
- `revertCore` in revertir.ts holds the shared revert code (request, 428/409/error mapping, live-state check, reload). `runUndo` and `runRevert` both call it; deshacer tests pass unchanged. Signature is `runRevert(dispatch, deps, getState, versionId, confirmation?)` (dispatch first, like `runUndo`; the brief wrote it without dispatch but it needs it for the reload and the external banner).
- runRevert refuses (aborted/blocked, no API call) when phase is not "listo" (this covers read-only), when the draft is dirty, or when there is no base hash.
- "Versión actual" badge only on the newest row whose hash equals `state.baseHash`. An older row with identical content is also blocked, with its own reason ("Esta versión es idéntica al archivo actual."). Priority of reasons: read-only (hidden), unknown, current, same, dirty.
- Compare: `runDiff(target)` generalises viewChanges; `diffDraft(agent, draft, versionId)`; same seq and generation guards; Reintentar in the panel repeats the same target. Title «Cambios respecto a la versión del <fecha>» plus its own intro.
- Revert 428 reuses the single RiesgoDialog through a `revertPending` state (agent name = loaded name; confirm re-sends all ids and typed name; dialog unmounted on close). 409 dispatches the external banner and shows the distinct notice text. Rename goes through the existing `adoptRename`.
- List loads when the tab is open (kept in container state, keyed by agent; a late response for another agent or a superseded request is dropped); it reloads after save (`lastSaved`), revert, undo, label and Reintentar. While reloading an existing list stays visible.
- Marcar is allowed in read-only agents (only revert is hidden, as ruled). Label editor: `LabelEditor` with real label, 60-char input, counter, Enter saves, Escape cancels, focus returns to the Marcar button. Guardar marca with empty text sends null.
- Relative time rules: under 1 min and future timestamps = "ahora mismo"; "ayer" for 24 to 48 h; weeks up to 8; older shows the date; invalid = "fecha desconocida". Timestamps are epoch seconds.
- No CSS file changed (inline styles + existing classes).

## Concerns
- Tests are node-only static renders; behaviour of the container wiring (list fetch effect, focus return, dialog flow) is not covered by automated tests.

## Only the browser can verify
- Visual layout of rows (badges wrapping, truncated note ellipsis, focus ring), and real focus movement to the label input and back to Marcar.
- The list refetch after save / revert / undo / label and the stale-response behaviour on quick agent switches.
- The compare dialog with a real stored version, the 428 revert dialog with a real risky version, and the rename path updating the address bar.
- Locale output of dates and KB (es-ES) in the user's browser.
