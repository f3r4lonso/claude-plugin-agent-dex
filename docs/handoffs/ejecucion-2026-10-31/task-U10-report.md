# Task U10 report: Memoria tab and live events

Status: DONE_WITH_CONCERNS. No git write command, no `npm run build`, nothing under api/src/agent_dex/static, no new dependency.

## Files (web/src)
New (views/Estudio, CRLF): memoriaModel.ts, memoriaQuitar.ts (`runRemoveLesson`), externalCheck.ts, Memoria.tsx; tests memoriaModel.test.ts, memoriaQuitar.test.ts, externalCheck.test.ts, Memoria.test.tsx.
New (LF, like navGuard): live.test.ts.
Edited: live.ts (LF), views/Estudio/Estudio.tsx (CRLF), views/Estudio/mensajes.ts (CRLF).
Note: the brief's `memoria.ts` / `memoria.test.ts` were named `memoriaQuitar.*` because `memoria.ts` and `Memoria.tsx` collide on case-insensitive Windows (tsc error TS1261).

## Red run
Saved at scratchpad/u10/red.txt: `Test Files 5 failed (5), Tests 6 failed (6)` (live.test: `initialLive is not a function`; the other four failed at import, modules missing).

## Final output
- `npm run typecheck` clean.
- `npm test`: 32 files, 990 passed (917 before U9 + new).
- Out-of-repo `vite build` to scratchpad/u10-build OK (only the usual chunk-size warning).
- Own-string grep for Gimnasio|Creador|exportar|generaci|buscador: no hits.

## Decisions
- live.ts: new slice `agentEvents: {seq, last}` plus pure `applyAgentEvent(state, msg)` and `initialLive()`. `useLive(s => s.agentEvents)` re-renders only its consumers (other selectors return unchanged primitives). `agent.changed` bumps `dexVersion` (Dex, Sala, Glosario refetch); `external_change` needs `current_hash` or is ignored; unknown topics, missing/non-string id return the same object.
- externalCheck.ts: `shouldCheckExternal` (only changed/external_change, id equals the store agentId, baseHash present, false in phases guardando, conflicto, cargando; read-only is true), `createDebouncer(delay, timers)` (pure, injectable timers), `runExternalCheck(getState, {checkExternal, dispatch, isBusy})`: skips when saving/loading/busy, re-checks requestId, agentId, baseHash and phase when the answer arrives (otherwise `stale`), dispatches `external/changed` only for `changed:true`; network error returns `error`, no throw. Events never dispatch `external/changed` directly.
- Container: debouncer 300 ms, cancelled on unmount and when the store agentId changes; initial event seq is ignored on mount; `isBusy` is the shared `undoBusyRef` (removal, revert, undo).
- ONE `dataRevision` counter (replaces versionsRev): bumped after revert, undo, label, memory removal and after «Cargar el nuevo»; both Versiones and Memoria fetch effects depend on it (also on `lastSaved`). Memoria fetches when the tab is visible, per agent, with a seq guard and agent guard, loading/error/Reintentar, stale responses dropped.
- Memoria: list with «Quitar» (aria-label «Quitar la lección: …»), inline confirmation (role group, Cancelar focused on open, focus back to the row button on cancel, to the list or the empty message after a removal), disabled reason shown once at the top with aria-describedby, buttons hidden in read-only, warnings in a `role="status"` region, result message (status for ok, alert for errors with «Descartar aviso»).
- runRemoveLesson: refuses without API call (blocked/invalid), sends `base_hash = memory.hash` and the remaining texts with `active:true`, 409 raises the external banner (if `current_hash`) and the container shows the exact conflict text, other errors use `describeError`, stale generation aborts silently, does not reload over an edit typed meanwhile, otherwise reloads the agent through `loadAgent`.
- The memory confirmation resets when the agent changes and closes when the list is refetched.

## Tests
memoriaModel (rows, removal list incl. no mutation, canRemove table, confirmation machine, focus), memoriaQuitar (success payload, edit meanwhile, 409, 422/403/423/network, refusals with no call, stale), Memoria (static render of all states, aria, texts, no unbuilt words), live (3 topics, dexVersion, ignored/malformed), externalCheck (shouldCheck table + rename, runExternalCheck with fakes, debouncer, integration with real reducer + store + loadAgent/runSave: own save then late event gives no banner, event while saving is skipped, genuine outside change gives banner with draft untouched).

## Concerns
- `phase === "conflicto"` also returns false in `shouldCheckExternal` (banner already shown); not in the ruling but consistent.
- Container wiring (effects, focus, debounce timer in the real component) has no mounted test (node env).
- During the reload after a removal the editor goes to phase "cargando", so the Memoria panel may unmount and focus returns to the body instead of the list.
- The CRLF state of Estudio.tsx and Memoria.tsx flipped to LF once during the session (probably a tool/hook); I re-converted and verified with `file`: all Estudio files touched are CRLF at the end. Worth a final check at commit time.
- live.ts in the Msg type only gained optional fields.

## Only the browser check can verify
- Real WebSocket flow: own save then late `agent.changed` shows no banner; touching the file in an editor shows the banner within about 0.5 s with the draft intact; debounce on bursts.
- Focus movement in the Memoria confirmation row and after removal; visible focus ring and reason text layout.
- Memoria refetch after save/revert/undo/«Cargar el nuevo»; quick agent switches.
- Server answers: GET memory warnings for a damaged block, 409/422 text on a real PUT, the Dex/Sala list refresh after `agent.changed`.

## Fix round 1

Red run first (scratchpad/u10/red-fix1.txt): `Test Files 3 failed (3), Tests 6 failed | 1 passed` (memoryKey / createCheckGuard missing, no aria-busy, conflicto/cargando not skipped or dropped).
After: `npm run typecheck` clean; `npm test`: 35 files, 1015 tests passed; out-of-repo `vite build` OK. All touched web/src files are CRLF, including live.ts and live.test.ts.

Changes
- IMPORTANT (stale list after a removal): pure fetch state in memoriaModel (`memoryFetchReduce`, `memoryKey`, `memoryStatusFor`). A refetch for an agent whose list is loaded moves to `refreshing` (list kept, dimmed, `aria-busy="true"`); the status is also derived as `refreshing` as soon as the data key (dataRevision, baseHash, lastSaved version, retry) moves, before the refetch even starts. `canRemove(state, busy, memoryStatus)` refuses with the visible reason «Actualizando las lecciones…»; `runRemoveLesson` takes `memoryStatus` and refuses with no API call unless "ready"; stale answers are dropped by seq and agent in the reducer.
- Defence in depth: `classifyMemoryConflict(sentHash, details)` returns "refresh" (no hash, or equal to the one sent) or "external". On "refresh" `runRemoveLesson` returns `{status:"refresh"}` and the container shows «Las lecciones se están actualizando; inténtalo de nuevo.» and bumps `dataRevision` (no banner, no «cambió fuera de la app»).
- M1: `createCheckGuard()` plus `deps.guard`; overlapping calls per agent return `{status:"in-flight", aborted:"in-flight"}` and mark pending; one trailing check runs after the first finishes. The container passes one guard.
- M2: `runExternalCheck` skips (no API call) in phases conflicto and cargando, and drops the answer if it arrives in those phases.

Covering tests: memoriaRefresh.test.ts (exact texts, canRemove with status, classifyMemoryConflict, fetch reducer incl. stale drop, the sequence remove A -> remove B refused with putMemory called once and reason present -> stale refetch dropped -> current refetch -> B removed with the NEW hash, refusal when not ready, 409 equal hash / no hash -> refresh and no banner, distinct hash -> external), Memoria.refresh.test.tsx (aria-busy, both buttons aria-disabled, reason, not busy when ready), externalCheckGuard.test.ts (three events while slow: two calls, never concurrent; guard released after success and after network error; conflicto/cargando skip and drop).

Only the F1 browser check can verify: real remove A then quick click on B (button disabled with the reason, dimmed list), the list returning to normal after the real refetch, focus after a removal while the panel remounts, and the real event burst from a watched file (at most two checks).
