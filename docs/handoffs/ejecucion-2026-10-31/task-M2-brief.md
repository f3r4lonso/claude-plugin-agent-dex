# Brief: Task M2 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### M2. Rutas seguras
- **Crear:** `paths.py`: `allowed_roots(settings)` (usuario y proyecto, solo carpetas `agents`), `resolve_agent_path(resource, settings)` que resuelve enlaces simbólicos y comprueba que queda dentro de una raíz, y `is_editable(resource)` (falso para `plugin`).
- **Prueba primero:** `test_agent_editor_paths.py`: ruta dentro, `..`, enlace simbólico que escapa (se omite si el sistema no permite crear enlaces), plugin = solo lectura, nombre de archivo inválido.
- **Verificar:** `uv run pytest tests/test_agent_editor_paths.py -q`.
- **Hecho cuando:** ninguna entrada del cliente puede producir una ruta fuera de las raíces.
- **Depende de:** M1.

