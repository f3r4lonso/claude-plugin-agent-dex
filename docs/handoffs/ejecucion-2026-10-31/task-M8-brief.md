# Brief: Task M8 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### M8. Escritura atómica con hash base y bloqueo
- **Crear:** `agent_editor.py`: `plan`, `apply`, `revert`, `check_external`, `duplicate`, `set_managed_block`. `apply`: bloqueo por ruta → releer hash → `Conflict` si difiere (archivando antes una versión `external`) → `snapshot` de lo actual → escribir temporal + `fsync` + `os.replace` (3 reintentos) → releer y comprobar → registrar versión nueva.
- **Prueba primero:** `test_agent_editor_apply.py`: guarda y crea versión; conflicto no modifica el archivo; fallo de copia no modifica el archivo; fallo de reemplazo (parche) deja el original intacto y borra el temporal; plugin lanza `ReadOnly`; falta de confirmación lanza `ConfirmationRequired`; revertir deja el archivo byte a byte igual a la versión; origen `gym` solo puede `set_managed_block`; duplicar un plugin crea copia editable en el alcance pedido; dos `apply` simultáneos con el mismo hash base: uno gana, otro `Conflict`.
- **Verificar:** `uv run pytest tests/test_agent_editor_apply.py -q`.
- **Hecho cuando:** todas las garantías de la tabla 4.1 del diseño tienen prueba.
- **Depende de:** M5, M6, M7.

