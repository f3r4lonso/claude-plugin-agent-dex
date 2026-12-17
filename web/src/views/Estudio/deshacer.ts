// "Deshacer" after a save: revert to the version right before the one just created.
// Async helper with injected deps, reading the LIVE state through a getter (see estudioState's contract).
// The revert itself is shared with the Versiones tab (revertir.ts): only the choice of the target differs.
import { isDirty, type Dispatch, type GetState } from "./estudioState";
import { olderVersionId } from "./guardarModel";
import { describeError } from "./mensajes";
import { revertCore, type RevertDeps, type RevertResult } from "./revertir";
import type { VersionMeta } from "./studioTypes";

export interface UndoDeps extends RevertDeps {
  listVersions: (id: string) => Promise<VersionMeta[]>;
}

export interface UndoConfirmation {
  confirmedRisks: string[];
  typedName?: string;
}

export type UndoResult = RevertResult | { status: "none" };

export async function runUndo(
  dispatch: Dispatch,
  deps: UndoDeps,
  getState: GetState,
  confirmation: UndoConfirmation = { confirmedRisks: [] },
): Promise<UndoResult> {
  const start = getState();
  const saved = start.lastSaved;
  if (start.phase !== "listo" || !saved || !start.agentId || isDirty(start)) {
    return { status: "aborted", reason: "blocked" };
  }
  const agentId = start.agentId;
  const generation = start.requestId;
  const live = () => {
    const s = getState();
    return s.requestId === generation && s.lastSaved === saved && s.agentId === agentId;
  };

  let olderId: string | null;
  try {
    olderId = olderVersionId(await deps.listVersions(agentId), saved.versionId);
  } catch (e) {
    return live() ? { status: "error", message: describeError(e) } : { status: "aborted", reason: "stale" };
  }
  if (!live()) return { status: "aborted", reason: "stale" };
  if (!olderId) return { status: "none" };
  if (isDirty(getState())) return { status: "aborted", reason: "blocked" };

  return revertCore(dispatch, deps, getState, { agentId, versionId: olderId, baseHash: saved.hash }, confirmation, live);
}
