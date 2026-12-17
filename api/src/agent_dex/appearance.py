"""Per-agent appearance choice (which creature archetype an agent uses).

Stored outside the agent file: `<data_dir>/appearance/<agent_key>/appearance.json` with
`{"archetype": ..., "updated": <epoch seconds>}`. The key is the same sanitised key as the
version history (`versions.agent_key`). Nothing here ever touches an agent file. A missing,
corrupt, oversized or unknown-valued file simply means "no override" and never raises.
"""

from __future__ import annotations

import json
import logging
import os
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from agent_dex.agent_editor import errors as ed
from agent_dex.agent_editor.versions import _valid_key, agent_key
from agent_dex.config import Settings
from agent_dex.discovery import ARCHETYPES, Resource, archetype_for

__all__ = [
    "ARCHETYPES",
    "AppearanceFailed",
    "clear_appearance",
    "effective_archetype",
    "overrides_for",
    "read_appearance",
    "write_appearance",
]

log = logging.getLogger("agent_dex.appearance")

FILE_NAME = "appearance.json"
MAX_BYTES = 4 * 1024
REPLACE_ATTEMPTS = 3
REPLACE_DELAY = 0.05
READ_DELAYS = (0.01, 0.02, 0.04)  # retries of a read that hits a writer's os.replace
MAX_READS = 2000  # json files read per listing refresh


class AppearanceFailed(ed.EditorError):
    code = "appearance_failed"
    message = "No se pudo guardar la apariencia."


def _root(settings: Settings) -> Path:
    return settings.data_dir / "appearance"


_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def _lock_for(key: str) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(key, threading.Lock())


def _locate(settings: Settings, resource: Resource) -> tuple[str, Path]:
    """Key and folder of the agent, proven to lie directly inside `<data_dir>/appearance`."""
    key = agent_key(resource, settings)
    if not _valid_key(key):
        raise ed.PathNotAllowed()
    root = _root(settings)
    # Two attempts: a concurrent writer creating the root can change how Windows spells the
    # resolved path between the two resolve calls (8.3 names), which is not an escape.
    for _ in range(2):
        try:
            resolved_root = root.resolve(strict=False)
            resolved = (root / key).resolve(strict=False)
        except (OSError, RuntimeError, ValueError) as exc:
            raise ed.PathNotAllowed() from exc
        if resolved.parent == resolved_root:
            break
    else:
        raise ed.PathNotAllowed()
    return key, root / key


def _key_dir(settings: Settings, resource: Resource) -> Path:
    return _locate(settings, resource)[1]


def _read_file(path: Path) -> bytes:
    """At most MAX_BYTES + 1 bytes: one more than the cap means oversized."""
    with open(path, "rb") as fh:
        return fh.read(MAX_BYTES + 1)


def _parse(data: bytes) -> dict[str, Any] | None:
    if len(data) > MAX_BYTES:
        return None
    try:
        raw = json.loads(data.decode("utf-8"))
    except ValueError:
        return None
    if not isinstance(raw, dict):
        return None
    archetype = raw.get("archetype")
    if not isinstance(archetype, str) or archetype not in ARCHETYPES:
        return None
    updated = raw.get("updated")
    if isinstance(updated, bool) or not isinstance(updated, (int, float)):
        updated = 0
    return {"archetype": archetype, "updated": updated}


def _read_path(path: Path) -> dict[str, Any] | None:
    for delay in (*READ_DELAYS, None):
        try:
            return _parse(_read_file(path))
        except PermissionError:
            if delay is None:
                return None
            time.sleep(delay)  # a writer is swapping the file right now (Windows)
        except OSError:
            return None
    return None  # pragma: no cover


def read_appearance(settings: Settings, resource: Resource) -> dict[str, Any] | None:
    """The stored override, or None when missing, unsafe, oversized or invalid. Never raises."""
    try:
        path = _key_dir(settings, resource) / FILE_NAME
    except ed.EditorError:
        return None
    return _read_path(path)


def overrides_for(settings: Settings, resources: list[Resource]) -> dict[str, dict[str, Any]]:
    """Valid overrides of many agents by resource id: one directory listing, then only the
    json files of agents whose key is present (at most MAX_READS). Never raises."""
    try:
        with os.scandir(_root(settings)) as it:
            present = {e.name for e in it if e.is_dir()}
    except OSError:
        return {}
    out: dict[str, dict[str, Any]] = {}
    reads = 0
    for r in resources:
        if r.kind != "agent" or reads >= MAX_READS:
            continue
        try:
            if agent_key(r, settings) not in present:
                continue
            reads += 1
            stored = read_appearance(settings, r)
        except Exception:  # a bad entry must never break a listing
            log.debug("appearance entry skipped", exc_info=True)
            continue
        if stored is not None:
            out[r.id] = stored
    return out


def write_appearance(settings: Settings, resource: Resource, archetype: str) -> dict[str, Any]:
    """Store the override atomically; raises InvalidAgent, PathNotAllowed or AppearanceFailed."""
    if archetype not in ARCHETYPES:
        raise ed.InvalidAgent("Esa apariencia no existe. Elige una de la lista.")
    key, directory = _locate(settings, resource)
    record: dict[str, Any] = {"archetype": archetype, "updated": time.time()}
    target = directory / FILE_NAME
    tmp = directory / f".appearance-{uuid.uuid4().hex}.tmp"
    with _lock_for(key):
        try:
            directory.mkdir(parents=True, exist_ok=True)
            if directory.resolve().parent != _root(settings).resolve():
                raise ed.PathNotAllowed()
            with open(tmp, "wb") as fh:
                fh.write(json.dumps(record, ensure_ascii=False).encode("utf-8"))
                fh.flush()
                os.fsync(fh.fileno())
            for attempt in range(REPLACE_ATTEMPTS):
                try:
                    os.replace(tmp, target)
                    return record
                except PermissionError:
                    if attempt == REPLACE_ATTEMPTS - 1:
                        raise
                    time.sleep(REPLACE_DELAY)
        except ed.EditorError:
            _discard(tmp)
            raise
        except OSError as exc:
            _discard(tmp)
            raise AppearanceFailed() from exc
    raise AppearanceFailed()  # pragma: no cover - the loop always returns or raises


def _discard(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass


def clear_appearance(settings: Settings, resource: Resource) -> bool:
    """Delete the override (restore the default). True when a file was removed."""
    key, directory = _locate(settings, resource)
    with _lock_for(key):
        try:
            (directory / FILE_NAME).unlink()
        except FileNotFoundError:
            return False
        except OSError as exc:
            raise AppearanceFailed() from exc
    return True


def effective_archetype(settings: Settings, resource: Resource) -> str:
    """The override when valid, else the archetype derived from the agent name."""
    stored = read_appearance(settings, resource)
    return stored["archetype"] if stored else archetype_for(resource.name)
