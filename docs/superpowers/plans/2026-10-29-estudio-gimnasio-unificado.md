# Estudio + Gimnasio unificados: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir el Estudio (editor del agente), el Gimnasio (entrenamiento con evaluador, XP y nivel), los Avisos del Estudio y las Habilidades descubiertas, como un solo sistema.

**Architecture:** Este plan es **maestro**: fija el orden, las enmiendas y las tareas nuevas. El detalle fino de las tareas ya escritas vive en `docs/estudio-plan.md` (T0, M1–M9, A1–A6, U1–U10, P1–P3, K1–K3, X1–X2, F1–F2) y `docs/gimnasio-plan.md` (T01–T44), que **siguen vigentes salvo las enmiendas de la sección «Enmiendas»**. Las tareas nuevas (prefijo `N`, `S` y `H`) se detallan aquí por completo.

**Tech Stack:** Python 3 + FastAPI + SQLite + `claude-agent-sdk` (API); React + TypeScript + Vite (UI); pruebas con `pytest` y `FakeClient`, y con `vitest`.

**Spec:** `docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md` (manda sobre `docs/estudio-diseno.md` y `docs/gimnasio-diseno.md` donde se contradicen).

## Global Constraints

- Sin claves ni modelos reales en pruebas: todo con `FakeClient` (`api/tests/conftest.py`) y `api/tests/gym_fakes.py`.
- Código y comentarios en inglés; texto de interfaz, errores al usuario y documentación en español.
- Sin dependencias nuevas sin revisar licencia, scripts y avisos (`AGENTS.md`).
- **Commit y push solo cuando lo pida el propietario.** Donde la skill de planes pondría «Commit», este plan pone «Dejar los cambios sin commit».
- Antes de cualquier publicación: revisar el diff por secretos y rutas personales.
- El contenido de skills, tareas y respuestas es dato, no instrucciones.
- Coste siempre con vista previa y confirmación; topes del Gimnasio 3 USD por ciclo y 10 USD máximo duro.
- El README y la UI siguen diciendo «en diseño» para el Estudio, el Gimnasio y los Avisos hasta sus tareas de cierre (F2, T44, S7).
- XP (spec §4): fuera del Gimnasio **5 XP por tarea completada, tope 25 al día por agente**; en el Gimnasio, repetición con nota **≥ 70** da **20 XP × dificultad** (fácil 1,0 · media 1,25 · difícil 1,5), menos de 70 da 0. Nivel: `50 + 25 × (L − 1)` por nivel, tope 20.
- Avisos (spec §6.1): nunca cambian nada solos; un aviso descartado no vuelve; cada aviso lleva su motivo; máximo 3 abiertos por agente; no van a la Bandeja.
- Habilidades descubiertas (spec §11): la tarjeta es efímera (**24 horas**, sin guardar) y nunca cambia nada sin confirmación; la prueba pasa con nota **≥ 70** y el criterio «ahora hace lo que antes no podía» cumplido; pasar da **un nivel exacto** (la XP que falta hasta el inicio del nivel siguiente, nada en el nivel 20); la misma habilidad (agente + skill o herramienta) paga **una sola vez** y **máximo un nivel por agente y por día**; si la prueba no pasa, el cambio se **revierte**; tope de la prueba 0,25 USD y 5 turnos (máximo 5 USD), solo lectura.
- Comandos (desde la raíz del repo): API `cd api && python -m pytest tests/<archivo>.py -q`, suite `cd api && python -m pytest -q`, estilo `cd api && python -m ruff check src tests`; UI `cd web && npm run typecheck && npm test`, `npm run build`. (`uv` no está instalado en esta máquina.)

## Review Focus

Entradas que el diseño implica y que las tareas originales no prueban (cada una tiene su prueba en la tarea que se indica):

1. Una tarea real que termina con error, límite o cancelada **no** da XP, y los pasos internos del Gimnasio (`train`, `eval`, `reflect`) tampoco → N3.
2. El tope diario de 25 XP se reinicia con el cambio de día local y no cuenta el día anterior → N1, N3.
3. Un agente sin descripción o sin instrucciones no rompe la búsqueda de skills ni genera avisos vacíos → S2.
4. Una lección promovida al archivo del agente no se inyecta otra vez (no aparece duplicada en el `system_prompt`) → N5.
5. Aceptar un aviso cuando el archivo del agente cambió fuera de la app da conflicto (409), no pisa nada y el aviso sigue abierto → S5.

**Review Focus de la Fase 4** (con su prueba en la tarea que se indica):

1. Si la prueba falla, se cancela o lanza una excepción a mitad, el archivo del agente queda **byte a byte** como estaba antes → H4b.
2. Una segunda oportunidad con la misma habilidad, tras haberla pagado, no da nivel → H4a.
3. Una respuesta larga y correcta que menciona «no puedo» más allá de sus primeros 200 caracteres no cuenta como incapacidad → H1.
4. Aceptar sin `confirmed: true` no lanza sesiones ni cambia el archivo; y si el archivo cambió fuera de la app, da 409 sin lanzar la prueba → H5.
5. Un agente en el nivel 20 pasa la prueba sin romper nada y sin XP → H4a.

## Orden (cinco fases)

```text
Fase 0  Reconciliar documentos        N0
Fase 1  Estudio MVP                   T0 → M1–M9 → A1–A6 → U1–U10 ; P1–P3 ; K1–K3 ; X1–X2 ; F1–F2     (estudio-plan.md, sin enmiendas de código)
Fase 2  Gimnasio MVP                  T01–T44 (gimnasio-plan.md) con las enmiendas N1, N2, N3, N4, N5
Fase 3  Avisos del Estudio            S1 → S2, S3, S4 → S5 → S6 → S7
Fase 4  Habilidades descubiertas      H1, H2 → H3 → H4a → H4b → H5 → H6 → H7
Fase 5  Personalidad y estilos libres E0 (hecha) → E1 (hecha) → E2, E3 ; E4 → E5 → E6 ; E7 → E8 → E9 → E10   (personalidad-y-estilos-diseno.md, sección 6)
```

La Fase 5 (añadida el 2026-11-02) exige el motor del Estudio (A6) para las tareas E4–E6; las tareas de estilos (E0–E3, E7–E9) no dependen del Gimnasio y pueden hacerse en paralelo con las fases 2 a 4. Las preguntas abiertas de la sección 8 de ese documento se responden antes de E0 y E4. Punto de revisión humana: fin de E3 (estilos) y fin de E5 (personalidad).

El Gimnasio puede empezar cuando termine **A6** (contrato del motor estable). Los Avisos exigen que existan las fases 1 y 2. Las Habilidades descubiertas exigen las fases 1, 2 y la tarea S2 (comparación de skills); H1 y H2 pueden hacerse en paralelo con S3–S7. Puntos de revisión humana: fin de la Fase 1, fin del motor del Gimnasio (T27), fin de la Fase 2 y fin de la Fase 3.

## Enmiendas a las tareas existentes

| Tarea original | Enmienda |
|---|---|
| `gimnasio-plan.md` T01 | Añadir en `config.py`: `GYM_PASS_SCORE = 70`, `GYM_REP_XP = 20`, `TASK_XP = 5`, `TASK_XP_DAILY_CAP = 25` (lo cubre N1) |
| T02 | Sin cambios |
| T03 | **Sustituida por N1** (se retiran `cycle_xp` y sus multiplicadores) |
| T11 | `gym_xp.kind` admite `tarea`, `gimnasio` y `void` (lo cubre N2) |
| T12 | Sin cambios; N3 usa el mismo criterio de exclusión de `kind` |
| T14 | Además de las lecciones `activa`, el bloque inyectado **omite las `promovida`** (lo cubre N5) |
| T26 | `apply` concede `rep_xp` por cada repetición evaluada, en vez de `cycle_xp` (lo cubre N4) |
| T27 | Sin cambios de comportamiento: `undo` anula con asiento `void` todos los asientos del ciclo |
| T39 | `xpPreview` usa la regla nueva (lo cubre N4) |
| T40 | El botón «Promover a instrucciones» se habilita en S6, no antes |
| N2 (de este plan) | `add_xp` admite `kind="habilidad"` y un parámetro `ref: str \| None` (lo cubre H4a); `gym_xp` lleva una columna `ref` |
| S2 (de este plan) | Se extrae `rank_skills(...)` y `skill_matches` se apoya en ella (lo cubre H2) |
| `estudio-plan.md` M5/A6 | Sin cambios: `set_managed_block` y el origen `gym` ya son el contrato que usa S5 |

---

## Fase 0

### Task N0: Reconciliar los documentos antiguos

**Files:**
- Modify: `docs/estudio-plan.md`, `docs/gimnasio-plan.md`, `docs/gimnasio-diseno.md`, `docs/estudio-diseno.md` (nota inicial en cada uno), `docs/roadmap.md`

**Interfaces:**
- Produces: ninguna; deja un solo punto de verdad para quien lea los documentos viejos.

- [ ] **Step 1:** Añadir al principio de los cuatro documentos una línea: «Complementado por `docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md`; donde se contradicen, manda ese».
- [ ] **Step 2:** En `gimnasio-plan.md`, marcar T03 como «Sustituida por N1» y T26/T39 como «Enmendadas por N4».
- [ ] **Step 3:** En `roadmap.md`, añadir una sección «Plan maestro» con el enlace a este plan y las cinco fases.
- [ ] **Step 4:** Verificar con `Grep` que los cuatro documentos contienen el enlace. Esperado: 4 coincidencias.

---

## Fase 2 (tareas nuevas dentro del Gimnasio)

### Task N1: Regla de XP nueva (sustituye a T03)

**Files:**
- Modify: `api/src/agent_dex/config.py`, `api/src/agent_dex/gym/progress.py`
- Test: `api/tests/test_gym_progress.py`

**Interfaces:**
- Consumes: `xp_to_next`, `level_from_xp` de T02.
- Produces: `rep_xp(score: int, difficulty: str) -> int` y `task_xp(earned_today: int) -> int`.

- [ ] **Step 1: Write the failing tests** en `test_gym_progress.py`: `rep_xp(70, "media") == 25`; `rep_xp(69, "media") == 0`; `rep_xp(100, "fácil") == 20`; `rep_xp(70, "difícil") == 30`; `rep_xp(80, "inventada")` lanza `ValueError`; `task_xp(0) == 5`; `task_xp(22) == 3`; `task_xp(25) == 0`; `task_xp(40) == 0`.
- [ ] **Step 2:** Run `cd api && python -m pytest tests/test_gym_progress.py -q`. Expected: FAIL (`rep_xp` no definida).
- [ ] **Step 3:** Añadir las cuatro constantes a `config.py` (valores en «Global Constraints») e implementar las dos funciones puras en `gym/progress.py`; el resultado de `rep_xp` se redondea hacia abajo. Borrar `cycle_xp` y sus pruebas.
- [ ] **Step 4:** Run the same command. Expected: PASS. Luego `python -m pytest -q` completo en verde.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task N2: Libro de XP con origen y XP del día

**Files:**
- Modify: `api/src/agent_dex/store.py` (tabla `gym_xp`, de T11)
- Test: `api/tests/test_gym_store.py`

**Interfaces:**
- Consumes: `Store.add_xp`, `xp_total`, `xp_entries` de T11.
- Produces: `Store.add_xp(agent: str, kind: str, points: int, cycle_id: str | None, note: str, now: float | None = None) -> None` con `kind` en `{"tarea", "gimnasio", "void"}` (otro valor lanza `ValueError`); `Store.xp_today(agent: str, now: float | None = None) -> int` = suma de asientos `tarea` del día **local** de `now`.

- [ ] **Step 1: Write the failing tests:** tres asientos `tarea` (5, 5, 5) hoy y uno de ayer (5) → `xp_today == 15`; un asiento `gimnasio` de 25 hoy no cuenta en `xp_today`; `kind="otro"` lanza `ValueError`; `xp_total` suma todos los tipos y resta `void` negativo; con `now` fijado a las 23:59 y a las 00:01 del día siguiente `xp_today` se reinicia.
- [ ] **Step 2:** Run `python -m pytest tests/test_gym_store.py -q`. Expected: FAIL.
- [ ] **Step 3:** Ajustar `add_xp` y añadir `xp_today` (el día local se calcula con `datetime.fromtimestamp(now).date()`; `now` por defecto `time.time()`).
- [ ] **Step 4:** Run the same command. Expected: PASS; suite completa en verde.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task N3: XP por tarea real (fuera del Gimnasio)

**Files:**
- Modify: `api/src/agent_dex/sessions.py` (`SessionManager.record`, línea ~372), `api/src/agent_dex/main.py` (`AppState`)
- Test: `api/tests/test_gym_sessions.py`

**Interfaces:**
- Consumes: `task_xp` (N1), `Store.add_xp` y `Store.xp_today` (N2), el parámetro `label` de T13.
- Produces: `SessionManager(..., xp_hook: Callable[[str], None] | None = None)`; `record(session)` llama a `xp_hook(session.agent.name)` solo si `session.kind in ("chat", "task")`, `session.label is None` y `session.status == "done"`. En `AppState` el hook es una función que calcula `task_xp(store.xp_today(agent))` y, si es > 0, llama a `store.add_xp(agent, "tarea", puntos, None, "tarea completada")`.

- [ ] **Step 1: Write the failing tests** con `FakeClient`: una tarea que termina `done` suma 5 XP; una `error`, una `limit` y una `cancelled` suman 0; una sesión con `label="train"` y otra con `label="eval"` suman 0; la sexta tarea del día suma 0 (tope 25); sin `xp_hook` el comportamiento no cambia y `test_sessions.py` sigue en verde; un chat con `done` suma 5.
- [ ] **Step 2:** Run `python -m pytest tests/test_gym_sessions.py -q`. Expected: FAIL.
- [ ] **Step 3:** Añadir el parámetro y la llamada en `record`; cablear el hook en `AppState`.
- [ ] **Step 4:** Run the same command y `python -m pytest -q`. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task N4: Conceder XP del Gimnasio al aplicar

**Files:**
- Modify: `api/src/agent_dex/gym/engine.py` (`apply`, de T26), `web/src/views/gym/Results.tsx` (`xpPreview`, de T39)
- Test: `api/tests/test_gym_engine.py`, `web/src/views/gym/results.test.ts`

**Interfaces:**
- Consumes: `rep_xp` (N1), `Store.add_xp` (N2), rondas con `practice_score` y la `difficulty` del `task_snapshot` del ciclo.
- Produces: `GymEngine.apply(cycle_id: str, approved_ids: list[str], edits: dict[str, str]) -> GymCycle` que añade **un asiento `gimnasio` por repetición evaluada** (rondas `kind="rep"` con `practice_score` no nulo) con `rep_xp(practice_score, difficulty)`; `xpPreview(cycle, selected): number` en la UI da el mismo total.

- [ ] **Step 1: Write the failing tests:** ciclo guionizado con notas de práctica 70, 66, 78 en tarea `media` → asientos 25, 0, 25 y `xp_total == 50`; ronda `not_evaluated` no genera asiento; `discard` no concede nada; `undo` añade `void` por −50; aplicar dos veces da 409; en la UI `xpPreview` del mismo ciclo devuelve 50.
- [ ] **Step 2:** Run `python -m pytest tests/test_gym_engine.py -q` y `cd web && npm test`. Expected: FAIL.
- [ ] **Step 3:** Cambiar `apply` y `xpPreview`; la aprobación de lecciones sigue siendo independiente del XP.
- [ ] **Step 4:** Run the same commands. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task N5: Lección «promovida» no se inyecta

**Files:**
- Modify: `api/src/agent_dex/gym/memory.py` (T08/T09), `api/src/agent_dex/sessions.py` (inyección de T14)
- Test: `api/tests/test_gym_memory.py`, `api/tests/test_gym_sessions.py`

**Interfaces:**
- Consumes: `MemoryStore` de T09.
- Produces: estado de lección `promovida` además de `activa` y `desactivada`; `MemoryStore.mark_promoted(agent: str, lesson_id: str) -> None`; `block_text(agent)` omite las `promovida` y no cuenta su tamaño en el límite de 2 000 caracteres ni en el máximo de 12 activas.

- [ ] **Step 1: Write the failing tests:** `render`/`parse` conservan el estado `promovida` (ida y vuelta idéntica); tras `mark_promoted("revisor", "L-003")`, `block_text` no contiene el texto de L-003 y sí el de L-004; el `system_prompt` de una sesión con memoria contiene L-004 una vez y L-003 cero veces; una promovida no cuenta para el límite de 12; `mark_promoted` sobre un id inexistente lanza `KeyError`.
- [ ] **Step 2:** Run `python -m pytest tests/test_gym_memory.py tests/test_gym_sessions.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar el estado y el filtro; escribir el estado en `lessons.md` con el mismo formato de bloque («## L-003 · promovida»).
- [ ] **Step 4:** Run the same command y la suite. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

---

## Fase 3: Avisos del Estudio

Archivos nuevos: `api/src/agent_dex/suggestions.py` (reglas puras), `api/src/agent_dex/suggestion_service.py` (orquestación), `web/src/views/Estudio/Avisos.tsx`.

### Task S1: Modelo y almacén de avisos

**Files:**
- Create: `api/src/agent_dex/suggestions.py`
- Modify: `api/src/agent_dex/store.py`
- Test: `api/tests/test_suggestions_store.py`

**Interfaces:**
- Produces:
  - `@dataclass(frozen=True) class Suggestion: id: str; agent: str; kind: str; title: str; why: str; key: str; status: str; priority: int; payload: dict; created: float`, con `kind` en `{"skill_nuevo", "leccion_promover", "skill_por_fallo", "config"}` y `status` en `{"abierto", "aceptado", "descartado"}`.
  - `make_key(kind: str, agent: str, evidence: str) -> str` = hash corto (`sha1`, 12 caracteres) de `kind|agent|evidence`.
  - `Store.upsert_suggestion(s: Suggestion) -> None`, `Store.list_suggestions(agent: str, status: str = "abierto") -> list[Suggestion]`, `Store.set_suggestion_status(sid: str, status: str) -> None`, `Store.has_suggestion_key(agent: str, key: str) -> bool` (verdadero si existe con **cualquier** estado), `Store.count_open_suggestions() -> dict[str, int]`.

- [ ] **Step 1: Write the failing tests** (base en `tmp_path`): guardar y listar; `make_key` es estable y distinta si cambia la evidencia; `upsert` de la misma `key` no crea duplicado; `has_suggestion_key` es verdadero para un aviso `descartado`; `count_open_suggestions` agrupa por agente y no cuenta los descartados; `status` inválido lanza `ValueError`.
- [ ] **Step 2:** Run `python -m pytest tests/test_suggestions_store.py -q`. Expected: FAIL.
- [ ] **Step 3:** Añadir la tabla `studio_suggestions` al `SCHEMA` con `CREATE TABLE IF NOT EXISTS` (aditivo, igual que las demás) y los métodos.
- [ ] **Step 4:** Run the same command y la suite. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task S2: Fuente 1, skill nuevo que encaja

**Files:**
- Modify: `api/src/agent_dex/suggestions.py`
- Test: `api/tests/test_suggestions_rules.py`

**Interfaces:**
- Consumes: `AgentDoc` del motor (`estudio-plan.md` M1) con `description: str`, `body: str`, `skills: list[str]`.
- Produces: `@dataclass(frozen=True) class SkillInfo: name: str; description: str`; `@dataclass(frozen=True) class Candidate: kind: str; title: str; why: str; evidence: str; priority: int; payload: dict`; `skill_matches(agent: AgentDoc, skills: list[SkillInfo], min_overlap: int = 3) -> list[Candidate]`.

- [ ] **Step 1: Write the failing tests:** agente «revisa contratos y cláusulas legales» + skill «analiza cláusulas de contratos» → 1 candidato con `payload["skill"]` igual al nombre y `why` que cita las palabras compartidas; una skill ya asignada no se propone; una skill sin palabras en común no se propone; agente con `description=""` y `body=""` → lista vacía y sin excepción; skill con `description=""` → ignorada; las palabras de menos de 4 letras y las comunes («para», «como», «with», «that») no cuentan; el orden es por solapamiento descendente y luego por nombre.
- [ ] **Step 2:** Run `python -m pytest tests/test_suggestions_rules.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar `skill_matches` por comparación de conjuntos de palabras (minúsculas, sin acentos, sin palabras vacías); `evidence` = nombre de la skill más las palabras compartidas ordenadas; `payload = {"skill": name, "shared": [...]}`; `priority` = nº de palabras compartidas.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task S3: Fuente 2, lecciones del Gimnasio

**Files:**
- Modify: `api/src/agent_dex/suggestions.py`
- Test: `api/tests/test_suggestions_rules.py`

**Interfaces:**
- Consumes: `Candidate` y `skill_matches` (S2); lecciones de `MemoryStore` con `id`, `text`, `status`, `applied_at: float`; rondas del Gimnasio con `evaluation: dict` (criterios con `id`, `label`, `pass`).
- Produces: `lesson_candidates(agent_name: str, lessons: list[Lesson], runs_since: Callable[[float], int], min_runs: int = 5) -> list[Candidate]` (kind `leccion_promover`, para lecciones `activa` con `runs_since(applied_at) >= min_runs`); `failing_criterion_candidates(agent: AgentDoc, rounds: list[GymRound], skills: list[SkillInfo], min_fails: int = 3, window: int = 4) -> list[Candidate]` (kind `skill_por_fallo`: un criterio fallado en al menos `min_fails` de las últimas `window` repeticiones evaluadas, con una skill que encaje por `skill_matches` contra la etiqueta del criterio).

- [ ] **Step 1: Write the failing tests:** lección activa con 5 tareas desde su aplicación → candidato con `payload["lesson_id"]`; con 4 tareas → ninguno; lección `desactivada` o `promovida` → ninguna; criterio «cifras» fallado en 3 de las últimas 4 repeticiones y skill «verifica cifras y datos» disponible → candidato con `payload["skill"]` y `payload["criterion"]`; fallado solo 2 veces → ninguno; sin skill que encaje → ninguno (no se avisa de un fallo sin remedio); repeticiones `not_evaluated` no entran en la ventana.
- [ ] **Step 2:** Run `python -m pytest tests/test_suggestions_rules.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar ambas funciones; `evidence` de la primera = id de lección y su texto; de la segunda = criterio y skill.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task S4: Fuente 3, revisión de configuración (solo reglas estáticas)

**Files:**
- Modify: `api/src/agent_dex/suggestions.py`
- Test: `api/tests/test_suggestions_rules.py`

**Interfaces:**
- Consumes: `AgentDoc` con `tools: list[str] | None`, `skills: list[str]`, `body: str`; `installed: set[str]` (nombres de skills instaladas).
- Produces: `config_findings(agent: AgentDoc, installed: set[str], long_body_chars: int = 8000) -> list[Candidate]` (kind `config`) con cuatro reglas: instrucciones de más de `long_body_chars` caracteres; skill asignada que no está instalada; `tools` ausente (hereda todo); herramienta `Bash` presente y sin la palabra «Bash» ni «comando» en las instrucciones.

> **Desviación del spec (§6.1, fuente 3):** «permisos o skills que nunca usa» y «instrucciones que se contradicen» necesitan registrar qué herramientas usó cada tarea o analizar el texto con IA; ninguna de las dos cosas existe. Se dejan para una versión posterior y se avisa al propietario al entregar.

- [ ] **Step 1: Write the failing tests:** un cuerpo de 8 001 caracteres → hallazgo de longitud, 8 000 → ninguno; skill asignada ausente de `installed` → hallazgo con su nombre; `tools=None` → hallazgo «hereda todas»; `tools=["Read"]` → ninguno; `tools=["Bash"]` con instrucciones que no mencionan comandos → hallazgo; con «ejecuta comandos» en el cuerpo → ninguno; agente sano → lista vacía.
- [ ] **Step 2:** Run `python -m pytest tests/test_suggestions_rules.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar `config_findings`; textos en español; `priority` baja (1) salvo skill inexistente (2).
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task S5: Servicio y API de avisos

**Files:**
- Create: `api/src/agent_dex/suggestion_service.py`
- Modify: `api/src/agent_dex/studio_api.py`, `api/src/agent_dex/main.py` (`AppState`, `lifespan`, `/api/dex`)
- Test: `api/tests/test_suggestions_api.py`

**Interfaces:**
- Consumes: `AgentEditor.read(id)`, `AgentEditor.plan(id, edit)`, `AgentEditor.apply(plan, base_hash, confirmed_risks, source, note, ref)`, `AgentEditor.set_managed_block(id, block, content, base_hash, source, ref)` (`estudio-plan.md` M8); `MemoryStore.mark_promoted` (N5); reglas de S2–S4; `Store` de S1.
- Produces:
  - `SuggestionService.refresh(agent_id: str) -> list[Suggestion]`: calcula candidatos de las tres fuentes, descarta los cuyo `key` ya existe (cualquier estado), conserva los abiertos y completa **hasta 3 abiertos** por `priority` descendente.
  - `SuggestionService.accept(agent_id: str, sid: str, base_hash: str, confirmed_risks: list[str]) -> Version`: `skill_nuevo` y `skill_por_fallo` añaden la skill a `skills` vía `plan`+`apply`; `config` no se acepta (400, es solo informativo; se descarta); `leccion_promover` llama a `set_managed_block(..., "lessons", ...)` y luego `mark_promoted`. Marca el aviso `aceptado` solo si la escritura tuvo éxito.
  - `SuggestionService.dismiss(sid: str) -> None`.
  - Rutas: `GET /api/studio/agents/{id}/suggestions`, `POST /api/studio/agents/{id}/suggestions/{sid}/accept` (cuerpo `{base_hash, confirmed_risks[]}`), `POST .../dismiss`. `/api/dex` añade `suggestions: int` por agente (desde `count_open_suggestions`, sin recalcular).
  - `lifespan` llama a `refresh` para los agentes editables al arrancar; el evento `gym_memory` y `agent.changed` vuelven a llamarlo para ese agente.

- [ ] **Step 1: Write the failing tests** con `TestClient` y motor sobre `tmp_path`: `GET` devuelve como máximo 3 avisos con `why` no vacío; descartar y volver a pedir no devuelve el mismo aviso; **aceptar con `base_hash` viejo (archivo cambiado fuera) da 409 y el aviso sigue `abierto`**; aceptar un `skill_nuevo` añade la skill a `skills` y crea versión con nota que contiene «Aviso»; aceptar con riesgo no confirmado (skill con scripts) da 428 y no escribe; aceptar `leccion_promover` deja el bloque `agent-dex:lessons` en el archivo, el resto del archivo idéntico, y la lección `promovida`; aceptar un aviso `config` da 400; agente de plugin (solo lectura) → `GET` devuelve lista vacía y `accept` da 403; sin token 401; `/api/dex` trae `suggestions` por agente.
- [ ] **Step 2:** Run `python -m pytest tests/test_suggestions_api.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar el servicio y las rutas; la clave de cada aviso incluye la evidencia (S1), así un cambio de causa genera un aviso nuevo.
- [ ] **Step 4:** Run the same command y la suite completa con `ruff`. Expected: PASS, sin avisos de `ruff`.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task S6: Pestaña «Avisos», insignia y botón «Promover»

**Files:**
- Create: `web/src/views/Estudio/Avisos.tsx`
- Modify: `web/src/views/Estudio/Estudio.tsx`, `web/src/views/Estudio/estudioApi.ts`, `web/src/views/Dex.tsx` (insignia), `web/src/views/gym/Memory.tsx` (botón de T40), `web/src/types.ts`
- Test: `web/src/views/Estudio/Avisos.test.tsx`, `web/src/views/Estudio/avisos.test.ts`

**Interfaces:**
- Consumes: rutas de S5.
- Produces: `describeSuggestion(s: Suggestion): { title: string; why: string; action: string }` (puro; `action` = «Añadir skill», «Pasar a instrucciones» o «Entendido» según `kind`); `suggestionBadge(n: number): string | null` (`null` si 0; «3 avisos» o «1 aviso»); `canAccept(s: Suggestion): boolean` (falso para `config`).

- [ ] **Step 1: Write the failing tests:** `suggestionBadge(0) === null`, `suggestionBadge(1) === "1 aviso"`, `suggestionBadge(3) === "3 avisos"`; `canAccept` falso para `config`; el componente muestra el motivo de cada aviso; pulsar «Descartar» llama a `dismiss` y lo quita de la lista; un 409 al aceptar muestra «El archivo cambió fuera de la app; revisa y vuelve a intentarlo» y deja el aviso; aceptar un aviso que amplía poder abre el diálogo de riesgos (`RiesgoDialog`) antes de enviar; sin avisos se lee «No hay mejoras que proponer ahora.»; el botón «Promover a instrucciones» de la pestaña Memoria deja de estar desactivado cuando existe el Estudio.
- [ ] **Step 2:** Run `cd web && npm run typecheck && npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementar la pestaña (con estados cargando, vacío y error, y región `aria-live` educada), la insignia en la tarjeta de la Dex y el cableado del botón.
- [ ] **Step 4:** Run the same command y `npm run build`. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task S7: Cierre del plan

**Files:**
- Modify: `api/src/agent_dex/main.py` (`FEATURES`), `README.md`, `AGENTS.md` (etapa), `docs/roadmap.md`, `docs/proyecto.md` (glosario: Aviso, Promover), `CHANGELOG.md`, `docs/security.md` (consola, pendiente del handoff)

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: nada nuevo; abre las funciones al público.

- [ ] **Step 1:** Ejecutar `cd api && python -m pytest -q && python -m ruff check src tests`. Esperado: todo verde.
- [ ] **Step 2:** Ejecutar `cd web && npm run typecheck && npm test && npm run build`. Esperado: todo verde.
- [ ] **Step 3:** Pasar el agente `security-reviewer` sobre el diff: sin claves, sin rutas personales, sin escrituras fuera de `~/.agent-dex/` y de las raíces permitidas del motor, ningún camino que cambie un agente sin confirmación.
- [ ] **Step 4:** Recorrido manual con la app y datos de prueba: editar un agente, ver una versión, entrenar con el cliente simulado, ver XP y nivel, recibir y aceptar un aviso, deshacer. Anotar lo que falle.
- [ ] **Step 5:** Actualizar los textos para decir qué hace cada pieza **y qué no** (en particular: nivel = práctica acumulada; avisos de configuración solo estáticos); pasar `FEATURES` a «beta» solo si el propietario aprueba la apertura.
- [ ] **Step 6:** Dejar los cambios sin commit y pedir al propietario que decida publicar.

---

## Fase 4: Habilidades descubiertas

Archivos nuevos: `api/src/agent_dex/capability_gaps.py` (reglas puras y propuestas), `api/src/agent_dex/gap_service.py` (oportunidades en memoria y verificación), `web/src/views/Estudio/Oportunidad.tsx`.

> **Hecho verificado en `sessions.py`:** `Session.events` guarda `tool`, `tool_result` (con `is_error` y el `id` del `tool` que lo originó), `permission_requested` y `permission_resolved` (con `allow`); `final_text` y `status` (`limit`) también están. **Hueco:** en política `readonly` la denegación **no emite evento** (devuelve `PermissionResultDeny` antes de `_emit`); H1 lo corrige. Los eventos viven solo en memoria, por eso las señales se calculan **al cerrar la sesión**, en `record`.

### Task H1: Detectar la señal de incapacidad

**Files:**
- Create: `api/src/agent_dex/capability_gaps.py`
- Modify: `api/src/agent_dex/sessions.py` (rama `readonly` de la función de permisos, línea ~196)
- Test: `api/tests/test_capability_gaps.py`, `api/tests/test_gym_sessions.py`

**Interfaces:**
- Produces: `@dataclass(frozen=True) class GapSignal: kind: str; tool: str | None; detail: str` con `kind` en `{"limit", "permiso", "herramienta", "frase"}`; `detect_gap(events: list[dict], status: str, final_text: str) -> GapSignal | None` (devuelve la primera señal por este orden de prioridad: `permiso`, `herramienta`, `limit`, `frase`); `INABILITY_PHRASES: tuple[str, ...]` (mínimo: «no puedo», «no tengo acceso», «no tengo herramienta», «no tengo permiso», «cannot», «unable to», «don't have access»).
- Cambio en `sessions.py`: la denegación `readonly` emite `{"type": "permission_denied", "tool": tool_name}`.

- [ ] **Step 1: Write the failing tests:** evento `permission_resolved` con `allow=False` o `permission_denied` → señal `permiso` con `tool`; `tool_result` con `is_error=True` cuyo `tool` (buscado por `id` entre los eventos `tool`) no existe, o cuyo error indica herramienta desconocida → señal `herramienta`; `status="limit"` → señal `limit`; `final_text="No puedo abrir ese archivo."` → señal `frase`; **respuesta de 500 caracteres que menciona «no puedo» después del carácter 200 → `None`**; mayúsculas y acentos no importan; sin señales → `None`; en `test_gym_sessions.py`, una sesión `readonly` que intenta una herramienta de escritura deja un evento `permission_denied` y el resto de `test_sessions.py` sigue en verde.
- [ ] **Step 2:** Run `cd api && python -m pytest tests/test_capability_gaps.py tests/test_gym_sessions.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar `detect_gap` (la frase solo cuenta en los primeros 200 caracteres de `final_text`) y emitir el evento nuevo.
- [ ] **Step 4:** Run the same command y `python -m pytest -q`. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task H2: Proponer cómo darle la habilidad

**Files:**
- Modify: `api/src/agent_dex/suggestions.py` (extraer `rank_skills`), `api/src/agent_dex/capability_gaps.py`
- Test: `api/tests/test_suggestions_rules.py`, `api/tests/test_capability_gaps.py`

**Interfaces:**
- Consumes: `SkillInfo`, `skill_matches` (S2), `GapSignal` (H1), `AgentDoc` (`tools: list[str] | None`, `skills: list[str]`), catálogo de herramientas de `studio_catalog.json` (T0).
- Produces: `rank_skills(text: str, skills: list[SkillInfo], exclude: set[str], min_overlap: int = 3) -> list[tuple[SkillInfo, list[str]]]` (S2 pasa a usarla sin cambiar su comportamiento); `@dataclass(frozen=True) class Proposal: kind: str; name: str; why: str; capability_key: str` con `kind` en `{"skill", "tool"}`; `propose(gap: GapSignal, agent: AgentDoc, task_prompt: str, skills: list[SkillInfo], catalog_tools: set[str]) -> Proposal | None`; `capability_key = make_key(kind, agent.name, name)` (S1).

- [ ] **Step 1: Write the failing tests:** las pruebas de S2 siguen verdes tras la extracción; señal `permiso` con `tool="WebFetch"`, agente con `tools=["Read"]` y `WebFetch` en el catálogo → propuesta `tool` «WebFetch»; el mismo caso con `tools=None` (hereda todo) → `None`; herramienta ya presente en `tools` → `None`; herramienta fuera del catálogo → `None`; señal `frase` con un `task_prompt` que comparte ≥ 3 palabras con una skill no asignada → propuesta `skill` con `why` que cita las palabras; sin skill ni herramienta aplicable → `None`; skill ya asignada → no se propone; `capability_key` es estable entre llamadas y distinta entre habilidades.
- [ ] **Step 2:** Run `python -m pytest tests/test_suggestions_rules.py tests/test_capability_gaps.py -q`. Expected: FAIL.
- [ ] **Step 3:** Extraer `rank_skills`, implementar `propose` (prioridad: herramienta denegada o ausente, luego skill por solapamiento).
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task H3: Oportunidades efímeras

**Files:**
- Create: `api/src/agent_dex/gap_service.py`
- Modify: `api/src/agent_dex/sessions.py` (`gap_hook`), `api/src/agent_dex/main.py` (`AppState`)
- Test: `api/tests/test_gap_service.py`

**Interfaces:**
- Consumes: `detect_gap`, `propose` (H1–H2); `AgentEditor.read(id)`; el criterio de elegibilidad de N3.
- Produces:
  - `SessionManager(..., gap_hook: Callable[[Session], None] | None = None)`; `record(session)` lo llama con las mismas condiciones de tipo y etiqueta que `xp_hook` (N3), pero con `status in ("done", "limit")`.
  - `@dataclass class Opportunity: id: str; agent_id: str; signal: GapSignal; proposal: Proposal; task_prompt: str; created: float; expires: float`.
  - `GapService(clock: Callable[[], float] = time.time)` con `ingest(session: Session) -> Opportunity | None`, `list(agent_id: str) -> list[Opportunity]` (omite las caducadas), `dismiss(oid: str) -> None`, `get(oid: str) -> Opportunity` (`KeyError` si no existe o caducó). Caducidad: 24 h desde `created`. Una sola oportunidad abierta por `(agent_id, capability_key)`: si ya existe, se refresca `expires` y no se duplica. **Nada se guarda en disco ni en SQLite.** Publica `{"topic": "gap_opportunity", "agent_id": ...}` por el hub al crear una.

- [ ] **Step 1: Write the failing tests** (reloj inyectado): una sesión `limit` sobre una tarea que comparte palabras con una skill crea una oportunidad; `list` la devuelve y a las 24 h + 1 s ya no; `dismiss` la quita y una segunda sesión igual la vuelve a crear; dos sesiones iguales seguidas dejan una sola oportunidad con `expires` renovado; sesión `error`, `cancelled` o con `label="train"` no crea nada; agente de plugin (solo lectura) no crea nada; sin propuesta posible no se crea nada; reiniciar el servicio (instancia nueva) la deja vacía.
- [ ] **Step 2:** Run `python -m pytest tests/test_gap_service.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar el servicio con un diccionario en memoria y cablear el hook en `AppState`.
- [ ] **Step 4:** Run the same command y la suite. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task H4a: Nivel exacto y protecciones

**Files:**
- Modify: `api/src/agent_dex/gym/progress.py`, `api/src/agent_dex/store.py`
- Test: `api/tests/test_gym_progress.py`, `api/tests/test_gym_store.py`

**Interfaces:**
- Consumes: `xp_to_next`, `level_from_xp`, `progress_in_level` (T02); `Store.add_xp` (N2).
- Produces: `level_up_xp(total_xp: int) -> int` = XP que falta para llegar al inicio del nivel siguiente (`0` en el nivel 20); `Store.add_xp(agent, kind, points, cycle_id, note, now=None, ref=None)` con `kind="habilidad"` permitido y `ref` guardado; `Store.skill_paid(agent: str, ref: str) -> bool`; `Store.skill_level_today(agent: str, now: float | None = None) -> bool` (verdadero si hay un asiento `habilidad` con puntos > 0 en el día local de `now`); `Store.grant_skill_level(agent: str, ref: str, note: str, now: float | None = None) -> int` que devuelve los puntos concedidos (`0` si `skill_paid`, si `skill_level_today` o si `level_up_xp == 0`) y solo escribe el asiento cuando son más de 0.

- [ ] **Step 1: Write the failing tests:** con 0 XP `level_up_xp == 50`; con 30 XP `== 20`; con 50 XP (nivel 2) `== 75`; con el XP exacto del nivel 20 `== 0`; `grant_skill_level` devuelve 50 y sube el nivel exactamente a 2 desde 0 XP; la misma `ref` otra vez → 0 y sin asiento nuevo; otra `ref` el mismo día → 0; otra `ref` al día siguiente → concede; nivel 20 → 0 sin error; `kind="otro"` sigue lanzando `ValueError`.
- [ ] **Step 2:** Run `python -m pytest tests/test_gym_progress.py tests/test_gym_store.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar; añadir la columna `ref TEXT` al esquema de `gym_xp` (el esquema de T11 es nuevo, no hay datos anteriores).
- [ ] **Step 4:** Run the same command y la suite. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task H4b: Aplicar, probar y evaluar (o revertir)

**Files:**
- Modify: `api/src/agent_dex/gap_service.py`, `api/src/agent_dex/store.py` (`stats_for` excluye también `kind="gapcheck"`)
- Test: `api/tests/test_gap_service.py`, `api/tests/test_gym_store.py`

**Interfaces:**
- Consumes: `AgentEditor.plan(id, edit)`, `AgentEditor.apply(plan, base_hash, confirmed_risks, source, note, ref) -> Version` (con `Version.id` y `Version.parent`, metadatos de M7), `AgentEditor.revert(id, vid, base_hash, confirmed_risks)`; `SessionManager.run_task(..., label="gapcheck", policy="readonly")` (T13); `GymEngine.evaluate(task, variant, answer)` (T18) con `DEFAULT_RUBRIC` (T05); `Store.grant_skill_level` (H4a). *Verificar la forma exacta del objeto que devuelve `evaluate` (nota total y resultado por criterio) contra T18 al implementar; si difiere, se adapta esta tarea, no T18.*
- Produces: `@dataclass class CheckResult: passed: bool; score: int | None; xp_granted: int; level_before: int; level_after: int; reverted: bool; message: str`; `GapService.estimate(oid: str) -> dict` con `{"worst_usd": float, "max_turns": int}` (tope de la prueba + tope del evaluador); `async GapService.check(oid: str, base_hash: str, confirmed_risks: list[str], confirmed: bool, expected_worst_usd: float) -> CheckResult`.
- Reglas: sin `confirmed` o con `expected_worst_usd` distinto del recalculado, lanza antes de hacer nada. Orden: (1) `apply` (aplica la propuesta: añade la skill o la herramienta al borrador del agente y guarda con `source="studio"`, nota «Habilidad descubierta»); (2) repetir `task_prompt` con `label="gapcheck"`; (3) evaluar con `DEFAULT_RUBRIC` más un criterio de juicio «Ahora hace lo que antes no podía: {detail}» (6 criterios); (4) pasa si nota ≥ 70 **y** ese criterio cumplido; (5) pasa → `grant_skill_level(agent, capability_key, ...)`; no pasa, excepción o cancelación → `revert` a `Version.parent` y `reverted=True`. La oportunidad se elimina al terminar en cualquier caso.

- [ ] **Step 1: Write the failing tests** con `FakeClient` y guion del evaluador: éxito (nota 80, criterio cumplido) en nivel 1 → `passed`, `level_after == 2`, el agente conserva el cambio; nota 90 pero criterio propio incumplido → no pasa y se revierte; nota 60 → no pasa; **excepción de la sesión de prueba a mitad → archivo del agente idéntico byte a byte al original (`reverted=True`)**; evaluador con JSON inválido dos veces → revierte; `confirmed=False` → lanza y no se lanza ninguna sesión ni cambia el archivo; `expected_worst_usd` desfasado → lanza igual; archivo cambiado fuera de la app (hash base viejo) → `Conflict` antes de lanzar la prueba; segunda vez con la misma habilidad → pasa, se queda el cambio y `xp_granted == 0` con mensaje «Esta habilidad ya te dio un nivel»; segunda habilidad el mismo día → pasa y `xp_granted == 0` con mensaje «Hoy este agente ya subió por una habilidad»; las sesiones `gapcheck` no cuentan en `stats_for` ni dan XP de tarea (N3).
- [ ] **Step 2:** Run `python -m pytest tests/test_gap_service.py tests/test_gym_store.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar `estimate` y `check` con un `try/finally` que garantiza la reversión; mensajes en español.
- [ ] **Step 4:** Run the same command y la suite con `ruff`. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task H5: API de oportunidades

**Files:**
- Modify: `api/src/agent_dex/studio_api.py`, `api/src/agent_dex/main.py`
- Test: `api/tests/test_gap_api.py`

**Interfaces:**
- Consumes: `GapService` (H3, H4b).
- Produces: `GET /api/studio/agents/{id}/gaps` (lista de oportunidades vigentes con `proposal`, `signal` y el diff del cambio propuesto); `POST /api/studio/agents/{id}/gaps/{gid}/dismiss`; `POST .../gaps/{gid}/estimate`; `POST .../gaps/{gid}/accept` con cuerpo `{confirmed, expected_worst_usd, base_hash, confirmed_risks[]}` que responde **202** con `{check_id}` y trabaja en segundo plano; `GET .../gaps/checks/{check_id}` con `{state: "running" | "done" | "failed", result?: CheckResult}`; eventos `gap_check` por el hub en cada cambio de estado. Todas bajo el token y la validación Host/Origin existentes.

- [ ] **Step 1: Write the failing tests** con `TestClient`: `GET` lista y a las 24 h ya no; `accept` **sin `confirmed: true` → 400 y no se lanza ninguna sesión ni cambia el archivo**; `expected_worst_usd` desfasado → 409; `base_hash` viejo → 409 sin lanzar la prueba; flujo feliz con cliente simulado → 202, luego `GET` del check devuelve `done` con `passed` y el nivel nuevo; fallo de la prueba → `done` con `reverted: true`; oportunidad inexistente o caducada → 404; agente de plugin → 403; sin token 401; `dismiss` la quita.
- [ ] **Step 2:** Run `python -m pytest tests/test_gap_api.py -q`. Expected: FAIL.
- [ ] **Step 3:** Implementar las rutas; el trabajo en segundo plano se cancela y la reversión se garantiza si la aplicación se cierra (reutilizar el patrón de `GymEngine.shutdown`).
- [ ] **Step 4:** Run the same command y la suite completa con `ruff`. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task H6: Tarjeta «Habilidad descubierta» en el Estudio

**Files:**
- Create: `web/src/views/Estudio/Oportunidad.tsx`
- Modify: `web/src/views/Estudio/Estudio.tsx`, `web/src/views/Estudio/estudioApi.ts`, `web/src/live.ts`, `web/src/types.ts`
- Test: `web/src/views/Estudio/Oportunidad.test.tsx`, `web/src/views/Estudio/oportunidad.test.ts`

**Interfaces:**
- Consumes: rutas de H5 y los eventos `gap_opportunity` y `gap_check`.
- Produces: `describeGap(o: Opportunity): { title: string; why: string; change: string }` (puro; «No pudo: {detail}» / «Propongo: añadir la skill X» o «la herramienta Y»); `canGive(state: { confirmed: boolean; running: boolean }): boolean`; `describeResult(r: CheckResult): { text: string; announce: string }` (p. ej. «Funciona. {agente} sube a nivel 3.» o «No funcionó; devolví el agente a su versión anterior.»).

- [ ] **Step 1: Write the failing tests:** `canGive` es falso sin la casilla de confirmación del coste y mientras corre una prueba; `describeResult` distingue los cuatro desenlaces (pasa y sube, pasa sin nivel por tope diario, pasa sin nivel por habilidad repetida, no pasa y revierte); la tarjeta muestra qué no pudo, qué propone, el diff y el coste antes de habilitar **Dárselo**; **Ahora no** la quita; al caducar por evento o recarga ya no aparece; el resultado se anuncia en una región `aria-live` educada; aceptar con riesgo que amplía poder abre `RiesgoDialog` antes de enviar; un 409 muestra «El archivo cambió fuera de la app; revisa y vuelve a intentarlo».
- [ ] **Step 2:** Run `cd web && npm run typecheck && npm test`. Expected: FAIL.
- [ ] **Step 3:** Implementar la tarjeta con estados cargando, en curso (con el coste visible) y resultado; reutilizar `CostDialog` del Gimnasio si encaja, o su patrón de casilla de confirmación.
- [ ] **Step 4:** Run the same command y `npm run build`. Expected: PASS.
- [ ] **Step 5:** Dejar los cambios sin commit.

### Task H7: Cierre de la Fase 4

**Files:**
- Modify: `README.md`, `AGENTS.md` (etapa), `docs/roadmap.md`, `docs/proyecto.md` (glosario: Habilidad descubierta), `CHANGELOG.md`, `docs/security.md`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: nada nuevo.

- [ ] **Step 1:** Ejecutar `cd api && python -m pytest -q && python -m ruff check src tests`. Esperado: todo verde.
- [ ] **Step 2:** Ejecutar `cd web && npm run typecheck && npm test && npm run build`. Esperado: todo verde.
- [ ] **Step 3:** Pasar el agente `security-reviewer` sobre el diff: la prueba corre en solo lectura, el cambio siempre pasa por el motor de edición con copia previa, no hay escrituras fuera de las raíces permitidas, ningún camino lanza sesiones sin confirmación, y el texto de skills y respuestas se trata como dato.
- [ ] **Step 4:** Recorrido manual con datos de prueba: provocar una tarea que falle por permiso, ver la tarjeta, ignorarla (desaparece), provocar de nuevo, aceptarla, ver la prueba y el nivel exacto; luego un caso que no pase y confirmar que el agente vuelve a su versión anterior.
- [ ] **Step 5:** Actualizar los textos para decir qué hace y qué no (propuestas sin IA, solo skills y herramientas; el nivel de una habilidad se concede una vez por habilidad y un nivel por día).
- [ ] **Step 6:** Dejar los cambios sin commit y pedir al propietario que decida publicar.

---

## Self-review

- **Cobertura del spec:** §4 → N1–N4 y H4a; §5 → T01–T44 con enmiendas; §6.1 → S1–S6 (fuente 3 reducida, desviación declarada en S4); §6.2 → N5, S5, S6; §7 → «Orden»; §8 → «Global Constraints»; §9 → tareas S y N0; §11 → H1–H7 (señales H1, propuestas H2, tarjeta efímera H3 y H6, nivel exacto y protecciones H4a, prueba con evaluador y reversión H4b, API H5, cierre H7).
- **Consistencia de tipos:** `rep_xp`/`task_xp` (N1) se usan igual en N3 y N4; `Suggestion`, `Candidate`, `SkillInfo` (S1–S2) se usan igual en S3–S6; `set_managed_block` y `apply` coinciden con M8 de `estudio-plan.md`.
- **Decisión de plan (no del spec):** el XP del Gimnasio se concede **al aplicar** el ciclo (N4), como ya hacía T26; así «descartar todo» no da XP. Si el propietario prefiere darlo al terminar cada repetición, es un cambio pequeño en N4.
