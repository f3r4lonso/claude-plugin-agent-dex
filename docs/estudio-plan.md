# Estudio: plan de implementación

> Complementado por `docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md`; donde se contradicen, manda ese

> Complementa `estudio-diseno.md` (léelo primero). Alcance de este plan: **MVP** del Estudio (secciones 10 y 11 del diseño). La versión completa se lista al final como fase posterior. Este documento sí es técnico.

## Reglas para todas las tareas

- Pruebas primero: se escribe la prueba, se ve fallar, se implementa, se ve pasar.
- Código y comentarios en inglés; textos de interfaz en español; sin claves ni modelos reales en pruebas (se usa `FakeClient` de `api/tests/conftest.py`).
- Cada tarea dura 2–10 minutos de trabajo y deja la suite en verde. Una tarea = un cambio revisable (no se hace commit hasta que el propietario lo pida).
- Comandos (desde la raíz del repo): API `cd api && uv run pytest tests/<archivo> -q` y `uv run ruff check .`; UI `cd web && npm test` y `npm run build`. Si algún comando difiere del real, se corrige aquí.
- Las pruebas del motor usan carpetas temporales (`tmp_path`) y la fixture `settings`; nunca tocan `~/.claude` ni `~/.agent-dex` reales.

## Mapa de dependencias

```text
T0 ─► M1 ─► M2 ─► M3 ─► M4 ─► M5 ─► M6 ─► M7 ─► M8 ─► M9 ─► A1 ─► A2 ─► A3 ─► A4 ─► A5 ─► A6
                                                         │
                                  U1 ─► U2 ─► U3 ─► U4 ─► U5 ─► U6 ─► U7 ─► U8 ─► U9 ─► U10
                                  (empieza tras A3)                             │
                                                                   P1 ─► P2 ─► P3 (tras A6 y U3)
                                                                   K1 ─► K2 ─► K3 (skills, tras U3)
                                                                   X1 ─► X2 (apariencia, tras U3)
                                                                   F1 ─► F2 (cierre; todo lo anterior)
```

Bloques: **T0** verificación; **M** motor; **A** API; **U** pantalla; **P** chat de prueba; **K** skills; **X** apariencia; **F** cierre.

## Bloque T0: verificar formatos (obligatorio antes de codificar)

### T0. Verificar el formato vigente de agentes y skills de Claude Code
- **Archivos:** crear `api/src/agent_dex/data/studio_catalog.json` (herramientas, modelos, colores, modos de permiso, fecha de verificación) y actualizar `docs/compatibility.md` con la fecha y las fuentes.
- **Pasos:** leer la documentación oficial vigente de subagentes y skills (nombres de campo, formato de `tools`, `skills`, `model`, `color`, `permissionMode`, `disallowedTools`, `hooks`, `mcpServers`, reglas de `name`, precedencia entre alcances); comparar con los agentes reales de `~/.claude/agents` (solo lectura de campos). Marcar en el catálogo cada campo como `verified` o `observed_only`.
- **Prueba:** `api/tests/test_studio_catalog.py`: el JSON se carga, cada herramienta tiene `risk` en español y `grants` (`none`, `files`, `commands`, `network`, `external`).
- **Verificar:** `cd api && uv run pytest tests/test_studio_catalog.py -q`.
- **Hecho cuando:** el catálogo existe, tiene fecha, y los campos del diseño marcados (V) quedan resueltos o se baja su alcance; `compatibility.md` actualizado.

## Bloque M: motor de edición (`api/src/agent_dex/agent_editor.py`)

Archivos nuevos: `agent_editor.py` y, si crece, el paquete `agent_editor/` con `frontmatter.py`, `versions.py`, `risk.py`, `paths.py`. Pruebas en `api/tests/test_agent_editor_*.py`. No se modifica `discovery.py` salvo la tarea M9.

### M1. Errores y tipos
- **Crear:** `agent_editor.py` con las excepciones (`NotFound`, `ReadOnly`, `Conflict`, `ConfirmationRequired`, `InvalidAgent`, `Locked`, `BackupFailed`, `TooLarge`, `PathNotAllowed`, `NameTaken`, `ForbiddenForSource`) y dataclasses `AgentDoc`, `EditPlan`, `Version`.
- **Prueba primero:** `test_agent_editor_types.py`: cada excepción lleva un `code` estable y un mensaje en español.
- **Verificar:** `uv run pytest tests/test_agent_editor_types.py -q`.
- **Hecho cuando:** los códigos coinciden con los de la API del diseño (5.4).
- **Depende de:** T0.

### M2. Rutas seguras
- **Crear:** `paths.py`: `allowed_roots(settings)` (usuario y proyecto, solo carpetas `agents`), `resolve_agent_path(resource, settings)` que resuelve enlaces simbólicos y comprueba que queda dentro de una raíz, y `is_editable(resource)` (falso para `plugin`).
- **Prueba primero:** `test_agent_editor_paths.py`: ruta dentro, `..`, enlace simbólico que escapa (se omite si el sistema no permite crear enlaces), plugin = solo lectura, nombre de archivo inválido.
- **Verificar:** `uv run pytest tests/test_agent_editor_paths.py -q`.
- **Hecho cuando:** ninguna entrada del cliente puede producir una ruta fuera de las raíces.
- **Depende de:** M1.

### M3. Lectura sin pérdida (parseo de frontmatter y cuerpo)
- **Crear:** `frontmatter.py`: `split(text)` devuelve `{bom, eol, front_blocks[], body, trailing}` donde `front_blocks` es una lista ordenada de bloques por clave de primer nivel (texto original, comentarios incluidos); `render(parts)` los une.
- **Prueba primero:** `test_agent_editor_roundtrip.py`: para cada texto de ejemplo (LF, CRLF, BOM, comentarios YAML, claves desconocidas, listas multilínea, sin frontmatter, frontmatter inválido) `render(split(t)) == t` byte a byte.
- **Verificar:** `uv run pytest tests/test_agent_editor_roundtrip.py -q`.
- **Hecho cuando:** ida y vuelta idéntica en todos los casos, incluidos agentes reales copiados como fixtures anónimas (sin datos personales).
- **Depende de:** M1.

### M4. Edición por bloques de campos
- **Crear:** en `frontmatter.py`, `set_fields(parts, changes)`: solo reemplaza, añade o elimina los bloques de las claves cambiadas (`name`, `description`, `model`, `color`, `tools`, `skills`); formatea `tools` como en el archivo original (cadena con comas o lista) y cita valores que lo necesiten.
- **Prueba primero:** `test_agent_editor_fields.py`: cambiar un campo no altera ninguna otra línea; añadir una clave nueva va al final del frontmatter; eliminar `tools` quita solo ese bloque; valores con `:` o `#` se citan; el resultado se vuelve a leer con `yaml.safe_load` y da lo esperado.
- **Verificar:** `uv run pytest tests/test_agent_editor_fields.py -q`.
- **Hecho cuando:** el diff de cualquier edición toca únicamente las líneas del campo.
- **Depende de:** M3.

### M5. Secciones del cuerpo y bloque gestionado
- **Crear:** `body.py` (o dentro de `frontmatter.py`): `split_sections(body)` por títulos `##` con alias en español e inglés; `join_sections`; `get_block/set_block(body, "lessons", text)` con marcas `agent-dex:lessons:start/end`.
- **Prueba primero:** `test_agent_editor_body.py`: ida y vuelta idéntica; secciones desconocidas se conservan en su sitio; `set_block` crea el bloque si no existe, lo reemplaza si existe y no toca nada fuera; marcas dañadas (falta el final) producen error, no pérdida.
- **Verificar:** `uv run pytest tests/test_agent_editor_body.py -q`.
- **Hecho cuando:** cuerpos sin estructura se devuelven como "texto libre" sin cambios.
- **Depende de:** M3.

### M6. Validación y riesgos
- **Crear:** `risk.py` y `validate(doc, siblings, catalog)`: reglas de 3.6 y tabla de riesgos de 3.9; `risks_between(old, new)` devuelve riesgos solo cuando se **amplía** poder (incluye quitar `tools`, subir de modo de permiso, añadir hooks o MCP, skills con scripts).
- **Prueba primero:** `test_agent_editor_validate.py`: nombre duplicado, nombre inválido, herramienta desconocida con sugerencia, secreto detectado (patrones genéricos, sin claves reales), cada fila de riesgo, y que reducir poder no genera riesgos.
- **Verificar:** `uv run pytest tests/test_agent_editor_validate.py -q`.
- **Hecho cuando:** cada fila de las tablas 3.6 y 3.9 del diseño tiene al menos una prueba.
- **Depende de:** M4, T0.

### M7. Versiones y copias de seguridad
- **Crear:** `versions.py`: `agent_key(resource, settings)`, `snapshot(key, content, meta)` (escribe `.md` + `.json`, relee y compara hash), `list`, `get`, `label`, `prune` (30 días, últimas 50, marcadas e inicial).
- **Prueba primero:** `test_agent_editor_versions.py`: la copia coincide por hash; si la escritura de la copia falla (simulada con una ruta de solo lectura o un parche) se lanza `BackupFailed`; la poda conserva inicial y marcadas; la clave no cambia al renombrar `name`; carpeta bajo `data_dir/versions/` y nunca fuera.
- **Verificar:** `uv run pytest tests/test_agent_editor_versions.py -q`.
- **Hecho cuando:** ninguna operación de poda puede dejar un agente sin su versión inicial.
- **Depende de:** M2.

### M8. Escritura atómica con hash base y bloqueo
- **Crear:** `agent_editor.py`: `plan`, `apply`, `revert`, `check_external`, `duplicate`, `set_managed_block`. `apply`: bloqueo por ruta → releer hash → `Conflict` si difiere (archivando antes una versión `external`) → `snapshot` de lo actual → escribir temporal + `fsync` + `os.replace` (3 reintentos) → releer y comprobar → registrar versión nueva.
- **Prueba primero:** `test_agent_editor_apply.py`: guarda y crea versión; conflicto no modifica el archivo; fallo de copia no modifica el archivo; fallo de reemplazo (parche) deja el original intacto y borra el temporal; plugin lanza `ReadOnly`; falta de confirmación lanza `ConfirmationRequired`; revertir deja el archivo byte a byte igual a la versión; origen `gym` solo puede `set_managed_block`; duplicar un plugin crea copia editable en el alcance pedido; dos `apply` simultáneos con el mismo hash base: uno gana, otro `Conflict`.
- **Verificar:** `uv run pytest tests/test_agent_editor_apply.py -q`.
- **Hecho cuando:** todas las garantías de la tabla 4.1 del diseño tienen prueba.
- **Depende de:** M5, M6, M7.

### M9. Conectar el motor con el descubrimiento
- **Modificar:** `discovery.py` para exponer `scope` y `editable` en `Resource.public()` (campos nuevos, sin romper los existentes); `main.py` `AppState` crea el `AgentEditor`.
- **Prueba primero:** ampliar `test_discovery.py`: `editable` verdadero para usuario y proyecto, falso para plugin.
- **Verificar:** `uv run pytest tests/test_discovery.py -q` y suite completa `uv run pytest -q`.
- **Hecho cuando:** las pruebas existentes siguen verdes.
- **Depende de:** M8.

## Bloque A: API HTTP y eventos (`api/src/agent_dex/studio_api.py`)

### A1. Router y esquemas
- **Crear:** `studio_api.py` con el `APIRouter` bajo `/api/studio`, modelos Pydantic de entrada y salida, y un traductor de excepciones del motor a códigos HTTP (403, 404, 409, 413, 422, 423, 428, 500) con cuerpo `{code, message, details}`; incluirlo en `create_app`.
- **Prueba primero:** `test_studio_api_errors.py` con `TestClient`: cada excepción da el código y el `code` esperados; sin token da 401 y con Host inválido 403 (reutiliza `LocalGuard`).
- **Verificar:** `uv run pytest tests/test_studio_api_errors.py -q`.
- **Hecho cuando:** ninguna respuesta de error contiene rutas absolutas (solo `display_path` con `~`).
- **Depende de:** M9.

### A2. Lectura y catálogo
- **Rutas:** `GET /api/studio/agents/{id}`, `GET /api/studio/catalog`.
- **Prueba primero:** `test_studio_api_read.py`: campos, hash, `editable`, avisos; id inexistente 404; archivo roto devuelve el texto con errores y no falla.
- **Verificar:** `uv run pytest tests/test_studio_api_read.py -q`.
- **Depende de:** A1.

### A3. Validar y comparar
- **Rutas:** `POST .../validate`, `POST .../diff`.
- **Prueba primero:** `test_studio_api_diff.py`: frases de cambio en español, riesgos, `needs_confirmation`, diff contra una versión.
- **Verificar:** `uv run pytest tests/test_studio_api_diff.py -q`.
- **Depende de:** A2.

### A4. Guardar
- **Ruta:** `PUT /api/studio/agents/{id}`.
- **Prueba primero:** `test_studio_api_save.py`: guardado correcto, 409 con `current_file`, 428 aunque el cliente "olvide" pedir confirmación, 422 con lista, 413 por tamaño de cuerpo, 403 plugin, el archivo no cambia en cada error.
- **Verificar:** `uv run pytest tests/test_studio_api_save.py -q`.
- **Depende de:** A3.

### A5. Versiones, externo y duplicar
- **Rutas:** `GET/PATCH .../versions`, `POST .../versions/{vid}/revert`, `GET .../external`, `POST .../duplicate`.
- **Prueba primero:** `test_studio_api_versions.py`: listar, leer, revertir con confirmación de riesgos, marcar, detectar cambio externo, duplicar plugin.
- **Verificar:** `uv run pytest tests/test_studio_api_versions.py -q`.
- **Depende de:** A4.

### A6. Memoria (contrato del Gimnasio) y eventos
- **Rutas:** `GET/PUT .../memory`; emitir `agent.changed`, `agent.external_change` y `agent.conflict` por el hub; tarea ligera de comprobación cada 3 s solo de agentes abiertos (se registra al hacer `GET` del agente y caduca a los 60 s sin actividad).
- **Prueba primero:** `test_studio_api_memory.py`: el origen `gym` cambia solo el bloque (comprobado comparando el resto del archivo); un intento de cambiar frontmatter por esta vía da 403 `forbidden_for_source`; `PUT` crea versión con `ref`; los eventos llegan por el WebSocket de prueba.
- **Verificar:** `uv run pytest tests/test_studio_api_memory.py -q`, luego `uv run pytest -q`.
- **Hecho cuando:** el equipo del Gimnasio puede trabajar contra estas rutas y contra `set_managed_block` sin otra vía de escritura.
- **Depende de:** A5.

## Bloque U: pantalla (`web/src/views/Estudio/`)

Archivos nuevos en `web/src/views/Estudio/`: `Estudio.tsx`, `Identidad.tsx`, `Instrucciones.tsx`, `Herramientas.tsx`, `Skills.tsx`, `Memoria.tsx`, `Apariencia.tsx`, `Versiones.tsx`, `ArchivoResultante.tsx`, `Diff.tsx`, `RiesgoDialog.tsx`, `estudioApi.ts`, `estudioState.ts`, `mensajes.ts` (todos los textos en español). Se modifican `web/src/App.tsx` (ruta), `web/src/types.ts` y `web/src/views/Resource.tsx` (botón **Editar en el Estudio**).

### U1. Tipos, cliente y mensajes
- **Crear:** `estudioApi.ts` (funciones tipadas para las rutas de A), `types` del Estudio y `mensajes.ts`.
- **Prueba primero:** `estudioApi.test.ts` con `fetch` simulado: se envía el `base_hash`; un 409 se convierte en un error `conflict` con el archivo actual; un 428 en `confirmation_required`.
- **Verificar:** `cd web && npm test`.
- **Depende de:** A3.

### U2. Estado del editor
- **Crear:** `estudioState.ts` (store): borrador, hash base, cambios sin guardar, estados (`cargando`, `listo`, `guardando`, `conflicto`, `bloqueado`, `solo-lectura`).
- **Prueba primero:** `estudioState.test.ts`: transiciones, descartar, conflicto conserva el borrador.
- **Verificar:** `npm test`.
- **Depende de:** U1.

### U3. Esqueleto de la pantalla y ruta
- **Crear:** `Estudio.tsx` con pestañas accesibles (`role="tablist"`), cabecera de estado, barra inferior y panel **El archivo resultante** (`ArchivoResultante.tsx`, solo lectura); agregar ruta `#/estudio/:id` y enlace desde la ficha.
- **Prueba primero:** `Estudio.test.tsx`: renderiza cargando, vacío, error y solo lectura con los textos de 7; navegación por teclado entre pestañas.
- **Verificar:** `npm test` y `npm run build`.
- **Depende de:** U2.

### U4. Pestaña Identidad
- **Crear:** `Identidad.tsx`: nombre, descripción con ayuda "Úsalo cuando…", modelo (lista del catálogo), color; validación en vivo llamando a `validate` con *debounce* de 400 ms.
- **Prueba primero:** `Identidad.test.tsx`: cambiar un campo actualiza el borrador y el panel derecho; errores con `role="alert"`.
- **Verificar:** `npm test`.
- **Depende de:** U3.

### U5. Pestaña Herramientas y permisos
- **Crear:** `Herramientas.tsx`: lista de herramientas con riesgo en simple, aviso "sin lista = todas", modo de permisos (solo los verificados en T0).
- **Prueba primero:** `Herramientas.test.tsx`: marcar `Bash` muestra el riesgo; quitar todas muestra el aviso de "hereda todas".
- **Verificar:** `npm test`.
- **Depende de:** U3.

### U6. Pestaña Instrucciones
- **Crear:** `Instrucciones.tsx`: tarjetas Rol, Reglas, Formato de salida, Límites, Funciones, Otras secciones y modo "Texto libre"; contador de tamaño.
- **Prueba primero:** `Instrucciones.test.tsx`: editar una tarjeta cambia solo su sección en el cuerpo; cuerpo sin estructura abre en texto libre.
- **Verificar:** `npm test`.
- **Depende de:** U3.

### U7. Ver cambios y confirmación de riesgos
- **Crear:** `Diff.tsx` (frases + líneas con marcas "+"/"−" y texto) y `RiesgoDialog.tsx` (casilla "Entiendo", foco atrapado, Esc cierra, permiso extremo pide escribir el nombre).
- **Prueba primero:** `Diff.test.tsx`, `RiesgoDialog.test.tsx`: sin marcar la casilla no se habilita Guardar; accesibilidad por rol y etiqueta.
- **Verificar:** `npm test`.
- **Depende de:** U4.

### U8. Guardar, conflicto y archivo en uso
- **Modificar:** `Estudio.tsx` para el flujo Guardar → diff → riesgos → `PUT`; banner de conflicto con tres opciones; mensajes de archivo en uso y copia fallida; aviso al salir con cambios.
- **Prueba primero:** `Estudio.guardar.test.tsx` con API simulada: éxito, 409 (borrador intacto y botón copiar), 423, 500 `backup_failed`.
- **Verificar:** `npm test`.
- **Depende de:** U7, A5.

### U9. Pestaña Versiones
- **Crear:** `Versiones.tsx`: lista, comparar con la actual, revertir con el mismo flujo de riesgos, marcar.
- **Prueba primero:** `Versiones.test.tsx`: revertir llama a la ruta correcta con `base_hash`; "Deshacer" tras guardar equivale a revertir.
- **Verificar:** `npm test`.
- **Depende de:** U8.

### U10. Memoria y eventos en vivo
- **Crear:** `Memoria.tsx` (lista de lecciones, desactivar) y suscripción a `agent.changed` / `agent.external_change` en `web/src/live.ts`.
- **Prueba primero:** `live.test.ts`: un evento externo muestra el banner sin perder el borrador.
- **Verificar:** `npm test` y `npm run build`.
- **Depende de:** U9, A6.

## Bloque P: chat de prueba

### P1. Sesión con agente en memoria
- **Modificar:** `sessions.py` para aceptar una definición de agente en memoria (`DraftAgent`: nombre, cuerpo, modelo, herramientas) además de un `Resource`; las herramientas efectivas son borrador ∩ solo lectura. Para chat normal, aplicar la misma intersección con `tools` del archivo (cambio de comportamiento: se anota en el registro de cambios).
- **Prueba primero:** ampliar `test_sessions.py` con `FakeClient`: el prompt del sistema usa el cuerpo del borrador; una herramienta fuera de la lista se deniega; sin `tools` se aplica solo lectura.
- **Verificar:** `uv run pytest tests/test_sessions.py -q`.
- **Depende de:** M9.

### P2. Ruta de prueba con topes
- **Crear:** `POST /api/studio/agents/{id}/test-sessions` en `studio_api.py`: exige `confirmed: true`, fuerza topes (`max_budget_usd` ≤ 5, por defecto 0,25; `max_turns` por defecto 5), no escribe archivos.
- **Prueba primero:** `test_studio_api_test.py`: sin `confirmed` 400; topes recortados; el archivo del agente no cambia; sin llamadas reales (usa el cliente simulado).
- **Verificar:** `uv run pytest tests/test_studio_api_test.py -q`.
- **Depende de:** P1, A4.

### P3. Panel Probar
- **Crear:** `web/src/views/Estudio/Probar.tsx`: tarjeta de confirmación (modelo, herramientas efectivas, tope de coste y turnos), reutilización del componente de chat de `Resource.tsx` (extraerlo a `web/src/ChatPanel.tsx` si hace falta), coste final visible.
- **Prueba primero:** `Probar.test.tsx`: no se crea la sesión hasta confirmar; se muestran los topes.
- **Verificar:** `npm test` y `npm run build`.
- **Depende de:** P2, U3.

## Bloque K: skills (ver, asignar, quitar)

### K1. Datos de skills del agente
- **Crear:** `GET /api/studio/skills?q=&source=installed`: instaladas (de `discovery`) con indicador de scripts/hooks (lista de archivos de la carpeta, sin ejecutar nada). Las del Glosario y `find-skills` quedan para la versión completa.
- **Prueba primero:** `test_studio_api_skills.py`: búsqueda por nombre y descripción; skill con `hooks` marcada `needs_attention`; el texto se devuelve como dato.
- **Verificar:** `uv run pytest tests/test_studio_api_skills.py -q`.
- **Depende de:** A2.

### K2. Pestaña Skills
- **Crear:** `Skills.tsx`: lista de asignadas con marca "no instalada", buscador con vista previa escapada, añadir y quitar (solo cambia `skills` del borrador).
- **Prueba primero:** `Skills.test.tsx`: añadir una skill con scripts activa el riesgo correspondiente; quitar no borra nada.
- **Verificar:** `npm test`.
- **Depende de:** K1, U7.

### K3. Riesgo de skills en el motor
- **Modificar:** `risk.py` para consultar si una skill asignada trae scripts u hooks.
- **Prueba primero:** ampliar `test_agent_editor_validate.py`.
- **Verificar:** `uv run pytest tests/test_agent_editor_validate.py -q`.
- **Depende de:** K1, M6.

## Bloque X: apariencia mínima

### X1. Datos de apariencia
- **Crear:** `appearance.py` y rutas `GET/PUT /api/studio/agents/{id}/appearance` (arquetipo, accesorio, paleta en `~/.agent-dex/appearance/<agente>/appearance.json`); el `color` se escribe en el archivo **solo** a través del motor.
- **Prueba primero:** `test_studio_appearance.py`: guardado y lectura, arquetipo inválido 422, ruta restringida a la carpeta de datos, el archivo del agente solo cambia al modificar `color`.
- **Verificar:** `uv run pytest tests/test_studio_appearance.py -q`.
- **Depende de:** A4.

### X2. Pestaña Apariencia
- **Crear:** `Apariencia.tsx`: selector de arquetipo con la vista previa del sprite existente, color, texto "La generación de imagen con tu propia clave llegará después" (sin afirmar que existe).
- **Prueba primero:** `Apariencia.test.tsx`.
- **Verificar:** `npm test`.
- **Depende de:** X1, U3.

## Bloque F: cierre

### F1. Accesibilidad y estados
- **Hacer:** revisar con la lista de 7 (foco, roles, contraste, reducir movimiento) y añadir pruebas automáticas de accesibilidad (las del prototipo, si se reutilizan; nueva dependencia solo tras revisar licencia y scripts).
- **Verificar:** `npm test` y recorrido manual con teclado.
- **Hecho cuando:** todos los estados de la tabla 7 del diseño se pueden provocar y leer.

### F2. Documentación y revisión final
- **Modificar:** `docs/roadmap.md` (Fase 8 pasa a "Apariencia dentro del Estudio"), `docs/diseno-ui.md` 4.11, `docs/proyecto.md` F13, `docs/stack-tecnico.md` (tabla de endpoints), `docs/gym.md` (enlace al contrato); **no** afirmar en README ni UI que el Estudio existe hasta cerrar el MVP.
- **Revisar:** escaneo de secretos y rutas personales en el diff, `uv run ruff check .`, `uv run pytest -q`, `npm test`, `npm run build`, prueba manual de instalación limpia.
- **Hecho cuando:** suite completa verde, documentos coherentes y revisión contra `AGENTS.md` sin hallazgos.

## Orden sugerido y estimación

| Hito | Tareas | Sesiones (2–3 h) |
|---|---|---|
| Verificación | T0 | 1 |
| Motor completo | M1–M9 | 5–6 |
| API | A1–A6 | 3 |
| Pantalla | U1–U10 | 7–8 |
| Prueba en chat | P1–P3 | 2 |
| Skills | K1–K3 | 2 |
| Apariencia mínima | X1–X2 | 1–2 |
| Cierre | F1–F2 | 1 |
| **Total MVP** | 40 tareas | **22–25 (3 a 4 semanas)** |

El Gimnasio puede empezar en cuanto termine **A6** (contrato estable); hasta entonces trabaja contra la firma `set_managed_block` y la tabla 5.7 del diseño.

## Fase posterior: versión completa

| Tarea | Resumen | Sesiones |
|---|---|---|
| V1 | Modo avanzado editable con validación y *resaltado* | 2 |
| V2 | Plantillas de reglas y secciones personalizadas | 1 |
| V3 | Buscador `find-skills` + Glosario con vista previa e instalación reutilizando la captura | 3 |
| V4 | Comparar prueba con versión guardada | 1 |
| V5 | Tareas guardadas (`agent_tasks`) | 2 |
| V6 | Editar texto de skills con versiones propias | 3 |
| V7 | Generación de imagen con clave propia (proveedores, coste, recorte) | 8–10 |
| V8 | Vistas de compatibilidad (insignias "se perdería en Codex") | 1 |

## Riesgos del plan

| Riesgo | Respuesta |
|---|---|
| T0 revela campos distintos a los supuestos | Se ajusta el catálogo y las tareas M4, M6, U5 antes de seguir |
| La edición por bloques de YAML falla con casos raros | M3 y M4 tienen pruebas con muchos ejemplos; ante duda, el motor se niega a editar (solo modo avanzado) en lugar de reescribir |
| Cambiar chat normal para aplicar `tools` sorprende a alguien | Se avisa en el registro de cambios y en la UI de la ficha |
| El Gimnasio se adelanta al contrato | Las firmas de 5.7 se congelan al terminar M8 |
