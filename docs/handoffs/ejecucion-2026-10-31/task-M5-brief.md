# Brief: Task M5 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### M5. Secciones del cuerpo y bloque gestionado
- **Crear:** `body.py` (o dentro de `frontmatter.py`): `split_sections(body)` por títulos `##` con alias en español e inglés; `join_sections`; `get_block/set_block(body, "lessons", text)` con marcas `agent-dex:lessons:start/end`.
- **Prueba primero:** `test_agent_editor_body.py`: ida y vuelta idéntica; secciones desconocidas se conservan en su sitio; `set_block` crea el bloque si no existe, lo reemplaza si existe y no toca nada fuera; marcas dañadas (falta el final) producen error, no pérdida.
- **Verificar:** `uv run pytest tests/test_agent_editor_body.py -q`.
- **Hecho cuando:** cuerpos sin estructura se devuelven como "texto libre" sin cambios.
- **Depende de:** M3.

