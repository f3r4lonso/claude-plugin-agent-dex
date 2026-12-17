# Brief: Task T0 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### T0. Verificar el formato vigente de agentes y skills de Claude Code
- **Archivos:** crear `api/src/agent_dex/data/studio_catalog.json` (herramientas, modelos, colores, modos de permiso, fecha de verificación) y actualizar `docs/compatibility.md` con la fecha y las fuentes.
- **Pasos:** leer la documentación oficial vigente de subagentes y skills (nombres de campo, formato de `tools`, `skills`, `model`, `color`, `permissionMode`, `disallowedTools`, `hooks`, `mcpServers`, reglas de `name`, precedencia entre alcances); comparar con los agentes reales de `~/.claude/agents` (solo lectura de campos). Marcar en el catálogo cada campo como `verified` o `observed_only`.
- **Prueba:** `api/tests/test_studio_catalog.py`: el JSON se carga, cada herramienta tiene `risk` en español y `grants` (`none`, `files`, `commands`, `network`, `external`).
- **Verificar:** `cd api && uv run pytest tests/test_studio_catalog.py -q`.
- **Hecho cuando:** el catálogo existe, tiene fecha, y los campos del diseño marcados (V) quedan resueltos o se baja su alcance; `compatibility.md` actualizado.

