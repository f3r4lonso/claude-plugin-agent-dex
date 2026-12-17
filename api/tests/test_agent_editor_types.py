from __future__ import annotations

import dataclasses

import pytest

from agent_dex import agent_editor as ae
from agent_dex.agent_editor import AgentDoc, EditPlan, Version

EXPECTED = {
    "NotFound": "not_found",
    "ReadOnly": "read_only",
    "Conflict": "conflict",
    "ConfirmationRequired": "confirmation_required",
    "InvalidAgent": "invalid",
    "Locked": "locked",
    "BackupFailed": "backup_failed",
    "TooLarge": "too_large",
    "PathNotAllowed": "path_not_allowed",
    "NameTaken": "name_taken",
    "ForbiddenForSource": "forbidden_for_source",
}
CLASSES = [getattr(ae, n) for n in EXPECTED]


@pytest.mark.parametrize("cls", CLASSES)
def test_exception_contract(cls):
    assert issubclass(cls, ae.EditorError)
    assert cls.code and cls.message
    err = cls()
    assert str(err) == cls.message
    assert "C:\\" not in cls.message and "/home" not in cls.message
    assert err.details == {}


def test_codes_unique_and_expected():
    codes = [c.code for c in CLASSES]
    assert len(set(codes)) == len(codes)
    assert {c.__name__: c.code for c in CLASSES} == EXPECTED


def test_override_and_details():
    err = ae.Conflict("Otro mensaje", details={"current_hash": "abc"})
    assert err.message == "Otro mensaje"
    assert str(err) == "Otro mensaje"
    assert err.details == {"current_hash": "abc"}
    assert ae.Conflict.message != "Otro mensaje"


def test_dataclasses_build():
    doc = AgentDoc(
        id="a", scope="user", editable=True, read_only_reason=None, display_path="~/x.md",
        hash="h", mtime=1.0,
        frontmatter={"name": "n", "description": "d", "model": None, "color": None,
                     "tools": None, "skills": [], "extra_keys": []},
        body="b", sections=[], managed_blocks={}, warnings=[],
    )
    assert doc.frontmatter["tools"] is None
    plan = EditPlan(rendered_file="", hunks=[], changes=[], risks=[], errors=[],
                    needs_confirmation=False)
    assert plan.needs_confirmation is False
    v = Version(id="v1", at=1.0, source="studio", note="", hash="h", parent=None,
                label=None, ref=None, size=3)
    with pytest.raises(dataclasses.FrozenInstanceError):
        v.note = "x"  # type: ignore[misc]
