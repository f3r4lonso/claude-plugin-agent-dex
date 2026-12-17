# Brief: Task U3 (docs/estudio-plan.md)

Design reference: docs/estudio-diseno.md. Unified spec (binding on conflicts): docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

### U3. Esqueleto de la pantalla y ruta
- **Crear:** `Estudio.tsx` con pestañas accesibles (`role="tablist"`), cabecera de estado, barra inferior y panel **El archivo resultante** (`ArchivoResultante.tsx`, solo lectura); agregar ruta `#/estudio/:id` y enlace desde la ficha.
- **Prueba primero:** `Estudio.test.tsx`: renderiza cargando, vacío, error y solo lectura con los textos de 7; navegación por teclado entre pestañas.
- **Verificar:** `npm test` y `npm run build`.
- **Depende de:** U2.

