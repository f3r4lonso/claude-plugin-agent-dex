// Pure helpers of the Herramientas y permisos tab: rows, list editing, mode switching and power-increase notes.
import type { EditorAction } from "./estudioState";
import { GRANT_LABELS, MSG } from "./mensajes";
import type { Catalog, CatalogTool } from "./studioTypes";

export const MAX_TOOL_NAME = 100;

export type Mode = "list" | "all";

export interface ToolRow {
  name: string;
  risk: string;
  grant: string;
  readonly: boolean;
  checked: boolean;
}

export interface ExtraRow {
  name: string;
  /** Closest catalog name when this entry looks like a typo or a case variant. */
  suggestion: string | null;
}

export interface PowerNote {
  id: string;
  text: string;
  level: "normal" | "high";
}

export const herramientasKey = (agentId: string): string => `herramientas-${agentId}`;

export const herramientasChangeToAction = (tools: string[] | null): EditorAction => ({ type: "edit/tools", tools });

export const grantLabel = (grant: string): string => GRANT_LABELS[grant] ?? grant;

const lower = (s: string): string => s.toLowerCase();
const isMcp = (s: string): boolean => lower(s.trim()).startsWith("mcp__");

/** Name without a filter: `Bash(git:*)` -> `Bash`. Same rule as the server. */
function baseName(entry: string): string {
  const m = /^([^(]+)\(.*\)$/.exec(entry.trim());
  return (m ? m[1]! : entry).trim();
}

// Used only when the catalog has no entry for a name (or no catalog): the server has its own catalog.
const FALLBACK_GRANTS: Record<string, { name: string; grant: string }> = {
  bash: { name: "Bash", grant: "commands" },
  powershell: { name: "PowerShell", grant: "commands" },
  write: { name: "Write", grant: "files" },
  edit: { name: "Edit", grant: "files" },
  notebookedit: { name: "NotebookEdit", grant: "files" },
  webfetch: { name: "WebFetch", grant: "network" },
  websearch: { name: "WebSearch", grant: "network" },
};

function catalogTool(name: string, catalog: Catalog | null): CatalogTool | undefined {
  return catalog?.tools.find((t) => lower(t.name) === lower(name));
}

// ---------- rows ----------

function grantRank(t: CatalogTool): number {
  switch (t.grants) {
    case "commands":
      return 0;
    case "external":
      return 1;
    case "network":
      return 2;
    case "files":
      return t.readonly ? 4 : 3;
    case "none":
      return 5;
    default:
      return 6;
  }
}

/** Catalog rows (dangerous grants first) and the entries of the list that the catalog does not know. */
export function toolRows(catalog: Catalog | null, tools: string[]): { catalogRows: ToolRow[]; extraRows: ExtraRow[] } {
  const known = new Set((catalog?.tools ?? []).map((t) => t.name));
  const catalogRows = [...(catalog?.tools ?? [])]
    .sort((a, b) => grantRank(a) - grantRank(b))
    .map((t) => ({ name: t.name, risk: t.risk, grant: t.grants, readonly: t.readonly, checked: tools.includes(t.name) }));
  const extraRows = tools
    .filter((t) => t.trim() !== "" && !known.has(t))
    .map((name) => ({ name, suggestion: suggestToolName(name, catalog) }));
  return { catalogRows, extraRows };
}

// ---------- editing ----------

/** Exact match removes; a case variant is replaced in place by the given spelling; otherwise appends. */
export function toggleTool(tools: string[], name: string): string[] {
  if (tools.includes(name)) return tools.filter((t) => t !== name);
  const i = tools.findIndex((t) => lower(t.trim()) === lower(name));
  if (i >= 0) return tools.map((t, n) => (n === i ? name : t));
  return [...tools, name];
}

export function removeTool(tools: string[], name: string): string[] {
  return tools.filter((t) => t !== name);
}

/** Validates a custom entry; duplicates (case-insensitive) are ignored without an error. */
export function addCustomTool(tools: string[], text: string): { tools: string[]; error: string | null } {
  const name = text.trim();
  if (!name) return { tools, error: MSG.toolsAddEmpty };
  if (/[,\r\n]/.test(name)) return { tools, error: MSG.toolsAddInvalid };
  if ([...name].length > MAX_TOOL_NAME) return { tools, error: MSG.toolsAddTooLong };
  if (tools.some((t) => lower(t.trim()) === lower(name))) return { tools, error: null };
  return { tools: [...tools, name], error: null };
}

const nonEmpty = (l: string[] | null | undefined): l is string[] => Array.isArray(l) && l.length > 0;

/**
 * Switching mode. "all" gives null. "list" starts from the original list when there was one, else from the
 * current list; with neither, it is an empty list (shown as nothing marked; saving is blocked).
 */
export function chooseMode(mode: Mode, current: string[] | null, original: string[] | null): string[] | null {
  if (mode === "all") return null;
  if (nonEmpty(original)) return [...original];
  if (nonEmpty(current)) return [...current];
  return [];
}

/**
 * What the draft stores for a selection, so the store always matches the screen: blank entries are dropped,
 * a list with `*` means all (null) and an empty selection stays `[]` (saving is blocked by canSave).
 */
export function normalizeForSave(next: string[]): string[] | null {
  const list = next.map((t) => t.trim()).filter(Boolean);
  return list.includes("*") ? null : list;
}

// ---------- typo hint (port of Python's difflib.get_close_matches, n=1, cutoff=0.6) ----------

function longestMatch(a: string, b: string, alo: number, ahi: number, blo: number, bhi: number): [number, number, number] {
  let bi = alo;
  let bj = blo;
  let bs = 0;
  for (let i = alo; i < ahi; i++) {
    for (let j = blo; j < bhi; j++) {
      let k = 0;
      while (i + k < ahi && j + k < bhi && a[i + k] === b[j + k]) k++;
      if (k > bs) {
        bi = i;
        bj = j;
        bs = k;
      }
    }
  }
  return [bi, bj, bs];
}

function matchedChars(a: string, b: string, alo: number, ahi: number, blo: number, bhi: number): number {
  if (alo >= ahi || blo >= bhi) return 0;
  const [i, j, k] = longestMatch(a, b, alo, ahi, blo, bhi);
  if (k === 0) return 0;
  return k + matchedChars(a, b, alo, i, blo, j) + matchedChars(a, b, i + k, ahi, j + k, bhi);
}

function ratio(a: string, b: string): number {
  const total = a.length + b.length;
  return total === 0 ? 1 : (2 * matchedChars(a, b, 0, a.length, 0, b.length)) / total;
}

/** Catalog name an entry probably meant, or null when it is exact, an mcp entry or unrelated. */
export function suggestToolName(name: string, catalog: Catalog | null): string | null {
  if (!catalog || isMcp(name)) return null;
  const base = baseName(name);
  if (catalog.tools.some((t) => t.name === base)) return null;
  const hit = catalog.tools.find((t) => lower(t.name) === lower(base));
  if (hit) return hit.name;
  let best: { name: string; score: number } | null = null;
  for (const t of catalog.tools) {
    const score = ratio(lower(base), lower(t.name));
    if (score < 0.6) continue;
    if (!best || score > best.score || (score === best.score && t.name > best.name)) best = { name: t.name, score };
  }
  return best?.name ?? null;
}

// ---------- power notes (mirrors agent_editor/risk.py, risks_between; the server stays authoritative) ----------

function splitEntries(items: string[]): string[] {
  const out: string[] = [];
  for (const item of items) {
    let depth = 0;
    let cur = "";
    for (const ch of item) {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      if (ch === "," && depth === 0) {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    out.push(cur);
  }
  return out.map((e) => e.trim()).filter(Boolean);
}

function canon(entry: string, catalog: Catalog | null): string {
  const e = entry.trim();
  if (isMcp(e)) return e;
  const base = baseName(e);
  const known = catalogTool(base, catalog)?.name ?? FALLBACK_GRANTS[lower(base)]?.name;
  return known ? known + e.slice(base.length) : e;
}

/** null = inherits all (absent, empty or containing `*`). */
function normTools(items: string[] | null | undefined, catalog: Catalog | null): string[] | null {
  if (!items) return null;
  const entries = splitEntries(items.filter((i) => typeof i === "string"));
  if (entries.length === 0 || entries.includes("*")) return null;
  return entries.map((e) => canon(e, catalog));
}

/** Id shared by a note and the row it is about, e.g. `tool:Bash` or `tool:mcp__s__t`. */
export function entryNoteId(entry: string, catalog: Catalog | null): string {
  const c = canon(entry, catalog);
  return `tool:${isMcp(c) ? c : baseName(c)}`;
}

function grantOf(entry: string, catalog: Catalog | null): string {
  if (isMcp(entry)) return typeof catalog?.mcp_rule?.grants === "string" ? catalog.mcp_rule.grants : "external";
  const t = catalogTool(baseName(entry), catalog);
  if (!t) return FALLBACK_GRANTS[lower(baseName(entry))]?.grant ?? "none";
  return t.grants === "files" && t.readonly ? "none" : t.grants;
}

const GRANT_NOTE: Record<string, { text: string; level: "normal" | "high" }> = {
  commands: { text: MSG.riskCommands, level: "high" },
  files: { text: MSG.riskFiles, level: "normal" },
  network: { text: MSG.riskNetwork, level: "normal" },
  external: { text: MSG.riskNetwork, level: "normal" },
};

/** Notes only when `current` has more power than `original`; reductions give none. */
export function powerNotes(original: string[] | null, current: string[] | null, catalog: Catalog | null): PowerNote[] {
  const oldTools = normTools(original, catalog);
  const newTools = normTools(current, catalog);
  if (newTools === null) {
    return oldTools === null ? [] : [{ id: "tools:inherit-all", text: MSG.riskInheritAll, level: "high" }];
  }
  if (oldTools === null) return [];
  const notes: PowerNote[] = [];
  const seen = new Set<string>();
  for (const entry of newTools) {
    const base = baseName(entry);
    if (oldTools.includes(entry) || (oldTools.includes(base) && entry !== base)) continue;
    const note = GRANT_NOTE[grantOf(entry, catalog)];
    const id = entryNoteId(entry, catalog);
    if (!note || seen.has(id)) continue;
    seen.add(id);
    notes.push({ id, ...note });
  }
  return notes;
}
