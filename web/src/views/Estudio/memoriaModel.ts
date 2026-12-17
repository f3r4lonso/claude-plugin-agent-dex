// Pure model of the Memoria tab: rows, the removal request, who may remove, the confirmation state machine.
import { isDirty, isReadOnly, type EditorState } from "./estudioState";
import { MSG, TAB_LABELS } from "./mensajes";
import type { Lesson, LessonInput, MemoryOut } from "./studioTypes";

export const MEMORIA_TAB = TAB_LABELS.indexOf("Memoria");

export interface LessonRow {
  index: number;
  id: string;
  text: string;
}

export function lessonRows(lessons: readonly Lesson[]): LessonRow[] {
  return lessons.map((l, index) => ({ index, id: l.id, text: l.text }));
}

/** The lessons that remain after removing one: texts only, order kept, input never mutated. Null for a bad index. */
export function lessonsAfterRemoval(lessons: readonly Lesson[], index: number): LessonInput[] | null {
  if (!Number.isInteger(index) || index < 0 || index >= lessons.length) return null;
  return lessons.filter((_, i) => i !== index).map((l) => ({ text: l.text, active: true }));
}

export interface RemoveGate {
  ok: boolean;
  /** Read-only agents do not offer the action at all. */
  hidden?: boolean;
  reason?: string;
}

export type MemoryStatus = "loading" | "refreshing" | "ready" | "error";

/**
 * Whether a lesson may be removed now. `busy` is true while a removal, revert or undo is in flight;
 * `memoryStatus` must be "ready": a list that is being refetched carries an out-of-date file hash.
 */
export function canRemove(state: EditorState, busy: boolean, memoryStatus: MemoryStatus = "ready"): RemoveGate {
  if (isReadOnly(state)) return { ok: false, hidden: true };
  if (state.phase === "guardando" || busy) return { ok: false, reason: MSG.memoriaBusy };
  if (memoryStatus !== "ready") return { ok: false, reason: MSG.memoriaRefreshing };
  if (isDirty(state)) return { ok: false, reason: MSG.memoriaBlockedDirty };
  if (state.phase !== "listo" || !state.agentId || !state.baseHash) return { ok: false, reason: MSG.memoriaNotReady };
  return { ok: true };
}

export type ConfirmState =
  | { kind: "idle" }
  | { kind: "confirm"; index: number; id: string }
  | { kind: "removing"; index: number; id: string };

export const idleConfirm: ConfirmState = { kind: "idle" };

export type ConfirmAction =
  | { type: "ask"; index: number; id: string }
  | { type: "cancel" }
  | { type: "start" }
  | { type: "finish" }
  | { type: "reset" };

export function confirmReduce(s: ConfirmState, a: ConfirmAction): ConfirmState {
  switch (a.type) {
    case "ask":
      return s.kind === "removing" ? s : { kind: "confirm", index: a.index, id: a.id };
    case "cancel":
      return s.kind === "confirm" ? idleConfirm : s;
    case "start":
      return s.kind === "confirm" ? { kind: "removing", index: s.index, id: s.id } : s;
    case "finish":
    case "reset":
      return idleConfirm;
  }
}

export type FocusTarget = { target: "button"; index: number } | { target: "list" } | { target: "empty" };

/** Where focus goes when the confirmation row closes. */
export function focusAfterClose(outcome: "cancel" | "removed", index: number, remaining: number): FocusTarget {
  if (outcome === "cancel") return { target: "button", index };
  return remaining > 0 ? { target: "list" } : { target: "empty" };
}

/** A 409 on the memory PUT: a genuine outside change carries a hash different from the one we sent. */
export function classifyMemoryConflict(sentHash: string, details: Record<string, unknown>): "refresh" | "external" {
  const current = details.current_hash;
  return typeof current === "string" && current !== "" && current !== sentHash ? "external" : "refresh";
}

// ---------- fetch state of the tab (pure, so stale answers are testable) ----------

export interface MemoryFetch {
  agentId: string;
  /** What the data was fetched for (see memoryKey); a different current key means the list is out of date. */
  key: string;
  seq: number;
  memory: MemoryOut | null;
  status: MemoryStatus;
  message?: string;
}

export const initialMemoryFetch: MemoryFetch = { agentId: "", key: "", seq: 0, memory: null, status: "loading" };

export type MemoryFetchAction =
  | { type: "start"; agentId: string; key: string; seq: number }
  | { type: "ok"; agentId: string; seq: number; memory: MemoryOut }
  | { type: "error"; agentId: string; seq: number; message: string };

export function memoryFetchReduce(s: MemoryFetch, a: MemoryFetchAction): MemoryFetch {
  switch (a.type) {
    case "start":
      return s.agentId === a.agentId && s.memory
        ? { agentId: a.agentId, key: a.key, seq: a.seq, memory: s.memory, status: "refreshing" }
        : { agentId: a.agentId, key: a.key, seq: a.seq, memory: null, status: "loading" };
    case "ok":
      if (a.seq !== s.seq || a.agentId !== s.agentId) return s;
      return { agentId: s.agentId, key: s.key, seq: s.seq, memory: a.memory, status: "ready" };
    case "error":
      if (a.seq !== s.seq || a.agentId !== s.agentId) return s;
      return { agentId: s.agentId, key: s.key, seq: s.seq, memory: null, status: "error", message: a.message };
  }
}

/** Everything that makes the stored memory out of date: a write, a reload, a retry. */
export const memoryKey = (dataRevision: number, baseHash: string, lastSavedVersion: string, retry: number): string =>
  `${dataRevision}|${baseHash}|${lastSavedVersion}|${retry}`;

/** Status to show and to gate on: "refreshing" as soon as the key moved, even before the refetch starts. */
export function memoryStatusFor(s: MemoryFetch, agentId: string, key: string): MemoryStatus {
  if (s.agentId !== agentId) return "loading";
  if (s.status === "ready" && s.key !== key) return "refreshing";
  return s.status;
}
