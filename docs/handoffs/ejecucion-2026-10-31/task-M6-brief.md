# Brief: Task M6 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### M6. Validación y riesgos
- **Crear:** `risk.py` y `validate(doc, siblings, catalog)`: reglas de 3.6 y tabla de riesgos de 3.9; `risks_between(old, new)` devuelve riesgos solo cuando se **amplía** poder (incluye quitar `tools`, subir de modo de permiso, añadir hooks o MCP, skills con scripts).
- **Prueba primero:** `test_agent_editor_validate.py`: nombre duplicado, nombre inválido, herramienta desconocida con sugerencia, secreto detectado (patrones genéricos, sin claves reales), cada fila de riesgo, y que reducir poder no genera riesgos.
- **Verificar:** `uv run pytest tests/test_agent_editor_validate.py -q`.
- **Hecho cuando:** cada fila de las tablas 3.6 y 3.9 del diseño tiene al menos una prueba.
- **Depende de:** M4, T0.

