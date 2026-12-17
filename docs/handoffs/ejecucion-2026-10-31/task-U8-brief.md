# Brief: Task U8 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### U8. Guardar, conflicto y archivo en uso
- **Modificar:** `Estudio.tsx` para el flujo Guardar → diff → riesgos → `PUT`; banner de conflicto con tres opciones; mensajes de archivo en uso y copia fallida; aviso al salir con cambios.
- **Prueba primero:** `Estudio.guardar.test.tsx` con API simulada: éxito, 409 (borrador intacto y botón copiar), 423, 500 `backup_failed`.
- **Verificar:** `npm test`.
- **Depende de:** U7, A5.

