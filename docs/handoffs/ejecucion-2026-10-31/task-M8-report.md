# Task M8 report: AgentEditor (atomic write, base hash, lock)

Status: DONE_WITH_CONCERNS (concerns are design-level and listed at the end; all tests pass)

## Files
- NEW api/src/agent_dex/agent_editor/editor.py: `AgentEditor` (read, plan, apply, revert, check_external, duplicate, set_managed_block, list_versions, get_version, label_version), plus `_read_back` and `_render_with_block` (module-level so tests can monkeypatch them)
- NEW api/src/agent_dex/agent_editor/atomic.py: `write_atomic(target, data)` (temp file + fsync + os.replace, 3 retries, cleanup)
- NEW api/src/agent_dex/agent_editor/locks.py: `path_lock(path)` (process-wide registry of threading.Lock, guarded by a lock, keyed by normcase(resolved path))
- NEW api/src/agent_dex/agent_editor/docmodel.py: `parse_text` -> Parsed(parts, values, Draft), frontmatter view, conservative baseline Draft, `lessons_and_rest`
- NEW api/src/agent_dex/agent_editor/textdiff.py: `hunks` (unified diff, lineterm="") and `change_phrases` (Spanish)
- EDIT api/src/agent_dex/agent_editor/versions.py: new shared `file_hash(data) -> sha256 hex`, now used by snapshot/get_version (behaviour unchanged)
- EDIT api/src/agent_dex/agent_editor/__init__.py: re-exports `AgentEditor`, `file_hash`
- NEW api/tests/editor_helpers.py (shared test helpers), api/tests/test_agent_editor_read_plan.py (31 tests), api/tests/test_agent_editor_apply.py (66 tests, 1 skipped)
- Not touched: discovery.py, main.py, no dependencies added. No git commands run.

## Red run
`.venv/Scripts/python -m pytest tests/test_agent_editor_apply.py tests/test_agent_editor_read_plan.py -q`
-> 2 collection errors: `ImportError: cannot import name 'AgentEditor' from 'agent_dex.agent_editor'`.
After implementing, 6 failures were all test-side assumptions of LF: the conftest fixture uses `write_text`, which writes CRLF on Windows. Tests were made line-ending aware (this also means the reviewer fixture exercises CRLF on Windows).

## Final output
- New files: `97 passed, 1 skipped` (skip = symlink test, no symlink privilege on this Windows box)
- Full suite: `560 passed, 3 skipped in 11.94s` (baseline before M8: 463 passed, 2 skipped)
- `ruff check src tests`: All checks passed!
- The two-thread test was repeated 10 times: always passes.

## Guarantees of design table 4.1 and the test that covers each
- Never overwrite without a backup: test_backup_failure_before_write_leaves_file, test_apply_saves_and_creates_initial_and_new_version (initial version = exact old bytes)
- Format kept (BOM, CRLF, other bytes): test_apply_bom_and_crlf_preserved, test_plan_preserves_bom_and_crlf, test_set_managed_block_gym_changes_only_block (old bytes are a prefix of the new ones, and removing the block gives the original back)
- Atomic write: test_replace_failure_retries_and_raises_locked (4 attempts, sleeps [0.05, 0.1, 0.2], original intact, no temp file), test_replace_succeeds_after_one_retry, test_temp_write_failure_cleans_up, test_verify_mismatch_rolls_back, test_post_write_snapshot_failure_rolls_back
- Automatic versions: hash chain/parent in test_apply_saves..., test_second_apply_chains_without_extra_snapshot
- Revert: test_revert_restores_exact_bytes (CRLF+BOM byte for byte), test_revert_to_more_powerful_needs_confirmation, test_revert_to_current_returns_newest, test_revert_conflict_and_unknown_version
- External changes: test_conflict_leaves_file_and_archives_external (archived once, never twice), test_conflict_when_archive_fails_still_conflict, test_check_external
- Scope / plugins: test_plugin_apply_read_only, test_read_plugin_is_readable_but_read_only, test_plan_plugin_read_only, test_duplicate_plugin_agent_to_project
- Safe paths: test_written_path_is_the_resolved_path, test_symlink_inside_root_writes_target_keeps_link (skipped here), test_no_absolute_paths_in_errors
- Limits: test_read_too_large (512 KB), test_read_large_file_not_editable, test_plan_too_large, test_too_large_on_apply, test_apply_note_is_truncated_and_ref_kept
- Risks re-checked on the server: test_missing_confirmation, test_server_rechecks_risks_ignoring_plan, test_bypass_permissions_needs_typed_name, test_validation_error_writes_nothing
- Gym contract: test_apply_rejects_sources[gym], test_set_managed_block_rejects_sources, test_gym_defense_in_depth_frontmatter, test_gym_defense_in_depth_body, test_set_managed_block_injection_rejected
- Concurrency: test_two_threads_same_base_hash_one_wins (one Conflict, winner's bytes on disk, no temp files, 2 versions)

## Decisions that are not obvious
1. **Retries:** "3 retries" means 1 attempt + 3 retries = 4 calls to os.replace, with sleeps 0.05/0.1/0.2. Any OSError from os.replace is retried. After that: `Locked`.
2. **Temp-file write failure** (open/write/fsync of the temp file, e.g. disk full) raises the base `EditorError` (code `editor_error`, "No se pudo escribir el archivo; el original no cambió."), not Locked/BackupFailed. A1–A6 must map `editor_error` to 500. The temp file keeps the original file's mode bits (best effort chmod).
3. **Base version (step f):** a snapshot is taken unless the NEWEST version already has the current hash (stricter than "any version has the hash": if the file was edited by hand back to an older content, it is snapshotted again so the parent chain is right). Note "Versión inicial" when the key has no versions, else "Antes del cambio". The new version's parent = that base version.
4. **No-op writes:** when the new bytes equal the current bytes (apply with identical text, revert to the current content, removing a lessons block that does not exist), all checks still run and the base version is returned with no write. So revert-to-current returns the existing newest version (no error).
5. **Conflict archive** uses note "Cambio hecho fuera de la app", is best effort (a failing archive still raises Conflict, file untouched), and is skipped when the newest version already has that hash. It also happens when base_hash is not a string.
6. **Order inside the lock:** read current (> 512 KB -> TooLarge) -> hash check (Conflict) -> current > 256 KB -> TooLarge -> build new text -> gym check -> new > 256 KB -> TooLarge -> validate/risks (InvalidAgent / ConfirmationRequired) -> base snapshot -> atomic write -> read-back verify -> new snapshot. Source and ReadOnly checks happen before the lock.
7. **Unparseable current file** (broken YAML or unclosed header) in apply/revert: risks are computed against a conservative baseline Draft (explicit empty tool list, default mode, no skills/extra keys), so any granting tool or dropping the tool list requires confirmation. This lets the owner fix a broken file through apply/revert. `typed_name` is compared against the discovery name in that case. `plan` still raises InvalidAgent for a broken current file (as required).
8. **Validation in apply** runs on the re-parsed rendered text (not the plan), with original_name = current name; siblings = all agents (any scope, plugins included) except this id. Errors -> `InvalidAgent("El agente tiene errores; corrígelos antes de guardar.", details={"errors": [...]})`. The rendered text must parse (broken YAML -> InvalidAgent).
9. **ConfirmationRequired details:** `{"risks": [{id,text,level}...], "missing": [ids not confirmed], "needs_typed_name": bool}`. When only the typed name is missing the message is "Para este cambio escribe el nombre exacto del agente." Extreme = any risk with level "extreme" (today only `permission:bypassPermissions`); typed_name must equal the current name exactly (case-sensitive).
10. **set_managed_block note:** "Lecciones del Gimnasio" (gym) or "Lecciones editadas en el Estudio" (studio); when a ref is given it is appended: "Lecciones del Gimnasio (gym:s1:2)". The ref is also stored in the version's `ref`. Unknown block -> InvalidAgent before reading. Defense in depth for gym: inside the lock, the raw text before the body and the body with the lessons block removed must be identical in current and new text, else ForbiddenForSource and nothing (not even a version) is written.
11. **read():** non-agent ids (skills) and unknown ids -> NotFound. Broken header -> `frontmatter` with the normal shape but empty values (name "", description "", model/color None, tools None, skills [], extra_keys []), `body` = text after the closing fence (whole text after the BOM when the header is not closed), first warning starts with "No entiendo el encabezado del archivo (frontmatter)...". `warnings` include validate ERRORS as well as warnings (both are useful to show; the first spec line only said warnings). Damaged lesson markers become a warning and `managed_blocks` stays empty. `extra_keys` = every key except name/description/model/color/tools/skills (so permissionMode and disallowedTools appear there). A user/project file whose resolved path escapes the roots is still readable but `editable=False` with PathNotAllowed's message.
12. **Tools/skills parsing:** a comma string is split with M6's parenthesis-aware splitter (`Bash(git:*, ls)` stays one entry). `tools: null` counts as absent (inherits all).
13. **Change phrases** (textdiff.py): name, description, model ("heredar" for absent/inherit), color ("ninguno"), tools (added/removed per entry; "Limitaste las herramientas a: ..."; "Quitaste la lista de herramientas: podrá usar todas"), skills, permission mode, disallowed tools, advanced keys, "Cambió el encabezado del archivo" (only if nothing else in the header was described), "Cambiaron las instrucciones" (body outside the lessons block), "Cambiaron las lecciones". Hunks: `difflib.unified_diff(..., "antes", "después", lineterm="")` on splitlines (CR characters dropped).
14. **duplicate:** order: scope (PathNotAllowed) -> source lookup -> name: M6 validate rules (any name error other than name_taken -> InvalidAgent) -> M2 file-name rule `_valid_part("<name>.md")` and no separators (InvalidAgent; catches `con`, which passes the lowercase pattern) -> name_taken in the same scope -> NameTaken. Source must parse (InvalidAgent otherwise) and be <= 256 KB. Target path is spelled exactly as discovery lists it (`claude_home/agents/<name>.md` or `project_dir/.claude/agents/<name>.md`) and then checked/resolved with M2 `resolve_agent_path`; existing file -> NameTaken; created with open mode "xb" (never overwrites). If the initial snapshot fails, the new file is removed and BackupFailed is raised. The id comes from `discovery._build` (private function imported on purpose so the id scheme is discovery's).
15. **Locks are process-wide** (module-level registry), so several AgentEditor instances share them. The registry grows by one entry per edited path (never pruned; small).
16. Private helpers imported across modules: `paths._valid_part`, `risk._split_entries`, `discovery._build`.

## What A1–A6 callers must know
- Construct once: `AgentEditor(settings, lambda: discover(settings.claude_home, settings.project_dir), skill_flags=...)`. Every call re-runs `resources()`; cache discovery if that is slow.
- **The id changes when the name changes** (discovery id = kind-slug(name)-sha1(path)). After an apply/revert that renames, re-discover and return the new id; versions are keyed by file stem so history survives.
- `apply` returns only the Version; `version.hash` is the new base hash to send next time.
- Error codes to map: not_found 404, read_only 403, path_not_allowed 403/422, conflict 409 (details.current_hash; read the file again for current_file), confirmation_required 428 (details.risks/missing/needs_typed_name), invalid 422 (details.errors when validation failed), too_large 413, locked 423, backup_failed 500, forbidden_for_source 403, name_taken 409, and the base `editor_error` (temp write or read failure) 500.
- The PUT route must call `plan` then `apply(source="studio")`; never trust a client-sent rendered file without going through apply (apply re-validates anyway). The Gym route must only call `set_managed_block(source="gym")`.
- `duplicate` cannot return the "same name shadows the original" warning (it returns only the id); the UI should warn itself when new_name equals the source name in another scope, or call `read(new_id)` and show its warnings (validate emits name_shadow there).
- `revert` to a version whose content is invalid (validation error or broken YAML) is refused with InvalidAgent.

## What I could not test
- Symlink case (skipped: no symlink privilege on this Windows machine). A monkeypatch test proves that the path returned by `resolve_agent_path` is the one written.
- A real file locked by another Windows program (simulated with a patched os.replace).
- Real disk-full / fsync failure (simulated by patching os.fsync).
- Changes made by another PROCESS between the hash check and os.replace (a small TOCTOU window remains; the lock only covers threads in this process; the base hash narrows the window but cannot close it without OS file locking).
- POSIX mode-bit preservation (Windows only here).
- Duplicating into "project" when `project_dir/.claude` resolves to `claude_home` (discovery then lists the file as user scope, so the returned id would not match).

## Concerns
- Pre-existing, not mine: frontmatter.py, test_agent_editor_fields.py and test_agent_editor_roundtrip.py contain literal invisible BOM characters in source (I used the `﻿` escape in my files).
- The TOCTOU window against other processes (see above) is inherent to os.replace on Windows; documented, not fixed.

## Fix round 1

Red runs first: test_agent_editor_validate.py 11 failed (new M6 tests); test_agent_editor_apply.py 24 failed (new editor tests). Two new tests passed before the fix and stay as regression guards: `tools:` with no value (YAML null was already treated as absent = inherit-all) and test_temp_file_never_gets_read_only_bit.

Changes
1. Read-only file on disk (editor.py, atomic.py): new `_disk_read_only(path)` checks FILE_ATTRIBUTE_READONLY or a missing write bit (Windows), or `os.access(W_OK)` (POSIX). `_editable_path` raises `ReadOnly("El archivo es de solo lectura en el disco; quita esa marca para poder editarlo.")` before anything is read or written, so plan/apply/revert/set_managed_block refuse it and no version is created. `read()` reports editable False with that reason. The editor never chmods the owner's file. write_atomic no longer copies the mode on Windows; on POSIX it copies the mode but always keeps the owner-write bit. Temp cleanup clears a read-only mark and retries the unlink (up to 3 attempts); one write_atomic call makes exactly one temp file.
2. duplicate(agent_id, scope, new_name, confirmed_risks=None, typed_name=None): the resulting content is parsed and validated (siblings from resources()) and InvalidAgent (details.errors) is raised before creating anything. For project -> user only, risks of the copy are computed against the cautious baseline and enforced with the same `_require_confirmation` used by apply (typed_name must equal the NEW name for extreme risks). Every other combination needs no confirmation. Consequence: a source with no frontmatter (so no description) now cannot be duplicated (InvalidAgent); the old test was changed to test_duplicate_without_frontmatter_is_validated.
3. Empty tools (risk.py, docmodel.py, textdiff.py): `_norm_tools` treats None, [], blank or only-blank entries (and `*`) as inherit-all, so restricted -> empty raises `tools:inherit-all`. validate warns `tools_absent` (same text) for empty/blank lists and returns ERROR `tools_invalid` ("Cada herramienta de la lista debe ser texto (por ejemplo, Read).") for non-string entries. The draft builder (`docmodel.tool_list`) now keeps non-string tool entries as they are instead of coercing them (skills and disallowedTools are still coerced to text). AgentDoc's view shows them as str. Phrases: an empty list reads like an absent one ("Quitaste la lista de herramientas: podrá usar todas").
   IMPORTANT side effect: because an empty list now means inherit-all, the cautious baseline Draft changed from `tools=[]` to `tools=["Read"]`. Under the M6 rules Read grants nothing, so the baseline still flags every granting tool, an absent/empty list (tools:inherit-all), any non-default mode, extra keys and skills with scripts.
4. check_external now uses `_read_limited(path, 512 KB)` (TooLarge above that).

Covering tests
- api/tests/test_agent_editor_validate.py ("M8 fix round 1" section): test_empty_tools_replacing_restricted_list_is_inherit_all (5 cases), test_empty_tools_warns_like_absent, test_empty_to_absent_no_risk, test_absent_tools_unchanged_behaviour, test_non_string_tool_entry_is_error, test_non_string_tool_entry_does_not_crash_risks
- api/tests/test_agent_editor_apply.py ("fix round 1" section): test_read_only_file_on_disk_is_refused (bytes intact, folder listing exactly [broken.md, reviewer.md], no versions), test_read_reports_read_only_file, test_temp_file_made_read_only_is_still_removed (failing os.replace that also makes the temp read-only -> Locked, no temp left), test_temp_file_never_gets_read_only_bit, test_duplicate_project_to_user_needs_confirmation (missing risks, missing typed name, wrong typed name = old name, partial confirmation: each refused with the target absent; then success), test_duplicate_project_to_user_harmless_needs_nothing, test_duplicate_project_to_user_tool_risk, test_duplicate_user_to_project_no_confirmation, test_duplicate_same_scope_no_confirmation, test_duplicate_plugin_no_confirmation, test_duplicate_validates_content (secret, empty description, missing description, non-string tool, unknown permission mode; x user/project; target absent), test_restricted_to_empty_tools_needs_confirmation (`tools: ""`, `tools:`, `tools: []`, `tools: ["  "]`, `tools: ' , '`), test_phrase_for_empty_tools, test_non_string_tool_entry_invalid_on_apply, test_non_string_tool_entry_reported_by_plan_and_read, test_check_external_uses_size_limit

Command: cd api && .venv/Scripts/python -m pytest tests/test_agent_editor_apply.py tests/test_agent_editor_read_plan.py tests/test_agent_editor_validate.py -q
Output: 239 passed, 1 skipped in 5.40s
Full suite: `.venv/Scripts/python -m pytest -q` -> 601 passed, 3 skipped in 16.14s
`.venv/Scripts/python -m ruff check src tests` -> All checks passed!

Notes for callers
- ReadOnly now has two reasons (plugin, file marked read-only on disk); the API should show the message as is.
- A1–A6 duplicate route must accept and pass `confirmed_risks` and `typed_name`; a 428 (ConfirmationRequired) can now come from duplicate (project -> user).
- A read-only file with a stale base hash gives ReadOnly, not Conflict (the read-only check comes first).
- Not tested: POSIX permission paths (os.access branch, mode copy with owner-write) because this machine runs Windows.
