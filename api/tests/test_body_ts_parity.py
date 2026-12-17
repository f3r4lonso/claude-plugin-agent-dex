"""Guards the TS port of the body splitter: the committed fixture must equal what the server produces now.

If this fails, the server splitter or the curated bodies changed. Regenerate the fixture with
`UPDATE_PARITY_FIXTURE=1 pytest tests/test_body_ts_parity.py`, then run the web tests
(`npm test` in web/) to see whether the TypeScript port still agrees.
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from tests.body_parity_fixture import BODIES, build

FIXTURE = (
    Path(__file__).resolve().parents[2] / "web" / "src" / "views" / "Estudio" / "splitterParity.fixture.json"
)


def _dump(cases: list) -> str:
    # ensure_ascii escapes control characters and exotic whitespace so they survive any editor.
    return json.dumps(cases, ensure_ascii=True, indent=1) + "\n"


def test_fixture_matches_server_output():
    cases = build()
    if os.environ.get("UPDATE_PARITY_FIXTURE") == "1":
        FIXTURE.write_text(_dump(cases), encoding="utf-8", newline="\r\n")
    assert FIXTURE.exists(), f"Missing fixture {FIXTURE}. Run with UPDATE_PARITY_FIXTURE=1 to create it."
    committed = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert committed == cases, (
        "splitterParity.fixture.json is stale: the server splitter output no longer matches it. "
        "Regenerate with UPDATE_PARITY_FIXTURE=1 pytest tests/test_body_ts_parity.py, "
        "then run `npm test` in web/ to check the TypeScript port."
    )


def test_fixture_is_rich_enough():
    assert len(BODIES) >= 200
    assert len(set(BODIES)) == len(BODIES)
