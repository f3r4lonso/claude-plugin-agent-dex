"""WebSocket bridge between a web console tab and a pseudo-terminal."""

from __future__ import annotations

import asyncio
import json
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from .config import MAX_MESSAGE_CHARS
from .terminal import KINDS, MAX_TERMINALS, TerminalError, open_terminal

NL = chr(13) + chr(10)


def _dimension(raw: str | None, default: int) -> int:
    return int(raw) if raw and raw.isdigit() else default


def register(app: FastAPI, state: Any) -> None:
    """`state` needs `.settings` and an integer `.terminals`."""

    @app.websocket("/ws/terminal")
    async def terminal_ws(socket: WebSocket) -> None:
        # One process per connection (a console tab); closing the socket ends it.
        await socket.accept()
        if state.terminals >= MAX_TERMINALS:
            await socket.send_text(NL + "Demasiadas consolas abiertas. Cierra alguna." + NL)
            await socket.close()
            return
        cols = _dimension(socket.query_params.get("cols"), 100)
        rows = _dimension(socket.query_params.get("rows"), 30)
        kind = socket.query_params.get("kind", "shell")
        if kind not in KINDS:
            kind = "shell"
        try:
            pty = await asyncio.to_thread(open_terminal, kind, state.settings.project_dir, cols, rows)
        except (TerminalError, OSError, ImportError) as exc:
            await socket.send_text(NL + str(exc) + NL)
            await socket.close()
            return
        state.terminals += 1

        async def pump_out() -> None:
            while True:
                chunk = await asyncio.to_thread(pty.read)
                if not chunk:
                    break
                await socket.send_text(chunk)
            await socket.send_text(NL + "[La sesión terminó. Usa Reiniciar o cierra la pestaña.]" + NL)

        out_task = asyncio.create_task(pump_out())
        try:
            while True:
                msg = json.loads(await socket.receive_text())
                if msg.get("type") == "input" and isinstance(msg.get("data"), str):
                    await asyncio.to_thread(pty.write, msg["data"][:MAX_MESSAGE_CHARS])
                elif msg.get("type") == "resize":
                    await asyncio.to_thread(pty.resize, int(msg["cols"]), int(msg["rows"]))
        except (WebSocketDisconnect, RuntimeError, ValueError, KeyError, TypeError):
            pass
        finally:
            state.terminals -= 1
            await asyncio.to_thread(pty.close)
            out_task.cancel()
