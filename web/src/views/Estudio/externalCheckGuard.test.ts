import { describe, expect, it, vi } from "vitest";
import { createCheckGuard, runExternalCheck } from "./externalCheck";
import { initialState, reduce, type EditorAction, type EditorState } from "./estudioState";
import { createEditorStore } from "./estudioStore";
import type { AgentDocOut } from "./studioTypes";

function doc(): AgentDocOut {
  return {
    id: "user:demo", scope: "user", editable: true, read_only_reason: null, display_path: "p", hash: "h1", mtime: 1,
    frontmatter: { name: "demo", description: "d", model: "sonnet", color: null, tools: null, skills: [], extra_keys: [] },
    body: "x\n", sections: [], managed_blocks: {}, warnings: [],
  };
}
const run = (actions: EditorAction[], from: EditorState = initialState()) => actions.reduce(reduce, from);
const loadedState = () =>
  run([{ type: "load/start", agentId: "user:demo", requestId: 1 }, { type: "load/ok", doc: doc(), requestId: 1 }]);
const conflict = () =>
  run(
    [{ type: "edit/body", body: "mine" }, { type: "save/start", generation: 1 }, { type: "save/conflict", currentHash: "h2", generation: 1 }],
    loadedState(),
  );

describe("in-flight guard", () => {
  it("three events while the API is slow: two calls in total, never concurrent, one trailing re-check", async () => {
    const store = createEditorStore(loadedState());
    let active = 0;
    let maxActive = 0;
    const releases: (() => void)[] = [];
    const checkExternal = vi.fn(async (_id: string, _h: string) => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise<void>((resolve) => releases.push(resolve));
      active--;
      return { changed: false, current_hash: "h1" };
    });
    const guard = createCheckGuard();
    const deps = { checkExternal, dispatch: store.dispatch, guard };
    const first = runExternalCheck(store.getState, deps);
    const second = await runExternalCheck(store.getState, deps);
    const third = await runExternalCheck(store.getState, deps);
    expect(second).toEqual({ status: "in-flight", aborted: "in-flight" });
    expect(third).toEqual({ status: "in-flight", aborted: "in-flight" });
    expect(checkExternal).toHaveBeenCalledTimes(1);
    releases.shift()!();
    // The trailing check starts after the first one finished.
    await vi.waitFor(() => expect(checkExternal).toHaveBeenCalledTimes(2));
    releases.shift()!();
    await first;
    expect(checkExternal).toHaveBeenCalledTimes(2);
    expect(maxActive).toBe(1);
  });

  it("without a pending event there is no trailing check, and the guard is released", async () => {
    const store = createEditorStore(loadedState());
    const checkExternal = vi.fn(async () => ({ changed: false, current_hash: "h1" }));
    const guard = createCheckGuard();
    await runExternalCheck(store.getState, { checkExternal, dispatch: store.dispatch, guard });
    expect(checkExternal).toHaveBeenCalledTimes(1);
    await runExternalCheck(store.getState, { checkExternal, dispatch: store.dispatch, guard });
    expect(checkExternal).toHaveBeenCalledTimes(2);
  });

  it("releases the guard after a network error", async () => {
    const store = createEditorStore(loadedState());
    const checkExternal = vi.fn().mockRejectedValueOnce(new TypeError("x")).mockResolvedValue({ changed: false, current_hash: "h1" });
    const guard = createCheckGuard();
    const deps = { checkExternal, dispatch: store.dispatch, guard };
    expect(await runExternalCheck(store.getState, deps)).toEqual({ status: "error" });
    expect((await runExternalCheck(store.getState, deps)).status).toBe("unchanged");
  });
});

describe("conflict and loading phases", () => {
  it("skips with no API call while in conflicto or cargando", async () => {
    for (const s of [conflict(), run([{ type: "load/start", agentId: "user:demo", requestId: 9 }], loadedState())]) {
      const store = createEditorStore(s);
      const checkExternal = vi.fn();
      const r = await runExternalCheck(store.getState, { checkExternal, dispatch: store.dispatch });
      expect(r).toEqual({ status: "skipped" });
      expect(checkExternal).not.toHaveBeenCalled();
    }
  });
  it("drops the answer when the phase became conflicto or cargando meanwhile", async () => {
    const edited = run([{ type: "edit/body", body: "mine" }], loadedState());
    const store = createEditorStore(edited);
    const checkExternal = vi.fn(async () => {
      store.dispatch({ type: "save/start", generation: 1 });
      store.dispatch({ type: "save/conflict", currentHash: "h2", generation: 1 });
      return { changed: true, current_hash: "h9" };
    });
    expect(store.getState().phase).toBe("listo");
    const r = await runExternalCheck(store.getState, { checkExternal, dispatch: store.dispatch });
    expect(r).toEqual({ status: "stale" });
    expect(store.getState().phase).toBe("conflicto");
    expect(store.getState().external).toBeNull();
  });
});
