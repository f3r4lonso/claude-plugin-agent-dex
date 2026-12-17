"""HTTP layer of the Estudio: router under /api/studio, error model and error translation.

Routes added by later tasks go in `build_router(state)`. The blocking editor must be
called through `run_blocking`, and any write route must call `invalidate_resources`.
The LocalGuard middleware wraps the whole app, so these routes are already protected.
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import logging
import re
import time
import unicodedata
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, TypeVar

from fastapi import APIRouter, Depends, FastAPI, Query, Request, Response
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from pydantic import BaseModel, Field, StrictBool, field_validator

from .agent_editor import errors as ed
from .agent_editor.body import get_block
from .agent_editor.catalog import load_catalog
from .appearance import (
    ARCHETYPES,
    AppearanceFailed,
    clear_appearance,
    read_appearance,
    write_appearance,
)
from .config import (
    STUDIO_TEST_DEFAULT_BUDGET_USD,
    STUDIO_TEST_DEFAULT_TURNS,
    STUDIO_TEST_MAX_BUDGET_USD,
    STUDIO_TEST_MAX_LIVE_GLOBAL,
    STUDIO_TEST_MAX_LIVE_PER_AGENT,
    STUDIO_TEST_MAX_TURNS,
)
from .discovery import archetype_for
from .sessions import DraftAgent, SessionError, effective_tools
from .skill_scan import attention_for, file_names

log = logging.getLogger("agent_dex.studio")

PREFIX = "/api/studio"
T = TypeVar("T")

# Status per error class (docs/estudio-diseno.md, 5.4). Order does not matter: exact type lookup.
class CostConfirmationRequired(ed.EditorError):
    """The test chat spends money: the request must carry `confirmed: true`."""

    code = "confirmation_required"
    message = "Confirma el coste antes de probar."


class TooManyTests(ed.EditorError):
    code = "too_many_tests"
    message = "Ya hay pruebas en curso. Espera a que terminen o ciérralas."


STATUS_BY_CODE: dict[type[ed.EditorError], int] = {
    TooManyTests: 429,
    CostConfirmationRequired: 400,
    ed.ReadOnly: 403,
    ed.ForbiddenForSource: 403,
    ed.PathNotAllowed: 403,
    ed.NotFound: 404,
    ed.Conflict: 409,
    ed.NameTaken: 409,
    ed.TooLarge: 413,
    ed.InvalidAgent: 422,
    ed.Locked: 423,
    ed.ConfirmationRequired: 428,
    ed.BackupFailed: 500,
    AppearanceFailed: 500,
}

GENERIC_EDITOR_MESSAGE = "No se pudo completar la operación."
INTERNAL_MESSAGE = "Algo falló en el servidor."
VALIDATION_MESSAGE = "Los datos enviados no son válidos."

# Keys whose value is already a safe display form, or text the caller deliberately attached.
_DISPLAY_KEYS = {"display_path", "original_path_display"}
_FILE_TEXT_KEYS = {"current_file"}

MAX_STRING = 2000

# Largest request body accepted on write-style studio routes (1 MB).
MAX_REQUEST_BYTES = 1024 * 1024
_BODY_METHODS = {"POST", "PUT", "PATCH"}
TOO_LARGE_REQUEST = "La solicitud es demasiado grande (máximo 1 MB)."

# Path-looking prefixes are over-scrubbed on purpose: the prefix and everything after it up to a
# newline, quote, backtick, closing bracket/parenthesis or end of string is replaced (paths may
# contain spaces, so there is no safe place to stop earlier).
_BS = r'\\'  # regex for one literal backslash
_TAIL = r"""[^\n"'`)\]]*"""
_UNC_PATH = re.compile(r'(?<![:\w])(?:' + _BS * 2 + r'|//(?!/))' + _TAIL)
_WIN_PATH = re.compile(r'(?<![A-Za-z0-9])[A-Za-z]:[' + _BS + r'/]' + _TAIL)
_WIN_DRIVE_RELATIVE = re.compile(
    r'(?<![A-Za-z0-9])[A-Za-z]:(?![' + _BS + r'/])(?=[\w.\-]+\.\w)' + _TAIL
)
_POSIX_PATH = re.compile(r'(?<![\w.:~/' + _BS + r'<>-])/[\w.\-~@+]+/' + _TAIL)
_ABSOLUTE_START = re.compile(r'\s*(?:[A-Za-z]:|' + _BS + r'|/)')


class ErrorBody(BaseModel):
    """Body of every error response of /api/studio."""

    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class FrontmatterOut(BaseModel):
    name: str
    description: str
    model: str | None = None
    color: str | None = None
    tools: list[str] | None = None  # null = key absent = inherits all tools
    skills: list[str] = Field(default_factory=list)
    extra_keys: list[str] = Field(default_factory=list)


class AgentDocOut(BaseModel):
    id: str
    scope: str
    editable: bool
    read_only_reason: str | None
    display_path: str
    hash: str
    mtime: float
    frontmatter: FrontmatterOut
    body: str
    sections: list[dict[str, Any]]
    managed_blocks: dict[str, str]
    warnings: list[str]


class ToolOut(BaseModel):
    name: str
    risk: str
    grants: str
    readonly: bool


class CatalogOut(BaseModel):
    verified_on: str
    sources: list[str]
    tools: list[ToolOut]
    mcp_rule: dict[str, Any]
    models: dict[str, Any]
    colors: list[str]
    permission_modes: list[dict[str, Any]]
    name_rule: dict[str, Any]
    fields: list[dict[str, Any]]


def _root_replacements(roots: Iterable[Path | str]) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    try:
        home = Path.home()
    except RuntimeError:
        home = None
    for root in roots:
        label = "~" if home is not None and Path(root) == home else "<ruta>"
        text = str(root)
        for variant in {text, text.replace("\\", "/"), text.replace("/", "\\")}:
            if variant and variant not in ("/", "\\", "."):
                pairs.append((variant, label))
    if home is not None:
        for variant in {str(home), str(home).replace("\\", "/")}:
            pairs.append((variant, "~"))
    pairs.sort(key=lambda p: len(p[0]), reverse=True)
    return pairs


def _cap(text: str) -> str:
    return text if len(text) <= MAX_STRING else text[:MAX_STRING] + "…"


def _scrub_text(text: str, pairs: list[tuple[str, str]]) -> str:
    for needle, label in pairs:
        text = text.replace(needle, label)
    for rx in (_UNC_PATH, _WIN_PATH, _WIN_DRIVE_RELATIVE, _POSIX_PATH):
        text = rx.sub("<ruta>", text)
    return _cap(text)


def sanitize(value: Any, pairs: list[tuple[str, str]]) -> Any:
    """Return a JSON-safe copy of `value` with absolute paths removed from every string."""
    if isinstance(value, str):
        return _scrub_text(value, pairs)
    if value is None or isinstance(value, bool | int | float):
        return value
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for k, v in value.items():
            key = str(k)
            if isinstance(v, str) and key in _FILE_TEXT_KEYS:
                out[key] = v
            elif isinstance(v, str) and key in _DISPLAY_KEYS and not _ABSOLUTE_START.match(v):
                out[key] = _cap(v)
            else:
                out[key] = sanitize(v, pairs)
        return out
    if isinstance(value, list | tuple | set | frozenset):
        return [sanitize(v, pairs) for v in value]
    return _scrub_text(str(value), pairs)


def _response(status: int, code: str, message: str, details: Any, pairs: list[tuple[str, str]]) -> JSONResponse:
    clean = sanitize(details, pairs) if details else {}
    body = ErrorBody(code=code, message=_scrub_text(message, pairs), details=clean if isinstance(clean, dict) else {})
    return JSONResponse(body.model_dump(), status_code=status)


def install_error_handlers(app: FastAPI, roots: Iterable[Path | str] = ()) -> None:
    """Translate editor errors, validation errors and crashes into `{code, message, details}`.

    `roots` are extra directories to hide (home is always hidden). Only /api/studio paths get
    the studio body; other paths keep the framework defaults.
    """
    pairs = _root_replacements(roots)

    def is_studio(request: Request) -> bool:
        return request.url.path.startswith(PREFIX)

    @app.exception_handler(ed.EditorError)
    async def editor_error(_request: Request, exc: ed.EditorError) -> JSONResponse:
        # Only code and class are logged: never file contents or the cause chain.
        status = STATUS_BY_CODE.get(type(exc))
        log.log(logging.ERROR if (status or 500) >= 500 else logging.WARNING, "editor error %s (%s)", exc.code, type(exc).__name__)
        if status is None:
            return _response(500, "editor_error", GENERIC_EDITOR_MESSAGE, {}, pairs)
        return _response(status, exc.code, exc.message, exc.details, pairs)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        if not is_studio(request):
            return await request_validation_exception_handler(request, exc)
        fields = [".".join(str(p) for p in err.get("loc", ()) if p != "body") for err in exc.errors()]
        return _response(422, "invalid", VALIDATION_MESSAGE, {"fields": fields}, pairs)

    @app.exception_handler(Exception)
    async def unexpected(request: Request, exc: Exception) -> JSONResponse:
        log.error("unexpected error on %s", request.url.path, exc_info=exc)
        if is_studio(request):
            return _response(500, "internal", INTERNAL_MESSAGE, {}, pairs)
        return JSONResponse({"detail": "Error interno del servicio local."}, status_code=500)


async def run_blocking(fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
    """Run a blocking (file IO) editor call in a worker thread."""
    return await asyncio.to_thread(fn, *args, **kwargs)


def invalidate_resources(state: Any) -> None:
    """Drop the 2-second resource cache; call after any write route."""
    state._cache = None


class SizeLimitedRoute(APIRoute):
    """Route class rejecting POST/PUT/PATCH bodies over MAX_REQUEST_BYTES with a studio 413.

    It checks the Content-Length header first and then the real body length (the header may be
    missing or wrong). The check runs before FastAPI parses the body, and the body is cached on the
    request so the handler still reads it normally. Use it for every router under /api/studio.
    """

    def get_route_handler(self) -> Callable[[Request], Any]:
        original = super().get_route_handler()

        async def handler(request: Request) -> Response:
            if request.method in _BODY_METHODS:
                declared = request.headers.get("content-length")
                if declared is not None and declared.isdigit() and int(declared) > MAX_REQUEST_BYTES:
                    raise ed.TooLarge(TOO_LARGE_REQUEST)
                chunks: list[bytes] = []
                total = 0
                async for chunk in request.stream():
                    total += len(chunk)
                    if total > MAX_REQUEST_BYTES:
                        raise ed.TooLarge(TOO_LARGE_REQUEST)
                    chunks.append(chunk)
                request._body = b"".join(chunks)  # what request.body() would have cached
            return await original(request)

        return handler


class _Strict(BaseModel):
    model_config = {"extra": "forbid"}


class FrontmatterIn(_Strict):
    """Form fields of the editor; a key that is not sent is left untouched."""

    name: str | None = None
    description: str | None = None
    model: str | None = None
    color: str | None = None
    tools: list[str] | None = None
    skills: list[str] | None = None


class DraftIn(_Strict):
    frontmatter: FrontmatterIn | None = None
    body: str | None = None


class DiffIn(DraftIn):
    against: str | None = None  # "current" (default) or a version id


class SaveIn(DraftIn):
    """Body of PUT /agents/{id}. The source is never taken from the client."""

    base_hash: str = Field(pattern=r"^[0-9a-fA-F]{64}$")
    note: str | None = Field(default=None, max_length=200)
    confirmed_risks: list[str] = Field(default_factory=list, max_length=50)
    typed_name: str | None = Field(default=None, max_length=200)


class SaveOut(BaseModel):
    hash: str
    version_id: str
    agent_id: str  # the agent's resource id after the write (a rename changes it)


HASH_PATTERN = r"^[0-9a-fA-F]{64}$"
NOT_UTF8_VERSION = "Esa versión no está en UTF-8; no se puede mostrar."


class VersionOut(BaseModel):
    id: str
    at: float
    source: str
    note: str
    hash: str
    label: str | None
    ref: str | None
    size: int


class VersionDetailOut(BaseModel):
    meta: VersionOut
    content: str


class RevertIn(_Strict):
    base_hash: str = Field(pattern=HASH_PATTERN)
    confirmed_risks: list[str] = Field(default_factory=list, max_length=50)
    typed_name: str | None = Field(default=None, max_length=200)


class LabelIn(_Strict):
    label: str | None = Field(max_length=60)  # required; null removes the label


class OkOut(BaseModel):
    ok: bool


class ExternalOut(BaseModel):
    changed: bool
    current_hash: str


class DuplicateIn(_Strict):
    scope: str = Field(max_length=40)
    new_name: str = Field(max_length=200)
    confirmed_risks: list[str] = Field(default_factory=list, max_length=50)
    typed_name: str | None = Field(default=None, max_length=200)


class DuplicateOut(BaseModel):
    id: str


NOTE_LIMIT = 200
_NOTE_SPACE = re.compile(r"[\t\r\n\v\f\x85  ]")
_NOTE_RUNS = re.compile(r"\s+")


def sanitize_note(note: str | None) -> str:
    """One-line version note: control characters dropped, whitespace collapsed, at most 200 chars."""
    text = _NOTE_SPACE.sub(" ", note or "")
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Cc")
    return _NOTE_RUNS.sub(" ", text).strip()[:NOTE_LIMIT].strip()

# ---------------------------------------------------------------------------
# Live events and the external-change watcher (task A6)
# ---------------------------------------------------------------------------


@dataclass
class _Watch:
    known_hash: str
    touched: float


class ExternalWatcher:
    """Polls only the agents opened recently and reports files changed outside the app.

    `touch` registers or refreshes a watch (GET of the agent, GET .../external). A watch expires
    `ttl` seconds after its last touch. Each new external hash is announced once.
    """

    OWN_TTL = 60.0  # how long a hash written by the app itself is remembered

    def __init__(
        self, state: Any, interval: float = 3.0, ttl: float = 60.0, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._state = state
        self.interval = interval
        self.ttl = ttl
        self._clock = clock
        self._watches: dict[str, _Watch] = {}
        self._own: dict[str, float] = {}  # hash -> when the app wrote it
        self._task: asyncio.Task[None] | None = None

    def touch(self, agent_id: str, known_hash: str) -> None:
        self._watches[agent_id] = _Watch(known_hash, self._clock())

    def note_own_write(self, agent_id: str, new_hash: str) -> None:
        """Call right after the editor wrote, before any other await: the hash is the app's own."""
        self._own[new_hash] = self._clock()
        watch = self._watches.get(agent_id)
        if watch is not None:
            watch.known_hash = new_hash

    def record_write(self, old_id: str, new_id: str, new_hash: str) -> None:
        """Own write finished: remember the hash and move the watch to the (possibly renamed) id."""
        self._own[new_hash] = self._clock()
        watch = self._watches.pop(old_id, None)
        if watch is not None or new_id != old_id:
            touched = watch.touched if watch is not None else self._clock()
            self._watches[new_id] = _Watch(new_hash, touched)

    async def poll_once(self) -> None:
        now = self._clock()
        self._own = {h: t for h, t in self._own.items() if now - t <= self.OWN_TTL}
        for agent_id in list(self._watches):
            watch = self._watches.get(agent_id)
            if watch is None:
                continue
            if now - watch.touched > self.ttl:
                del self._watches[agent_id]
                continue
            try:
                result = await run_blocking(self._state.editor.check_external, agent_id, watch.known_hash)
            except ed.NotFound:
                self._watches.pop(agent_id, None)
                continue
            except Exception:
                log.warning("external check failed", exc_info=True)
                continue
            current = self._watches.get(agent_id)
            if current is None or not result["changed"]:
                continue
            if current.known_hash != watch.known_hash:
                continue  # the app wrote meanwhile; its own hash is already recorded
            current.known_hash = result["current_hash"]
            if result["current_hash"] in self._own:
                continue  # bytes the app wrote itself (also hides an identical external edit)
            self._state.hub.publish(
                {"topic": "agent.external_change", "id": agent_id, "current_hash": result["current_hash"]}
            )

    async def _run(self) -> None:
        while True:
            await asyncio.sleep(self.interval)
            try:
                await self.poll_once()
            except Exception:
                log.warning("watcher poll failed", exc_info=True)

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.get_running_loop().create_task(self._run())

    async def stop(self) -> None:
        task, self._task = self._task, None
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task


def announce_change(
    state: Any, old_id: str, new_id: str, new_hash: str, source: str, version_id: str | None
) -> None:
    """Publish `agent.changed` after a successful write and tell the watcher about it."""
    watcher = getattr(state, "watcher", None)
    if watcher is not None:
        watcher.record_write(old_id, new_id, new_hash)
    state.hub.publish(
        {"topic": "agent.changed", "id": new_id, "hash": new_hash, "source": source, "version_id": version_id}
    )


def announce_conflict(state: Any, agent_id: str) -> None:
    state.hub.publish({"topic": "agent.conflict", "id": agent_id})


# ---------------------------------------------------------------------------
# Memory (lessons) contract
# ---------------------------------------------------------------------------

MAX_LESSONS = 30
MAX_LESSON_CHARS = 200
FORBIDDEN_MEMORY_KEYS = {"frontmatter", "body", "source", "rendered_file", "plan"}
_BULLET = re.compile(r"^\s*[-*+]\s+(\S.*)$")
_LINE_BREAKS = {chr(0x2028), chr(0x2029)}


class LessonIn(_Strict):
    text: str
    active: bool = True

    @field_validator("text")
    @classmethod
    def _one_plain_line(cls, value: str) -> str:
        text = value.strip()
        if not text:
            raise ValueError("empty lesson")
        if len(text) > MAX_LESSON_CHARS:
            raise ValueError("lesson too long")
        if any(unicodedata.category(ch) == "Cc" or ch in _LINE_BREAKS for ch in text):
            raise ValueError("lesson must be a single plain line")
        if text.startswith(("#", "```", "~~~")) or "agent-dex:lessons" in text or "<!--" in text:
            raise ValueError("lesson must be plain text")
        return text


class MemoryIn(_Strict):
    base_hash: str = Field(pattern=HASH_PATTERN)
    lessons: list[LessonIn] = Field(max_length=MAX_LESSONS)
    ref: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=200)  # accepted; the engine writes its own note


class LessonOut(BaseModel):
    id: str
    text: str
    round: int | None
    active: bool


class MemoryOut(BaseModel):
    lessons: list[LessonOut]
    block_hash: str
    hash: str  # hash of the whole file: the base_hash a PUT needs
    warnings: list[str] = Field(default_factory=list)  # e.g. a damaged lessons block


class MemorySaveOut(BaseModel):
    hash: str
    version_id: str


def parse_lessons(block: str | None) -> list[LessonOut]:
    out: list[LessonOut] = []
    for line in (block or "").splitlines():
        match = _BULLET.match(line)
        if match:
            out.append(LessonOut(id=f"b{len(out) + 1}", text=match.group(1).strip(), round=None, active=True))
    return out


def render_lessons(lessons: list[LessonIn]) -> str | None:
    lines = [f"- {item.text}" for item in lessons if item.active]
    return chr(10).join(lines) if lines else None


async def _memory_precheck(request: Request) -> None:
    """Reject attempts to change anything but the block before the body is validated."""
    try:
        raw = await request.json()
    except ValueError:
        return  # the body validation reports it
    if isinstance(raw, dict) and FORBIDDEN_MEMORY_KEYS & raw.keys():
        raise ed.ForbiddenForSource()


def _version_out(v: Any) -> VersionOut:
    return VersionOut(
        id=v.id, at=v.at, source=v.source, note=v.note, hash=v.hash, label=v.label, ref=v.ref, size=v.size
    )


def _resource_path(state: Any, agent_id: str) -> str | None:
    for r in state.resources():
        if r.id == agent_id:
            return r.path
    return None


def _new_agent_id(state: Any, old_id: str, old_path: str | None) -> str:
    """Resource id of the edited file after the cache was rebuilt; the old id when not found."""
    if old_path is not None:
        for r in state.resources():
            if r.kind == "agent" and r.path == old_path:
                return r.id
    return old_id


async def _attach_current_file(editor: Any, agent_id: str, exc: ed.Conflict) -> None:
    """Let the UI show the file as it is now; the file itself is not touched."""
    try:
        current = await run_blocking(editor.plan, agent_id, {})
        exc.details["current_file"] = current.rendered_file
    except ed.EditorError:
        pass


def _note_own_write(state: Any, agent_id: str, new_hash: str) -> None:
    watcher = getattr(state, "watcher", None)
    if watcher is not None:
        watcher.note_own_write(agent_id, new_hash)


def _touch_watch(state: Any, agent_id: str, known_hash: str) -> None:
    watcher = getattr(state, "watcher", None)
    if watcher is not None:
        watcher.touch(agent_id, known_hash)


async def _new_copy_info(state: Any, new_id: str) -> tuple[str | None, str | None]:
    """Hash of a freshly duplicated file and the id of its initial version (None when unavailable)."""
    try:
        doc = await run_blocking(state.editor.read, new_id)
    except Exception:
        log.warning("could not read the duplicated agent", exc_info=True)
        return None, None
    try:
        found = await run_blocking(state.editor.list_versions, new_id)
        version_id = max(found, key=lambda v: v.at).id if found else None
    except Exception:
        log.warning("could not list the duplicate's versions", exc_info=True)
        version_id = None
    return doc.hash, version_id


async def _after_write(state: Any, agent_id: str, old_path: str | None) -> None:
    """After a successful write: drop the cache and prune old versions (best effort)."""
    invalidate_resources(state)
    new_id = _new_agent_id(state, agent_id, old_path)
    try:
        await run_blocking(state.editor.prune_versions, new_id)
    except Exception:
        log.warning("version pruning failed", exc_info=True)


class ValidateOut(BaseModel):
    ok: bool
    errors: list[str]
    warnings: list[str]
    rendered_file: str


class RiskOut(BaseModel):
    id: str
    text: str
    level: str


class DiffOut(BaseModel):
    changes: list[str]
    hunks: list[str]
    risks: list[RiskOut]
    needs_confirmation: bool


def _lf(text: str) -> str:
    return text.replace("\r\n", "\n")


def _minimal_edit(draft: DraftIn, doc: Any) -> dict[str, Any]:
    """Edit dict with only what differs from the current file, so untouched blocks keep their bytes."""
    current = doc.frontmatter
    changes: dict[str, Any] = {}
    sent = draft.frontmatter
    if sent is not None:
        for key in sorted(sent.model_fields_set):
            value = getattr(sent, key)
            if key in ("tools", "skills") and value is not None:
                value = list(dict.fromkeys(value))  # first occurrence wins, order kept
            old = current.get(key)
            if key in ("name", "description"):
                same = (value or "").strip() == (old or "").strip()
            elif key == "skills":
                same = list(value or []) == list(old or [])
            elif key == "tools":
                same = value == old
            else:
                same = (value or None) == (old or None)
            if not same:
                changes[key] = value
    edit: dict[str, Any] = {}
    if changes:
        edit["frontmatter"] = changes
    # Browsers normalise line breaks to LF, so a CRLF body that only differs that way is untouched.
    if draft.body is not None and _lf(draft.body) != _lf(doc.body):
        edit["body"] = draft.body
    return edit


MAX_TEST_PROMPT = 4000
MAX_DRAFT_NAME = 100


class TestSessionIn(_Strict):
    """Body of POST /agents/{id}/test-sessions; frontmatter/body override the saved agent."""

    __test__ = False  # not a pytest class

    frontmatter: FrontmatterIn | None = None
    body: str | None = None
    prompt: str
    max_budget_usd: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    max_turns: int | None = Field(default=None, ge=0)
    confirmed: StrictBool | None = None

    @field_validator("prompt")
    @classmethod
    def _prompt_range(cls, value: str) -> str:
        text = value.strip()
        if not text or len(text) > MAX_TEST_PROMPT:
            raise ValueError("prompt must have 1-4000 characters")
        return text


class TestSessionOut(BaseModel):
    __test__ = False

    session_id: str
    max_budget_usd: float
    max_turns: int
    tools: list[str]
    draft: bool
    model: str | None = None


def _draft_name(name: str | None) -> str:
    text = (name or "").strip()
    if not text or len(text) > MAX_DRAFT_NAME or any(unicodedata.category(ch) == "Cc" for ch in text):
        raise ed.InvalidAgent("El nombre del borrador no es válido (1-100 caracteres, sin saltos de línea).")
    return text


def _test_limits(budget: float | None, turns: int | None) -> tuple[float, int]:
    """Server-side caps of the test chat, whatever the client asked for."""
    b = STUDIO_TEST_DEFAULT_BUDGET_USD if budget is None else budget
    t = STUDIO_TEST_DEFAULT_TURNS if turns is None else turns
    return (
        min(max(float(b), 0.01), STUDIO_TEST_MAX_BUDGET_USD),
        min(max(int(t), 1), STUDIO_TEST_MAX_TURNS),
    )


_LIVE_STATUSES = {"starting", "running", "idle"}


def _check_test_capacity(state: Any, agent_id: str) -> None:
    """Refuse a new test chat when too many draft sessions are alive (synchronous: no await inside)."""
    live = [
        s for s in state.sessions.sessions.values()
        if isinstance(s.agent, DraftAgent) and s.status in _LIVE_STATUSES
    ]
    mine = sum(1 for s in live if s.draft_of == agent_id)
    if mine >= STUDIO_TEST_MAX_LIVE_PER_AGENT:
        raise TooManyTests(details={"live": mine, "limit": STUDIO_TEST_MAX_LIVE_PER_AGENT})
    if len(live) >= STUDIO_TEST_MAX_LIVE_GLOBAL:
        raise TooManyTests(details={"live": len(live), "limit": STUDIO_TEST_MAX_LIVE_GLOBAL})


MAX_SKILL_QUERY = 100
MAX_SKILLS = 200
MAX_SKILL_DESCRIPTION = 500
SKILL_SOURCE_MESSAGE = "Por ahora solo se pueden buscar skills instaladas."


class SkillOut(BaseModel):
    name: str
    description: str
    scope: str  # "user" | "project" | "plugin"
    plugin: str | None
    installed: bool = True
    needs_attention: bool
    attention: list[str]  # "scripts" | "hooks"
    files: list[str]  # relative names only, at most 50


def _installed_skills(state: Any, q: str | None) -> list[SkillOut]:
    """Installed skills (at most MAX_SKILLS), sorted by name then scope. Reads names only, never contents."""
    needle = (q or "").strip().lower()
    skills = [
        r for r in state.resources()
        if r.kind == "skill" and (not needle or needle in r.name.lower() or needle in r.description.lower())
    ]
    skills.sort(key=lambda r: (r.name.lower(), r.name, r.source))
    out: list[SkillOut] = []
    for r in skills[:MAX_SKILLS]:
        path = Path(r.path)
        attention = attention_for(path)
        desc = r.description
        if len(desc) > MAX_SKILL_DESCRIPTION:
            desc = desc[: MAX_SKILL_DESCRIPTION - 1] + "…"
        out.append(
            SkillOut(
                name=r.name,
                description=desc,
                scope=r.source,
                plugin=r.plugin,
                needs_attention=bool(attention),
                attention=attention,
                files=file_names(path.parent),
            )
        )
    return out


ARCHETYPE_LABELS = {
    "investigador": "Investigador",
    "constructor": "Constructor",
    "guardian": "Guardián",
    "mensajero": "Mensajero",
    "artista": "Artista",
}
APPEARANCE_ONLY_AGENTS = "Solo los agentes tienen apariencia."
INVALID_APPEARANCE = "Esa apariencia no existe. Elige una de la lista."


class AppearanceIn(_Strict):
    archetype: str | None  # required; null restores the default derived from the name


class AppearanceOption(BaseModel):
    id: str
    label: str


class AppearanceOut(BaseModel):
    archetype: str  # effective
    derived: str  # what the agent name gives
    overridden: bool
    options: list[AppearanceOption]


def build_router(state: Any) -> APIRouter:
    router = APIRouter(prefix=PREFIX, route_class=SizeLimitedRoute)

    @router.get("/health")
    def health() -> dict[str, bool]:
        return {"ok": True, "editor": getattr(state, "editor", None) is not None}

    @router.get("/agents/{agent_id}", response_model=AgentDocOut)
    async def read_agent(agent_id: str) -> AgentDocOut:
        doc = await run_blocking(state.editor.read, agent_id)
        _touch_watch(state, agent_id, doc.hash)
        fm = doc.frontmatter
        return AgentDocOut(
            id=doc.id,
            scope=doc.scope,
            editable=doc.editable,
            read_only_reason=doc.read_only_reason,
            display_path=doc.display_path,
            hash=doc.hash,
            mtime=doc.mtime,
            frontmatter=FrontmatterOut(
                name=fm.get("name") or "",
                description=fm.get("description") or "",
                model=fm.get("model"),
                color=fm.get("color"),
                tools=fm.get("tools"),
                skills=fm.get("skills") or [],
                extra_keys=fm.get("extra_keys") or [],
            ),
            body=doc.body,
            sections=doc.sections,
            managed_blocks=doc.managed_blocks,
            warnings=doc.warnings,
        )

    @router.get("/catalog", response_model=CatalogOut)
    def catalog() -> CatalogOut:
        return CatalogOut.model_validate(load_catalog())

    @router.post("/agents/{agent_id}/validate", response_model=ValidateOut)
    async def validate_agent(agent_id: str, draft: DraftIn) -> ValidateOut:
        doc = await run_blocking(state.editor.read, agent_id)
        plan = await run_blocking(state.editor.plan, agent_id, _minimal_edit(draft, doc))
        return ValidateOut(
            ok=not plan.errors, errors=plan.errors, warnings=plan.warnings, rendered_file=plan.rendered_file
        )

    @router.post("/agents/{agent_id}/diff", response_model=DiffOut)
    async def diff_agent(agent_id: str, draft: DiffIn) -> DiffOut:
        doc = await run_blocking(state.editor.read, agent_id)
        plan = await run_blocking(state.editor.plan, agent_id, _minimal_edit(draft, doc), draft.against)
        return DiffOut(
            changes=plan.changes,
            hunks=plan.hunks,
            risks=[RiskOut(**r) for r in plan.risks],
            needs_confirmation=plan.needs_confirmation,
        )

    @router.put("/agents/{agent_id}", response_model=SaveOut)
    async def save_agent(agent_id: str, draft: SaveIn) -> SaveOut:
        editor = state.editor
        doc = await run_blocking(editor.read, agent_id)
        old_path = _resource_path(state, agent_id)
        base_hash = draft.base_hash.lower()
        try:
            plan = await run_blocking(editor.plan, agent_id, _minimal_edit(draft, doc))
        except ed.InvalidAgent:
            if doc.hash != base_hash:
                # The file changed outside the app and no longer parses: report the conflict.
                announce_conflict(state, agent_id)
                raise ed.Conflict(details={"current_hash": doc.hash}) from None
            raise
        try:
            version = await run_blocking(
                editor.apply, agent_id, plan, base_hash, draft.confirmed_risks,
                "studio", sanitize_note(draft.note), None, draft.typed_name,
            )
        except ed.Conflict as exc:
            announce_conflict(state, agent_id)
            await _attach_current_file(editor, agent_id, exc)
            raise
        _note_own_write(state, agent_id, version.hash)
        await _after_write(state, agent_id, old_path)
        new_id = _new_agent_id(state, agent_id, old_path)
        announce_change(state, agent_id, new_id, version.hash, version.source, version.id)
        return SaveOut(hash=version.hash, version_id=version.id, agent_id=new_id)

    @router.get("/agents/{agent_id}/versions", response_model=list[VersionOut])
    async def list_versions(agent_id: str) -> list[VersionOut]:
        found = await run_blocking(state.editor.list_versions, agent_id)
        return [_version_out(v) for v in found]

    @router.get("/agents/{agent_id}/versions/{vid}", response_model=VersionDetailOut)
    async def get_version(agent_id: str, vid: str) -> VersionDetailOut:
        version, data = await run_blocking(state.editor.get_version, agent_id, vid)
        try:
            content = data.decode("utf-8")
        except UnicodeDecodeError:
            raise ed.InvalidAgent(NOT_UTF8_VERSION) from None
        return VersionDetailOut(meta=_version_out(version), content=content)

    @router.post("/agents/{agent_id}/versions/{vid}/revert", response_model=SaveOut)
    async def revert_version(agent_id: str, vid: str, body: RevertIn) -> SaveOut:
        editor = state.editor
        old_path = _resource_path(state, agent_id)
        try:
            version = await run_blocking(
                editor.revert, agent_id, vid, body.base_hash.lower(), body.confirmed_risks, body.typed_name
            )
        except ed.Conflict as exc:
            announce_conflict(state, agent_id)
            await _attach_current_file(editor, agent_id, exc)
            raise
        _note_own_write(state, agent_id, version.hash)
        await _after_write(state, agent_id, old_path)
        new_id = _new_agent_id(state, agent_id, old_path)
        announce_change(state, agent_id, new_id, version.hash, version.source, version.id)
        return SaveOut(hash=version.hash, version_id=version.id, agent_id=new_id)

    @router.patch("/agents/{agent_id}/versions/{vid}", response_model=OkOut)
    async def label_version(agent_id: str, vid: str, body: LabelIn) -> OkOut:
        await run_blocking(state.editor.label_version, agent_id, vid, body.label)
        return OkOut(ok=True)

    @router.get("/agents/{agent_id}/external", response_model=ExternalOut)
    async def external(agent_id: str, known_hash: str = Query(pattern=HASH_PATTERN)) -> ExternalOut:
        result = await run_blocking(state.editor.check_external, agent_id, known_hash.lower())
        _touch_watch(state, agent_id, known_hash.lower())
        return ExternalOut(changed=bool(result["changed"]), current_hash=result["current_hash"])

    @router.post("/agents/{agent_id}/duplicate", response_model=DuplicateOut)
    async def duplicate_agent(agent_id: str, body: DuplicateIn) -> DuplicateOut:
        new_id = await run_blocking(
            state.editor.duplicate, agent_id, body.scope, body.new_name, body.confirmed_risks, body.typed_name
        )
        invalidate_resources(state)
        new_hash, version_id = await _new_copy_info(state, new_id)
        if new_hash is not None:
            announce_change(state, new_id, new_id, new_hash, "studio", version_id)
        return DuplicateOut(id=new_id)

    @router.get("/agents/{agent_id}/memory", response_model=MemoryOut)
    async def read_memory(agent_id: str) -> MemoryOut:
        doc = await run_blocking(state.editor.read, agent_id)
        block = doc.managed_blocks.get("lessons")
        warnings: list[str] = []
        try:
            get_block(doc.body, "lessons")
        except ed.InvalidAgent as exc:
            warnings.append(exc.message)
        return MemoryOut(
            warnings=warnings,
            lessons=parse_lessons(block),
            block_hash=hashlib.sha256((block or "").encode("utf-8")).hexdigest(),
            hash=doc.hash,
        )

    @router.put(
        "/agents/{agent_id}/memory", response_model=MemorySaveOut, dependencies=[Depends(_memory_precheck)]
    )
    async def save_memory(agent_id: str, body: MemoryIn) -> MemorySaveOut:
        editor = state.editor
        old_path = _resource_path(state, agent_id)
        source = "gym" if (body.ref or "").startswith("gym:") else "studio"
        try:
            version = await run_blocking(
                editor.set_managed_block, agent_id, "lessons", render_lessons(body.lessons),
                body.base_hash.lower(), source, body.ref,
            )
        except ed.Conflict as exc:
            announce_conflict(state, agent_id)
            await _attach_current_file(editor, agent_id, exc)
            raise
        _note_own_write(state, agent_id, version.hash)
        await _after_write(state, agent_id, old_path)
        new_id = _new_agent_id(state, agent_id, old_path)
        announce_change(state, agent_id, new_id, version.hash, version.source, version.id)
        return MemorySaveOut(hash=version.hash, version_id=version.id)

    @router.post("/agents/{agent_id}/test-sessions", response_model=TestSessionOut)
    async def start_test_session(agent_id: str, body: TestSessionIn) -> TestSessionOut:
        if body.confirmed is not True:
            raise CostConfirmationRequired()
        _check_test_capacity(state, agent_id)
        doc = await run_blocking(state.editor.read, agent_id)
        fm = doc.frontmatter
        sent = body.frontmatter
        fields = sent.model_fields_set if sent is not None else set()
        name = sent.name if "name" in fields else fm.get("name")
        description = sent.description if "description" in fields else fm.get("description")
        model = sent.model if "model" in fields else fm.get("model")
        tools = sent.tools if "tools" in fields else fm.get("tools")
        name = _draft_name(name)
        draft_agent = DraftAgent(
            name=name,
            body=body.body if body.body is not None else doc.body,
            model=model or None,
            tools=list(tools) if tools else None,
            description=description or "",
        )
        budget, turns = _test_limits(body.max_budget_usd, body.max_turns)
        # Re-check right before creating: no await between the count and `create`.
        _check_test_capacity(state, agent_id)
        try:
            session = state.sessions.create(
                draft_agent, "chat", None, "ask", max_turns=turns, max_budget_usd=budget
            )
        except SessionError as exc:
            raise ed.InvalidAgent(str(exc)) from None
        session.draft_of = agent_id
        try:
            session.send(body.prompt)
        except BaseException as exc:
            await session.close()  # never leave an orphan paid session running
            if isinstance(exc, SessionError):
                raise ed.InvalidAgent(str(exc)) from None
            raise
        return TestSessionOut(
            session_id=session.id,
            max_budget_usd=session.max_budget_usd,
            max_turns=session.max_turns,
            tools=effective_tools(draft_agent.tools, load_catalog()),
            draft=True,
            model=session.effective_model(),
        )

    @router.get("/skills", response_model=list[SkillOut])
    async def list_skills(
        q: str | None = Query(default=None, max_length=MAX_SKILL_QUERY),
        source: str = Query(default="installed", max_length=40),
    ) -> list[SkillOut]:
        if source != "installed":
            raise ed.InvalidAgent(SKILL_SOURCE_MESSAGE)
        return await run_blocking(_installed_skills, state, q)

    async def _appearance_target(agent_id: str) -> Any:
        found = next((r for r in await run_blocking(state.resources) if r.id == agent_id), None)
        if found is None:
            raise ed.NotFound()
        if found.kind != "agent":
            raise ed.InvalidAgent(APPEARANCE_ONLY_AGENTS)
        return found

    async def _appearance_out(resource: Any) -> AppearanceOut:
        stored = await run_blocking(read_appearance, state.settings, resource)
        derived = archetype_for(resource.name)
        return AppearanceOut(
            archetype=stored["archetype"] if stored else derived,
            derived=derived,
            overridden=stored is not None,
            options=[AppearanceOption(id=a, label=ARCHETYPE_LABELS[a]) for a in ARCHETYPES],
        )

    @router.get("/agents/{agent_id}/appearance", response_model=AppearanceOut)
    async def get_appearance(agent_id: str) -> AppearanceOut:
        return await _appearance_out(await _appearance_target(agent_id))

    # The choice is stored in the data folder, never in the agent file, so plugin agents can have one too.
    @router.put("/agents/{agent_id}/appearance", response_model=AppearanceOut)
    async def put_appearance(agent_id: str, body: AppearanceIn) -> AppearanceOut:
        resource = await _appearance_target(agent_id)
        if body.archetype is None:
            await run_blocking(clear_appearance, state.settings, resource)
        else:
            if body.archetype not in ARCHETYPES:
                raise ed.InvalidAgent(INVALID_APPEARANCE)
            await run_blocking(write_appearance, state.settings, resource, body.archetype)
        invalidate_resources(state)
        out = await _appearance_out(resource)
        state.hub.publish({"topic": "agent.appearance", "id": agent_id, "archetype": out.archetype})
        return out

    # A6: add further studio routes here (the router already enforces the 1 MB request limit).
    return router


def register(app: FastAPI, state: Any) -> None:
    """Mirror of terminal_ws.register: needs `state.settings` and `state.editor`."""
    s = state.settings
    install_error_handlers(app, roots=[s.project_dir, s.claude_home, s.data_dir])
    app.include_router(build_router(state))
