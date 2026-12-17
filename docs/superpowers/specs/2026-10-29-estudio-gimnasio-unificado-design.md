# Estudio + Gimnasio: diseño unificado

> Estado: borrador para aprobación del propietario (2026-10-29). Nada está construido.
> Es un **complemento** de `docs/estudio-diseno.md` y `docs/gimnasio-diseno.md`: lo que aquí se dice manda sobre esos dos documentos cuando se contradicen. Todo lo que no se menciona se queda como está en ellos.

## 1. Intención

Agent Dex tiene dos piezas para mejorar a un agente: el **Gimnasio** (practica y se mide) y el **Estudio** (se edita y se configura). Este documento las une en un solo sistema con una regla simple:

- El **Gimnasio** da **experiencia y nivel**, y aprende **lecciones** midiendo.
- El **Estudio** es donde se **edita todo** del agente y donde la app **avisa** cuando hay una mejora posible.

El propietario quiere avanzar rápido con las ideas y pulirlas después. Este diseño elige lo más simple que funciona y lo marca como ajustable.

## 2. Qué decidió el propietario

1. El Gimnasio sirve para poner al agente a hacer **tareas repetitivas** de práctica.
2. El **evaluador solo actúa en el Gimnasio**. Si dice que la tarea está bien hecha, el agente gana experiencia; si no, no gana.
3. **Fuera del Gimnasio**, toda tarea que el agente hace (real, de cualquier tipo) **siempre da experiencia**. No hay evaluador ahí.
4. El **Estudio** edita **todas las propiedades** del agente y permite **elegir los skills** que usa.
5. El Estudio **avisa** de modificaciones o skills que ayudarían a un agente. Las fuentes de avisos de la primera versión son tres (sección 5).
6. Prioridad: avanzar rápido; las decisiones de detalle de este documento, salvo las anteriores, son **decisiones mías** que el propietario aceptó «por ahora» y pulirá después.

## 3. Objetivos, no objetivos y anti-objetivos

**Objetivos**
- Un agente sube de nivel por usarlo y por entrenarlo, y el nivel se ve en la Dex y en la Sala.
- Editar un agente sin romper su archivo y poder deshacer.
- Que la app detecte y proponga mejoras útiles sin molestar.

**No objetivos (versión inicial)**
- No se reentrena el modelo de IA. Lo que cambia es lo que rodea al modelo (lecciones, instrucciones, skills).
- No se evalúan las tareas reales.
- Las señales de las tareas reales (permisos denegados, errores, «no puedo») se usan solo para las **Habilidades descubiertas** (sección 11), no para los Avisos de la sección 6.
- No hay exportación a Codex ni a Copilot, ni generación de imagen con IA (solo arquetipo y color en Apariencia).

**Anti-objetivos (fracaso aunque funcione)**
- Que el nivel se presente como «este agente es más inteligente» o «está demostradamente mejor».
- Que un aviso cambie algo sin que el propietario lo vea y lo acepte.
- Que se gaste dinero sin confirmación.
- Que los avisos sean tantos o tan vagos que se ignoren.

## 4. Experiencia y nivel

**Qué significa el nivel:** *práctica acumulada*. Un nivel alto quiere decir que el agente se ha usado y entrenado mucho, no que esté probado como mejor. La interfaz debe decirlo así. (Esto sustituye a la promesa de `gimnasio-diseno.md` §7.3.)

| Situación | Experiencia (XP) |
|---|---|
| Tarea completada fuera del Gimnasio | **5 XP fijos**, tope de **25 XP al día** por agente (para que repetir una tarea tonta no suba el nivel) |
| Repetición del Gimnasio evaluada como **bien hecha** (nota final de 70 o más sobre 100) | **20 XP** × dificultad de la tarea (fácil 1,0 · media 1,25 · difícil 1,5) |
| Repetición del Gimnasio evaluada como **mal hecha** | 0 XP |
| **Habilidad descubierta** que pasa la prueba del Estudio (sección 11) | **Un nivel exacto**: se concede la XP que falta para llegar al inicio del nivel siguiente |

- Nivel: XP necesaria para pasar de L a L+1 = 50 + 25 × (L − 1); tope 20 (como en `gimnasio-diseno.md` §7.2).
- «Tarea completada» fuera del Gimnasio = una sesión de tarea o chat que terminó sin error. Los pasos internos del Gimnasio (`train`, `eval`, `reflect`) no cuentan como trabajo real, para no contar dos veces.
- El libro de XP (`gym_xp`) guarda cada asiento con su origen (`tarea`, `gimnasio`), para poder mostrar de dónde viene el nivel y deshacer un ciclo.
- Se retiran por ahora las reglas finas de `gimnasio-diseno.md` §7.1 (multiplicadores por repetir tarea, techo, fiabilidad de rúbrica). Se pueden recuperar al pulir.

## 5. El Gimnasio, en lo que cambia

El ciclo, el evaluador independiente, la rúbrica, las lecciones, la memoria y los topes de coste siguen **como en `gimnasio-diseno.md`**, con estos ajustes:

- **Las lecciones se mantienen.** El entrenador propone una lección por repetición y solo se guarda la que mejora la nota (sube 5 puntos en la práctica sin empeorar el control). Es lo que alimenta el aviso 2 del Estudio.
- **La nota del evaluador decide también el XP** (sección 4): «bien hecha» = 70 o más.
- **Aprobación humana de las lecciones** al final del ciclo (sin cambios).
- **Coste:** 3 USD por ciclo por defecto, 10 USD máximo duro, siempre con confirmación (sin cambios).
- **Solo lectura** durante el entrenamiento por defecto (sin cambios). **Banco de tareas incluido** (8 a 12) y tareas propias (sin cambios).

## 6. El Estudio, en lo que cambia

Todo `estudio-diseno.md` sigue en pie (editor híbrido, versiones, revertir, diff, confirmación de riesgos, Apariencia como pestaña, plugins en solo lectura con «Duplicar para editar»). Añade:

### 6.1 Pestaña «Avisos»

Lista de mejoras sugeridas para ese agente, y una insignia con el número de avisos abiertos en su tarjeta de la Dex.

**Tres fuentes en la primera versión**

| # | Fuente | Cuándo se calcula | Aviso de ejemplo | Coste |
|---|---|---|---|---|
| 1 | **Skill nuevo que encaja** | Al detectar un skill instalado nuevo o cambiado | «El skill *X* podría ayudar a *Revisor*: su descripción menciona contratos» | Sin IA (comparación de palabras entre la descripción del skill y la descripción e instrucciones del agente). Una comparación con IA queda como mejora posterior |
| 2 | **Lecciones del Gimnasio** | Al aplicar un ciclo y al abrir el Estudio | «La lección L-003 lleva 5 usos y funciona: pasarla a las instrucciones» · «Falla siempre el criterio *cifras*: este skill lo cubre» | Sin IA |
| 3 | **Revisión de configuración** | Al abrir el Estudio de ese agente | Permisos que no usa, skills asignados que nunca usa, instrucciones muy largas o que se contradicen | Sin IA |

**Reglas de los avisos**
- Un aviso **nunca cambia nada solo**. Muestra el cambio exacto (el mismo diff del Estudio) y el propietario acepta o descarta.
- Aceptar un aviso pasa por el motor de edición normal (copia, versión, confirmación de riesgos si amplía poder).
- Un aviso **descartado no vuelve** a salir mientras no cambie su causa (se guarda una clave del aviso).
- **Cada aviso dice por qué aparece** (la evidencia).
- Máximo **3 avisos abiertos por agente**, ordenados por utilidad; el resto espera.
- Los avisos viven en el Estudio y en la insignia de la Dex. **No** llegan a la Bandeja (la Bandeja es para lo que bloquea).

### 6.2 Dónde viven las lecciones (resuelve una contradicción entre los dos documentos)

- **Por defecto**, las lecciones aprobadas se **inyectan al ejecutar** desde `~/.agent-dex/memory/<agente>/lessons.md`, como dice `gimnasio-diseno.md` §3 y §5.3. El archivo del agente no se toca.
- **«Promover a instrucciones»** (el aviso 2 o un botón en la pestaña Memoria) escribe la lección en el **bloque gestionado** `agent-dex:lessons` del archivo del agente, con vista previa y confirmación, usando `set_managed_block` de `estudio-diseno.md` §5.1 y §5.7. El Gimnasio nunca escribe directo en el archivo.
- Una lección promovida se marca «promovida» y **deja de inyectarse** para no duplicarla.

## 7. Orden de construcción (mi decisión)

1. **Estudio MVP** (primero, porque es dueño del motor de escritura): motor de edición, API, pantallas, versiones.
2. **Gimnasio MVP**: ciclo, evaluador, memoria, XP y nivel (incluye la XP por tareas fuera del Gimnasio, que es un cambio pequeño en el registro de ejecuciones).
3. **Avisos del Estudio** (al final, porque necesitan a los dos): fuentes 1, 2 y 3, y «Promover a instrucciones».

4. **Habilidades descubiertas** (sección 11), después de los Avisos, porque reutilizan el motor de edición, la comparación de skills y el evaluador.

Entre medias, la tarea 0 del plan del Estudio (verificar formatos vigentes de Claude Code) sigue siendo la primera de todas.

## 8. Restricciones

Las del proyecto en `AGENTS.md`: sin claves en el repo; pruebas sin modelos reales (`FakeClient`); coste siempre con vista previa y confirmación; contenido externo (skills, tareas, respuestas) es dato, no instrucciones; no afirmar en README ni en la UI nada que no exista («en diseño» hasta publicar); UI y documentos en español, código en inglés; commit y push solo cuando lo pida el propietario.

## 9. Qué queda para quien lo construya

- Los textos exactos de pantalla y de cada aviso.
- El esquema de la tabla de avisos (propuesta: agente, tipo, evidencia, estado `abierto/aceptado/descartado`, clave de descarte, fecha).
- El método de comparación de palabras del aviso 1 y los umbrales del aviso 3.
- Ajuste de los números de la sección 4 (5 XP, tope 25, 70 de nota, 20 XP) si resultan injustos al probar.
- Todo lo técnico de `estudio-plan.md` y `gimnasio-plan.md`, que habrá que **reconciliar con este documento** (nuevas tareas: XP por tareas reales, pestaña Avisos, promoción por bloque gestionado).

## 11. Habilidades descubiertas

Añadido el 2026-10-29 a petición del propietario. Idea suya: cuando un agente no puede hacer algo, el Estudio descubre qué no pudo hacer y cómo darle esa habilidad.

### 11.1 Qué decidió el propietario

1. Cuando una tarea falla porque el agente **no pudo hacer algo**, el Estudio lo descubre y propone **cómo darle esa habilidad**.
2. El propietario decide si se hace o no. **Si no se hace, la oportunidad desaparece** hasta la próxima vez que falle.
3. Si se hace, se **comprueba repitiendo la tarea que falló**, con el **evaluador, dentro del Estudio**.
4. Si funciona, el agente **sube exactamente un nivel**.

### 11.2 Flujo

1. Una tarea real termina y se detecta una **señal de incapacidad** (11.3).
2. El Estudio calcula una **propuesta** (11.4). Si no encuentra ninguna, no muestra nada.
3. Aparece una **tarjeta efímera** en el Estudio de ese agente: qué no pudo hacer, qué cambio propone (con el diff del Estudio) y dos botones, **Dárselo** y **Ahora no**.
4. **Ahora no**, o dejar pasar 24 horas, hace desaparecer la tarjeta. No se guarda nada: si el agente vuelve a fallar igual, la tarjeta puede volver a salir.
5. **Dárselo** muestra el coste de la prueba y pide confirmación; luego aplica el cambio con el motor de edición (versión nueva, confirmación de riesgos si amplía poder), repite la misma tarea y el evaluador la puntúa.
6. **Pasa** (nota de 70 o más y el criterio «ahora lo hace» cumplido): se concede el nivel (11.5). **No pasa**: el cambio se **revierte** a la versión anterior y no hay experiencia; se dice con claridad.

### 11.3 Señales de incapacidad (mis decisiones)

Una tarea con `kind` de trabajo real (no `train`, `eval` ni `reflect`) y alguna de estas señales:
- Terminó por **límite** (`limit`) sin resultado.
- Se **denegó un permiso** de herramienta durante la tarea.
- Una herramienta o skill **no estaba disponible** (error de herramienta desconocida).
- La respuesta final contiene una frase de incapacidad («no puedo», «no tengo acceso», «no tengo herramienta», «cannot», «unable to»).

### 11.4 Propuestas posibles (mis decisiones, sin IA)

- **Añadir una skill** instalada cuya descripción encaje con la tarea que falló (la misma comparación de palabras de la fuente 1 de avisos).
- **Añadir una herramienta** del catálogo que se denegó o faltó.
- Si no hay ninguna de las dos, **no hay tarjeta**. Escribir reglas nuevas en las instrucciones con IA queda para una versión posterior.

### 11.5 Nivel exacto y protecciones

- La XP concedida es la que falta para llegar al inicio del nivel siguiente: `xp_to_next(level) − xp_en_el_nivel`. En el nivel 20 no se concede nada.
- Un asiento de XP de tipo `habilidad` guarda la causa para poder deshacerlo.
- **Protecciones contra repetir el truco (mis decisiones):** la misma habilidad (agente + skill o herramienta) paga **una sola vez**; como máximo **un nivel por agente y por día**. Si se supera el tope, la prueba funciona y el cambio se queda, pero se avisa de que hoy no da nivel.

### 11.6 La prueba

- Usa el evaluador del Gimnasio con la **rúbrica general más un criterio propio** («ahora hace lo que antes no podía»).
- Coste: la prueba y su evaluación se muestran antes y se confirman, con el tope bajo del Estudio (0,25 USD por defecto, máximo 5 USD).
- Solo lectura por defecto, como el resto de las pruebas del Estudio.
- El evaluador **sigue sin revisar tareas reales normales**; solo actúa aquí y en el Gimnasio.

### 11.7 Lo que queda para quien lo construya

La lista exacta de frases de incapacidad, el texto de la tarjeta, y comprobar qué información de la tarea ya está disponible en `Session` (permisos denegados, errores de herramienta) antes de añadir registros nuevos.

## 10. Decisiones mías (para que el propietario las revise)

| # | Decisión | Dónde |
|---|---|---|
| 1 | 5 XP por tarea fuera del Gimnasio, tope 25 al día por agente | §4 |
| 2 | «Bien hecha» = nota 70 o más; 20 XP × dificultad | §4 |
| 3 | Las lecciones y la memoria del Gimnasio se mantienen | §5 |
| 4 | Fuente 1 de avisos sin IA, por comparación de palabras | §6.1 |
| 5 | Máximo 3 avisos por agente; no van a la Bandeja | §6.1 |
| 6 | Inyección por defecto; promover usa el bloque gestionado | §6.2 |
| 7 | Orden: Estudio, Gimnasio, avisos | §7 |
| 9 | Señales de incapacidad, propuestas sin IA, tarjeta que caduca a las 24 h | §11.3, §11.4, §11.2 |
| 10 | Una habilidad paga una sola vez y máximo un nivel por agente y día | §11.5 |
| 8 | Se conservan los valores de `gimnasio-diseno.md` y `estudio-diseno.md` no tocados (coste 3/10 USD, solo lectura, aprobación humana, retención de versiones) | §5, §6 |
