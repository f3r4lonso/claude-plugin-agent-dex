// Pure helpers of the Identidad tab: inline field checks, select options and the store action mapping.
import type { EditorAction, FieldKey } from "./estudioState";
import { COLOR_LABELS, MSG } from "./mensajes";
import type { Catalog } from "./studioTypes";

export const DESCRIPTION_SOFT_LIMIT = 1024;

export interface IdentityFields {
  name?: string | null;
  description?: string | null;
  model?: string | null;
  color?: string | null;
}

export interface Issue {
  level: "error" | "warning";
  message: string;
}

export interface Option {
  value: string;
  label: string;
  isCurrent: boolean;
}

// Verified rules, used when the catalog does not carry them.
const DEFAULT_NAME_PATTERN = "^[^:\\s-][^:\\s]{0,255}$";
const DEFAULT_RECOMMENDED_PATTERN = "^[a-z0-9][a-z0-9-]{0,63}$";

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function regex(source: string | null, fallback: string | null): RegExp | null {
  for (const s of [source, fallback]) {
    if (!s) continue;
    try {
      return new RegExp(s);
    } catch {
      // try the fallback
    }
  }
  return null;
}

/** Model aliases offered in the list; `inherit` is the "Heredar" option (null), never a separate entry. */
function aliases(catalog: Catalog | null): string[] {
  const raw = catalog?.models.aliases;
  return Array.isArray(raw) ? raw.filter((a): a is string => typeof a === "string" && a !== "inherit") : [];
}

const norm = (v: string | null | undefined): string => (v ?? "").trim();

/** True when the value is neither empty, `inherit` nor an alias of the list. */
export function isCustomModel(current: string | null | undefined, catalog: Catalog | null): boolean {
  const v = norm(current);
  if (!v || v === "inherit") return false;
  return !aliases(catalog).includes(v);
}

function modelKnown(v: string, catalog: Catalog): boolean {
  if (v === "inherit" || aliases(catalog).includes(v)) return true;
  const rx = regex(str(catalog.models.id_pattern), null);
  return rx ? rx.test(v) : true;
}

export function fieldIssues(
  fm: IdentityFields,
  catalog: Catalog | null,
  /** Name the file had when loaded; an unchanged name is only warned about. Undefined counts as changed. */
  originalName?: string | null,
): Record<FieldKey, Issue[]> {
  const out: Record<FieldKey, Issue[]> = { name: [], description: [], model: [], color: [] };
  const name = norm(fm.name);
  if (!name) {
    out.name.push({ level: "error", message: MSG.nameRequired });
  } else {
    const valid = regex(str(catalog?.name_rule.pattern), DEFAULT_NAME_PATTERN);
    const rec = regex(str(catalog?.name_rule.studio_recommended_pattern), DEFAULT_RECOMMENDED_PATTERN);
    const changed = originalName === undefined || norm(originalName) !== name;
    if (valid && !valid.test(name)) {
      out.name.push({ level: "error", message: MSG.nameInvalid });
    } else if (rec && !rec.test(name)) {
      out.name.push({ level: changed ? "error" : "warning", message: MSG.nameRecommended });
    }
  }
  const description = norm(fm.description);
  if (!description) out.description.push({ level: "error", message: MSG.descriptionRequired });
  else if (descriptionCounter(fm.description ?? "").over) {
    out.description.push({ level: "warning", message: MSG.descriptionLong });
  }
  const model = norm(fm.model);
  if (catalog && model && !modelKnown(model, catalog)) out.model.push({ level: "warning", message: MSG.modelUnknown });
  const color = norm(fm.color);
  if (catalog && color && !catalog.colors.includes(color)) {
    out.color.push({ level: "warning", message: MSG.colorUnknown });
  }
  return out;
}

export function descriptionCounter(text: string): { count: number; over: boolean } {
  const count = [...text].length; // code points, like the server
  return { count, over: count > DESCRIPTION_SOFT_LIMIT };
}

/** "" = Heredar (the model key is absent). A current value outside the list is kept as an extra option. */
export function modelOptions(catalog: Catalog | null, current: string | null | undefined): Option[] {
  const list = aliases(catalog);
  const out: Option[] = [{ value: "", label: MSG.modelInherit, isCurrent: false }];
  for (const a of list) out.push({ value: a, label: a, isCurrent: false });
  const v = norm(current);
  if (v && v !== "inherit" && !list.includes(v)) {
    out.push({ value: v, label: `${v} ${MSG.modelCurrent}`, isCurrent: true });
  }
  return out;
}

export function colorLabel(value: string): string {
  return COLOR_LABELS[value] ?? value;
}

export function colorOptions(catalog: Catalog | null, current: string | null | undefined): Option[] {
  const list = catalog?.colors ?? [];
  const out: Option[] = [{ value: "", label: MSG.colorNone, isCurrent: false }];
  for (const c of list) out.push({ value: c, label: colorLabel(c), isCurrent: false });
  const v = norm(current);
  if (v && !list.includes(v)) out.push({ value: v, label: `${v} ${MSG.colorCurrent}`, isCurrent: true });
  return out;
}

export function identidadChangeToAction(key: FieldKey, value: string | null): EditorAction {
  return { type: "edit/field", key, value };
}

// ---------- server summary ----------

type ServerField = FieldKey | "tools" | "skills";

// Prefixes of the messages of agent_editor/risk.py (validate). Secrets are deliberately unmapped.
const SERVER_PATTERNS: Array<[RegExp, ServerField]> = [
  [/^Falta el nombre/, "name"],
  [/^El nombre .* no es válido/, "name"],
  [/^Usa solo minúsculas/, "name"],
  [/^Ya existe un agente /, "name"],
  [/^Hay otro .* uno tapará al otro/, "name"],
  [/^Falta la descripción/, "description"],
  [/^La descripción supera/, "description"],
  [/^Ese modelo no está en la lista/, "model"],
  [/^No conozco el color /, "color"],
  [/^Cada herramienta de la lista/, "tools"],
  [/^Sin lista de herramientas/, "tools"],
  [/^No conozco la herramienta /, "tools"],
];

/** The field a known server message is about, or null when unknown (or about a secret). */
export function serverIssueField(message: string): ServerField | null {
  for (const [rx, field] of SERVER_PATTERNS) if (rx.test(message)) return field;
  return null;
}

// The client cannot know these, so they are never treated as repeating an inline message.
const SERVER_ONLY = [/^Ya existe un agente /, /^Hay otro .* uno tapará al otro/];

/** Server messages for the summary: those repeating an inline issue of the same field and level are hidden. */
export function summaryMessages(
  validation: { errors: string[]; warnings: string[] } | null,
  issues: Record<FieldKey, Issue[]>,
): { errors: string[]; warnings: string[] } {
  const keep = (list: string[], level: Issue["level"]) =>
    [...new Set(list)].filter((m) => {
      const f = serverIssueField(m);
      if (f === null || !(f in issues) || SERVER_ONLY.some((rx) => rx.test(m))) return true;
      return !issues[f as FieldKey].some((i) => i.level === level);
    });
  return { errors: keep(validation?.errors ?? [], "error"), warnings: keep(validation?.warnings ?? [], "warning") };
}

// ---------- model select ----------

export const OTHER_MODEL = "__other__";

export const identidadKey = (agentId: string): string => `identidad-${agentId}`;

/**
 * What the select, the custom input and the hint show, all derived from the saved value.
 * `otherPicked` only matters while the value is still an alias (or empty).
 */
export function modelSelectState(
  model: string | null | undefined,
  catalog: Catalog | null,
  otherPicked: boolean,
): { select: string; showInput: boolean; input: string; hint: boolean } {
  const v = norm(model);
  const other = Boolean(catalog) && (otherPicked || isCustomModel(v, catalog));
  if (other) return { select: OTHER_MODEL, showInput: true, input: v, hint: v === "" };
  return { select: v === "inherit" ? "" : v, showInput: false, input: v, hint: false };
}

/** A select choice: the new `value` to store (absent = keep) and whether the user is in "Otro" mode. */
export function modelChoice(choice: string, _current: string | null | undefined): { otherPicked: boolean; value?: string | null } {
  if (choice === OTHER_MODEL) return { otherPicked: true };
  return { otherPicked: false, value: choice === "" ? null : choice };
}

/** An empty custom input means no model key (inherit). */
export const modelInputChange = (text: string): string | null => (text.trim() === "" ? null : text);
