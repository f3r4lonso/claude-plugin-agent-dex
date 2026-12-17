"""Atomic replacement of an agent file: temp file in the same folder, fsync, os.replace."""

from __future__ import annotations

import contextlib
import os
import secrets
import stat
import time
from pathlib import Path

from agent_dex.agent_editor.errors import EditorError, Locked

REPLACE_RETRY_DELAYS = (0.05, 0.1, 0.2)

WRITE_FAILED_MSG = "No se pudo escribir el archivo; el original no cambió."
LOCKED_MSG = "El archivo está en uso por otro programa; el original no cambió. Inténtalo de nuevo."


def _temp_path(target: Path) -> Path:
    stem = target.name[:-3] if target.name.lower().endswith(".md") else target.name
    return target.with_name(f".{stem}.agentdex-{secrets.token_hex(6)}.tmp")


def _remove(path: Path) -> None:
    """Delete our temp file, clearing a read-only mark if needed; one retry."""
    for _ in range(2):
        try:
            path.unlink(missing_ok=True)
            return
        except PermissionError:
            with contextlib.suppress(OSError):
                os.chmod(path, stat.S_IREAD | stat.S_IWRITE)
        except OSError:
            pass
    with contextlib.suppress(OSError):
        path.unlink(missing_ok=True)


def write_atomic(target: Path, data: bytes) -> None:
    """Replace `target` with `data` or leave it untouched.

    The replace is retried 3 times (Windows reports files open elsewhere as
    PermissionError); after that Locked is raised. Any failure removes the temp file.
    Messages never contain paths.
    """
    tmp = _temp_path(target)
    try:
        try:
            with open(tmp, "xb") as fh:
                fh.write(data)
                fh.flush()
                os.fsync(fh.fileno())
            if os.name != "nt":
                # Keep the owner's permission bits, but never make our temp file read-only
                # (on Windows chmod only toggles the read-only flag, so nothing is copied).
                with contextlib.suppress(OSError):
                    os.chmod(tmp, stat.S_IMODE(os.stat(target).st_mode) | stat.S_IWUSR)
        except OSError as exc:
            raise EditorError(WRITE_FAILED_MSG) from exc
        delays = iter(REPLACE_RETRY_DELAYS)
        while True:
            try:
                os.replace(tmp, target)
                return
            except OSError as exc:
                delay = next(delays, None)
                if delay is None:
                    raise Locked(LOCKED_MSG) from exc
                time.sleep(delay)
    except BaseException:
        _remove(tmp)
        raise
