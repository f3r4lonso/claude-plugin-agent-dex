# Estudio: editor completo del agente (diseño)

> Complementado por `docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md`; donde se contradicen, manda ese

> Ampliado el 2026-11-02 por [`personalidad-y-estilos-diseno.md`](personalidad-y-estilos-diseno.md): pestaña **Personalidad** (opcional) y estilos libres de apariencia. Sobre esos dos temas manda ese documento.

> Estado: propuesta para aprobación del propietario (2026-10-29). Sustituye el significado antiguo de "Estudio de imagen" en `proyecto.md` (F13), `diseno-ui.md` (4.11) y `roadmap.md` (Fase 8): la generación de imagen pasa a ser la pestaña **Apariencia** del Estudio. Esos documentos se actualizarán cuando se apruebe este.
>
> Los campos de Claude Code marcados con (V) están **por verificar contra la documentación oficial vigente** antes de implementar (regla de `AGENTS.md`); es la tarea 0 del plan.

## 1. Qué es el Estudio, en una frase

Es el taller donde editas **todo lo que define a un agente**: quién es, qué reglas sigue, qué sabe hacer, qué herramientas y skills tiene, qué ha aprendido y cómo se ve. Cada cambio se guarda con copia de seguridad, se puede probar antes de fijarlo y se puede deshacer.

## 2. Brainstorming

### 2.1 Contexto que condiciona el diseño

- Un agente de Claude Code es **un solo archivo `.md`**: encabezado YAML (frontmatter) + texto con las instrucciones. Las skills son carpetas con `SKILL.md`. Hoy la app **solo lee** estos archivos (`discovery.py`).
- Agentes reales del propietario usan los campos `name`, `description`, `tools`, `model`, `color` y `skills`. Hay 15 con `model: inherit`, 4 con `sonnet`, 3 con `opus`.
- El chat de la app añade el cuerpo del agente al prompt del sistema y solo permite herramientas de lectura; hoy **no aplica** el campo `tools` del archivo. El chat de prueba del Estudio debe respetar `tools` (ver 4.6).
- El **Gimnasio** aplicará lecciones aprobadas; las lecciones **nunca** amplían permisos (`gym.md`). El Estudio es dueño del motor de escritura.

### 2.2 Preguntas al propietario y suposiciones

| Pregunta | Suposición (hasta que respondas) |
|---|---|
| ¿Quién usará el Estudio: tú o también personas no técnicas? | Personas no técnicas. Lenguaje simple y ayudas en cada campo. |
| ¿Quieres ver y editar el archivo "crudo"? | Sí, como modo avanzado; por defecto formulario. |
| ¿Editar agentes de plugins instalados? | No directamente (se pisarían al actualizar el plugin): "Duplicar para editar". |
| ¿Editar skills o solo asignarlas? | MVP: solo asignar, buscar e instalar. Editar el texto de una skill es versión completa. |
| ¿Dónde guardar lo que no existe en Claude Code (apariencia, funciones guardadas)? | Fuera del archivo del agente, en `~/.agent-dex/`, para no ensuciarlo ni romperlo. |
| ¿Probar cambios cuesta dinero? | Sí; tope bajo por defecto (0,25 $ y 5 turnos), mostrado y confirmado antes de cada prueba. |
| ¿Qué pasa si cambio un agente mientras otro lo está usando? | Se avisa; la sesión en curso sigue con la versión anterior. |
| ¿Cuántas copias de seguridad guardar? | Todas durante 30 días; luego se conservan las últimas 50 más las marcadas. |
| ¿Codex y Copilot ahora? | No; solo dejar el diseño preparado (sección 9). |

### 2.3 Tres enfoques

| Enfoque | Ventajas | Desventajas |
|---|---|---|
| **A. Solo formulario** | Fácil para no técnicos; validación sencilla; difícil romper el archivo | Los campos que la app no conoce se pierden o quedan ocultos; poca transparencia; frustra a quien sabe YAML |
| **B. Solo editor de texto** | Máxima libertad; trivial de construir | Un error de YAML rompe el agente; mala experiencia para no técnicos; sin ayudas |
| **C. Híbrido (formulario + vista del archivo, con modo avanzado)** | Lo mejor de ambos: guiado por defecto, transparente, y nada se pierde porque lo desconocido se conserva tal cual | Más trabajo: hay que mantener sincronizados formulario y texto y conservar el formato exacto |

**Recomendación: C (híbrido).** Encaja con "no soy desarrollador" (formulario con ayudas) y con la regla "nunca perder nada" (el motor conserva campos desconocidos, comentarios y formato). El modo avanzado se activa con un interruptor y edita el archivo completo con validación en vivo.

## 3. Diseño por secciones

### 3.1 Pantalla

Se entra desde la ficha del agente (botón **Editar en el Estudio**) o desde la barra superior. Pestañas dentro del Estudio:

| Pestaña | Para qué |
|---|---|
| **Identidad** | Nombre, descripción ("cuándo usarlo"), modelo, color |
| **Instrucciones** | Rol, reglas, formato de salida, límites, funciones |
| **Personalidad** (opcional) | Cómo habla y trabaja el agente; por defecto, ninguna. Solo estilo: nunca cambia permisos ni reglas |
| **Herramientas y permisos** | Qué puede tocar y cuánta libertad tiene |
| **Skills** | Las que usa, buscar e instalar nuevas |
| **Memoria** | Lecciones que le aplican (las gestiona el Gimnasio; aquí se ven y se desactivan) |
| **Apariencia** | Estilo (elegido o creado por la persona), personaje, animaciones (antes "Estudio de imagen") |
| **Versiones** | Historial, comparar, revertir |

Siempre visible: a la izquierda el formulario de la pestaña; a la derecha **"El archivo resultante"** (solo lectura, con los cambios resaltados); arriba el estado ("Sin cambios", "3 cambios sin guardar", "El archivo cambió fuera de la app"); abajo **[Probar]**, **[Ver cambios]**, **[Guardar]** y **[Descartar]**.

```text
 Estudio · Revisor de contratos   (usuario · ~/.claude/agents/revisor.md)   ● 3 cambios sin guardar
 [Identidad][Instrucciones][Personalidad][Herramientas][Skills][Memoria][Apariencia][Versiones]
 ┌ Formulario ───────────────────────┐ ┌ El archivo resultante ───────────────┐
 │ Nombre        [revisor-contratos] │ │ ---                                   │
 │ Cuándo usarlo [Úsalo cuando…    ] │ │ name: revisor-contratos               │
 │ Modelo        (Heredar ▾)         │ │ description: Úsalo cuando…            │
 │ Color         ● azul ▾            │ │ tools: Read, Grep                     │
 └───────────────────────────────────┘ └───────────────────────────────────────┘
 [Probar]   [Ver cambios]   [Descartar]   [Guardar]        ⚙ Modo avanzado
```

### 3.2 Qué se edita y dónde vive realmente

| Campo en el Estudio | Dónde vive | Formato / notas |
|---|---|---|
| Nombre | Archivo: frontmatter `name` | Minúsculas, números y guiones (V). Es el identificador; el nombre del archivo no cambia salvo que lo pidas |
| Descripción (cuándo usarlo) | Archivo: `description` | Texto; es lo que Claude lee para decidir cuándo delegar. Se recomienda empezar por "Úsalo cuando…" |
| Modelo | Archivo: `model` | `inherit`, alias (`sonnet`, `opus`, `haiku`) o id completo `claude-…` (V). Vacío = hereda |
| Color | Archivo: `color` | Valores de una lista corta (V) |
| Herramientas permitidas | Archivo: `tools` | Lista separada por comas. **Ausente = hereda todas** (se avisa con claridad) |
| Herramientas prohibidas | Archivo: `disallowedTools` (V) | Solo se muestra si el archivo ya lo tiene o la verificación lo confirma |
| Permisos | Archivo: `permissionMode` (V) y, en proyecto, reglas en `.claude/settings.json` (solo lectura en el MVP) | Se explica en simple: "pregunta siempre", "acepta ediciones", "solo planifica" |
| Instrucciones del sistema | Archivo: cuerpo Markdown tras el frontmatter | Texto libre; el editor guiado lo trocea por títulos `##` |
| Funciones que sabe hacer | Archivo: sección `## Funciones` del cuerpo (lista corta). Opcional, versión completa: **tareas guardadas** en `~/.agent-dex/` | Claude Code no tiene un campo "funciones"; no se inventa uno |
| Skills asignadas | Archivo: `skills` (lista) (V) | Nombres de skills; instalarlas es otra acción (3.5) |
| Memoria / lecciones | `~/.agent-dex/memory/<agente>/lessons.md` y **bloque gestionado** dentro del cuerpo del archivo (3.4) | El Gimnasio la escribe; el Estudio la muestra y permite desactivar lecciones |
| Personalidad (rasgos, voz, detalles) | Archivo: bloque gestionado `agent-dex:personality` al final del cuerpo; solo origen `studio` | Opcional; ver `personalidad-y-estilos-diseno.md` 2.3 |
| Apariencia: estilo, personaje, arquetipo, accesorio, imágenes | `~/.agent-dex/appearance/<agente>/`; los estilos en `~/.agent-dex/styles/<id>/` | Nunca en el archivo del agente |
| Apariencia: color | Archivo: `color` | Se comparte con la pestaña Identidad |
| Campos desconocidos (`hooks`, `mcpServers`, etc.) | Archivo, intactos | El formulario no los toca; el modo avanzado sí |

Regla de oro: **el Estudio nunca inventa campos**. Si un campo no está verificado en la documentación vigente, solo se muestra cuando el archivo ya lo contiene, en solo lectura.

### 3.3 Instrucciones guiadas

Cuatro tarjetas con ayuda en lenguaje simple y ejemplos desplegables:

| Tarjeta | Pregunta que responde | Título en el archivo |
|---|---|---|
| Rol | ¿Quién eres y para qué existes? | texto inicial (antes del primer `##`) o `## Rol` |
| Reglas | ¿Qué debes hacer siempre y qué nunca? | `## Reglas` |
| Formato de salida | ¿Cómo entregas el resultado? | `## Formato de salida` |
| Límites | ¿Cuándo debes parar o preguntar? | `## Límites` |
| Funciones | ¿Qué tareas sabes hacer? | `## Funciones` |
| Otras secciones | Todo lo demás del archivo | se conserva tal cual |

- Se reconocen títulos equivalentes en inglés (`Role`, `Rules`, `Output format`, `Limits`, `Capabilities`). Si el cuerpo no encaja, se muestra un único cuadro "Texto libre" y no se pierde nada.
- **Plantillas de reglas** (se insertan como borrador, nunca se aplican solas): "Revisor cuidadoso", "Investigador que cita fuentes", "Solo lectura estricta", "Pregunta antes de actuar", "Respuestas breves". Viven en un archivo de datos dentro del paquete.
- Contador de tamaño con aviso suave (instrucciones muy largas gastan contexto) y escaneo de secretos antes de guardar (rutas personales, claves).

### 3.4 Memoria y contrato con el Gimnasio

- Las lecciones aprobadas se guardan en `~/.agent-dex/memory/<agente>/lessons.md` (máximo ~30 líneas, según `gym.md`) y se **reflejan en el archivo del agente dentro de un bloque gestionado**:

```text
<!-- agent-dex:lessons:start (no editar a mano; lo gestiona el Gimnasio) -->
- Revisa X antes de Y.
<!-- agent-dex:lessons:end -->
```

  Razón: Claude Code no lee archivos de memoria ajenos; para que las lecciones sirvan también fuera de la app deben estar en el propio archivo.
- El Gimnasio **solo puede escribir ese bloque** (sección 5.7). Si intenta tocar el frontmatter u otro texto, el motor lo rechaza. Así "las lecciones nunca amplían permisos" se cumple por construcción, no por buena fe.
- En la pestaña Memoria: ver lecciones, de qué ronda salieron, desactivar una (crea versión) y abrir el diff.

### 3.5 Skills: buscar, ver, añadir, quitar

- **Las que usa:** lista con nombre, descripción, origen (usuario, proyecto, plugin) y marca "no instalada" si el nombre del archivo no existe.
- **Añadir:** buscador con tres fuentes: skills ya instaladas, Glosario y búsqueda `find-skills`. Cada resultado abre una **vista previa** (descripción, archivos, scripts u hooks marcados "requiere atención").
- **Instalar** reutiliza el flujo de captura del Glosario: commit fijado, revisión automática y **confirmación** antes de copiar nada. Asignarla al agente es un paso aparte (cambia `skills` y pasa por el diff).
- **Quitar:** solo quita el nombre de la lista del agente; no borra la skill.
- El contenido de una skill externa **es dato, no instrucciones**: se muestra escapado, se escanea y nunca se ejecuta ni se pega en las instrucciones del agente.

### 3.6 Validación en vivo

| Comprobación | Tipo | Mensaje (ejemplo) |
|---|---|---|
| Frontmatter válido y cerrado | Error (bloquea guardar) | "El encabezado del archivo no se entiende. Línea 3: falta cerrar el corchete." |
| `name` y `description` presentes | Error | "Falta la descripción: sin ella Claude no sabrá cuándo usar este agente." |
| Nombre con formato válido | Error | "Usa solo minúsculas, números y guiones." |
| Nombre único en el mismo alcance | Error | "Ya existe un agente 'revisor' en tu carpeta de usuario." |
| Mismo nombre en otro alcance | Aviso | "Hay otro 'revisor' en el proyecto; uno tapará al otro." |
| Herramientas conocidas | Aviso | "No conozco la herramienta 'Bsh'. ¿Querías decir 'Bash'?" (comodines `mcp__…` y filtros como `Bash(git:*)` se aceptan) |
| Modelo conocido | Aviso | "Ese modelo no está en la lista; se guardará igual." |
| Sin `tools` | Aviso | "Sin lista de herramientas, este agente puede usar todas." |
| Tamaño | Error / aviso | Archivo > 256 KB error; descripción > 1.024 caracteres aviso |
| Secretos | Error | "Parece que hay una clave en el texto. Quítala antes de guardar." |

### 3.7 Probar el cambio

- Botón **Probar** abre un chat de prueba **con el borrador** (lo no guardado), sin escribir ningún archivo.
- Antes de empezar, una tarjeta muestra y pide confirmar: modelo, herramientas efectivas, **tope de coste (0,25 $ por defecto, máximo 5 $, el límite del servidor)** y tope de turnos (5 por defecto). No es una estimación exacta: es un techo.
- Herramientas efectivas = las del borrador **∩ solo lectura**. Escribir o ejecutar en una prueba exige permiso por acción, como en el chat normal.
- Comparar: **"Probar con la versión guardada"** lanza la misma pregunta con la versión anterior para ver la diferencia lado a lado (un segundo coste, confirmado aparte).
- Sin autenticación de Claude Code, el botón explica qué falta; las pruebas automáticas de la app nunca llaman a modelos reales.

### 3.8 Comparar antes y después

- **Ver cambios** muestra, primero, un resumen en frases ("Cambió el modelo: heredar → sonnet", "Añadiste la herramienta Bash") y, debajo, el diff línea a línea con colores y texto ("añadido", "quitado") para no depender solo del color.
- Se usa antes de guardar, en la pestaña Versiones (cualquier versión contra la actual) y en las lecciones del Gimnasio.

### 3.9 Seguridad: confirmaciones que amplían poder

Si un cambio **da más poder** al agente se muestra un cuadro obligatorio con el riesgo en lenguaje simple, y hay que marcar "Entiendo" para guardar:

| Cambio detectado | Texto de riesgo |
|---|---|
| Añadir `Bash` | "Podrá ejecutar comandos en tu ordenador." |
| Añadir `Write`, `Edit`, `NotebookEdit` | "Podrá crear y modificar archivos." |
| Añadir `WebFetch`, `WebSearch` o herramientas `mcp__…` | "Podrá salir a internet / usar un servicio externo." |
| Quitar la lista `tools` (hereda todo) | "Podrá usar todas las herramientas, incluidas las que añadas en el futuro." |
| Permiso más permisivo (p. ej. aceptar ediciones, saltar permisos) | "Hará cosas sin preguntarte." (el modo de saltar permisos exige además escribir el nombre del agente) |
| Añadir hooks o servidores MCP en modo avanzado | "Ejecutará programas propios en tu ordenador." |
| Asignar una skill con scripts o hooks | "Esta skill incluye programas que se pueden ejecutar." |
| Revertir a una versión con más poder que la actual | Igual que arriba |

Reducir poder no pide confirmación. La confirmación es **del servidor**, no solo de la pantalla (ver 5.4).

## 4. Motor de edición de agentes (contrato con el Gimnasio)

Módulo propio, sin interfaz: `api/src/agent_dex/agent_editor.py`. Es lo único que escribe archivos de agentes en toda la app (Estudio, Gimnasio, Creador futuro).

### 4.1 Garantías

| Garantía | Cómo se cumple |
|---|---|
| **Nunca se sobrescribe sin copia** | Antes de escribir se guarda la versión actual y se verifica que la copia se leyó bien (hash). Si la copia falla, no se escribe |
| **Sin perder formato** | No se reescribe todo el YAML: el frontmatter se divide en bloques por clave; solo se reemplazan los bloques cambiados. Se conservan comentarios, orden, claves desconocidas, tipo de salto de línea (LF/CRLF), BOM y salto final |
| **Escritura atómica** | Archivo temporal en la misma carpeta, `fsync`, `os.replace`; en Windows se reintenta 3 veces si el archivo está en uso; si falla, el original queda intacto |
| **Versiones automáticas** | `~/.agent-dex/versions/<agente>/` con un archivo `.md` por versión y un `.json` de metadatos (fecha, hash, origen, nota, versión padre, ronda del Gimnasio). Legibles sin la app |
| **Revertir** | A cualquier versión; revertir es una escritura más (crea versión nueva, nunca borra historia) |
| **Cambios externos** | Cada lectura devuelve un `hash`; guardar exige el `hash` base. Si el archivo cambió fuera de la app: 409 y no se pisa nada |
| **Alcance** | `user` (`~/.claude/agents`), `project` (`.claude/agents`), `plugin` (solo lectura) |
| **Rutas seguras** | El cliente nunca envía rutas: envía el `id` del recurso y el servidor resuelve la ruta. Se comprueba que la ruta resuelta (siguiendo enlaces simbólicos) esté dentro de una raíz permitida |
| **Límites** | Archivo ≤ 256 KB para editar (512 KB para leer, como hoy); cuerpo de petición ≤ 1 MB; nota ≤ 200 caracteres |

### 4.2 Identidad de la carpeta de versiones

`<agente>` = `<alcance>--<nombre-de-archivo-sin-extensión>`; para proyectos se antepone un resumen corto de la ruta del proyecto (`project-ab12cd34--revisor`). Se basa en el nombre de **archivo**, no en `name`, para que renombrar el agente no corte su historial.

### 4.3 Retención

- Todas las versiones durante 30 días; después se conservan las últimas 50 más las **marcadas** y la **inicial** (la primera vez que la app vio el archivo).
- Aviso si la carpeta de un agente supera 20 MB. Nunca se borra algo automáticamente sin dejar al menos la versión inicial.

### 4.4 Cambios externos

- Al abrir el Estudio y antes de cada guardado se compara el hash.
- Mientras el Estudio está abierto, una comprobación ligera cada 3 segundos (solo del archivo abierto) emite el evento `agent.external_change`.
- Si cambió fuera: banner "Este archivo cambió fuera de la app" con tres opciones: **Cargar el nuevo** (tus cambios quedan en pantalla como borrador, copiables), **Ver diferencias**, **Guardar los míos encima** (el archivo actual se guarda antes como versión con origen "externo" y se vuelve a pedir confirmación).
- La versión "externa" se archiva siempre al detectarla, para que nada de lo hecho fuera se pierda.

### 4.5 Plugins

Los agentes de plugins son de solo lectura (se pisarían al actualizar el plugin). Botón **Duplicar para editar**: copia a `user` o `project`, con un nombre nuevo propuesto (`<nombre>-mio`), y abre la copia. Aviso: si el nombre queda igual, el duplicado puede tapar al original.

### 4.6 Qué ve el chat de prueba

`sessions.py` recibe un agente "en memoria" (nombre, cuerpo, modelo, herramientas del borrador) en vez de leerlo del disco. Se reutiliza todo lo demás: permisos en tarjetas, topes, eventos. Cambio previsto: aplicar `tools` (intersección con solo lectura) también al chat normal, para que probar y usar den el mismo resultado.

## 5. API

Todas las rutas van bajo `/api/studio`, con el token de arranque y la validación Host/Origin ya existentes. `{id}` es el id de recurso que ya entrega `/api/dex`.

### 5.1 Interna (Python)

| Función | Entrada | Salida | Errores |
|---|---|---|---|
| `read(id)` | id | `AgentDoc` (campos, cuerpo, secciones, hash, alcance, editable, avisos) | `NotFound`, `TooLarge`, `UnsupportedEncoding` |
| `plan(id, edit)` | edición (parche de campos, cuerpo, bloque) | `EditPlan` (archivo resultante, diff, cambios en frases, riesgos, errores) | `InvalidAgent` |
| `apply(plan, base_hash, confirmed_risks, source, note, ref)` | plan + hash base + riesgos confirmados + origen (`studio`, `gym`, `revert`, `external`) + nota | `Version` | `ReadOnly`, `Conflict`, `ConfirmationRequired`, `InvalidAgent`, `Locked`, `BackupFailed` |
| `list_versions(id)` / `get_version(id, vid)` | id (+ vid) | metadatos / contenido | `NotFound` |
| `revert(id, vid, base_hash, confirmed_risks)` | | `Version` | igual que `apply` |
| `duplicate(id, scope, new_name)` | | id nuevo | `NameTaken`, `PathNotAllowed` |
| `set_managed_block(id, block, content, base_hash, source, ref)` | `block` solo `lessons` | `Version` | `ForbiddenForSource`, `Conflict`, `TooLarge` |
| `check_external(id, known_hash)` | | `{changed, current_hash}` | |

### 5.2 Leer

| Método y ruta | Entrada | Salida |
|---|---|---|
| `GET /api/studio/agents/{id}` | | `{id, scope, editable, read_only_reason, display_path, hash, mtime, frontmatter: {name, description, model, color, tools[], skills[], extra_keys[]}, body, sections[], managed_blocks{lessons}, warnings[]}` |
| `GET /api/studio/catalog` | | herramientas conocidas con riesgo en lenguaje simple, modelos, colores, plantillas de reglas y fecha de verificación |
| `GET /api/studio/skills?q=&source=` | texto, fuente (`installed`, `catalog`, `find`) | resultados `{name, description, source, installed, needs_attention, preview_id}` |

### 5.3 Validar y comparar (no escriben)

| Método y ruta | Entrada | Salida |
|---|---|---|
| `POST /api/studio/agents/{id}/validate` | `{frontmatter, body}` (borrador) | `{ok, errors[], warnings[], rendered_file}` |
| `POST /api/studio/agents/{id}/diff` | `{frontmatter, body, against: "current" \| version_id}` | `{changes[] (frases), hunks[], risks[{id, text, level}], needs_confirmation}` |

### 5.4 Guardar

| Método y ruta | Entrada | Salida | Errores |
|---|---|---|---|
| `PUT /api/studio/agents/{id}` | `{base_hash, frontmatter, body, note?, confirmed_risks[]}` | `{hash, version_id}` | 403 `read_only`, 404, 409 `conflict` (con `current_hash` y `current_file`), 413 `too_large`, 422 `invalid` (lista de errores), 428 `confirmation_required` (lista de riesgos), 423 `locked` (archivo en uso), 500 `backup_failed` |

La confirmación se **recalcula en el servidor**: aunque la pantalla no la pida, si el plan amplía poder y falta el riesgo en `confirmed_risks`, responde 428. El origen siempre es `studio` en esta ruta.

### 5.5 Versiones

| Método y ruta | Entrada | Salida |
|---|---|---|
| `GET /api/studio/agents/{id}/versions` | | `[{id, at, source, note, hash, label, ref, size}]` |
| `GET /api/studio/agents/{id}/versions/{vid}` | | `{meta, content}` |
| `POST /api/studio/agents/{id}/versions/{vid}/revert` | `{base_hash, confirmed_risks[]}` | `{hash, version_id}`; mismos errores que guardar |
| `PATCH /api/studio/agents/{id}/versions/{vid}` | `{label?}` | `{ok}` (marcar para no borrar) |

### 5.6 Cambios externos, duplicar y probar

| Método y ruta | Entrada | Salida / errores |
|---|---|---|
| `GET /api/studio/agents/{id}/external` | `?known_hash=` | `{changed, current_hash}` |
| `POST /api/studio/agents/{id}/duplicate` | `{scope: "user" \| "project", new_name}` | `{id}`; 409 `name_taken`, 422 |
| `POST /api/studio/agents/{id}/test-sessions` | `{frontmatter, body, prompt, max_budget_usd, max_turns, confirmed: true}` | `{session_id}` (después usa los endpoints y eventos de sesión que ya existen); 400 si falta `confirmed`; topes forzados por el servidor |

### 5.7 Contrato con el Gimnasio

| Método y ruta | Entrada | Salida |
|---|---|---|
| `GET /api/studio/agents/{id}/memory` | | `{lessons: [{id, text, round, active}], block_hash}` |
| `PUT /api/studio/agents/{id}/memory` | `{base_hash, lessons[], ref: "gym:<sesión>:<ronda>", note}` | `{hash, version_id}` |

Reglas: origen `gym` solo puede escribir el bloque `lessons`; el servidor ignora y rechaza (403 `forbidden_for_source`) cualquier intento de cambiar frontmatter u otro texto. Todo lo que el Gimnasio escribe crea versión con `ref`, así "revertir una lección" es revertir a la versión anterior. El usuario aprueba el diff antes (regla de `gym.md`). En código, el Gimnasio llama a `set_managed_block(...)`; no hay otra vía de escritura.

### 5.8 Apariencia

| Método y ruta | Entrada | Salida |
|---|---|---|
| `GET /api/studio/agents/{id}/appearance` | | `{archetype, accessory, palette, images{portrait, states{}}, provider_configured}` |
| `PUT /api/studio/agents/{id}/appearance` | `{archetype, accessory, palette}` | igual |
| `POST /api/studio/estimate` / `POST /api/studio/generate` | ya definidos en `stack-tecnico.md`; generar exige `confirmed_cost` | imagen o error |
| `POST /api/studio/agents/{id}/appearance/upload` | imagen (PNG, ≤ 2 MB, validada) | igual que GET |

### 5.9 Eventos WebSocket (`/ws`)

| Evento | Datos | Cuándo |
|---|---|---|
| `agent.changed` | `{id, hash, source, version_id}` | Tras cualquier escritura del motor (Dex y Sala refrescan) |
| `agent.external_change` | `{id, current_hash}` | El archivo abierto cambió fuera de la app |
| `agent.conflict` | `{id}` | Un guardado fue rechazado por conflicto (para avisar a otras pestañas) |
| `studio.test.*` | los de sesión existentes | Chat de prueba |

## 6. Modelo de datos

| Qué | Dónde | Campos principales |
|---|---|---|
| Versiones | Archivos `~/.agent-dex/versions/<agente>/<aaaammdd-hhmmss>-<hash8>.md` + `.json` | `at`, `hash`, `parent`, `source`, `note`, `label`, `ref`, `scope`, `original_path_display` |
| Apariencia | `~/.agent-dex/appearance/<agente>/appearance.json` + imágenes | `archetype`, `accessory`, `palette`, `images`, `speed` |
| Memoria | `~/.agent-dex/memory/<agente>/lessons.md` (+ `rounds/` del Gimnasio) | lista de lecciones con ronda |
| Tareas guardadas (versión completa) | Tabla SQLite `agent_tasks` | `agent_key`, `title`, `prompt`, `updated` |
| Auditoría | Tabla SQLite `studio_events` | `at`, `agent_key`, `action`, `source`, `version_id` (sin contenido) |

Los archivos son la fuente de verdad de las versiones (se pueden abrir sin la app); no hay índice que se pueda corromper, se recalcula leyendo la carpeta. No se guardan claves en ninguna de estas ubicaciones.

## 7. Estados de la interfaz (textos en español)

| Estado | Qué se ve |
|---|---|
| Cargando | Esqueleto del formulario; "Leyendo el agente…" |
| Vacío (sin agentes) | "Aún no tienes agentes. Captura uno del Glosario o crea el primero." |
| Vacío (sin skills asignadas) | "Este agente no usa skills todavía. [Buscar skills]" |
| Sin cambios | Botón Guardar deshabilitado; "Todo guardado" |
| Cambios sin guardar | Contador; aviso al salir de la pantalla |
| Error de validación | Mensaje junto al campo, y resumen arriba; Guardar deshabilitado con motivo |
| Solo lectura (plugin) | Banner: "Este agente viene de un plugin y no se puede cambiar. [Duplicar para editar]" |
| Conflicto | Banner de 4.4 con tres opciones |
| Archivo en uso | "No se pudo guardar porque otro programa tiene el archivo abierto. Tus cambios siguen aquí. [Reintentar]" |
| Copia fallida | "No se guardó nada porque no se pudo hacer la copia de seguridad." |
| Guardado | "Guardado. Versión creada: hace un momento. [Deshacer]" (Deshacer = revertir) |
| Probando | Chat de prueba con tope visible; "Prueba terminada: coste 0,03 $" |

**Accesibilidad básica (WCAG 2.2 AA):** todo con teclado; etiquetas reales en cada campo y ayudas enlazadas con `aria-describedby`; errores anunciados con `role="alert"`; los diffs no dependen del color (marcas "+" y "−" y texto); foco visible; cuadros de confirmación con foco atrapado y cierre con Esc; respeta "reducir movimiento"; contraste suficiente en el panel del archivo; tamaños de texto ajustables.

## 8. Dónde encaja la generación de imagen

**Recomendación: pestaña "Apariencia" dentro del Estudio** (los tres pasos de `diseno-ui.md` 4.11 pasan a ser su contenido).

Por qué:

1. El personaje es parte de la identidad del agente; separar "Estudio" y "Estudio de imagen" confunde.
2. Comparte datos con el resto (rol, personalidad, color), así que el prompt se compone solo desde lo ya editado.
3. Mantiene la regla de que sin clave todo funciona con arquetipos.
4. Cambiar la apariencia **no toca el archivo del agente** (salvo `color`), así que no mezcla riesgos: sus costes y confirmaciones son propios.

Se mantienen sin cambios: claves del usuario en el almacén seguro, coste estimado y confirmación antes de cada generación, vista previa del prompt compuesto, arquetipos incluidos y subida de imagen propia. Orden: la pestaña existe desde el MVP con arquetipo y color; la generación llega en la versión completa.

## 9. Compatibilidad futura (Codex y Copilot)

Solo ideas; la exportación es otra fase y exige verificar la documentación oficial.

- El editor trabaja sobre un **modelo interno neutral** (`AgentDoc`: identidad, instrucciones por secciones, herramientas, skills, memoria) y un **adaptador de Claude** que lo traduce a archivo. Añadir un destino es escribir otro adaptador `AgentDoc ↔ formato`, sin tocar pantallas.
- Las secciones guiadas (Rol, Reglas, Formato, Límites, Funciones) son texto Markdown y viajan bien a `AGENTS.md` (Codex) o a instrucciones de Copilot.
- Campos sin equivalente (herramientas con nombres de Claude, `permissionMode`, hooks, modelo) irían al **informe de pérdidas**; en la interfaz se podría mostrar una insignia "se perdería en Codex".
- El catálogo de herramientas lleva una columna por cliente, vacía por ahora, para mapear nombres más adelante.
- La escritura sigue pasando por el mismo motor (copia, versiones, conflicto), con raíces permitidas por cliente.

## 10. MVP frente a versión completa

| Capacidad | MVP | Completa |
|---|---|---|
| Motor (versiones, atómico, conflicto, alcance) | Sí | Sí |
| Identidad, herramientas y permisos del archivo | Sí | Sí |
| Instrucciones en cuadros guiados + texto libre | Sí | + plantillas y secciones personalizadas |
| Vista del archivo al lado + modo avanzado | Vista (solo lectura) | Modo avanzado editable |
| Validación en vivo | Sí | + secretos y sugerencias |
| Diff legible y confirmación de riesgos | Sí | Sí |
| Versiones y revertir | Sí | + marcar, comparar dos versiones |
| Skills: ver, asignar, quitar | Sí | + buscador `find-skills` con vista previa e instalación |
| Probar en chat con topes | Sí | + comparar con la versión guardada |
| Memoria (ver y desactivar) | Contrato listo; vista simple | Edición completa con Gimnasio |
| Apariencia | Arquetipo y color | Generación con clave propia, animaciones, subida |
| Plugins: duplicar para editar | Sí | Sí |
| Tareas guardadas | No | Sí |
| Editar texto de una skill | No | Sí |

## 11. Estimación

Unidades: **sesiones de trabajo** de 2 a 3 horas con ayuda de IA, una persona.

| Bloque | Sesiones |
|---|---|
| Tarea 0: verificar formato vigente de Claude Code | 1 |
| Motor de edición + pruebas | 5–6 |
| API del Estudio | 3 |
| Pantalla: Identidad, Herramientas, Instrucciones, Versiones, diff, confirmaciones | 7–8 |
| Chat de prueba | 2 |
| Skills (ver y asignar) | 2 |
| Apariencia mínima | 1–2 |
| **MVP total** | **21–24 sesiones (unas 3 a 4 semanas)** |
| Buscador de skills e instalación | 3 |
| Modo avanzado editable y plantillas | 3 |
| Generación de imagen (antes Fase 8) | 8–10 (ya estimado en 2–3 semanas) |
| Tareas guardadas y comparar pruebas | 3 |
| **Versión completa** | **+17–19 sesiones, aprox. 6 a 7 semanas más** |

## 12. Métricas de éxito

| Métrica | Objetivo |
|---|---|
| Pérdida de datos por guardado | 0 casos; pruebas de ida y vuelta byte a byte en todo agente de ejemplo |
| Un no técnico cambia una regla y la prueba | ≤ 3 minutos, sin ayuda, en 3 de 3 personas de prueba |
| Cambios que amplían poder guardados sin confirmación | 0 |
| Guardados con copia verificada | 100 % |
| Conflictos que pisan cambios externos | 0 |
| Tiempo de abrir el Estudio | < 1 s con 100 agentes |
| Reversiones que dejan el archivo idéntico a la versión elegida | 100 % |

## 13. Riesgos

| Riesgo | Respuesta |
|---|---|
| Campos de Claude Code cambian o hay más de los verificados | Tarea 0; catálogo en archivo de datos con fecha; lo desconocido se conserva y no se edita |
| El formulario rompe el formato del archivo | Edición por bloques, no reescritura total; pruebas de ida y vuelta |
| Windows bloquea el archivo al guardar | Reintentos; mensaje claro; original intacto |
| Un usuario concede demasiado poder sin entenderlo | Riesgo en lenguaje simple, confirmación del servidor, permiso extremo pide escribir el nombre |
| El Gimnasio intenta ampliar poder | El motor solo le deja escribir el bloque `lessons` |
| Coste de las pruebas | Topes y confirmación; intersección con solo lectura |
| Skills externas con instrucciones maliciosas | Dato, no instrucción; escaneo; nunca se mezclan en el prompt |
| Dos ventanas editando a la vez | Hash base + evento de conflicto |
| Carpeta de versiones crece | Retención y aviso de tamaño |
| Prometer más de lo hecho | Etiqueta "en diseño" hasta que exista; no afirmar nada en README ni UI antes |

## 14. Preguntas abiertas para el propietario

1. ¿Aceptas que la generación de imagen sea la pestaña **Apariencia** y que la Fase 8 pase a ser parte del Estudio?
2. ¿Aceptas el **bloque gestionado** de lecciones dentro del archivo del agente (visible, con marcas)? La alternativa es que las lecciones solo se apliquen cuando el agente corre dentro de Agent Dex.
3. ¿Quieres poder editar agentes del **proyecto** desde el MVP o solo los de tu carpeta de usuario?
4. ¿El tope de prueba por defecto de 0,25 $ y 5 turnos te parece bien?
5. ¿Se permite elegir el modo extremo "saltar permisos" en un agente? Propuesta: sí, pero con confirmación escrita; o no ofrecerlo en absoluto.
6. ¿Retención de versiones (30 días y luego 50) o conservar todo siempre?
7. ¿Las "funciones" son solo una sección de texto (propuesta) o quieres tareas guardadas con botón de ejecutar desde el MVP?
8. ¿Quién ha de aprobar el diff de una lección: siempre tú, o puede haber "aprobación automática" cuando la nota sube? (Propuesta: siempre tú.)

## 15. Revisión contra `AGENTS.md`

| Regla | Cumplimiento |
|---|---|
| Sin franquicias | Apariencia usa arquetipos originales; sin cambios |
| Claves de usuario, almacén seguro, nunca en repo ni logs | Sin claves en versiones, auditoría ni pruebas |
| Pruebas sin claves ni modelos reales | Chat de prueba cubierto con `FakeClient`; la generación de imagen con proveedor simulado |
| Coste o vista previa y confirmación | Pruebas y generación piden confirmación; instalar de skills con vista previa |
| Contenido externo es dato | Skills y catálogo: escapado, escaneado, nunca ejecutado |
| Commit fijado en catálogo | La instalación reutiliza la captura del Glosario |
| Formatos verificados antes de implementar | Tarea 0 del plan; campos (V) |
| UI en español, código en inglés, docs en español | Sí |
| Escribir en carpetas de clientes con confirmación y solo en rutas permitidas | Ruta resuelta por el servidor, raíces permitidas, copia previa |
| No afirmar funciones inexistentes | El Estudio sigue "en diseño" en README y UI |
