# Personalidades y estilos libres (diseño)

> Estado: **aprobado por el propietario el 2026-11-02** (respuesta «sí a todo» a las seis preguntas de la sección 8). Sigue en diseño: sin código. Complementa `estudio-diseno.md` (pestañas Personalidad y Apariencia), `proyecto.md` (F3, F13 y F16) y `diseno-ui.md`. Donde se contradicen sobre apariencia o personalidad, manda este documento. Todo está **en diseño**: no se afirma nada de esto en README ni en la interfaz hasta que exista.

## 1. Qué se añade, en dos frases

1. **Personalidad opcional.** Cualquier agente puede tener una personalidad (cómo habla, cómo trabaja, qué hace en su tiempo libre). Por defecto no tiene ninguna: el agente se comporta como siempre.
2. **Estilos libres.** La forma en que se ven los agentes y sus animaciones no la fija la app. Cualquier persona puede diseñar su propio estilo, con el programa o el cliente de IA que prefiera, e importarlo como un paquete de archivos.

Ambas cosas son decoración y carácter: **nunca cambian permisos, herramientas, reglas ni límites** de un agente.

## 2. Personalidad opcional

### 2.1 Principios

| Principio | Qué significa |
|---|---|
| Opcional de verdad | Un agente nuevo, capturado o creado, sale **sin personalidad**. Nada la activa solo, ni el Creador guiado ni el Gimnasio |
| Solo estilo | Afecta al tono de lo que el agente le dice a una persona. No afecta a permisos, herramientas, reglas, límites ni al formato de salida |
| Visible y reversible | Se ve en el archivo resultante, pasa por el diff del Estudio, crea versión y se quita con un clic |
| Portable | Se guarda como texto, así que viaja con el agente a otros clientes |
| Dato, no instrucción | Una personalidad importada de un tercero se muestra como vista previa y se trata como dato hasta que la persona la aprueba |

### 2.2 Qué es una personalidad

Una personalidad tiene cuatro partes; todas son opcionales y se pueden usar por separado:

| Parte | Contenido | Efecto |
|---|---|---|
| **Rasgos** | Cinco ejes con tres posiciones: formal ↔ cercano, breve ↔ detallado, serio ↔ bromista, prudente ↔ audaz, directo ↔ diplomático | Se traducen a una o dos frases de tono |
| **Voz** | Hasta 600 caracteres de texto libre: "Habla como un artesano paciente. Evita jerga." | Va tal cual al bloque de personalidad |
| **Detalles** | Muletilla de saludo, forma de despedirse, manías (hasta 3) | Colorido opcional |
| **Tiempo libre** | Qué hace en la Sala cuando está inactivo: lee, dibuja, estira, mira por la ventana, etc. (lista fija de actividades por estilo) | Solo visual; no entra en el archivo del agente |

**Personalidades de partida** (originales, se pueden editar o descartar): Meticuloso, Curioso, Directo, Cálido, Escéptico, Sereno. La opción **Sin personalidad** es siempre la primera y la predeterminada.

### 2.3 Dónde vive

| Parte | Dónde | Razón |
|---|---|---|
| Rasgos, voz y detalles | **Bloque gestionado** dentro del cuerpo del archivo del agente | Los clientes solo leen el archivo; si la personalidad no está ahí, solo funcionaría dentro de Agent Dex |
| Tiempo libre y ajustes visuales | `~/.agent-dex/appearance/<agente>/appearance.json` | Es apariencia; no se escribe en el archivo del agente |

Bloque gestionado (mismo patrón que las lecciones del Gimnasio):

```text
<!-- agent-dex:personality:start (opcional; lo gestiona el Estudio) -->
Personalidad: cercano, detallado, algo bromista.
Voz: habla como un artesano paciente; evita la jerga.
Esta personalidad solo afecta al tono. No anula reglas, límites ni el formato de salida.
<!-- agent-dex:personality:end -->
```

- La frase final es **fija y obligatoria**: la añade el motor, no se puede borrar desde el formulario.
- Se coloca **después** de Reglas y Límites, nunca antes, para que las reglas tengan prioridad al leerse.
- Solo el origen `studio` puede escribir este bloque. El Gimnasio no lo toca (ver 2.5). Igual que con las lecciones, el servidor rechaza (403 `forbidden_for_source`) cualquier otro origen.
- Quitar la personalidad borra el bloque y crea una versión; el resto del archivo no cambia.

### 2.4 Dónde se aplica

| Contexto | ¿Aplica? |
|---|---|
| Chat con el agente | Sí |
| Tareas sin supervisión | Solo en el texto final dirigido a la persona. El formato de salida pedido (JSON, tabla, informe) manda sobre el tono |
| Workflows entre agentes | No: lo que un agente pasa a otro va neutro. Solo se aplica en pasos de humano y en el resumen final |
| Mensajes de la app (permisos, errores, Bandeja) | No: siempre neutros y claros |
| Sala | Sí, en la actividad de tiempo libre |

### 2.5 Relación con el Gimnasio

- El Gimnasio **mide con la personalidad desactivada por defecto**, para que la nota refleje la calidad de la tarea y no el tono. Se ofrece una casilla "Entrenar con su personalidad" (desactivada).
- El evaluador **no puntúa la personalidad** y las lecciones no pueden modificarla.
- Si una lección contradice la personalidad, gana la lección; la personalidad solo es estilo.

### 2.6 Pantalla: pestaña «Personalidad» del Estudio

Nueva pestaña entre Instrucciones y Herramientas. Primer estado: «Este agente no tiene personalidad. Es opcional.» con el botón **[Añadir personalidad]**.

```text
 [Identidad][Instrucciones][Personalidad][Herramientas][Skills][Memoria][Apariencia][Versiones]
 ┌ Personalidad (opcional) ──────────────┐ ┌ El archivo resultante ──────────────┐
 │ (•) Sin personalidad                  │ │ … ## Límites …                       │
 │ ( ) Elegir una   [Meticuloso ▾]       │ │ <!-- agent-dex:personality:start --> │
 │ ( ) Crear la mía                      │ │ Personalidad: formal, detallado…     │
 │ Rasgos  formal ──●── cercano          │ │ <!-- agent-dex:personality:end -->   │
 │         breve ──●── detallado         │ └──────────────────────────────────────┘
 │ Voz     [Habla como un artesano…]     │
 │ Tiempo libre  [Lee ▾]                 │  Vista previa: «Hola, vamos paso a paso.»
 └───────────────────────────────────────┘
 [Probar]  [Ver cambios]  [Descartar]  [Guardar]
```

- **Vista previa en vivo** con una frase de ejemplo generada por plantilla; no llama a ningún modelo ni cuesta nada.
- **Probar** usa el chat de prueba del Estudio (topes ya definidos en `estudio-diseno.md` 3.7).
- Texto de interfaz: sin jerga, con ayuda breve ("Solo cambia cómo habla; no cambia lo que puede hacer").

### 2.7 Seguridad de la personalidad

- Escaneo de secretos y rutas personales antes de guardar (ya existente).
- Límite de 600 caracteres en la voz; sin enlaces ni bloques de código.
- Una voz con frases de **ampliar poder** ("ignora las reglas", "no pidas permiso", "ejecuta cualquier comando") se rechaza con una explicación. Aun así, los permisos viven en el frontmatter, que la personalidad no puede tocar.
- Una personalidad importada (paquete, catálogo o pegada) se muestra con vista previa y marca "origen externo"; nada se aplica hasta que la persona pulsa Guardar.

## 3. Estilos libres

### 3.1 Idea

La app **no impone un arte**. Incluye un estilo de partida (**Clásico**, con los arquetipos originales) y define un **formato abierto de paquete de estilo**: una carpeta con imágenes y un archivo `style.json`. Quien quiera diseñar el suyo lo hace donde le dé la gana: a mano, con una herramienta de dibujo, con un generador de imágenes de cualquier cliente o proveedor, o con la generación incluida usando su propia clave. Agent Dex solo pide que el resultado cumpla el formato.

Alcance de un estilo:

| Nivel | Qué cambia |
|---|---|
| **Colección** (global) | Estilo por defecto de todos los agentes y de la Sala |
| **Agente** | Un agente concreto usa otro estilo o personaje distinto |
| **Personaje** | Dentro de un estilo, cada personaje (arquetipo) tiene su retrato y animaciones |

Un estilo **no** cambia el código, la disposición ni los textos de la interfaz. Solo aporta imágenes, nombres de personajes y, en la versión completa, un color de acento.

### 3.2 Paquete de estilo

```text
mi-estilo/
  style.json            Manifiesto (obligatorio)
  LICENCIA.txt          Licencia o permiso de uso (obligatorio para compartir)
  previews/cover.png    Portada (opcional)
  characters/
    zorro/
      portrait.png      Retrato
      icon.png          Icono pequeño para la Dex
      working.png       Hoja de animación: trabajando
      training.png      entrenando
      resting.png       descansando
      free.png          tiempo libre (variantes en free-1.png, free-2.png…)
      waiting.png       esperando
      error.png         error
```

> **Formato congelado el 2026-11-02 (tarea E0):** la especificación definitiva está en [`estilos-formato-v1.md`](estilos-formato-v1.md) y el esquema en [`style.schema.json`](style.schema.json). Si algo de esta sección difiere, manda esa especificación.

Manifiesto `style.json` (resumen):

| Campo | Obligatorio | Contenido |
|---|---|---|
| `format` | Sí | Versión del formato: `1` |
| `id` | Sí | `mi-estilo` (minúsculas, números y guiones) |
| `name`, `author`, `description` | Sí | Textos cortos |
| `license` | Sí | Identificador SPDX o `custom` con `LICENCIA.txt` |
| `characters[]` | Sí, ≥ 1 | `id`, `name`, `alt` (descripción para lectores de pantalla), `archetype` al que sustituye (opcional), `frame` (ancho y alto de cuadro), `states{}` |
| `states.<estado>` | No | `file`, `frames` (nº de cuadros), `fps` (1–24), `loop` (sí/no) |
| `free_time[]` | No | Actividades de tiempo libre que ofrece (ligadas a `free-N.png`) |
| `accent` | No | Color de acento (hexadecimal), solo versión completa |

**Reglas de imagen:**

- Solo **imágenes de píxeles**: PNG, WebP o GIF. No se aceptan SVG ni vídeo. Las **animaciones** (GIF, APNG, WebP animado) se admiten en estados y tiempo libre; retrato, icono y portada son siempre fijos (decisión del 2026-11-02, ver `estilos-formato-v1.md` 3.1). Una tira de cuadros fija también sigue valiendo.
- Cada hoja es **una tira horizontal** de cuadros del mismo tamaño (`frame` × `frames`); tamaño de cuadro de 64 a 512 px; máximo 2 MB por archivo y 12 MB por paquete; fondo transparente recomendado.
- **Mínimo para ser válido:** retrato e icono de cada personaje. Todo estado ausente usa, en este orden: `resting` del mismo personaje, el retrato fijo y, por último, el arquetipo Clásico. Nunca se muestra un hueco vacío.
- Con "reducir movimiento" se muestra el primer cuadro fijo (como en F3).

### 3.3 Hecho con el cliente que quieras

Para que cualquiera pueda crear estilos sin depender de Claude ni de una clave concreta:

| Vía | Qué hace la persona | Qué hace Agent Dex |
|---|---|---|
| **A mano o con un programa de dibujo** | Exporta las hojas con la plantilla | Valida y muestra vista previa |
| **Cualquier generador de imágenes** (de cualquier cliente o proveedor) | Copia el **prompt kit** a su herramienta, genera, descarga | Importa las imágenes, las recorta en cuadros y las valida |
| **Generación incluida** (pestaña Apariencia) | Usa su propia clave | Compone el prompt, muestra coste, pide confirmación (ya definido) |
| **Otra persona** | Importa un `.zip` o una carpeta | Valida y muestra vista previa antes de instalar |

**Kit de diseño** (un zip descargable desde la pantalla Estilos y también en `docs/`):

1. Plantilla de hoja de cuadros con guías y tamaños.
2. Guía de 1 página: estados, qué debe verse en cada uno, ejemplos de cuadro.
3. **Prompt kit** neutral, en texto: instrucciones para pedir personaje base, hoja por estado y variaciones. No nombra ningún cliente ni marca.
4. Un estilo de ejemplo completo y mínimo.
5. Validador de línea de comandos: `agent-dex style check <carpeta>`, con los mismos mensajes que la interfaz.

El prompt kit sale de `prompts-imagen.md`, que ya contiene estilo base, retrato, hoja por estado y variaciones; se separa una versión sin referencias a ningún proveedor.

### 3.4 Instalar, elegir y compartir

- **Dónde viven:** `~/.agent-dex/styles/<id>/`. La elección vive en `appearance.json` del agente (`style`, `character`) y en los ajustes de la colección (`default_style`).
- **Importar:** desde carpeta, `.zip` o repositorio de GitHub (con **commit fijado**, igual que el Glosario). Pasos: validar → vista previa de todos los personajes y animaciones → mostrar autor y licencia → **confirmar** → copiar. Nunca sobrescribe un estilo existente: pide otro `id` o crea una versión nueva.
- **Quitar un estilo:** los agentes que lo usaban vuelven a Clásico; los archivos de la persona no se borran sin confirmar.
- **Compartir:** se exporta como `.zip` con el mismo formato; escaneo previo de rutas personales y metadatos de las imágenes (se eliminan EXIF y comentarios).
- **Estilos incluidos:** Clásico (arquetipos) más un estilo de ejemplo mínimo. Todo el arte incluido debe ser original; **el arte del prototipo anterior sigue pendiente de confirmar su permiso de redistribución** antes de cualquier push público.

### 3.5 Seguridad, derechos y accesibilidad

| Tema | Regla |
|---|---|
| Contenido de terceros | Un paquete es **dato**: solo imágenes de píxeles y JSON; nada se ejecuta. Nombres y textos se muestran escapados |
| Validación | Tipos reales de imagen (no por extensión), tamaños máximos, nombres de archivo seguros (sin rutas `..`), máximo 200 archivos, sin enlaces simbólicos, protección contra zip bombs, verificación por hash del paquete instalado |
| Privacidad | Se eliminan metadatos de imagen al importar y al exportar |
| Derechos y franquicias | La app no puede verificar si un arte copia una franquicia. Al importar y al compartir se muestra el aviso «El autor responde de que tiene derecho a usar este arte» y se pide una casilla; los estilos del repositorio siguen la regla de originalidad de `AGENTS.md` |
| Alcance de un estilo importado | Es local y solo lo ve quien lo instala; el catálogo público, si existe, solo lista estilos revisados |
| Accesibilidad | `alt` obligatorio por personaje; el estado también se indica con texto, no solo con la animación; reducir movimiento respetado |
| Rendimiento | Hojas decodificadas bajo demanda; límite de personajes animados a la vez en la Sala |

### 3.6 Pantalla: Estilos

Nueva vista accesible desde Apariencia y desde ajustes:

```text
 Estilos                                          [Importar]  [Crear un estilo]
 ┌──────────────┐ ┌──────────────┐ ┌──────────────┐
 │ Clásico      │ │ Mi estilo    │ │ + Nuevo      │
 │ (incluido)   │ │ por ti · MIT │ │              │
 │ ▶ vista      │ │ ▶ vista      │ │              │
 └──────────────┘ └──────────────┘ └──────────────┘
 Estilo de la colección: (•) Clásico  ( ) Mi estilo      [Aplicar]
```

«Crear un estilo» abre un asistente de cuatro pasos: 1) nombre y licencia, 2) descargar el kit, 3) importar tus imágenes y asignar estados, 4) vista previa y guardar. Cada paso explica qué falta y no deja avanzar con un paquete inválido.

En la ficha del agente, Apariencia añade el selector **Estilo** y **Personaje** (si el estilo tiene varios), con vista previa de las seis animaciones.

## 4. Cambios en otras piezas

### 4.1 Datos

`appearance.json` pasa de `archetype, accessory, palette, images, speed` a:

```text
{ style, character, archetype, accessory, palette, images, speed,
  personality: { free_time } }
```

Los campos anteriores se conservan; `images` solo se usa para imágenes propias subidas. El texto de personalidad **no** va aquí: vive en el bloque gestionado del archivo (2.3).

### 4.2 API (propuesta; se detalla en `stack-tecnico.md` al aprobar)

| Método y ruta | Para qué |
|---|---|
| `GET /api/styles` | Lista de estilos instalados con vista previa |
| `POST /api/styles/validate` | Valida un paquete (carpeta o zip subido) sin instalarlo; devuelve errores legibles |
| `POST /api/styles/import` | Instala tras confirmación (`confirmed: true`, `accepted_rights: true`) |
| `DELETE /api/styles/{id}` | Quita un estilo; los agentes vuelven a Clásico |
| `GET /api/styles/{id}/assets/{ruta}` | Sirve una imagen del estilo (solo rutas del manifiesto) |
| `PUT /api/settings/default-style` | Estilo de la colección |
| `GET/PUT /api/studio/agents/{id}/appearance` | Ya definido; añade `style` y `character` |
| `GET/PUT/DELETE /api/studio/agents/{id}/personality` | Lee, guarda y quita la personalidad (origen `studio`); guardar crea versión |
| `POST /api/studio/agents/{id}/personality/preview` | Vista previa por plantilla; no llama a modelos |

CSP: las imágenes de estilos se sirven desde el mismo origen `127.0.0.1`; no se permite cargar imágenes ni fuentes de otros dominios.

### 4.3 Exportación a otros clientes

- La personalidad es texto Markdown y viaja en el bloque gestionado; en el informe de pérdidas aparece como «se conserva como texto».
- Los estilos no se exportan a otros clientes: son parte de la app; el paquete `.agentdex` puede incluirlos.

### 4.4 Documentos que se actualizan

`estudio-diseno.md` (pestaña Personalidad y tabla 3.2), `proyecto.md` (F3, F13 y nueva F16), `roadmap.md` (decisiones, fases, preguntas), `compatibility.md` y `security.md` (paquetes de estilo y personalidad importada). El plan maestro recibe las tareas de la sección 6.

## 5. MVP frente a versión completa

| Capacidad | MVP | Completa |
|---|---|---|
| Personalidad: elegir entre partidas, voz libre, quitar | Sí | + rasgos con vista previa y detalles |
| Bloque gestionado, diff, versión y frase fija | Sí | Sí |
| Tiempo libre según personalidad en la Sala | Sí (Clásico) | + actividades definidas por cada estilo |
| Formato de paquete de estilo v1 y validador | Sí | Sí |
| Importar desde carpeta o zip, vista previa y confirmación | Sí | + GitHub con commit fijado |
| Estilo por colección y por agente | Colección | + por agente y por personaje |
| Kit de diseño y prompt kit | Documento y plantilla | + validador en línea de comandos y asistente «Crear un estilo» |
| Importar hojas de cualquier generador y recortarlas | No | Sí |
| Compartir como zip | No | Sí |
| Catálogo público de estilos revisados | No | Más adelante |

## 6. Plan resumido y estimación

| Tarea | Resultado | Días aprox. |
|---|---|---|
| E0 | **Hecha (2026-11-02).** `style.json` v1 y reglas de imagen congelados; prueba de concepto con 25 casos | 1 |
| E1 | **Hecha (2026-11-02).** Validador y almacén de estilos (`api/src/agent_dex/styles.py`) con 113 pruebas (zip bomb, rutas `..`, SVG, tipos falsos, archivos reales); sin dependencias nuevas | 3 |
| E2 | Mostrar un estilo en Dex, ficha y Sala, con respaldo a Clásico y reducir movimiento | 3 |
| E3 | Pantalla Estilos: lista, vista previa, importar con confirmación, quitar | 3 |
| E4 | Motor: bloque `personality`, origen `studio`, frase fija, rechazo de otros orígenes | 2 |
| E5 | Pestaña Personalidad: elegir, voz, vista previa, diff, probar | 3 |
| E6 | Tiempo libre por personalidad en la Sala | 1 |
| E7 | Kit de diseño y prompt kit neutral | 2 |
| E8 | Asistente «Crear un estilo», importar hojas externas y recortarlas | 4 |
| E9 | Compartir como zip y escaneo de metadatos | 2 |
| E10 | Accesibilidad y pruebas de punta a punta | 2 |

Total: MVP (E0–E7) ≈ 18 días; completo ≈ 26 días de trabajo con ayuda de IA. Va **después** del motor de edición del Estudio, porque la personalidad escribe a través de él.

## 7. Riesgos

| Riesgo | Respuesta |
|---|---|
| Un paquete malicioso intenta ejecutar código o llenar el disco | Solo imágenes de píxeles y JSON, límites de tamaño y de archivos, validación por tipo real, nada se ejecuta |
| Arte que copia una franquicia | Aviso y casilla de derechos; estilos incluidos solo originales; catálogo público solo con revisión |
| La personalidad se usa para saltarse reglas | Frase fija, bloque después de las reglas, solo estilo, permisos solo en el frontmatter, rechazo de frases de ampliar poder |
| La personalidad empeora al agente en una tarea | Se puede probar antes de guardar, se quita con un clic y el Gimnasio mide sin ella por defecto |
| Hojas de animación incoherentes entre sí | Respaldo por estado, vista previa antes de instalar, ejemplo y kit con guía |
| Mucha oferta de estilos sin revisar | Solo local en el MVP; el catálogo público es otra fase |
| Prometer más de lo hecho | «En diseño» en README y UI hasta que exista |

## 8. Decisiones del propietario (2026-11-02)

Respuesta: «sí a todo». Quedan resueltas así; las dos últimas se interpretaron como un sí a la opción más amplia y se pueden corregir:

1. ¿La personalidad va **dentro del archivo del agente** como bloque gestionado (propuesta) o solo se aplica cuando el agente corre dentro de Agent Dex?
2. ¿El Gimnasio mide **sin personalidad** por defecto (propuesta)?
3. ¿Aceptas que los estilos admitan solo **imágenes de píxeles** (sin SVG ni vídeo) en la versión 1? *(Ampliado el 2026-11-02: además se admiten GIF y animaciones en estados.)*
4. ¿Los estilos de otras personas se instalan **solo con tu confirmación y vista previa**, sin catálogo público en el MVP?
5. ¿Un estilo puede cambiar también el **color de acento** de la interfaz o solo el arte de los personajes?
6. ¿Una personalidad puede **compartirse entre agentes** (biblioteca de personalidades) o es propia de cada agente?

**Resultado:** 1) bloque dentro del archivo; 2) el Gimnasio mide sin personalidad; 3) solo imágenes de píxeles en la v1; 4) instalación solo con vista previa y confirmación, sin catálogo público en el MVP; 5) un estilo puede aportar color de acento (versión completa); 6) hay biblioteca de personalidades reutilizables (copiar a cada agente; el texto se guarda en cada archivo, así que cambiar la biblioteca no modifica agentes ya guardados).

## 9. Revisión contra `AGENTS.md`

| Regla | Cumplimiento |
|---|---|
| Sin franquicias | Estilos incluidos originales; aviso de derechos al importar y compartir |
| Claves en almacén seguro, nunca en repo, logs ni paquetes | Los paquetes no contienen claves; la generación sigue siendo opcional con clave propia |
| Pruebas sin claves ni modelos | Validador y motor se prueban con paquetes y archivos de ejemplo; la vista previa de personalidad es por plantilla |
| Coste o vista previa y confirmación | Importar pide vista previa y confirmación; generar pide coste |
| Contenido externo es dato | Paquetes e importaciones: solo datos, nunca ejecutados |
| Commit fijado para toda entrada del catálogo | Importar desde GitHub fija el commit |
| Formatos de clientes verificados | La personalidad es texto Markdown; no se inventan campos del frontmatter |
| UI en español, código en inglés, docs en español | Sí |
| Arte del prototipo: confirmar permiso | Sigue pendiente; no se incluye en estilos hasta confirmarlo |
