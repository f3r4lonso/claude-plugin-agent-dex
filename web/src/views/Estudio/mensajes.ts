// Every user-facing Spanish string of the Estudio lives here (docs/estudio-diseno.md, section 7).
import { ApiError } from "../../api";
import { StudioError, type Risk } from "./studioTypes";

export const MSG = {
  loading: "Leyendo el agente…",
  emptyNoAgents: "Aún no tienes agentes. Captura uno desde el Glosario.",
  emptyNoSkills: "Este agente no usa skills todavía.",
  emptyNoSkillsAction: "Elegir skills instaladas",
  noChanges: "Todo guardado",
  saveDisabledNoChanges: "No hay cambios que guardar.",
  saveDisabledInvalid: "Corrige los errores para poder guardar.",
  leaveWarning: "Tienes cambios sin guardar. Si sales ahora, se perderán.",
  validationSummaryTitle: "Hay cosas que corregir antes de guardar",
  readOnlyPlugin: "Este agente viene de un plugin y no se puede cambiar.",
  readOnlyPluginAction: "Duplicar para editar",
  readOnlyDisk: "Este archivo es de solo lectura en tu ordenador, así que no se puede cambiar desde aquí.",
  conflictTitle: "Este archivo cambió fuera de la app",
  conflictLoadNew: "Cargar el nuevo",
  conflictLoadNewHelp: "Tus cambios quedan en pantalla como borrador, para que puedas copiarlos.",
  conflictViewDiff: "Ver diferencias",
  conflictOverwrite: "Guardar los míos encima",
  conflictOverwriteHelp: "El archivo actual se guarda antes como una versión más y se te vuelve a pedir confirmación.",
  fileLocked: "No se pudo guardar porque otro programa tiene el archivo abierto. Tus cambios siguen aquí.",
  fileLockedAction: "Reintentar",
  backupFailed: "No se guardó nada porque no se pudo hacer la copia de seguridad.",
  undo: "Deshacer",
  testing: "Probando en el chat de prueba…",
  testFinishedPrefix: "Prueba terminada",
  confirmTitle: "Este cambio da más poder al agente",
  confirmCheckbox: "Entiendo",
  confirmTypedNamePrompt: "Para este cambio escribe el nombre exacto del agente.",
  confirmCancel: "Cancelar",
  confirmSave: "Guardar",
  confirmedCount: "Confirmados",
  typedNameRequired: "Para este cambio escribe el nombre exacto del agente.",
  genericError: "Ocurrió un error inesperado.",
  network: "No se pudo conectar con el servidor local.",
  statusClean: "Sin cambios",
  statusSaving: "Guardando…",
  statusReadOnly: "Solo lectura",
  statusConflict: "El archivo cambió fuera de la app",
  statusLocked: "Archivo en uso por otro programa",
  statusExternal: "El archivo cambió fuera de la app",
  saveDisabledReadOnly: "Este agente es de solo lectura.",
  saveDisabledSaving: "Guardando…",
  saveDisabledLocked: "El archivo está en uso por otro programa. Reintenta cuando se libere.",
  saveDisabledConflict: "Resuelve primero el cambio del archivo.",
  saveDisabledMissingName: "Falta el nombre del agente.",
  saveDisabledMissingDescription: "Falta la descripción del agente.",
  saveDisabledNotReady: "El agente aún no está listo para guardarse.",
  // Screen skeleton (U3)
  editInStudio: "Editar en el Estudio",
  studioTitle: "Estudio",
  backToCard: "← Volver a la ficha",
  tabsLabel: "Secciones del agente",
  resultingFile: "El archivo resultante",
  resultingFileLabel: "Contenido del archivo del agente (solo lectura)",
  resultingFileEmpty: "Todavía no hay contenido que mostrar.",
  changedLine: "línea cambiada",
  actionsLabel: "Acciones del editor",
  actionViewChanges: "Ver cambios",
  actionDiscard: "Descartar",
  actionSave: "Guardar",
  retry: "Reintentar",
  scopeUser: "usuario",
  scopeProject: "proyecto",
  scopePlugin: "plugin",
  statusRegion: "Estado del editor",
  noChangesToDiscard: "No hay cambios que descartar.",
  noChangesToReview: "Sin cambios que revisar.",
  saveUnavailable: "Guardar no está disponible todavía en esta pantalla.",
  fileApproximate: "Vista aproximada: el archivo exacto aparece al validar",
  // Identidad tab (U4)
  identityReadOnly: "Este agente es de solo lectura: los campos se muestran pero no se pueden cambiar.",
  identityCatalogError: "No se pudo cargar la lista de modelos y colores. Puedes escribirlos a mano.",
  identitySummaryLabel: "Resumen de la validación",
  nameLabel: "Nombre",
  nameHelp:
    "Se recomienda usar solo minúsculas, números y guiones (por ejemplo, revisor-de-codigo). El nombre es lo que identifica al agente: si lo cambias, cambia cómo se le llama.",
  nameRequired: "Escribe un nombre para el agente.",
  nameInvalid: "El nombre no puede empezar por «-», ni contener «:» ni espacios, y admite hasta 256 caracteres.",
  nameRecommended: "Se recomienda usar solo minúsculas, números y guiones.",
  descriptionLabel: "Cuándo usarlo",
  descriptionHelp: "Úsalo cuando… Explica en una o dos frases en qué situación Claude debe llamar a este agente.",
  descriptionRequired: "Explica cuándo usar este agente.",
  descriptionLong: "La descripción es muy larga (más de 1.024 caracteres); puede quedar recortada.",
  modelLabel: "Modelo",
  modelHelp: "El modelo que usará el agente. «Heredar» usa el de la conversación.",
  modelInherit: "Heredar de la conversación",
  modelCurrent: "(valor actual)",
  modelOther: "Otro (id completo)",
  modelOtherLabel: "Id completo del modelo",
  modelOtherHelp: "Por ejemplo, un id que empiece por «claude-».",
  modelNoModelHint: "Sin modelo: heredará el de la conversación.",
  modelUnknown: "Ese modelo no está en la lista; se guardará igual.",
  colorLabel: "Color",
  colorHelp: "El color con el que se distingue al agente en Claude Code.",
  colorNone: "Sin color",
  colorCurrent: "(valor actual)",
  colorUnknown: "Ese color no está en la lista; se guardará igual.",
  // Herramientas y permisos tab (U5)
  toolsReadOnly: "Este agente es de solo lectura: las herramientas se muestran pero no se pueden cambiar.",
  toolsCatalogError: "No se pudo cargar la lista de herramientas conocidas. Puedes añadirlas a mano.",
  toolsModeLegend: "¿Qué herramientas puede usar?",
  toolsModeList: "Solo las que marque",
  toolsModeAll: "Todas, incluidas las que se añadan en el futuro",
  toolsAllHint: 'Con "Todas" no hace falta elegir',
  toolsListLegend: "Herramientas permitidas",
  toolsEmptyList: 'Marca al menos una herramienta o elige "Todas".',
  toolsEmptyInline: "No se guardará nada hasta que lo hagas.",
  saveDisabledToolsEmpty: 'Marca al menos una herramienta o elige "Todas".',
  toolsNotesLabel: "Cambios que dan más poder al agente",
  toolsRaisesPower: "Amplía el poder del agente",
  toolsOutsideCatalog: "Fuera del catálogo",
  toolsRemove: "Quitar",
  toolsAddLabel: "Añadir otra herramienta",
  toolsAddHelp: "Escribe el nombre de una herramienta o una entrada que empiece por mcp__.",
  toolsAddButton: "Añadir",
  toolsAddEmpty: "Escribe el nombre de la herramienta.",
  toolsAddInvalid: "El nombre no puede tener comas ni saltos de línea.",
  toolsAddTooLong: "El nombre es demasiado largo (100 caracteres como máximo).",
  toolsExtraTitle: "Otras opciones del archivo",
  toolsExtraText: "El Estudio las conserva sin cambios.",
  riskCommands: "Podrá ejecutar comandos en tu ordenador.",
  riskFiles: "Podrá crear y modificar archivos.",
  riskNetwork: "Podrá salir a internet / usar un servicio externo.",
  riskInheritAll: "Podrá usar todas las herramientas, incluidas las que añadas en el futuro.",
  // Instrucciones tab (U6)
  instrReadOnly: "Este agente es de solo lectura: las instrucciones se muestran pero no se pueden cambiar.",
  instrIntro: "Las instrucciones son el texto que el agente lee antes de empezar. Cada tarjeta edita una parte.",
  instrBlockInFence: "El archivo tiene una marca del bloque gestionado dentro de un bloque de código. Se edita como texto libre para no perder nada.",
  instrBlockDuplicated: "El bloque gestionado aparece más de una vez. Se edita como texto libre para no perder nada.",
  instrBlockNoEnd: "Al bloque gestionado le falta la marca de final. Se edita como texto libre para no perder nada.",
  instrBlockNoStart: "Al bloque gestionado le falta la marca de inicio. Se edita como texto libre para no perder nada.",
  instrBlockReversed: "El bloque gestionado tiene la marca de final antes que la de inicio. Se edita como texto libre para no perder nada.",
  instrBlockNotLast: "El bloque gestionado no está al final del archivo. Se edita como texto libre para no perder nada.",
  instrOpenFence: "El texto termina dentro de un bloque de código sin cerrar. Se edita como texto libre para no perder nada.",
  instrBlockNote: "Este archivo tiene un bloque gestionado al final. El Estudio lo conserva sin cambios.",
  instrFreeBlockWarning: "El texto incluye un bloque gestionado. No lo edites a mano: si lo rompes, el archivo se queda en texto libre.",
  instrFreeTitle: "Texto libre",
  instrFreeLabel: "Instrucciones completas del agente",
  instrFreeHelp: "Aquí editas todo el texto, incluidos los títulos y las secciones que las tarjetas no muestran.",
  instrToFree: "Editar como texto libre",
  instrToCards: "Volver a las tarjetas",
  instrToCardsBlocked: "No se puede volver a las tarjetas todavía",
  instrCounterLabel: "Tamaño de las instrucciones",
  instrSoftWarning: "Instrucciones muy largas gastan contexto.",
  instrTooLarge: "El archivo supera los 256 KB; recórtalo antes de guardar.",
  instrChanged: "cambiada",
  instrExample: "Ver un ejemplo",
  instrOthersTitle: "Otras secciones del archivo",
  instrOthersText: "El Estudio las conserva sin cambios.",
  instrOthersHint: "El modo de texto libre edita todo el archivo, también estas secciones.",
  instrOthersEmpty: "No hay otras secciones.",
  instrEmptyCard: "Esta parte aún no existe. Si escribes aquí, se añade al final.",
  instrRolQuestion: "¿Quién eres y para qué existes?",
  instrRolExample: "Eres un revisor de código. Ayudas a un equipo pequeño a encontrar errores antes de publicar.",
  instrReglasQuestion: "¿Qué debes hacer siempre y qué nunca?",
  instrReglasExample: "- Explica cada problema con un ejemplo.\n- Nunca cambies archivos sin pedir permiso.",
  instrFormatoQuestion: "¿Cómo entregas el resultado?",
  instrFormatoExample: "Responde con una lista corta: primero lo más grave, y al final un resumen de una frase.",
  instrLimitesQuestion: "¿Cuándo debes parar o preguntar?",
  instrLimitesExample: "Si falta información o el cambio afecta a muchos archivos, para y pregunta antes de seguir.",
  instrFuncionesQuestion: "¿Qué tareas sabes hacer?",
  instrFuncionesExample: "- Revisar cambios y señalar errores.\n- Proponer mejoras de nombres y estructura.",
  // Ver cambios and risk confirmation (U7)
  diffTitle: "Cambios sin guardar",
  diffIntro: "Así quedaría el archivo frente a lo que hay guardado. Esta ventana no cambia nada.",
  diffLoading: "Calculando los cambios…",
  diffClose: "Cerrar",
  diffSummaryTitle: "Resumen",
  diffLinesTitle: "Línea por línea",
  diffLinesLabel: "Cambios línea por línea (solo lectura)",
  diffEmpty: "Sin cambios",
  diffAdded: "añadido",
  diffRemoved: "quitado",
  diffRisksTitle: "Este cambio da más poder al agente",
  riskListLabel: "Lo que cambia en el poder del agente",
  riskDescription: "Antes de guardar, confirma que entiendes lo que podrá hacer el agente.",
  riskAck: "Entiendo y quiero continuar",
  riskNameLabel: "Escribe el nombre exacto del agente para continuar",
  riskNameHelp: "Distingue mayúsculas y minúsculas. Nombre del agente:",
  riskConfirmSave: "Guardar con estos cambios",
  riskNeedAck: "Marca la casilla para poder guardar.",
  riskNone: "No hay cambios de riesgo que confirmar.",
  riskNeedName: "Escribe el nombre exacto del agente para poder guardar.",
  // Save flow (U8)
  conflictBanner: "Este archivo cambió fuera de la app.",
  conflictRegion: "Aviso de cambio en el archivo",
  overwriteTitle: "¿Guardar tus cambios encima?",
  overwriteText: "Esto reemplaza los cambios hechos fuera de la app. La versión actual queda guardada en Versiones.",
  overwriteAck: "Entiendo y quiero continuar",
  overwriteConfirm: "Guardar mis cambios encima",
  overwriteNeedAck: "Marca la casilla para poder guardar.",
  dismissNotice: "Descartar aviso",
  saveAlertLabel: "Aviso sobre el guardado",
  invalidAlertTitle: "No se guardó nada. Corrige esto:",
  undone: "Cambios deshechos.",
  undoNone: "No hay una versión anterior a la que volver.",
  undoConflict: "No se pudo deshacer: el archivo cambió fuera de la app. Carga la versión nueva y vuelve a intentarlo.",
  savedNothing: "No había cambios que guardar.",
  externalLoadNewDirty: "Cargar el nuevo (guardar mis cambios aparte)",
  undoWorking: "Deshaciendo…",
  rescuedTitle: "Tus cambios anteriores",
  rescuedHelp: "Estos borradores se guardaron aquí antes de cargar el archivo nuevo. Cópialos si los necesitas.",
  rescuedCopy: "Copiar",
  rescuedCopied: "Copiado.",
  rescuedCopyFailed: "No se pudo copiar. Selecciona el texto y cópialo a mano.",
  rescuedDiscard: "Quitar estos borradores",
  rescuedToolsLabel: "Herramientas",
  rescuedToolsAll: "Todas",
  rescuedSkillsLabel: "Skills",
  rescuedBodyLabel: "Instrucciones",
  // Versiones tab (U9)
  versionsIntro: "Cada vez que guardas se crea una versión con su copia de seguridad. Aquí puedes compararlas, volver a una anterior o ponerles una marca.",
  versionsListLabel: "Versiones guardadas, de la más reciente a la más antigua",
  versionsLoading: "Cargando las versiones…",
  versionsEmpty: "Aún no hay versiones. Se crean al guardar.",
  versionsCurrent: "Versión actual",
  versionsCompare: "Comparar con la actual",
  versionsRevert: "Revertir a esta versión",
  versionsMark: "Marcar",
  versionsUnknownDate: "fecha desconocida",
  versionsSourceUnknown: "Origen desconocido",
  versionsNoteEmpty: "Sin nota",
  revertBlockedDirty: "Guarda o descarta tus cambios antes de revertir.",
  revertBlockedCurrent: "Esta es la versión actual.",
  revertBlockedSame: "Esta versión es idéntica al archivo actual.",
  revertBlockedUnknown: "Esta versión ya no está en la lista. Actualízala e inténtalo de nuevo.",
  labelFieldLabel: "Marca de la versión",
  labelHelp: "Un nombre corto para reconocerla (hasta 60 caracteres). Las versiones marcadas no se borran solas.",
  labelSave: "Guardar marca",
  labelRemove: "Quitar marca",
  labelCancel: "Cancelar",
  labelSaving: "Guardando…",
  restored: "Versión restaurada.",
  revertConflict: "No se pudo revertir: el archivo cambió fuera de la app. Carga la versión nueva y vuelve a intentarlo.",
  compareIntro: "Así está tu borrador actual frente a esa versión guardada. Esta ventana no cambia nada.",
  relNow: "ahora mismo",
  relYesterday: "ayer",
  // Memoria tab (U10)
  memoriaIntro: "Lecciones guardadas en el bloque gestionado del archivo.",
  memoriaLoading: "Cargando las lecciones…",
  memoriaEmpty: "Este agente no tiene lecciones guardadas.",
  memoriaListLabel: "Lecciones guardadas",
  memoriaRemove: "Quitar",
  memoriaRemoving: "Quitando…",
  memoriaConfirmText: "¿Quitar esta lección? Se crea una versión y puedes recuperarla desde Versiones.",
  memoriaConfirmGroup: "Confirmar que se quita la lección",
  memoriaConfirmYes: "Quitar",
  memoriaCancel: "Cancelar",
  memoriaBlockedDirty: "Guarda o descarta tus cambios antes de quitar lecciones.",
  memoriaBusy: "Espera a que termine la operación en curso.",
  memoriaNotReady: "El agente aún no está listo para cambios.",
  memoriaRemoved: "Lección quitada.",
  memoriaRefreshing: "Actualizando las lecciones…",
  memoriaRetryLater: "Las lecciones se están actualizando; inténtalo de nuevo.",
  memoriaConflict: "No se pudo quitar: el archivo cambió fuera de la app. Carga la versión nueva y vuelve a intentarlo.",
  // Skills tab (K2)
  skillsReadOnly: "Este agente es de solo lectura: las skills se muestran pero no se pueden cambiar.",
  skillsAssignedTitle: "Skills de este agente",
  skillsAssignedLabel: "Skills que usa este agente",
  skillsNotInstalled: "No instalada",
  skillsUnsaved: "Sin guardar",
  skillsRemove: "Quitar",
  skillsSearchTitle: "Skills instaladas",
  skillsSearchLabel: "Buscar entre las skills instaladas",
  skillsSearchHelp: "Escribe parte del nombre o de la descripción. Sin texto se muestran las primeras.",
  skillsResultsLabel: "Skills instaladas encontradas",
  skillsLoading: "Buscando skills…",
  skillsNoResults: "No hay skills instaladas que coincidan.",
  skillsAdd: "Añadir",
  skillsAlreadyUsed: "Ya la usa este agente.",
  skillsConfirmNote: "Al guardar se te pedirá confirmación.",
  skillsPreview: "Vista previa",
  skillsFiles: "Archivos",
  skillsAttScripts: "Incluye programas que se pueden ejecutar.",
  skillsAttHooks: "Incluye hooks.",
  skillsAttTools: "Pre-aprueba herramientas.",
  skillsAttLinks: "Contiene enlaces que no se pueden revisar.",
  skillsAttIncomplete: "No se pudo revisar por completo.",
  skillsAttUnknown: "Requiere revisión.",
  skillsScopeUser: "Usuario",
  skillsScopeProject: "Proyecto",
  skillsScopePlugin: "Plugin",
} as const;

/** Name of a rescued draft in the disclosure (1-based). */
export function rescuedLabel(n: number): string {
  return `Borrador ${n}`;
}

export const COLOR_LABELS: Record<string, string> = {
  red: "rojo",
  blue: "azul",
  green: "verde",
  yellow: "amarillo",
  purple: "morado",
  orange: "naranja",
  pink: "rosa",
  cyan: "cian",
};

export function descriptionCount(count: number): string {
  return `${count.toLocaleString("es-ES")} / 1.024 caracteres`;
}

export const TAB_LABELS = [
  "Identidad",
  "Instrucciones",
  "Herramientas y permisos",
  "Skills",
  "Memoria",
  "Apariencia",
  "Versiones",
] as const;

export function scopeLabel(scope: string): string {
  if (scope === "user") return MSG.scopeUser;
  if (scope === "project") return MSG.scopeProject;
  if (scope === "plugin") return MSG.scopePlugin;
  return scope;
}

export function unsavedChanges(count: number): string {
  if (count <= 0) return MSG.noChanges;
  return count === 1 ? "1 cambio sin guardar" : `${count} cambios sin guardar`;
}

export function validationErrorCount(count: number): string {
  return count === 1 ? "1 error de validación" : `${count} errores de validación`;
}

export function saved(when = "hace un momento"): string {
  return `Guardado. Versión creada: ${when}.`;
}

export function testFinished(costUsd: number): string {
  const cost = costUsd.toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${MSG.testFinishedPrefix}: coste ${cost} $`;
}

const LEVEL_LABELS: Record<string, string> = { normal: "Normal", high: "Alto", extreme: "Extremo" };

export function riskLevelLabel(level: string): string {
  return LEVEL_LABELS[level] ?? "Normal";
}

/** One line for a risk row: the plain-language text with its level. */
export function riskTitle(risk: Risk): string {
  return `${risk.text} (riesgo ${riskLevelLabel(risk.level).toLowerCase()})`;
}

/** Spanish sentence per error code of the API (docs/estudio-diseno.md, 5.4 and the A-task reports). */
export const ERROR_TEXT_BY_CODE: Record<string, string> = {
  read_only: "Este agente es de solo lectura y no se puede cambiar.",
  forbidden_for_source: "Ese cambio no está permitido desde aquí.",
  path_not_allowed: "Esa ubicación no está permitida.",
  not_found: "No se encontró el agente. Puede que lo hayan movido o borrado.",
  conflict: MSG.conflictTitle + ".",
  name_taken: "Ya existe un agente con ese nombre. Elige otro.",
  too_large: "El contenido es demasiado grande para guardarlo.",
  invalid: "Los datos del agente no son válidos. Revisa los campos marcados.",
  locked: MSG.fileLocked,
  confirmation_required: "Este cambio da más poder al agente y necesita tu confirmación.",
  backup_failed: MSG.backupFailed,
  editor_error: "No se pudo completar la operación.",
  internal: "Algo falló en el servidor.",
};

/** Generic text per HTTP status, used when the body is not a studio error. */
export function statusText(status: number): string {
  switch (status) {
    case 400:
      return "La solicitud no es válida.";
    case 401:
      return "La sesión no es válida. Vuelve a abrir la app desde Claude Code.";
    case 403:
      return "No tienes permiso para hacer eso.";
    case 404:
      return ERROR_TEXT_BY_CODE.not_found!;
    case 409:
      return "Hubo un conflicto con el estado actual del archivo.";
    case 413:
      return ERROR_TEXT_BY_CODE.too_large!;
    case 422:
      return ERROR_TEXT_BY_CODE.invalid!;
    case 423:
      return ERROR_TEXT_BY_CODE.locked!;
    case 428:
      return ERROR_TEXT_BY_CODE.confirmation_required!;
    default:
      return status >= 500 ? "Algo falló en el servidor." : MSG.genericError;
  }
}

const TAIL = String.raw`[^\n"'\x60)\]]*`;
const PATH_PATTERNS = [
  new RegExp(String.raw`(?<![:\w])(?:\\\\|//(?!/))` + TAIL, "g"), // UNC
  new RegExp(String.raw`(?<![A-Za-z0-9])[A-Za-z]:[\\/]` + TAIL, "g"), // drive
  new RegExp(String.raw`(?<![\w.:~/\\<>-])/[\w.\-~@+]+/` + TAIL, "g"), // absolute POSIX
];

/** Replaces absolute paths (drive, UNC, POSIX) with "<ruta>". Over-scrubs on purpose. */
export function scrubPaths(text: string): string {
  let out = text;
  for (const rx of PATH_PATTERNS) out = out.replace(rx, "<ruta>");
  return out;
}

/** Maps any thrown value to one Spanish sentence, without jargon and without absolute paths. */
export function describeError(e: unknown): string {
  if (e instanceof StudioError) {
    if (e.status === 428 && (e.needsTypedName || /nombre exacto/i.test(e.message))) return MSG.typedNameRequired;
    if (e.code === "invalid" && e.errors[0]) return scrubPaths(e.errors[0]);
    const known = ERROR_TEXT_BY_CODE[e.code];
    if (known) return known;
    return e.message.trim() ? scrubPaths(e.message) : statusText(e.status);
  }
  if (e instanceof ApiError) {
    const generic = /^Error \d+$/.test(e.message) || !e.message.trim();
    return generic ? statusText(e.status) : scrubPaths(e.message);
  }
  if (e instanceof TypeError) return MSG.network;
  return MSG.genericError;
}

export const GRANT_LABELS: Record<string, string> = {
  none: "Sin permisos especiales",
  files: "Archivos",
  commands: "Comandos",
  network: "Internet",
  external: "Servicio externo",
};

export const didYouMean = (name: string): string => `¿Querías decir '${name}'?`;

/** Live size line of the Instrucciones tab: characters (code points) and UTF-8 bytes. */
export function instrCounter(chars: number, bytes: number): string {
  return `${chars.toLocaleString("es-ES")} caracteres · ${bytes.toLocaleString("es-ES")} bytes`;
}

/** Remainder row of a capped diff. */
export function diffMoreLines(n: number): string {
  return n === 1 ? "y 1 línea más" : `y ${n.toLocaleString("es-ES")} líneas más`;
}

// ---------- Versiones tab (U9) ----------
export const relMinutes = (n: number): string => `hace ${n} min`;
export const relHours = (n: number): string => `hace ${n} h`;
export const relDays = (n: number): string => `hace ${n} días`;
export const relWeeks = (n: number): string => (n === 1 ? "hace 1 semana" : `hace ${n} semanas`);
export const versionMark = (label: string): string => `Marcada: ${label}`;
export const labelCounter = (n: number, max: number): string => `${n}/${max}`;
export const compareTitle = (when: string): string => `Cambios respecto a la versión del ${when}`;
export const compareAria = (when: string): string => `Comparar con la versión del ${when}`;
export const revertAria = (when: string): string => `Revertir a la versión del ${when}`;
export const markAria = (when: string): string => `Marcar la versión del ${when}`;

/** Spanish name of the origin of a version. Unknown values are shown as they come. */
export function sourceText(source: string): string {
  switch (source) {
    case "studio":
      return "Estudio";
    case "external":
      return "Fuera de la app";
    case "revert":
      return "Revertida";
    case "gym":
      return "Memoria del agente";
    default:
      return source.trim() ? source : MSG.versionsSourceUnknown;
  }
}

/** Accessible name of the per-lesson remove button. */
export const memoriaRemoveAria = (text: string): string => `Quitar la lección: ${text}`;

// ---------- Probar panel (P3) ----------
export const PROBAR = {
  button: "Probar",
  heading: "Probar",
  intro: "Habla con el agente tal como está ahora en el editor. No se guarda ni se cambia ningún archivo.",
  modelLabel: "Modelo previsto",
  modelNote: "El servidor puede usar otro modelo si tiene uno configurado.",
  modelUsed: "Modelo",
  modelInherited: "heredado",
  toolsLabel: "Herramientas que tendrá en la prueba",
  toolsNone: "Ninguna: en la prueba solo conversará.",
  toolsNote: "Solo cuentan las herramientas de solo lectura que declara el borrador.",
  permissionNote: "Escribir archivos o ejecutar comandos pedirá tu permiso en la Bandeja.",
  promptLabel: "Primer mensaje de la prueba",
  budgetLabel: "Tope de gasto (USD)",
  turnsLabel: "Máximo de turnos",
  limitsHelp: "Son un techo, no una estimación: la prueba se detiene al llegar a cualquiera de los dos.",
  start: "Empezar prueba",
  starting: "Iniciando la prueba…",
  needPrompt: "Escribe el primer mensaje de la prueba.",
  promptTooLong: "El mensaje no puede pasar de 4000 caracteres.",
  budgetDecimals: "El tope admite como máximo dos decimales.",
  budgetInvalid: "El tope de gasto debe estar entre 0,01 y 5,00 USD.",
  turnsInvalid: "Los turnos deben ser un número entero entre 1 y 25.",
  needConfirm: "Marca la casilla para confirmar el coste.",
  dirtyBanner: "Estás probando los cambios sin guardar.",
  conversationLabel: "Prueba con el borrador",
  finish: "Terminar prueba",
  newTest: "Nueva prueba",
  closePanel: "Cerrar el panel de prueba",
  costLive: "Coste hasta ahora",
  tooManyMessage: "Ya hay pruebas en curso. Espera a que terminen o ciérralas.",
  tooManyHint: "Termina las otras pruebas con su botón «Terminar prueba» y vuelve a intentarlo.",
  unavailableLoading: "Espera a que termine de cargar el agente.",
  unavailableError: "El agente no se pudo cargar.",
  unavailableConflict: "Resuelve primero el cambio del archivo.",
  unavailableSaving: "Espera a que termine de guardar.",
  confirmationRequired: "Confirma el coste antes de probar.",
} as const;

export const probarCheckbox = (cap: string): string => `Entiendo que esta prueba usa IA y puede costar hasta ${cap} USD.`;
export const probarLimits = (cap: string, turns: number): string => `Tope: ${cap} USD · ${turns} ${turns === 1 ? "turno" : "turnos"}`;
export const probarCounter = (n: number, max: number): string => `${n}/${max}`;

// ---------- Skills tab (K2) ----------
export const skillsRemoveAria = (name: string): string => `Quitar la skill ${name}`;
export const skillsAddAria = (name: string): string => `Añadir la skill ${name}`;
export const skillsResultCount = (n: number): string => (n === 1 ? "1 resultado" : `${n.toLocaleString("es-ES")} resultados`);
export const skillsAddedMsg = (name: string): string => `Skill ${name} añadida al borrador.`;
export const skillsRemovedMsg = (name: string): string => `Skill ${name} quitada del borrador.`;
export const skillsMoreFiles = (n: number): string => (n === 1 ? "y 1 archivo más" : `y ${n.toLocaleString("es-ES")} archivos más`);
