"""Access to the packaged Studio catalog (tools, models, colors, modes, rules)."""

from __future__ import annotations

import json
from functools import lru_cache
from importlib import resources
from typing import Any


@lru_cache(maxsize=1)
def _load() -> dict[str, Any]:
    text = resources.files("agent_dex").joinpath("data/studio_catalog.json").read_text(encoding="utf-8")
    return json.loads(text)


def load_catalog() -> dict[str, Any]:
    """Return the packaged catalog (cached; treat it as read-only)."""
    return _load()
