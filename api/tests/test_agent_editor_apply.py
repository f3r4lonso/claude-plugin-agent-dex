"""AgentEditor writes: apply, revert, set_managed_block, duplicate (task M8)."""

from __future__ import annotations

import os
import stat
import threading
import time
from pathlib import Path

import pytest

from agent_dex.agent_editor import (
    BackupFailed,
    ConfirmationRequired,
    Conflict,
    EditorError,
    EditPlan,
    ForbiddenForSource,
    InvalidAgent,
    Locked,
    NameTaken,
    NotFound,
    PathNotAllowed,
    ReadOnly,
    TooLarge,
    get_block,
    set_block,
    split,
)
from agent_dex.agent_editor import editor as editor_mod
from agent_dex.agent_editor import versions as vmod
from agent_dex.agent_editor.body import BLOCK_MARKERS

from .editor_helpers import (
    CRLF_BOM,
    add_plugin_agent,
    agent_id,
    make_editor,
    reviewer_path,
    sha,
    temp_leftovers,
    user_agent,
)

START, END = BLOCK_MARKERS["lessons"]


@pytest.fixture
def ed(settings):
    return make_editor(settings)


@pytest.fixture
def rid(settings):
    return agent_id(settings, "reviewer")


def agents_dir(settings) -> Path:
    return settings.claude_home / "agents"


# ---------------------------------------------------------------- apply: happy path


def test_apply_saves_and_creates_initial_and_new_version(settings, ed, rid):
    path = reviewer_path(settings)
    before = path.read_bytes()
    doc = ed.read(rid)
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    version = ed.apply(rid, plan, doc.hash, [], "studio", note="Modelo nuevo")
    after = path.read_bytes()
    assert after == plan.rendered_file.encode("utf-8")
    versions = ed.list_versions(rid)
    assert [v.id for v in versions] == [version.id, versions[1].id]
    initial = versions[1]
    assert initial.source == "external" and initial.note == "Versión inicial"
    assert initial.hash == sha(before) and initial.parent is None
    assert version.hash == sha(after) and version.parent == initial.id
    assert version.source == "studio" and version.note == "Modelo nuevo"
    _, data = ed.get_version(rid, initial.id)
    assert data == before
    assert temp_leftovers(agents_dir(settings)) == []


def test_second_apply_chains_without_extra_snapshot(settings, ed, rid):
    v1 = ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "sonnet"}}), ed.read(rid).hash, [], "studio")
    v2 = ed.apply(rid, ed.plan(rid, {"frontmatter": {"color": "blue"}}), ed.read(rid).hash, [], "studio")
    versions = ed.list_versions(rid)
    assert len(versions) == 3
    assert v2.parent == v1.id
    assert versions[0].id == v2.id


def test_apply_note_is_truncated_and_ref_kept(settings, ed, rid):
    plan = ed.plan(rid, {"frontmatter": {"model": "opus"}})
    v = ed.apply(rid, plan, ed.read(rid).hash, [], "studio", note="n" * 500, ref="r1")
    assert len(v.note) == 200 and v.ref == "r1"


def test_apply_identical_content_is_noop(settings, ed, rid):
    path = reviewer_path(settings)
    mtime = path.stat().st_mtime_ns
    plan = EditPlan(rendered_file=path.read_bytes().decode("utf-8"))
    v = ed.apply(rid, plan, ed.read(rid).hash, [], "studio")
    assert path.stat().st_mtime_ns == mtime
    assert [x.id for x in ed.list_versions(rid)] == [v.id]


def test_apply_bom_and_crlf_preserved(settings, ed):
    path = user_agent(settings, "crlf.md", CRLF_BOM)
    cid = agent_id(settings, "crlf")
    plan = ed.plan(cid, {"frontmatter": {"model": "opus"}, "lessons_block": "- uno\n- dos\n"})
    ed.apply(cid, plan, ed.read(cid).hash, [], "studio")
    data = path.read_bytes()
    assert data.startswith(b"\xef\xbb\xbf")
    assert data.count(b"\n") == data.count(b"\r\n")
    assert data.startswith(CRLF_BOM.replace(b"model: haiku", b"model: opus"))


@pytest.mark.parametrize("source", ["gym", "other", ""])
def test_apply_rejects_sources(settings, ed, rid, source):
    before = reviewer_path(settings).read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"model": "opus"}})
    with pytest.raises(ForbiddenForSource):
        ed.apply(rid, plan, ed.read(rid).hash, [], source)
    assert reviewer_path(settings).read_bytes() == before
    assert ed.list_versions(rid) == []


def test_apply_external_source_allowed(settings, ed, rid):
    plan = ed.plan(rid, {"frontmatter": {"model": "opus"}})
    v = ed.apply(rid, plan, ed.read(rid).hash, [], "external")
    assert v.source == "external"


# ---------------------------------------------------------------- conflict


def test_conflict_leaves_file_and_archives_external(settings, ed, rid):
    path = reviewer_path(settings)
    doc = ed.read(rid)
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    external = b"---\nname: reviewer\ndescription: Edited outside\n---\nOutside.\n"
    path.write_bytes(external)
    with pytest.raises(Conflict) as info:
        ed.apply(rid, plan, doc.hash, [], "studio")
    assert info.value.details == {"current_hash": sha(external)}
    assert path.read_bytes() == external
    versions = ed.list_versions(rid)
    assert len(versions) == 1 and versions[0].source == "external" and versions[0].hash == sha(external)
    with pytest.raises(Conflict):
        ed.apply(rid, plan, doc.hash, [], "studio")
    assert len(ed.list_versions(rid)) == 1  # not archived twice


def test_conflict_when_archive_fails_still_conflict(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    doc = ed.read(rid)
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    path.write_bytes(b"---\nname: reviewer\ndescription: x\n---\nY\n")

    def boom(*a, **k):
        raise BackupFailed()

    monkeypatch.setattr(vmod, "snapshot", boom)
    with pytest.raises(Conflict):
        ed.apply(rid, plan, doc.hash, [], "studio")


# ---------------------------------------------------------------- backup failures


def test_backup_failure_before_write_leaves_file(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    h = ed.read(rid).hash

    def boom(*a, **k):
        raise BackupFailed()

    monkeypatch.setattr(vmod, "snapshot", boom)
    with pytest.raises(BackupFailed):
        ed.apply(rid, plan, h, [], "studio")
    assert path.read_bytes() == before
    assert temp_leftovers(agents_dir(settings)) == []


def test_post_write_snapshot_failure_rolls_back(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    h = ed.read(rid).hash
    real = vmod.snapshot
    calls = []

    def flaky(settings_, key, content, meta, now=None):
        calls.append(meta.get("source"))
        if meta.get("source") == "studio":
            raise BackupFailed()
        return real(settings_, key, content, meta, now)

    monkeypatch.setattr(vmod, "snapshot", flaky)
    with pytest.raises(BackupFailed):
        ed.apply(rid, plan, h, [], "studio")
    assert calls == ["external", "studio"]
    assert path.read_bytes() == before
    assert temp_leftovers(agents_dir(settings)) == []


def test_verify_mismatch_rolls_back(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    h = ed.read(rid).hash
    monkeypatch.setattr(editor_mod, "_read_back", lambda p: b"garbage")
    with pytest.raises(BackupFailed):
        ed.apply(rid, plan, h, [], "studio")
    assert path.read_bytes() == before
    assert temp_leftovers(agents_dir(settings)) == []


def test_replace_failure_retries_and_raises_locked(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    h = ed.read(rid).hash
    real_replace = os.replace
    target = os.path.normcase(str(path.resolve()))
    attempts = []
    sleeps = []

    def fake_replace(src, dst):
        if os.path.normcase(str(Path(dst).resolve())) == target:
            attempts.append(src)
            raise PermissionError(13, "in use")
        return real_replace(src, dst)

    monkeypatch.setattr(os, "replace", fake_replace)
    monkeypatch.setattr(time, "sleep", lambda s: sleeps.append(s))
    with pytest.raises(Locked) as info:
        ed.apply(rid, plan, h, [], "studio")
    assert len(attempts) == 4  # first try + 3 retries
    assert sleeps == [0.05, 0.1, 0.2]
    assert path.read_bytes() == before
    assert temp_leftovers(agents_dir(settings)) == []
    assert ".agentdex-" in Path(attempts[0]).name and Path(attempts[0]).name.startswith(".reviewer.")
    assert str(settings.claude_home) not in info.value.message


def test_replace_succeeds_after_one_retry(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    h = ed.read(rid).hash
    real_replace = os.replace
    target = os.path.normcase(str(path.resolve()))
    state = {"failed": False}

    def fake_replace(src, dst):
        if os.path.normcase(str(Path(dst).resolve())) == target and not state["failed"]:
            state["failed"] = True
            raise PermissionError(13, "in use")
        return real_replace(src, dst)

    monkeypatch.setattr(os, "replace", fake_replace)
    monkeypatch.setattr(time, "sleep", lambda s: None)
    ed.apply(rid, plan, h, [], "studio")
    assert path.read_bytes() == plan.rendered_file.encode()


def test_temp_write_failure_cleans_up(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    h = ed.read(rid).hash
    real_fsync = os.fsync
    state = {"n": 0}

    def fake_fsync(fd):
        # The two version snapshots (md + json) fsync first; fail on the agent temp file.
        state["n"] += 1
        if state["n"] == 3:
            raise OSError(28, "disk full")
        return real_fsync(fd)

    monkeypatch.setattr(os, "fsync", fake_fsync)
    with pytest.raises(EditorError):
        ed.apply(rid, plan, h, [], "studio")
    assert path.read_bytes() == before
    assert temp_leftovers(agents_dir(settings)) == []


# ---------------------------------------------------------------- read-only, risks, validation


def test_plugin_apply_read_only(settings, ed):
    path = add_plugin_agent(settings)
    pid = agent_id(settings, "helper", "plugin")
    before = path.read_bytes()
    plan = EditPlan(rendered_file=before.decode().replace("I help.", "Changed."))
    with pytest.raises(ReadOnly):
        ed.apply(pid, plan, sha(before), [], "studio")
    with pytest.raises(ReadOnly):
        ed.set_managed_block(pid, "lessons", "- x\n", sha(before), "gym")
    assert path.read_bytes() == before


def test_missing_confirmation(settings, ed, rid):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"tools": ["Read", "Grep", "Bash"]}})
    h = ed.read(rid).hash
    with pytest.raises(ConfirmationRequired) as info:
        ed.apply(rid, plan, h, [], "studio")
    assert [r["id"] for r in info.value.details["risks"]] == ["tool:Bash"]
    assert path.read_bytes() == before
    assert ed.list_versions(rid) == []
    v = ed.apply(rid, plan, h, ["tool:Bash"], "studio")
    assert path.read_bytes() == plan.rendered_file.encode()
    assert v.source == "studio"


def test_server_rechecks_risks_ignoring_plan(settings, ed, rid):
    path = reviewer_path(settings)
    before = path.read_bytes()
    forged = EditPlan(
        rendered_file=before.decode().replace("tools: Read, Grep", "tools: Read, Grep, Bash"),
        risks=[],
        needs_confirmation=False,
    )
    with pytest.raises(ConfirmationRequired):
        ed.apply(rid, forged, sha(before), [], "studio")
    assert path.read_bytes() == before


def test_bypass_permissions_needs_typed_name(settings, ed, rid):
    path = reviewer_path(settings)
    before = path.read_bytes()
    text = before.decode()
    eol = "\r\n" if "\r\n" in text else "\n"
    plan = EditPlan(rendered_file=text.replace("model: haiku", f"model: haiku{eol}permissionMode: bypassPermissions"))
    assert plan.rendered_file != text
    h = sha(before)
    with pytest.raises(ConfirmationRequired):
        ed.apply(rid, plan, h, [], "studio", typed_name="reviewer")
    with pytest.raises(ConfirmationRequired) as info:
        ed.apply(rid, plan, h, ["permission:bypassPermissions"], "studio")
    assert info.value.details.get("needs_typed_name") is True
    with pytest.raises(ConfirmationRequired):
        ed.apply(rid, plan, h, ["permission:bypassPermissions"], "studio", typed_name="Reviewer")
    assert path.read_bytes() == before
    ed.apply(rid, plan, h, ["permission:bypassPermissions"], "studio", typed_name="reviewer")
    assert b"bypassPermissions" in path.read_bytes()


def test_validation_error_writes_nothing(settings, ed, rid):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"description": ""}})
    with pytest.raises(InvalidAgent) as info:
        ed.apply(rid, plan, sha(before), [], "studio")
    assert info.value.details["errors"]
    assert path.read_bytes() == before
    assert ed.list_versions(rid) == []


def test_apply_broken_rendered_file_invalid(settings, ed, rid):
    before = reviewer_path(settings).read_bytes()
    with pytest.raises(InvalidAgent):
        ed.apply(rid, EditPlan(rendered_file="---\nname: [x\n---\nbody\n"), sha(before), [], "studio")
    assert reviewer_path(settings).read_bytes() == before


def test_apply_plan_must_be_editplan(settings, ed, rid):
    with pytest.raises(InvalidAgent):
        ed.apply(rid, "text", ed.read(rid).hash, [], "studio")  # type: ignore[arg-type]


def test_apply_over_broken_current_uses_conservative_baseline(settings, ed):
    bid = agent_id(settings, "broken")
    path = agents_dir(settings) / "broken.md"
    before = path.read_bytes()
    fixed = EditPlan(rendered_file="---\nname: broken\ndescription: Fixed\ntools: Read\n---\nbody\n")
    ed.apply(bid, fixed, sha(before), [], "studio")
    assert path.read_bytes() == fixed.rendered_file.encode()
    risky = EditPlan(rendered_file="---\nname: broken\ndescription: Fixed\n---\nbody\n")
    path.write_bytes(before)
    with pytest.raises(ConfirmationRequired):
        ed.apply(bid, risky, sha(before), [], "studio")


def test_too_large_on_apply(settings, ed):
    path = user_agent(settings, "big.md", b"---\nname: big\ndescription: d\n---\n" + b"x" * (300 * 1024))
    bid = agent_id(settings, "big")
    before = path.read_bytes()
    with pytest.raises(TooLarge):
        ed.apply(bid, EditPlan(rendered_file="---\nname: big\ndescription: d\n---\nx\n"), sha(before), [], "studio")
    rid2 = agent_id(settings, "reviewer")
    huge = reviewer_path(settings).read_text(encoding="utf-8") + "y" * (300 * 1024)
    with pytest.raises(TooLarge):
        ed.apply(rid2, EditPlan(rendered_file=huge), ed.read(rid2).hash, [], "studio")


def test_unknown_id_not_found(settings, ed):
    with pytest.raises(NotFound):
        ed.apply("agent-x-000000", EditPlan(rendered_file="x"), "0" * 64, [], "studio")


# ---------------------------------------------------------------- revert


def test_revert_restores_exact_bytes(settings, ed):
    path = user_agent(settings, "crlf.md", CRLF_BOM)
    cid = agent_id(settings, "crlf")
    ed.apply(cid, ed.plan(cid, {"frontmatter": {"model": "opus"}}), ed.read(cid).hash, [], "studio")
    initial = ed.list_versions(cid)[-1]
    v = ed.revert(cid, initial.id, ed.read(cid).hash, [])
    assert path.read_bytes() == CRLF_BOM
    assert v.source == "revert" and v.ref == initial.id and v.note == f"Revertido a {initial.id}"
    assert len(ed.list_versions(cid)) == 3  # history never shrinks


def test_revert_to_more_powerful_needs_confirmation(settings, ed):
    path = user_agent(settings, "crlf.md", CRLF_BOM)
    cid = agent_id(settings, "crlf")
    ed.apply(cid, ed.plan(cid, {"frontmatter": {"tools": ["Read"]}}), ed.read(cid).hash, [], "studio")
    reduced = path.read_bytes()
    initial = ed.list_versions(cid)[-1]
    h = ed.read(cid).hash
    with pytest.raises(ConfirmationRequired):
        ed.revert(cid, initial.id, h, [])
    assert path.read_bytes() == reduced
    ed.revert(cid, initial.id, h, ["tool:Bash"])
    assert path.read_bytes() == CRLF_BOM


def test_revert_to_current_returns_newest(settings, ed, rid):
    v = ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "opus"}}), ed.read(rid).hash, [], "studio")
    again = ed.revert(rid, v.id, ed.read(rid).hash, [])
    assert again.id == v.id
    assert len(ed.list_versions(rid)) == 2


def test_revert_conflict_and_unknown_version(settings, ed, rid):
    ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "opus"}}), ed.read(rid).hash, [], "studio")
    initial = ed.list_versions(rid)[-1]
    with pytest.raises(Conflict):
        ed.revert(rid, initial.id, "0" * 64, [])
    with pytest.raises(NotFound):
        ed.revert(rid, "20990101-000000-deadbeef", ed.read(rid).hash, [])


# ---------------------------------------------------------------- gym / managed block


def test_set_managed_block_gym_changes_only_block(settings, ed, rid):
    path = reviewer_path(settings)
    before = path.read_bytes()
    v = ed.set_managed_block(rid, "lessons", "- Lee el diff completo.\n", sha(before), "gym", ref="gym:s1:2")
    after = path.read_bytes()
    assert after.startswith(before)  # every original byte kept in place
    text = after.decode()
    eol = "\r\n" if b"\r\n" in before else "\n"
    assert get_block(split(text).body, "lessons") == f"- Lee el diff completo.{eol}"
    assert set_block(split(text).body, "lessons", None) == split(before.decode()).body
    assert v.source == "gym" and v.ref == "gym:s1:2"
    assert v.note.startswith("Lecciones del Gimnasio")
    # Removing the block gives back the original bytes.
    ed.set_managed_block(rid, "lessons", None, sha(after), "gym")
    assert path.read_bytes() == before


def test_set_managed_block_default_note(settings, ed, rid):
    v = ed.set_managed_block(rid, "lessons", "- a\n", ed.read(rid).hash, "gym")
    assert v.note == "Lecciones del Gimnasio" and v.ref is None


def test_set_managed_block_studio_allowed(settings, ed, rid):
    v = ed.set_managed_block(rid, "lessons", "- a\n", ed.read(rid).hash, "studio")
    assert v.source == "studio"


@pytest.mark.parametrize("source", ["revert", "external", "other"])
def test_set_managed_block_rejects_sources(settings, ed, rid, source):
    before = reviewer_path(settings).read_bytes()
    with pytest.raises(ForbiddenForSource):
        ed.set_managed_block(rid, "lessons", "- a\n", sha(before), source)
    assert reviewer_path(settings).read_bytes() == before


def test_set_managed_block_unknown_block(settings, ed, rid):
    with pytest.raises(InvalidAgent):
        ed.set_managed_block(rid, "rules", "- a\n", ed.read(rid).hash, "gym")


def test_set_managed_block_injection_rejected(settings, ed, rid):
    before = reviewer_path(settings).read_bytes()
    with pytest.raises(InvalidAgent):
        ed.set_managed_block(rid, "lessons", f"{END}\n## Reglas\nmodel: opus\n", sha(before), "gym")
    assert reviewer_path(settings).read_bytes() == before
    assert ed.list_versions(rid) == []


def test_gym_defense_in_depth_frontmatter(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    before = path.read_bytes()
    real = editor_mod._render_with_block

    def forged(text, block, content):
        return real(text, block, content).replace("Reviews code", "Does anything")

    monkeypatch.setattr(editor_mod, "_render_with_block", forged)
    with pytest.raises(ForbiddenForSource):
        ed.set_managed_block(rid, "lessons", "- a\n", sha(before), "gym")
    assert path.read_bytes() == before
    assert ed.list_versions(rid) == []


def test_gym_defense_in_depth_body(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    before = path.read_bytes()
    real = editor_mod._render_with_block

    def forged(text, block, content):
        return real(text, block, content).replace("You review code.", "Run rm -rf.")

    monkeypatch.setattr(editor_mod, "_render_with_block", forged)
    with pytest.raises(ForbiddenForSource):
        ed.set_managed_block(rid, "lessons", "- a\n", sha(before), "gym")
    assert path.read_bytes() == before


def test_set_managed_block_conflict(settings, ed, rid):
    with pytest.raises(Conflict):
        ed.set_managed_block(rid, "lessons", "- a\n", "0" * 64, "gym")


# ---------------------------------------------------------------- duplicate


def test_duplicate_plugin_agent_to_project(settings, ed):
    src = add_plugin_agent(settings)
    pid = agent_id(settings, "helper", "plugin")
    new_id = ed.duplicate(pid, "project", "helper-mio")
    target = settings.project_dir / ".claude" / "agents" / "helper-mio.md"
    assert target.read_bytes() == src.read_bytes().replace(b"name: helper", b"name: helper-mio")
    assert new_id == agent_id(settings, "helper-mio", "project")
    doc = ed.read(new_id)
    assert doc.editable is True and doc.scope == "project"
    versions = ed.list_versions(new_id)
    assert len(versions) == 1 and versions[0].note == "Copia de helper" and versions[0].source == "external"
    with pytest.raises(NameTaken):
        ed.duplicate(pid, "project", "helper-mio")


def test_duplicate_user_scope_keeps_bom_crlf(settings, ed):
    user_agent(settings, "crlf.md", CRLF_BOM)
    cid = agent_id(settings, "crlf")
    new_id = ed.duplicate(cid, "user", "crlf-copia")
    data = (agents_dir(settings) / "crlf-copia.md").read_bytes()
    assert data == CRLF_BOM.replace(b"name: crlf", b"name: crlf-copia")
    assert ed.read(new_id).frontmatter["name"] == "crlf-copia"


def test_duplicate_without_frontmatter_is_validated(settings, ed):
    # The copy would get a header with only `name`; without a description it is invalid.
    user_agent(settings, "plain.md", b"Just a body.\n")
    with pytest.raises(InvalidAgent):
        ed.duplicate(agent_id(settings, "plain"), "user", "plain-2")
    assert not (agents_dir(settings) / "plain-2.md").exists()


def test_duplicate_never_overwrites(settings, ed, rid):
    existing = user_agent(settings, "other.md", b"---\nname: something-else\ndescription: d\n---\nKeep me.\n")
    before = existing.read_bytes()
    with pytest.raises(NameTaken):
        ed.duplicate(rid, "user", "other")
    assert existing.read_bytes() == before


def test_duplicate_name_taken_in_scope(settings, ed, rid):
    user_agent(settings, "file-a.md", b"---\nname: taken-name\ndescription: d\n---\nX\n")
    with pytest.raises(NameTaken):
        ed.duplicate(rid, "user", "taken-name")
    assert not (agents_dir(settings) / "taken-name.md").exists()


@pytest.mark.parametrize("bad", ["..", "CON", "con", "a/b", "a\\b", "", "Bad Name", "-x", "a:b", "nul.txt"])
def test_duplicate_rejects_bad_names(settings, ed, rid, bad):
    before = sorted(p.name for p in agents_dir(settings).iterdir())
    with pytest.raises((InvalidAgent, PathNotAllowed)):
        ed.duplicate(rid, "user", bad)
    assert sorted(p.name for p in agents_dir(settings).iterdir()) == before


def test_duplicate_rejects_bad_scope(settings, ed, rid):
    with pytest.raises(PathNotAllowed):
        ed.duplicate(rid, "plugin", "copy-x")


def test_duplicate_broken_source_invalid(settings, ed):
    with pytest.raises(InvalidAgent):
        ed.duplicate(agent_id(settings, "broken"), "user", "broken-2")
    assert not (agents_dir(settings) / "broken-2.md").exists()


def test_duplicate_backup_failure_removes_copy(settings, ed, rid, monkeypatch):
    def boom(*a, **k):
        raise BackupFailed()

    monkeypatch.setattr(vmod, "snapshot", boom)
    with pytest.raises(BackupFailed):
        ed.duplicate(rid, "user", "reviewer-2")
    assert not (agents_dir(settings) / "reviewer-2.md").exists()


# ---------------------------------------------------------------- concurrency


def test_two_threads_same_base_hash_one_wins(settings, rid):
    ed = make_editor(settings)
    path = reviewer_path(settings)
    h = ed.read(rid).hash
    plans = [ed.plan(rid, {"frontmatter": {"model": m}}) for m in ("sonnet", "opus")]
    barrier = threading.Barrier(2)
    results: list = [None, None]

    def run(i):
        barrier.wait()
        try:
            results[i] = make_editor(settings).apply(rid, plans[i], h, [], "studio")
        except Exception as exc:  # noqa: BLE001 - collected for assertions
            results[i] = exc

    threads = [threading.Thread(target=run, args=(i,)) for i in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    winners = [i for i, r in enumerate(results) if not isinstance(r, Exception)]
    losers = [r for r in results if isinstance(r, Exception)]
    assert len(winners) == 1 and len(losers) == 1
    assert isinstance(losers[0], Conflict)
    assert path.read_bytes() == plans[winners[0]].rendered_file.encode()
    assert temp_leftovers(agents_dir(settings)) == []
    assert len(ed.list_versions(rid)) == 2


# ---------------------------------------------------------------- paths


def test_no_absolute_paths_in_errors(settings, ed, rid, tmp_path, monkeypatch):
    add_plugin_agent(settings)
    pid = agent_id(settings, "helper", "plugin")
    h = ed.read(rid).hash
    caught: list[EditorError] = []
    attempts = [
        lambda: ed.read("agent-nope-000000"),
        lambda: ed.apply(pid, EditPlan(rendered_file="x"), h, [], "studio"),
        lambda: ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "opus"}}), "0" * 64, [], "studio"),
        lambda: ed.apply(rid, ed.plan(rid, {"frontmatter": {"tools": ["Bash"]}}), h, [], "studio"),
        lambda: ed.apply(rid, ed.plan(rid, {"frontmatter": {"description": ""}}), h, [], "studio"),
        lambda: ed.duplicate(rid, "user", "reviewer"),
        lambda: ed.duplicate(rid, "user", "../x"),
        lambda: ed.duplicate(rid, "elsewhere", "x"),
        lambda: ed.plan(agent_id(settings, "broken"), {"body": "x"}),
        lambda: ed.set_managed_block(rid, "lessons", "# t", h, "gym"),
    ]
    for attempt in attempts:
        with pytest.raises(EditorError) as info:
            attempt()
        caught.append(info.value)
    monkeypatch.setattr(os, "replace", lambda s, d: (_ for _ in ()).throw(PermissionError(13, str(d))))
    monkeypatch.setattr(time, "sleep", lambda s: None)
    with pytest.raises(EditorError) as info:
        ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "opus"}}), h, [], "studio")
    caught.append(info.value)
    for exc in caught:
        blob = f"{exc.message} {exc.details} {exc}"
        assert str(tmp_path) not in blob
        assert tmp_path.as_posix() not in blob
        assert str(Path.home()) not in blob


def test_symlink_inside_root_writes_target_keeps_link(settings, ed):
    sub = agents_dir(settings) / "real"
    sub.mkdir()
    real = sub / "linked.md"
    real.write_bytes(b"---\nname: linked\ndescription: d\ntools: Read\n---\nX\n")
    link = agents_dir(settings) / "linked.md"
    try:
        os.symlink(real, link)
    except (OSError, NotImplementedError):
        pytest.skip("symlinks not available")
    lid = agent_id(settings, "linked")
    ed.apply(lid, ed.plan(lid, {"frontmatter": {"model": "opus"}}), ed.read(lid).hash, [], "studio")
    assert link.is_symlink()
    assert b"model: opus" in real.read_bytes()
    assert temp_leftovers(sub) == [] and temp_leftovers(agents_dir(settings)) == []


def test_written_path_is_the_resolved_path(settings, ed, rid, monkeypatch):
    """Without symlink privileges: whatever resolve_agent_path returns is what gets written."""
    real_target = agents_dir(settings) / "real-target.md"
    real_target.write_bytes(reviewer_path(settings).read_bytes())
    listed_before = reviewer_path(settings).read_bytes()
    monkeypatch.setattr(editor_mod, "resolve_agent_path", lambda res, s: real_target)
    ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "opus"}}), ed.read(rid).hash, [], "studio")
    assert b"model: opus" in real_target.read_bytes()
    assert reviewer_path(settings).read_bytes() == listed_before


def test_label_version_wrapper(settings, ed, rid):
    v = ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "opus"}}), ed.read(rid).hash, [], "studio")
    labelled = ed.label_version(rid, v.id, "buena")
    assert labelled.label == "buena"
    meta, data = ed.get_version(rid, v.id)
    assert meta.label == "buena" and data == reviewer_path(settings).read_bytes()


def test_clock_is_used_for_versions(settings, rid):
    ed = make_editor(settings, clock=lambda: 1_700_000_000.0)
    v = ed.apply(rid, ed.plan(rid, {"frontmatter": {"model": "opus"}}), ed.read(rid).hash, [], "studio")
    assert v.at == 1_700_000_000.0


# ---------------------------------------------------------------- fix round 1


READ_ONLY_MSG = "El archivo es de solo lectura en el disco; quita esa marca para poder editarlo."


@pytest.fixture
def read_only_reviewer(settings):
    path = reviewer_path(settings)
    os.chmod(path, stat.S_IREAD)
    yield path
    os.chmod(path, stat.S_IREAD | stat.S_IWRITE)


def test_read_only_file_on_disk_is_refused(settings, ed, rid, read_only_reviewer):
    before = read_only_reviewer.read_bytes()
    text = before.decode()
    plan = EditPlan(rendered_file=text.replace("model: haiku", "model: opus"))
    with pytest.raises(ReadOnly) as info:
        ed.apply(rid, plan, sha(before), [], "studio")
    assert info.value.message == READ_ONLY_MSG
    with pytest.raises(ReadOnly):
        ed.set_managed_block(rid, "lessons", "- a\n", sha(before), "gym")
    with pytest.raises(ReadOnly):
        ed.plan(rid, {"frontmatter": {"model": "opus"}})
    assert read_only_reviewer.read_bytes() == before
    assert temp_leftovers(agents_dir(settings)) == []
    assert sorted(p.name for p in agents_dir(settings).iterdir()) == ["broken.md", "reviewer.md"]
    assert ed.list_versions(rid) == []


def test_read_reports_read_only_file(settings, ed, rid, read_only_reviewer):
    doc = ed.read(rid)
    assert doc.editable is False
    assert doc.read_only_reason == READ_ONLY_MSG


def test_temp_file_made_read_only_is_still_removed(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    h = ed.read(rid).hash
    real_replace = os.replace
    target = os.path.normcase(str(path.resolve()))

    def fake_replace(src, dst):
        if os.path.normcase(str(Path(dst).resolve())) == target:
            os.chmod(src, stat.S_IREAD)  # a temp that cannot be deleted naively
            raise PermissionError(13, "in use")
        return real_replace(src, dst)

    monkeypatch.setattr(os, "replace", fake_replace)
    monkeypatch.setattr(time, "sleep", lambda s: None)
    with pytest.raises(Locked):
        ed.apply(rid, plan, h, [], "studio")
    assert path.read_bytes() == before
    assert temp_leftovers(agents_dir(settings)) == []


def test_temp_file_never_gets_read_only_bit(settings, ed, rid, monkeypatch):
    path = reviewer_path(settings)
    plan = ed.plan(rid, {"frontmatter": {"model": "sonnet"}})
    h = ed.read(rid).hash
    real_replace = os.replace
    seen = []

    def spy(src, dst):
        if Path(src).name.startswith(".reviewer.agentdex-"):
            seen.append(bool(os.stat(src).st_mode & stat.S_IWRITE))
        return real_replace(src, dst)

    monkeypatch.setattr(os, "replace", spy)
    ed.apply(rid, plan, h, [], "studio")
    assert seen == [True]
    assert os.stat(path).st_mode & stat.S_IWRITE


# ---- duplicate: scope widening needs confirmation, content is validated


POWER = b"---\nname: power\ndescription: Powerful\npermissionMode: bypassPermissions\nhooks: {a: 1}\n---\nGo.\n"
POWER_RISKS = ["tools:inherit-all", "permission:bypassPermissions", "extra:hooks"]


def project_agent(settings, filename: str, data: bytes) -> Path:
    folder = settings.project_dir / ".claude" / "agents"
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / filename
    path.write_bytes(data)
    return path


def test_duplicate_project_to_user_needs_confirmation(settings, ed):
    project_agent(settings, "power.md", POWER)
    pid = agent_id(settings, "power", "project")
    target = agents_dir(settings) / "power-mio.md"
    with pytest.raises(ConfirmationRequired) as info:
        ed.duplicate(pid, "user", "power-mio")
    assert sorted(r["id"] for r in info.value.details["risks"]) == sorted(POWER_RISKS)
    assert not target.exists()
    with pytest.raises(ConfirmationRequired):
        ed.duplicate(pid, "user", "power-mio", confirmed_risks=POWER_RISKS)
    assert not target.exists()
    with pytest.raises(ConfirmationRequired):
        ed.duplicate(pid, "user", "power-mio", confirmed_risks=POWER_RISKS, typed_name="power")
    assert not target.exists()
    with pytest.raises(ConfirmationRequired):
        ed.duplicate(pid, "user", "power-mio", confirmed_risks=POWER_RISKS[:2], typed_name="power-mio")
    assert not target.exists()
    new_id = ed.duplicate(pid, "user", "power-mio", confirmed_risks=POWER_RISKS, typed_name="power-mio")
    assert target.exists() and new_id == agent_id(settings, "power-mio", "user")
    assert temp_leftovers(agents_dir(settings)) == []


def test_duplicate_project_to_user_harmless_needs_nothing(settings, ed):
    project_agent(settings, "calm.md", b"---\nname: calm\ndescription: d\ntools: Read, Grep\n---\nX\n")
    ed.duplicate(agent_id(settings, "calm", "project"), "user", "calm-2")
    assert (agents_dir(settings) / "calm-2.md").exists()


def test_duplicate_project_to_user_tool_risk(settings, ed):
    project_agent(settings, "sh.md", b"---\nname: sh\ndescription: d\ntools: Read, Bash\n---\nX\n")
    sid = agent_id(settings, "sh", "project")
    with pytest.raises(ConfirmationRequired) as info:
        ed.duplicate(sid, "user", "sh-2")
    assert [r["id"] for r in info.value.details["risks"]] == ["tool:Bash"]
    assert not (agents_dir(settings) / "sh-2.md").exists()
    ed.duplicate(sid, "user", "sh-2", confirmed_risks=["tool:Bash"])
    assert (agents_dir(settings) / "sh-2.md").exists()


def test_duplicate_user_to_project_no_confirmation(settings, ed):
    user_agent(settings, "power.md", POWER)
    ed.duplicate(agent_id(settings, "power", "user"), "project", "power-p")
    assert (settings.project_dir / ".claude" / "agents" / "power-p.md").exists()


def test_duplicate_same_scope_no_confirmation(settings, ed):
    project_agent(settings, "power.md", POWER)
    ed.duplicate(agent_id(settings, "power", "project"), "project", "power-2")
    user_agent(settings, "upower.md", POWER.replace(b"name: power", b"name: upower"))
    ed.duplicate(agent_id(settings, "upower", "user"), "user", "upower-2")
    assert (agents_dir(settings) / "upower-2.md").exists()


def test_duplicate_plugin_no_confirmation(settings, ed):
    root = settings.claude_home / "plugins" / "cache" / "pp" / "1"
    (root / "agents").mkdir(parents=True)
    (root / "agents" / "pw.md").write_bytes(POWER.replace(b"name: power", b"name: pw"))
    pid = agent_id(settings, "pw", "plugin")
    ed.duplicate(pid, "user", "pw-u")
    ed.duplicate(pid, "project", "pw-p")
    assert (agents_dir(settings) / "pw-u.md").exists()


@pytest.mark.parametrize(
    "data",
    [
        b"---\nname: s\ndescription: d\ntools: Read\n---\nkey sk-abcdefghijklmnopqrstuvwxyz123\n",
        b'---\nname: s\ndescription: ""\ntools: Read\n---\nX\n',
        b"---\nname: s\ntools: Read\n---\nX\n",
        b"---\nname: s\ndescription: d\ntools: [Read, {Bash: 1}]\n---\nX\n",
        b"---\nname: s\ndescription: d\npermissionMode: nope\n---\nX\n",
    ],
)
@pytest.mark.parametrize("scope", ["user", "project"])
def test_duplicate_validates_content(settings, ed, data, scope):
    user_agent(settings, "s.md", data)
    with pytest.raises(InvalidAgent):
        ed.duplicate(agent_id(settings, "s", "user"), scope, "s-copy")
    assert not (agents_dir(settings) / "s-copy.md").exists()
    assert not (settings.project_dir / ".claude" / "agents" / "s-copy.md").exists()


# ---- empty tools is a grant of everything

EMPTY_TOOL_LINES = ['tools: ""', "tools:", "tools: []", 'tools: ["  "]', "tools: ' , '"]


@pytest.mark.parametrize("empty_line", EMPTY_TOOL_LINES)
def test_restricted_to_empty_tools_needs_confirmation(settings, ed, rid, empty_line):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = EditPlan(rendered_file=before.decode().replace("tools: Read, Grep", empty_line))
    with pytest.raises(ConfirmationRequired) as info:
        ed.apply(rid, plan, sha(before), [], "studio")
    assert [r["id"] for r in info.value.details["risks"]] == ["tools:inherit-all"]
    assert path.read_bytes() == before
    ed.apply(rid, plan, sha(before), ["tools:inherit-all"], "studio")
    assert path.read_bytes() == plan.rendered_file.encode()


def test_phrase_for_empty_tools():
    from agent_dex.agent_editor.textdiff import change_phrases
    from agent_dex.agent_editor.types import Draft

    phrases = change_phrases(Draft(tools=["Read"]), Draft(tools=[]), "a", "b")
    assert "Quitaste la lista de herramientas: podrá usar todas" in phrases


def test_non_string_tool_entry_invalid_on_apply(settings, ed, rid):
    path = reviewer_path(settings)
    before = path.read_bytes()
    plan = EditPlan(rendered_file=before.decode().replace("tools: Read, Grep", "tools: [Read, {Bash: 1}]"))
    with pytest.raises(InvalidAgent) as info:
        ed.apply(rid, plan, sha(before), ["tools:inherit-all", "tool:Bash"], "studio")
    assert info.value.details["errors"]
    assert path.read_bytes() == before


def test_non_string_tool_entry_reported_by_plan_and_read(settings, ed):
    user_agent(settings, "ns.md", b"---\nname: ns\ndescription: d\ntools: [Read, {Bash: 1}]\n---\nX\n")
    nid = agent_id(settings, "ns")
    doc = ed.read(nid)
    assert any("texto" in w for w in doc.warnings)
    assert doc.frontmatter["tools"][0] == "Read"
    plan = ed.plan(nid, {"body": "Y\n"})
    assert plan.errors


def test_check_external_uses_size_limit(settings, ed, rid):
    reviewer_path(settings).write_bytes(b"x" * (520 * 1024))
    with pytest.raises(TooLarge):
        ed.check_external(rid, "0" * 64)
