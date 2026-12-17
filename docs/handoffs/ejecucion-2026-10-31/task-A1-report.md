# Task A1 report

Status: DONE

Files:
- NEW api/src/agent_dex/studio_api.py
- NEW api/tests/test_studio_api_errors.py
- EDIT api/src/agent_dex/main.py (import + `register_studio(app, state)` after `register_terminal`; removed the old app-level `Exception` handler, now provided by `install_error_handlers`; ruff --fix removed any now-unused imports)

Red run: collection error `ModuleNotFoundError: No module named 'agent_dex.studio_api'`.
Final: 24 passed (new file); full suite 632 passed, 3 skipped; ruff check src tests clean.
(ruff format --check would reformat studio_api.py; the repo is checked with ruff check only, not applied.)

Decisions A2+ must know:
- Add routes inside `build_router(state)`; call the editor via `await run_blocking(state.editor.method, ...)`; after any write call `invalidate_resources(state)`.
- Raise editor errors directly from routes; handlers translate. Body: `{code, message, details}` (model `ErrorBody`).
- Sanitisation: strings in message/details are scrubbed (home -> `~`; project dir, claude home, data dir, any `X:\...`, UNC, POSIX multi-segment absolute path -> `<ruta>`). Values under keys `display_path`, `original_path_display` and `current_file` are left verbatim (current_file is the agent text the caller attached on Conflict). Never put real absolute paths under other keys expecting them to survive.
- Base `EditorError` (and any subclass not in the table) -> 500 `editor_error` with generic message, details not including the original message.
- Validation errors under /api/studio -> 422 `invalid`, details `{fields: [loc...]}`, no input echo; outside studio, FastAPI's default.
- Unexpected exceptions: studio paths -> 500 `internal`; other paths keep the old `{"detail": "Error interno del servicio local."}`. Handler logs with exc_info server-side. In tests of crash paths use `TestClient(app, raise_server_exceptions=False)`.
- `install_error_handlers(app, roots=())` is exposed for small test apps.
- Guard: LocalGuard covers `/api/studio/*` (401 no token, 403 bad Host/Origin) verified through `create_app`.
- Health: `GET /api/studio/health` -> `{"ok": true, "editor": true}`.

## Fix round 1

Defect: the path scrubber stopped at whitespace and mishandled `\?\` forms. Now over-scrubs: after known-root replacement, a drive (`X:\`, `X:/`, any case), drive-relative file (`D:x.md`), UNC/extended (`\...`, `//srv/...`) or POSIX path with >= 2 segments is replaced together with everything up to newline, quote, backtick, `)` / `]` or end of string, by `<ruta>`. Every string is capped at 2000 chars plus an ellipsis, except `current_file`. `display_path`/`original_path_display` values pass through unless they start with a drive/UNC/`/` (then scrubbed). `current_file` stays verbatim and uncapped.

Covering tests (tests/test_studio_api_errors.py, section "fix round 1"): parametrised leak forms (extended UNC, extended drive, spaces in Program Files/My App, UNC with spaces, `error:...:12 más texto`, lowercase drive with forward slashes, drive-relative, POSIX with spaces, `/Users/...`, `//srv/share`), exact result for the `error:` case (`error:<ruta>`), two paths in one message, 100 KB cap and current_file untouched, display_path pass-through (`~/x.md`, `<project>/.claude/agents/a.md`, `a.md`), absolute display_path scrubbed.

Red run: 15 failed, 28 passed. Command: `cd api && .venv/Scripts/python -m pytest tests/test_studio_api_errors.py -q` -> `43 passed`. Full suite: `651 passed, 3 skipped`. `ruff check src tests`: All checks passed.
Known over-scrub: a studio message containing `/api/studio`-like multi-segment POSIX text is replaced by `<ruta>`.
