# Task U6 report: Instrucciones tab

Status: DONE_WITH_CONCERNS

## Files (all under web/src/views/Estudio, pure CRLF)
- New: instruccionesModel.ts, instruccionesModel.test.ts (96 tests), Instrucciones.tsx, Instrucciones.test.tsx.
- Edited: mensajes.ts (instr* strings plus `instrCounter`), Estudio.tsx (panel index 1, keyed by `instruccionesKey(id)`, free-text toggle kept per agent id in the container).
- Nothing under api/src/agent_dex/static touched; no build into the repo; no git writes; no new dependencies.

## Red run
Tests were written before the model. First run, with the model present but the new messages missing, gave 9 failed / 87 passed (reason strings undefined). The model file was created right after the tests, so the red run is partial (see scratchpad/u6-red.txt). After the messages were added, one real failure remained (block text changed by re-splitting after creating a section). Fixed with `rebuild`, which carries the block over verbatim.

## Final output
- `npm run typecheck`: clean.
- `npm test`: 13 files, 385 tests passed.
- Out-of-repo vite build: OK (scratchpad/u6-build).

## Decisions
- The splitter is a port of body.py: same line regex, fence rules, aliases (NFKD, accent and case insensitive) and `## ` rule. Roundtrip is tested on about 45 samples (including the server literals) plus 2,000 seeded random strings.
- The block is cut at the blank lines before the start marker, so the block keeps its own separator. Whitespace after the end marker is kept in `block.text`.
- Free mode (`reason` in Spanish) for: duplicated, missing start or end, reversed, in the middle, text after, any marker inside a fence. I also added an unclosed fence at end of body, because appending a missing section there would hide it inside the fence.
- `editCard` re-splits the edited text before the block. If the owner types a marker or an unclosed fence, the result is the free model. Otherwise the block object is kept byte-identical.
- Textarea content of a card is the raw content (trailing blank lines included, CRLF shown as LF). Nothing is trimmed, so typing a trailing newline works. A section followed by something always ends with an eol. A heading at EOF gets an eol when content is added. New sections are `## <Name>`, a blank-line separator (port of `_blank_separated`), a final eol, all in the dominant eol.
- `rol` card: a non-blank preamble wins. Otherwise the first `## Rol` heading is the card, and a blank preamble stays hidden. A later `## Rol` goes to "Otras secciones".
- A body with text but no headings opens in free text (`opensInFreeText`), while `splitBody` still says "guided" (empty preamble allowed), per the brief's tests line.
- The default free-text value is computed from the ORIGINAL body, so it does not flip while typing.

## Concerns
1. Size error text: I used the server's real message, "El archivo supera los 256 KB; recórtalo antes de guardar.", instead of the shorter wording «El archivo supera el tamaño permitido» in the brief. Both start the same. Change `MSG.instrTooLarge` if the shorter one is wanted. The 256 KB check uses the body only, since the front matter size is unknown to the UI.
2. In a card, typing a line that starts with `## ` at column 0 turns it into a new section on the next render. The card then shows only the text up to that line, and the rest moves to "Otras secciones". No bytes are lost, but it can surprise the owner.
3. The textarea gives LF, so a free-text edit of a CRLF body sends LF. This relies on the server converting to the dominant eol (ruling 4).
4. Not exercised in a real browser (static render only).

## Fix round 1 (Unicode whitespace parity)

Cause: the server uses Python `str.strip()/split()` (Python whitespace: U+001C-U+001F, U+0085, ... but not U+FEFF); my port used JS `trim()`/`\s`.

Changes
- instruccionesModel.ts: one `PY_WS` class (verified equal to Python `isspace()` over all code points 0..0x10FFFF), helpers `pyStrip`, `pyLstrip`, `pyRstrip`, `pySplitWords`, used for alias detection, heading title, fence closer, text-after-end-marker check, blank-line cut before the block, preamble blankness, headingless-body check, previews. Fence opener and marker lines keep the server's fixed `" {0,3}"` and `[ \t]` rules.
- Lone CR: `blankSeparated` adds the dominant eol only when no CR/LF ends the text.
- Parity guard: api/tests/body_parity_fixture.py (316 curated bodies: odd whitespace, fences of both kinds lengths 3-5, indented/unclosed, accents/NFD/uppercase, markers, CRLF, lone CR, 60 seeded combinations; server `split_sections` and `get_block` output), api/tests/test_body_ts_parity.py (regenerates and compares to the committed JSON; `UPDATE_PARITY_FIXTURE=1` rewrites it), web/src/views/Estudio/splitterParity.fixture.json (ensure_ascii, CRLF), web/src/views/Estudio/splitterParity.test.ts (static JSON import; works with the current tsconfig).
- Known, deliberate difference documented in the test: a heading inside the managed block splits a server section, but the tab keeps the block atomic.
- Not covered: Python `unicodedata.combining()` (class != 0) versus JS `\p{M}` could differ for exotic combining marks with class 0; none appear in aliases and none in the fixture.

Red run: with the fixture in place, splitterParity.test.ts failed 21 cases and instruccionesModel tests failed 4 (helpers missing, `\x1c`/`\x85` headings, closing fence, lone CR).

Final output
- `npm run typecheck`: clean. `npm test`: 14 files, 706 passed.
- `pytest tests/test_body_ts_parity.py tests/test_agent_editor_body.py`: 74 passed. Full API suite: 807 passed, 3 skipped. `ruff check .`: all checks passed.
- Out-of-repo vite build: built OK.
