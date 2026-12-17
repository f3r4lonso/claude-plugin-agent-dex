// State machine of the Probar panel: idle -> confirming -> starting -> running -> closed, with error as a
// confirming that keeps its inputs. Pure reducer plus async helpers that read the LIVE state through a getter
// (same contract as estudioState): an outcome of an older request or of another agent is dropped.
import { ENDED_STATUSES } from "../../ChatPanel";
import {
  canStart,
  confirmationKey,
  initialForm,
  shouldCloseOnLeave,
  startError,
  startRequest,
  type ProbarForm,
  type StartError,
} from "./probarModel";
import type { Catalog, Draft, TestSessionOut, TestSessionRequest } from "./studioTypes";

export type ProbarPhase = "idle" | "confirming" | "starting" | "running" | "closed" | "error";

export interface ProbarState {
  phase: ProbarPhase;
  /** The saved agent the test belongs to. */
  agentId: string | null;
  /** Bumped whenever an in-flight start stops being relevant (open, agent change, new test, leave). */
  requestId: number;
  form: ProbarForm;
  sessionId: string | null;
  /** Caps the server applied (they may differ from what was typed). */
  limits: { budget: number; turns: number } | null;
  /** Effective tools the server reported. */
  tools: string[];
  /** Model the server actually passes to the SDK (null = the session default applies). */
  model: string | null;
  /** What the confirm card showed when the tick was last valid (see confirmationKey); "" until synced. */
  confirmKey: string;
  /** What was tested: the draft's name and whether it had unsaved changes. */
  draftName: string;
  draftDirty: boolean;
  error: StartError | null;
}

export type ProbarAction =
  | { type: "open"; agentId: string }
  | { type: "agent/change"; agentId: string }
  | { type: "leave" }
  | { type: "reopen" }
  | { type: "key"; key: string }
  | { type: "edit"; field: "prompt" | "budget" | "turns"; value: string }
  | { type: "edit"; field: "confirmed"; value: boolean }
  | { type: "start/begin"; generation: number; draftName: string; draftDirty: boolean }
  | { type: "start/ok"; generation: number; response: TestSessionOut }
  | { type: "start/error"; generation: number; error: StartError }
  | { type: "status"; sessionId: string; status: string }
  | { type: "finish"; sessionId: string }
  | { type: "new-test" };

export function initialProbarState(): ProbarState {
  return {
    phase: "idle",
    agentId: null,
    requestId: 0,
    form: initialForm(),
    sessionId: null,
    limits: null,
    tools: [],
    model: null,
    confirmKey: "",
    draftName: "",
    draftDirty: false,
    error: null,
  };
}

const editable = (s: ProbarState): boolean => s.phase === "confirming" || s.phase === "error";

function fresh(s: ProbarState, patch: Partial<ProbarState>): ProbarState {
  return { ...initialProbarState(), requestId: s.requestId + 1, ...patch };
}

export function probarReduce(s: ProbarState, a: ProbarAction): ProbarState {
  switch (a.type) {
    case "open":
      if (s.phase === "idle" || s.agentId !== a.agentId) return fresh(s, { phase: "confirming", agentId: a.agentId });
      return s;
    case "agent/change":
      if (a.agentId === s.agentId || (s.phase === "idle" && s.agentId === null)) return s;
      return fresh(s, {});
    case "leave":
      return fresh(s, {});
    case "reopen":
      // The tick belongs to one viewing of the card: reopening the panel asks again.
      return editable(s) && s.form.confirmed ? { ...s, form: { ...s.form, confirmed: false } } : s;
    case "key":
      if (!editable(s) || a.key === s.confirmKey) return s;
      // What the card shows changed (model, tools, cap, turns): the tick no longer applies. Prompt and limits stay.
      return { ...s, confirmKey: a.key, form: s.confirmKey === "" ? s.form : { ...s.form, confirmed: false } };
    case "edit": {
      if (!editable(s)) return s;
      if (a.field === "confirmed") return { ...s, form: { ...s.form, confirmed: a.value } };
      // A different cap or turn count is a different thing to confirm.
      const limitField = a.field === "budget" || a.field === "turns";
      return { ...s, form: { ...s.form, [a.field]: a.value, ...(limitField ? { confirmed: false } : {}) } };
    }
    case "start/begin":
      if (!editable(s) || a.generation !== s.requestId || !canStart(s.form).ok) return s;
      return { ...s, phase: "starting", error: null, draftName: a.draftName, draftDirty: a.draftDirty };
    case "start/ok":
      if (s.phase !== "starting" || a.generation !== s.requestId) return s;
      return {
        ...s,
        phase: "running",
        sessionId: a.response.session_id,
        limits: { budget: a.response.max_budget_usd, turns: a.response.max_turns },
        tools: [...a.response.tools],
        model: a.response.model ?? null,
        error: null,
      };
    case "start/error":
      if (s.phase !== "starting" || a.generation !== s.requestId) return s;
      return { ...s, phase: "error", error: a.error };
    case "status":
      if (s.phase !== "running" || a.sessionId !== s.sessionId) return s;
      return (ENDED_STATUSES as readonly string[]).includes(a.status) ? { ...s, phase: "closed" } : s;
    case "finish":
      if (s.phase !== "running" || a.sessionId !== s.sessionId) return s;
      return { ...s, phase: "closed" };
    case "new-test":
      if (s.phase !== "running" && s.phase !== "closed") return s;
      return {
        ...s,
        phase: "confirming",
        requestId: s.requestId + 1,
        // The consent is per test: it has to be given again.
        form: { ...s.form, confirmed: false },
        sessionId: null,
        limits: null,
        tools: [],
        model: null,
        error: null,
      };
    default:
      return s;
  }
}

// ---------- store (synchronous, no React) ----------

export interface ProbarStore {
  getState(): ProbarState;
  dispatch(action: ProbarAction): void;
  subscribe(listener: () => void): () => void;
}

export function createProbarStore(initial: ProbarState = initialProbarState()): ProbarStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(action) {
      const next = probarReduce(state, action);
      if (next === state) return;
      state = next;
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// ---------- async helpers ----------

export interface ProbarDeps {
  startTestSession: (agentId: string, req: TestSessionRequest) => Promise<TestSessionOut>;
  /** Best effort: failures are ignored. */
  closeSession?: (sessionId: string) => Promise<unknown>;
}

/** What the editor has right now: the draft to test and whether it differs from the saved file. null = not usable. */
export interface DraftSnapshot {
  draft: Draft;
  dirty: boolean;
  /** Catalog used for the tools preview (part of what the tick confirms). */
  catalog?: Catalog | null;
}

export type ProbarDispatch = (a: ProbarAction) => void;
export type GetProbar = () => ProbarState;

function closeQuietly(deps: ProbarDeps, sessionId: string): void {
  try {
    void Promise.resolve(deps.closeSession?.(sessionId)).catch(() => undefined);
  } catch {
    /* ignore: closing is best effort */
  }
}

/**
 * Starts the test. Calls the API at most once per click: it needs a valid form with the checkbox ticked, a usable draft,
 * and the live phase `confirming`/`error` (a second click finds `starting` and does nothing).
 */
export async function runStart(
  dispatch: ProbarDispatch,
  deps: ProbarDeps,
  getState: GetProbar,
  getDraft: () => DraftSnapshot | null,
): Promise<{ aborted?: "blocked" | "stale"; sessionId?: string }> {
  const s = getState();
  if (!editable(s) || s.agentId === null) return { aborted: "blocked" };
  const snap = getDraft();
  if (!snap) return { aborted: "blocked" };
  const req = startRequest(s.form, snap.draft);
  if (!req) return { aborted: "blocked" };
  // The tick must refer to what the card shows NOW. If the draft moved on since, drop the tick instead of starting.
  const key = confirmationKey(s.form, snap.draft, snap.catalog ?? null);
  if (key !== s.confirmKey) {
    dispatch({ type: "key", key });
    return { aborted: "blocked" };
  }
  const generation = s.requestId;
  const agentId = s.agentId;

  dispatch({ type: "start/begin", generation, draftName: req.frontmatter.name, draftDirty: snap.dirty });
  const live = getState();
  if (live.phase !== "starting" || live.requestId !== generation) return { aborted: "blocked" };

  let response: TestSessionOut;
  try {
    response = await deps.startTestSession(agentId, req);
  } catch (e) {
    dispatch({ type: "start/error", generation, error: startError(e) });
    return {};
  }
  dispatch({ type: "start/ok", generation, response });
  const after = getState();
  if (after.phase !== "running" || after.sessionId !== response.session_id) {
    // The panel moved on (another agent, a reopened panel): nobody will use this session, do not leave it open.
    closeQuietly(deps, response.session_id);
    return { aborted: "stale" };
  }
  return { sessionId: response.session_id };
}

/** "Terminar prueba": closes the session once and keeps the conversation visible. */
export async function runFinish(dispatch: ProbarDispatch, deps: ProbarDeps, getState: GetProbar): Promise<void> {
  const s = getState();
  if (s.phase !== "running" || s.sessionId === null) return;
  const id = s.sessionId;
  dispatch({ type: "finish", sessionId: id });
  closeQuietly(deps, id);
}

/** "Nueva prueba": closes the previous one if still live, then back to the confirm card. */
export async function runNewTest(dispatch: ProbarDispatch, deps: ProbarDeps, getState: GetProbar): Promise<void> {
  const s = getState();
  if (shouldCloseOnLeave(s) && s.sessionId !== null) closeQuietly(deps, s.sessionId);
  dispatch({ type: "new-test" });
}

/** The Estudio unmounts or the agent changes: close a live test (ignoring failures) and reset. */
export async function runLeave(dispatch: ProbarDispatch, deps: ProbarDeps, getState: GetProbar): Promise<void> {
  const s = getState();
  if (shouldCloseOnLeave(s) && s.sessionId !== null) closeQuietly(deps, s.sessionId);
  dispatch({ type: "leave" });
}
