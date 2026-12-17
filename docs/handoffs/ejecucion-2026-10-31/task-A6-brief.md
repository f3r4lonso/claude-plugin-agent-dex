# Brief: Task A6 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### A6. Memoria (contrato del Gimnasio) y eventos
- **Rutas:** `GET/PUT .../memory`; emitir `agent.changed`, `agent.external_change` y `agent.conflict` por el hub; tarea ligera de comprobación cada 3 s solo de agentes abiertos (se registra al hacer `GET` del agente y caduca a los 60 s sin actividad).
- **Prueba primero:** `test_studio_api_memory.py`: el origen `gym` cambia solo el bloque (comprobado comparando el resto del archivo); un intento de cambiar frontmatter por esta vía da 403 `forbidden_for_source`; `PUT` crea versión con `ref`; los eventos llegan por el WebSocket de prueba.
- **Verificar:** `uv run pytest tests/test_studio_api_memory.py -q`, luego `uv run pytest -q`.
- **Hecho cuando:** el equipo del Gimnasio puede trabajar contra estas rutas y contra `set_managed_block` sin otra vía de escritura.
- **Depende de:** A5.

