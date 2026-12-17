# Brief: Task M3 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### M3. Lectura sin pérdida (parseo de frontmatter y cuerpo)
- **Crear:** `frontmatter.py`: `split(text)` devuelve `{bom, eol, front_blocks[], body, trailing}` donde `front_blocks` es una lista ordenada de bloques por clave de primer nivel (texto original, comentarios incluidos); `render(parts)` los une.
- **Prueba primero:** `test_agent_editor_roundtrip.py`: para cada texto de ejemplo (LF, CRLF, BOM, comentarios YAML, claves desconocidas, listas multilínea, sin frontmatter, frontmatter inválido) `render(split(t)) == t` byte a byte.
- **Verificar:** `uv run pytest tests/test_agent_editor_roundtrip.py -q`.
- **Hecho cuando:** ida y vuelta idéntica en todos los casos, incluidos agentes reales copiados como fixtures anónimas (sin datos personales).
- **Depende de:** M1.

