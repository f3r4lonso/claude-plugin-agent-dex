# Task M3 report: lossless frontmatter split/render
Status: DONE
Files: api/src/agent_dex/agent_editor/frontmatter.py (new), api/tests/test_agent_editor_roundtrip.py (new), agent_editor/__init__.py (re-exports Block, Parts, parse_values, render, split).
Red run: collection error, ModuleNotFoundError agent_dex.agent_editor.frontmatter.
Final: roundtrip file 33 passed; full suite 110 passed, 1 skipped; ruff clean.
Design notes for M4/M5:
- Lines are split on "\n" only (CRLF keeps its "\r"); a lone "\r" is not a line break.
- Fences accepted with trailing spaces/tabs ("---  "); fence_open/fence_close are kept verbatim.
- Block text includes its own eol and the comments/blank lines BEFORE its key (leading comments belong to the next key). Comment/blank lines followed by indented/list content stay in the current block. Final comments/blanks -> Block(None).
- Key regex: col 0, plain or quoted (key is unquoted), ":" followed by space/EOL. Stray content before any key attaches to the first block's prefix.
- Mutating a block: keep its leading comment prefix; new blocks should use parts.eol.
- Invalid (unclosed) => has_frontmatter False, body = whole text after BOM; M4+ must refuse edits when invalid.
- parse_values: InvalidAgent with line number (file line, counting the opening fence); non-mapping frontmatter also raises InvalidAgent. Read-only.
- eol = CRLF only when CRLF lines outnumber bare LF lines.
