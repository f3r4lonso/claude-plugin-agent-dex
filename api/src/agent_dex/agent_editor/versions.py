"""Versions and verified backups of agent files.

Layout: `<data_dir>/versions/<key>/<id>.md` (the exact bytes of the agent file) and
`<id>.json` (metadata). Every snapshot is re-read and compared by hash before it
counts, so the atomic apply step (M8) can refuse to write when a backup is not
trustworthy. Keys and version ids may come from an HTTP client, so both are
validated before the file system is touched.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from agent_dex.agent_editor.errors import BackupFailed, NotFound, PathNotAllowed
from agent_dex.agent_editor.types import Version
from agent_dex.config import Settings
from agent_dex.discovery import Resource

NOTE_MAX = 200
LABEL_MAX = 60

_KEY_RE = re.compile(r"[A-Za-z0-9._-]+")
_VID_RE = re.compile(r"[0-9]{8}-[0-9]{6}(-[0-9]+)?-[0-9a-f]{8}")
_UNSAFE = re.compile(r"[^A-Za-z0-9._-]")
_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
_SOURCES = ("studio", "gym", "revert", "external")

_BACKUP_MSG = "No se pudo guardar la copia previa; no se escribió nada."


def file_hash(data: bytes) -> str:
    """SHA-256 hex digest of file bytes; the one hash used by versions and the editor."""
    return hashlib.sha256(data).hexdigest()


def _valid_key(key: object) -> bool:
    return isinstance(key, str) and _KEY_RE.fullmatch(key) is not None and key not in (".", "..")


def _valid_vid(vid: object) -> bool:
    return isinstance(vid, str) and _VID_RE.fullmatch(vid) is not None


def _sanitise(text: str) -> str:
    return _UNSAFE.sub("_", text)


def agent_key(resource: Resource, settings: Settings) -> str:
    """History folder name from the scope and the FILE stem (not the `name` field)."""
    fname = re.split(r"[\\/]", resource.path)[-1]
    stem = fname[:-3] if fname.lower().endswith(".md") else fname
    scope = resource.source
    if scope == "project":
        try:
            project = str(settings.project_dir.resolve(strict=False))
        except (OSError, RuntimeError, ValueError):
            project = str(settings.project_dir)
        prefix = "project-" + hashlib.sha1(project.encode("utf-8", "surrogatepass")).hexdigest()[:8]
    elif scope == "plugin":
        prefix = "plugin-" + _sanitise(resource.plugin or "unknown")
    else:
        prefix = _sanitise(scope or "user")
    trimmed = stem.rstrip(". ")
    safe = _sanitise(trimmed)
    # Windows ignores trailing dots/spaces and reserves device names: keep such stems distinct.
    altered = safe != stem or not safe or safe.split(".", 1)[0].upper() in _RESERVED
    if altered:
        suffix = hashlib.sha1(stem.encode("utf-8", "surrogatepass")).hexdigest()[:6]
        safe = f"{safe or '_'}-{suffix}"
    key = f"{prefix}--{safe}"
    return key if _valid_key(key) else "_"


def _root(settings: Settings) -> Path:
    return settings.data_dir / "versions"


def _key_dir(settings: Settings, key: str) -> Path:
    """Directory of a key, proven to lie inside `<data_dir>/versions`."""
    if not _valid_key(key):
        raise PathNotAllowed()
    root = _root(settings)
    try:
        resolved_root = root.resolve(strict=False)
        resolved = (root / key).resolve(strict=False)
    except (OSError, RuntimeError, ValueError) as exc:
        raise PathNotAllowed() from exc
    if resolved.parent != resolved_root:
        raise PathNotAllowed()
    return root / key


def _read_bytes(path: Path) -> bytes:
    return path.read_bytes()


def _unlink(path: Path) -> bool:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        return False
    return True


def _write_atomic(path: Path, data: bytes) -> None:
    tmp = path.with_name("." + path.name + ".tmp")
    with open(tmp, "wb") as fh:
        fh.write(data)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)


def _encode_meta(meta: dict[str, Any]) -> bytes:
    return json.dumps(meta, ensure_ascii=False, indent=2).encode("utf-8")


def _to_version(raw: Any, vid: str) -> Version | None:
    """Build a Version from parsed json; None when it is not trustworthy."""
    if not isinstance(raw, dict) or raw.get("id") != vid:
        return None
    at, size, h = raw.get("at"), raw.get("size"), raw.get("hash")
    note, parent, label, ref = raw.get("note", ""), raw.get("parent"), raw.get("label"), raw.get("ref")
    if isinstance(at, bool) or not isinstance(at, (int, float)):
        return None
    if isinstance(size, bool) or not isinstance(size, int) or size < 0:
        return None
    if not isinstance(h, str) or re.fullmatch(r"[0-9a-f]{64}", h) is None:
        return None
    if not isinstance(note, str) or raw.get("source") not in _SOURCES:
        return None
    for opt in (parent, label, ref):
        if opt is not None and not isinstance(opt, str):
            return None
    return Version(
        id=vid, at=float(at), source=raw["source"], note=note, hash=h, parent=parent, label=label, ref=ref, size=size
    )


def _load_raw(directory: Path, vid: str) -> tuple[dict[str, Any], Version] | None:
    try:
        raw = json.loads(_read_bytes(directory / f"{vid}.json").decode("utf-8"))
    except (OSError, ValueError):
        return None
    version = _to_version(raw, vid)
    return (raw, version) if version is not None else None


def _order(v: Version) -> tuple[float, int, str]:
    """Oldest-first order: time, then numeric collision counter, then id."""
    parts = v.id.split("-")
    return (v.at, int(parts[2]) if len(parts) == 4 else 0, v.id)


def _scan(settings: Settings, key: str) -> list[Version]:
    directory = _key_dir(settings, key)
    try:
        names = [p.name for p in directory.iterdir() if p.suffix == ".json"]
    except OSError:
        return []
    found: list[Version] = []
    for name in names:
        vid = name[: -len(".json")]
        if not _valid_vid(vid):
            continue
        loaded = _load_raw(directory, vid)
        if loaded is not None:
            found.append(loaded[1])
    found.sort(key=_order, reverse=True)
    return found


def _new_id(directory: Path, at: float, digest: str) -> str:
    stamp = datetime.fromtimestamp(at, tz=UTC).strftime("%Y%m%d-%H%M%S")
    h8 = digest[:8]
    n = 0
    while True:
        vid = f"{stamp}-{h8}" if n == 0 else f"{stamp}-{n}-{h8}"
        if not (directory / f"{vid}.md").exists() and not (directory / f"{vid}.json").exists():
            return vid
        n += 1


def snapshot(settings: Settings, key: str, content: bytes, meta: dict[str, Any], now: float | None = None) -> Version:
    """Store `content` as a new version and verify the copy by re-reading it.

    Raises PathNotAllowed for an unsafe key and BackupFailed (partial files removed)
    when the copy cannot be written or does not read back identical.
    """
    directory = _key_dir(settings, key)
    at = float(time.time() if now is None else now)
    digest = file_hash(content)
    created: list[Path] = []
    try:
        directory.mkdir(parents=True, exist_ok=True)
        if directory.resolve().parent != _root(settings).resolve():
            raise PathNotAllowed()
        existing = _scan(settings, key)
        vid = _new_id(directory, at, digest)
        parent = meta["parent"] if "parent" in meta else (existing[0].id if existing else None)
        source = meta.get("source", "studio")
        record: dict[str, Any] = {
            "id": vid,
            "at": at,
            "hash": digest,
            "parent": parent,
            "source": source if source in _SOURCES else "studio",
            "note": str(meta.get("note") or "")[:NOTE_MAX],
            "label": meta.get("label"),
            "ref": meta.get("ref"),
            "scope": meta.get("scope"),
            "size": len(content),
        }
        md_path, json_path = directory / f"{vid}.md", directory / f"{vid}.json"
        meta_bytes = _encode_meta(record)
        created += [md_path, json_path]
        _write_atomic(md_path, content)
        _write_atomic(json_path, meta_bytes)
        back = _read_bytes(md_path)
        if len(back) != len(content) or file_hash(back) != digest:
            raise BackupFailed(_BACKUP_MSG)
        back_meta = _read_bytes(json_path)
        if hashlib.sha256(back_meta).digest() != hashlib.sha256(meta_bytes).digest():
            raise BackupFailed(_BACKUP_MSG)
        version = _to_version(json.loads(back_meta.decode("utf-8")), vid)
        if version is None:
            raise BackupFailed(_BACKUP_MSG)
        return version
    except PathNotAllowed:
        _cleanup(created)
        raise
    except BackupFailed:
        _cleanup(created)
        raise
    except (OSError, ValueError, TypeError) as exc:
        _cleanup(created)
        raise BackupFailed(_BACKUP_MSG) from exc


def _cleanup(created: list[Path]) -> None:
    for path in created:
        _unlink(path)
        _unlink(path.with_name("." + path.name + ".tmp"))


def list_versions(settings: Settings, key: str) -> list[Version]:
    """Valid versions of a key, newest first. Corrupt entries are skipped."""
    if not _valid_key(key):
        raise NotFound()
    return _scan(settings, key)


def has_versions(settings: Settings, key: str) -> bool:
    if not _valid_key(key):
        return False
    try:
        return bool(_scan(settings, key))
    except PathNotAllowed:
        return False


def _checked_dir(settings: Settings, key: str, vid: str) -> Path:
    if not _valid_key(key) or not _valid_vid(vid):
        raise NotFound("No se encontró esa versión.")
    try:
        return _key_dir(settings, key)
    except PathNotAllowed as exc:
        raise NotFound("No se encontró esa versión.") from exc


def get_version(settings: Settings, key: str, vid: str) -> tuple[Version, bytes]:
    directory = _checked_dir(settings, key, vid)
    loaded = _load_raw(directory, vid)
    if loaded is None:
        raise NotFound("No se encontró esa versión.")
    version = loaded[1]
    try:
        data = _read_bytes(directory / f"{vid}.md")
    except OSError as exc:
        raise NotFound("No se encontró esa versión.") from exc
    if len(data) != version.size or file_hash(data) != version.hash:
        raise NotFound("La copia de esa versión está dañada.")
    return version, data


def label_version(settings: Settings, key: str, vid: str, label: str | None) -> Version:
    """Set or clear the label; only the json file is rewritten."""
    directory = _checked_dir(settings, key, vid)
    loaded = _load_raw(directory, vid)
    if loaded is None:
        raise NotFound("No se encontró esa versión.")
    raw = dict(loaded[0])
    raw["label"] = None if label is None else str(label)[:LABEL_MAX]
    try:
        _write_atomic(directory / f"{vid}.json", _encode_meta(raw))
    except OSError as exc:
        _unlink(directory / f".{vid}.json.tmp")
        raise NotFound("No se pudo guardar la etiqueta.") from exc
    version = _to_version(raw, vid)
    if version is None:  # pragma: no cover - raw was valid before
        raise NotFound("No se encontró esa versión.")
    return version


def folder_size(settings: Settings, key: str) -> int:
    """Total bytes of the key's folder (0 when missing or the key is unsafe)."""
    try:
        directory = _key_dir(settings, key)
        return sum(p.stat().st_size for p in directory.iterdir() if p.is_file())
    except (PathNotAllowed, OSError):
        return 0


def prune(
    settings: Settings, key: str, now: float | None = None, keep_days: int = 30, keep_last: int = 50
) -> list[str]:
    """Delete old versions; the initial, labelled and newest `keep_last` always stay."""
    if not _valid_key(key):
        return []
    try:
        versions = _scan(settings, key)
        directory = _key_dir(settings, key)
    except PathNotAllowed:
        return []
    if len(versions) <= 1:
        return []
    cutoff = float(time.time() if now is None else now) - keep_days * 86400.0
    initial = versions[-1].id  # newest first, so the last one is the oldest
    protected = {v.id for v in versions[: max(keep_last, 0)]}
    deleted: list[str] = []
    for v in versions:
        if v.at >= cutoff or v.id == initial or v.id in protected or v.label:
            continue
        if len(versions) - len(deleted) <= 1:
            break
        if not _unlink(directory / f"{v.id}.json"):
            continue
        _unlink(directory / f"{v.id}.md")
        deleted.append(v.id)
    return deleted
