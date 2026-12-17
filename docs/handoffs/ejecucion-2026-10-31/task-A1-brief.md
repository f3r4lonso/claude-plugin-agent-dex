# Brief: Task A1 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### A1. Router y esquemas
- **Crear:** `studio_api.py` con el `APIRouter` bajo `/api/studio`, modelos Pydantic de entrada y salida, y un traductor de excepciones del motor a códigos HTTP (403, 404, 409, 413, 422, 423, 428, 500) con cuerpo `{code, message, details}`; incluirlo en `create_app`.
- **Prueba primero:** `test_studio_api_errors.py` con `TestClient`: cada excepción da el código y el `code` esperados; sin token da 401 y con Host inválido 403 (reutiliza `LocalGuard`).
- **Verificar:** `uv run pytest tests/test_studio_api_errors.py -q`.
- **Hecho cuando:** ninguna respuesta de error contiene rutas absolutas (solo `display_path` con `~`).
- **Depende de:** M9.

