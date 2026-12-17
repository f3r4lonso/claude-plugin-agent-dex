"""Errors of the agent-file editing engine.

`code` values are stable and match the API error table (docs/estudio-diseno.md, 5.4).
Messages are user-facing Spanish text and never contain absolute paths.
"""

from __future__ import annotations

from typing import Any


class EditorError(Exception):
    code: str = "editor_error"
    message: str = "No se pudo completar la edición del agente."

    def __init__(self, message: str | None = None, details: dict[str, Any] | None = None) -> None:
        self.message = message or type(self).message
        self.details: dict[str, Any] = dict(details) if details else {}
        super().__init__(self.message)


class NotFound(EditorError):
    code = "not_found"
    message = "No se encontró el agente."


class ReadOnly(EditorError):
    code = "read_only"
    message = "Este agente es de solo lectura."


class Conflict(EditorError):
    code = "conflict"
    message = "Este archivo cambió fuera de la app."


class ConfirmationRequired(EditorError):
    code = "confirmation_required"
    message = "Este cambio amplía el poder del agente y necesita tu confirmación."


class InvalidAgent(EditorError):
    code = "invalid"
    message = "El agente no es válido."


class Locked(EditorError):
    code = "locked"
    message = "El archivo está en uso por otro programa."


class BackupFailed(EditorError):
    code = "backup_failed"
    message = "No se pudo guardar la copia previa; no se escribió nada."


class TooLarge(EditorError):
    code = "too_large"
    message = "El archivo o el contenido es demasiado grande."


class PathNotAllowed(EditorError):
    code = "path_not_allowed"
    message = "La ubicación no está permitida."


class NameTaken(EditorError):
    code = "name_taken"
    message = "Ya existe un agente con ese nombre."


class ForbiddenForSource(EditorError):
    code = "forbidden_for_source"
    message = "Este origen no puede hacer ese cambio."
