// Remove one lesson from the agent's managed block (Memoria tab).
// Async helper with injected deps, reading the LIVE state through a getter (see estudioState's contract).
// The editor's draft is not involved: the write uses the whole-file hash that came with the memory response.
import { isDirty, loadAgent, type Dispatch, type GetState } from "./estudioState";
import { canRemove, classifyMemoryConflict, lessonsAfterRemoval, type MemoryStatus } from "./memoriaModel";
import { describeError } from "./mensajes";
import { isConflict, type AgentDocOut, type MemoryOut, type MemoryRequest } from "./studioTypes";

export interface MemoriaDeps {
  putMemory: (id: string, req: MemoryRequest) => Promise<{ hash: string; version_id: string }>;
  getAgent: (id: string) => Promise<AgentDocOut>;
}

export type RemoveResult =
  | { status: "done"; reloaded: boolean }
  | { status: "conflict" }
  | { status: "refresh" }
  | { status: "error"; message: string }
  | { status: "aborted"; reason: "blocked" | "stale" | "invalid" };

export async function runRemoveLesson(
  dispatch: Dispatch,
  deps: MemoriaDeps,
  getState: GetState,
  memory: MemoryOut,
  index: number,
  busy = false,
  memoryStatus: MemoryStatus = "ready",
): Promise<RemoveResult> {
  const start = getState();
  if (!canRemove(start, busy, memoryStatus).ok || !start.agentId) return { status: "aborted", reason: "blocked" };
  const lessons = lessonsAfterRemoval(memory.lessons, index);
  if (!lessons) return { status: "aborted", reason: "invalid" };
  const agentId = start.agentId;
  const generation = start.requestId;
  const live = () => {
    const s = getState();
    return s.requestId === generation && s.agentId === agentId;
  };
  try {
    await deps.putMemory(agentId, { base_hash: memory.hash, lessons });
  } catch (e) {
    if (!live()) return { status: "aborted", reason: "stale" };
    if (isConflict(e)) {
      // Our own hash came back (or none): the list was out of date, not the file. Refetch instead of blaming the outside.
      if (classifyMemoryConflict(memory.hash, e.details) === "refresh") return { status: "refresh" };
      // The file changed outside the app: the external-change banner takes it from here.
      if (e.currentHash) dispatch({ type: "external/changed", currentHash: e.currentHash });
      return { status: "conflict" };
    }
    return { status: "error", message: describeError(e) };
  }
  if (!live()) return { status: "aborted", reason: "stale" };
  // Never reload over an edit typed meanwhile (the next save will report a conflict).
  if (isDirty(getState())) return { status: "done", reloaded: false };
  await loadAgent(dispatch, deps, agentId, getState);
  return { status: "done", reloaded: true };
}
