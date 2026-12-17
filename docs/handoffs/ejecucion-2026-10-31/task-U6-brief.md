# Brief: Task U6 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### U6. Pestaña Instrucciones
- **Crear:** `Instrucciones.tsx`: tarjetas Rol, Reglas, Formato de salida, Límites, Funciones, Otras secciones y modo "Texto libre"; contador de tamaño.
- **Prueba primero:** `Instrucciones.test.tsx`: editar una tarjeta cambia solo su sección en el cuerpo; cuerpo sin estructura abre en texto libre.
- **Verificar:** `npm test`.
- **Depende de:** U3.

