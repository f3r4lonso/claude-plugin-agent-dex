from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from agent_dex.agent_editor import errors as E
from agent_dex.main import create_app
from agent_dex.studio_api import install_error_handlers

from .conftest import AUTH, HOST, TOKEN

CASES = [
    (E.ReadOnly, 403, "read_only"),
    (E.ForbiddenForSource, 403, "forbidden_for_source"),
    (E.PathNotAllowed, 403, "path_not_allowed"),
    (E.NotFound, 404, "not_found"),
    (E.Conflict, 409, "conflict"),
    (E.NameTaken, 409, "name_taken"),
    (E.TooLarge, 413, "too_large"),
    (E.InvalidAgent, 422, "invalid"),
    (E.Locked, 423, "locked"),
    (E.ConfirmationRequired, 428, "confirmation_required"),
    (E.BackupFailed, 500, "backup_failed"),
    (E.EditorError, 500, "editor_error"),
]


class Body(BaseModel):
    name: str
    count: int


def make_client(tmp_path: Path) -> TestClient:
    app = FastAPI()
    install_error_handlers(app, roots=[tmp_path])

    @app.get("/api/studio/raise/{kind}")
    def raise_kind(kind: str):
        for cls, _, _ in CASES:
            if cls.__name__ == kind:
                raise cls()
        raise AssertionError(kind)

    @app.get("/api/studio/leaky")
    def leaky():
        raise E.InvalidAgent(
            f"Falla en {tmp_path}\\x.md y C:\\Users\\someone\\x.md y /home/someone/x.md",
            {
                "errors": [f"{tmp_path}", "ruta C:\\Users\\someone\\x.md", {"deep": "/home/someone/x.md"}],
                "display_path": "~/.claude/agents/a.md",
                "weird": object(),
            },
        )

    @app.get("/api/studio/cause")
    def cause():
        try:
            raise OSError("no se pudo abrir C:\\Users\\someone\\secret.md")
        except OSError as exc:
            raise E.BackupFailed() from exc

    @app.get("/api/studio/conflict")
    def conflict():
        raise E.Conflict(details={"current_hash": "abc", "current_file": "texto"})

    @app.get("/api/studio/conflict-bare")
    def conflict_bare():
        raise E.Conflict(details={"current_hash": "abc"})

    @app.get("/api/studio/risks")
    def risks():
        raise E.ConfirmationRequired(details={"risks": ["bash", "write"]})

    @app.get("/api/studio/boom")
    def boom():
        raise RuntimeError("fallo interno en C:\\Users\\someone\\x.py")

    @app.post("/api/studio/body")
    def body(b: Body):
        return {"ok": True}

    return TestClient(app, raise_server_exceptions=False)


@pytest.mark.parametrize(("cls", "status", "code"), CASES)
def test_each_exception_maps_to_status_and_code(tmp_path, cls, status, code):
    r = make_client(tmp_path).get(f"/api/studio/raise/{cls.__name__}")
    assert r.status_code == status
    body = r.json()
    assert body["code"] == code
    assert isinstance(body["message"], str) and body["message"]
    assert isinstance(body["details"], dict)


def test_base_editor_error_message_is_generic(tmp_path):
    class Odd(E.EditorError):
        pass

    app = FastAPI()
    install_error_handlers(app)

    @app.get("/api/studio/odd")
    def odd():
        raise E.EditorError(f"interno {tmp_path}")

    r = TestClient(app, raise_server_exceptions=False).get("/api/studio/odd")
    assert r.status_code == 500
    assert str(tmp_path) not in r.text
    assert r.json()["code"] == "editor_error"


def test_conflict_details(tmp_path):
    c = make_client(tmp_path)
    body = c.get("/api/studio/conflict").json()
    assert body["details"] == {"current_hash": "abc", "current_file": "texto"}
    bare = c.get("/api/studio/conflict-bare").json()
    assert bare["details"] == {"current_hash": "abc"}


def test_confirmation_required_carries_risks(tmp_path):
    r = make_client(tmp_path).get("/api/studio/risks")
    assert r.status_code == 428
    assert r.json()["details"]["risks"] == ["bash", "write"]


def test_details_and_message_are_sanitised(tmp_path):
    r = make_client(tmp_path).get("/api/studio/leaky")
    assert r.status_code == 422
    text = r.text
    for leaked in (str(tmp_path), "someone", "C:\\\\Users", "/home/"):
        assert leaked not in text
    assert r.json()["details"]["display_path"] == "~/.claude/agents/a.md"
    assert isinstance(r.json()["details"]["weird"], str)


def test_cause_is_not_leaked(tmp_path):
    r = make_client(tmp_path).get("/api/studio/cause")
    assert r.status_code == 500
    assert "secret" not in r.text and "someone" not in r.text


def test_unexpected_exception_is_internal_without_traceback(tmp_path):
    r = make_client(tmp_path).get("/api/studio/boom")
    assert r.status_code == 500
    assert r.json() == {"code": "internal", "message": "Algo falló en el servidor.", "details": {}}
    assert "Traceback" not in r.text and "someone" not in r.text


def test_validation_error_is_422_invalid_without_echo(tmp_path):
    r = make_client(tmp_path).post("/api/studio/body", json={"name": "SECRETVALUE-123", "count": "nope"})
    assert r.status_code == 422
    body = r.json()
    assert body["code"] == "invalid"
    assert "SECRETVALUE" not in r.text and "nope" not in r.text


def test_validation_error_outside_studio_keeps_default(tmp_path):
    app = FastAPI()
    install_error_handlers(app)

    @app.post("/other")
    def other(b: Body):
        return {}

    r = TestClient(app).post("/other", json={})
    assert r.status_code == 422
    assert "detail" in r.json()


# ---- real app: LocalGuard covers the studio router -------------------------


def real(settings):
    return TestClient(create_app(settings, TOKEN, static_dir=None))


def test_studio_health_requires_token(settings):
    c = real(settings)
    assert c.get("/api/studio/health", headers=HOST).status_code == 401
    assert c.get("/api/studio/health", headers={**HOST, "Authorization": "Bearer nope"}).status_code == 401


def test_studio_health_rejects_bad_host_and_origin(settings):
    c = real(settings)
    bad_host = {"Authorization": f"Bearer {TOKEN}", "Host": "evil.example:8771"}
    assert c.get("/api/studio/health", headers=bad_host).status_code == 403
    assert c.get("/api/studio/health", headers={**AUTH, "Origin": "https://evil.example"}).status_code == 403


def test_studio_health_ok(settings):
    r = real(settings).get("/api/studio/health", headers=AUTH)
    assert r.status_code == 200
    assert r.json() == {"ok": True, "editor": True}


def test_invalidate_resources_clears_cache(settings):
    from agent_dex.studio_api import invalidate_resources

    class S:
        _cache = (1.0, [])

    s = S()
    invalidate_resources(s)
    assert s._cache is None



# ---- fix round 1: over-scrubbing of path-looking text ----------------------

LEAKS = [
    ("\\\\?\\UNC\\srv\\sh\\x", ["srv", "sh\\x"]),
    ("\\\\?\\C:\\x\\y", ["x\\y", "?"]),
    ("C:\\Program Files\\My App\\x.md", ["Program", "Files", "My App", "x.md"]),
    ("\\\\srv\\my share\\x", ["srv", "my share", "share"]),
    ("error:C:\\Program Files\\My App\\x.md:12 más texto", ["Program", "Files", "My App", "x.md"]),
    ("c:/Users/someone/My Docs/x.md", ["someone", "My Docs", "x.md"]),
    ("D:x.md", ["x.md"]),
    ("/home/someone/My Docs/x.md", ["someone", "My Docs", "x.md"]),
    ("/Users/someone/y", ["someone"]),
    ("//srv/share/x", ["srv", "share"]),
]


def leak_client(tmp_path):
    app = FastAPI()
    install_error_handlers(app, roots=[tmp_path])

    @app.get("/api/studio/msg")
    def msg(m: str, dp: str = "a.md"):
        raise E.InvalidAgent(m, {"x": [m], "display_path": dp, "current_file": m})

    @app.post("/api/studio/big")
    def big(payload: dict):
        raise E.InvalidAgent(payload["m"], {"x": [payload["m"]], "current_file": payload["m"]})

    return TestClient(app, raise_server_exceptions=False)


@pytest.mark.parametrize(("text", "forbidden"), LEAKS)
def test_path_forms_leave_no_fragment(tmp_path, text, forbidden):
    r = leak_client(tmp_path).get("/api/studio/msg", params={"m": f"Falla en {text}"})
    body = r.json()
    for s in (body["message"], body["details"]["x"][0]):
        assert "<ruta>" in s
        for frag in forbidden:
            assert frag not in s, (frag, s)
    # file text under current_file stays verbatim
    assert body["details"]["current_file"] == f"Falla en {text}"


def test_error_prefix_and_trailing_text_are_sensible(tmp_path):
    m = "error:C:\\Program Files\\My App\\x.md:12 más texto"
    r = leak_client(tmp_path).get("/api/studio/msg", params={"m": m})
    assert r.json()["message"] == "error:<ruta>"


def test_two_paths_in_one_message(tmp_path):
    m = 'Copia "C:\\Users\\a b\\x.md" a (/home/c d/y.md) listo'
    msg = leak_client(tmp_path).get("/api/studio/msg", params={"m": m}).json()["message"]
    assert msg == 'Copia "<ruta>" a (<ruta>) listo'


def test_long_strings_are_capped_but_current_file_is_not(tmp_path):
    big = "a" * 100_000
    body = leak_client(tmp_path).post("/api/studio/big", json={"m": big}).json()
    assert len(body["message"]) == 2001 and body["message"].endswith("…")
    assert len(body["details"]["x"][0]) == 2001
    assert len(body["details"]["current_file"]) == 100_000


@pytest.mark.parametrize("dp", ["~/x.md", "<project>/.claude/agents/a.md", "a.md"])
def test_display_path_values_pass_through(tmp_path, dp):
    r = leak_client(tmp_path).get("/api/studio/msg", params={"m": "x", "dp": dp})
    assert r.json()["details"]["display_path"] == dp


@pytest.mark.parametrize("dp", ["C:\\Users\\someone\\a.md", "/home/someone/a.md", "\\\\srv\\sh\\a.md"])
def test_absolute_display_path_is_scrubbed(tmp_path, dp):
    r = leak_client(tmp_path).get("/api/studio/msg", params={"m": "x", "dp": dp})
    assert r.json()["details"]["display_path"] == "<ruta>"
