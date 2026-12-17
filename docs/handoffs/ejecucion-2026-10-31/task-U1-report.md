# Task U1 report: Estudio types, client and Spanish messages

Status: DONE

## Files (all new, web/src/views/Estudio/)
- studioTypes.ts: API types plus `StudioError` and the type guards.
- estudioApi.ts: `studioFetch<T>` and the 13 typed functions.
- mensajes.ts: Spanish catalogue, `describeError`, `riskTitle`, `riskLevelLabel`, `scrubPaths`, `statusText`, `ERROR_TEXT_BY_CODE`.
- estudioApi.test.ts: 13 tests.
- web/src/api.ts was NOT modified.

## Red run
Before implementing, the new test file failed at import because the modules did not exist (1 file failed, the 9 existing sprite tests passed).

## Final
`npm run typecheck` clean. `npm test`: 2 files, 22 tests passed (9 existing and 13 new). `npm run build` was not run.

## What U2 and later must know
- The test token is set by stubbing `window`, `history` and `sessionStorage` and calling `initToken()`. No test helper was added to api.ts.
- `StudioError(status, code, message, details)`:
  - It reads these optional fields from `details` in the constructor: `currentHash`, `currentFile` (both `string | null`), `risks` (`Risk[]`), `missing` (`string[]`), `needsTypedName` (`boolean`), `errors` (`string[]`).
  - The guards are `isConflict`, `isConfirmationRequired`, `isReadOnly`, `isLocked`, `isBackupFailed`, `isTooLarge`, `isInvalid` and `isNotFound`. Each narrows to `StudioError`.
  - Matching is by status, with the code also required for 409 conflict and 403 `read_only`. `isBackupFailed` checks the code only.
- A body that is not `{code, message}` becomes `StudioError(status, "http_error", <Spanish text for that status>)`.
- A network failure is not wrapped: it stays a `TypeError`. `describeError` maps it to "No se pudo conectar con el servidor local."
- `describeError` rules:
  - A `StudioError` with a known code uses the fixed text from `ERROR_TEXT_BY_CODE`. For `invalid` it uses the first of `errors` when present.
  - An `ApiError` uses its sanitised message, or the status text when the message is just "Error N".
  - A plain `Error` or any other value gives the generic sentence, so the original text is never exposed.
  - Every path is replaced by `<ruta>`.
- `compact()` removes `undefined` keys from the request body and from `frontmatter`. `null` is kept on purpose: `tools: null` means inherit all tools, and `label: null` removes the label.
- `diffDraft(id, draft, against?)` sends `against` only when it is set.
- `putMemory` returns `{hash, version_id}`.
- `saveAgent` returns `{hash, version_id, agent_id}`. After a rename, U2 must switch to the new `agent_id`.
- `duplicateAgent` returns only `{id}`.
- `LABEL` PATCH returns `{ok}`.
- Several messages in `mensajes.ts` are my own wording for states not specified in section 7: confirm dialog, leave warning, save-disabled reasons. U3+ can reword them.

## Fix round 1
Red run first: 5 of 31 tests failed (whitelist, `toDraftFrontmatter`, `isBackupFailed` with a non-500 status, 428 typed name, empty-state wording).

Changes:
1. Frontmatter whitelist
   - `compact` now passes `frontmatter` through `draftFrontmatter()`, which keeps only name, description, model, color, tools and skills. `undefined` is dropped and `null` is kept.
   - `DraftFrontmatter` has `extra_keys?: never`, so the read-side frontmatter no longer type-checks as a draft (covered by a `@ts-expect-error` test).
   - `toDraftFrontmatter(doc.frontmatter)` is exported from studioTypes.ts for U2.
2. Wording (mensajes.ts)
   - `emptyNoAgents` is now "Aún no tienes agentes. Captura uno desde el Glosario."
   - `emptyNoSkillsAction` is now "Elegir skills instaladas".
   - `testing` now reads "Probando en el chat de prueba…".
   - A test scans every `MSG` and `ERROR_TEXT_BY_CODE` string, the function outputs and the status texts for Gimnasio, Creador, exportar and genera. The allowed list is empty.
3. `describeError`
   - A 428 with `needsTypedName`, or a message containing "nombre exacto", returns `MSG.typedNameRequired`. Otherwise it returns the generic confirmation text.
   - `isBackupFailed` now requires status 500 and code `backup_failed`.
   - New tests cover a 200 response with a non-JSON body (a SyntaxError gives `MSG.genericError`, not the connection message), the server-sent `invalid` message, and `isBackupFailed`.

Commands run in web/:
- `npm run typecheck`: clean.
- `npm test`: 2 files passed, 31 tests passed (9 sprite and 22 Estudio).
