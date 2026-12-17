# Task U5 report: Herramientas y permisos

Status: DONE_WITH_CONCERNS

## Files (web/src/views/Estudio/)
New: Herramientas.tsx, herramientasModel.ts, herramientasFixtures.ts (test-only catalog), herramientasModel.test.ts, Herramientas.test.tsx.
Edited: mensajes.ts (MSG.tools*, MSG.risk*, GRANT_LABELS, didYouMean), Estudio.tsx (only tab index 2 wired; keyed by herramientasKey(id)).
No git writes, no build into api static, no new deps.

## Red run
Both new test files failed on missing modules before implementation (2 files failed, no tests).

## Final
- typecheck: clean.
- npm test: 11 files, 266 tests passed (40 new).
- Out-of-repo bundle build (u5-build): OK (only the usual chunk-size warning).

## Decisions
- Local state `empty` ("Solo las que marque" with nothing checked). Store keeps last non-empty list (or null), never []. Message shown plus the line "Mientras tanto se conserva la última selección válida."
- chooseMode returns {tools, empty}; "list" starts from the original non-empty list, else current, else empty.
- toggleTool: exact match removes; case variant (bash) is replaced in place by the given spelling (acts as a fix); else appends. removeTool is exact.
- Catalog rows are checked on exact name only; case variants, filtered entries and mcp__ show as extra rows "Fuera del catálogo" with Quitar button and the closest-match hint (port of difflib get_close_matches, case-insensitive).
- powerNotes mirrors risks_between (normalisation, `*`, commas, filtered covered by base, mcp = network text); rows tagged "Amplía el poder del agente" by shared note id (entryNoteId). Notes in role="status" above the list; texts deduplicated in the UI.
- "Todas" mode: list rendered unchecked/disabled with «Con "Todas" no hace falta elegir».
- Extra keys section lists key names only, with «El Estudio las conserva sin cambios.»
- Extra optional prop `initialEmpty` (test hook for the empty state).
- herramientasChangeToAction exported from herramientasModel.ts.

## Concerns
- When the original had no list and the user picks "Solo las que marque" with nothing checked, the store stays null (inherit all); the save button is not blocked by this tab (a draft cannot express "empty"). The inline message explains it, but a real block would need a validation hook in estudioState.
- Server-side row-level behaviours (e.g. disallowedTools) are not mirrored; server remains authoritative.

## Fix round 1
- Important 1: the draft may now hold `[]` so screen and store agree. Removed the local `empty` state and `initialEmpty`; `chooseMode` returns the tools directly (all: null; list: original, else current, else []); `normalizeForSave(next)` trims, drops blanks, `*` becomes null, `[]` stays `[]`. `canSave` (estudioState.ts) returns `MSG.saveDisabledToolsEmpty` («Marca al menos una herramienta o elige "Todas».») for an empty tools array; the tab shows the same text plus «No se guardará nada hasta que lo hagas.». Power notes are suppressed while the list is empty. changedFields already counts [] vs null/list as a change (tested).
- Important 2: fallback grant table (Bash/PowerShell commands; Write/Edit/NotebookEdit files; WebFetch/WebSearch network; mcp__ external) used only when the catalog lacks the name or is null; case-insensitive after trim; catalog entry wins.
- Minor: blank entries are dropped from the rows (no nameless «Quitar»); add input maxLength 100.
- Tests: estudioState.test.ts (canSave rule), herramientasModel.test.ts (chooseMode, normalizeForSave, fallback table with/without catalog, catalog wins), Herramientas.test.tsx (inline message, blank rows/maxLength, repros A and B, round trip, null to Solo stores []). Red run seen first (14 failures), then green.
- Output: typecheck clean; npm test 11 files, 275 tests passed; out-of-repo vite build OK.
