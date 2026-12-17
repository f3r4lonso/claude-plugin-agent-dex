# Task K2 report: Skills tab

Status: DONE_WITH_CONCERNS (minor, see below).

## Files (web/src/views/Estudio, all CRLF)
New: Skills.tsx, skillsModel.ts, skillsModel.test.ts, Skills.test.tsx, skillsFixtures.ts.
Edited: estudioApi.ts (+listSkills, normalizes the response), estudioApi.test.ts (+3 tests), studioTypes.ts (+InstalledSkill), mensajes.ts (+MSG.skills* and helpers), Estudio.tsx (state/effects + the Skills panel only).
No git writes, nothing under api/src/agent_dex/static touched (bundle built out of repo), no new dependencies.

## Red run
Saved at scratchpad/sdd/task-K2-red.txt: Skills.test.tsx and skillsModel.test.ts failed with "Cannot find module", and 3 listSkills tests failed ("listSkills is not a function").

## Final output
`npm run typecheck` clean. `npm test`: 41 files, 1205 tests passed. `vite build` to scratchpad/k2-build succeeded.

## Decisions
- Extra prop `results` on Skills (the search results); `installed` is only the empty-query lookup list, as ruled. Lookup `installed === null` (not loaded or failed) never shows «No instalada», to avoid false marks.
- removeSkill removes exactly one entry: first exact-case match, else first case-insensitive; same array returned when nothing matches.
- assignedRows: with several installed skills of the same name, exact spelling wins, then the first; its description/scope/notes are shown.
- Extra badge «Sin guardar» for names not in originalSkills (uses originalSkills).
- focusAfterAdd(results, newSkills, index): next addable row, else previous, else the search input. After Quitar focus goes to the search input.
- Container: two lists (empty query once per agent + current search), separate monotonically increasing seq refs, agent check, previous results kept dimmed with aria-busy, refetch on `dataRevision` and retry, debounce 300 ms with sanitizeQuery, query reset on agent change. Typing a new query supersedes an in-flight search.
- Two `role="status"` paragraphs: result count and add/remove announcements.
- Spec point 1 test "adding a skill with scripts activates the risk": the client only shows the note «Al guardar se te pedirá confirmación.»; the risk itself is the server's (428 flow, already tested in U7/U8).

## Only the browser can verify
Real focus movement after Añadir/Quitar and the empty-state button, debounce feel, dimmed/aria-busy look while loading, visual truncation of descriptions, `<details>` behaviour, the 428 dialog with a `skill:<name>` risk end to end, and refetch after revert/undo.

## Concerns
- Container effects (fetch/stale guards) have no automated test (static-render only, as in U9/U10 containers).
- The added-row pill «Sin guardar» is an extra beyond the brief.
