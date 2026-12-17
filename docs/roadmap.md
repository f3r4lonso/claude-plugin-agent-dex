# Hoja de ruta

Estimaciones para una persona trabajando con ayuda de IA; son orientativas y se revisan al cerrar cada fase. **Antes de escribir código de producto se cierra la Fase 1 (definición técnica).**

## Estado actual (2026-10-29, fin de sesión)

**Publicado:** beta `0.1.0-beta.1` en GitHub (tag `v0.1.0-beta`, CI verde en Linux, macOS y Windows, plugin validado e instalable con `marketplace add` + `install`). Incluye Dex, Sala en vivo, chat y tareas con permisos, Bandeja, workflows lineales con humano en el circuito y Glosario con captura.

**Hecho y probado en local, sin publicar (sin commit):**
- **Consola integrada:** panel inferior global, presente en todas las vistas, con una sola sesión por pestaña que sobrevive al cambiar de vista. Arranca **PowerShell** por defecto (shell del sistema en Linux y macOS); botón `+ Claude` abre Claude Code en otra pestaña. Hasta 8 pestañas, altura ajustable, botón Ampliar, foco devuelto a la terminal tras pulsar botones. Backend: `api/src/agent_dex/terminal.py` y `terminal_ws.py` (WebSocket `/ws/terminal`, protegido por el código de arranque); frontend: `web/src/ConsoleDock.tsx`. Dependencias nuevas: `@xterm/xterm` 6.0.0, `@xterm/addon-fit` 0.11.0 y `pywinpty` (solo Windows), todas MIT y sin avisos. 33 pruebas de API y 9 de UI pasan.
- **Cambio de seguridad pendiente de documentar en `docs/security.md`:** la consola ahora abre una terminal normal, no solo `claude`. Sigue limitada a `127.0.0.1` con token, Host y Origin validados.

**Diseñado y planificado (documentos listos, sin código):**
- Gimnasio: [`gimnasio-diseno.md`](gimnasio-diseno.md) y [`gimnasio-plan.md`](gimnasio-plan.md) (44 tareas MVP + 20 completas).
- Estudio, ahora como editor completo del agente: [`estudio-diseno.md`](estudio-diseno.md) y [`estudio-plan.md`](estudio-plan.md) (40 tareas). Ver la sección «Gimnasio y Estudio» más abajo.

**Entorno:** Superpowers 7.0.0 instalado a nivel de usuario (marketplace oficial; requiere reiniciar Claude Code para ver sus skills).

## Vista general

| Fase | Nombre | Duración aprox. | Salida clave |
|---|---|---|---|
| 0 | Documentación | hecha | Estos documentos |
| 1 | **Definición técnica** (pruebas de concepto y decisiones) | 1–2 semanas | ADRs aprobados; riesgos técnicos resueltos |
| 2 | Cimientos | 1–2 semanas | Plugin instalable; API + UI vacías servidas con `uvx`; CI |
| 3 | Dex y Sala | 2–3 semanas | Descubrimiento real, fichas, estados y animaciones de arquetipo |
| 4 | Glosario y captura | 2 semanas | Catálogo semilla; captura con revisión y confirmación |
| 5 | Chat y ejecución | 2–3 semanas | Chat interactivo y tareas no interactivas con límites |
| 6 | Bandeja y workflows | 3–4 semanas | Editor, motor, humano en el circuito, reanudación |
| 7 | Creador guiado y buscador de skills | 2 semanas | De idea a agente en ≤ 8 preguntas |
| 8 | Estudio de imagen | 2–3 semanas | Imagen y animaciones con claves propias |
| 9 | Gimnasio | 3 semanas | Rondas, evaluador, memoria, curva, revertir |
| 10 | Exportar (Codex, Copilot) y compartir | 2–3 semanas | Exportadores con informe de pérdidas; paquetes |
| 11 | Pulido y lanzamiento 1.0 | 2 semanas | Accesibilidad, instalación limpia en 3 sistemas, documentación |

Total orientativo: 5–7 meses. Un **v0.1 público** es posible tras la Fase 4 (Dex, Sala, Glosario).

## Fase 1 — Definición técnica (detalle)

Objetivo: eliminar incertidumbre antes de construir. Cada punto termina en un ADR corto (decisión, alternativas, razón) en `docs/adr/`.

| Nº | Tarea | Pregunta que responde | Resultado |
|---|---|---|---|
| 1.1 | Prueba: lanzar y controlar Claude Code desde Python (SDK y modo sin pantalla), con streaming y permisos | ¿Podemos hacer chat y tareas con permisos en la UI? | ADR-002 |
| 1.2 | Prueba: hooks de subagentes → API local | ¿Bastan los eventos para la Sala? | ADR-003 |
| 1.3 | Prueba: UI compilada dentro del wheel, servida por FastAPI, lanzada con `uvx` en Windows, macOS y Linux | ¿La instalación de una línea funciona? | ADR-004 |
| 1.4 | Prueba: generar personaje + 2 animaciones con 2 proveedores de imagen y recorte automático | ¿Hay coherencia suficiente? ¿Qué cuesta? | ADR-005, ajusta `prompts-imagen.md` |
| 1.5 | Esquema de datos: agente, versión, ejecución, nodo, pendiente, ronda, captura | ¿Qué se guarda y dónde? | ADR-006 |
| 1.6 | Formato `workflow.yaml` y de traspaso | ¿Cómo se describe un workflow portable? | ADR-007 |
| 1.7 | Seguridad local: token de arranque, Host/Origin, rutas permitidas | ¿Cómo evitamos que una web ajena use la API? | ADR-008 |
| 1.8 | Verificar formatos oficiales actuales de Claude (plugin, agentes, skills, hooks) | ¿Los manifiestos son válidos? | Manifiestos corregidos |
| 1.9 | Verificar formatos de Codex y Copilot | ¿Qué es exportable? | `compatibility.md` completado |
| 1.10 | Revisión de licencias y dependencias (React Flow, Pillow, etc.) | ¿Hay obstáculos de licencia? | `dependencias.md` |
| 1.11 | Prototipo de baja fidelidad de 4 pantallas + prueba con 3 personas | ¿La experiencia se entiende? | Cambios a `diseno-ui.md` |

**Criterio de salida:** los 8 ADRs aprobados, `uvx` funcionando de punta a punta con una página vacía, y la prueba de Claude Code (1.1) funcionando con permisos en pantalla. Si 1.1 o 1.3 fallan, se rediseña antes de continuar.

## Detalle de fases siguientes

### Fase 2 — Cimientos
Estructura del monorepo, `pyproject.toml` y `web/` con tipos generados desde OpenAPI, `/agent-dex:abrir`, token de arranque, CI (pruebas, build, prueba de instalación limpia), publicación automática a PyPI en rama de pruebas.
**Salida:** `/plugin install` + `/agent-dex:abrir` abre una página "Hola" servida por la API.

### Fase 3 — Dex y Sala
Adaptador Claude (lectura), descubrimiento y vigilancia de carpetas, Dex, Ficha (lectura y edición con versiones), sistema visual, sprites de arquetipo, Sala con eventos en vivo.
**Salida:** ves tus agentes reales con su estado en vivo.

### Fase 4 — Glosario y captura
`catalog/index.json` semilla (20–30 entradas, incluida `find-skills`), revisión automática, diálogo de captura, liberar.
**Salida:** capturar y liberar sin efectos secundarios. **Candidato a v0.1 público.**

### Fase 5 — Chat y ejecución
Chat con streaming, tarjetas de permiso, modo no interactivo con límites, historial.

### Fase 6 — Bandeja y workflows
Modelo de pausas, Bandeja, editor de grafo, motor con reanudación tras reinicio, plantillas, protecciones de bucle y coste.

### Fase 7 — Creador guiado y buscador de skills
`dex-guide`, integración con `find-skills`, vista previa y aprobación.

### Fase 8 — Estudio de imagen
Interfaz de proveedores, claves en almacén seguro, composición de prompts, recorte y vista previa, coste y confirmación, arquetipos incluidos.

### Fase 9 — Gimnasio
Ciclo de rondas, evaluador independiente, control contra sobreajuste, memoria y reversión (ver `gym.md`).

### Fase 10 — Exportar y compartir
Adaptadores Codex y Copilot con informe de pérdidas, paquetes `.agentdex`, escaneo de secretos.

### Fase 11 — Pulido y 1.0
Auditoría de accesibilidad con lector de pantalla, pruebas de instalación en Windows/macOS/Linux, documentación de usuario, política de seguridad, plantilla de contribución al catálogo.

## Orden de valor (si hay que recortar)

1. Dex + Sala + Glosario (v0.1)
2. Chat + Bandeja + workflows
3. Estudio de imagen
4. Gimnasio
5. Exportar a Codex/Copilot

## Riesgos y respuesta

| Riesgo | Respuesta |
|---|---|
| Claude Code no permite el control necesario desde Python | Resuelto o replanteado en Fase 1.1; alternativa: ejecutar en terminal incrustado |
| Cambios de formato en los clientes | Adaptadores aislados y pruebas con carpetas de ejemplo; verificación documental por fase |
| Animaciones generadas incoherentes | Arquetipos incluidos como respaldo; edición manual; subir imagen propia |
| Costes inesperados de los usuarios | Estimación obligatoria, topes y confirmación |
| "Entrenar" percibido como más de lo que es | UI siempre muestra métrica real y qué cambia |
| Instalación difícil en otras máquinas | Prueba temprana (1.3) y CI en 3 sistemas |
| Alcance excesivo | Orden de valor y v0.1 tras Fase 4 |

## Decisiones ya tomadas

- Licencia **MIT**.
- UI en React; API en Python (FastAPI).
- Sin login; todo local; prioridad Claude Code.
- Claves de imagen: las de cada usuario, nunca las del autor.
- La consola integrada abre PowerShell por defecto, a petición del propietario.
- El Estudio es dueño del motor de edición de agentes; el Gimnasio nunca escribe directo en el archivo del agente.

## Gimnasio y Estudio (redefinidos el 2026-10-29)

Ambas funciones salen como «en diseño» en la UI porque solo existen como documentos. Se redefinieron así:

| Función | Qué es | Documentos |
|---|---|---|
| **Gimnasio** | El agente entrena con tareas en ciclos de 2 a 5 repeticiones, un evaluador independiente puntúa, se guarda memoria de lo que salió mejor y el agente sube de nivel | `gimnasio-diseno.md`, `gimnasio-plan.md` |
| **Estudio** | Editor completo del agente: reglas, funciones, skills, permisos y apariencia, con versiones y reversión. La generación de imagen pasa a ser su pestaña «Apariencia» (reemplaza el antiguo «Estudio de imagen», Fase 8) | `estudio-diseno.md`, `estudio-plan.md` |

**Orden recomendado: primero Estudio, luego Gimnasio.** El Estudio es dueño del motor de edición de agentes (`agent_editor.py`: escritura atómica, copias en `~/.agent-dex/versions/<agente>/`, revertir, detección de cambios externos). El Gimnasio guarda lecciones en `~/.agent-dex/memory/<agente>/lessons.md`, las inyecta al ejecutar, y solo escribe en el agente un bloque gestionado `lessons` a través de ese motor, de modo que nunca amplía permisos.

**Decisiones del diseño (propuestas por los agentes, pendientes de tu confirmación):**
- El nivel sube solo con mejora medida (≥ 5 puntos y sin empeorar la prueba de control), no por repetir.
- Tope de gasto por ciclo propuesto: 3 USD (máximo duro 10 USD), siempre con confirmación previa.
- Evaluador en sesión aislada; el agente no se evalúa a sí mismo.
- Chat de prueba del Estudio: tope 0,25 USD y 5 turnos, solo herramientas de lectura.

**Preguntas abiertas para el propietario:**
1. ¿Cada ciclo sube de nivel siempre o solo con mejora medida?
2. ¿Tope de gasto por ciclo (3 USD)?
3. ¿Banco de tareas incluido o tareas reales del propietario?
4. ¿Aprobación humana obligatoria de cada lección?
5. ¿Permisos de escritura durante el entrenamiento?
6. ¿Apariencia sustituye a la Fase 8? ¿El bloque de lecciones va dentro del archivo del agente? ¿Se editan agentes de proyecto desde el MVP? ¿Cuánto tiempo se conservan las versiones?

**Riesgo conocido:** los campos de Claude Code marcados (V) en el diseño del Estudio no se verificaron con la documentación oficial; la tarea T0 de su plan lo hace antes de programar.

## Personalidades y estilos libres (añadido el 2026-11-02)

Dos ideas nuevas del propietario, diseñadas en [`personalidad-y-estilos-diseno.md`](personalidad-y-estilos-diseno.md):

- **Personalidad opcional** para cada agente (tono, voz, tiempo libre). Por defecto ninguna; solo estilo, nunca amplía permisos; vive en un bloque gestionado del archivo del agente escrito solo por el Estudio.
- **Estilos libres:** cualquier persona diseña sus agentes y animaciones con el cliente que quiera y los instala como paquete validado. La app incluye el estilo Clásico y un kit de diseño.

Estimación: MVP ≈ 18 días, completo ≈ 26 días; va **después** del motor de edición del Estudio. La Fase 8 («Estudio de imagen») pasa a ser una vía más dentro de Apariencia y Estilos.

**Decisiones (2026-11-02, «sí a todo»):** personalidad dentro del archivo, el Gimnasio mide sin ella, solo imágenes de píxeles en la v1, instalación solo con vista previa y confirmación, color de acento opcional por estilo y biblioteca de personalidades reutilizables (se copian a cada agente).

## Siguiente acción

1. Responder las preguntas abiertas de arriba (empezar por el Gimnasio, preguntas 1 a 5).
2. Publicar `0.1.0-beta.2`: revisar el diff por secretos, commit y push, release, mover los enlaces de instalación a esa etiqueta y documentar el cambio de la consola en `docs/security.md`.
3. Ejecutar la tarea T0 del plan del Estudio (verificar formatos de Claude Code) y construir el motor de edición.
4. Después, el Gimnasio.
5. **E0 hecha (2026-11-02):** formato `style.json` v1 congelado en [`estilos-formato-v1.md`](estilos-formato-v1.md) con esquema y prueba de concepto (`spikes/e0-style-format/probe.py`, 25 casos). T0 del Estudio ya estaba hecha (2026-10-29). **E1 hecha (2026-11-02):** validador y almacén de estilos en `api/src/agent_dex/styles.py` (validar, quitar metadatos, instalar sin sobrescribir, listar, verificar integridad, servir solo imágenes del manifiesto, quitar con confirmación), 113 pruebas nuevas y suite completa en verde (1166). Ampliada el mismo día: los estados y el tiempo libre admiten **GIF, APNG y WebP animado** (retrato, icono y portada siguen fijos; ver `estilos-formato-v1.md` 3.1); 132 pruebas de estilos y suite completa en verde (1185). Sin dependencias nuevas ni rutas de API todavía. Siguen **E2** (mostrar un estilo en Dex, ficha y Sala, con respaldo al Clásico) y **E3** (pantalla Estilos y rutas `/api/styles`).

**Pendientes del propietario:** enviar el plugin a la tienda desde su cuenta (material en `docs/tienda-de-plugins.md`); instalar `uv` para probar el flujo `uvx` (solo el flujo con pip está verificado).

**Otros pendientes:** Creador guiado, exportar a Codex y Copilot, reanudar workflows tras reiniciar, editor visual de workflows, ADRs abiertos de la Fase 1 (1.2, 1.4, 1.5/1.6, 1.9, 1.11).

## Plan maestro

El plan de trabajo unificado del Estudio y el Gimnasio está en [`docs/superpowers/plans/2026-10-29-estudio-gimnasio-unificado.md`](superpowers/plans/2026-10-29-estudio-gimnasio-unificado.md). Fases:

- Fase 0: reconciliar documentos.
- Fase 1: Estudio MVP.
- Fase 2: Gimnasio MVP.
- Fase 3: Avisos del Estudio.
- Fase 4: Habilidades descubiertas.
