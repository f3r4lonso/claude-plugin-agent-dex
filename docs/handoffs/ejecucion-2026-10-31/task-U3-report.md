# Task U3 report: Estudio skeleton and route

Status: DONE_WITH_CONCERNS

## Files (all under web/src)
Created in views/Estudio/: estudioStore.ts, useEditorStore.ts, estudioView.ts, ArchivoResultante.tsx, EstudioParts.tsx, Estudio.tsx, estudioStore.test.ts, estudioView.test.ts, Estudio.test.tsx.
Edited: views/Estudio/mensajes.ts (new MSG keys, TAB_LABELS, scopeLabel), App.tsx (route `estudio/<id>`, safeDecode), views/Resource.tsx (link "Editar en el Estudio", agents only), styles.css (Estudio block appended).
NAV `planned` and PLANNED untouched; `#/estudio` without id still shows the "en diseño" page.

## Red run
Tests written first; `vitest run src/views/Estudio` -> 3 test files failed (modules missing). After implementing, one of my own store tests was wrong (used an action that always makes a new object); fixed the test.

## Final output
`npm run typecheck` clean; `npm test`: 6 files, 165 tests passed.
`npx vite build --outDir <scratchpad>/u3-build --emptyOutDir` OK (index js 628 kB, same size warning as before).
`git diff --stat -- api/src/agent_dex/static` is non-empty (index.html etc.) but IDENTICAL before and after my work (it was already modified by earlier tasks); I wrote nothing there.

## Wiring of store and getter
`createEditorStore()` (estudioStore.ts): state updates synchronously in `dispatch`; subscribers are notified only when the reducer returned a new object. `useEditorStore(store)` = `useSyncExternalStore`. `Estudio` keeps `const [store] = useState(createEditorStore)` and passes `store.dispatch` and `store.getState` (live getter) to `loadAgent` and `runValidate`. Tests: sync update + single notify, no notify on ignored action, unsubscribe, two same-tick `runSave` -> second `{aborted:"blocked"}` and `saveAgent` called once, agent switch mid-flight leaves B untouched.

## Slots/props for U4-U10 (`EstudioScreen` in EstudioParts.tsx)
Props: `state, agentId, tab, onTab, onRetry, onDiscard`, optional `onDuplicate` (button only when given), `onViewChanges`, `onSave` (Ver cambios is disabled without a handler or without changes; Guardar is enabled by `canSave` alone, so U7/U8 MUST pass `onSave`), `renderPanel(tabIndex)` (content under each panel heading; only the active tab renders it), `changedLines: ReadonlySet<number>` (1-based, forwarded to `ArchivoResultante`, marks lines with "+" and hidden text).
`Estudio.tsx` (container) currently passes none of the optional props; U4+ should extend it (it owns the store: pass `store.dispatch`/`state` into the tab components via `renderPanel`).
Helpers in estudioView.ts: `TABS`, `nextTabIndex`, `tabIds`, `viewState`, `studioHref`, `fileTextForPanel`.

## Behaviour notes
- Header: title "Estudio · name", scope pill, display_path, status in `role="status"` (shown in editing/readonly; loading and error have their own text/alert).
- Loading skeleton (`aria-busy`), error box with "Reintentar" (calls `loadAgent` again), read-only banner uses `doc.read_only_reason`.
- Tabs: roving tabindex, arrows/Home/End, all 7 panels rendered (inactive `hidden`), `tabIndex=0`, heading only. No Probar button. Descartar dispatches `discard`; disabled when nothing to discard.
- Guardar disabled: reason as `title`, `aria-describedby`, and visible small text.
- Panels stack under 900px; no animations added.
- Extra (not requested): a debounced (400 ms) `runValidate` effect in `Estudio.tsx` so the right panel shows the server-rendered file; otherwise it shows an approximate rebuild from the draft (`rebuildFile`, flagged in code).
- Leave guard: `beforeunload` + capture-phase `hashchange` listener; if dirty and the user declines `window.confirm(MSG.leaveWarning)` the hash is restored. `window.confirm` is used ONLY here.

## Concerns
1. The studio agent id is assumed equal to the `Resource.id` used by `#/resource/<id>` (link uses `studioHref(r.id)`); verify against the API ids.
2. The hashchange guard relies on capture-phase listeners running before App's router listener (true in current browsers); not covered by automated tests (no DOM). Worth one manual check.
3. The "Volver a la ficha" link uses the raw agent id like the other resource links.
4. Pre-existing: static folder already modified by earlier tasks (not by this one).

## Fix round 1

Red run first: `npx vitest run` -> navGuard.test.ts failed to load (module missing) and 5 Estudio tests failed (`6 failed`). After: `npm run typecheck` clean; `npm test` -> 7 files, 179 tests passed; out-of-repo `vite build` OK; static folder diff stat unchanged (`3 files changed`, same as before).

Changes
- CRITICAL: guard moved into the router. New `web/src/navGuard.ts` (pure): `setLeaveGuard`, `checkLeave`, `decideNavigation`, `handleHashChange(env, lastHash)`. `App.tsx` `useRoute` keeps a ref of the last accepted hash, calls `handleHashChange`; on decline it does `history.replaceState(null, "", lastHash)` and does NOT call `setRoute` (no unmount, no extra entry, no second hashchange). `Estudio.tsx` registers the guard in an effect (dirty -> `window.confirm(MSG.leaveWarning)`; the only `window.confirm` in the app code), clears it on cleanup, keeps `beforeunload`; the capture-phase hashchange listener is removed. Tab switching only changes React state (tab buttons have no href), so it never touches the hash.
- Bottom bar: Guardar, Descartar and Ver cambios use `aria-disabled="true"` + click guard (stay focusable), `title` and a `sr-only` span referenced by `aria-describedby`. Guardar is disabled until `onSave` is passed (reason `MSG.saveUnavailable`). Descartar when clean: "No hay cambios que descartar." Ver cambios is omitted without `onViewChanges`; with it, disabled while clean ("Sin cambios que revisar."). A visible (aria-hidden) copy of the Guardar reason stays under the buttons.
- File panel: `ArchivoResultante` has `approximate` prop; note "Vista aproximada: el archivo exacto aparece al validar" (`aria-describedby` on the region) shown until a current rendered file exists (`isFileExact(state)` in estudioView.ts).
- Loading view uses `role="status"` + `aria-busy`.

Covering tests: navGuard.test.ts (no guard, false, clear, replace, decideNavigation accept/revert, fake-location scenario: decline -> replace + route false, accept, same hash, no guard); Estudio.test.tsx (aria-disabled + describedby target text for Guardar/Descartar/Ver cambios, Ver cambios absent without handler, all enabled with changes and handlers, Guardar disabled without handler, approximate note shown/hidden, loading role=status).

Props/slots for U4-U10 (changes): `onSave` is now REQUIRED for Guardar to work; `onViewChanges` REQUIRED for the Ver cambios button to exist; `approximate` is computed inside EstudioScreen. Other props as before.

Concern: a declined navigation replaces the clicked history entry with the old hash (ruled behaviour), so Back may land on a duplicate entry of the editor; no automated browser test of the real hashchange flow.
