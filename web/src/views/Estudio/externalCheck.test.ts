import { describe, expect, it, vi } from "vitest";
import { createDebouncer, runExternalCheck, shouldCheckExternal, type AgentEventInfo } from "./externalCheck";
import { initialState, loadAgent, reduce, runSave, type EditorAction, type EditorState } from "./estudioState";
import { createEditorStore } from "./estudioStore";
import type { AgentDocOut } from "./studioTypes";

function doc(over: Partial<AgentDocOut> = {}): AgentDocOut {
  return {
    id: "user:demo", scope: "user", editable: true, read_only_reason: null, display_path: "p", hash: "h1", mtime: 1,
    frontmatter: { name: "demo", description: "d", model: "sonnet", color: null, tools: null, skills: [], extra_keys: [] },
    body: "x\n", sections: [], managed_blocks: {}, warnings: [], ...over,
  };
}
const run = (actions: EditorAction[], from: EditorState = initialState()) => actions.reduce(reduce, from);
const loadedState = (d: AgentDocOut = doc()) =>
  run([{ type: "load/start", agentId: d.id, requestId: 1 }, { type: "load/ok", doc: d, requestId: 1 }]);
const ev = (topic: AgentEventInfo["topic"], id = "user:demo"): AgentEventInfo => ({ topic, id });

describe("shouldCheckExternal", () => {
  const dirty = run([{ type: "edit/body", body: "mine" }], loadedState());
  const saving = run([{ type: "save/start", generation: 1 }], dirty);
  const readOnly = loadedState(doc({ editable: false, read_only_reason: "x" }));
  const conflict = run([{ type: "save/start", generation: 1 }, { type: "save/conflict", currentHash: "h2", generation: 1 }], dirty);
  const table: [string, AgentEventInfo | null, EditorState, boolean][] = [
    ["changed, current agent", ev("agent.changed"), loadedState(), true],
    ["external_change, current agent", ev("agent.external_change"), loadedState(), true],
    ["external_change with a dirty draft", ev("agent.external_change"), dirty, true],
    ["event for another agent", ev("agent.changed", "user:other"), loadedState(), false],
    ["conflict event", ev("agent.conflict"), loadedState(), false],
    ["no event", null, loadedState(), false],
    ["phase guardando", ev("agent.changed"), saving, false],
    ["read-only agent", ev("agent.external_change"), readOnly, true],
    ["no base hash", ev("agent.changed"), initialState(), false],
    ["phase conflicto (banner already shown)", ev("agent.changed"), conflict, false],
  ];
  it.each(table)("%s", (_n, event, state, expected) => {
    expect(shouldCheckExternal(event, state)).toBe(expected);
  });
  it("matches the renamed id held by the store", () => {
    const renamed = run(
      [{ type: "save/start", generation: 1 }, { type: "save/ok", result: { hash: "h2", version_id: "v", agent_id: "user:new" }, generation: 1 }],
      dirty,
    );
    expect(renamed.agentId).toBe("user:new");
    expect(shouldCheckExternal(ev("agent.changed", "user:new"), renamed)).toBe(true);
    expect(shouldCheckExternal(ev("agent.changed", "user:demo"), renamed)).toBe(false);
  });
});

describe("runExternalCheck", () => {
  const mk = (state = loadedState()) => {
    const store = createEditorStore(state);
    const deps = {
      checkExternal: vi.fn(async (_id: string, _h: string) => ({ changed: true, current_hash: "h9" })),
      dispatch: store.dispatch,
      isBusy: () => false,
    };
    return { store, deps };
  };
  it("changed true dispatches external/changed once, draft untouched", async () => {
    const edited = run([{ type: "edit/body", body: "mine" }], loadedState());
    const { store, deps } = mk(edited);
    const dispatch = vi.fn(store.dispatch);
    const r = await runExternalCheck(store.getState, { ...deps, dispatch });
    expect(r).toEqual({ status: "changed" });
    expect(deps.checkExternal).toHaveBeenCalledWith("user:demo", "h1");
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch).toHaveBeenCalledWith({ type: "external/changed", currentHash: "h9" });
    expect(store.getState().external).toEqual({ currentHash: "h9" });
    expect(store.getState().draft?.body).toBe("mine");
  });
  it("changed false dispatches nothing", async () => {
    const { store, deps } = mk();
    deps.checkExternal.mockResolvedValue({ changed: false, current_hash: "h1" });
    const dispatch = vi.fn();
    expect(await runExternalCheck(store.getState, { ...deps, dispatch })).toEqual({ status: "unchanged" });
    expect(dispatch).not.toHaveBeenCalled();
    expect(store.getState().external).toBeNull();
  });
  it("skips while a save is in flight, with no API call", async () => {
    const saving = run([{ type: "edit/body", body: "mine" }, { type: "save/start", generation: 1 }], loadedState());
    const { store, deps } = mk(saving);
    expect(await runExternalCheck(store.getState, deps)).toEqual({ status: "skipped" });
    expect(deps.checkExternal).not.toHaveBeenCalled();
  });
  it("skips while another operation is busy", async () => {
    const { store, deps } = mk();
    expect(await runExternalCheck(store.getState, { ...deps, isBusy: () => true })).toEqual({ status: "skipped" });
    expect(deps.checkExternal).not.toHaveBeenCalled();
  });
  it("skips without a base hash", async () => {
    const { store, deps } = mk(initialState());
    expect(await runExternalCheck(store.getState, deps)).toEqual({ status: "skipped" });
    expect(deps.checkExternal).not.toHaveBeenCalled();
  });
  it("drops the answer when the load generation moved on", async () => {
    const { store, deps } = mk();
    deps.checkExternal.mockImplementation(async () => {
      store.dispatch({ type: "load/start", agentId: "user:demo", requestId: 7 });
      return { changed: true, current_hash: "h9" };
    });
    expect(await runExternalCheck(store.getState, deps)).toEqual({ status: "stale" });
    expect(store.getState().external).toBeNull();
  });
  it("drops the answer when a save started meanwhile", async () => {
    const { store, deps } = mk(run([{ type: "edit/body", body: "mine" }], loadedState()));
    deps.checkExternal.mockImplementation(async () => {
      store.dispatch({ type: "save/start", generation: 1 });
      return { changed: true, current_hash: "h9" };
    });
    expect(await runExternalCheck(store.getState, deps)).toEqual({ status: "stale" });
    expect(store.getState().external).toBeNull();
  });
  it("drops the answer when the base hash moved (own write finished)", async () => {
    const { store, deps } = mk();
    deps.checkExternal.mockImplementation(async () => {
      store.dispatch({ type: "load/start", agentId: "user:demo", requestId: 2 });
      store.dispatch({ type: "load/ok", doc: doc({ hash: "h2" }), requestId: 2 });
      return { changed: true, current_hash: "h2" };
    });
    expect((await runExternalCheck(store.getState, deps)).status).toBe("stale");
    expect(store.getState().external).toBeNull();
  });
  it("a network error does nothing and does not throw", async () => {
    const { store, deps } = mk();
    deps.checkExternal.mockRejectedValue(new TypeError("fetch failed"));
    expect(await runExternalCheck(store.getState, deps)).toEqual({ status: "error" });
    expect(store.getState().external).toBeNull();
  });
});

describe("createDebouncer", () => {
  const fakeTimers = () => {
    let next = 1;
    const pending = new Map<number, { fn: () => void; ms: number }>();
    return {
      set: (fn: () => void, ms: number) => {
        pending.set(next, { fn, ms });
        return next++;
      },
      clear: (h: number) => void pending.delete(h),
      fire: () => {
        const all = [...pending.values()];
        pending.clear();
        all.forEach((p) => p.fn());
      },
      size: () => pending.size,
      pending,
    };
  };
  it("two triggers inside the window run the callback once, with the delay", () => {
    const t = fakeTimers();
    const d = createDebouncer(300, t);
    const fn = vi.fn();
    d.trigger(fn);
    d.trigger(fn);
    expect(t.size()).toBe(1);
    expect([...t.pending.values()][0]?.ms).toBe(300);
    t.fire();
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("cancel clears the pending call", () => {
    const t = fakeTimers();
    const d = createDebouncer(300, t);
    const fn = vi.fn();
    d.trigger(fn);
    d.cancel();
    t.fire();
    expect(fn).not.toHaveBeenCalled();
    expect(d.pending()).toBe(false);
  });
  it("can run again after firing", () => {
    const t = fakeTimers();
    const d = createDebouncer(300, t);
    const fn = vi.fn();
    d.trigger(fn);
    t.fire();
    d.trigger(fn);
    t.fire();
    expect(fn).toHaveBeenCalledTimes(2);
  });
});

describe("own writes versus late events (real reducer, store and helpers)", () => {
  // A fake server: the file hash moves with every write; checkExternal compares with it.
  const server = (fileHash: string) => {
    const s = { hash: fileHash };
    return {
      s,
      getAgent: vi.fn(async (_id: string) => doc({ hash: s.hash })),
      saveAgent: vi.fn(async (_id: string, _req: unknown) => {
        s.hash = "h2";
        return { hash: "h2", version_id: "v2", agent_id: "user:demo" };
      }),
      validateDraft: vi.fn(),
      checkExternal: vi.fn(async (_id: string, known: string) => ({ changed: known !== s.hash, current_hash: s.hash })),
    };
  };
  const checkOnEvent = async (store: ReturnType<typeof createEditorStore>, api: ReturnType<typeof server>, event: AgentEventInfo) => {
    if (!shouldCheckExternal(event, store.getState())) return { status: "skipped" as const };
    return runExternalCheck(store.getState, { checkExternal: api.checkExternal, dispatch: store.dispatch, isBusy: () => false });
  };

  it("own save, then a late agent.changed: changed false, no banner", async () => {
    const api = server("h1");
    const store = createEditorStore();
    await loadAgent(store.dispatch, api, "user:demo", store.getState);
    store.dispatch({ type: "edit/body", body: "mine\n" });
    await runSave(store.dispatch, api, store.getState, []);
    expect(store.getState().baseHash).toBe("h2");
    const r = await checkOnEvent(store, api, { topic: "agent.changed", id: "user:demo", hash: "h2", source: "studio" });
    expect(r).toEqual({ status: "unchanged" });
    expect(api.checkExternal).toHaveBeenCalledWith("user:demo", "h2");
    expect(store.getState().external).toBeNull();
  });

  it("an event that arrives before the save answer is skipped while saving, and a later one is clean", async () => {
    const api = server("h1");
    const store = createEditorStore();
    await loadAgent(store.dispatch, api, "user:demo", store.getState);
    store.dispatch({ type: "edit/body", body: "mine\n" });
    let early: Promise<unknown> | undefined;
    api.saveAgent.mockImplementation(async () => {
      api.s.hash = "h2";
      early = checkOnEvent(store, api, { topic: "agent.changed", id: "user:demo", hash: "h2" });
      return { hash: "h2", version_id: "v2", agent_id: "user:demo" };
    });
    await runSave(store.dispatch, api, store.getState, []);
    expect(await early).toEqual({ status: "skipped" });
    expect(api.checkExternal).not.toHaveBeenCalled();
    expect(store.getState().external).toBeNull();
  });

  it("a genuine outside change raises the banner and leaves the draft alone", async () => {
    const api = server("h1");
    const store = createEditorStore();
    await loadAgent(store.dispatch, api, "user:demo", store.getState);
    store.dispatch({ type: "edit/body", body: "my unsaved text\n" });
    api.s.hash = "hX";
    const r = await checkOnEvent(store, api, { topic: "agent.external_change", id: "user:demo", currentHash: "hX" });
    expect(r).toEqual({ status: "changed" });
    expect(store.getState().external).toEqual({ currentHash: "hX" });
    expect(store.getState().draft?.body).toBe("my unsaved text\n");
    expect(store.getState().baseHash).toBe("h1");
  });
});
