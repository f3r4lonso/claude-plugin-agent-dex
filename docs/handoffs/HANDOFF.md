# Handoff de Agent Dex (único, actualizado el 2026-10-31)

Este es el único handoff del proyecto. Sustituye a los de 2026-10-29 y 2026-10-31 (sus contenidos están unificados aquí). Léelo entero antes de tocar nada. Cuando termines una sesión, actualiza este archivo en vez de crear otro.

## Qué leer primero (en este orden)
1. Este handoff.
2. `docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md` (diseño aprobado de Estudio, Gimnasio, Avisos y Habilidades descubiertas; manda sobre los diseños antiguos).
3. `docs/superpowers/plans/2026-10-29-estudio-gimnasio-unificado.md` (plan maestro aprobado, fases 0 a 4).
4. `AGENTS.md` (reglas del proyecto, obligatorias).
5. `docs/handoffs/ejecucion-2026-10-31/progress-ledger.md`: registro de la ejecución de la Fase 1 (cada tarea, cada decisión («Ruling»), cada hallazgo pospuesto: buscar `minor (deferred)`). Junto a él están los encargos (`task-*-brief.md`) y los informes (`task-*-report.md`) de cada tarea.
6. Según lo que toque: `docs/roadmap.md` (estado vivo), `docs/estudio-diseno.md`, `docs/estudio-plan.md`, `docs/gimnasio-diseno.md`, `docs/gimnasio-plan.md` (los antiguos siguen vigentes salvo donde el diseño unificado los contradice). Índice de esta carpeta: `docs/handoffs/README.md`.

## Estado en una frase
La beta `0.1.0-beta.1` está publicada en GitHub (`f3r4lonso/claude-plugin-agent-dex`, CI verde). En local, **sin commit ni push**, hay: la consola integrada global, el **Estudio** (editor de agentes) construido de punta a punta salvo la pestaña **Apariencia** (X2) y el cierre (F1, F2), y la documentación nueva. El Gimnasio, los Avisos y las Habilidades descubiertas (fases 2, 3 y 4 del plan) no se han empezado.

## Cómo ver la app ahora
- Desde la raíz del repositorio: `api\.venv\Scripts\agent-dex.exe serve --open` (añade `--port 8772` si el 8771 está ocupado). Imprime una dirección con código privado (`#t=...`) que cambia en cada arranque; si el navegador guardó la versión vieja, recarga con Ctrl+F5.
- El 2026-10-31 se compiló la UI (`npm run build`) para verla y se arrancó un servidor en el **puerto 8772**. Sigue corriendo un servidor **viejo** del 29 de octubre en el 8771 (código antiguo, sin Estudio): detenerlo cuando se pueda. El Estudio se abre desde la ficha de un agente con «Editar en el Estudio».

## Hecho
### Sesión del 29 de octubre
- **Beta publicada** (`v0.1.0-beta`), CI verde en 3 sistemas, `claude plugin marketplace add` + `install` verificados en una configuración aislada, icono y `docs/tienda-de-plugins.md` listos.
- **Consola global integrada** (panel inferior en todas las vistas, pestañas hasta 8, PowerShell por defecto, `+ Claude` para Claude Code, altura ajustable, Reiniciar). Archivos: `api/src/agent_dex/terminal.py`, `terminal_ws.py`, `api/tests/test_terminal.py`, `web/src/ConsoleDock.tsx`, cambios en `App.tsx`, `styles.css`, `main.py`, `api/pyproject.toml` y `CHANGELOG.md`. Sigue solo en `127.0.0.1`, con token, Host y Origin validados. **Falta documentarla en `docs/security.md`.**
- Diseño y plan del Gimnasio y del Estudio, y Superpowers 7.0.0 instalado.

### Sesión del 31 de octubre (todo con subagentes: implementador + revisor por tarea, con rondas de corrección hasta pasar la revisión)
- **Fase 0:** documentos antiguos enlazados al diseño unificado; roadmap con la sección «Plan maestro».
- **Fase 1, hasta X1 (38 de 40 tareas hechas y revisadas):**
  - **T0** catálogo oficial de formatos de Claude Code (agentes, skills, herramientas, modos de permiso) y `docs/compatibility.md`.
  - **M1–M9 motor de edición** (`api/src/agent_dex/agent_editor/`): errores, rutas seguras, lectura sin pérdida, edición de campos, secciones y bloque de lecciones, validación y riesgos, versiones con copia verificada, escritura atómica con conflicto/bloqueo/duplicar, conexión con el descubrimiento.
  - **A1–A6 API** (`/api/studio/*`): lectura y catálogo, validar y comparar, guardar, versiones/revertir/etiquetar/cambios externos/duplicar, memoria (lecciones) y eventos en vivo con vigilante de cambios externos.
  - **U1–U10 pantalla** (`web/src/views/Estudio/`): cliente y mensajes, almacén de estado puro, esqueleto con pestañas, pestañas Identidad, Herramientas, Instrucciones, Versiones, Memoria; Ver cambios, confirmación de riesgos, flujo completo de guardado (conflicto, archivo en uso, sobrescritura con confirmación, deshacer), eventos en vivo.
  - **P1–P3 chat de prueba** («Probar»): sesiones con agente en borrador, ruta con topes de gasto y confirmación, panel con tarjeta de coste.
  - **K1–K3 skills:** listado de skills instaladas con detección de scripts/hooks, pestaña Skills, y el riesgo de skills con programas probado de extremo a extremo.
  - **X1 apariencia (datos y API):** arquetipo del agente guardado fuera del archivo del agente.
- **Pruebas al cerrar:** API 1053 pasan y 3 se omiten, `ruff` limpio; UI 1205 pasan en 41 archivos, `typecheck` limpio.

## Pendiente (en este orden)
1. **X2, pestaña Apariencia (UI).** Selector de arquetipo con vista previa del sprite existente (usa `GET/PUT /api/studio/agents/{id}/appearance`, ya hecho; opciones y etiquetas vienen del servidor; «Restaurar el predeterminado» = enviar `null`). El color del agente se edita en Identidad, no aquí. **No** mencionar generación de imagen ni nada no construido en la interfaz. Reaccionar al evento en vivo `agent.appearance` (payload `{id, archetype}`).
2. **F1, accesibilidad y estados + verificación en un navegador real.** Pasar la lista de comprobaciones solo-navegador de más abajo (hay Chrome disponible con las herramientas de navegador).
3. **F2, cierre del Estudio MVP.** Documentación (roadmap Fase 8 pasa a «Apariencia dentro del Estudio», `diseno-ui.md` 4.11, `proyecto.md` F13, `stack-tecnico.md`, `gym.md`), `docs/security.md` (la consola y el Estudio), `CHANGELOG.md`, compilación final de la UI, revisión de seguridad con el agente `security-reviewer`, escaneo de secretos y rutas personales del diff, y solo entonces pasar el Estudio a «beta» (`FEATURES` en `main.py`, `NAV`/`PLANNED` en la UI, README y `AGENTS.md` etapa) **si el propietario aprueba**.
4. Después, las fases del plan maestro: **Fase 2** Gimnasio MVP (T01–T44 de `docs/gimnasio-plan.md` más las enmiendas N1–N5), **Fase 3** Avisos del Estudio (S1–S7), **Fase 4** Habilidades descubiertas (H1–H7). Antes de cada fase, repetir el escaneo previo del plan (tabla de contradicciones entre tareas).

### Pendientes del propietario
- Enviar el plugin a la tienda desde su cuenta (`docs/tienda-de-plugins.md`).
- Instalar `uv` para probar el flujo `uvx` (solo el flujo con pip está verificado).

## Decisiones tomadas por mí durante la ejecución (el propietario debe poder revisarlas)
Están todas en el registro como `Ruling:`. Las más importantes:
- **Sin worktree y sin commits:** el repositorio tiene trabajo sin commit (consola, documentos, Estudio) y el propietario pide commit/push solo cuando lo pide. Las revisiones se hacen con diferencias entre «fotos» del árbol de trabajo (`git write-tree` con un índice temporal), sin tocar el índice real ni la rama.
- **Orden de seguridad del guardado:** el servidor es la autoridad. Recalcula validación y riesgos contra el archivo real, nunca confía en lo que envía el cliente, exige confirmar cada riesgo y, para el modo que salta permisos, escribir el nombre exacto del agente.
- **Sobrescribir un cambio externo** solo ocurre tras un diálogo de confirmación; cancelar deja el conflicto como estaba (esto corrigió un fallo grave encontrado en la revisión).
- **Tests de interfaz sin DOM:** el proyecto no tiene `jsdom`/`@testing-library` (añadirlos exige revisar licencia). La lógica va en funciones puras y en el almacén de estado, y los componentes se prueban con `renderToStaticMarkup`. Las interacciones reales (foco, atajos, portapapeles, `hashchange`) **solo** se verifican en navegador (F1).
- **Contrato de «estado vivo»:** las funciones asíncronas de la UI reciben un getter del estado actual, y cada resultado asíncrono lleva su «generación» para descartar respuestas tardías de otro agente. El getter debe respaldarse en el almacén síncrono (`createEditorStore`), nunca en un `ref` actualizado al renderizar.
- **Eventos en vivo:** un evento del servidor nunca marca «cambió fuera de la app» por sí solo (carrera con las escrituras propias); dispara una comprobación HTTP con espera de 300 ms y solo un `changed:true` muestra el aviso.
- **Herramientas efectivas:** declaradas ∩ solo lectura segura (Read, Glob, Grep). WebFetch/WebSearch están marcadas «solo lectura» en el catálogo pero acceden a la red: no entran. Esto cambió el chat normal (nota en `CHANGELOG.md`).
- **Chat de prueba:** `permissionMode`/`disallowedTools` no se editan en el MVP (solo se conservan); topes de gasto por defecto 0,25 USD (máximo 5), 5 turnos (máximo 25); un máximo de pruebas en curso (3 por agente, 5 en total); las sesiones de prueba no tocan el estado de la Sala ni cuentan en las estadísticas.
- **Skills peligrosas:** una skill que no se puede inspeccionar por completo nunca se declara limpia (límites, enlaces, `allowed-tools`, `SKILL.md` ilegible → «requiere revisión» y confirmación).
- **Apariencia:** solo arquetipo (no hay accesorios ni paletas en el sistema de sprites).
- **Estudio y Gimnasio** (diseño unificado): el Estudio es el dueño del motor de edición; el Gimnasio nunca escribe directo en el archivo del agente (lecciones en `~/.agent-dex/memory/<agente>/lessons.md` y «Promover a instrucciones» pasa por el motor del Estudio); la consola va solo en `127.0.0.1`.
- Convenciones técnicas: ficheros de `web/src/views/Estudio` en **CRLF**; caracteres invisibles solo como escapes en el código; los comandos de API se ejecutan con `api\.venv\Scripts\python -m ...` (`uv` no está instalado).

## Preguntas abiertas para el propietario
1. Un agente con texto pero **sin encabezados** abre la pestaña Instrucciones en **texto libre** (así lo decía el encargo); también podría abrir las tarjetas, porque el texto inicial ya es la tarjeta Rol. ¿Cuál prefieres?
2. Las preguntas del Gimnasio del handoff del 29 de octubre (nivel por mejora medida, tope por ciclo, banco de tareas, aprobar lecciones, escritura durante el entrenamiento) quedaron decididas en el diseño unificado (nivel exacto por habilidad probada, XP por tarea real 5 con tope 25 al día, evaluación solo en el Gimnasio y en la comprobación de habilidades, aprobación humana de lecciones, solo lectura por defecto, 3 USD por ciclo con máximo de 10). Confirma que siguen vigentes antes de la Fase 2.
3. Confirmar que quieres que el Estudio pase a «beta» al cerrar F2 (cambia README, interfaz y la etapa en `AGENTS.md`).

## Qué solo se puede comprobar en un navegador real (para F1)
- Guardia de salida con cambios sin guardar (cancelar no pierde el borrador; aceptar sale; atrás/adelante; edición manual de la dirección).
- Foco: al abrir y cerrar los diálogos (Ver cambios, riesgos, sobrescribir), el banner de conflicto, el panel «Probar», la confirmación de «Quitar» en Memoria, tras añadir/quitar una skill.
- Sesión real del chat de prueba: tarjeta de coste, tope, permisos en la Bandeja marcados «(prueba)», «Terminar prueba», cierre al salir.
- WebSocket real: un guardado propio seguido de su evento no muestra aviso; tocar el archivo desde fuera muestra el aviso en unos 0,5 s con el borrador intacto; una ráfaga comprueba una sola vez.
- Renombrar un agente al guardar (la ruta y el historial siguen bien) y **Deshacer** tras guardar, con y sin confirmación de riesgos.
- Quitar dos lecciones seguidas (la segunda debe esperar al refresco); el portapapeles de «Copiar» y su aviso de respaldo; diseño bajo 900 px, contraste y foco visible.
- Lista del Dex y de la Sala tras cambiar un agente (`agent.changed`) o su apariencia.

## Hallazgos pospuestos
Todos aparecen como «minor (deferred)» en el registro y no bloquean nada. Conviene revisarlos en F2 o en una pasada de dureza: el cruce entre la comprobación de rutas de apariencia y la escritura (necesita controlar `data_dir`), nombres de skills con comas, el aviso de «Quitar» abierto al empezar un refresco, los textos del banner cuando un renombrado ocurre durante un deshacer, y el aviso duplicado de errores 422.

## Trampas conocidas
- **Prueba intermitente:** `test_two_threads_same_base_hash_one_wins` falló una vez cuando se ejecutaba la suite completa con otros procesos pesados en paralelo (pasó 15 de 15 aisladas y en todas las demás ejecuciones). Probable bloqueo de archivo de Windows. La suite de API tarda ahora ~2 minutos.
- La UI compilada (`api/src/agent_dex/static`, que se versiona) **se regeneró el 31 de octubre** para ver los cambios y sigue sin commit; antes de publicar, volver a compilar una vez limpia en F2.
- La etiqueta `v0.1.0-beta` apunta a un commit anterior al icono, CI y documentos; por eso conviene `v0.1.0-beta.2`.
- Los scripts de ayuda (`snap.sh`, `pkg.sh`, `brief.sh`) están en `docs/handoffs/ejecucion-2026-10-31/`, pero llevan rutas del directorio temporal de esa sesión: hay que cambiar la variable `SP` por la carpeta de trabajo nueva. `brief.sh` extrae encargos de `docs/estudio-plan.md`; el resto del plan usa tareas con otro formato.
- Los archivos del repo pueden tener CRLF en disco; al editar con scripts, no meter secuencias `\r\n` dentro de cadenas Python (una herramienta las convirtió en saltos reales y rompió `main.py` una vez; se restauró desde git).
- Superpowers 7.0.0 está instalado y funcionando (brainstorming, writing-plans y subagent-driven-development se usaron en la sesión del 31).
- Límite de uso: el modelo más capaz alcanzó el límite semanal una vez durante revisiones; las revisiones posteriores se hicieron con el modelo intermedio. Las tareas solo se pueden reanudar con `SendMessage` dentro de la misma sesión; tras reiniciar hay que lanzar agentes nuevos.
- Reglas del propietario: responder en su idioma, informar resultados y no código, nunca tocar credenciales, commit/push solo cuando lo pida. Los documentos de Agent Dex viven dentro del proyecto (esta carpeta), no en `Documentos-IA`.

## Antes de publicar (solo cuando el propietario lo pida)
1. Revisar el diff completo por secretos y rutas personales (esta carpeta `docs/handoffs/` contiene rutas personales del equipo de trabajo y el repo es público: escanear o dejarla fuera del commit).
2. Un commit (o varios) y push a `main`; hay unos 66 archivos sin commit entre código, pruebas, documentos y la UI compilada.
3. Release `v0.1.0-beta.2`, mover los enlaces de instalación (README y `skills/abrir/SKILL.md`) a esa etiqueta, documentar la consola y el Estudio en `docs/security.md`.

## Siguiente paso concreto
1. Abrir sesión en la raíz del repositorio y decir «retoma el handoff» (este archivo); usar `superpowers:subagent-driven-development` con el plan maestro desde **X2**.
2. Crear la carpeta de trabajo nueva, copiar `docs/handoffs/ejecucion-2026-10-31/progress-ledger.md` como `progress.md` allí, y comprobar que `cd api && .venv\Scripts\python -m pytest -q` y `cd web && npm test` siguen en 1053 y 1205 pruebas verdes antes de empezar.
