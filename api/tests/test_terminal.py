import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from agent_dex import terminal
from agent_dex.main import create_app

from .conftest import HOST, TOKEN


def test_missing_claude_gives_a_clear_message(monkeypatch):
    monkeypatch.setattr(terminal.shutil, "which", lambda _name: None)
    with pytest.raises(terminal.TerminalError, match="claude"):
        terminal.find_claude()


def test_terminal_websocket_requires_the_token(settings):
    c = TestClient(create_app(settings, TOKEN, static_dir=None), headers=HOST)
    with pytest.raises(WebSocketDisconnect), c.websocket_connect("/ws/terminal"):
        pass


def test_terminal_reports_missing_claude_over_the_socket(settings, monkeypatch):
    monkeypatch.setattr(terminal.shutil, "which", lambda _name: None)
    c = TestClient(create_app(settings, TOKEN, static_dir=None), headers=HOST)
    with c.websocket_connect(f"/ws/terminal?t={TOKEN}&kind=claude") as ws:
        assert "claude" in ws.receive_text()


def test_default_shell_on_windows_is_powershell(monkeypatch):
    monkeypatch.setattr(terminal.sys, "platform", "win32")
    monkeypatch.setattr(terminal.shutil, "which", lambda name: f"C:/x/{name}.exe" if name == "pwsh" else None)
    assert terminal.find_shell() == ["C:/x/pwsh.exe", "-NoLogo"]
