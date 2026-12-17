// Pure, framework-free editor store of the Estudio: reducer + selectors + tiny async helpers.
// No React and no hard-coded user text: every string comes from mensajes.ts.
import { MSG, describeError, unsavedChanges } from "./mensajes";
import {
  isBackupFailed,
  isConfirmationRequired,
  isConflict,
  isInvalid,
  isLocked,
  toDraftFrontmatter,
  type AgentDocOut,
  type Draft,
  type DraftFrontmatter,
  type Risk,
  type SaveOut,
  type SaveRequest,
  type ValidateOut,
} from "./studioTypes";

export type Phase = "cargando" | "listo" | "guardando" | "conflicto" | "bloqueado" | "solo-lectura" | "error";

export interface EditorState {
  phase: Phase;
  agentId: string | null;
  doc: AgentDocOut | null;
  /** Hash of the file the draft is based on. */
  baseHash: string | null;
  /** Draft built from the loaded (or last saved) doc: the clean baseline. */
  original: Draft | null;
  draft: Draft | null;
  /** `forVersion` is the draftVersion it was computed for; see currentValidation. */
  validation: { errors: string[]; warnings: string[]; renderedFile: string; forVersion: number } | null;
  /** Risks the server asked to confirm (428). */
  pendingRisks: Risk[] | null;
  conflict: { currentHash: string; currentFile?: string } | null;
  external: { currentHash: string } | null;
  message: string | null;
  lastSaved: { hash: string; versionId: string; agentId: string } | null;
  savedAt: number | null;
  /** Drafts kept when the user loaded the new file after a conflict (newest first, max MAX_RESCUED). */
  rescuedDrafts: Draft[];
  /** Id of the load request this state waits for; results of any other request are ignored. */
  requestId: number | null;
  /** Incremented on every accepted edit, discard and load. */
  draftVersion: number;
  /** The draft sent by the save in flight (the baseline `save/ok` will adopt). */
  saving: { draft: Draft; version: number } | null;
}

export const MAX_RESCUED = 5;

export type FieldKey = "name" | "description" | "model" | "color";

export type EditorAction =
  | { type: "load/start"; agentId: string; requestId: number }
  | { type: "load/ok"; doc: AgentDocOut; requestId: number }
  | { type: "load/error"; error: unknown; requestId: number }
  | { type: "edit/field"; key: FieldKey; value: string | null }
  | { type: "edit/tools"; tools: string[] | null }
  | { type: "edit/skills"; skills: string[] }
  | { type: "edit/body"; body: string }
  // Outcomes of async operations carry the `generation` (state.requestId) captured when the operation started.
  | { type: "validate/ok"; result: ValidateOut; version: number; generation: number }
  | { type: "validate/error"; error: unknown; version: number; generation: number }
  | { type: "discard" }
  /** `draft`/`version` are the snapshot being sent; they default to the current draft. */
  | { type: "save/start"; generation: number; draft?: Draft; version?: number }
  | { type: "save/ok"; result: SaveOut; at?: number; generation: number }
  | { type: "save/risks"; risks: Risk[]; generation: number }
  | { type: "save/conflict"; currentHash: string; currentFile?: string; generation: number }
  | { type: "save/locked"; generation: number }
  | { type: "save/backup-failed"; generation: number }
  | { type: "save/invalid"; errors: string[]; generation: number }
  | { type: "save/error"; error: unknown; generation: number }
  | { type: "conflict/load-new"; doc: AgentDocOut; generation: number }
  | { type: "conflict/load-new-error"; error: unknown; generation: number }
  | { type: "conflict/keep-mine" }
  | { type: "conflict/dismiss-rescued" }
  | { type: "external/changed"; currentHash: string }
  | { type: "external/dismiss" }
  | { type: "retry-locked" }
  /** The owner closed the risk confirmation: forget the risks, keep the draft untouched. */
  | { type: "risks/cancel" }
  | { type: "message/clear" };

export function initialState(): EditorState {
  return {
    phase: "cargando",
    agentId: null,
    doc: null,
    baseHash: null,
    original: null,
    draft: null,
    validation: null,
    pendingRisks: null,
    conflict: null,
    external: null,
    message: null,
    lastSaved: null,
    savedAt: null,
    rescuedDrafts: [],
    requestId: null,
    draftVersion: 0,
    saving: null,
  };
}

function cloneDraft(d: Draft): Draft {
  const out: Draft = {};
  if (d.frontmatter) {
    const fm: DraftFrontmatter = { ...d.frontmatter };
    if (fm.tools) fm.tools = [...fm.tools];
    if (fm.skills) fm.skills = [...fm.skills];
    out.frontmatter = fm;
  }
  if (d.body !== undefined) out.body = d.body;
  return out;
}

function draftFromDoc(doc: AgentDocOut): Draft {
  return cloneDraft({ frontmatter: toDraftFrontmatter(doc.frontmatter), body: doc.body });
}

function fromDoc(prev: EditorState, doc: AgentDocOut): EditorState {
  const readOnly = !doc.editable;
  return {
    ...prev,
    phase: readOnly ? "solo-lectura" : "listo",
    agentId: doc.id,
    doc,
    baseHash: doc.hash,
    original: draftFromDoc(doc),
    draft: draftFromDoc(doc),
    validation: null,
    pendingRisks: null,
    conflict: null,
    external: null,
    saving: null,
    draftVersion: prev.draftVersion + 1,
    message: readOnly ? doc.read_only_reason : null,
  };
}

const NO_EDIT: ReadonlySet<Phase> = new Set<Phase>(["cargando", "guardando", "solo-lectura", "error"]);

function edited(s: EditorState, change: (d: Draft) => Draft): EditorState {
  if (NO_EDIT.has(s.phase) || !s.draft) return s;
  return { ...s, draft: change(cloneDraft(s.draft)), pendingRisks: null, draftVersion: s.draftVersion + 1 };
}

function withFm(d: Draft, patch: Partial<DraftFrontmatter>): Draft {
  return { ...d, frontmatter: { ...d.frontmatter, ...patch } };
}

/** Keeps `doc` coherent with a freshly saved baseline; sections and warnings refresh on the next load. */
function docWithDraft(doc: AgentDocOut, sent: Draft, result: SaveOut): AgentDocOut {
  const fm = sent.frontmatter ?? {};
  return {
    ...doc,
    id: result.agent_id,
    hash: result.hash,
    frontmatter: {
      ...doc.frontmatter,
      name: fm.name ?? doc.frontmatter.name,
      description: fm.description ?? doc.frontmatter.description,
      model: fm.model === undefined ? doc.frontmatter.model : fm.model,
      color: fm.color === undefined ? doc.frontmatter.color : fm.color,
      tools: fm.tools === undefined ? doc.frontmatter.tools : fm.tools ? [...fm.tools] : null,
      skills: fm.skills ? [...fm.skills] : doc.frontmatter.skills,
    },
    body: sent.body ?? doc.body,
  };
}

/** A save outcome applies only to the load generation it started in, and only while a save is in flight. */
const saveApplies = (s: EditorState, generation: number): boolean => generation === s.requestId && s.saving !== null;
/** Loading the new file is offered in a conflict and for an external change that was flagged on an idle editor. */
const canLoadNew = (s: EditorState): boolean => s.phase === "conflicto" || (s.phase === "listo" && s.external !== null);
const loadNewApplies = (s: EditorState, generation: number): boolean => generation === s.requestId && canLoadNew(s);

export function reduce(s: EditorState, a: EditorAction): EditorState {
  switch (a.type) {
    case "load/start":
      return {
        ...initialState(),
        agentId: a.agentId,
        requestId: a.requestId,
        rescuedDrafts: s.rescuedDrafts,
        draftVersion: s.draftVersion + 1,
      };
    case "load/ok":
      if (a.requestId !== s.requestId) return s;
      return fromDoc(s, a.doc);
    case "load/error":
      if (a.requestId !== s.requestId) return s;
      return { ...s, phase: "error", message: describeError(a.error) };
    case "edit/field":
      return edited(s, (d) => withFm(d, { [a.key]: a.value }));
    case "edit/tools":
      return edited(s, (d) => withFm(d, { tools: a.tools ? [...a.tools] : null }));
    case "edit/skills":
      return edited(s, (d) => withFm(d, { skills: [...a.skills] }));
    case "edit/body":
      return edited(s, (d) => ({ ...d, body: a.body }));
    case "validate/ok":
      if (a.generation !== s.requestId || a.version !== s.draftVersion) return s;
      return {
        ...s,
        validation: {
          errors: [...a.result.errors],
          warnings: [...a.result.warnings],
          renderedFile: a.result.rendered_file,
          forVersion: a.version,
        },
      };
    case "validate/error":
      if (a.generation !== s.requestId || a.version !== s.draftVersion) return s;
      return { ...s, message: describeError(a.error) };
    case "discard":
      if (!s.original) return s;
      return {
        ...s,
        draft: cloneDraft(s.original),
        validation: null,
        pendingRisks: null,
        message: null,
        draftVersion: s.draftVersion + 1,
      };
    case "save/start": {
      if (a.generation !== s.requestId) return s; // started for another load
      if (s.saving !== null) return s; // one save in flight at a time
      const draft = a.draft ?? s.draft;
      return {
        ...s,
        phase: "guardando",
        saving: draft ? { draft: cloneDraft(draft), version: a.version ?? s.draftVersion } : null,
      };
    }
    case "save/ok": {
      if (!saveApplies(s, a.generation)) return s;
      const sent = s.saving?.draft ?? s.draft;
      return {
        ...s,
        phase: "listo",
        baseHash: a.result.hash,
        agentId: a.result.agent_id,
        original: sent ? cloneDraft(sent) : s.original,
        doc: s.doc && sent ? docWithDraft(s.doc, sent, a.result) : s.doc,
        saving: null,
        pendingRisks: null,
        conflict: null,
        external: null,
        message: null,
        lastSaved: { hash: a.result.hash, versionId: a.result.version_id, agentId: a.result.agent_id },
        savedAt: a.at ?? null,
      };
    }
    case "save/risks":
      if (!saveApplies(s, a.generation)) return s;
      return { ...s, phase: "listo", saving: null, pendingRisks: [...a.risks] };
    case "save/conflict":
      if (!saveApplies(s, a.generation)) return s;
      return {
        ...s,
        phase: "conflicto",
        saving: null,
        conflict: a.currentFile === undefined
          ? { currentHash: a.currentHash }
          : { currentHash: a.currentHash, currentFile: a.currentFile },
      };
    case "save/locked":
      if (!saveApplies(s, a.generation)) return s;
      return { ...s, phase: "bloqueado", saving: null, message: MSG.fileLocked };
    case "save/backup-failed":
      if (!saveApplies(s, a.generation)) return s;
      return { ...s, phase: "listo", saving: null, message: MSG.backupFailed };
    case "save/invalid":
      if (!saveApplies(s, a.generation)) return s;
      return {
        ...s,
        phase: "listo",
        saving: null,
        validation: {
          errors: [...a.errors],
          warnings: s.validation?.warnings ?? [],
          renderedFile: s.validation?.renderedFile ?? "",
          // The errors belong to the draft that was sent.
          forVersion: s.saving?.version ?? s.draftVersion,
        },
      };
    case "save/error":
      if (!saveApplies(s, a.generation)) return s;
      return { ...s, phase: "listo", saving: null, message: describeError(a.error) };
    case "conflict/load-new-error":
      if (!loadNewApplies(s, a.generation)) return s;
      // Not a draft-validity message: shown whatever the draft version, the conflict stays.
      return { ...s, message: describeError(a.error) };
    case "conflict/load-new": {
      if (!loadNewApplies(s, a.generation)) return s;
      const rescued =
        s.draft && isDirty(s) ? [cloneDraft(s.draft), ...s.rescuedDrafts].slice(0, MAX_RESCUED) : s.rescuedDrafts;
      return { ...fromDoc(s, a.doc), rescuedDrafts: rescued };
    }
    case "conflict/keep-mine":
      if (!s.conflict) return s;
      return { ...s, baseHash: s.conflict.currentHash, conflict: null, external: null, phase: "listo" };
    case "conflict/dismiss-rescued":
      return { ...s, rescuedDrafts: [] };
    case "external/changed":
      if (a.currentHash === s.baseHash) return s;
      return { ...s, external: { currentHash: a.currentHash } };
    case "external/dismiss":
      return { ...s, external: null };
    case "retry-locked":
      if (s.phase !== "bloqueado") return s;
      return { ...s, phase: "listo", message: null };
    case "risks/cancel":
      if (s.saving !== null || !s.pendingRisks) return s;
      return { ...s, pendingRisks: null };
    case "message/clear":
      return { ...s, message: null };
  }
}

// ---------- selectors ----------

export const isReadOnly = (s: EditorState): boolean => s.phase === "solo-lectura";

const sameList = (a: string[] | null | undefined, b: string[] | null | undefined, trim = false): boolean => {
  if (a == null || b == null) return a == null && b == null;
  const n = (v: string) => (trim ? v.trim() : v);
  return a.length === b.length && a.every((v, i) => n(v) === n(b[i]!));
};

const text = (v: string | null | undefined): string => (v ?? "").trim();

const lf = (t: string | undefined): string => (t ?? "").replace(/\r\n/g, "\n");

export function changedFields(s: EditorState): string[] {
  const d = s.draft;
  const o = s.original;
  if (!d || !o) return [];
  const df = d.frontmatter ?? {};
  const of = o.frontmatter ?? {};
  const out: string[] = [];
  // Trimmed; for model and color "" is the same as null.
  for (const key of ["name", "description", "model", "color"] as const) {
    if (text(df[key]) !== text(of[key])) out.push(key);
  }
  if (!sameList(df.tools, of.tools)) out.push("tools");
  if (!sameList(df.skills ?? [], of.skills ?? [], true)) out.push("skills");
  if (lf(d.body) !== lf(o.body)) out.push("body");
  return out;
}

export const changeCount = (s: EditorState): number => changedFields(s).length;
export const isDirty = (s: EditorState): boolean => changeCount(s) > 0;
export const hasRescued = (s: EditorState): boolean => s.rescuedDrafts.length > 0;

/** The validation result only when it was computed for the current draft; stale results are ignored. */
export function currentValidation(s: EditorState): EditorState["validation"] {
  return s.validation && s.validation.forVersion === s.draftVersion ? s.validation : null;
}

export function canSave(s: EditorState): { ok: boolean; reason?: string } {
  const no = (reason: string) => ({ ok: false, reason });
  if (s.phase === "solo-lectura") return no(MSG.saveDisabledReadOnly);
  if (s.phase === "guardando") return no(MSG.saveDisabledSaving);
  if (s.phase === "bloqueado") return no(MSG.saveDisabledLocked);
  if (s.phase === "conflicto" || s.conflict) return no(MSG.saveDisabledConflict);
  if (s.phase !== "listo" || !s.draft || !s.baseHash) return no(MSG.saveDisabledNotReady);
  if (!isDirty(s)) return no(MSG.saveDisabledNoChanges);
  const tools = s.draft.frontmatter?.tools;
  if (Array.isArray(tools) && tools.length === 0) return no(MSG.saveDisabledToolsEmpty);
  const v = currentValidation(s);
  if (v && v.errors.length > 0) return no(MSG.saveDisabledInvalid);
  if (!s.draft.frontmatter?.name?.trim()) return no(MSG.saveDisabledMissingName);
  if (!s.draft.frontmatter?.description?.trim()) return no(MSG.saveDisabledMissingDescription);
  return { ok: true };
}

/** The full draft, whitelisted to the six editable keys, ready for U1's request builders. */
export function draftForRequest(s: EditorState): Draft | null {
  if (!s.draft) return null;
  const fm = toDraftFrontmatter({
    name: s.draft.frontmatter?.name ?? "",
    description: s.draft.frontmatter?.description ?? "",
    model: s.draft.frontmatter?.model ?? null,
    color: s.draft.frontmatter?.color ?? null,
    tools: s.draft.frontmatter?.tools ?? null,
    skills: s.draft.frontmatter?.skills ?? [],
  });
  return cloneDraft({ frontmatter: fm, body: s.draft.body ?? "" });
}

export function statusLabel(s: EditorState): string {
  if (s.phase === "cargando") return MSG.loading;
  if (s.phase === "error") return s.message ?? MSG.genericError;
  if (s.phase === "solo-lectura") return MSG.statusReadOnly;
  if (s.phase === "guardando") return MSG.statusSaving;
  if (s.phase === "conflicto") return MSG.statusConflict;
  if (s.phase === "bloqueado") return MSG.statusLocked;
  if (s.external) return MSG.statusExternal;
  const n = changeCount(s);
  return n > 0 ? unsavedChanges(n) : MSG.statusClean;
}

export const shouldWarnOnLeave = (s: EditorState): boolean => isDirty(s) && s.phase !== "guardando";

// ---------- async orchestration (no React) ----------
//
// LIVE-STATE CONTRACT: every helper takes `getState: () => EditorState`, a getter that returns the
// CURRENT state (never a snapshot). In React use a ref updated on every render
// (`const ref = useRef(state); ref.current = state; ... getState = () => ref.current`) or the
// store's own current-state accessor. A helper reads `getState()` once to capture what it needs
// (agent, base hash, generation = state.requestId, draft snapshot, pending risks) and reads it again
// right before the network call: if the live state moved on (another agent, no longer savable) it
// aborts WITHOUT calling the API and without dispatching, returning `{aborted: ...}`.

export type Dispatch = (action: EditorAction) => void;
export type GetState = () => EditorState;
export type Aborted = { aborted?: "stale" | "blocked" };

export interface EditorDeps {
  saveAgent: (id: string, req: SaveRequest) => Promise<SaveOut>;
  validateDraft: (id: string, draft: Draft) => Promise<ValidateOut>;
  getAgent: (id: string) => Promise<AgentDocOut>;
  now?: () => number;
}

let lastRequestId = 0;

/**
 * Loads an agent. For the same agent while the editor is dirty nothing is dispatched and
 * `{skipped: "dirty"}` is returned: the caller must discard first.
 */
export async function loadAgent(
  dispatch: Dispatch,
  deps: Pick<EditorDeps, "getAgent">,
  id: string,
  getState: GetState,
): Promise<{ skipped?: "dirty" }> {
  const state = getState();
  if (state.agentId === id && isDirty(state)) return { skipped: "dirty" };
  const requestId = ++lastRequestId;
  dispatch({ type: "load/start", agentId: id, requestId });
  try {
    dispatch({ type: "load/ok", doc: await deps.getAgent(id), requestId });
  } catch (error) {
    dispatch({ type: "load/error", error, requestId });
  }
  return {};
}

/** After a conflict: fetch the new file; a failure only sets a message and keeps the conflict. */
export async function loadNewAfterConflict(
  dispatch: Dispatch,
  deps: Pick<EditorDeps, "getAgent">,
  id: string,
  getState: GetState,
): Promise<Aborted> {
  const generation = getState().requestId ?? -1;
  const live = getState();
  if (live.requestId !== generation || !canLoadNew(live)) return { aborted: "stale" };
  try {
    dispatch({ type: "conflict/load-new", doc: await deps.getAgent(id), generation });
  } catch (error) {
    dispatch({ type: "conflict/load-new-error", error, generation });
  }
  return {};
}

export async function runValidate(
  dispatch: Dispatch,
  deps: Pick<EditorDeps, "validateDraft">,
  getState: GetState,
): Promise<Aborted> {
  const state = getState();
  const draft = draftForRequest(state);
  if (!state.agentId || !draft) return { aborted: "blocked" };
  const agentId = state.agentId;
  const version = state.draftVersion;
  const generation = state.requestId ?? -1;
  if (getState().requestId !== generation) return { aborted: "stale" };
  try {
    dispatch({ type: "validate/ok", result: await deps.validateDraft(agentId, draft), version, generation });
  } catch (error) {
    dispatch({ type: "validate/error", error, version, generation });
  }
  return {};
}

export async function runSave(
  dispatch: Dispatch,
  deps: Pick<EditorDeps, "saveAgent" | "now">,
  getState: GetState,
  confirmedRisks: string[],
  typedName?: string,
): Promise<Aborted> {
  const state = getState();
  const draft = draftForRequest(state);
  if (!canSave(state).ok || !draft || !state.agentId || !state.baseHash) return { aborted: "blocked" };
  const agentId = state.agentId;
  const generation = state.requestId ?? -1;
  const version = state.draftVersion;
  // Only ids the server asked for are confirmed.
  const asked = new Set((state.pendingRisks ?? []).map((r) => r.id));
  const confirmed = [...new Set(confirmedRisks)].filter((id) => asked.has(id));
  const req: SaveRequest = { ...draft, base_hash: state.baseHash, confirmed_risks: confirmed };
  if (typedName !== undefined) req.typed_name = typedName;
  // Re-check the live state just before the network call.
  const live = getState();
  if (live.requestId !== generation || !canSave(live).ok) return { aborted: "stale" };
  // The snapshot sent is the one save/ok will adopt as baseline; never re-read from a later state.
  dispatch({ type: "save/start", draft: cloneDraft(draft), version, generation });
  try {
    const result = await deps.saveAgent(agentId, req);
    dispatch({ type: "save/ok", result, at: (deps.now ?? Date.now)(), generation });
  } catch (error) {
    if (isConfirmationRequired(error)) dispatch({ type: "save/risks", risks: error.risks, generation });
    else if (isConflict(error) && error.currentHash) {
      dispatch(
        error.currentFile === null
          ? { type: "save/conflict", currentHash: error.currentHash, generation }
          : { type: "save/conflict", currentHash: error.currentHash, currentFile: error.currentFile, generation },
      );
    } else if (isLocked(error)) dispatch({ type: "save/locked", generation });
    else if (isBackupFailed(error)) dispatch({ type: "save/backup-failed", generation });
    else if (isInvalid(error)) {
      dispatch({
        type: "save/invalid",
        errors: error.errors.length ? error.errors : [describeError(error)],
        generation,
      });
    } else dispatch({ type: "save/error", error, generation });
  }
  return {};
}
