# M7 report

Status: DONE

Files
- NEW api/src/agent_dex/agent_editor/versions.py
- NEW api/tests/test_agent_editor_versions.py
- EDIT api/src/agent_dex/agent_editor/__init__.py (re-exports agent_key, folder_size, get_version, has_versions, label_version, list_versions, prune, snapshot)

Red run: collection ImportError (module versions did not exist).
Final: test_agent_editor_versions.py 59 passed, 1 skipped (symlink escape test: no symlink privilege on Windows). Full suite 440 passed, 2 skipped. ruff check src tests clean.

Decisions M8+ must know
- snapshot(settings, key, content, meta, now=None): unsafe key -> PathNotAllowed; write/verify failure -> BackupFailed (Spanish, no paths), partial and tmp files removed. Verifies md hash+size and json bytes after re-read. Module helper `_read_bytes` is the monkeypatch point.
- meta keys: source (unknown values become "studio"), note (cut to 200), label, ref, scope, parent (explicit key, even None, overrides chaining).
- Invalid key/vid -> NotFound in get/label/list; has_versions False, folder_size 0, prune [] for invalid keys. Snapshot with invalid key -> PathNotAllowed.
- get_version also re-verifies the .md against the json hash/size; mismatch -> NotFound ("copia dañada"), so a tampered backup can never be reverted to.
- list skips corrupt/invalid json and non-matching filenames; temp files are dotfiles (`.<name>.tmp`).
- Key dir must resolve directly under <data_dir>/versions (symlink escape -> PathNotAllowed).
- agent_key: user -> `user--<stem>`, project -> `project-<sha1(resolved settings.project_dir)[:8]>--<stem>`, plugin -> `plugin-<sanitised plugin>--<stem>`; file stem has `.md` removed; unsafe chars -> `_`.
- prune: delete json first (if it fails, the version is skipped), then md; initial (oldest), labelled, newest keep_last and younger than keep_days stay; never leaves fewer than 1.
- Version dataclass has no scope field; scope is only stored in the json.
- Ids use UTC from `at`; counter inserted before hash on same-second collision.

## Fix round 1
- Ordering: `_order` = (at, numeric collision counter, id); used by list (newest first), parent chaining and prune's initial. Tests: 30 same-`now` snapshots (unique ids, chain, newest first), prune keeps true initial, -2- vs -10- numeric ordering.
- Key aliasing: stem trailing dots/spaces stripped, empty stems and Windows reserved device names get a `-<sha1(original stem)[:6]>` suffix; unchanged stems keep `<scope>--<stem>` exactly. Note: `..md` now yields `user--_-<hash6>` (was `user--..`).
- Tests in api/tests/test_agent_editor_versions.py (section "fix round 1"); red run: 11 failed before the fix.
- Command: `cd api && .venv/Scripts/python -m pytest tests/test_agent_editor_versions.py -q` -> 71 passed, 1 skipped. Full suite 452 passed, 2 skipped. ruff check src tests: clean.

## Fix round 2
- Any change to the stem (replaced char, stripped trailing dot/space, reserved name, empty) now appends `-<sha1(original stem)[:6]>`; clean stems stay `<scope>--<stem>`. Change: `altered = safe != stem or ...` in `agent_key`.
- Tests (api/tests/test_agent_editor_versions.py, "fix round 2"): `a b` vs `a_b`, `a b` vs `a:b`, `é` vs `e`, `日本` vs `中文`, `a b` vs `a  b`, `x` vs `x.`; suffix derived from original; clean stems unchanged. Red run before the fix: 4 failed. Existing expectations for `my agent`/`ñandú` updated to include the suffix.
- Command: `cd api && .venv/Scripts/python -m pytest tests/test_agent_editor_versions.py -q` -> 82 passed, 1 skipped. Full suite 463 passed, 2 skipped. ruff check src tests: clean.
- Residual: a clean stem that literally equals another stem's suffixed form (e.g. `a_b-<hash6>`) would collide; practically negligible.
