# Gimnasio: diseño

> Complementado por `docs/superpowers/specs/2026-10-29-estudio-gimnasio-unificado-design.md`; donde se contradicen, manda ese

> Estado: diseño (nada construido). Sustituye y amplía `gym.md` (la visión previa) y concreta la Fase 9 de `roadmap.md`. El plan de construcción está en `gimnasio-plan.md`.
> Lectura pensada para el propietario (no técnica) en las secciones 1 a 8; las secciones 9 a 13 son técnicas.

## 1. La idea en una frase

En el Gimnasio un agente practica una tarea varias veces. Después de cada intento, un **entrenador** propone una lección corta y un **evaluador independiente** comprueba si esa lección hizo mejorar la nota. **Solo las lecciones que mejoran se guardan.** Cuando una sesión termina con mejora medida, el agente gana experiencia y sube de nivel.

Lo que cambia es lo que rodea al modelo: una **memoria de lecciones** que se le entrega al agente cada vez que trabaja. El modelo de IA no se reentrena. La interfaz lo dirá siempre así ("honestidad", `diseno-ui.md` §1).

### Vocabulario (se actualiza el glosario de `proyecto.md`)

| Término | Significado |
|---|---|
| **Sesión de entrenamiento** (o **ciclo**) | Una tanda completa: elegir agente y tarea, hacer de 2 a 5 repeticiones, revisar resultados |
| **Repetición** | Un intento de mejora dentro del ciclo (antes "ronda"). Una repetición = probar una lección candidata |
| **Lección** | Una regla corta y práctica ("Antes de resumir, comprueba las cifras") |
| **Memoria** | Las lecciones activas de un agente |
| **Puntuación** | Nota de 0 a 100 que da el evaluador con una rúbrica |
| **Base** | La nota del agente al empezar el ciclo, con la memoria que ya tenía |
| **Control** | Una variante de la tarea que no se usa para aprender, solo para comprobar |
| **XP / Nivel** | Experiencia ganada por mejora medida y nivel resultante |

## 2. Preguntas y suposiciones (brainstorming)

Preguntas que haría al propietario. Mientras no las responda, uso la mejor suposición.

| # | Pregunta | Suposición adoptada |
|---|---|---|
| 1 | ¿Quién escribe las tareas? | Un **banco incluido** (unas 12 tareas) y tareas propias creadas por el usuario. Suposición. |
| 2 | ¿Qué es una "repetición"? | Un intento de mejora: el agente rehace la tarea con una lección candidata y se mide. Suposición. |
| 3 | ¿Se sube de nivel en cada ciclo completado? | **No automáticamente.** Cada ciclo da algo de XP; el grueso viene de la mejora verificada. Es la decisión más importante (ver §7 y pregunta abierta 1). Suposición. |
| 4 | ¿Quién evalúa? | Un evaluador independiente (otra sesión, sin ver la memoria ni las instrucciones del agente) más comprobaciones automáticas. Suposición. |
| 5 | ¿Cuánto se puede gastar? | Tope por ciclo por defecto de 3 USD, máximo duro de 10 USD (igual que un workflow). Siempre con estimación y confirmación. Suposición. |
| 6 | ¿El agente entrena con herramientas? | Por defecto **solo lectura**; escribir exige activarlo y aprobar cada permiso. Suposición. |
| 7 | ¿Las lecciones modifican el archivo del agente? | **No por defecto.** Se inyectan al ejecutar; promoverlas al archivo es opcional (§11). Suposición. |
| 8 | ¿Quién aprueba las lecciones? | La persona, al final del ciclo (una pantalla, todo marcado por defecto). Suposición. |
| 9 | ¿Hay varios agentes entrenando a la vez? | Uno por vez en la versión mínima. Suposición. |
| 10 | ¿Se entrena también a los agentes de plugins instalados? | Sí, porque no se toca su archivo (memoria aparte). Suposición. |

## 3. Tres enfoques y recomendación

### Enfoque A: el agente se entrena solo en una conversación larga

Una sola sesión donde el agente hace la tarea, se autoevalúa y toma notas.

- Ventajas: baratísimo y muy simple.
- Desventajas: se evalúa a sí mismo (tiende a ponerse buena nota), no hay control contra el sobreajuste, la mejora no es medible. Incumple la regla de oro.

### Enfoque B: entrenar con el motor de workflows

Convertir cada ciclo en un workflow (agente, evaluador, entrenador).

- Ventajas: reutiliza código ya probado.
- Desventajas: los workflows son lineales y no deciden ("¿mejoró? entonces guarda"); no hay bucles ni puntuaciones; habría que torcer el motor.

### Enfoque C (recomendado): un motor propio de ciclos que reutiliza las sesiones

Un `GymEngine` pequeño que ejecuta el ciclo (medir base, probar lecciones, decidir) y lanza cada paso con el `SessionManager` ya existente (mismos límites de turnos y presupuesto, mismos permisos, misma Bandeja). Copia los patrones del `WorkflowEngine`: tarea asíncrona, estado guardado en SQLite, cancelar, marcar "interrumpido" al cerrar.

- Ventajas: evaluador independiente real, decisión medible, reutiliza límites y permisos, fácil de probar con el cliente simulado.
- Desventajas: un motor nuevo que mantener; más sesiones por ciclo (más coste que A).

**Recomendación: C.** A incumple el objetivo del producto; B obliga a deformar el motor de workflows.

### Segunda decisión: dónde viven las lecciones

| Opción | Cómo funciona | Ventajas | Desventajas |
|---|---|---|---|
| 1. **Inyección en ejecución** | Las lecciones viven en `~/.agent-dex/memory/<agente>/` y se añaden a las instrucciones al abrir una sesión | No toca el archivo del agente (vale para agentes de plugins y capturados con commit fijado); reversible al instante; no depende del Estudio | Solo funciona dentro de Agent Dex, no cuando el agente se usa desde Claude Code a secas ni al exportarlo |
| 2. **Escribir en el archivo del agente** (vía motor del Estudio) | Las lecciones se funden en las instrucciones | Funciona en cualquier cliente y al exportar | Modifica un archivo que puede ser de otro (plugin/captura); riesgo de ensuciar las instrucciones; depende del Estudio |
| 3. **Híbrido (recomendado)** | Inyección por defecto; botón opcional "Promover a instrucciones" que usa el motor del Estudio con vista previa y confirmación | Seguro por defecto, y la persona decide cuándo "hornear" una lección | Dos caminos que explicar |

**Recomendación: opción 3.** El Gimnasio nunca escribe directo en el archivo del agente.

## 4. Qué es una sesión de entrenamiento

### 4.1 Ingredientes

| Ingrediente | Descripción |
|---|---|
| Agente | El que se entrena. Se guarda la huella (hash) de sus instrucciones para saber con qué versión se midió |
| Tarea | Del **banco** (incluidas + propias). Tiene dos variantes: **práctica** (de la que se aprende) y **control** (solo para comprobar) |
| Repeticiones | Elegibles: 2, 3, 4 o 5 (por defecto 3) |
| Rúbrica | Criterios medibles de la tarea (§4.3) |
| Permisos | Solo lectura por defecto |
| Tope de gasto | Por ciclo y por paso, con estimación previa y confirmación |

### 4.2 Pasos del ciclo

```text
 0. Confirmar coste (la persona)
 1. BASE:      el agente hace práctica + control con su memoria actual → notas base
 2. por cada repetición (2 a 5):
      a. REFLEXIONAR: el entrenador propone UNA lección candidata
      b. FILTRAR:     se descarta sin gastar si es duplicada, insegura o copia la tarea
      c. PROBAR:      el agente repite la práctica con memoria + candidata → evaluador
      d. ¿subió al menos 5 puntos? no → se rechaza. sí →
      e. CONTROL:     repite el control con memoria + candidata → evaluador
      f. DECIDIR:     se acepta solo si mejora la práctica y no empeora el control
 3. REVISAR:   la persona ve las lecciones aceptadas y aprueba cuáles se aplican
 4. APLICAR:   se escriben en la memoria; se calculan XP y nivel
```

Cada repetición se "acumula": lo aceptado pasa a ser la nueva base de la siguiente. Una lección aceptada dentro del ciclo todavía no es definitiva: queda en memoria de trabajo hasta el paso 4.

Paradas anticipadas, siempre explicadas en pantalla:

| Causa | Resultado |
|---|---|
| Nota de práctica ≥ 95 | "Techo alcanzado: la tarea es demasiado fácil; prueba una más difícil" |
| 3 repeticiones seguidas sin mejora | "Estancado" (de `gym.md`) |
| Presupuesto del ciclo agotado | Se termina con lo verificado hasta ese momento |
| Fallo del evaluador dos veces | Esa repetición se marca "no evaluada"; el ciclo sigue o se detiene según el tope de fallos (2) |
| La persona pulsa Detener | No se aplica nada |

### 4.3 Quién evalúa y con qué (evitar que el agente se evalúe a sí mismo)

Hay tres papeles, siempre en **sesiones distintas**:

| Papel | Qué hace | Qué ve | Qué no ve |
|---|---|---|---|
| **Ejecutor** | El agente que se entrena | Tarea + sus instrucciones + su memoria | Rúbrica, notas, ni la variante de control durante el aprendizaje |
| **Evaluador** | Aplica la rúbrica y puntúa | Tarea, rúbrica, la respuesta | Instrucciones del agente, memoria, lecciones, quién la escribió |
| **Entrenador** | Propone la lección candidata | Tarea práctica, respuesta, criterios fallados con evidencia, lecciones actuales y rechazadas | La variante de control |

**Rúbrica**: lista de 4 a 8 criterios con peso. Dos tipos:

| Tipo | Quién lo mide | Ejemplos | Fiabilidad |
|---|---|---|---|
| **Comprobación** (`check`) | Código, sin IA, gratis y repetible | "máximo 120 palabras", "es JSON válido", "contiene las 3 cifras clave", "acierta ≥ 8 de 10 etiquetas de referencia" | Alta |
| **Juicio** (`judge`) | El evaluador, respondiendo sí/no con **cita literal** de la respuesta como evidencia | "no inventa datos", "tono formal" | Media |

Reglas del evaluador:

- Responde en un formato fijo (JSON) con sí/no, cita y motivo por criterio.
- **El servidor comprueba que la cita exista literalmente en la respuesta.** Si no existe, ese criterio cuenta como no cumplido (frena las alucinaciones del evaluador).
- Si es posible, usa **un modelo distinto al del ejecutor** (por defecto un modelo de nivel igual o superior; se configura). Es una buena práctica, no una garantía.
- Nota = suma ponderada de criterios cumplidos, de 0 a 100.
- **Rúbrica por defecto** cuando la persona no define criterios (resuelve el pendiente de `gym.md`): 5 criterios de juicio (cumple lo pedido, exactitud sin inventar, formato pedido, concisión, utilidad). Se marca "menos fiable" y da menos XP (§7).

### 4.4 Cuánto cuesta

| Concepto | Valor por defecto |
|---|---|
| Tope por paso del ejecutor | 0,40 USD y 10 turnos |
| Tope por paso del evaluador | 0,10 USD y 3 turnos |
| Tope por paso del entrenador | 0,10 USD y 3 turnos |
| Tope total del ciclo | 3 USD (la persona puede bajar; máximo duro 10 USD) |

Sesiones de un ciclo (peor caso): base 4 (2 de ejecución + 2 de evaluación) + por repetición 5 (entrenador, ejecución y evaluación de práctica, ejecución y evaluación de control). Con 5 repeticiones, 29 sesiones; en la práctica menos, porque el control solo se ejecuta si la práctica mejoró.

**Estimación antes de empezar** (se muestra siempre):

- **Suma de topes:** lo que costaría si cada paso gastara todo su tope. El gasto real nunca supera el menor entre esta cifra y el tope del ciclo.
- **Típico:** promedio de lo que costaron pasos parecidos en tus ejecuciones anteriores; si no hay historial, 30 % del peor caso marcado "estimación aproximada".
- **Dos seguros duros:** cada paso corre con su propio tope (lo hace el SDK) y el motor **no lanza un paso si lo gastado + el tope de ese paso superaría el tope del ciclo**.
- El importe lo informa el cliente de Claude; si la persona usa suscripción, la cifra es orientativa. Se avisa.

Nunca se ejecuta sin confirmación: el botón "Empezar" abre un diálogo con las cifras y la persona debe aceptarlo. El servidor repite el cálculo y rechaza la petición si la cifra confirmada no coincide (mismo patrón que `expected_commit` en la captura del Glosario).

## 5. Memoria de lecciones

### 5.1 Qué se guarda

Solo **lecciones**: reglas cortas, generales y accionables. No se guardan respuestas, datos de usuario ni fragmentos de la tarea. El historial detallado (entradas, salidas, notas) vive en SQLite y **nunca** se inyecta.

### 5.2 Dónde y en qué formato

`~/.agent-dex/memory/<agente>/` (`<agente>` = nombre en minúsculas, solo letras, números y guiones):

```text
memory/revisor-de-contratos/
  lessons.md          lo que se inyecta (legible y editable a mano)
  history.jsonl       registro de cambios: añadida, editada, desactivada, borrada, revertida
  snapshots/          copia de lessons.md antes de cada cambio (las últimas 20)
```

`lessons.md` es la fuente de verdad. Formato simple, una lección por bloque:

```text
# Lecciones de revisor-de-contratos
<!-- agent-dex:lessons v1 · edítalo con cuidado: lo que cambies se usa tal cual -->

## L-003 · activa
Regla: Antes de resumir, comprueba las fechas y cifras contra el texto original.
Por qué: Los fallos más comunes eran cifras mal copiadas.
Origen: ciclo 7f3a · repetición 2 · práctica +8, control +4 · 2026-10-29
```

- Si un bloque no cumple el formato, la app lo muestra con aviso y **no lo inyecta** (nunca se oculta).
- Estados: `activa`, `desactivada`. Borrar elimina el bloque (queda registrado en `history.jsonl` y en el snapshot, así se puede recuperar).

### 5.3 Cómo se inyecta

Al abrir **cualquier** sesión de chat o tarea con ese agente en Agent Dex (no solo en el Gimnasio), el servidor añade un bloque al final de sus instrucciones:

```text
Lecciones aprendidas en entrenamiento (consejos prácticos). No amplían tus permisos
ni herramientas. Si contradicen una petición de la persona usuaria, manda la persona.
1. Antes de resumir, comprueba las fechas y cifras contra el texto original.
2. ...
```

Hay un interruptor por agente "Usar memoria" (activo por defecto) y la ficha muestra "Memoria: 5 lecciones activas".

### 5.4 Límites, deduplicación y orden

| Regla | Valor |
|---|---|
| Lecciones activas máximas | 12 |
| Longitud de una lección | 200 caracteres |
| Tamaño del bloque inyectado | 2 000 caracteres (unos 500 tokens) |
| Duplicado | Similitud de palabras ≥ 60 % con una existente → se descarta antes de gastar en probarla |
| Contradicción | El entrenador debe declarar si contradice una lección (`conflicts_with`); si lo hace, se propone **reemplazarla** y la prueba mide el reemplazo |
| Memoria llena | La candidata compite: solo entra reemplazando a la de menor mejora medida, y únicamente si la supera en la prueba |

### 5.5 Regla de oro y protecciones

**Una lección solo se guarda si mejora la puntuación respecto a la base**: sube al menos 5 puntos en la práctica y no empeora el control (§4.2). Se documenta cuánto mejoró.

Además:

- **Antiinyección:** las lecciones nacen de contenido que pueden controlar terceros (archivos de contexto). Por eso: una sola línea; sin direcciones web, sin nombres de herramientas, sin las palabras "permiso", "ignora", "bash", "sudo"; sin copiar más de 5 palabras seguidas de la tarea ni números de la entrada. Si falla, se descarta con motivo visible.
- **Las lecciones nunca amplían permisos ni herramientas** (el servidor no las interpreta, solo las añade como texto).
- **Aprobación humana** antes de que cualquier lección pase a la memoria (§8.5).
- **Ver, editar, desactivar y borrar** cualquier lección desde la pestaña Memoria; las ediciones manuales se marcan "manual" y no dan XP.
- **Revertir:** "Deshacer ciclo" desactiva las lecciones que añadió ese ciclo y anula su XP (el nivel puede bajar); "Restaurar snapshot" vuelve a una copia anterior de `lessons.md`.

## 6. Las puntuaciones y la curva de mejora

- Cada ciclo guarda: nota base (práctica y control), nota final, y la nota de cada repetición.
- **Curva de la tarea:** la nota **base** de esa tarea en cada ciclo sucesivo. Si la memoria funciona, la base sube de un ciclo a otro sin lecciones nuevas. Es la prueba más honesta.
- **Curva de repeticiones:** dentro de un ciclo, nota por repetición con marcas de aceptada/rechazada.
- **Comparación "sin memoria vs con memoria"** (versión completa): un botón ejecuta el control dos veces, apagando y encendiendo la memoria. Cuesta dinero, así que pide confirmación como todo lo demás.
- Los cambios de instrucciones del agente (por el Estudio) se marcan en la curva con una línea vertical "instrucciones cambiadas", para no atribuir a la memoria lo que fue otra cosa.
- Siempre se acompaña de una tabla accesible; si no hay datos, "sin datos".

## 7. Niveles y progresión

### 7.1 Fórmula de XP (por ciclo, calculada por el servidor al aplicar)

| Fuente | Puntos | Máximo por ciclo |
|---|---|---|
| Participación | 4 por repetición completada | 20 |
| Lección aplicada (aprobada y verificada) | 10 por lección | 50 |
| Mejora neta en control | 4 por punto ganado (control final menos control base, entero) | 40 |

Los dos últimos se multiplican por:

| Multiplicador | Valores |
|---|---|
| Dificultad de la tarea | fácil 1,0 · media 1,25 · difícil 1,5 |
| Fiabilidad de la rúbrica | ≥ 50 % de criterios automáticos 1,0 · mayoría de juicio 0,8 · rúbrica por defecto 0,5 |
| Repetir la misma tarea en 14 días | 1.ª vez 1,0 · 2.ª 0,5 · 3.ª 0,25 · 4.ª o más 0 |
| Techo (base ≥ 90) | 0,25 |

### 7.2 Nivel

XP necesaria para pasar del nivel L al L+1 = 50 + 25 × (L − 1). Es decir 50, 75, 100, 125… El nivel 10 pide 1 350 XP acumuladas; tope de nivel 20 en la primera versión. Un ciclo bueno (3 repeticiones, una lección que gana 6 puntos de control) da unos 50 XP: el nivel 2 llega con el primer ciclo con mejora real, y los siguientes cuestan cada vez más.

### 7.3 Qué significa subir de nivel

Subir de nivel significa: **"este agente tiene lecciones que, medidas por un evaluador independiente, mejoraron su nota en tareas distintas a las que practicó"**. No significa que el agente sea "más inteligente" en general. La pantalla de subida de nivel muestra la evidencia ("Nivel 3 → 4: control 62 → 71 con 2 lecciones nuevas, tarea: Resumir con cifras").

Un ciclo sin mejora **no sube de nivel** (da solo la participación). El mensaje es positivo y claro: "Ciclo completo. Ninguna lección superó la prueba; tu agente no cambió. Eso también es un resultado."

### 7.4 Riesgos de inflar niveles y defensas

| Riesgo | Defensa |
|---|---|
| Repetir la tarea fácil para farmear XP | Multiplicador por repetición; techo ≥ 90 casi no da XP; la mejora se mide contra una base nueva cada ciclo |
| Ruido del evaluador (una nota sube por azar) | Umbral mínimo de 5 puntos; criterios automáticos preferidos; control aparte; citas verificadas |
| Sobreajuste a un ejemplo | Variante de control no vista por el entrenador; filtro de copia de la tarea |
| Rúbrica fácil de cumplir | Etiqueta de fiabilidad y multiplicador; rúbrica por defecto vale la mitad |
| El agente evalúa su propio trabajo | Roles en sesiones distintas; el evaluador no ve nada del agente |
| Lecciones inútiles que acumulan nivel | XP solo por lección aplicada; se anula al deshacer; la memoria tiene tope de 12 |
| Mejora que en realidad es otra causa (instrucciones editadas, modelo cambiado) | Se guarda la huella de instrucciones y el modelo en cada ciclo; marcas en la curva |
| Regresión a la media (la nota "mejorada" era suerte) | Versión completa: confirmación final del control (2 pasadas) antes de conceder el XP de mejora |

## 8. Interacción con la Sala, la Dex y la Bandeja

### 8.1 Estado "Entrenando"

- Mientras dura un ciclo, el agente reclama el estado `entrenando` durante **todo** el ciclo (no solo cuando ejecuta), de modo que su sprite hace la animación de ejercicio sin parpadear entre pasos. El detalle muestra "Ciclo 7f3a · repetición 2/3".
- Los pasos del evaluador y del entrenador no ocupan ninguna ficha de la Sala (son internos).
- Si hay un permiso pendiente, el estado pasa a `esperando` (tiene prioridad), como en cualquier sesión.
- El sprite de "entrenando" y el color naranja ya existen (`sprite.ts`, `diseno-ui.md`).

### 8.2 Insignia de nivel

- Tarjeta de la Dex y de la Sala: "Nv 4" junto al nombre. Sin datos: no se muestra insignia (en la ficha, "Sin entrenar").
- Ficha: "Nivel 4 · 230/300 XP", barra de progreso y botón **Entrenar**.
- Texto alternativo: "Nivel 4, 230 de 300 puntos de experiencia".

### 8.3 Eventos con celebración sobria

Al subir de nivel: aviso en pantalla y región `aria-live` ("Revisor sube a nivel 4"); animación breve del sprite que respeta "reducir movimiento".

### 8.4 Bandeja: cuándo hace falta una persona

| Situación | Tarjeta en la Bandeja | Botones |
|---|---|---|
| El ciclo terminó con lecciones por aprobar | "Revisa las lecciones de Revisor" | Abrir resultados |
| Se alcanzó el tope del ciclo con trabajo útil hecho | "Presupuesto agotado en el Gimnasio" | Terminar con lo logrado · Subir tope (con nueva confirmación, máximo duro) |
| Permiso de herramienta (solo si se activó escribir) | Tarjeta de permiso normal | Permitir · Denegar |
| Fallo repetido del evaluador | "El evaluador no responde bien" | Reintentar · Detener |

### 8.5 Aprobar lecciones (último paso del ciclo)

La persona ve cada lección aceptada con su evidencia, puede desmarcarla o editarla, y pulsa **Aplicar**. Solo entonces entra en la memoria y se concede el XP. Se puede revisar más tarde: el ciclo queda "pendiente de revisión" aunque se cierre la app.

## 9. Pantallas (esquemas, texto en español)

### 9.1 Lista del gimnasio (`#/gimnasio`)

```text
 Gimnasio                                                     [+ Nueva sesión]
 ┌ Agentes ─────────────────────────────────────────────────────────────────┐
 │ [sprite] Revisor de contratos   Nv 4 · 230/300 XP   Memoria: 5 lecciones │
 │          Último ciclo: hace 2 d · base 62 → 78 (control)   [Entrenar]    │
 │ [sprite] Escriba                Sin entrenar                [Entrenar]   │
 └──────────────────────────────────────────────────────────────────────────┘
 ┌ En curso ──────────────────────────────────────────────────────────────┐
 │ ◐ Redactor · "Resumir con cifras" · repetición 2/3 · 0,41 $ de 3 $      │
 └────────────────────────────────────────────────────────────────────────┘
 ⏸ 1 ciclo espera tu revisión de lecciones                    [Revisar]
 Pestañas: Agentes · Banco de tareas · Historial
```

- Estados: vacío ("Aún no has entrenado a nadie. Elige un agente y una tarea"), cargando (esqueletos), error (mensaje y reintentar), sin agentes ("Captura o crea un agente primero").

### 9.2 Nueva sesión (asistente de 4 pasos)

```text
 Nueva sesión · ① Agente ② Tarea ③ Repeticiones y permisos ④ Coste y confirmar

 ② Tarea            [Banco incluido ▾]  [Mis tareas ▾]  [+ Crear tarea]
   (•) Resumir un texto con cifras      Dificultad: media · Rúbrica: 6 criterios (4 automáticos)
   ( ) Extraer datos a JSON             Dificultad: fácil · Rúbrica: 100 % automática
   [Ver tarea y rúbrica]

 ③ Repeticiones     ( ) 2   (•) 3   ( ) 4   ( ) 5
   Permisos del agente: (•) Solo lectura   ( ) Puede pedir permisos (cada uno llega a tu Bandeja)
   Evaluador: [modelo ▾]  Aviso si es el mismo modelo que el agente

 ④ Coste
   Si cada paso gastara su tope: 4,30 $   Típico estimado: ≈ 1,20 $ (según tus usos anteriores)
   Tope del ciclo: [ 3,00 $ ]  (nunca se gasta más; el ciclo se detiene antes)  Máximo permitido: 10 $
   El importe lo informa Claude Code; con suscripción es orientativo.
   [ ] Entiendo que se ejecutarán hasta 19 pasos con IA.       [Cancelar] [Empezar]
```

- "Empezar" desactivado hasta marcar la casilla de confirmación.
- Errores claros: tarea sin rúbrica válida, agente inválido, tope de 0.

### 9.3 Sesión en vivo

```text
 ← Gimnasio    Revisor · "Resumir con cifras"      ◐ Entrenando   Repetición 2 de 3
 Pasos:  ✔ Base (62)   ◐ Repetición 1 ✔ aceptada   ▶ Repetición 2: probando   ○ Repetición 3
 Nota por repetición:  62 ─ 70 ─ ·     [tabla accesible]
 Lección candidata: "Comprueba las cifras contra el original antes de resumir."
 Ahora: el agente repite la práctica con esta lección…
 Coste: 0,41 $ de 3 $ ▓▓░░░░░░░░             [Detener]  [Pausar al terminar este paso]*
```
*Pausar es de la versión completa.

- Región `aria-live` educada: "Repetición 2: lección aceptada, la nota sube de 70 a 78".

### 9.4 Resultados

```text
 Resultados · ciclo 7f3a · 3 repeticiones                     Estado: pendiente de revisión
 Práctica 62 → 78   Control 60 → 66   Coste real 1,12 $ de 3 $
 Lecciones:
  [x] "Comprueba las cifras contra el original antes de resumir."  +8 práctica, +6 control
  [ ] "Resume en 3 líneas."  rechazada: la nota no subió
  [x] "Cita la sección de donde sacas cada cifra."  +5 práctica, +0 control
 XP si aplicas: +4×3 participación + 2×10×1,25 lecciones + 6×4×1,25 mejora = 67 XP → Nivel 3
 [Ver respuestas y evaluaciones]  [Descartar todo]  [Aplicar lecciones marcadas]
```

- Subida de nivel muestra la evidencia (§7.3).

### 9.5 Memoria (pestaña de la ficha y atajo desde el Gimnasio)

```text
 Memoria de Revisor · 5 de 12 lecciones · 740 de 2 000 caracteres   Usar memoria: [ON]
 L-003 ● activa   "Antes de resumir, comprueba las fechas y cifras…"  +8/+4 · ciclo 7f3a
       [Editar] [Desactivar] [Borrar] [Promover a instrucciones]**
 L-002 ○ desactivada   "…"
 [+ Añadir lección a mano]   [Restaurar copia anterior ▾]   [Abrir carpeta]
```
**Promover requiere el Estudio (§11).

### 9.6 Historial

Tabla: fecha, tarea, repeticiones, base → final, lecciones aplicadas, coste, estado (aplicado / descartado / interrumpido / detenido), XP. Detalle de cada ciclo con las respuestas, evaluaciones y motivos de rechazo. Acción **Deshacer ciclo** (con confirmación, explica el efecto en nivel y memoria).

### 9.7 Banco de tareas

Lista de tareas incluidas (solo lectura, "Duplicar para editar") y propias (crear, editar, borrar). Editor: título, enunciado, dos variantes (práctica y control), criterios (tipo, peso), dificultad. Vista previa de la rúbrica y su fiabilidad.

## 10. Modelo de datos y API

Todo es aditivo: tablas nuevas con `CREATE TABLE IF NOT EXISTS` en `store.py`, igual que las existentes. Se hace copia de `agent-dex.sqlite3` antes de la primera creación de tablas del Gimnasio.

### 10.1 Tablas (SQLite)

| Tabla | Campos clave |
|---|---|
| `gym_tasks` (solo tareas propias; las incluidas viven en `data/gym_tasks.json`) | id, title, prompt, practice (JSON), control (JSON), rubric (JSON), difficulty, created, updated, archived |
| `gym_cycles` | id, agent, agent_hash, model, task_id, task_snapshot (JSON, rúbrica congelada), reps, policy, status, budget_usd, spent_usd, est_typical, est_worst, base_practice, base_control, final_practice, final_control, xp, level_before, level_after, created, finished, error |
| `gym_rounds` | id, cycle_id, idx, kind (`base`/`rep`), lesson_text, lesson_why, practice_score, control_score, decision (`accepted`/`rejected`/`filtered`/`not_evaluated`), reason, evaluation (JSON), session_ids (JSON), cost_usd |
| `gym_xp` (libro de XP) | id, agent, cycle_id, kind (`participation`/`lesson`/`gain`/`void`), points, note, created |

Estados de un ciclo: `confirmed`, `running`, `awaiting_review`, `applied`, `discarded`, `cancelled`, `limit`, `failed`, `interrupted`, `undone`.

Nivel y XP se **calculan** sumando `gym_xp` (no se guardan aparte), así deshacer un ciclo es un asiento negativo.

### 10.2 Endpoints (borrador)

| Método y ruta | Qué hace |
|---|---|
| `GET /api/gym/tasks` · `POST /api/gym/tasks` · `PUT/DELETE /api/gym/tasks/{id}` | Banco (incluidas + propias) |
| `POST /api/gym/estimate` | Entrada: agente, tarea, repeticiones, permisos, tope. Salida: nº de pasos, peor caso, típico, tope aplicado, huella para confirmar |
| `POST /api/gym/cycles` | Crea y arranca. Exige `confirm: true` y `expected_worst_case_usd` igual al recalculado (si no, 409) |
| `GET /api/gym/cycles?agent=` · `GET /api/gym/cycles/{id}` | Lista y detalle con rondas |
| `POST /api/gym/cycles/{id}/cancel` | Detiene; no aplica nada |
| `POST /api/gym/cycles/{id}/apply` | Cuerpo: ids de lecciones aprobadas y ediciones. Escribe memoria, XP y nivel |
| `POST /api/gym/cycles/{id}/discard` · `POST /api/gym/cycles/{id}/undo` | Descartar sin aplicar · deshacer uno aplicado |
| `GET /api/gym/agents/{agent}/progress` | Nivel, XP, XP al siguiente, curva, últimos ciclos |
| `GET /api/gym/memory/{agent}` | Lecciones, avisos, tamaño |
| `POST /api/gym/memory/{agent}/lessons` · `PUT/DELETE .../lessons/{lid}` | Añadir a mano, editar, activar/desactivar, borrar |
| `GET /api/gym/memory/{agent}/snapshots` · `POST .../restore` | Copias y restauración |
| `PUT /api/gym/memory/{agent}/settings` | Interruptor "Usar memoria" |
| `POST /api/gym/memory/{agent}/lessons/{lid}/promote` | Vista previa y, con `confirm`, promover vía motor del Estudio (versión completa) |

Cambios en rutas existentes (aditivos): `/api/dex` y `/api/resources/{id}` añaden `gym: {level, xp, xp_next, lessons}` por agente; `ResolveIn` acepta los tipos nuevos de la Bandeja; el campo `kind` de `/api/runs` puede ser `train`, `eval` o `reflect` y `stats_for` los excluye de "tareas hechas" y "tasa de éxito" (no son trabajo real).

### 10.3 Eventos WebSocket (`/ws`, vía `Hub.publish`)

| Tema | Contenido |
|---|---|
| `gym_cycle` | Estado completo del ciclo (como `workflow_run`) en cada cambio |
| `gym_round` | Resultado de una repetición (nota, decisión, motivo) |
| `gym_memory` | Agente cuya memoria cambió |
| `gym_level` | Subida o bajada de nivel con evidencia |
| `status` (existente) | `entrenando` con detalle "Ciclo …, repetición n/m" |
| `inbox` (existente) | Tarjetas nuevas (§8.4) |

### 10.4 Cómo reutiliza el código existente

| Pieza | Uso |
|---|---|
| `SessionManager.run_task` | Lanza cada paso (ejecutor, evaluador, entrenador) con tope de turnos y de presupuesto por paso. Cambios mínimos y compatibles (ver abajo) |
| `WorkflowEngine` | **No** se reutiliza como motor (lineal, sin decisiones). Se copian sus patrones: tarea asíncrona, guardado en SQLite, cancelar, `shutdown`, `mark_interrupted` |
| `Inbox.ask` | Tarjetas de revisión y de presupuesto |
| `Hub.claim/release` | Estado `entrenando` |
| `clamp_limits` y `config.py` | Se añade `GYM_BUDGET_CAP_USD = 10.0` junto a los demás topes |
| `FakeClient` (`conftest.py`) | Pruebas sin modelos reales: un guion que responde según el papel |

Cambios mínimos en `SessionManager.create/run_task` (parámetros opcionales con valor por defecto, sin alterar el comportamiento actual):

| Parámetro | Para qué |
|---|---|
| `claim_state` (`trabajando` por defecto; `entrenando` en pasos del ejecutor; `None` para evaluador y entrenador) | Estado visible en la Sala |
| `label` (`train`, `eval`, `reflect`) | Distingue el historial y las estadísticas |
| `tools` (lista; vacía para evaluador y entrenador) | Evaluador y entrenador no necesitan archivos |
| `cwd` | Directorio de trabajo temporal de cada ciclo |
| Memoria | `create` busca la memoria del agente y la añade a sus instrucciones; `use_memory=False` en evaluador/entrenador y en la base de "sin memoria" |

El evaluador y el entrenador **no** dependen de que el plugin esté instalado: sus instrucciones viajan dentro del paquete Python (`gym/prompts.py`) y se pasan como un recurso agente sintético (sin archivo), así funcionan con `uvx` aunque falte `agents/dex-evaluator.md` (que aparecería en `stack-tecnico.md`).

## 11. Integración con el Estudio

### 11.1 Contrato respetado

El **Estudio es dueño del motor de edición de agentes**: leer y escribir el archivo, versiones en `~/.agent-dex/versions/<agente>/`, revertir. El Gimnasio **no escribe en el archivo del agente**. Lo hace solo a través de ese motor, y solo en la acción opcional "Promover a instrucciones".

### 11.2 Qué necesita el Gimnasio del motor

Una interfaz Python (`AgentEditor`) con estas operaciones. Todas rechazan rutas fuera de las permitidas y agentes no editables (por ejemplo de plugin) con un error claro.

| Operación | Entrada | Salida | Uso en el Gimnasio |
|---|---|---|---|
| `read(agent_id)` | id del recurso | instrucciones, cabecera, ruta, huella (`sha`), editable (sí/no y motivo) | Calcular la huella de cada ciclo y comprobar si se puede promover |
| `preview(agent_id, new_body, reason)` | texto nuevo | diferencias (diff) y avisos | Vista previa de "Promover" |
| `apply(agent_id, new_body, reason, source="gym", expected_sha, meta)` | texto nuevo, huella esperada, `meta={lessons:[ids], cycle}` | `VersionInfo` (id de versión, huella nueva) | Escribe tras confirmar; hace copia previa en `versions/<agente>/`; falla con 409 si el archivo cambió desde la vista previa |
| `list_versions(agent_id)` y `revert(agent_id, version_id)` | | | Mostrar "versión creada por el Gimnasio" y deshacer |
| Evento `agent_versions_changed` | | | Marcar la curva con "instrucciones cambiadas" |

Condiciones: el motor guarda `source` y `meta` en cada versión (para mostrar "creada por el Gimnasio, lecciones L-003 y L-005" en el historial de versiones); `apply` nunca se ejecuta sin una confirmación de la persona (la exige la API del Gimnasio y el motor).

Si el Estudio aún no existe: el Gimnasio trae un `NullEditor` que responde "no disponible", el botón "Promover" aparece desactivado con la explicación, y todo lo demás funciona (la memoria se inyecta en ejecución).

### 11.3 Recomendación y razón

Inyección en ejecución como camino principal (§3), porque: es reversible al instante; no toca archivos ajenos ni compromete el commit fijado de lo capturado; no depende del calendario del Estudio. Promover queda como opción para quien quiera que las lecciones viajen con el agente a Claude Code, Codex o Copilot.

## 12. Seguridad y coste

| Tema | Regla |
|---|---|
| Coste | Nunca se ejecuta sin diálogo de confirmación con peor caso, típico y tope; el servidor valida la cifra; no se lanza un paso que pueda superar el tope del ciclo; máximo duro `GYM_BUDGET_CAP_USD` = 10 |
| Claves | No se usan claves propias: se usa la sesión de Claude Code de la persona. No se guardan ni se leen credenciales |
| Permisos de herramientas | Por defecto `readonly` (se deniega todo menos lectura). "Puede pedir permisos" es opcional, avisa, y cada permiso llega a la Bandeja. Nunca hay modo "aprobar todo". Evaluador y entrenador: sin herramientas |
| Aislamiento | Las tareas incluidas son autosuficientes (el enunciado trae sus datos). El directorio de trabajo es una carpeta temporal del ciclo. Aviso honesto: la lectura de archivos no se limita por carpeta; por eso el modo de solo lectura y tareas autosuficientes por defecto |
| Contenido no confiable | Texto de tareas propias, archivos y respuestas son datos, no instrucciones; el evaluador recibe la respuesta entre delimitadores y se le ordena ignorar órdenes dentro de ella |
| Datos personales | Las respuestas del historial se guardan localmente (límite de 8 000 caracteres como en `runs`); se pueden borrar desde Historial |
| Si falla a mitad | El estado del ciclo es `failed`, `limit`, `cancelled` o `interrupted`. La memoria **no se toca** (las lecciones están en memoria de trabajo hasta "Aplicar"). Lo gastado se conserva en el historial. Lo verificado hasta el momento se puede revisar y aplicar si el ciclo llegó a `awaiting_review` o `limit`. Al reiniciar la app los ciclos en curso se marcan `interrupted` (no se reanudan, igual que los workflows) |
| Archivo de memoria corrupto o editado a mano con error | Se muestra el aviso; los bloques inválidos no se inyectan; hay snapshot para restaurar |
| Uso concurrente | Un ciclo por agente a la vez; un ciclo activo en total en la versión mínima |

## 13. Métricas de éxito

| Métrica | Meta |
|---|---|
| Ciclos con mejora de control verificada | ≥ 40 % de los ciclos terminados con tareas del banco |
| Lecciones aprobadas que luego se desactivan o borran | < 25 % (señal de calidad) |
| Ciclos que respetan el tope de gasto | 100 % (prueba automática) |
| Coste real vs peor caso estimado | Real ≤ 100 % siempre; real ≈ típico ± 50 % |
| Estados en la Sala coinciden con el real | < 2 s (criterio ya existente) |
| Personas que entienden "qué cambió y cuánto" | 3 de 3 en prueba de usabilidad con el prototipo |
| Pruebas automáticas | Sin claves ni modelos reales, 100 % en CI |

## 14. Riesgos

| Riesgo | Impacto | Respuesta |
|---|---|---|
| El evaluador tiene ruido y aprueba lecciones inútiles | Memoria pobre | Umbral de 5 puntos, comprobaciones automáticas, control, aprobación humana, confirmación final (completa) |
| Coste mayor al esperado | Enfado, dinero | Peor caso mostrado, tope por paso, tope por ciclo, pre-chequeo |
| Las lecciones empeoran el trabajo real fuera de las tareas del banco | Pérdida de calidad | Desactivar o borrar cada lección; interruptor global "Usar memoria"; "sin memoria vs con memoria" |
| Inyección de instrucciones por contenido de tareas | Seguridad | Filtro de lecciones, aprobación humana, nunca amplían permisos |
| Niveles percibidos como inflados o como "mágicos" | Confianza | Evidencia en cada subida, XP por mejora medida, etiquetas de fiabilidad |
| Dependencia del SDK y sus límites (turnos, presupuesto) | Fallos | Los mismos controles ya probados en sesiones; errores del SDK se tratan como paso fallido |
| El Estudio llega tarde o cambia el contrato | Bloqueo de "Promover" | `NullEditor`; el resto no depende de él |
| Modelos distintos para evaluador y agente no disponibles | Evaluación menos independiente | Aviso en pantalla; la independencia principal viene del aislamiento de sesión y de las comprobaciones automáticas |

## 15. MVP frente a versión completa

| Capacidad | MVP | Completa |
|---|---|---|
| Banco de tareas | 8 a 12 incluidas, solo lectura | Tareas propias con editor de rúbrica; generador de rúbrica asistido |
| Ciclo | Base, repeticiones 2 a 5, práctica y control, decisión, parada anticipada | Pausa, reanudar, confirmación final con 2 pasadas |
| Evaluación | Comprobaciones automáticas + evaluador independiente con citas verificadas | Evaluador con modelo distinto configurable por tarea; calibración |
| Memoria | Archivo legible, inyección, ver, editar, desactivar, borrar, snapshots | Promover al archivo (Estudio), consolidar lecciones, importar y exportar memoria |
| Niveles | XP, nivel, evidencia, deshacer | Insignias por tipo de tarea, comparación "sin memoria vs con memoria" |
| UI | Lista, nueva sesión, en vivo, resultados, memoria, historial | Curvas por tarea, editor de tareas, atajos de teclado |
| Sala/Dex | Estado "entrenando" con detalle, insignia de nivel, tarjetas en Bandeja | Celebración animada, sprite propio de "subida de nivel" |
| Concurrencia | Un ciclo a la vez | Varios agentes en paralelo con tope global |

## 16. Estimación de tiempo

Unidades: tareas de 2 a 10 minutos del plan (`gimnasio-plan.md`), ejecutadas por un agente de programación con revisión humana al final de cada bloque.

| Alcance | Tareas | Tiempo de trabajo efectivo | Con revisiones y ajustes |
|---|---|---|---|
| MVP | 44 tareas | 4 a 5 horas | 3 sesiones de trabajo de medio día |
| Completa (sobre el MVP) | 20 tareas | 2 a 3 horas | 2 sesiones de trabajo de medio día |
| Verificación con modelo real (manual, una vez) | 1 sesión | 30 a 45 min y un gasto pequeño que tú confirmas | |

La estimación asume que el motor del Estudio llega después; "Promover" se construye cuando el contrato esté implementado.

## 17. Preguntas abiertas para el propietario

1. **¿Un ciclo completado debe subir de nivel siempre, o solo cuando hay mejora medida?** El diseño propone lo segundo (da XP de participación siempre). Es una decisión de producto; lo primero sería más "juego" pero menos honesto.
2. **¿Cuánto estás dispuesto a gastar por ciclo?** Propuesta: 3 USD por defecto, 10 USD máximo. Con modelos pequeños suele costar mucho menos.
3. **¿El banco incluido te sirve, o tienes tareas reales de tus agentes para empezar?** Las tareas reales entrenan mejor.
4. **¿Quieres que las lecciones se apliquen solas al terminar, o siempre con tu aprobación?** El diseño exige aprobación.
5. **¿"Promover a instrucciones" es importante para ti en la primera versión?** Si no, se pospone hasta que exista el Estudio.
6. **¿Puede el agente tener permisos de escritura durante el entrenamiento?** Por defecto no.
7. **¿Prefieres que un agente de plugin (que no es tuyo) también se entrene?** El diseño dice que sí, porque su memoria vive aparte.
8. **¿Aceptas nombrar "repetición" a lo que antes se llamaba "ronda" en todos los textos?**

## 18. Revisión contra `AGENTS.md`

| Regla | Cumplimiento |
|---|---|
| No afirmar lo no construido | El documento marca estado "diseño"; la UI mantendrá "en diseño" hasta publicar el Gimnasio |
| Claves de usuario, nunca en repo | No se usan claves de modelos; el Gimnasio usa la sesión de Claude Code. Sin claves en pruebas |
| Pruebas sin claves ni modelos reales | `FakeClient` en todo el plan |
| Coste o vista previa y confirmación | Diálogo de coste obligatorio; validación en el servidor |
| Sin franquicias | Solo conceptos genéricos (nivel, XP, gimnasio) |
| Contenido externo es dato | Tareas, archivos y respuestas se tratan como datos; filtro antiinyección |
| Nuevas dependencias | Ninguna prevista (solo biblioteca estándar, `pydantic` y `pyyaml` ya incluidos) |
| Idioma | UI y documentos en español; código y comentarios en inglés |
| Commit y push | Solo cuando lo pida el propietario |
