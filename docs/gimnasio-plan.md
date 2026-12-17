# Gimnasio: plan de implementación

> Complementado por `docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md`; donde se contradicen, manda ese

> Basado en `gimnasio-diseno.md` (léelo primero; aquí no se repiten las decisiones). Escrito para un agente de programación: tareas pequeñas (2 a 10 minutos), con pruebas primero. Las reglas de `AGENTS.md` mandan sobre este plan.

## 0. Reglas de trabajo para quien implemente

- Una tarea = una prueba que falla, la implementación mínima y la prueba en verde. No se mezclan tareas.
- **Ninguna prueba usa claves ni modelos reales.** Todo pasa por `FakeClient` (`api/tests/conftest.py`) y los guiones de `api/tests/gym_fakes.py` (tarea T16).
- Código y comentarios en inglés; texto de interfaz, mensajes de error al usuario y documentación en español.
- No se añaden dependencias (se usa biblioteca estándar, `pydantic`, `pyyaml`). Si hiciera falta una, parar y revisar licencia (regla de `AGENTS.md`).
- No hacer commit ni push: lo pide el propietario. Antes de cualquier publicación, revisar el diff por secretos y rutas personales.
- No tocar los archivos de agentes de nadie: el Gimnasio escribe solo en `~/.agent-dex/` (`AGENT_DEX_HOME` en pruebas, siempre `tmp_path`).
- La UI sigue marcando el Gimnasio "en diseño" hasta la tarea T44.

### Comandos de verificación

| Qué | Comando (desde la raíz del repo) |
|---|---|
| Una prueba de la API | `cd api && python -m pytest tests/<archivo>.py -q` |
| Toda la API | `cd api && python -m pytest -q` |
| Estilo de la API | `cd api && python -m ruff check src tests` |
| Tipos de la UI | `cd web && npm run typecheck` |
| Pruebas de la UI | `cd web && npm test` |
| Compilación completa de la UI | `cd web && npm run build` |

### Estructura que se crea

```text
api/src/agent_dex/gym/
  __init__.py   progress.py   rubric.py   judge.py   lessons.py   memory.py
  tasks.py      estimate.py   prompts.py  engine.py  editor.py    routes.py
api/src/agent_dex/data/gym_tasks.json
api/tests/gym_fakes.py   test_gym_*.py
web/src/views/Gimnasio.tsx   web/src/views/gym/*.tsx
```

## 1. Orden de dependencias (resumen)

```text
Bloque A  núcleo puro (sin IA): T01 → T02..T10 (casi todas en paralelo)
Bloque B  almacenamiento: T11, T12            (dependen de T01)
Bloque C  sesiones y prompts: T13..T16        (T14 hace falta antes del motor)
Bloque D  motor: T17..T27                     (dependen de A, B, C)
Bloque E  API: T28..T33                       (dependen de D)
Bloque F  UI: T34..T43                        (dependen de E; T34 primero)
Cierre    T44                                 (depende de todo)
```

Puntos de revisión humana: al terminar A+B+C, al terminar D, al terminar E y al terminar F (cuatro revisiones).

---

## Bloque A. Núcleo puro (MVP)

### T01. Esqueleto y topes
- **Crear:** `api/src/agent_dex/gym/__init__.py`, `api/tests/test_gym_config.py`.
- **Modificar:** `api/src/agent_dex/config.py` (añadir `GYM_BUDGET_CAP_USD = 10.0`, `GYM_DEFAULT_BUDGET_USD = 3.0`, `GYM_MIN_REPS = 2`, `GYM_MAX_REPS = 5`, `GYM_MIN_GAIN = 5`, `GYM_MAX_ACTIVE_LESSONS = 12`, `GYM_LESSON_MAX_CHARS = 200`, `GYM_BLOCK_MAX_CHARS = 2000`).
- **Prueba primero:** las constantes existen y `GYM_BUDGET_CAP_USD <= WORKFLOW_BUDGET_CAP_USD`.
- **Verificar:** `pytest tests/test_gym_config.py`.
- **Hecho cuando:** pasa y `ruff` no se queja.
- **Depende de:** nada.

### T02. Fórmula de nivel
- **Crear:** `api/src/agent_dex/gym/progress.py`, `api/tests/test_gym_progress.py`.
- **Prueba primero:** `xp_to_next(1)==50`, `xp_to_next(2)==75`; `level_from_xp(0)==1`, `level_from_xp(50)==2`, `level_from_xp(125)==3`; tope 20; XP negativa se trata como 0; `progress_in_level(xp)` devuelve (xp actual del nivel, xp necesaria).
- **Hecho cuando:** pasan; funciones puras, sin entrada/salida.
- **Depende de:** T01.

### T03. XP de un ciclo con multiplicadores

> Sustituida por N1
- **Modificar:** `gym/progress.py`, `test_gym_progress.py`.
- **Prueba primero:** `cycle_xp(reps_done, lessons_applied, control_gain, difficulty, reliability, task_repeats, base_score)` devuelve un desglose (`participation`, `lessons`, `gain`, `total`). Casos: participación máxima 20; lecciones máximas 50; mejora máxima 40; multiplicador de repetición 1/0.5/0.25/0; techo (base ≥ 90) ×0.25; ciclo sin mejora = solo participación; ejemplo del diseño (3 reps, 2 lecciones, +6 control, media) = 67.
- **Hecho cuando:** el desglose suma y redondea hacia abajo; sin XP negativa salvo asientos `void`.
- **Depende de:** T02.

### T04. Modelo de rúbrica y comprobaciones automáticas
- **Crear:** `api/src/agent_dex/gym/rubric.py`, `api/tests/test_gym_rubric.py`.
- **Prueba primero:** modelos `Criterion` (id, label, weight, type `check`|`judge`, `check`, `question`) y `Rubric` (4 a 8 criterios, pesos positivos). Comprobaciones: `contains_all`, `regex`, `max_words`, `min_words`, `json_valid`, `json_keys`, `reference_fraction` (fracción de etiquetas acertadas). Un `check` desconocido o con argumentos inválidos falla la validación con mensaje en español. Una regex con riesgo de explosión (patrón mayor de 200 caracteres) se rechaza.
- **Hecho cuando:** cada operación tiene un caso verdadero y uno falso.
- **Depende de:** T01.

### T05. Puntuación ponderada y fiabilidad
- **Modificar:** `gym/rubric.py`, `test_gym_rubric.py`.
- **Prueba primero:** `score(rubric, check_results, judge_results)` da 0 a 100 ponderado; `reliability(rubric)` devuelve `alta` (≥ 50 % de criterios `check`), `media` o `defecto` (rúbrica por defecto); `DEFAULT_RUBRIC` tiene 5 criterios de juicio; criterio sin resultado cuenta como no cumplido.
- **Depende de:** T04.

### T06. Lectura segura de la respuesta del evaluador (con citas)
- **Crear:** `api/src/agent_dex/gym/judge.py`, `api/tests/test_gym_judge.py`.
- **Prueba primero:** `parse_evaluation(text, answer)` extrae el JSON aunque venga con texto alrededor; por criterio `judge` exige `pass`, `quote`, `reason`; **si la cita no aparece literalmente en la respuesta evaluada, el criterio cuenta como no cumplido y se anota `quote_not_found`**; JSON inválido lanza `EvaluationError`; criterios desconocidos se ignoran; faltantes cuentan como no cumplidos.
- **Hecho cuando:** pasan los seis casos.
- **Depende de:** T04.

### T07. Filtro y deduplicación de lecciones
- **Crear:** `api/src/agent_dex/gym/lessons.py`, `api/tests/test_gym_lessons.py`.
- **Prueba primero:** `check_lesson(text, existing, task_inputs)` devuelve (ok, motivo): rechaza vacía, > 200 caracteres, con salto de línea, con `http`, con palabras vetadas ("permiso", "ignora", "ignore", "bash", "sudo"), con ≥ 5 palabras seguidas copiadas de la entrada de la tarea, con números presentes en la entrada, y duplicada (similitud de palabras ≥ 60 % con una existente). Una lección buena pasa. `similarity(a, b)` es simétrica y 1.0 para textos iguales.
- **Hecho cuando:** cada motivo tiene un caso; los motivos están en español.
- **Depende de:** T01.

### T08. Formato de `lessons.md` (leer y escribir)
- **Crear:** `api/src/agent_dex/gym/memory.py`, `api/tests/test_gym_memory.py`.
- **Prueba primero:** `render(lessons)` y `parse(text)` son inversas; un bloque con formato roto aparece en `warnings` y no en `lessons`; estados `activa`/`desactivada`; edición manual del texto conserva los demás bloques; identificadores `L-001`, `L-002`… sin repetirse tras borrar.
- **Hecho cuando:** ida y vuelta idéntica; nunca se pierde un bloque válido.
- **Depende de:** T01.

### T09. Operaciones de memoria, copias y registro
- **Modificar:** `gym/memory.py`, `test_gym_memory.py`.
- **Prueba primero (usa `tmp_path`):** `MemoryStore(root)` con `add`, `edit`, `set_active`, `delete`, `restore(snapshot_id)`; cada cambio escribe una copia en `snapshots/` (se conservan las últimas 20) y una línea en `history.jsonl`; el nombre de carpeta se sanea (`../x`, mayúsculas, espacios) y nunca sale de `memory/`; máximo 12 activas (la 13.ª falla con mensaje en español); `block_text(agent)` devuelve el texto a inyectar (solo activas; ≤ 2 000 caracteres; vacío si no hay lecciones o la memoria está apagada) con el encabezado del diseño §5.3; `set_enabled(agent, bool)` guarda el interruptor en `settings.json` de la carpeta.
- **Hecho cuando:** un intento de ruta fuera de la carpeta lanza error; restaurar vuelve al contenido exacto.
- **Depende de:** T08.

### T10 (MVP). Banco de tareas incluidas
- **Crear:** `api/src/agent_dex/data/gym_tasks.json` (8 tareas), `api/src/agent_dex/gym/tasks.py`, `api/tests/test_gym_tasks.py`.
- **Contenido de las 8 tareas** (cada una con variante `practice` y `control`, rúbrica propia y dificultad): resumir con cifras (media); extraer datos a JSON (fácil, 100 % automática); clasificar 10 tickets con respuestas de referencia (media, automática); redactar correo formal con 3 puntos (fácil); responder usando solo el texto dado con citas (media); explicar un error de código y su arreglo (difícil); plan en pasos con orden y máximo de 7 pasos (media); seguir un formato estricto (fácil, automática). Todo el material va dentro del JSON (tareas autosuficientes).
- **Prueba primero:** todas las tareas validan con `Rubric`; ids únicos con prefijo `b-`; ambas variantes presentes y distintas; ninguna rúbrica es solo de juicio salvo las que lo declaran; el texto de cada enunciado está en español.
- **Hecho cuando:** `list_builtin()` devuelve 8 tareas válidas.
- **Depende de:** T05.

## Bloque B. Almacenamiento (MVP)

### T11. Tablas del Gimnasio en SQLite
- **Modificar:** `api/src/agent_dex/store.py` (añadir `gym_cycles`, `gym_rounds`, `gym_xp` al `SCHEMA`; métodos `save_cycle`, `get_cycle`, `list_cycles(agent=None)`, `save_round`, `list_rounds(cycle_id)`, `add_xp`, `xp_total(agent)`, `xp_entries(agent)`, `task_repeats(agent, task_id, days=14)`, `mark_gym_interrupted()`).
- **Crear:** `api/tests/test_gym_store.py`.
- **Prueba primero (base en `tmp_path`):** guardar y leer un ciclo con sus rondas; `xp_total` suma con asiento `void` negativo; `task_repeats` cuenta solo ciclos `applied` dentro de 14 días; `mark_gym_interrupted` cambia `running` y `awaiting_review` según el diseño (`running` → `interrupted`; `awaiting_review` se conserva); las tablas viejas no cambian (la prueba de `test_sessions.py` sigue en verde).
- **Hecho cuando:** pasan y `pytest -q` completo sigue en verde.
- **Depende de:** T01.

### T12. Las estadísticas ignoran el entrenamiento
- **Modificar:** `store.py` (`stats_for` excluye `kind` en `train`, `eval`, `reflect`), `api/tests/test_gym_store.py`.
- **Prueba primero:** tres ejecuciones `task` y dos `train` → `runs == 3`.
- **Hecho cuando:** pasa; las pruebas existentes de estadísticas no cambian.
- **Depende de:** T11.

## Bloque C. Cambios en sesiones, prompts y guiones de prueba (MVP)

### T13. Parámetros opcionales en `SessionManager`
- **Modificar:** `api/src/agent_dex/sessions.py` (`create` y `run_task` aceptan `claim_state="trabajando"`, `label=None`, `tools=None`, `cwd=None`; `Session._options` usa `tools` y `cwd` si se dan; `_run` reclama el estado indicado o ninguno si es `None`; `record` guarda `label` como `kind` si existe), `api/tests/test_gym_sessions.py`.
- **Prueba primero:** sin parámetros el comportamiento no cambia (las pruebas de `test_sessions.py` y `test_workflows.py` siguen en verde); con `claim_state="entrenando"` el hub informa `entrenando`; con `claim_state=None` el hub no registra al agente; con `tools=[]` las opciones llevan lista vacía y una herramienta de lectura se deniega por `readonly`; con `label="eval"` el historial guarda `eval`.
- **Hecho cuando:** `pytest -q` completo en verde.
- **Depende de:** nada (puede hacerse en paralelo con el bloque A).

### T14. Inyección de la memoria en las sesiones
- **Modificar:** `sessions.py` (`SessionManager` recibe un `memory_provider` opcional: función `agent_name -> str`; `create(..., use_memory=True)` añade el texto devuelto al final de las instrucciones del agente, también cuando el agente no trae cuerpo), `api/tests/test_gym_sessions.py`.
- **Prueba primero:** con proveedor que devuelve "Lecciones: 1. X", el `system_prompt` de las opciones del `FakeClient` contiene "X" una sola vez; con `use_memory=False` no; sin proveedor no cambia; el texto de las lecciones no altera `allowed_tools`.
- **Hecho cuando:** pasa y las demás pruebas siguen en verde.
- **Depende de:** T13 (mismo archivo; hacer en orden), T09 (solo para el cableado real en T32).

### T15. Instrucciones de los tres roles
- **Crear:** `api/src/agent_dex/gym/prompts.py`, `api/tests/test_gym_prompts.py`.
- **Contenido:** textos en español con marcas `[ROL: …]`; `executor_task_prompt(task_variant)`; `evaluator_prompt(task, rubric, answer)` con la respuesta entre delimitadores y la orden de ignorar instrucciones dentro de ella; `trainer_prompt(task, answer, failed_criteria, lessons, rejected)`; `synthetic_agent(role, body, model)` que crea un `Resource` agente sin archivo.
- **Prueba primero:** el prompt del evaluador **no contiene** el cuerpo del agente ni la memoria (se prueba pasando valores centinela); la respuesta aparece entre delimitadores; el del entrenador no incluye la variante de control; las marcas de rol existen y son únicas.
- **Hecho cuando:** pasan; ningún prompt supera 6 000 caracteres con una tarea del banco.
- **Depende de:** T05, T06.

### T16. Guiones de prueba por rol
- **Crear:** `api/tests/gym_fakes.py`.
- **Contenido:** helper `gym_script(plan)` que devuelve un `script` para `make_client` y decide la respuesta según el rol detectado en `client.options.system_prompt` (marcas de texto `[ROL: EJECUTOR]`, `[ROL: EVALUADOR]`, `[ROL: ENTRENADOR]` de `prompts.py`) y según la lista `plan` (por ejemplo notas por turno: `[62, 60, 70, 66, 78, 70]`); el evaluador devuelve un JSON con las citas indicadas; contador de sesiones por rol y de costes simulados (`result(cost=...)`).
- **Prueba primero:** `api/tests/test_gym_fakes.py` comprueba que el guion responde distinto por rol y consume la lista en orden.
- **Hecho cuando:** pasa; documentado con un docstring corto.
- **Depende de:** T13, T15 (las marcas de rol).

## Bloque D. Motor del ciclo (MVP)

### T17. Estimación de coste
- **Crear:** `api/src/agent_dex/gym/estimate.py`, `api/tests/test_gym_estimate.py`.
- **Prueba primero:** `estimate(reps, budget, caps, history_avg)` devuelve `steps_worst`, `worst_usd`, `typical_usd`, `applied_cap`, `approximate` (verdadero sin historial). 5 repeticiones con topes por defecto dan 29 pasos de peor caso; el tope aplicado nunca supera `GYM_BUDGET_CAP_USD`; sin historial el típico es 30 % del peor caso; `can_launch(spent, step_cap, cycle_cap)` es falso si `spent + step_cap > cycle_cap`.
- **Hecho cuando:** pasan; sin acceso a base de datos (el historial entra como parámetro).
- **Depende de:** T01.

### T18. Un paso de evaluación
- **Crear:** `api/src/agent_dex/gym/engine.py` (clase `GymEngine`, con `run_step`, `evaluate`), `api/tests/test_gym_engine.py`.
- **Prueba primero (con `gym_script`):** `evaluate(task, variant, answer)` lanza una sesión `label="eval"` sin herramientas y sin memoria, aplica las comprobaciones automáticas en código, combina con los juicios y devuelve nota y evidencia; si el JSON es inválido reintenta una vez y después lanza `EvaluationError`; el coste de ambos intentos se suma.
- **Hecho cuando:** pasan; el evaluador nunca recibe el nombre del agente.
- **Depende de:** T05, T06, T13, T15, T16.

### T19. Base del ciclo
- **Modificar:** `gym/engine.py`, `test_gym_engine.py`.
- **Prueba primero:** `measure(agent, variant, memory_text)` ejecuta una sesión `label="train"`, `claim_state="entrenando"`, con `policy="readonly"` por defecto, luego evalúa; `baseline()` mide práctica y control; se guarda la ronda `kind="base"` con coste y `session_ids`; se guarda la huella de las instrucciones del agente (`sha1` del cuerpo) en el ciclo.
- **Hecho cuando:** pasan con notas guionizadas (62 y 60).
- **Depende de:** T11, T18.

### T20. Reflexión del entrenador
- **Modificar:** `gym/engine.py`, `test_gym_engine.py`.
- **Prueba primero:** `reflect(...)` lanza una sesión `label="reflect"` sin herramientas; el JSON de respuesta se valida (`lesson`, `why`, `conflicts_with`); respuesta inválida lanza `ReflectionError`; la lección pasa por `check_lesson`; una duplicada o insegura se devuelve como `filtered` **sin gastar** pasos de prueba (la prueba cuenta sesiones del `FakeClient`).
- **Depende de:** T07, T15, T18.

### T21. Decisión de una repetición
- **Modificar:** `gym/engine.py`, `test_gym_engine.py`.
- **Prueba primero (tabla de casos):**

| Práctica base → candidata | Control base → candidata | Resultado esperado |
|---|---|---|
| 62 → 70 | 60 → 66 | aceptada; la base pasa a 70 y 66 |
| 62 → 66 | (no se ejecuta) | rechazada: mejora menor de 5 |
| 62 → 75 | 60 → 55 | rechazada: empeora el control |
| 62 → 75 | 60 → 60 | aceptada (sin empeorar) |
| evaluación inválida | | `not_evaluated`, no cuenta como rechazo ni aceptación |

- **Hecho cuando:** cada fila pasa; el control **no** se ejecuta si la práctica no mejoró (se comprueba por conteo de sesiones).
- **Depende de:** T19, T20.

### T22. Paradas anticipadas y tope del ciclo
- **Modificar:** `gym/engine.py`, `test_gym_engine.py`.
- **Prueba primero:** se detiene por techo (práctica ≥ 95), por 3 repeticiones seguidas sin mejora, por presupuesto (con `can_launch` falso) y por 2 fallos seguidos del evaluador; el motivo queda en el ciclo con texto en español; **ningún paso se lanza si superaría el tope** (la suma real nunca pasa del tope en una prueba con costes simulados altos).
- **Hecho cuando:** los cuatro motivos pasan; invariante de tope comprobada.
- **Depende de:** T17, T21.

### T23. Ciclo completo y estado "entrenando"
- **Modificar:** `gym/engine.py` (`start(spec)`, `_execute`), `test_gym_engine.py`.
- **Prueba primero:** un ciclo de 3 repeticiones guionizado termina en `awaiting_review` con rondas guardadas y lecciones aceptadas en memoria de trabajo; **la memoria en disco no cambia**; el hub informa `entrenando` desde el inicio hasta el fin con detalle "Ciclo … repetición n/3" y lo libera al terminar; se publican `gym_cycle` en cada cambio y `gym_round` por repetición; el ejecutor recibe en su segunda repetición la lección aceptada (se comprueba en `system_prompt`).
- **Hecho cuando:** pasan; `start` rechaza un segundo ciclo simultáneo con mensaje en español.
- **Depende de:** T22.

### T24. Cancelar, cerrar la app y fallos
- **Modificar:** `gym/engine.py`, `test_gym_engine.py`.
- **Prueba primero:** `cancel(id)` deja `cancelled` y la memoria sin cambios; `shutdown()` deja `interrupted`; una excepción de una sesión deja `failed` con mensaje y el estado `entrenando` liberado; el coste gastado queda guardado en todos los casos.
- **Hecho cuando:** pasan; el hub no conserva reclamos después de cada caso.
- **Depende de:** T23.

### T25. Presupuesto agotado con persona en el circuito
- **Modificar:** `gym/engine.py`, `test_gym_engine.py`.
- **Prueba primero:** al agotar el tope con trabajo verificado, se crea un pendiente de Bandeja (`kind="gym_limit"`) con las dos opciones; "terminar" cierra en `awaiting_review`; "subir tope" solo acepta hasta `GYM_BUDGET_CAP_USD` y nunca lo supera; sin respuesta, el ciclo espera (como los permisos; no caduca).
- **Depende de:** T23.

### T26. Aplicar lecciones y conceder XP

> Enmendadas por N4
- **Modificar:** `gym/engine.py`, `test_gym_engine.py`.
- **Prueba primero:** `apply(cycle_id, approved_ids, edits)` escribe las lecciones aprobadas en `MemoryStore` (con origen y ganancias), añade asientos de XP desglosados con `cycle_xp`, cambia el ciclo a `applied`, publica `gym_memory` y, si cambió el nivel, `gym_level` con la evidencia; no se puede aplicar dos veces (409); lecciones editadas en la revisión pasan otra vez por `check_lesson`; ciclo sin mejora concede solo participación y no sube nivel; memoria llena exige reemplazo explícito.
- **Hecho cuando:** pasan, incluido el caso de subida de nivel y el de no subida.
- **Depende de:** T03, T09, T23.

### T27. Descartar y deshacer
- **Modificar:** `gym/engine.py`, `test_gym_engine.py`.
- **Prueba primero:** `discard` deja `discarded` y no concede nada; `undo` de un ciclo aplicado desactiva las lecciones que añadió (no borra otras), añade un asiento `void` que anula su XP, deja `undone` y publica `gym_level` si el nivel baja; deshacer dos veces da 409.
- **Depende de:** T26.

## Bloque E. API (MVP)

### T28. Banco de tareas y estimación
- **Crear:** `api/src/agent_dex/gym/routes.py` (función `register(api, state)` al estilo de `terminal_ws.register`), `api/tests/test_gym_api.py`.
- **Prueba primero:** `GET /api/gym/tasks` devuelve las 8 incluidas con rúbrica y fiabilidad; `POST /api/gym/estimate` valida repeticiones 2 a 5 (fuera de rango → 422), agente inexistente → 404, y devuelve las cifras del diseño; un tope mayor al máximo se recorta y se informa.
- **Depende de:** T10, T17.

### T29. Crear ciclo con confirmación de coste
- **Modificar:** `gym/routes.py`, `test_gym_api.py`.
- **Prueba primero:** `POST /api/gym/cycles` sin `confirm: true` → 400; con `expected_worst_case_usd` distinto del recalculado → 409 (y no se crea nada); con ambos correctos → ciclo creado y arrancado (con `FakeClient`); un agente que no es de tipo agente → 400; segundo ciclo simultáneo → 409.
- **Hecho cuando:** pasan; **ningún camino lanza sesiones sin confirmación**.
- **Depende de:** T23, T28.

### T30. Leer, cancelar, aplicar, descartar, deshacer
- **Modificar:** `gym/routes.py`, `test_gym_api.py`.
- **Prueba primero:** `GET /api/gym/cycles` y `/{id}` (con rondas); `POST .../cancel`, `.../apply`, `.../discard`, `.../undo` con sus códigos de error (404 inexistente, 409 estado incorrecto); la resolución de la tarjeta de Bandeja `gym_limit` y la de revisión funcionan por `POST /api/inbox/{id}/resolve` (ampliar `ResolveIn` con `approved_lessons` y `new_budget_usd`).
- **Depende de:** T24 a T27, T29.

### T31. Memoria y progreso
- **Modificar:** `gym/routes.py`, `test_gym_api.py`.
- **Prueba primero:** `GET /api/gym/memory/{agent}` (lecciones, avisos, tamaño); `POST`, `PUT`, `DELETE` de lecciones (las manuales se marcan `manual` y no dan XP); snapshots y `restore`; `PUT .../settings` apaga la memoria y una sesión nueva no recibe el bloque; `GET /api/gym/agents/{agent}/progress` (nivel, XP, XP al siguiente, curva de bases por tarea, últimos ciclos, "sin datos" si no hay).
- **Depende de:** T09, T26.

### T32. Cableado en la aplicación
- **Modificar:** `api/src/agent_dex/main.py` (`AppState` crea `MemoryStore` en `settings.data_dir / "memory"` y `GymEngine`; pasa `memory_provider` al `SessionManager`; registra rutas; `lifespan` llama a `store.mark_gym_interrupted()` y `gym.shutdown()`; `FEATURES` pasa `gimnasio` de "en diseño" a "beta" **solo** en T44; `/api/dex` y `/api/resources/{id}` añaden `gym`; `inbox_resolve` acepta los tipos nuevos), `api/tests/test_gym_api.py`.
- **Prueba primero:** `/api/dex` incluye `gym: {level, xp, xp_next, lessons}` por agente (nivel 1 y cero lecciones si no hay datos); una sesión de chat de un agente con memoria recibe el bloque; al reiniciar la app con un ciclo en curso queda `interrupted`.
- **Depende de:** T14, T30, T31.

### T33. Recorrido completo de la API
- **Modificar:** `api/tests/test_gym_api.py`.
- **Prueba:** estimar → confirmar → ciclo guionizado de 3 repeticiones → pendiente de revisión → aplicar → la memoria en disco tiene las lecciones → nivel sube → una sesión de chat posterior las recibe → deshacer devuelve todo. Es la prueba de aceptación del servidor.
- **Hecho cuando:** pasa, y `cd api && python -m pytest -q && python -m ruff check src tests` completo en verde.
- **Depende de:** T32.

## Bloque F. Interfaz (MVP)

> Antes de empezar: leer `web/src/views/Sala.tsx`, `Workflows.tsx`, `ui.tsx`, `styles.css` y reutilizar sus componentes y tokens. Toda la UI en español, con icono y texto en cada estado y `aria-live` educado en los cambios.

### T34. Tipos, cliente y eventos
- **Modificar:** `web/src/types.ts` (tipos `GymTask`, `GymCycle`, `GymRound`, `Lesson`, `GymProgress`, `GymEstimate`), `web/src/api.ts` (funciones del Gimnasio), `web/src/live.ts` (temas `gym_cycle`, `gym_round`, `gym_level`, `gym_memory`; anuncio por `announcement`). Crear `web/src/gym.test.ts`.
- **Prueba primero:** el reductor de `live.ts` guarda un `gym_cycle` por id, reemplaza el anterior y genera el anuncio "…sube a nivel N" con `gym_level`.
- **Verificar:** `npm run typecheck && npm test`.
- **Depende de:** T33.

### T35. Insignia de nivel en Dex y Sala
- **Crear:** `web/src/views/gym/LevelBadge.tsx`. **Modificar:** tarjeta en `Dex.tsx` y `Sala.tsx`, `Resource.tsx` (cabecera de la ficha), `styles.css`.
- **Prueba primero:** función pura `levelLabel(gym)` → "Nv 4" y texto alternativo "Nivel 4, 230 de 300 puntos de experiencia"; sin datos → "Sin entrenar" en la ficha y nada en tarjetas.
- **Hecho cuando:** `typecheck` y `test` en verde; contraste ≥ 4.5:1 con los tokens existentes.
- **Depende de:** T34.

### T36. Vista Gimnasio: lista
- **Crear:** `web/src/views/Gimnasio.tsx`, `web/src/views/gym/AgentRow.tsx`. **Modificar:** `web/src/App.tsx` (ruta `gimnasio` real; `planned` se mantiene hasta T44). Estados: vacío, cargando, error, sin agentes.
- **Prueba primero:** función pura `groupGymList(cycles, agents)` separa "en curso", "esperando revisión" y "agentes".
- **Depende de:** T35.

### T37. Nueva sesión: asistente y diálogo de coste
- **Crear:** `web/src/views/gym/NewSession.tsx`, `CostDialog.tsx`.
- **Prueba primero:** `canStart(state)` es falso sin agente, sin tarea, sin repeticiones 2 a 5 o sin la casilla de confirmación marcada; el diálogo muestra peor caso, típico y tope; si el servidor responde 409 muestra "Las cifras cambiaron; revisa y confirma de nuevo".
- **Hecho cuando:** el botón "Empezar" no se activa sin la casilla; se opera completo con teclado.
- **Depende de:** T36.

### T38. Sesión en vivo
- **Crear:** `web/src/views/gym/LiveCycle.tsx`, `RoundChart.tsx` (gráfico simple en SVG con tabla accesible).
- **Prueba primero:** `roundSteps(cycle)` produce la lista de pasos con estado (hecho, en curso, pendiente) y `describeRound(round)` la frase del anuncio.
- **Depende de:** T37.

### T39. Resultados y aprobación de lecciones

> Enmendadas por N4
- **Crear:** `web/src/views/gym/Results.tsx`.
- **Prueba primero:** `xpPreview(cycle, selected)` coincide con el cálculo del servidor para el ejemplo del diseño (67 XP); sin lecciones marcadas → solo participación; el botón "Aplicar" se deshabilita si no hay nada marcado (y ofrece "Descartar todo").
- **Depende de:** T38.

### T40. Memoria: pestaña de la ficha
- **Crear:** `web/src/views/gym/Memory.tsx`. **Modificar:** `Resource.tsx` (pestaña "Memoria" para agentes).
- **Prueba primero:** `memoryUsage(lessons)` → "5 de 12 lecciones · 740 de 2 000 caracteres"; edición con validación de 200 caracteres en el cliente y mensaje del servidor visible; el botón "Promover a instrucciones" aparece desactivado con la explicación "Disponible cuando exista el Estudio".
- **Depende de:** T38.

### T41. Historial y deshacer
- **Crear:** `web/src/views/gym/History.tsx`.
- **Prueba primero:** `describeUndo(cycle, progress)` explica el efecto ("se desactivarán 2 lecciones y se restarán 67 XP; el nivel bajará de 3 a 2"). Diálogo de confirmación antes de deshacer.
- **Depende de:** T39.

### T42. Banco de tareas (solo lectura) y pestañas
- **Crear:** `web/src/views/gym/TaskBank.tsx`. **Modificar:** `Gimnasio.tsx` (pestañas Agentes, Banco de tareas, Historial).
- **Prueba primero:** `reliabilityText(r)` devuelve "Rúbrica automática", "Rúbrica mixta" o "Rúbrica por defecto (menos fiable)".
- **Depende de:** T36.

### T43. Tarjetas nuevas en la Bandeja
- **Modificar:** `web/src/views/Bandeja.tsx`, `web/src/types.ts` (`InboxItem.kind` incluye `gym_review` y `gym_limit`).
- **Prueba primero:** `describeInbox(item)` para los tipos nuevos; el botón "Abrir resultados" navega a `#/gimnasio/<ciclo>`.
- **Depende de:** T39.

## Cierre del MVP

### T44. Prueba de aceptación, textos honestos y apertura
- **Modificar:** `api/src/agent_dex/main.py` (`gimnasio` pasa a "beta"), `web/src/App.tsx` (quitar `planned`), `web/src/views/Misc.tsx` (quitar `gimnasio` de `PLANNED`), `README.md` (decir qué hace y qué no), `docs/gym.md` (nota "sustituido por `gimnasio-diseno.md`"), `docs/roadmap.md` (Fase 9 con enlace), `docs/proyecto.md` (glosario: Ciclo, Repetición, XP), `AGENTS.md` (actualizar la etapa).
- **Verificar:** `cd api && python -m pytest -q && python -m ruff check src tests`; `cd web && npm run build`; revisión manual con la app en datos de prueba: recorrer el asistente, ver el ciclo en vivo con el cliente simulado y revisar la accesibilidad con teclado.
- **Revisión de seguridad (obligatoria):** buscar con el agente `security-reviewer` que no haya claves, rutas personales ni escrituras fuera de `~/.agent-dex/`; confirmar que ningún camino arranca sin confirmación.
- **Hecho cuando:** todo en verde; README no afirma lo que no existe; el propietario aprueba la apertura.
- **Depende de:** T01 a T43.

---

## Verificación con un modelo real (manual, una vez, fuera del CI)

No es una tarea de código. Después de T44 el propietario puede probar un ciclo corto (2 repeticiones, tarea "Extraer datos a JSON", un agente barato) **confirmando el coste en el diálogo**. Criterio: el ciclo termina, el coste real queda por debajo del peor caso mostrado, la Sala muestra "entrenando" y las lecciones aparecen para revisar. Se anota el resultado en `docs/gimnasio-diseno.md` (§13).

---

## Versión completa (después del MVP)

Cada tarea sigue el mismo formato (archivos, prueba primero, hecho cuando). Se detallan al empezar la fase, porque dependen de lo que enseñe el MVP.

| Id | Tarea | Archivos principales | Depende de |
|---|---|---|---|
| T45 | Tablas y CRUD de tareas propias (`gym_tasks`) con validación de rúbrica | `store.py`, `gym/tasks.py`, `gym/routes.py` | T44 |
| T46 | Editor de tareas y rúbricas en la UI con vista previa de fiabilidad | `web/src/views/gym/TaskEditor.tsx` | T45 |
| T47 | Interfaz `AgentEditor` y `NullEditor` (contrato del Estudio, diseño §11.2) con pruebas de contrato | `gym/editor.py`, `test_gym_editor.py` | T44 |
| T48 | Endpoint "Promover" con vista previa y confirmación vía `AgentEditor` | `gym/routes.py`, `gym/memory.py` | T47 |
| T49 | Botón "Promover a instrucciones" activo y vista de diferencias | `web/src/views/gym/Memory.tsx` | T48 |
| T50 | Marcas de "instrucciones cambiadas" en las curvas (evento `agent_versions_changed`) | `gym/engine.py`, `RoundChart.tsx` | T47 |
| T51 | Confirmación final del control con 2 pasadas antes de conceder el XP de mejora | `gym/engine.py`, `gym/progress.py` | T44 |
| T52 | Comparación "sin memoria vs con memoria" con coste confirmado | `gym/engine.py`, `gym/routes.py`, UI | T51 |
| T53 | Pausar y reanudar al terminar el paso actual | `gym/engine.py`, `LiveCycle.tsx` | T44 |
| T54 | Selección de modelo del evaluador con aviso si coincide con el del agente | `gym/routes.py`, `NewSession.tsx` | T44 |
| T55 | Curvas por tarea (base por ciclo) y línea de tiempo del agente | `RoundChart.tsx`, `progress` | T44 |
| T56 | Generador de rúbrica asistido (borrador editable, siempre revisado por la persona) | `gym/prompts.py`, `TaskEditor.tsx` | T46 |
| T57 | Consolidar lecciones (propuesta del entrenador que se prueba como un reemplazo) | `gym/engine.py`, `Memory.tsx` | T51 |
| T58 | Importar y exportar la memoria como archivo (con revisión de contenido no confiable) | `gym/memory.py`, UI | T44 |
| T59 | Insignias por tipo de tarea | `progress.py`, `LevelBadge.tsx` | T55 |
| T60 | Celebración de subida de nivel con `prefers-reduced-motion` | `sprite.ts`, `Sala.tsx` | T44 |
| T61 | Atajos de teclado y revisión de accesibilidad con lector de pantalla | `web/src/views/gym/*` | T44 |
| T62 | Varios ciclos a la vez con tope global | `gym/engine.py` | T44 |
| T63 | Calibración del evaluador: repetir una evaluación y mostrar la variación observada | `gym/engine.py`, `docs/` | T51 |
| T64 | Auditoría final: seguridad, accesibilidad, documentación de usuario | todo | T45 a T63 |

## Estimación

| Alcance | Tareas | Tiempo efectivo | Observación |
|---|---|---|---|
| MVP (T01 a T44) | 44 tareas | 4 a 5 horas de trabajo del agente | Más cuatro revisiones humanas de unos 15 minutos |
| Completa (T45 a T64) | 20 tareas | 2 a 3 horas | "Promover" espera al motor del Estudio |
| Verificación real | 1 sesión | 30 a 45 minutos | Gasto pequeño, confirmado por el propietario |

## Criterios de "hecho" global (MVP)

1. Todas las pruebas de API y UI en verde, sin claves ni modelos reales.
2. Ningún ciclo arranca sin el diálogo de coste y el servidor valida la cifra.
3. El coste real nunca supera el tope (prueba automática de invariante, T22).
4. La memoria en disco solo cambia al aplicar lecciones aprobadas (T23, T26).
5. El archivo de ningún agente se modifica (comprobado en T33 con un agente de prueba).
6. Una lección solo entra si mejora la práctica y no empeora el control (T21).
7. Un ciclo sin mejora no sube de nivel (T26).
8. La UI y los textos están en español, y README dice lo que existe y lo que no.

## Revisión contra `AGENTS.md`

| Regla | Dónde se cumple |
|---|---|
| Sin claves de usuario en repo, logs o paquetes; pruebas sin claves ni modelos reales | Reglas de trabajo, T16, T44 |
| Coste con confirmación | T17, T29, T37 |
| Contenido externo es dato | T07, T15 |
| Sin franquicias | Solo "nivel", "XP", "gimnasio" |
| Dependencias nuevas con revisión | Regla de trabajo (ninguna prevista) |
| Texto de UI en español; código en inglés; docs en español | Reglas de trabajo, bloque F |
| No afirmar lo no construido | T44 |
| Commit y push solo si lo pide el propietario | Reglas de trabajo |
