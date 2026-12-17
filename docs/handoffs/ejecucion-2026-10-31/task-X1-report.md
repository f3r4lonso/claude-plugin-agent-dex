# Task X1 report: appearance data

Status: DONE

## Files
- NEW api/src/agent_dex/appearance.py (read/write/clear/effective, AppearanceFailed, atomic write + PermissionError retry, 4 KB cap, path safety inside <data_dir>/appearance)
- api/src/agent_dex/studio_api.py (GET/PUT routes, models, AppearanceFailed -> 500, hub event)
- api/src/agent_dex/main.py (AppState.resources() applies override to archetype+hobby of agents after discovery; ids unchanged)
- NEW api/tests/test_appearance.py, api/tests/test_studio_api_appearance.py

## Red run
Moved appearance.py aside: `ImportError: cannot import name 'appearance' from 'agent_dex'` (collection error). Then restored.

## Final
- New tests: 50 passed. Full suite: 1045 passed, 3 skipped. ruff: all checks passed.

## X2 must know
- GET /api/studio/agents/{id}/appearance -> `{archetype, derived, overridden, options:[{id,label}]}` (5 options, Spanish labels, order of ARCHETYPES).
- PUT same URL, body `{"archetype": "<id>" | null}` (key required, extra keys 422, null restores default). Returns same shape as GET.
- Errors: unknown id 404; skill 422 «Solo los agentes tienen apariencia.»; unknown archetype 422 «Esa apariencia no existe. Elige una de la lista.»; write failure 500 code `appearance_failed`.
- Hub event after every successful PUT: `{"topic":"agent.appearance","id":<agent id>,"archetype":<effective>}`.
- /api/dex and /api/resources/{id} return the overridden `archetype` and matching `hobby` right after the PUT (cache invalidated). Plugin agents can be customised; nothing is written to agent files or versions.
- Archetype only (no accessories/palette), as ruled.

## Notes
- Over-long agent file stems (key past filesystem limit, ~>200 chars on deep Windows paths) give a clean AppearanceFailed on write and "no override" on read; agent_key itself unchanged.

## Fix round 1
- Red run first: 7 new tests failed (saved in scratchpad/x1-red2.txt).
- Concurrency: unique temp name per write (`.appearance-<uuid>.tmp`, removed on every failure), per-key threading.Lock around write and clear, PermissionError retry kept. Also made `_locate` tolerate the Windows path-spelling change when a concurrent writer creates the root (retry once before PathNotAllowed); this race showed up in the new threaded test.
- Refresh cost: new `overrides_for(settings, resources)` does ONE `os.scandir` of `<data_dir>/appearance`, computes `agent_key` per agent, reads json only for keys present (cap MAX_READS=2000); missing dir gives {} with 0 reads. `AppState._apply_appearance` uses it. Note: `agent_key` still resolves the project dir for project-scope agents (no json/file reads).
- Read retry: `_read_path` retries PermissionError after sleeps 0.01/0.02/0.04 (time.sleep), then None.
- Tests added: concurrent writes/clears, failed write leaves no temp, 500 agents/10 overrides gives exactly 10 reads and 1 scandir, no dir gives 0 reads, corrupt ignored and cap, read retry once, gives up after 3 sleeps, API 3x15 + 8 simultaneous PUTs all 200 with a single appearance.json left.
- Output: new files 58 passed (3 consecutive runs); full suite 1053 passed, 3 skipped; ruff all checks passed.
