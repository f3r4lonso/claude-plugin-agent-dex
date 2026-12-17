"""AgentEditor: the only component of the app allowed to write agent files.

Every write goes through `_write`: per-path lock, base-hash check (archiving an
external change before refusing), server-side validation and risk re-check,
verified backup of the current content, atomic replace, read-back check and a
verified snapshot of the new content (rolling the file back if that fails).
"""

from __future__ import annotations

import contextlib
import os
import re
import stat
import time
from collections.abc import Callable
from dataclasses import asdict
from pathlib import Path

from agent_dex.agent_editor import versions
from agent_dex.agent_editor.atomic import write_atomic
from agent_dex.agent_editor.body import get_block, set_block, split_sections
from agent_dex.agent_editor.catalog import load_catalog
from agent_dex.agent_editor.docmodel import (
    Parsed,
    baseline_draft,
    empty_frontmatter_view,
    frontmatter_view,
    parse_text,
)
from agent_dex.agent_editor.errors import (
    BackupFailed,
    ConfirmationRequired,
    Conflict,
    EditorError,
    ForbiddenForSource,
    InvalidAgent,
    NameTaken,
    NotFound,
    PathNotAllowed,
    ReadOnly,
    TooLarge,
)
from agent_dex.agent_editor.frontmatter import parse_values, render, set_fields, split
from agent_dex.agent_editor.locks import path_lock
from agent_dex.agent_editor.paths import _valid_part, display_path, is_editable, resolve_agent_path
from agent_dex.agent_editor.risk import Risk, risks_between, validate
from agent_dex.agent_editor.textdiff import change_phrases, hunks
from agent_dex.agent_editor.types import AgentDoc, Draft, EditPlan, Version
from agent_dex.config import Settings
from agent_dex.discovery import Resource, _build

MAX_EDIT_BYTES = 256 * 1024
MAX_READ_BYTES = 512 * 1024
NOTE_MAX = versions.NOTE_MAX

WRITE_SOURCES = ("studio", "revert", "external")
BLOCK_SOURCES = ("gym", "studio")
SCOPES = ("user", "project")
EDIT_KEYS = ("frontmatter", "body", "lessons_block")

READ_ONLY_ON_DISK = "El archivo es de solo lectura en el disco; quita esa marca para poder editarlo."
TOO_BIG_REASON ="El archivo supera los 256 KB; no se puede editar desde aquí."
TOO_BIG_READ = "El archivo supera los 512 KB; no se puede abrir."
HEADER_WARNING = "No entiendo el encabezado del archivo (frontmatter); arréglalo en modo avanzado."
NOT_UTF8 = "El archivo no está en UTF-8; no se puede abrir."
READ_FAILED = "No se pudo leer el archivo."
VERIFY_FAILED = "No se pudo comprobar el archivo guardado; se restauró el original."
SNAPSHOT_FAILED = "No se pudo guardar la versión nueva; se restauró el original."
ROLLBACK_FAILED = (
    "No se pudo comprobar el cambio ni restaurar el original; "
    "la versión anterior está guardada en el historial."
)
GYM_ONLY_LESSONS = "El Gimnasio solo puede cambiar el bloque de lecciones."


def _disk_read_only(path: Path) -> bool:
    """True when the file is marked read-only on disk (the editor never changes that mark)."""
    try:
        st = os.stat(path)
    except OSError:
        return False  # a missing file is reported by the read that follows
    attributes = getattr(st, "st_file_attributes", None)
    if attributes is not None and attributes & stat.FILE_ATTRIBUTE_READONLY:
        return True
    if os.name == "nt":
        return not st.st_mode & stat.S_IWRITE
    return not os.access(path, os.W_OK)


def _read_back(path: Path) -> bytes:
    """Re-read the target after the replace (separate function so tests can fake it)."""
    return path.read_bytes()


def _to_eol(text: str, eol: str) -> str:
    """Rewrite every line ending of `text` (CRLF, CR or LF) as `eol`."""
    return re.sub(r"\r\n|\r|\n", eol, text)


def _render_with_block(text: str, block: str, content: str | None) -> str:
    """Whole-file text with the managed block set (or removed when content is None)."""
    parts = split(text)
    parts.body = set_block(parts.body, block, None if content is None else _to_eol(content, parts.eol))
    return render(parts)


def _outside_lessons(text: str) -> tuple[str, str]:
    """(raw text before the body, body without the lessons block)."""
    parts = split(text)
    head = text[: len(text) - len(parts.body)]
    return head, set_block(parts.body, "lessons", None)


def _decode(data: bytes) -> str:
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise InvalidAgent(NOT_UTF8) from exc


def _read_limited(path: Path, limit: int, too_big: str) -> bytes:
    try:
        with open(path, "rb") as fh:
            data = fh.read(limit + 1)
    except FileNotFoundError as exc:
        raise NotFound() from exc
    except OSError as exc:
        raise EditorError(READ_FAILED) from exc
    if len(data) > limit:
        raise TooLarge(too_big)
    return data


def _create_exclusive(target: Path, data: bytes, taken_message: str) -> None:
    """Create a new file (never overwriting); a partially written file is removed."""
    created = False
    try:
        with open(target, "xb") as fh:
            created = True
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
    except FileExistsError as exc:
        raise NameTaken(taken_message) from exc
    except OSError as exc:
        if created:
            with contextlib.suppress(OSError):
                target.unlink()
        raise EditorError("No se pudo crear la copia.") from exc


def _stem(path: Path | str) -> str:
    name = Path(path).name
    return name[:-3] if name.lower().endswith(".md") else name


def _risk_dict(risk: Risk) -> dict:
    return asdict(risk)


class AgentEditor:
    def __init__(
        self,
        settings: Settings,
        resources: Callable[[], list[Resource]],
        skill_flags: Callable[[str], bool] | None = None,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._settings = settings
        self._resources = resources
        self._skill_flags = skill_flags
        self._clock = clock

    # ------------------------------------------------------------------ lookup

    def _all_agents(self) -> list[Resource]:
        return [r for r in self._resources() if r.kind == "agent"]

    def _resource(self, agent_id: str) -> Resource:
        if isinstance(agent_id, str):
            for r in self._all_agents():
                if r.id == agent_id:
                    return r
        raise NotFound()

    def _siblings(self, res: Resource | None) -> list[tuple[str, str]]:
        return [(r.name, r.source) for r in self._all_agents() if res is None or r.id != res.id]

    def _key(self, res: Resource) -> str:
        return versions.agent_key(res, self._settings)

    def _editable_path(self, res: Resource) -> Path:
        editable, reason = is_editable(res)
        if not editable:
            raise ReadOnly(reason)
        path = resolve_agent_path(res, self._settings)
        if _disk_read_only(path):
            raise ReadOnly(READ_ONLY_ON_DISK)
        return path

    def _read_path(self, res: Resource) -> tuple[Path, bool, str | None]:
        editable, reason = is_editable(res)
        if editable:
            try:
                return resolve_agent_path(res, self._settings), True, None
            except PathNotAllowed:
                return Path(res.path), False, PathNotAllowed.message
        return Path(res.path), False, reason

    # ------------------------------------------------------------------ read

    def read(self, agent_id: str) -> AgentDoc:
        res = self._resource(agent_id)
        path, editable, reason = self._read_path(res)
        data = _read_limited(path, MAX_READ_BYTES, TOO_BIG_READ)
        try:
            mtime = path.stat().st_mtime
        except OSError:
            mtime = 0.0
        text = _decode(data)
        if editable and len(data) > MAX_EDIT_BYTES:
            editable, reason = False, TOO_BIG_REASON
        elif editable and _disk_read_only(path):
            editable, reason = False, READ_ONLY_ON_DISK
        warnings: list[str] = []
        try:
            parsed = parse_text(text, res.source, _stem(path))
            fm = frontmatter_view(parsed.draft)
            body = parsed.parts.body
            result = validate(parsed.draft, self._siblings(res), load_catalog(), original_name=parsed.draft.name)
            warnings += [issue.message for issue in result.errors + result.warnings]
        except InvalidAgent as exc:
            fm = empty_frontmatter_view()
            body = split(text).body
            warnings.insert(0, f"{HEADER_WARNING} {exc.message}")
        managed: dict[str, str] = {}
        try:
            lessons = get_block(body, "lessons")
            if lessons is not None:
                managed["lessons"] = lessons
        except InvalidAgent as exc:
            warnings.append(exc.message)
        sections = [
            {"title": s.title, "canonical": s.canonical, "text": s.text} for s in split_sections(body)
        ]
        return AgentDoc(
            id=res.id,
            scope=res.source,
            editable=editable,
            read_only_reason=reason,
            display_path=display_path(path, self._settings),
            hash=versions.file_hash(data),
            mtime=mtime,
            frontmatter=fm,
            body=body,
            sections=sections,
            managed_blocks=managed,
            warnings=warnings,
        )

    def check_external(self, agent_id: str, known_hash: str) -> dict:
        res = self._resource(agent_id)
        path, _, _ = self._read_path(res)
        current = versions.file_hash(_read_limited(path, MAX_READ_BYTES, TOO_BIG_READ))
        return {"changed": current != known_hash, "current_hash": current}

    # ------------------------------------------------------------------ plan

    def plan(self, agent_id: str, edit: dict, against: str | None = None) -> EditPlan:
        """Render `edit` over the current file without writing.

        `against` is None / "current" (diff against the file on disk) or a stored version id
        (hunks, changes and risks are then computed from that version's text to the new file;
        validation still runs on the draft rendered from the current file).
        """
        res = self._resource(agent_id)
        path = self._editable_path(res)
        text = _decode(_read_limited(path, MAX_EDIT_BYTES, TOO_BIG_REASON))
        new_text = self._apply_edit(text, edit)
        stem = _stem(path)
        current = parse_text(text, res.source, stem)
        new = parse_text(new_text, res.source, stem)
        if against is None or against == "current":
            base_text, base = text, current
        else:
            _, data = versions.get_version(self._settings, self._key(res), against)
            base_text = _decode(data)
            try:
                base = parse_text(base_text, res.source, stem)
            except InvalidAgent:
                base = Parsed(split(base_text), {}, baseline_draft("", res.source, stem))
        errors, risks, warnings = self._assess(
            res, base.draft, new, len(new_text.encode("utf-8")), original_name=current.draft.name
        )
        risk_dicts = [_risk_dict(r) for r in risks]
        return EditPlan(
            rendered_file=new_text,
            hunks=hunks(base_text, new_text),
            changes=change_phrases(
                base.draft, new.draft, base_text[: len(base_text) - len(base.parts.body)],
                new_text[: len(new_text) - len(new.parts.body)],
            ),
            risks=risk_dicts,
            errors=errors,
            needs_confirmation=bool(risk_dicts),
            warnings=warnings,
        )

    @staticmethod
    def _apply_edit(text: str, edit: dict) -> str:
        if not isinstance(edit, dict):
            raise InvalidAgent("La edición no es válida.")
        unknown = sorted(str(k) for k in edit if k not in EDIT_KEYS)
        if unknown:
            raise InvalidAgent(f"Campo de edición desconocido: {', '.join(unknown)}.")
        parts = split(text)
        if parts.invalid:
            raise InvalidAgent("El encabezado del archivo no está cerrado; arréglalo en modo avanzado.")
        parse_values(parts)  # broken YAML raises InvalidAgent
        changes = edit.get("frontmatter")
        if changes is not None:
            if not isinstance(changes, dict):
                raise InvalidAgent("Los cambios del encabezado deben ser un mapa de campos.")
            parts = set_fields(parts, changes)
        body = edit.get("body")
        if body is not None:
            if not isinstance(body, str):
                raise InvalidAgent("Las instrucciones deben ser texto.")
            parts.body = _to_eol(body, parts.eol)
        if "lessons_block" in edit:
            lessons = edit["lessons_block"]
            if lessons is not None and not isinstance(lessons, str):
                raise InvalidAgent("Las lecciones deben ser texto.")
            parts.body = set_block(
                parts.body, "lessons", None if lessons is None else _to_eol(lessons, parts.eol)
            )
        return render(parts)

    def _assess(
        self, res: Resource, current: Draft, new: Parsed, new_size: int, original_name: str | None = None
    ) -> tuple[list[str], list[Risk], list[str]]:
        catalog = load_catalog()
        original = original_name if original_name is not None else current.name
        result = validate(new.draft, self._siblings(res), catalog, original_name=original)
        errors = [issue.message for issue in result.errors]
        if new_size > MAX_EDIT_BYTES and not any(i.code == "too_large" for i in result.errors):
            errors.append("El archivo supera los 256 KB; recórtalo antes de guardar.")
        risks = risks_between(current, new.draft, catalog, self._skill_flags)
        return errors, risks, [issue.message for issue in result.warnings]

    # ------------------------------------------------------------------ writes

    def apply(
        self,
        agent_id: str,
        plan: EditPlan,
        base_hash: str,
        confirmed_risks: list[str],
        source: str,
        note: str = "",
        ref: str | None = None,
        typed_name: str | None = None,
    ) -> Version:
        if source not in WRITE_SOURCES:
            raise ForbiddenForSource()
        res = self._resource(agent_id)
        self._editable_path(res)
        if not isinstance(plan, EditPlan) or not isinstance(plan.rendered_file, str):
            raise InvalidAgent("El plan de cambios no es válido.")
        text = plan.rendered_file
        return self._write(
            res, base_hash, lambda _current: text, source=source, note=note, ref=ref,
            confirmed=confirmed_risks, typed_name=typed_name,
        )

    def revert(
        self,
        agent_id: str,
        version_id: str,
        base_hash: str,
        confirmed_risks: list[str],
        typed_name: str | None = None,
    ) -> Version:
        res = self._resource(agent_id)
        self._editable_path(res)
        _, data = versions.get_version(self._settings, self._key(res), version_id)
        text = _decode(data)
        return self._write(
            res, base_hash, lambda _current: text, source="revert", note=f"Revertido a {version_id}",
            ref=version_id, confirmed=confirmed_risks, typed_name=typed_name,
        )

    def set_managed_block(
        self,
        agent_id: str,
        block: str,
        content: str | None,
        base_hash: str,
        source: str,
        ref: str | None = None,
    ) -> Version:
        if source not in BLOCK_SOURCES:
            raise ForbiddenForSource()
        if block != "lessons":
            raise InvalidAgent(f"Bloque gestionado desconocido: '{block}'.")
        if content is not None and not isinstance(content, str):
            raise InvalidAgent("Las lecciones deben ser texto.")
        res = self._resource(agent_id)
        self._editable_path(res)
        note = "Lecciones del Gimnasio" if source == "gym" else "Lecciones editadas en el Estudio"
        if ref:
            note = f"{note} ({ref})"
        return self._write(
            res, base_hash, lambda current: _render_with_block(current, block, content), source=source,
            note=note, ref=ref, confirmed=[], typed_name=None, gym_only=source == "gym",
        )

    def _write(
        self,
        res: Resource,
        base_hash: str,
        build: Callable[[str], str],
        *,
        source: str,
        note: str,
        ref: str | None,
        confirmed: list[str],
        typed_name: str | None,
        gym_only: bool = False,
    ) -> Version:
        path = self._editable_path(res)  # resolved once; this exact path is the one written
        key = self._key(res)
        with path_lock(path):
            current = _read_limited(path, MAX_READ_BYTES, TOO_BIG_REASON)
            current_hash = versions.file_hash(current)
            if not isinstance(base_hash, str) or current_hash != base_hash:
                self._archive_external(key, current, res)
                raise Conflict(details={"current_hash": current_hash})
            if len(current) > MAX_EDIT_BYTES:
                raise TooLarge(TOO_BIG_REASON)
            current_text = _decode(current)
            new_text = build(current_text)
            if gym_only:
                self._check_only_lessons(current_text, new_text)
            new_bytes = new_text.encode("utf-8")
            if len(new_bytes) > MAX_EDIT_BYTES:
                raise TooLarge("El archivo supera los 256 KB; recórtalo antes de guardar.")
            stem = _stem(path)
            try:
                current_draft = parse_text(current_text, res.source, stem).draft
                current_name = current_draft.name
            except InvalidAgent:
                current_draft = baseline_draft("", res.source, stem)
                current_name = res.name
            new = parse_text(new_text, res.source, stem)
            errors, risks, _warnings = self._assess(
                res, current_draft, new, len(new_bytes), original_name=current_name
            )
            if errors:
                raise InvalidAgent("El agente tiene errores; corrígelos antes de guardar.", {"errors": errors})
            self._require_confirmation(risks, confirmed, typed_name, current_name)
            base = self._ensure_base_version(key, current, res)
            if new_bytes == current:
                return base  # nothing to write (e.g. revert to the current content)
            write_atomic(path, new_bytes)
            try:
                written = _read_back(path)
            except OSError:
                written = None
            if written is None or versions.file_hash(written) != versions.file_hash(new_bytes):
                restored = self._rollback(path, current)
                raise BackupFailed(VERIFY_FAILED if restored else ROLLBACK_FAILED)
            meta = {
                "source": source,
                "note": str(note or "")[:NOTE_MAX],
                "ref": ref,
                "parent": base.id,
                "scope": res.source,
            }
            try:
                return versions.snapshot(self._settings, key, new_bytes, meta, now=self._clock())
            except (EditorError, OSError) as exc:
                restored = self._rollback(path, current)
                raise BackupFailed(SNAPSHOT_FAILED if restored else ROLLBACK_FAILED) from exc

    @staticmethod
    def _check_only_lessons(current_text: str, new_text: str) -> None:
        try:
            same = _outside_lessons(current_text) == _outside_lessons(new_text)
        except InvalidAgent:
            same = False
        if not same:
            raise ForbiddenForSource(GYM_ONLY_LESSONS)

    @staticmethod
    def _require_confirmation(
        risks: list[Risk], confirmed: list[str], typed_name: str | None, current_name: str
    ) -> None:
        accepted = {c for c in (confirmed or []) if isinstance(c, str)}
        missing = [r.id for r in risks if r.id not in accepted]
        extreme = any(r.level == "extreme" for r in risks)
        name_ok = not extreme or (isinstance(typed_name, str) and typed_name == current_name)
        if missing or not name_ok:
            message = None
            if not missing:
                message = "Para este cambio escribe el nombre exacto del agente."
            raise ConfirmationRequired(
                message,
                {
                    "risks": [_risk_dict(r) for r in risks],
                    "missing": missing,
                    "needs_typed_name": extreme,
                },
            )

    def _snapshot(self, key: str, content: bytes, meta: dict) -> Version:
        return versions.snapshot(self._settings, key, content, meta, now=self._clock())

    def _ensure_base_version(self, key: str, current: bytes, res: Resource) -> Version:
        existing = versions.list_versions(self._settings, key)
        if existing and existing[0].hash == versions.file_hash(current):
            return existing[0]
        note = "Antes del cambio" if existing else "Versión inicial"
        return self._snapshot(key, current, {"source": "external", "note": note, "ref": None, "scope": res.source})

    def _archive_external(self, key: str, current: bytes, res: Resource) -> None:
        """Best effort: keep what was done outside the app; the file itself is not touched."""
        with contextlib.suppress(EditorError, OSError):
            existing = versions.list_versions(self._settings, key)
            if existing and existing[0].hash == versions.file_hash(current):
                return
            self._snapshot(
                key, current,
                {"source": "external", "note": "Cambio hecho fuera de la app", "ref": None, "scope": res.source},
            )

    @staticmethod
    def _rollback(path: Path, original: bytes) -> bool:
        try:
            write_atomic(path, original)
            return versions.file_hash(path.read_bytes()) == versions.file_hash(original)
        except (EditorError, OSError):
            return False

    # ------------------------------------------------------------------ duplicate

    def _scope_root(self, scope: str) -> Path:
        if scope == "user":
            return self._settings.claude_home / "agents"
        return self._settings.project_dir / ".claude" / "agents"

    def _check_new_name(self, new_name: str, scope: str) -> None:
        if not isinstance(new_name, str):
            raise InvalidAgent("El nombre nuevo debe ser texto.")
        draft = Draft(name=new_name, description="copia", tools=[], scope=scope)
        result = validate(draft, self._siblings(None), load_catalog(), original_name=None)
        name_errors = [i for i in result.errors if i.field == "name"]
        other = [i for i in name_errors if i.code != "name_taken"]
        if other:
            raise InvalidAgent(other[0].message, {"errors": [i.message for i in other]})
        if not _valid_part(f"{new_name}.md", is_file=True) or "/" in new_name or "\\" in new_name:
            raise InvalidAgent(f"'{new_name}' no se puede usar como nombre de archivo.")
        if name_errors:
            raise NameTaken(name_errors[0].message)

    def duplicate(
        self,
        agent_id: str,
        scope: str,
        new_name: str,
        confirmed_risks: list[str] | None = None,
        typed_name: str | None = None,
    ) -> str:
        """Copy an agent into `scope` under `new_name`; never overwrites.

        The copy is validated like any save. Copying a project agent into the user
        folder widens where it applies, so its power (measured against a "no power"
        baseline) must be confirmed; extreme risks also need `typed_name == new_name`.
        """
        if scope not in SCOPES:
            raise PathNotAllowed()
        src = self._resource(agent_id)
        self._check_new_name(new_name, scope)
        src_path, _, _ = self._read_path(src)
        text = _decode(_read_limited(src_path, MAX_EDIT_BYTES, TOO_BIG_REASON))
        parts = split(text)
        if parts.invalid:
            raise InvalidAgent("El encabezado del archivo no está cerrado; arréglalo en modo avanzado.")
        parse_values(parts)
        new_text = render(set_fields(parts, {"name": new_name}))
        new_bytes = new_text.encode("utf-8")
        if len(new_bytes) > MAX_EDIT_BYTES:
            raise TooLarge(TOO_BIG_REASON)
        copy = parse_text(new_text, scope, new_name)
        result = validate(copy.draft, self._siblings(None), load_catalog(), original_name=None)
        if result.errors:
            raise InvalidAgent(
                "La copia tendría errores; corrígelos en el original antes de duplicar.",
                {"errors": [issue.message for issue in result.errors]},
            )
        if src.source == "project" and scope == "user":
            risks = risks_between(
                baseline_draft("", src.source, new_name), copy.draft, load_catalog(), self._skill_flags
            )
            self._require_confirmation(risks, confirmed_risks or [], typed_name, new_name)

        root = self._scope_root(scope)
        listed_path = root / f"{new_name}.md"  # spelled exactly as discovery will list it
        probe = Resource(
            id="", kind="agent", name=new_name, description="", source=scope, plugin=None, path=str(listed_path)
        )
        try:
            root.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            raise EditorError("No se pudo crear la carpeta de agentes.") from exc
        target = resolve_agent_path(probe, self._settings)
        if os.path.lexists(target) or os.path.lexists(listed_path):
            raise NameTaken(f"Ya existe un archivo '{new_name}.md' en ese alcance.")
        _create_exclusive(target, new_bytes, f"Ya existe un archivo '{new_name}.md' en ese alcance.")

        new_res = _build("agent", listed_path, scope, None, listed_path.stem)
        try:
            self._snapshot(
                self._key(new_res), new_bytes,
                {"source": "external", "note": f"Copia de {src.name}", "ref": None, "scope": scope},
            )
        except (EditorError, OSError) as exc:
            with contextlib.suppress(OSError):
                target.unlink()
            raise BackupFailed("No se pudo guardar la copia inicial; no se creó el duplicado.") from exc
        return new_res.id

    # ------------------------------------------------------------------ versions

    def list_versions(self, agent_id: str) -> list[Version]:
        return versions.list_versions(self._settings, self._key(self._resource(agent_id)))

    def get_version(self, agent_id: str, version_id: str) -> tuple[Version, bytes]:
        return versions.get_version(self._settings, self._key(self._resource(agent_id)), version_id)

    def prune_versions(self, agent_id: str) -> list[str]:
        """Delete this agent's old versions (see versions.prune); returns the deleted ids."""
        return versions.prune(self._settings, self._key(self._resource(agent_id)), now=self._clock())

    def label_version(self, agent_id: str, version_id: str, label: str | None) -> Version:
        return versions.label_version(self._settings, self._key(self._resource(agent_id)), version_id, label)
