# Task M5 report

Status: DONE

Files: api/src/agent_dex/agent_editor/body.py (new), api/tests/test_agent_editor_body.py (new), api/src/agent_dex/agent_editor/__init__.py (re-exports).

Red run: collection failed with ModuleNotFoundError for agent_dex.agent_editor.body.
Final: body tests 55 passed; full suite 263 passed, 1 skipped; ruff clean.

Decisions M6+ must know:
- Preamble (non-empty, even whitespace-only) is Section(None, "rol"); replace_section("rol") hits the preamble first if it exists, before any "## Rol".
- set_block creation ALWAYS adds one blank line before the block (even if body already ends blank), so set_block(None) removes exactly one blank line and create-then-remove is lossless for bodies ending in a newline. A body without final newline gains one.
- Text written into the block has all line endings normalised to the body's dominant eol and ends with an eol; get_block returns inner text with that trailing eol. Empty text "" gives an empty block.
- Marker lines match after rstrip of spaces/tabs; fenced markers ignored; get_block also raises InvalidAgent on damaged markers; unknown block name raises InvalidAgent.
- replace_section append: ensures exactly one blank line before new_text (conditional, unlike set_block); new_text verbatim.
- body.py imports private helpers _content/_detect_eol/_lines from frontmatter.py.
- Fence handling: ``` or ~~~ (up to 3 leading spaces), close needs same char, >= length, nothing else on line; unclosed fence swallows the rest. Headings need "## " (so bare "##" is not a heading).

## Fix round 1

Changes in api/src/agent_dex/agent_editor/body.py: `_check_text` rejects (InvalidAgent, Spanish, before any change) lesson text with a marker line, any `<!-- agent-dex:lessons:` substring, a heading line (`^#{1,6}(\s|$)`), a fence opener, or a lone `\r`. `set_block` raises when creating a block while the body ends inside an open fence (`_scan_state` now also returns the open fence); removal and replacement of an existing block are unaffected.
Tests added to api/tests/test_agent_editor_body.py: unsafe-text parametrised (13 cases incl. all those requested), legit multi-line text (LF and CRLF), open fence rejected twice, closed fence works, repeated set_block leaves one block. Red first: 14 failed.
Command: `cd api && .venv/Scripts/python -m pytest tests/test_agent_editor_body.py -q` -> 72 passed. Full suite: 280 passed, 1 skipped. ruff check src tests: All checks passed.
