# Formato de paquete de estilo, versión 1 (congelado)

> Resultado de la tarea E0 (2026-11-02). **Ampliado el mismo día a petición del propietario: las animaciones GIF, APNG y WebP animado se admiten como estados** (sección 3.1). El resto de este documento sigue en pie. Congela lo descrito en `personalidad-y-estilos-diseno.md` 3.2. El contrato legible por máquina es [`style.schema.json`](style.schema.json). La prueba de concepto que respalda los límites está en `spikes/e0-style-format/probe.py` (25 casos, solo biblioteca estándar). Cualquier cambio incompatible exige `format: 2`.

## 1. Qué es

Una carpeta (o un `.zip` con esa carpeta) con un manifiesto `style.json`, imágenes de píxeles y una licencia. Es **dato puro**: nada se ejecuta nunca.

```text
mi-estilo/
  style.json
  LICENCIA.txt              obligatorio para compartir
  cover.png                 opcional
  characters/zorro/
    portrait.png            retrato fijo (obligatorio)
    icon.png                icono (obligatorio)
    working.png  training.png  resting.png  free.png  waiting.png  error.png   (opcionales)
```

## 2. Manifiesto `style.json`

Esquema completo en `style.schema.json`; las propiedades desconocidas **se rechazan** (así un error tipográfico no pasa desapercibido).

| Campo | Obligatorio | Regla |
|---|---|---|
| `format` | Sí | Exactamente `1` |
| `id` | Sí | `^[a-z0-9][a-z0-9-]{0,39}$`; es el nombre de la carpeta instalada |
| `name`, `author` | Sí | 1–60 y 1–80 caracteres |
| `description` | Sí | Hasta 300 |
| `license` | Sí | Hasta 60; identificador SPDX o `custom` (con `LICENCIA.txt`) |
| `accent` | No | `#rrggbb`; solo versión completa |
| `cover` | No | Ruta a PNG o WebP |
| `free_time[]` | No | Hasta 12 actividades `{id, label, file, frames, fps, frame{w,h}}`; llevan su propio tamaño de cuadro porque no pertenecen a un personaje (corregido en E1) |
| `characters[]` | Sí | De 1 a 40 |

Personaje: `id`, `name`, `alt` (descripción para lectores de pantalla, obligatoria), `archetype` (opcional: a qué arquetipo Clásico sustituye), `frame {w,h}`, `portrait`, `icon` y `states`. Cada estado (`working`, `training`, `resting`, `free`, `waiting`, `error`) lleva `file` y, según el tipo de archivo, `frames` (obligatorio en una tira fija, 1–24; opcional en una animación, donde debe coincidir con la real), `fps` (1–24, por defecto 8; solo para tiras) y `loop` (por defecto sí).

**Rutas:** relativas, en minúsculas, con `[a-z0-9._-]`, separadas por `/`, hasta 120 caracteres, sin `..` ni unidades, y terminadas en `.png` o `.webp`; los archivos de **estados y tiempo libre** también pueden terminar en `.gif`.

## 3. Imágenes

| Regla | Valor | Por qué |
|---|---|---|
| Tipos | PNG, WebP y GIF (solo píxeles) | Decidido: sin SVG ni vídeo |
| **Animados** | **Admitidos solo en estados y tiempo libre**: GIF, APNG y WebP animado (ver 3.1) | Decisión del propietario (2026-11-02) |
| **Fijos siempre** | Retrato, icono y portada: PNG o WebP **no animados**; un GIF o archivo animado ahí se rechaza | Son lo que se ve con «reducir movimiento» |
| Rechazados | SVG y cualquier otro tipo | SVG puede llevar scripts |
| Tipo real | Se lee de los bytes, nunca de la extensión | Un `.png` que es texto o SVG se rechaza |
| Tamaño de cuadro | 64–512 px por lado | |
| Cuadros por tira fija | 1–24 | |
| Hoja | Tira horizontal **exacta**: ancho = `frame.w × frames`, alto = `frame.h` | Sin recortes ambiguos |
| Tope de píxeles | Ancho ≤ 12 288 y alto ≤ 512, comprobado en la cabecera **antes** de decodificar | Evita bombas de píxeles |
| Peso | ≤ 2 MB por archivo | |
| PNG | Suma de verificación de cada bloque, ≤ 2 000 bloques | Detecta archivos dañados o fabricados |

Los retratos e iconos siguen las mismas reglas (cuadro del tamaño de `frame`; una sola imagen, `frames` = 1).

**Respaldo por estado** (nunca se muestra un hueco): estado ausente → `resting` del mismo personaje → retrato fijo → arquetipo Clásico. `free_time[]` solo aporta variantes de tiempo libre; sin él, se usa `states.free` y, si tampoco existe, `resting`.

**Reducir movimiento:** en una tira fija se muestra su primer cuadro; en una animación (GIF, APNG, WebP animado) se muestra el **retrato fijo** del personaje, porque un archivo animado no se puede pausar de forma fiable.

### 3.1 Animaciones (GIF, APNG, WebP animado)

Un estado o una actividad de tiempo libre puede apuntar a **una tira fija** (como hasta ahora) o a **un archivo animado**. Se distinguen por el contenido del archivo, no por la extensión.

| Regla | Valor |
|---|---|
| Dónde | Solo `states.*` y `free_time[]` |
| Tamaño del lienzo | Igual al cuadro del personaje (`frame`; en `free_time`, su propio `frame`), de 64 a 512 px |
| Cuadros | 1 a 60; si el manifiesto indica `frames`, debe coincidir con el archivo |
| Duración total | Hasta 10 s (un retardo de 0 o 1 centésima cuenta como 100 ms, igual que los navegadores) |
| Peso en píxeles | ancho × alto × cuadros ≤ 8 000 000 |
| Peso en disco | ≤ 2 MB por archivo |
| Tiempos | Los marca el propio archivo; `fps` no se usa |
| Bucle | `loop` del manifiesto manda; el bucle del GIF (`NETSCAPE2.0`) se conserva |

**Al instalar** se eliminan los comentarios y las extensiones desconocidas del GIF, y los metadatos de PNG y WebP animados. **Límites honestos:** el validador recorre la estructura del archivo (bloques, cuadros, tamaños y duraciones, con topes), pero **no decodifica los píxeles de un GIF ni los cuadros posteriores de un APNG**; eso lo hace el navegador, que ya aplica sus protecciones. El tope de píxeles totales acota la memoria que puede pedir una animación.

## 4. Paquete `.zip`

| Regla | Valor |
|---|---|
| Archivos | ≤ 200 |
| Peso total | ≤ 12 MB (declarado **y** real: se lee con tope duro, sin fiarse de las cabeceras) |
| Tipos permitidos | `.png`, `.webp`, `.gif`, `.json`, `.txt`, `.md` |
| Nombres | Cada segmento `^[A-Za-z0-9][A-Za-z0-9._-]*$` (sin espacios ni caracteres raros; se permiten mayúsculas para `LICENCIA.txt` y `README.md`). Dos nombres que solo difieren en mayúsculas se rechazan. Las imágenes que cita el manifiesto sí deben estar en minúsculas |
| Raíz | Un ZIP puede traer todo dentro de una única carpeta; se ignora ese nivel |
| JSON | Solo `style.json`; cualquier otro `.json` se rechaza |
| Cifrado | Archivos cifrados rechazados |
| Rutas | Sin `..`, sin ruta absoluta, sin unidad (`C:`), sin enlaces simbólicos |
| Compresión | Razón máxima 100:1 por archivo (a partir de 64 KB) |
| Al instalar | Se eliminan metadatos de imagen; se calcula un hash del paquete; nunca se sobrescribe un estilo existente |

## 5. Lo que demostró la prueba de concepto

- Con **solo la biblioteca estándar** de Python (sin Pillow ni dependencias nuevas) se puede identificar el tipo real, leer el tamaño de PNG y WebP desde la cabecera y aplicar todas las reglas anteriores. Los 25 casos se comportan como se esperaba: 3 casos válidos (2 imágenes y 1 ZIP) más 22 rechazos con un código estable (animados, SVG con script, GIF, texto disfrazado de imagen, PNG dañado, bomba de píxeles de 60 000 × 60 000, ZIP con `../`, ruta absoluta, unidad, enlace simbólico, script `.py`, 201 archivos, bomba de compresión, ZIP de 13 MB y archivo que no es ZIP, entre otros).
- Los códigos de rechazo (`unsafe_path`, `sheet_not_exact_strip`, `animated_not_allowed`…) pasan a ser los códigos estables del validador de E1; los mensajes en español se añaden allí.

**Límites de la prueba (honestidad de estado):**

1. ~~Las imágenes de prueba están fabricadas a mano.~~ **Resuelto en E1:** los tests leen además un PNG real (el icono del plugin, 1024 × 1024) y un WebP real con compresión con pérdida y transparencia (el de la suite de pruebas de Python; ese test se omite si el archivo no está en la máquina).
2. El validador solo lee **cabeceras**: no comprueba que los píxeles se decodifiquen bien. La decodificación real ocurre en el navegador, que ya aplica sus propias protecciones; el tope de 12 288 × 512 acota la memoria (≈ 25 MB por hoja).
3. ~~WebP con pérdida sin probar.~~ **Resuelto en E1** con el archivo real citado arriba y con casos sintéticos de `VP8 `.
4. ~~Eliminación de metadatos sin probar.~~ **Resuelto en E1** (PNG `tEXt`, `zTXt`, `eXIf`; WebP `EXIF` y `XMP `).

## 6. Decisiones que dejó E0 y cómo las resolvió E1 (2026-11-02)

| Tema | Propuesta |
|---|---|
| Quitar metadatos | **Hecho.** PNG: se conservan solo `IHDR`, `PLTE`, `tRNS`, `IDAT` e `IEND`. WebP: se descartan `EXIF`, `XMP `, ICC y bloques desconocidos, y se limpian sus indicadores en `VP8X` |
| Dependencias | **Ninguna nueva.** No hizo falta decodificar píxeles: bastan las cabeceras y una descompresión acotada del PNG |
| Códigos de error | **Hecho.** Códigos estables con mensaje en español en `api/src/agent_dex/styles.py` (tabla `MESSAGES`) |
| Estilo Clásico | Pendiente para E2: se describirá con este mismo formato |

## 7. Compatibilidad hacia adelante

`format` es obligatorio y solo se acepta `1`. Un paquete con un formato mayor se rechaza con un mensaje que explica que necesita una versión más nueva de Agent Dex. Los campos nuevos se añadirán solo con un `format` nuevo.
