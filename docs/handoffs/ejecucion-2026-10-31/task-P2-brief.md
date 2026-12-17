# Brief: Task P2 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### P2. Ruta de prueba con topes
- **Crear:** `POST /api/studio/agents/{id}/test-sessions` en `studio_api.py`: exige `confirmed: true`, fuerza topes (`max_budget_usd` ≤ 5, por defecto 0,25; `max_turns` por defecto 5), no escribe archivos.
- **Prueba primero:** `test_studio_api_test.py`: sin `confirmed` 400; topes recortados; el archivo del agente no cambia; sin llamadas reales (usa el cliente simulado).
- **Verificar:** `uv run pytest tests/test_studio_api_test.py -q`.
- **Depende de:** P1, A4.

