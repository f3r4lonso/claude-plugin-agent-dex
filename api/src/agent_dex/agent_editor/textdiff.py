"""Unified diff lines and plain-Spanish change phrases between two agent versions."""

from __future__ import annotations

import difflib

from agent_dex.agent_editor.docmodel import lessons_and_rest
from agent_dex.agent_editor.types import Draft


def hunks(old_text: str, new_text: str) -> list[str]:
    return list(
        difflib.unified_diff(
            old_text.splitlines(), new_text.splitlines(), "antes", "después", lineterm=""
        )
    )


def _model(value: str | None) -> str:
    return "heredar" if not value or value == "inherit" else value


def _added(old: list[str], new: list[str]) -> list[str]:
    return [x for x in new if x not in old]


def change_phrases(old: Draft, new: Draft, old_head: str, new_head: str) -> list[str]:
    """Spanish phrases describing what changed. `*_head` is the raw text before the body."""
    out: list[str] = []
    if old.name != new.name:
        out.append(f"Cambió el nombre: {old.name or '(sin nombre)'} → {new.name or '(sin nombre)'}")
    if old.description != new.description:
        out.append("Cambió la descripción")
    if old.model != new.model:
        out.append(f"Cambió el modelo: {_model(old.model)} → {_model(new.model)}")
    if old.color != new.color:
        out.append(f"Cambió el color: {old.color or 'ninguno'} → {new.color or 'ninguno'}")
    old_tools = old.tools or None  # an empty list inherits everything, like an absent one
    new_tools = new.tools or None
    if old.tools != new.tools:
        if old_tools is None and new_tools is not None:
            out.append("Limitaste las herramientas a: " + ", ".join(str(t) for t in new_tools))
        elif new_tools is None and old_tools is not None:
            out.append("Quitaste la lista de herramientas: podrá usar todas")
        elif old_tools is not None and new_tools is not None:
            out += [f"Añadiste la herramienta {t}" for t in _added(old_tools, new_tools)]
            out += [f"Quitaste la herramienta {t}" for t in _added(new_tools, old_tools)]
    out += [f"Añadiste la skill {s}" for s in _added(old.skills, new.skills)]
    out += [f"Quitaste la skill {s}" for s in _added(new.skills, old.skills)]
    if old.permission_mode != new.permission_mode:
        out.append(
            "Cambió el modo de permisos: "
            f"{old.permission_mode or 'predeterminado'} → {new.permission_mode or 'predeterminado'}"
        )
    if old.disallowed_tools != new.disallowed_tools:
        out.append("Cambiaron las herramientas prohibidas")
    form = ("permissionMode", "disallowedTools")
    old_extra = [k for k in old.extra_keys if k not in form]
    new_extra = [k for k in new.extra_keys if k not in form]
    out += [f"Añadiste la clave avanzada {k}" for k in _added(old_extra, new_extra)]
    out += [f"Quitaste la clave avanzada {k}" for k in _added(new_extra, old_extra)]
    if not out and old_head != new_head:
        out.append("Cambió el encabezado del archivo")
    old_lessons, old_rest = lessons_and_rest(old.body)
    new_lessons, new_rest = lessons_and_rest(new.body)
    if old_rest != new_rest:
        out.append("Cambiaron las instrucciones")
    if old_lessons != new_lessons:
        out.append("Cambiaron las lecciones")
    return out
