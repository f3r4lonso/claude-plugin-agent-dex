"""Per-path locks shared by every AgentEditor instance in the process.

They serialise writers inside this process only; other programs are detected by
the base-hash check (see editor.py).
"""

from __future__ import annotations

import os
import threading
from pathlib import Path

_GUARD = threading.Lock()
_LOCKS: dict[str, threading.Lock] = {}


def path_lock(path: Path) -> threading.Lock:
    """The lock for a resolved file path (case-insensitive where the OS is)."""
    key = os.path.normcase(str(path))
    with _GUARD:
        lock = _LOCKS.get(key)
        if lock is None:
            lock = _LOCKS[key] = threading.Lock()
        return lock
