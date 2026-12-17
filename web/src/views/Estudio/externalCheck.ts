// Reaction of the editor to file events from the WebSocket.
// SAFETY RULE: an event never raises the external-change banner by itself. The app's own writes race the
// socket, so the event only triggers a check against the server with the editor's current base hash, and the
// banner is raised only when the server answers `changed: true`.
import type { Dispatch, EditorState, GetState } from "./estudioState";
import type { ExternalOut } from "./studioTypes";

export interface AgentEventInfo {
  topic: "agent.changed" | "agent.external_change" | "agent.conflict";
  id: string;
  hash?: string;
  source?: string;
  versionId?: string;
  currentHash?: string;
}

export const EXTERNAL_CHECK_DELAY_MS = 300;

/** Whether an event deserves a check against the server (not whether anything changed). */
export function shouldCheckExternal(event: AgentEventInfo | null, state: EditorState): boolean {
  if (!event) return false;
  if (event.topic !== "agent.changed" && event.topic !== "agent.external_change") return false;
  if (!state.agentId || event.id !== state.agentId) return false;
  if (!state.baseHash) return false;
  // Saving: the write is ours. Conflict: the banner is already there. Loading: the load brings the fresh file.
  if (state.phase === "guardando" || state.phase === "conflicto" || state.phase === "cargando") return false;
  return true;
}

export interface Timers {
  set: (fn: () => void, ms: number) => number;
  clear: (handle: number) => void;
}

export interface Debouncer {
  trigger: (fn: () => void) => void;
  cancel: () => void;
  pending: () => boolean;
}

/** Pure scheduler: each trigger replaces the pending call, so a burst of events runs once. */
export function createDebouncer(delayMs: number, timers: Timers): Debouncer {
  let handle: number | null = null;
  const cancel = () => {
    if (handle !== null) timers.clear(handle);
    handle = null;
  };
  return {
    trigger(fn) {
      cancel();
      handle = timers.set(() => {
        handle = null;
        fn();
      }, delayMs);
    },
    cancel,
    pending: () => handle !== null,
  };
}

export interface ExternalCheckDeps {
  checkExternal: (id: string, knownHash: string) => Promise<ExternalOut>;
  dispatch: Dispatch;
  /** True while a removal, revert or undo is in flight. */
  isBusy?: () => boolean;
  guard?: CheckGuard;
}

export type ExternalCheckResult = {
  status: "changed" | "unchanged" | "skipped" | "stale" | "error" | "in-flight";
  aborted?: "in-flight";
};

/** One in-flight check per agent. Overlapping calls only mark `pending`; one trailing check follows. */
export interface CheckGuard {
  active: Map<string, { pending: boolean }>;
}
export const createCheckGuard = (): CheckGuard => ({ active: new Map() });

async function checkOnce(getState: GetState, deps: ExternalCheckDeps): Promise<ExternalCheckResult> {
  const start = getState();
  if (!start.agentId || !start.baseHash || start.phase === "guardando" || start.phase === "cargando" ||
    start.phase === "conflicto" || deps.isBusy?.()) {
    return { status: "skipped" };
  }
  const { agentId, baseHash } = start;
  const generation = start.requestId;
  let answer: ExternalOut;
  try {
    answer = await deps.checkExternal(agentId, baseHash);
  } catch {
    return { status: "error" };
  }
  const now = getState();
  // Anything that moved while the request flew (a load, an own save, a revert) makes the answer unreliable.
  if (
    now.requestId !== generation ||
    now.agentId !== agentId ||
    now.baseHash !== baseHash ||
    now.phase === "guardando" ||
    now.phase === "conflicto" ||
    now.phase === "cargando" ||
    deps.isBusy?.()
  ) {
    return { status: "stale" };
  }
  if (!answer.changed || !answer.current_hash) return { status: "unchanged" };
  deps.dispatch({ type: "external/changed", currentHash: answer.current_hash });
  return { status: "changed" };
}

export async function runExternalCheck(getState: GetState, deps: ExternalCheckDeps): Promise<ExternalCheckResult> {
  const guard = deps.guard;
  const agentId = getState().agentId;
  if (!guard || !agentId) return checkOnce(getState, deps);
  const running = guard.active.get(agentId);
  if (running) {
    running.pending = true;
    return { status: "in-flight", aborted: "in-flight" };
  }
  const entry = { pending: false };
  guard.active.set(agentId, entry);
  let result: ExternalCheckResult;
  try {
    result = await checkOnce(getState, deps);
  } finally {
    guard.active.delete(agentId);
  }
  // An event arrived while the request flew: exactly one trailing check, never concurrent with the first.
  if (entry.pending) await runExternalCheck(getState, deps);
  return result;
}
