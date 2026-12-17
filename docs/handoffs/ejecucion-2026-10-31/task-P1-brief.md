# Brief: Task P1 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### P1. Sesión con agente en memoria
- **Modificar:** `sessions.py` para aceptar una definición de agente en memoria (`DraftAgent`: nombre, cuerpo, modelo, herramientas) además de un `Resource`; las herramientas efectivas son borrador ∩ solo lectura. Para chat normal, aplicar la misma intersección con `tools` del archivo (cambio de comportamiento: se anota en el registro de cambios).
- **Prueba primero:** ampliar `test_sessions.py` con `FakeClient`: el prompt del sistema usa el cuerpo del borrador; una herramienta fuera de la lista se deniega; sin `tools` se aplica solo lectura.
- **Verificar:** `uv run pytest tests/test_sessions.py -q`.
- **Depende de:** M9.

