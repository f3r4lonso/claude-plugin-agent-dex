# Brief: Task M7 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### M7. Versiones y copias de seguridad
- **Crear:** `versions.py`: `agent_key(resource, settings)`, `snapshot(key, content, meta)` (escribe `.md` + `.json`, relee y compara hash), `list`, `get`, `label`, `prune` (30 días, últimas 50, marcadas e inicial).
- **Prueba primero:** `test_agent_editor_versions.py`: la copia coincide por hash; si la escritura de la copia falla (simulada con una ruta de solo lectura o un parche) se lanza `BackupFailed`; la poda conserva inicial y marcadas; la clave no cambia al renombrar `name`; carpeta bajo `data_dir/versions/` y nunca fuera.
- **Verificar:** `uv run pytest tests/test_agent_editor_versions.py -q`.
- **Hecho cuando:** ninguna operación de poda puede dejar un agente sin su versión inicial.
- **Depende de:** M2.

