import { describe, expect, it, vi } from "vitest";
import { createEditorStore } from "./estudioStore";
import { loadAgent, runSave, type EditorState } from "./estudioState";
import type { AgentDocOut, SaveOut } from "./studioTypes";

function doc(id: string, over: Partial<AgentDocOut> = {}): AgentDocOut {
  return {
    id,
    scope: "user",
    editable: true,
    read_only_reason: null,
    display_path: `~/.claude/agents/${id}.md`,
    hash: `hash-${id}`,
    mtime: 1,
    frontmatter: { name: id, description: "desc", model: null, color: null, tools: null, skills: [], extra_keys: [] },
    body: "body",
    sections: [],
    managed_blocks: {},
    warnings: [],
    ...over,
  };
}

const saveOut = (id: string): SaveOut => ({ agent_id: id, hash: "h2", version_id: "v1" }) as SaveOut;

async function loaded(id: string) {
  const store = createEditorStore();
  await loadAgent(store.dispatch, { getAgent: async () => doc(id) }, id, store.getState);
  return store;
}

describe("createEditorStore", () => {
  it("updates getState synchronously on dispatch and notifies once", async () => {
    const store = await loaded("a");
    const fn = vi.fn();
    store.subscribe(fn);
    const before = store.getState();
    store.dispatch({ type: "edit/field", key: "name", value: "b" });
    expect(store.getState()).not.toBe(before);
    expect(store.getState().draft?.frontmatter?.name).toBe("b");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("keeps the same snapshot and does not notify when the reducer ignores the action", async () => {
    const store = await loaded("a");
    const fn = vi.fn();
    store.subscribe(fn);
    const before = store.getState();
    store.dispatch({ type: "retry-locked" }); // only acts in "bloqueado"
    expect(store.getState()).toBe(before);
    expect(fn).not.toHaveBeenCalled();
  });

  it("stops notifying after unsubscribe", async () => {
    const store = await loaded("a");
    const fn = vi.fn();
    const off = store.subscribe(fn);
    off();
    store.dispatch({ type: "edit/body", body: "x" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("starts from the given initial state", () => {
    const s = createEditorStore().getState();
    expect(s.phase).toBe("cargando");
  });

  it("rejects the second runSave started in the same tick", async () => {
    const store = await loaded("a");
    store.dispatch({ type: "edit/field", key: "name", value: "renamed" });
    const saveAgent = vi.fn(async () => saveOut("renamed"));
    const first = runSave(store.dispatch, { saveAgent }, store.getState, []);
    const second = runSave(store.dispatch, { saveAgent }, store.getState, []);
    expect(await second).toEqual({ aborted: "blocked" });
    expect(await first).toEqual({});
    expect(saveAgent).toHaveBeenCalledTimes(1);
    expect(store.getState().phase).toBe("listo");
  });

  it("aborts the outcome of a save when the agent was switched mid-flight", async () => {
    const store = await loaded("a");
    store.dispatch({ type: "edit/field", key: "name", value: "renamed" });
    let release: (v: SaveOut) => void = () => {};
    const saveAgent = vi.fn(() => new Promise<SaveOut>((r) => (release = r)));
    const pending = runSave(store.dispatch, { saveAgent }, store.getState, []);
    expect(store.getState().phase).toBe("guardando");
    await loadAgent(store.dispatch, { getAgent: async () => doc("b") }, "b", store.getState);
    release(saveOut("renamed"));
    await pending;
    const s: EditorState = store.getState();
    expect(s.agentId).toBe("b");
    expect(s.phase).toBe("listo");
    expect(s.lastSaved).toBeNull();
  });
});
