# Brief: Task M4 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### M4. Edición por bloques de campos
- **Crear:** en `frontmatter.py`, `set_fields(parts, changes)`: solo reemplaza, añade o elimina los bloques de las claves cambiadas (`name`, `description`, `model`, `color`, `tools`, `skills`); formatea `tools` como en el archivo original (cadena con comas o lista) y cita valores que lo necesiten.
- **Prueba primero:** `test_agent_editor_fields.py`: cambiar un campo no altera ninguna otra línea; añadir una clave nueva va al final del frontmatter; eliminar `tools` quita solo ese bloque; valores con `:` o `#` se citan; el resultado se vuelve a leer con `yaml.safe_load` y da lo esperado.
- **Verificar:** `uv run pytest tests/test_agent_editor_fields.py -q`.
- **Hecho cuando:** el diff de cualquier edición toca únicamente las líneas del campo.
- **Depende de:** M3.

