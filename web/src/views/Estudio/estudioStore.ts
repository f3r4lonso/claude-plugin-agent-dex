// Synchronous external store around the pure reducer. No React here.
// `getState()` reflects a dispatch immediately, which is what the async helpers of estudioState need
// (their live-state getter must never lag behind a render).
import { initialState, reduce, type EditorAction, type EditorState } from "./estudioState";

export interface EditorStore {
  getState(): EditorState;
  dispatch(action: EditorAction): void;
  subscribe(listener: () => void): () => void;
}

export function createEditorStore(initial: EditorState = initialState()): EditorStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(action) {
      const next = reduce(state, action);
      if (next === state) return; // ignored by the reducer: same snapshot, nobody to notify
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
