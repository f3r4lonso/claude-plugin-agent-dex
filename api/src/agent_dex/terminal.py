"""Pseudo-terminals for the web console: the user's shell (PowerShell on Windows) or Claude Code.

Only reachable through the token-protected local WebSocket. Windows uses ConPTY
through pywinpty; Linux and macOS use the standard library `pty`.
"""

from __future__ import annotations

import os
import shutil
import sys
from pathlib import Path

MAX_TERMINALS = 8
KINDS = ("shell", "claude")


class TerminalError(Exception):
    pass


def find_claude() -> str:
    path = shutil.which("claude")
    if not path:
        raise TerminalError("No se encontró el comando `claude`. Instala Claude Code y reinicia el servicio.")
    return path


def find_shell() -> list[str]:
    if sys.platform == "win32":
        for name in ("pwsh", "powershell"):
            path = shutil.which(name)
            if path:
                return [path, "-NoLogo"]
        raise TerminalError("No se encontró PowerShell.")
    return [os.environ.get("SHELL") or shutil.which("bash") or "/bin/sh"]


class Pty:
    """Blocking read/write API; callers run `read` in a worker thread."""

    def __init__(self, argv: list[str], cwd: Path, cols: int, rows: int) -> None:
        self._win = sys.platform == "win32"
        self._closed = False
        if self._win:
            from winpty import PtyProcess  # type: ignore[import-not-found]

            self._proc = PtyProcess.spawn(argv, cwd=str(cwd), dimensions=(rows, cols))
        else:
            import fcntl  # noqa: F401
            import pty
            import struct  # noqa: F401
            import termios  # noqa: F401

            pid, fd = pty.fork()
            if pid == 0:  # child
                os.chdir(cwd)
                os.execvp(argv[0], argv)
            self._pid, self._fd = pid, fd
            self.resize(cols, rows)

    def read(self) -> str:
        """Returns text, or "" when the process ended."""
        try:
            if self._win:
                return self._proc.read(65536)
            data = os.read(self._fd, 65536)
            return data.decode("utf-8", errors="replace")
        except (EOFError, OSError):
            return ""

    def write(self, text: str) -> None:
        if self._closed:
            return
        if self._win:
            self._proc.write(text)
        else:
            os.write(self._fd, text.encode("utf-8"))

    def resize(self, cols: int, rows: int) -> None:
        cols, rows = max(20, min(cols, 500)), max(5, min(rows, 200))
        if self._win:
            self._proc.setwinsize(rows, cols)
        else:
            import fcntl
            import struct
            import termios

            fcntl.ioctl(self._fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))

    def close(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            if self._win:
                self._proc.terminate(force=True)
            else:
                import signal

                os.kill(self._pid, signal.SIGHUP)
                os.close(self._fd)
                os.waitpid(self._pid, 0)
        except (OSError, ChildProcessError):
            pass


def open_terminal(kind: str, cwd: Path, cols: int, rows: int) -> Pty:
    argv = [find_claude()] if kind == "claude" else find_shell()
    return Pty(argv, cwd, cols, rows)
