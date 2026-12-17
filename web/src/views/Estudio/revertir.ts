// Revert to a version chosen by the owner (Versiones tab). The core is shared with "Deshacer" (deshacer.ts):
// the only difference is who picks the target version.
// Async helpers with injected deps, reading the LIVE state through a getter (see estudioState's contract).
import { isDirty, loadAgent, type Dispatch, type GetState } from "./estudioState";
import { describeError } from "./mensajes";
import {
  isConfirmationRequired,
  isConflict,
  type AgentDocOut,
  type RevertRequest,
  type Risk,
  type SaveOut,
} from "./studioTypes";

export interface RevertDeps {
  revertVersion: (id: string, versionId: string, req: RevertRequest) => Promise<SaveOut>;
  getAgent: (id: string) => Promise<AgentDocOut>;
}

export interface RevertConfirmation {
  confirmedRisks: string[];
  typedName?: string;
}

export type RevertResult =
  | { status: "done"; agentId: string; reloaded: boolean }
  | { status: "risks"; risks: Risk[] }
  | { status: "conflict"; currentHash: string | null }
  | { status: "error"; message: string }
  | { status: "aborted"; reason: "stale" | "blocked" };

/**
 * Sends the revert and reloads the editor. `live` tells whether the state the call started from still holds;
 * when it does not, nothing is dispatched and the result is "stale".
 */
export async function revertCore(
  dispatch: Dispatch,
  deps: RevertDeps,
  getState: GetState,
  target: { agentId: string; versionId: string; baseHash: string },
  confirmation: RevertConfirmation,
  live: () => boolean,
): Promise<RevertResult> {
  const req: RevertRequest = { base_hash: target.baseHash, confirmed_risks: confirmation.confirmedRisks };
  if (confirmation.typedName !== undefined) req.typed_name = confirmation.typedName;
  let result: SaveOut;
  try {
    result = await deps.revertVersion(target.agentId, target.versionId, req);
  } catch (e) {
    if (!live()) return { status: "aborted", reason: "stale" };
    if (isConfirmationRequired(e)) return { status: "risks", risks: e.risks };
    if (isConflict(e)) {
      // The file changed again: surface it through the external-change banner of the editor.
      if (e.currentHash) dispatch({ type: "external/changed", currentHash: e.currentHash });
      return { status: "conflict", currentHash: e.currentHash };
    }
    return { status: "error", message: describeError(e) };
  }
  if (!live()) return { status: "aborted", reason: "stale" };
  // The file is already reverted. Never reload over an edit typed meanwhile (the next save will report a conflict).
  if (isDirty(getState())) return { status: "done", agentId: result.agent_id, reloaded: false };
  await loadAgent(dispatch, deps, result.agent_id, getState);
  return { status: "done", agentId: result.agent_id, reloaded: true };
}

/** Revert the loaded agent to `versionId`. Refused (no API call) unless the editor is loaded, editable and clean. */
export async function runRevert(
  dispatch: Dispatch,
  deps: RevertDeps,
  getState: GetState,
  versionId: string,
  confirmation: RevertConfirmation = { confirmedRisks: [] },
): Promise<RevertResult> {
  const start = getState();
  if (start.phase !== "listo" || !start.agentId || !start.baseHash || !versionId || isDirty(start)) {
    return { status: "aborted", reason: "blocked" };
  }
  const agentId = start.agentId;
  const generation = start.requestId;
  const live = () => {
    const s = getState();
    return s.requestId === generation && s.agentId === agentId;
  };
  return revertCore(dispatch, deps, getState, { agentId, versionId, baseHash: start.baseHash }, confirmation, live);
}
