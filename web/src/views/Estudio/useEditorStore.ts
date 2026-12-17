import { useSyncExternalStore } from "react";
import type { EditorState } from "./estudioState";
import type { EditorStore } from "./estudioStore";

/** Subscribes a component to the store; the snapshot is the store's current state. */
export function useEditorStore(store: EditorStore): EditorState {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
